import React from 'react';
import { Calendar, FileSpreadsheet, Filter, Moon, RefreshCw, RotateCcw, Sun } from 'lucide-react';
import {
  MONTHS_LABEL_ES,
  WEEKDAYS_SHORT_ES,
  formatNumberEs,
} from '../data/tripsData';
import type { DatasetMetadata, FilterState, ProjectKey, ProjectMeta } from '../types/trips';

interface FilterBarProps {
  filters: FilterState;
  projectsMeta: ProjectMeta[];
  datasetMeta: DatasetMetadata;
  availableYears: number[];
  availableWeeks: number[];
  minDate: string;
  maxDate: string;
  filteredCount: number;
  totalViajes: number;
  isDark: boolean;
  pendingLinkedFileName: string | null;
  onReconnectLinkedFile: () => void;
  onToggleTheme: () => void;
  onOpenExcelModal: () => void;
  onChangeFilters: (next: Partial<FilterState>) => void;
  onResetFilters: () => void;
}

export const FilterBar: React.FC<FilterBarProps> = ({
  filters,
  projectsMeta,
  datasetMeta,
  availableYears,
  availableWeeks,
  minDate,
  maxDate,
  filteredCount,
  totalViajes,
  isDark,
  pendingLinkedFileName,
  onReconnectLinkedFile,
  onToggleTheme,
  onOpenExcelModal,
  onChangeFilters,
  onResetFilters,
}) => {
  const formattedUpdatedTime = datasetMeta.updatedAt
    ? new Date(datasetMeta.updatedAt).toLocaleTimeString('es-ES', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : '';
  const hasActiveFilters =
    filters.year !== 'all' ||
    filters.month !== 'all' ||
    filters.week !== 'all' ||
    filters.weekday !== 'all' ||
    Boolean(filters.dateFrom) ||
    Boolean(filters.dateTo) ||
    filters.selectedProjects.length > 0 ||
    filters.onlyActiveDays;

  const toggleProject = (key: ProjectKey) => {
    const exists = filters.selectedProjects.includes(key);
    const next = exists
      ? filters.selectedProjects.filter((k) => k !== key)
      : [...filters.selectedProjects, key];
    onChangeFilters({ selectedProjects: next });
  };

  return (
    <section
      aria-label="Filtros de análisis"
      className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="mx-auto max-w-[1440px] px-4 py-4 sm:px-6 lg:px-8 space-y-4">
        {/* Top Row: Context + Time Filters + Theme/Excel/Reset */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
              <Filter className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
              <span>Filtros temporales</span>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
              <span className="font-mono-num text-slate-500 dark:text-slate-400">
                {formatNumberEs(filteredCount)} días · {formatNumberEs(totalViajes)} viajes
              </span>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700 hidden sm:inline">·</span>
              <span className="text-slate-500 dark:text-slate-400 hidden sm:inline font-mono-num">
                Fuente: {datasetMeta.sourceName}
                {formattedUpdatedTime ? ` · Act. ${formattedUpdatedTime}` : ''}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={onResetFilters}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Restablecer</span>
              </button>
            )}

            {pendingLinkedFileName && (
              <button
                type="button"
                onClick={onReconnectLinkedFile}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300 dark:hover:bg-emerald-900/50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Recargar {pendingLinkedFileName}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenExcelModal}
              className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300 dark:hover:bg-blue-900/50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Actualizar Excel</span>
            </button>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isDark ? (
                <>
                  <Sun className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                  <span>Modo claro</span>
                </>
              ) : (
                <>
                  <Moon className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
                  <span>Modo oscuro</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Controls Grid: Año, Mes, Semana, Día, Rango de fechas */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
          {/* Año Segmented Control */}
          <div className="lg:col-span-3 flex flex-col gap-1">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Año</span>
            <div
              role="group"
              aria-label="Filtrar por año"
              className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800"
            >
              <button
                type="button"
                onClick={() => onChangeFilters({ year: 'all' })}
                className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  filters.year === 'all'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                Todos
              </button>
              {availableYears.map((yr) => (
                <button
                  key={yr}
                  type="button"
                  onClick={() => onChangeFilters({ year: yr })}
                  className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium font-mono-num transition-colors whitespace-nowrap cursor-pointer ${
                    filters.year === yr
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  {yr}
                </button>
              ))}
            </div>
          </div>

          {/* Mes Select */}
          <div className="lg:col-span-2 flex flex-col gap-1">
            <label htmlFor="filter-month" className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Mes
            </label>
            <select
              id="filter-month"
              value={filters.month === 'all' ? 'all' : String(filters.month)}
              onChange={(e) =>
                onChangeFilters({
                  month: e.target.value === 'all' ? 'all' : Number(e.target.value),
                })
              }
              className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="all">Todos los meses</option>
              {MONTHS_LABEL_ES.map((label, idx) => (
                <option key={label} value={idx}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          {/* Semana Select */}
          <div className="lg:col-span-2 flex flex-col gap-1">
            <label htmlFor="filter-week" className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Semana
            </label>
            <select
              id="filter-week"
              value={filters.week === 'all' ? 'all' : String(filters.week)}
              onChange={(e) =>
                onChangeFilters({
                  week: e.target.value === 'all' ? 'all' : Number(e.target.value),
                })
              }
              className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium font-mono-num text-slate-800 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="all">Todas (Sem 1–52)</option>
              {availableWeeks.map((wk) => (
                <option key={wk} value={wk}>
                  Semana {wk}
                </option>
              ))}
            </select>
          </div>

          {/* Día de la semana */}
          <div className="lg:col-span-2 flex flex-col gap-1">
            <label htmlFor="filter-weekday" className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Día de semana
            </label>
            <select
              id="filter-weekday"
              value={filters.weekday === 'all' ? 'all' : String(filters.weekday)}
              onChange={(e) =>
                onChangeFilters({
                  weekday: e.target.value === 'all' ? 'all' : Number(e.target.value),
                })
              }
              className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="all">Todos los días</option>
              {WEEKDAYS_SHORT_ES.map((dayLabel, idx) => (
                <option key={dayLabel} value={idx}>
                  {dayLabel}
                </option>
              ))}
            </select>
          </div>

          {/* Rango de fechas */}
          <div className="lg:col-span-3 flex flex-col gap-1">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1">
              <Calendar className="h-3 w-3" aria-hidden="true" />
              <span>Rango de fechas</span>
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="date"
                aria-label="Fecha desde"
                min={minDate}
                max={filters.dateTo || maxDate}
                value={filters.dateFrom}
                onChange={(e) => onChangeFilters({ dateFrom: e.target.value })}
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs font-mono-num text-slate-800 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
              <input
                type="date"
                aria-label="Fecha hasta"
                min={filters.dateFrom || minDate}
                max={maxDate}
                value={filters.dateTo}
                onChange={(e) => onChangeFilters({ dateTo: e.target.value })}
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs font-mono-num text-slate-800 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
          </div>
        </div>

        {/* Project Filter Buttons */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100 dark:border-slate-800">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400 mr-1">
            Proyectos:
          </span>
          <button
            type="button"
            onClick={() => onChangeFilters({ selectedProjects: [] })}
            className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              filters.selectedProjects.length === 0
                ? 'bg-slate-900 text-white dark:bg-blue-600 dark:text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
            }`}
          >
            Todos ({projectsMeta.length})
          </button>
          {projectsMeta.map((proj) => {
            const active = filters.selectedProjects.includes(proj.key);
            return (
              <button
                key={proj.key}
                type="button"
                aria-pressed={active}
                onClick={() => toggleProject(proj.key)}
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'border-slate-900 bg-slate-900 text-white dark:border-blue-500 dark:bg-blue-600 dark:text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300 dark:hover:bg-slate-700'
                }`}
              >
                <span
                  className="h-2 w-2 rounded-xs shrink-0"
                  style={{ backgroundColor: proj.color }}
                  aria-hidden="true"
                />
                <span>{proj.label}</span>
              </button>
            );
          })}

          <label className="ml-auto inline-flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={filters.onlyActiveDays}
              onChange={(e) => onChangeFilters({ onlyActiveDays: e.target.checked })}
              className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-600 dark:border-slate-600 dark:bg-slate-800"
            />
            <span>Solo días activos</span>
          </label>
        </div>
      </div>
    </section>
  );
};
