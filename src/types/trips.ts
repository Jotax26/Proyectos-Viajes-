export type ProjectKey = string;

export interface ProjectMeta {
  key: ProjectKey;
  label: string;
  shortLabel: string;
  color: string;
}

export interface TripRecord {
  id: string;
  dateKey: string; // YYYY-MM-DD
  formattedDate: string; // DD/MM/YYYY
  year: number;
  monthIndex: number; // 0-11
  monthName: string; // enero..diciembre
  week: number; // 1-52
  dayOfMonth: number;
  weekdayIndex: number; // 0 = Lunes .. 6 = Domingo
  weekdayShort: string;
  projects: Record<string, number>;
  total: number;
}

export type AggregationGranularity = 'day' | 'week' | 'month' | 'year';

export type ComparisonMode = 'day' | 'week' | 'month' | 'year';

export interface FilterState {
  year: 'all' | number;
  month: 'all' | number;
  week: 'all' | number;
  weekday: 'all' | number;
  dateFrom: string;
  dateTo: string;
  selectedProjects: ProjectKey[]; // empty = all projects
  onlyActiveDays: boolean;
}

export interface ProjectSummary {
  meta: ProjectMeta;
  total: number;
  sharePct: number;
  activeDays: number;
  avgPerActiveDay: number;
  maxDayTrips: number;
  maxDayDate: string;
  trips2025: number;
  trips2026: number;
}

export interface DatasetMetadata {
  sourceName: string;
  updatedAt: string;
  rowCount: number;
  syncUrl: string;
  intervalMinutes: number;
  syncOnPageLoad: boolean;
  lastSyncStatus: 'idle' | 'ok' | 'error';
  lastSyncError: string | null;
}

export interface AuthStatus {
  configured: boolean;
  needsSetup: boolean;
  authenticated: boolean;
}
