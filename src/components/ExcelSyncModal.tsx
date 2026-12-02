import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  CloudDownload,
  Copy,
  FileSpreadsheet,
  Globe,
  Link2,
  Lock,
  RefreshCw,
  Upload,
  X,
} from 'lucide-react';
import {
  fetchPublicSpreadsheetDirect,
  formatNumberEs,
  normalizePublicSpreadsheetUrl,
  parseExcelOrCsvFile,
  saveStaticSyncUrl,
} from '../data/tripsData';
import type { FileSystemHandleLike } from '../data/localHandleStore';
import type { AuthStatus, DatasetMetadata, TripRecord } from '../types/trips';

interface ExcelSyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  datasetMeta: DatasetMetadata;
  adminToken: string | null;
  linkedHandle: FileSystemHandleLike | null;
  onLinkedHandleChange: (handle: FileSystemHandleLike | null) => void;
  onSetAdminToken: (token: string | null) => void;
  onApplyLocalRecords: (records: TripRecord[], sourceName: string) => void;
  onServerDatasetUpdated: (records: TripRecord[], meta: DatasetMetadata) => void;
}

type ModalTab = 'file' | 'cloud' | 'publish';

interface ParsedSheetOption {
  sheetName: string;
  records: TripRecord[];
}

export const ExcelSyncModal: React.FC<ExcelSyncModalProps> = ({
  isOpen,
  onClose,
  datasetMeta,
  adminToken,
  linkedHandle,
  onLinkedHandleChange,
  onSetAdminToken,
  onApplyLocalRecords,
  onServerDatasetUpdated,
}) => {
  const [activeTab, setActiveTab] = useState<ModalTab>('file');
  const [parsedSheets, setParsedSheets] = useState<ParsedSheetOption[]>([]);
  const [selectedSheetIdx, setSelectedSheetIdx] = useState(0);
  const [pendingFileName, setPendingFileName] = useState('');
  const [localAutoWatch, setLocalAutoWatch] = useState(false);

  const [syncUrl, setSyncUrl] = useState(datasetMeta.syncUrl || '');
  const [intervalMinutes, setIntervalMinutes] = useState<number>(
    datasetMeta.intervalMinutes || 15
  );
  const [syncOnPageLoad, setSyncOnPageLoad] = useState<boolean>(
    datasetMeta.syncOnPageLoad !== false
  );

  const [authStatus, setAuthStatus] = useState<AuthStatus>({
    configured: true,
    needsSetup: false,
    authenticated: Boolean(adminToken),
  });
  const [passcodeInput, setPasscodeInput] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [serverAvailable, setServerAvailable] = useState(true);

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setSyncUrl(datasetMeta.syncUrl || '');
    setIntervalMinutes(datasetMeta.intervalMinutes || 15);
    setSyncOnPageLoad(datasetMeta.syncOnPageLoad !== false);
    setFeedback(null);

    const headers: Record<string, string> = {};
    if (adminToken) headers.Authorization = `Bearer ${adminToken}`;
    fetch('/api/auth/status', { headers })
      .then(async (r) => {
        const ct = r.headers.get('content-type') || '';
        if (!r.ok || !ct.includes('application/json')) {
          setServerAvailable(false);
          return null;
        }
        setServerAvailable(true);
        return (await r.json()) as AuthStatus;
      })
      .then((data: AuthStatus | null) => {
        if (data) setAuthStatus(data);
      })
      .catch(() => {
        setServerAvailable(false);
      });
  }, [isOpen, adminToken, datasetMeta.syncUrl, datasetMeta.intervalMinutes, datasetMeta.syncOnPageLoad]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  // Optional auto-reload from linked local file while tab is open
  useEffect(() => {
    if (!linkedHandle || !localAutoWatch) return;
    const timer = setInterval(async () => {
      try {
        const file = await linkedHandle.getFile();
        const sheets = await parseExcelOrCsvFile(file);
        const valid = sheets.find((s) => s.records.length > 0);
        if (valid) {
          onApplyLocalRecords(valid.records, `${file.name} (Auto)`);
        }
      } catch {
        // Ignore transient read error while Excel saves
      }
    }, 30000);
    return () => clearInterval(timer);
  }, [linkedHandle, localAutoWatch, onApplyLocalRecords]);

  if (!isOpen) return null;

  const selectedSheet = parsedSheets[selectedSheetIdx] ?? null;

  const handleFileSelected = async (file: File) => {
    setBusy(true);
    setFeedback(null);
    try {
      const sheets = await parseExcelOrCsvFile(file);
      const nonEmpty = sheets.filter((s) => s.records.length > 0);
      if (nonEmpty.length === 0) {
        throw new Error(
          'No se encontraron filas con columna FECHA y columnas de proyectos en el archivo.'
        );
      }
      setParsedSheets(nonEmpty);
      setSelectedSheetIdx(0);
      setPendingFileName(file.name);
      setFeedback({
        type: 'ok',
        text: `Archivo leído correctamente: ${formatNumberEs(nonEmpty[0].records.length)} días detectados.`,
      });
    } catch (err: unknown) {
      setParsedSheets([]);
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo leer el archivo.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleLinkLocalFile = async () => {
    setFeedback(null);
    const picker = (window as unknown as {
      showOpenFilePicker?: (opts: unknown) => Promise<FileSystemHandleLike[]>;
    }).showOpenFilePicker;

    if (!picker) {
      fileInputRef.current?.click();
      return;
    }

    try {
      const [handle] = await picker({
        multiple: false,
        types: [
          {
            description: 'Hojas de cálculo Excel y CSV',
            accept: {
              'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
              'text/csv': ['.csv'],
            },
          },
        ],
      });
      if (!handle) return;
      onLinkedHandleChange(handle);
      const file = await handle.getFile();
      await handleFileSelected(file);
    } catch (err: unknown) {
      // User cancelled or iframe blocks File System Access API
      if (err instanceof Error && err.name === 'SecurityError') {
        fileInputRef.current?.click();
      }
    }
  };

  const handleReloadLinkedFile = async () => {
    if (!linkedHandle) return;
    const file = await linkedHandle.getFile();
    await handleFileSelected(file);
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passcodeInput.trim()) return;
    setAuthLoading(true);
    setFeedback(null);
    try {
      const endpoint = authStatus.needsSetup ? '/api/auth/setup' : '/api/auth/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: passcodeInput.trim() }),
      });
      const data = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !data.token) {
        throw new Error(data.error || 'No se pudo validar la clave.');
      }
      onSetAdminToken(data.token);
      setAuthStatus({ configured: true, needsSetup: false, authenticated: true });
      setPasscodeInput('');
      setFeedback({ type: 'ok', text: 'Sesión de publicación desbloqueada.' });
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error de autenticación.',
      });
    } finally {
      setAuthLoading(false);
    }
  };

  const handlePublishFileToServer = async () => {
    if (!selectedSheet || !adminToken) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/dataset', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          records: selectedSheet.records,
          sourceName: `${pendingFileName}${parsedSheets.length > 1 ? ` (${selectedSheet.sheetName})` : ''}`,
        }),
      });
      const data = (await res.json()) as {
        records?: TripRecord[];
        meta?: DatasetMetadata;
        error?: string;
      };
      if (!res.ok || !data.records || !data.meta) {
        if (res.status === 401) {
          onSetAdminToken(null);
          setAuthStatus((s) => ({ ...s, authenticated: false }));
        }
        throw new Error(data.error || 'No se pudo publicar el archivo en el servidor.');
      }
      onServerDatasetUpdated(data.records, data.meta);
      setFeedback({
        type: 'ok',
        text: 'Datos publicados. Cualquier persona que consulte la página web verá esta actualización.',
      });
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error al publicar datos.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveStaticUrlSync = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const cleaned = syncUrl.trim();
      if (!cleaned) {
        saveStaticSyncUrl('');
        setFeedback({ type: 'ok', text: 'Enlace personalizado eliminado en este navegador.' });
        return;
      }
      const normalized = normalizePublicSpreadsheetUrl(cleaned);
      const records = await fetchPublicSpreadsheetDirect(normalized);
      if (records.length === 0) {
        throw new Error('No se encontraron columnas válidas (FECHA y proyectos) en ese enlace.');
      }
      saveStaticSyncUrl(normalized);
      onServerDatasetUpdated(records, {
        sourceName: 'Google Sheets (En vivo)',
        updatedAt: new Date().toISOString(),
        rowCount: records.length,
        syncUrl: normalized,
        intervalMinutes: 0,
        syncOnPageLoad: true,
        lastSyncStatus: 'ok',
        lastSyncError: null,
      });
      setFeedback({
        type: 'ok',
        text: `Sincronizado directamente en el navegador (${formatNumberEs(records.length)} días).`,
      });
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo leer el enlace desde el navegador.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveCloudSync = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!serverAvailable) {
      await handleSaveStaticUrlSync(e);
      return;
    }
    if (!adminToken) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/sync-config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          syncUrl: syncUrl.trim(),
          intervalMinutes,
          syncOnPageLoad,
        }),
      });
      const data = (await res.json()) as {
        records?: TripRecord[];
        meta?: DatasetMetadata;
        error?: string;
      };
      if (!res.ok || !data.records || !data.meta) {
        if (res.status === 401) {
          onSetAdminToken(null);
          setAuthStatus((s) => ({ ...s, authenticated: false }));
        }
        throw new Error(data.error || 'No se pudo configurar la sincronización.');
      }
      onServerDatasetUpdated(data.records, data.meta);
      setFeedback({
        type: 'ok',
        text: syncUrl.trim()
          ? `Sincronizado correctamente (${formatNumberEs(data.records.length)} días).`
          : 'Sincronización automática desactivada.',
      });
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error al sincronizar.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSyncNow = async () => {
    if (!serverAvailable && datasetMeta.syncUrl) {
      setBusy(true);
      setFeedback(null);
      try {
        const records = await fetchPublicSpreadsheetDirect(datasetMeta.syncUrl);
        if (records.length === 0) throw new Error('Sin registros válidos en el enlace.');
        onServerDatasetUpdated(records, {
          ...datasetMeta,
          sourceName: 'Google Sheets (En vivo)',
          updatedAt: new Date().toISOString(),
          rowCount: records.length,
          lastSyncStatus: 'ok',
          lastSyncError: null,
        });
        setFeedback({
          type: 'ok',
          text: `Datos actualizados (${formatNumberEs(records.length)} días).`,
        });
      } catch (err: unknown) {
        setFeedback({
          type: 'error',
          text: err instanceof Error ? err.message : 'Error al sincronizar.',
        });
      } finally {
        setBusy(false);
      }
      return;
    }

    if (!adminToken) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/sync-now', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const data = (await res.json()) as {
        records?: TripRecord[];
        meta?: DatasetMetadata;
        error?: string;
      };
      if (!res.ok || !data.records || !data.meta) {
        throw new Error(data.error || 'Error al sincronizar.');
      }
      onServerDatasetUpdated(data.records, data.meta);
      setFeedback({
        type: 'ok',
        text: `Datos actualizados desde el enlace (${formatNumberEs(data.records.length)} días).`,
      });
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error al sincronizar.',
      });
    } finally {
      setBusy(false);
    }
  };

  const publicUrl = typeof window !== 'undefined' ? window.location.origin : '';
  const isDevPreviewUrl =
    typeof window !== 'undefined' && window.location.hostname.startsWith('ais-dev-');

  const copyPublicUrl = () => {
    if (!publicUrl) return;
    void navigator.clipboard?.writeText(publicUrl);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 2000);
  };

  const renderAdminGate = () => (
    <form
      onSubmit={handleAuthSubmit}
      className="rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/60 space-y-3"
    >
      <div className="flex items-start gap-2.5">
        <Lock className="h-4 w-4 text-slate-600 dark:text-slate-300 mt-0.5 shrink-0" aria-hidden="true" />
        <div>
          <p className="text-xs font-semibold text-slate-900 dark:text-white">
            {authStatus.needsSetup
              ? 'Configura una clave de administrador (primera vez)'
              : 'Desbloquear publicación en la web'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {authStatus.needsSetup
              ? 'Esta clave protegerá el botón de publicar cambios para que solo tú puedas actualizar los datos visibles en la web.'
              : 'Ingresa la clave de administrador para guardar cambios en el servidor web.'}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <input
          type="password"
          required
          minLength={6}
          value={passcodeInput}
          onChange={(e) => setPasscodeInput(e.target.value)}
          placeholder={authStatus.needsSetup ? 'Crea una clave (mín. 6 caracteres)' : 'Clave de administrador'}
          className="h-9 flex-1 min-w-[200px] rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-600 dark:bg-slate-900 dark:text-white"
        />
        <button
          type="submit"
          disabled={authLoading}
          className="h-9 rounded-lg bg-slate-900 px-4 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500 cursor-pointer whitespace-nowrap"
        >
          {authLoading
            ? 'Validando...'
            : authStatus.needsSetup
              ? 'Guardar clave'
              : 'Desbloquear'}
        </button>
      </div>
    </form>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="excel-sync-title"
    >
      <div className="w-full max-w-2xl rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="h-5 w-5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            <div>
              <h2 id="excel-sync-title" className="font-display text-base font-bold text-slate-900 dark:text-white">
                Actualizar datos desde Excel y Publicación Web
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Origen actual: {datasetMeta.sourceName} · {formatNumberEs(datasetMeta.rowCount)} días
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-slate-200 bg-slate-50/70 px-6 dark:border-slate-800 dark:bg-slate-950/40">
          {(
            [
              { id: 'file', label: 'Subir Excel (.xlsx / .csv)', icon: Upload },
              { id: 'cloud', label: 'Auto-sincronizar URL', icon: CloudDownload },
              { id: 'publish', label: 'Página web pública', icon: Globe },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  setFeedback(null);
                }}
                className={`inline-flex items-center gap-2 border-b-2 px-4 py-3 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'border-blue-600 text-blue-700 dark:border-blue-400 dark:text-blue-400'
                    : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Content */}
        <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto">
          {feedback && (
            <div
              role="status"
              className={`rounded-lg border px-3.5 py-2.5 text-xs font-medium ${
                feedback.type === 'ok'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300'
                  : 'border-red-200 bg-red-50 text-red-800 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300'
              }`}
            >
              {feedback.text}
            </div>
          )}

          {/* TAB 1: LOCAL EXCEL FILE */}
          {activeTab === 'file' && (
            <div className="space-y-4">
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const file = e.dataTransfer.files?.[0];
                  if (file) void handleFileSelected(file);
                }}
                className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 px-6 py-7 text-center dark:border-slate-700 dark:bg-slate-800/30"
              >
                <FileSpreadsheet className="h-8 w-8 text-blue-600 dark:text-blue-400 mb-2" aria-hidden="true" />
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  Arrastra tu archivo Excel (.xlsx) o CSV aquí
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-md">
                  Debe incluir la columna FECHA y las columnas de viajes por proyecto (RONCO, MAYA, PUZOLANA, DESALOJO, etc.).
                </p>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.csv,.tsv,.txt"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleFileSelected(file);
                  }}
                />

                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 cursor-pointer"
                  >
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Seleccionar archivo</span>
                  </button>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleLinkLocalFile()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                  >
                    <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Vincular Excel local</span>
                  </button>
                </div>
              </div>

              {linkedHandle && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs dark:border-slate-700 dark:bg-slate-800/50">
                  <div>
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      Archivo vinculado: {linkedHandle.name}
                    </span>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Se intentará recargar automáticamente cada vez que abras la página web.
                    </p>
                    <label className="mt-1 flex items-center gap-2 text-slate-600 dark:text-slate-400 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={localAutoWatch}
                        onChange={(e) => setLocalAutoWatch(e.target.checked)}
                        className="rounded border-slate-300 text-blue-600"
                      />
                      <span>Re-leer cambios locales cada 30 segundos</span>
                    </label>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleReloadLinkedFile()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Recargar ahora</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onLinkedHandleChange(null)}
                      className="inline-flex items-center rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300 cursor-pointer"
                    >
                      Desvincular
                    </button>
                  </div>
                </div>
              )}

              {selectedSheet && (
                <div className="space-y-4 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-bold text-slate-900 dark:text-white">
                        Vista previa lista ({pendingFileName})
                      </p>
                      <p className="text-xs font-mono-num text-slate-500 dark:text-slate-400">
                        {formatNumberEs(selectedSheet.records.length)} días ·{' '}
                        {selectedSheet.records[0]?.formattedDate} al{' '}
                        {selectedSheet.records[selectedSheet.records.length - 1]?.formattedDate}
                      </p>
                    </div>

                    {parsedSheets.length > 1 && (
                      <select
                        aria-label="Seleccionar hoja de Excel"
                        value={selectedSheetIdx}
                        onChange={(e) => setSelectedSheetIdx(Number(e.target.value))}
                        className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      >
                        {parsedSheets.map((s, idx) => (
                          <option key={s.sheetName} value={idx}>
                            Hoja: {s.sheetName} ({s.records.length} días)
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onApplyLocalRecords(selectedSheet.records, pendingFileName);
                        setFeedback({
                          type: 'ok',
                          text: 'Vista previa aplicada en tu navegador.',
                        });
                      }}
                      className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                    >
                      Previsualizar solo aquí
                    </button>

                    {serverAvailable && authStatus.authenticated && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handlePublishFileToServer()}
                        className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50 cursor-pointer"
                      >
                        {busy ? 'Publicando...' : 'Publicar actualización en la web'}
                      </button>
                    )}
                  </div>

                  {serverAvailable && !authStatus.authenticated && renderAdminGate()}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: AUTOMATIC CLOUD URL SYNC */}
          {activeTab === 'cloud' && (
            <div className="space-y-4">
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-300 space-y-1.5">
                <p className="font-semibold text-slate-900 dark:text-white">
                  Cómo automatizar la actualización sin subir archivos manualmente:
                </p>
                <p>
                  1. Si usas <strong>Google Sheets</strong>: pega el enlace de tu hoja o usa <em>Archivo → Compartir → Publicar en la web (CSV)</em>.
                </p>
                <p>
                  2. Si tu archivo está en <strong>OneDrive, SharePoint o Dropbox</strong>: pega el enlace público de descarga directa del archivo <code className="font-mono-num">.xlsx</code>.
                </p>
                {!serverAvailable && (
                  <p className="text-blue-700 dark:text-blue-300 pt-1">
                    Modo estático activo (GitHub Pages): el enlace predeterminado de Google Sheets se consulta directo al abrir la página sin necesidad de servidor.
                  </p>
                )}
              </div>

              {serverAvailable && !authStatus.authenticated ? (
                renderAdminGate()
              ) : (
                <form onSubmit={handleSaveCloudSync} className="space-y-4">
                  <div>
                    <label htmlFor="sync-url" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      URL pública del Excel (.xlsx) o Google Sheets
                    </label>
                    <input
                      id="sync-url"
                      type="url"
                      placeholder="https://docs.google.com/spreadsheets/d/.../edit"
                      value={syncUrl}
                      onChange={(e) => setSyncUrl(e.target.value)}
                      className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor="sync-interval" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Frecuencia automática del servidor
                      </label>
                      <select
                        id="sync-interval"
                        value={intervalMinutes}
                        onChange={(e) => setIntervalMinutes(Number(e.target.value))}
                        className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      >
                        <option value={0}>Manual (solo al pulsar sincronizar)</option>
                        <option value={5}>Cada 5 minutos</option>
                        <option value={15}>Cada 15 minutos</option>
                        <option value={30}>Cada 30 minutos</option>
                        <option value={60}>Cada 1 hora</option>
                      </select>
                    </div>

                    <div className="flex items-end gap-2">
                      <button
                        type="submit"
                        disabled={busy}
                        className="h-9 flex-1 rounded-lg bg-blue-600 px-4 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                      >
                        {busy ? 'Sincronizando...' : 'Guardar y sincronizar'}
                      </button>

                      {datasetMeta.syncUrl && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleSyncNow()}
                          title="Sincronizar ahora"
                          className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
                        >
                          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>

                  <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={syncOnPageLoad}
                      onChange={(e) => setSyncOnPageLoad(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                    />
                    <span>Actualizar automáticamente cada vez que se abra la página web</span>
                  </label>
                </form>
              )}

              {datasetMeta.lastSyncError && (
                <p className="text-xs text-red-600 dark:text-red-400">
                  Último aviso de sincronización: {datasetMeta.lastSyncError}
                </p>
              )}
            </div>
          )}

          {/* TAB 3: PUBLIC WEB PAGE */}
          {activeTab === 'publish' && (
            <div className="space-y-4">
              {isDevPreviewUrl && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200 space-y-1.5">
                  <p className="font-semibold">
                    Estás viendo el enlace temporal de desarrollo (ais-dev)
                  </p>
                  <p className="leading-relaxed">
                    Esta dirección solo funciona mientras tienes Google AI Studio abierto; si la abres fuera cuando el editor está cerrado, se quedará en la pantalla de carga hasta que vuelvas a abrir AI Studio.
                  </p>
                  <p className="leading-relaxed">
                    Para usar o compartir una página web independiente que no dependa del editor, publica la app desde el botón <strong>Share / Publish</strong> (arriba en Google AI Studio) y usa el enlace publicado.
                  </p>
                </div>
              )}

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40 space-y-3">
                <p className="text-xs font-semibold text-slate-900 dark:text-white">
                  {isDevPreviewUrl ? 'Enlace de vista previa actual (solo con AI Studio abierto)' : 'Enlace de consulta web'}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={publicUrl}
                    aria-label="URL del dashboard"
                    className="h-9 flex-1 rounded-lg border border-slate-200 bg-white px-3 font-mono-num text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  />
                  <button
                    type="button"
                    onClick={copyPublicUrl}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 cursor-pointer"
                  >
                    {copiedUrl ? (
                      <>
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Copiado</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Copiar enlace</span>
                      </>
                    )}
                  </button>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Al abrir la página publicada (mediante <strong>GitHub Pages</strong> gratis o <strong>Share / Publish</strong> en AI Studio), cualquier visitante podrá consultar los KPIs, gráficos y filtros leyendo los últimos datos de Google Sheets automáticamente al abrir la página.
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/60 space-y-2 text-xs text-slate-600 dark:text-slate-300">
                <p className="font-semibold text-slate-900 dark:text-white">
                  Publicación gratuita en GitHub Pages (ya preconfigurada)
                </p>
                <p>1. Exporta o sube este proyecto a un repositorio de GitHub (botón de GitHub en AI Studio).</p>
                <p>2. En tu repositorio ve a <strong>Settings → Pages</strong> y en <em>Source</em> elige <strong>GitHub Actions</strong>.</p>
                <p>3. GitHub compilará la página automáticamente y te dará tu enlace público gratuito <code className="font-mono-num">https://usuario.github.io/repositorio/</code> conectado en vivo a tu Google Sheets.</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
