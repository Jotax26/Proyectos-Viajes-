import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  applyFilters,
  buildProjectMetaList,
  exportFilteredCsv,
  fetchTripsDataset,
  getActiveProjectKeys,
  getRecordTotalForProjects,
  parseExcelOrCsvFile,
  summarizeProjects,
} from './data/tripsData';
import {
  clearLinkedFileHandle,
  loadLinkedFileHandle,
  saveLinkedFileHandle,
  type FileSystemHandleLike,
} from './data/localHandleStore';
import { Header } from './components/Header';
import { FilterBar } from './components/FilterBar';
import { KpiStrip } from './components/KpiStrip';
import { TemporalExplorer } from './components/TemporalExplorer';
import { PeriodComparator } from './components/PeriodComparator';
import { ProjectBreakdownAndHeatmap } from './components/ProjectBreakdownAndHeatmap';
import { DataTableSection } from './components/DataTableSection';
import { ExcelSyncModal } from './components/ExcelSyncModal';
import { AdminAuthModal } from './components/AdminAuthModal';
import type { DatasetMetadata, FilterState, ProjectKey, TripRecord } from './types/trips';

const INITIAL_FILTERS: FilterState = {
  year: 'all',
  month: 'all',
  week: 'all',
  weekday: 'all',
  dateFrom: '',
  dateTo: '',
  selectedProjects: [],
  onlyActiveDays: false,
};

const DEFAULT_META: DatasetMetadata = {
  sourceName: 'DATOS_7e459219 (Base inicial)',
  updatedAt: '',
  rowCount: 0,
  syncUrl: '',
  intervalMinutes: 0,
  syncOnPageLoad: true,
  lastSyncStatus: 'idle',
  lastSyncError: null,
};

