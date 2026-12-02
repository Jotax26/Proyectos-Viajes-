import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import readXlsxFile from 'read-excel-file/node';

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.resolve(process.cwd(), 'data');
const ACTIVE_DATA_FILE = path.join(DATA_DIR, 'active-trips.json');
const SYNC_CONFIG_FILE = path.join(DATA_DIR, 'sync-config.json');
const ADMIN_AUTH_FILE = path.join(DATA_DIR, 'admin-auth.json');
const SEED_CSV_FILE = path.resolve(process.cwd(), 'public', 'assets', 'aistudio', 'DATOS_7e459219');

const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length > 0
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

const DEFAULT_PROJECT_KEYS = [
  'RONCO',
  'MAYA',
  'PUZOLANA',
  'DESALOJO DESARROLLO',
  'ASEMUSA',
  'CHIP',
  'CANASTA',
  'SEPARADORES',
  'CEMENTO',
  'DESALOJO',
  'AGREGADOS',
];

const MONTHS_ES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

const WEEKDAYS_SHORT_ES = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

const IGNORED_HEADERS = new Set([
  'FECHA',
  'DATE',
  'SEMANA',
  'WEEK',
  'MES',
  'MONTH',
  'AÑO',
  'ANO',
  'YEAR',
  'TOTAL',
  'TOTAL VIAJES',
  'DIA',
  'DÍA',
  'OBSERVACIONES',
  'NOTAS',
]);

interface ServerTripRecord {
  id: string;
  dateKey: string;
  formattedDate: string;
  year: number;
  monthIndex: number;
  monthName: string;
  week: number;
  dayOfMonth: number;
  weekdayIndex: number;
  weekdayShort: string;
  projects: Record<string, number>;
  total: number;
}

interface SyncConfig {
  sourceName: string;
  updatedAt: string;
  rowCount: number;
  syncUrl: string;
  intervalMinutes: number;
  syncOnPageLoad: boolean;
  lastSyncStatus: 'idle' | 'ok' | 'error';
  lastSyncError: string | null;
}

interface AdminAuthRecord {
  salt: string;
  hash: string;
  createdAt: string;
}

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function parseNumericCell(raw: unknown): number {
  if (raw === null || raw === undefined) return 0;
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw >= 0 ? raw : 0;
  }
  const trimmed = String(raw).trim();
  if (!trimmed || trimmed.toUpperCase() === 'O' || trimmed === '-') return 0;
  const parsed = Number(trimmed.replace(',', '.'));
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

function getIsoWeek(year: number, monthIndex: number, day: number): number {
  const d = new Date(Date.UTC(year, monthIndex, day));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}

function parseDateValue(raw: unknown): { year: number; month: number; day: number } | null {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return {
      year: raw.getUTCFullYear(),
      month: raw.getUTCMonth() + 1,
      day: raw.getUTCDate(),
    };
  }
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 20000 && raw < 90000) {
    const utcMs = Math.round((raw - 25569) * 86400 * 1000);
    const d = new Date(utcMs);
    return {
      year: d.getUTCFullYear(),
      month: d.getUTCMonth() + 1,
      day: d.getUTCDate(),
    };
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const dmy = /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/.exec(trimmed);
    if (dmy) {
      const day = Number(dmy[1]);
      const month = Number(dmy[2]);
      let year = Number(dmy[3]);
      if (year < 100) year += 2000;
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
        return { year, month, day };
      }
    }
    const ymd = /^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/.exec(trimmed);
    if (ymd) {
      const year = Number(ymd[1]);
      const month = Number(ymd[2]);
      const day = Number(ymd[3]);
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
        return { year, month, day };
      }
    }
  }
  return null;
}

