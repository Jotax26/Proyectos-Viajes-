import readXlsxFile from 'read-excel-file/browser';
import type {
  DatasetMetadata,
  FilterState,
  ProjectKey,
  ProjectMeta,
  ProjectSummary,
  TripRecord,
} from '../types/trips';

export const PROJECTS: ProjectMeta[] = [
  { key: 'RONCO', label: 'Ronco', shortLabel: 'Ronco', color: '#2563EB' },
  { key: 'DESALOJO', label: 'Desalojo', shortLabel: 'Desalojo', color: '#0F766E' },
  { key: 'MAYA', label: 'Maya', shortLabel: 'Maya', color: '#D97706' },
  { key: 'PUZOLANA', label: 'Puzolana', shortLabel: 'Puzolana', color: '#4F46E5' },
  { key: 'DESALOJO DESARROLLO', label: 'Desalojo Desarrollo', shortLabel: 'Des. Desarr.', color: '#DC2626' },
  { key: 'AGREGADOS', label: 'Agregados', shortLabel: 'Agregados', color: '#059669' },
  { key: 'CEMENTO', label: 'Cemento', shortLabel: 'Cemento', color: '#64748B' },
  { key: 'CANASTA', label: 'Canasta', shortLabel: 'Canasta', color: '#0284C7' },
  { key: 'SEPARADORES', label: 'Separadores', shortLabel: 'Separadores', color: '#9333EA' },
  { key: 'CHIP', label: 'Chip', shortLabel: 'Chip', color: '#EA580C' },
  { key: 'ASEMUSA', label: 'Asemusa', shortLabel: 'Asemusa', color: '#DB2777' },
];

const EXTRA_PALETTE = [
  '#0891B2',
  '#65A30D',
  '#CA8A04',
  '#E11D48',
  '#7C3AED',
  '#0D9488',
  '#475569',
];

export const PROJECT_KEYS: ProjectKey[] = PROJECTS.map((p) => p.key);