export const App: React.FC = () => {
  const [records, setRecords] = useState<TripRecord[]>([]);
  const [datasetMeta, setDatasetMeta] = useState<DatasetMetadata>(DEFAULT_META);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filters, setFilters] = useState<FilterState>(INITIAL_FILTERS);
  const [excelModalOpen, setExcelModalOpen] = useState(false);
  const [adminAuthOpen, setAdminAuthOpen] = useState(false);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [staticAdminUnlocked, setStaticAdminUnlocked] = useState(false);
  const [linkedHandle, setLinkedHandle] = useState<FileSystemHandleLike | null>(null);
  const [pendingLinkedHandle, setPendingLinkedHandle] = useState<FileSystemHandleLike | null>(null);
  const [isDark, setIsDark] = useState<boolean>(() =>
    typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
  );

  const isAdmin = Boolean(adminToken) || staticAdminUnlocked;

  const loadDataset = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const { records: nextRecords, meta } = await fetchTripsDataset();
      setRecords(nextRecords);
      setDatasetMeta(meta);
      setError(null);
    } catch (err: unknown) {
      if (!silent) {
        setError(err instanceof Error ? err.message : 'Error al cargar los datos');
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  const handleApplyLocalRecords = useCallback(
    (nextRecords: TripRecord[], sourceName: string) => {
      setRecords(nextRecords);
      setDatasetMeta((prev) => ({
        ...prev,
        sourceName: `${sourceName} (Vista local)`,
        updatedAt: new Date().toISOString(),
        rowCount: nextRecords.length,
      }));
      setFilters(INITIAL_FILTERS);
    },
    []
  );

  // Auto-refresh data every time the web page opens/starts
  useEffect(() => {
    let cancelled = false;
    const init = async () => {
      await loadDataset(false);
      if (cancelled) return;
      const savedHandle = await loadLinkedFileHandle();
      if (!savedHandle || cancelled) return;
      try {
        const perm = savedHandle.queryPermission
          ? await savedHandle.queryPermission({ mode: 'read' })
          : 'granted';
        if (cancelled) return;
        if (perm === 'granted') {
          const file = await savedHandle.getFile();
          const sheets = await parseExcelOrCsvFile(file);
          const valid = sheets.find((s) => s.records.length > 0);
          if (!cancelled && valid) {
            setLinkedHandle(savedHandle);
            handleApplyLocalRecords(valid.records, file.name);
          }
        } else if (perm === 'prompt') {
          setPendingLinkedHandle(savedHandle);
        }
      } catch {
        // Keep server dataset if linked local file cannot be accessed
      }
    };
    void init();
    return () => {
      cancelled = true;
    };
  }, [loadDataset, handleApplyLocalRecords]);

  // Keep published viewers synced automatically when server auto-sync is configured
  useEffect(() => {
    if (!datasetMeta.intervalMinutes || datasetMeta.intervalMinutes <= 0) return;
    const ms = Math.max(1, datasetMeta.intervalMinutes) * 60 * 1000;
    const timer = setInterval(() => {
      void loadDataset(true);
    }, ms);
    return () => clearInterval(timer);
  }, [datasetMeta.intervalMinutes, loadDataset]);

  // Refresh automatically when returning to the browser tab
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      if (linkedHandle) {
        void (async () => {
          try {
            const file = await linkedHandle.getFile();
            const sheets = await parseExcelOrCsvFile(file);
            const valid = sheets.find((s) => s.records.length > 0);
            if (valid) {
              handleApplyLocalRecords(valid.records, file.name);
            }
          } catch {
            // Ignore transient read error while Excel saves
          }
        })();
      } else if (datasetMeta.syncUrl && datasetMeta.syncOnPageLoad) {
        void loadDataset(true);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [linkedHandle, datasetMeta.syncUrl, datasetMeta.syncOnPageLoad, loadDataset, handleApplyLocalRecords]);

  // Open admin authentication via ?admin=1, #admin, or Ctrl+Shift+A
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('admin') === '1' || window.location.hash === '#admin') {
      setAdminAuthOpen(true);
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        setAdminAuthOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleToggleTheme = () => {
    setIsDark((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle('dark', next);
      try {
        localStorage.setItem('viajes.theme', next ? 'dark' : 'light');
      } catch {
        // Ignore storage restrictions
      }
      return next;
    });
  };

  const handleChangeFilters = (patch: Partial<FilterState>) => {
    setFilters((prev) => ({ ...prev, ...patch }));
  };

  const handleResetFilters = () => {
    setFilters(INITIAL_FILTERS);
  };

  const handleToggleProject = (key: ProjectKey) => {
    setFilters((prev) => {
      const exists = prev.selectedProjects.includes(key);
      return {
        ...prev,
        selectedProjects: exists
          ? prev.selectedProjects.filter((k) => k !== key)
          : [...prev.selectedProjects, key],
      };
    });
  };

  const handleSelectDateFromHeatmap = (dateKey: string) => {
    setFilters((prev) => {
      const alreadyPinned = prev.dateFrom === dateKey && prev.dateTo === dateKey;
      return {
        ...prev,
        dateFrom: alreadyPinned ? '' : dateKey,
        dateTo: alreadyPinned ? '' : dateKey,
      };
    });
  };

  const handleLinkedHandleChange = useCallback(async (handle: FileSystemHandleLike | null) => {
    setLinkedHandle(handle);
    setPendingLinkedHandle(null);
    if (handle) {
      await saveLinkedFileHandle(handle);
    } else {
      await clearLinkedFileHandle();
    }
  }, []);

  const handleReconnectLinkedFile = useCallback(async () => {
    if (!pendingLinkedHandle) return;
    try {
      const perm = pendingLinkedHandle.requestPermission
        ? await pendingLinkedHandle.requestPermission({ mode: 'read' })
        : 'granted';
      if (perm === 'granted') {
        const file = await pendingLinkedHandle.getFile();
        const sheets = await parseExcelOrCsvFile(file);
        const valid = sheets.find((s) => s.records.length > 0);
        if (valid) {
          setLinkedHandle(pendingLinkedHandle);
          setPendingLinkedHandle(null);
          handleApplyLocalRecords(valid.records, file.name);
        }
      }
    } catch {
      // Ignore if user dismissed permission prompt
    }
  }, [pendingLinkedHandle, handleApplyLocalRecords]);

  const handleServerDatasetUpdated = useCallback(
    (nextRecords: TripRecord[], nextMeta: DatasetMetadata) => {
      setRecords(nextRecords);
      setDatasetMeta(nextMeta);
      setFilters(INITIAL_FILTERS);
    },
    []
  );

  const projectsMeta = useMemo(() => buildProjectMetaList(records), [records]);

  const availableYears = useMemo(
    () => Array.from(new Set(records.map((r) => r.year))).sort((a, b) => a - b),
    [records]
  );

  const availableWeeks = useMemo(
    () => Array.from(new Set(records.map((r) => r.week))).sort((a, b) => a - b),
    [records]
  );

  const minDate = records[0]?.dateKey ?? '';
  const maxDate = records[records.length - 1]?.dateKey ?? '';

  const filteredRecords = useMemo(
    () => applyFilters(records, filters, projectsMeta),
    [records, filters, projectsMeta]
  );

  const activeProjects = useMemo(
    () => getActiveProjectKeys(filters.selectedProjects, projectsMeta),
    [filters.selectedProjects, projectsMeta]
  );

  const totalViajes = useMemo(
    () =>
      filteredRecords.reduce(
        (sum, r) => sum + getRecordTotalForProjects(r, activeProjects),
        0
      ),
    [filteredRecords, activeProjects]
  );

  const projectSummaries = useMemo(
    () => summarizeProjects(filteredRecords, activeProjects, projectsMeta),
    [filteredRecords, activeProjects, projectsMeta]
  );

  const handleAdminAuthenticated = useCallback((token: string | null) => {
    if (token) {
      setAdminToken(token);
      setStaticAdminUnlocked(false);
    } else {
      setStaticAdminUnlocked(true);
    }
  }, []);

  const handleLogoutAdmin = useCallback(() => {
    setAdminToken(null);
    setStaticAdminUnlocked(false);
    setExcelModalOpen(false);
  }, []);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <Header
        isAdmin={isAdmin}
        isDark={isDark}
        canExport={!loading && filteredRecords.length > 0}
        onExportCsv={() => exportFilteredCsv(filteredRecords, activeProjects)}
        onToggleTheme={handleToggleTheme}
        onLogoutAdmin={handleLogoutAdmin}
      />

      {!loading && !error && (
        <FilterBar
          isAdmin={isAdmin}
          filters={filters}
          projectsMeta={projectsMeta}
          datasetMeta={datasetMeta}
          availableYears={availableYears}
          availableWeeks={availableWeeks}
          minDate={minDate}
          maxDate={maxDate}
          filteredCount={filteredRecords.length}
          totalViajes={totalViajes}
          pendingLinkedFileName={pendingLinkedHandle?.name ?? null}
          onReconnectLinkedFile={() => void handleReconnectLinkedFile()}
          onOpenExcelModal={() => setExcelModalOpen(true)}
          onChangeFilters={handleChangeFilters}
          onResetFilters={handleResetFilters}
        />
      )}

      <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 space-y-6">
        {/* Page Heading */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 dark:text-white text-balance">
              Analítica operativa de viajes por proyecto
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Seguimiento consolidado de despachos diarios, rendimiento semanal y comparativas mensuales 2025–2026.
            </p>
          </div>
        </div>

        {loading ? (
          <div className="space-y-6" aria-busy="true" aria-label="Cargando datos">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
                />
              ))}
            </div>
            <div className="h-80 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
          </div>
        ) : error ? (
          <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-red-900 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200">
            <p className="text-sm font-semibold">Error al cargar el conjunto de datos</p>
            <p className="mt-1 text-xs">{error}</p>
          </div>
        ) : (
          <>
            <KpiStrip
              allRecords={records}
              filteredRecords={filteredRecords}
              filters={filters}
              projectsMeta={projectsMeta}
              projectSummaries={projectSummaries}
            />

            <TemporalExplorer
              allRecords={records}
              filteredRecords={filteredRecords}
              filters={filters}
              projectsMeta={projectsMeta}
              onSelectMonth={(month) => handleChangeFilters({ month })}
              onSelectWeek={(week) => handleChangeFilters({ week })}
              onSelectWeekday={(weekday) => handleChangeFilters({ weekday })}
              onSelectDate={handleSelectDateFromHeatmap}
            />

            <PeriodComparator
              allRecords={records}
              selectedProjects={filters.selectedProjects}
              projectsMeta={projectsMeta}
            />

            <ProjectBreakdownAndHeatmap
              allRecords={records}
              projectSummaries={projectSummaries}
              projectsMeta={projectsMeta}
              filters={filters}
              onToggleProject={handleToggleProject}
              onSelectDate={handleSelectDateFromHeatmap}
            />

            <DataTableSection
              records={filteredRecords}
              filters={filters}
              projectsMeta={projectsMeta}
              onResetFilters={handleResetFilters}
            />
          </>
        )}
      </main>

      <footer className="mt-8 border-t border-slate-200 bg-white py-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 px-4 text-xs text-slate-500 sm:px-6 lg:px-8 dark:text-slate-400">
          <span>Control Viajes · Base operativa 2025–2026</span>
          <div className="flex items-center gap-4">
            <span className="font-mono-num">
              {records.length > 0
                ? `Cobertura: ${records[0].formattedDate} – ${records[records.length - 1].formattedDate}`
                : ''}
            </span>
            <button
              type="button"
              onClick={() => (isAdmin ? handleLogoutAdmin() : setAdminAuthOpen(true))}
              className="text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-300 transition-colors cursor-pointer"
            >
              {isAdmin ? 'Cerrar admin' : 'Administración'}
            </button>
          </div>
        </div>
      </footer>

      <AdminAuthModal
        isOpen={adminAuthOpen}
        onClose={() => setAdminAuthOpen(false)}
        onAuthenticated={handleAdminAuthenticated}
      />

      {isAdmin && (
        <ExcelSyncModal
          isOpen={excelModalOpen}
          onClose={() => setExcelModalOpen(false)}
          datasetMeta={datasetMeta}
          adminToken={adminToken}
          linkedHandle={linkedHandle}
          onLinkedHandleChange={(h) => void handleLinkedHandleChange(h)}
          onSetAdminToken={setAdminToken}
          onApplyLocalRecords={handleApplyLocalRecords}
          onServerDatasetUpdated={handleServerDatasetUpdated}
        />
      )}
    </div>
  );
};

export default App;