function parseSpreadsheetRows(rows: unknown[][]): ServerTripRecord[] {
  if (!rows || rows.length < 2) return [];

  let headerRowIdx = 0;
  for (let i = 0; i < Math.min(10, rows.length); i++) {
    const cells = (rows[i] ?? []).map((c) => String(c ?? '').trim().toUpperCase());
    if (cells.includes('FECHA') || cells.includes('DATE')) {
      headerRowIdx = i;
      break;
    }
  }

  const rawHeaders = (rows[headerRowIdx] ?? []).map((h) => String(h ?? '').trim().toUpperCase());
  const dateIdx = rawHeaders.findIndex((h) => h === 'FECHA' || h === 'DATE');
  if (dateIdx === -1) return [];

  const weekIdx = rawHeaders.findIndex((h) => h === 'SEMANA' || h === 'WEEK');
  const monthIdxCol = rawHeaders.findIndex((h) => h === 'MES' || h === 'MONTH');

  const projectCols: Array<{ key: string; index: number }> = [];
  rawHeaders.forEach((header, idx) => {
    if (!header || IGNORED_HEADERS.has(header)) return;
    projectCols.push({ key: header, index: idx });
  });

  if (projectCols.length === 0) return [];

  const allProjectKeys = Array.from(
    new Set([...DEFAULT_PROJECT_KEYS, ...projectCols.map((c) => c.key)])
  );
  const byDate = new Map<string, ServerTripRecord>();

  for (let r = headerRowIdx + 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row || row.length === 0) continue;

    const parsedDate = parseDateValue(row[dateIdx]);
    if (!parsedDate) continue;

    const { year, month, day } = parsedDate;
    const dateObj = new Date(Date.UTC(year, month - 1, day));
    const jsDay = dateObj.getUTCDay();
    const weekdayIndex = jsDay === 0 ? 6 : jsDay - 1;

    const paddedMonth = String(month).padStart(2, '0');
    const paddedDay = String(day).padStart(2, '0');
    const dateKey = `${year}-${paddedMonth}-${paddedDay}`;
    const formattedDate = `${paddedDay}/${paddedMonth}/${year}`;

    const rawWeek = weekIdx >= 0 ? parseNumericCell(row[weekIdx]) : 0;
    const week = rawWeek > 0 ? rawWeek : getIsoWeek(year, month - 1, day);

    const rawMonthStr =
      monthIdxCol >= 0 ? String(row[monthIdxCol] ?? '').trim().toLowerCase() : '';
    const monthName = rawMonthStr || MONTHS_ES[month - 1] || '';

    const rowProjects: Record<string, number> = {};
    for (const k of allProjectKeys) rowProjects[k] = 0;
    for (const col of projectCols) {
      rowProjects[col.key] = parseNumericCell(row[col.index]);
    }

    const existing = byDate.get(dateKey);
    if (existing) {
      for (const k of allProjectKeys) {
        existing.projects[k] = (existing.projects[k] ?? 0) + (rowProjects[k] ?? 0);
      }
      existing.total = Object.values(existing.projects).reduce((a, b) => a + b, 0);
    } else {
      const total = Object.values(rowProjects).reduce((a, b) => a + b, 0);
      byDate.set(dateKey, {
        id: dateKey,
        dateKey,
        formattedDate,
        year,
        monthIndex: month - 1,
        monthName,
        week,
        dayOfMonth: day,
        weekdayIndex,
        weekdayShort: WEEKDAYS_SHORT_ES[weekdayIndex] ?? '',
        projects: rowProjects,
        total,
      });
    }
  }

  return Array.from(byDate.values()).sort((a, b) => a.dateKey.localeCompare(b.dateKey));
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current);
  return result;
}

function parseCsvText(csvText: string): ServerTripRecord[] {
  const cleanText = csvText.replace(/^\uFEFF/, '');
  const lines = cleanText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) return [];

  const firstLine = lines[0];
  const commaCount = (firstLine.match(/,/g) ?? []).length;
  const semiCount = (firstLine.match(/;/g) ?? []).length;
  const tabCount = (firstLine.match(/\t/g) ?? []).length;

  let delimiter = ',';
  if (tabCount > commaCount && tabCount > semiCount) delimiter = '\t';
  else if (semiCount > commaCount) delimiter = ';';

  const rows = lines.map((line) => splitCsvLine(line, delimiter));
  return parseSpreadsheetRows(rows);
}