export const MONTHS_ES = [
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

export const MONTHS_SHORT_ES = [
  'Ene',
  'Feb',
  'Mar',
  'Abr',
  'May',
  'Jun',
  'Jul',
  'Ago',
  'Sep',
  'Oct',
  'Nov',
  'Dic',
];

export const MONTHS_LABEL_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

export const WEEKDAYS_SHORT_ES = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
export const WEEKDAYS_FULL_ES = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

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

function formatProjectLabel(rawKey: string): string {
  return rawKey
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

export function buildProjectMetaList(records: TripRecord[]): ProjectMeta[] {
  const knownMap = new Map(PROJECTS.map((p) => [p.key, p]));
  const discovered = new Set<string>(PROJECT_KEYS);
  for (const r of records) {
    for (const k of Object.keys(r.projects)) {
      discovered.add(k);
    }
  }

  const result: ProjectMeta[] = [];
  let extraIdx = 0;
  for (const key of discovered) {
    const known = knownMap.get(key);
    if (known) {
      result.push(known);
    } else {
      const label = formatProjectLabel(key);
      result.push({
        key,
        label,
        shortLabel: label.length > 13 ? `${label.slice(0, 12)}.` : label,
        color: EXTRA_PALETTE[extraIdx % EXTRA_PALETTE.length],
      });
      extraIdx += 1;
    }
  }
  return result;
}

function parseNumericCell(raw: unknown): number {
  if (raw === null || raw === undefined) return 0;
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw >= 0 ? raw : 0;
  }
  const trimmed = String(raw).trim();
  if (!trimmed || trimmed.toUpperCase() === 'O' || trimmed === '-') return 0;
  const normalized = trimmed.replace(',', '.');
  const parsed = Number(normalized);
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
    // Match D/M/YYYY or D-M-YYYY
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
    // Match YYYY-MM-DD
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

export function parseSpreadsheetRows(rows: unknown[][]): TripRecord[] {
  if (!rows || rows.length < 2) return [];

  // Auto-detect header row (first row containing FECHA or DATE)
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

  const allProjectKeys = Array.from(new Set([...PROJECT_KEYS, ...projectCols.map((c) => c.key)]));
  const byDate = new Map<string, TripRecord>();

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

export function parseTripsCsv(csvText: string): TripRecord[] {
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

export async function parseExcelOrCsvFile(
  file: File
): Promise<Array<{ sheetName: string; records: TripRecord[] }>> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.csv') || lower.endsWith('.tsv') || lower.endsWith('.txt')) {
    const text = await file.text();
    const records = parseTripsCsv(text);
    return [{ sheetName: file.name, records }];
  }

  if (lower.endsWith('.xlsx')) {
    const sheets = await readXlsxFile(file);
    return sheets.map((s) => ({
      sheetName: s.sheet,
      records: parseSpreadsheetRows(s.data),
    }));
  }

  throw new Error(
    'Formato no compatible. Sube un archivo Excel (.xlsx) o CSV (.csv).'
  );
}

const STATIC_SYNC_URL_STORAGE_KEY = 'viajes.staticSyncUrl';

export const DEFAULT_PUBLIC_SHEET_URL =
  (typeof import.meta !== 'undefined' &&
    typeof import.meta.env !== 'undefined' &&
    typeof import.meta.env.VITE_SHEET_URL === 'string' &&
    import.meta.env.VITE_SHEET_URL.trim()) ||
  'https://docs.google.com/spreadsheets/d/e/2PACX-1vS90T6GP7XTrUf0R2nf4BX588-ogWeHQw5r_NO2fU5OwpExoqbDY9Yfa5zHhRs7l-I8r3Yv51Y4_Sla/pub?output=csv';

export function normalizePublicSpreadsheetUrl(rawUrl: string): string {
  const parsed = new URL(rawUrl.trim());
  if (parsed.protocol !== 'https:') {
    throw new Error('Por seguridad, solo se permiten enlaces HTTPS.');
  }
  if (parsed.hostname === 'docs.google.com' && parsed.pathname.includes('/spreadsheets/d/')) {
    const match = /\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/.exec(parsed.pathname);
    if (match && !parsed.pathname.includes('/export') && !parsed.pathname.includes('/pub')) {
      const sheetId = match[1];
      const gidMatch = /gid=(\d+)/.exec(parsed.hash || parsed.search);
      const gidParam = gidMatch ? `&gid=${gidMatch[1]}` : '';
      return `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv${gidParam}`;
    }
  }
  return parsed.toString();
}

export function getSavedStaticSyncUrl(): string {
  try {
    const saved = localStorage.getItem(STATIC_SYNC_URL_STORAGE_KEY);
    if (saved && saved.trim()) return saved.trim();
  } catch {
    // Ignore storage restrictions
  }
  return DEFAULT_PUBLIC_SHEET_URL;
}

export function saveStaticSyncUrl(url: string): void {
  try {
    const trimmed = url.trim();
    if (trimmed) {
      localStorage.setItem(STATIC_SYNC_URL_STORAGE_KEY, trimmed);
    } else {
      localStorage.removeItem(STATIC_SYNC_URL_STORAGE_KEY);
    }
  } catch {
    // Ignore storage restrictions
  }
}

export async function fetchPublicSpreadsheetDirect(rawUrl: string): Promise<TripRecord[]> {
  const normalized = normalizePublicSpreadsheetUrl(rawUrl);
  const url = new URL(normalized);
  url.searchParams.set('_ts', String(Date.now()));

  const response = await fetch(url.toString(), { cache: 'no-store' });
  if (!response.ok) {
    throw new Error(`No se pudo consultar el enlace (${response.status}).`);
  }

  const buffer = await response.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const isZipXlsx = bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b;

  if (isZipXlsx) {
    const sheets = await readXlsxFile(buffer);
    for (const sheet of sheets) {
      const candidate = parseSpreadsheetRows(sheet.data);
      if (candidate.length > 0) return candidate;
    }
    return [];
  }

  const csvText = new TextDecoder('utf-8').decode(bytes);
  return parseTripsCsv(csvText);
}

export async function fetchTripsDataset(): Promise<{
  records: TripRecord[];
  meta: DatasetMetadata;
}> {
  // 1. Try Express backend API when running with server.ts
  try {
    const apiRes = await fetch(`/api/dataset?_ts=${Date.now()}`, {
      cache: 'no-store',
    });
    const contentType = apiRes.headers.get('content-type') || '';
    if (apiRes.ok && contentType.includes('application/json')) {
      const payload = (await apiRes.json()) as {
        records?: TripRecord[];
        meta?: DatasetMetadata;
      };
      if (Array.isArray(payload.records) && payload.records.length > 0 && payload.meta) {
        return { records: payload.records, meta: payload.meta };
      }
    }
  } catch {
    // Fallback to direct public spreadsheet / static asset when backend API is unavailable
  }

  // 2. Static hosting mode (e.g. GitHub Pages): fetch live from public Google Sheets CSV
  const staticUrl = getSavedStaticSyncUrl();
  if (staticUrl) {
    try {
      const liveRecords = await fetchPublicSpreadsheetDirect(staticUrl);
      if (liveRecords.length > 0) {
        return {
          records: liveRecords,
          meta: {
            sourceName: 'Google Sheets (En vivo)',
            updatedAt: new Date().toISOString(),
            rowCount: liveRecords.length,
            syncUrl: staticUrl,
            intervalMinutes: 0,
            syncOnPageLoad: true,
            lastSyncStatus: 'ok',
            lastSyncError: null,
          },
        };
      }
    } catch {
      // Fallback to bundled CSV snapshot if remote sheet is unreachable
    }
  }

  // 3. Offline / bundled snapshot fallback
  const response = await fetch(`./assets/aistudio/DATOS_7e459219?_ts=${Date.now()}`, {
    cache: 'no-store',
  });
  if (!response.ok) {
    throw new Error(`No se pudo cargar el archivo de datos (${response.status})`);
  }
  const text = await response.text();
  const records = parseTripsCsv(text);
  return {
    records,
    meta: {
      sourceName: 'DATOS_7e459219 (Base inicial)',
      updatedAt: new Date().toISOString(),
      rowCount: records.length,
      syncUrl: staticUrl,
      intervalMinutes: 0,
      syncOnPageLoad: true,
      lastSyncStatus: 'idle',
      lastSyncError: null,
    },
  };
}

export function getActiveProjectKeys(
  selectedProjects: ProjectKey[],
  allProjects: ProjectMeta[] = PROJECTS
): ProjectKey[] {
  return selectedProjects.length > 0
    ? selectedProjects
    : allProjects.map((p) => p.key);
}

export function getRecordTotalForProjects(record: TripRecord, activeProjects: ProjectKey[]): number {
  let sum = 0;
  for (const key of activeProjects) {
    sum += record.projects[key] ?? 0;
  }
  return sum;
}

export function applyFilters(
  records: TripRecord[],
  filters: FilterState,
  allProjects: ProjectMeta[] = PROJECTS
): TripRecord[] {
  const activeProjects = getActiveProjectKeys(filters.selectedProjects, allProjects);

  return records.filter((rec) => {
    if (filters.year !== 'all' && rec.year !== filters.year) return false;
    if (filters.month !== 'all' && rec.monthIndex !== filters.month) return false;
    if (filters.week !== 'all' && rec.week !== filters.week) return false;
    if (filters.weekday !== 'all' && rec.weekdayIndex !== filters.weekday) return false;
    if (filters.dateFrom && rec.dateKey < filters.dateFrom) return false;
    if (filters.dateTo && rec.dateKey > filters.dateTo) return false;

    if (filters.onlyActiveDays) {
      const total = getRecordTotalForProjects(rec, activeProjects);
      if (total <= 0) return false;
    }

    return true;
  });
}

export function summarizeProjects(
  records: TripRecord[],
  activeProjects: ProjectKey[],
  allProjects: ProjectMeta[] = PROJECTS
): ProjectSummary[] {
  const grandTotal = records.reduce(
    (sum, r) => sum + getRecordTotalForProjects(r, activeProjects),
    0
  );

  return allProjects
    .filter((meta) => activeProjects.includes(meta.key))
    .map((meta) => {
      let total = 0;
      let activeDays = 0;
      let maxDayTrips = 0;
      let maxDayDate = '';
      let trips2025 = 0;
      let trips2026 = 0;

      for (const rec of records) {
        const val = rec.projects[meta.key] ?? 0;
        total += val;
        if (val > 0) activeDays += 1;
        if (val > maxDayTrips) {
          maxDayTrips = val;
          maxDayDate = rec.formattedDate;
        }
        if (rec.year === 2025) trips2025 += val;
        if (rec.year === 2026) trips2026 += val;
      }

      return {
        meta,
        total,
        sharePct: grandTotal > 0 ? (total / grandTotal) * 100 : 0,
        activeDays,
        avgPerActiveDay: activeDays > 0 ? total / activeDays : 0,
        maxDayTrips,
        maxDayDate,
        trips2025,
        trips2026,
      };
    })
    .sort((a, b) => b.total - a.total);
}

export function formatNumberEs(value: number, decimals = 0): string {
  return new Intl.NumberFormat('es-ES', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
}

export function exportFilteredCsv(records: TripRecord[], activeProjects: ProjectKey[]): void {
  const headers = ['FECHA', 'SEMANA', 'MES', 'AÑO', 'DIA_SEMANA', ...activeProjects, 'TOTAL_SELECCION'];
  const rows = records.map((rec) => {
    const projectCols = activeProjects.map((k) => rec.projects[k] ?? 0);
    const rowTotal = projectCols.reduce((a, b) => a + b, 0);
    return [
      rec.formattedDate,
      rec.week,
      rec.monthName,
      rec.year,
      rec.weekdayShort,
      ...projectCols,
      rowTotal,
    ].join(',');
  });

  const csvContent = '\uFEFF' + [headers.join(','), ...rows].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `viajes_por_proyecto_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