function readSyncConfig(): SyncConfig {
  ensureDataDir();
  if (fs.existsSync(SYNC_CONFIG_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(SYNC_CONFIG_FILE, 'utf-8')) as Partial<SyncConfig>;
      return {
        sourceName: typeof parsed.sourceName === 'string' ? parsed.sourceName : 'DATOS_7e459219 (Base inicial)',
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
        rowCount: typeof parsed.rowCount === 'number' ? parsed.rowCount : 0,
        syncUrl: typeof parsed.syncUrl === 'string' ? parsed.syncUrl : '',
        intervalMinutes: typeof parsed.intervalMinutes === 'number' ? parsed.intervalMinutes : 0,
        syncOnPageLoad: typeof parsed.syncOnPageLoad === 'boolean' ? parsed.syncOnPageLoad : true,
        lastSyncStatus:
          parsed.lastSyncStatus === 'ok' || parsed.lastSyncStatus === 'error'
            ? parsed.lastSyncStatus
            : 'idle',
        lastSyncError: typeof parsed.lastSyncError === 'string' ? parsed.lastSyncError : null,
      };
    } catch {
      // Fallback below
    }
  }
  return {
    sourceName: 'DATOS_7e459219 (Base inicial)',
    updatedAt: new Date().toISOString(),
    rowCount: 0,
    syncUrl: '',
    intervalMinutes: 0,
    syncOnPageLoad: true,
    lastSyncStatus: 'idle',
    lastSyncError: null,
  };
}

function writeSyncConfig(config: SyncConfig): void {
  ensureDataDir();
  fs.writeFileSync(SYNC_CONFIG_FILE, JSON.stringify(config, null, 2), 'utf-8');
}

function readActiveDataset(): ServerTripRecord[] {
  ensureDataDir();
  if (fs.existsSync(ACTIVE_DATA_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(ACTIVE_DATA_FILE, 'utf-8'));
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed as ServerTripRecord[];
      }
    } catch {
      // Fall through to seed
    }
  }
  if (fs.existsSync(SEED_CSV_FILE)) {
    const csv = fs.readFileSync(SEED_CSV_FILE, 'utf-8');
    const seeded = parseCsvText(csv);
    fs.writeFileSync(ACTIVE_DATA_FILE, JSON.stringify(seeded), 'utf-8');
    const currentCfg = readSyncConfig();
    writeSyncConfig({
      ...currentCfg,
      rowCount: seeded.length,
    });
    return seeded;
  }
  return [];
}

function writeActiveDataset(records: ServerTripRecord[]): void {
  ensureDataDir();
  fs.writeFileSync(ACTIVE_DATA_FILE, JSON.stringify(records), 'utf-8');
}

// --- SECURITY: ADMIN AUTH & TOKEN VERIFICATION ---

function getEnvPasscode(): string | null {
  const val = process.env.ADMIN_PASSCODE?.trim();
  return val && val.length > 0 ? val : null;
}

function readStoredAdminAuth(): AdminAuthRecord | null {
  ensureDataDir();
  if (!fs.existsSync(ADMIN_AUTH_FILE)) return null;
  try {
    return JSON.parse(fs.readFileSync(ADMIN_AUTH_FILE, 'utf-8')) as AdminAuthRecord;
  } catch {
    return null;
  }
}

function verifyPasscode(candidate: string): boolean {
  const envPass = getEnvPasscode();
  if (envPass) {
    const a = crypto.createHash('sha256').update(candidate).digest();
    const b = crypto.createHash('sha256').update(envPass).digest();
    return crypto.timingSafeEqual(a, b);
  }
  const stored = readStoredAdminAuth();
  if (!stored) return false;
  const derived = crypto.scryptSync(candidate, stored.salt, 64);
  const expected = Buffer.from(stored.hash, 'hex');
  return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
}

function issueAdminToken(): string {
  const exp = Date.now() + 12 * 60 * 60 * 1000;
  const payload = Buffer.from(JSON.stringify({ role: 'admin', exp })).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyAdminToken(authHeader: string | undefined): boolean {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return false;
  const token = authHeader.slice(7).trim();
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return false;
  const payload = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;

  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8')) as {
      role?: string;
      exp?: number;
    };
    return decoded.role === 'admin' && typeof decoded.exp === 'number' && decoded.exp > Date.now();
  } catch {
    return false;
  }
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!verifyAdminToken(req.headers.authorization)) {
    res.status(401).json({ error: 'Se requiere autenticación de administrador para publicar cambios.' });
    return;
  }
  next();
}

// --- SECURITY: SAFE EXTERNAL URL VALIDATION & FETCH ---

function isPrivateOrReservedIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4) return true;
    const [a, b] = parts;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 127) return true; // 127.0.0.0/8
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
    if (a >= 224) return true; // Multicast / reserved
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === '::1' || lower === '::') return true;
    if (lower.startsWith('fc') || lower.startsWith('fd')) return true; // fc00::/7 ULA
    if (lower.startsWith('fe80:') || lower.startsWith('fe9') || lower.startsWith('fea') || lower.startsWith('feb')) {
      return true; // fe80::/10 link-local
    }
    if (lower.startsWith('::ffff:')) {
      const mappedV4 = lower.slice(7);
      return isPrivateOrReservedIp(mappedV4);
    }
    return false;
  }
  return true;
}

function normalizeCloudSpreadsheetUrl(rawUrl: string): string {
  const parsed = new URL(rawUrl.trim());
  // Convert Google Sheets /edit links into direct CSV export
  if (parsed.hostname === 'docs.google.com' && parsed.pathname.includes('/spreadsheets/d/')) {
    const match = /\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/.exec(parsed.pathname);
    if (match && !parsed.pathname.includes('/export') && !parsed.pathname.includes('/pub')) {
      const sheetId = match[1];
      const gidMatch = /gid=(\d+)/.exec(parsed.hash || parsed.search);
      const gidParam = gidMatch ? `&gid=${gidMatch[1]}` : '';
      return `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv${gidParam}`;
    }
  }
  // Convert Dropbox ?dl=0 to ?dl=1
  if (
    (parsed.hostname === 'www.dropbox.com' || parsed.hostname === 'dropbox.com') &&
    parsed.searchParams.get('dl') === '0'
  ) {
    parsed.searchParams.set('dl', '1');
    return parsed.toString();
  }
  return parsed.toString();
}

async function assertPublicHttpsUrl(urlStr: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(urlStr);
  } catch {
    throw new Error('La URL proporcionada no es válida.');
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('Por seguridad, solo se permiten enlaces HTTPS.');
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    throw new Error('No se permiten direcciones locales o internas.');
  }

  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      throw new Error('La dirección IP destino no está permitida.');
    }
    return parsed;
  }

  const records = await dns.lookup(host, { all: true });
  if (!records || records.length === 0) {
    throw new Error('No se pudo resolver el dominio de la URL.');
  }
  for (const rec of records) {
    if (isPrivateOrReservedIp(rec.address)) {
      throw new Error('El destino resuelve a una red privada no permitida.');
    }
  }

  return parsed;
}

async function fetchAndParseSpreadsheetUrl(rawUrl: string): Promise<{
  records: ServerTripRecord[];
  sourceName: string;
}> {
  const normalizedUrl = normalizeCloudSpreadsheetUrl(rawUrl);
  let currentUrl = (await assertPublicHttpsUrl(normalizedUrl)).toString();

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);

  try {
    let response: globalThis.Response | null = null;
    for (let redirects = 0; redirects < 4; redirects++) {
      await assertPublicHttpsUrl(currentUrl);
      const res = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          Accept:
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv,text/plain,*/*',
        },
      });

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location');
        if (!location) throw new Error('Redirección inválida desde el servidor origen.');
        currentUrl = new URL(location, currentUrl).toString();
        continue;
      }

      response = res;
      break;
    }

    if (!response) {
      throw new Error('Demasiadas redirecciones al consultar el enlace.');
    }
    if (!response.ok) {
      throw new Error(`El enlace respondió con estado HTTP ${response.status}.`);
    }

    const contentLength = Number(response.headers.get('content-length') || '0');
    if (contentLength > 10 * 1024 * 1024) {
      throw new Error('El archivo remoto supera el límite máximo permitido de 10 MB.');
    }

    const arrayBuffer = await response.arrayBuffer();
    if (arrayBuffer.byteLength > 10 * 1024 * 1024) {
      throw new Error('El archivo remoto supera el límite máximo permitido de 10 MB.');
    }

    const bytes = new Uint8Array(arrayBuffer);
    const isZipXlsx = bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b;

    let parsedRecords: ServerTripRecord[] = [];
    if (isZipXlsx) {
      const sheets = await readXlsxFile(Buffer.from(arrayBuffer));
      for (const sheet of sheets) {
        const candidate = parseSpreadsheetRows(sheet.data);
        if (candidate.length > 0) {
          parsedRecords = candidate;
          break;
        }
      }
    } else {
      const text = new TextDecoder('utf-8').decode(bytes);
      parsedRecords = parseCsvText(text);
    }

    if (parsedRecords.length === 0) {
      throw new Error(
        'No se detectaron columnas válidas (FECHA y proyectos) en el archivo remoto. Verifica que el enlace apunte a un archivo Excel (.xlsx) o CSV público.'
      );
    }

    const finalHost = new URL(currentUrl).hostname;
    return {
      records: parsedRecords,
      sourceName: `Sincronización (${finalHost})`,
    };
  } finally {
    clearTimeout(timer);
  }
}

let syncTimer: ReturnType<typeof setInterval> | null = null;
let inFlightSync: Promise<void> | null = null;
let lastLiveAttemptMs = 0;

function refreshSeedIfNewer(): void {
  const cfg = readSyncConfig();
  if (cfg.syncUrl || !cfg.sourceName.startsWith('DATOS_7e459219')) return;
  if (!fs.existsSync(SEED_CSV_FILE)) return;
  try {
    const seedStat = fs.statSync(SEED_CSV_FILE);
    const activeStat = fs.existsSync(ACTIVE_DATA_FILE) ? fs.statSync(ACTIVE_DATA_FILE) : null;
    if (!activeStat || seedStat.mtimeMs > activeStat.mtimeMs) {
      const csv = fs.readFileSync(SEED_CSV_FILE, 'utf-8');
      const seeded = parseCsvText(csv);
      if (seeded.length > 0) {
        writeActiveDataset(seeded);
        writeSyncConfig({
          ...cfg,
          updatedAt: new Date().toISOString(),
          rowCount: seeded.length,
          lastSyncStatus: 'ok',
          lastSyncError: null,
        });
      }
    }
  } catch {
    // Keep existing dataset if seed check fails
  }
}

async function runBackgroundSync(): Promise<void> {
  const cfg = readSyncConfig();
  if (!cfg.syncUrl) return;
  try {
    const { records, sourceName } = await fetchAndParseSpreadsheetUrl(cfg.syncUrl);
    writeActiveDataset(records);
    writeSyncConfig({
      ...cfg,
      sourceName,
      updatedAt: new Date().toISOString(),
      rowCount: records.length,
      lastSyncStatus: 'ok',
      lastSyncError: null,
    });
  } catch (err: unknown) {
    writeSyncConfig({
      ...cfg,
      lastSyncStatus: 'error',
      lastSyncError: err instanceof Error ? err.message : 'Error de sincronización',
    });
  }
}

async function syncFromConfiguredUrlWithCoalescing(): Promise<void> {
  if (inFlightSync) {
    await inFlightSync;
    return;
  }
  if (Date.now() - lastLiveAttemptMs < 5000) {
    return;
  }
  inFlightSync = (async () => {
    try {
      await runBackgroundSync();
    } finally {
      lastLiveAttemptMs = Date.now();
      inFlightSync = null;
    }
  })();
  await inFlightSync;
}

function scheduleBackgroundSync(intervalMinutes: number, syncUrl: string): void {
  if (syncTimer) {
    clearInterval(syncTimer);
    syncTimer = null;
  }
  if (syncUrl && intervalMinutes > 0) {
    const ms = Math.max(1, intervalMinutes) * 60 * 1000;
    syncTimer = setInterval(() => {
      void runBackgroundSync();
    }, ms);
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '12mb' }));

  // Initialize seed dataset & background schedule
  readActiveDataset();
  const initialCfg = readSyncConfig();
  scheduleBackgroundSync(initialCfg.intervalMinutes, initialCfg.syncUrl);

  // Public dataset endpoint: auto-refreshes fresh data on page startup
  app.get('/api/dataset', async (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const currentCfg = readSyncConfig();
    if (currentCfg.syncUrl && currentCfg.syncOnPageLoad !== false) {
      await syncFromConfiguredUrlWithCoalescing();
    } else if (!currentCfg.syncUrl) {
      refreshSeedIfNewer();
    }
    const records = readActiveDataset();
    const meta = readSyncConfig();
    res.json({
      records,
      meta: {
        ...meta,
        rowCount: records.length,
      },
    });
  });

  // Auth status endpoint
  app.get('/api/auth/status', (req: Request, res: Response) => {
    const envPass = getEnvPasscode();
    const stored = readStoredAdminAuth();
    const configured = Boolean(envPass || stored);
    res.json({
      configured,
      needsSetup: !configured,
      authenticated: verifyAdminToken(req.headers.authorization),
    });
  });

  // First-run atomic admin setup (only active when no passcode is configured)
  app.post('/api/auth/setup', (req: Request, res: Response) => {
    if (getEnvPasscode() || readStoredAdminAuth()) {
      res.status(409).json({ error: 'La clave de administrador ya fue configurada.' });
      return;
    }
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (passcode.length < 6) {
      res.status(400).json({ error: 'La clave debe tener al menos 6 caracteres.' });
      return;
    }
    ensureDataDir();
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(passcode, salt, 64).toString('hex');
    const record: AdminAuthRecord = {
      salt,
      hash,
      createdAt: new Date().toISOString(),
    };
    try {
      fs.writeFileSync(ADMIN_AUTH_FILE, JSON.stringify(record, null, 2), { flag: 'wx' });
    } catch {
      res.status(409).json({ error: 'La clave ya fue configurada.' });
      return;
    }
    res.json({ token: issueAdminToken() });
  });

  // Admin login
  app.post('/api/auth/login', (req: Request, res: Response) => {
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (!passcode || !verifyPasscode(passcode)) {
      res.status(401).json({ error: 'Clave de administrador incorrecta.' });
      return;
    }
    res.json({ token: issueAdminToken() });
  });

  // Protected: publish uploaded Excel/CSV dataset globally
  app.post('/api/dataset', requireAdmin, (req: Request, res: Response) => {
    const rawRecords = req.body?.records;
    const rawSource = typeof req.body?.sourceName === 'string' ? req.body.sourceName.trim() : 'Archivo Excel';

    if (!Array.isArray(rawRecords) || rawRecords.length === 0 || rawRecords.length > 10000) {
      res.status(400).json({ error: 'El conjunto de datos enviado no es válido.' });
      return;
    }

    const sanitized: ServerTripRecord[] = [];
    for (const item of rawRecords) {
      if (
        !item ||
        typeof item.dateKey !== 'string' ||
        typeof item.formattedDate !== 'string' ||
        typeof item.year !== 'number' ||
        typeof item.monthIndex !== 'number' ||
        typeof item.projects !== 'object'
      ) {
        res.status(400).json({ error: 'Estructura de fila inválida en el archivo.' });
        return;
      }
      const cleanProjects: Record<string, number> = {};
      for (const [k, v] of Object.entries(item.projects as Record<string, unknown>)) {
        const cleanKey = String(k).trim().toUpperCase().slice(0, 48);
        if (cleanKey) {
          cleanProjects[cleanKey] = parseNumericCell(v);
        }
      }
      const total = Object.values(cleanProjects).reduce((a, b) => a + b, 0);
      sanitized.push({
        id: String(item.dateKey).slice(0, 16),
        dateKey: String(item.dateKey).slice(0, 16),
        formattedDate: String(item.formattedDate).slice(0, 16),
        year: Number(item.year),
        monthIndex: Number(item.monthIndex),
        monthName: String(item.monthName || '').slice(0, 24),
        week: Number(item.week) || 1,
        dayOfMonth: Number(item.dayOfMonth) || 1,
        weekdayIndex: Number(item.weekdayIndex) || 0,
        weekdayShort: String(item.weekdayShort || '').slice(0, 12),
        projects: cleanProjects,
        total,
      });
    }

    writeActiveDataset(sanitized);
    const prevCfg = readSyncConfig();
    const nextCfg: SyncConfig = {
      ...prevCfg,
      sourceName: rawSource.slice(0, 80) || 'Archivo Excel',
      updatedAt: new Date().toISOString(),
      rowCount: sanitized.length,
      lastSyncStatus: 'ok',
      lastSyncError: null,
    };
    writeSyncConfig(nextCfg);

    res.json({ records: sanitized, meta: nextCfg });
  });

  // Protected: configure automatic URL sync & sync immediately
  app.post('/api/sync-config', requireAdmin, async (req: Request, res: Response) => {
    const syncUrl = typeof req.body?.syncUrl === 'string' ? req.body.syncUrl.trim() : '';
    const intervalMinutes = Number(req.body?.intervalMinutes ?? 0);
    const syncOnPageLoad = req.body?.syncOnPageLoad !== false;

    if (!Number.isFinite(intervalMinutes) || intervalMinutes < 0 || intervalMinutes > 1440) {
      res.status(400).json({ error: 'Intervalo de sincronización inválido.' });
      return;
    }

    if (!syncUrl) {
      const prevCfg = readSyncConfig();
      const nextCfg: SyncConfig = {
        ...prevCfg,
        syncUrl: '',
        intervalMinutes: 0,
        syncOnPageLoad,
        lastSyncStatus: 'idle',
        lastSyncError: null,
      };
      writeSyncConfig(nextCfg);
      scheduleBackgroundSync(0, '');
      res.json({ records: readActiveDataset(), meta: nextCfg });
      return;
    }

    try {
      const { records, sourceName } = await fetchAndParseSpreadsheetUrl(syncUrl);
      writeActiveDataset(records);
      lastLiveAttemptMs = Date.now();
      const nextCfg: SyncConfig = {
        sourceName,
        updatedAt: new Date().toISOString(),
        rowCount: records.length,
        syncUrl,
        intervalMinutes,
        syncOnPageLoad,
        lastSyncStatus: 'ok',
        lastSyncError: null,
      };
      writeSyncConfig(nextCfg);
      scheduleBackgroundSync(intervalMinutes, syncUrl);
      res.json({ records, meta: nextCfg });
    } catch (err: unknown) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'No se pudo sincronizar el enlace.',
      });
    }
  });

  // Protected: trigger manual sync from configured URL
  app.post('/api/sync-now', requireAdmin, async (_req: Request, res: Response) => {
    const cfg = readSyncConfig();
    if (!cfg.syncUrl) {
      res.status(400).json({ error: 'No hay una URL de sincronización configurada.' });
      return;
    }
    try {
      const { records, sourceName } = await fetchAndParseSpreadsheetUrl(cfg.syncUrl);
      writeActiveDataset(records);
      const nextCfg: SyncConfig = {
        ...cfg,
        sourceName,
        updatedAt: new Date().toISOString(),
        rowCount: records.length,
        lastSyncStatus: 'ok',
        lastSyncError: null,
      };
      writeSyncConfig(nextCfg);
      res.json({ records, meta: nextCfg });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al sincronizar.';
      writeSyncConfig({ ...cfg, lastSyncStatus: 'error', lastSyncError: msg });
      res.status(400).json({ error: msg });
    }
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  const distDir = path.resolve(process.cwd(), 'dist');
  const hasDistBuild = fs.existsSync(path.join(distDir, 'index.html'));
  const useProductionStatic =
    process.env.NODE_ENV === 'production' ||
    (process.env.npm_lifecycle_event === 'start' && hasDistBuild);

  if (!useProductionStatic) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
