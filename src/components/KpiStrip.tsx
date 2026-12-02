import React from 'react';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { formatNumberEs, getActiveProjectKeys, getRecordTotalForProjects } from '../data/tripsData';
import type { FilterState, ProjectMeta, ProjectSummary, TripRecord } from '../types/trips';

interface KpiStripProps {
  allRecords: TripRecord[];
  filteredRecords: TripRecord[];
  filters: FilterState;
  projectsMeta: ProjectMeta[];
  projectSummaries: ProjectSummary[];
}

export const KpiStrip: React.FC<KpiStripProps> = ({
  allRecords,
  filteredRecords,
  filters,
  projectsMeta,
  projectSummaries,
}) => {
  const activeProjects = getActiveProjectKeys(filters.selectedProjects, projectsMeta);

  const totalTrips = filteredRecords.reduce(
    (sum, r) => sum + getRecordTotalForProjects(r, activeProjects),
    0
  );

  let activeDays = 0;
  let peakDayTrips = 0;
  let peakDayDate = '—';

  for (const rec of filteredRecords) {
    const val = getRecordTotalForProjects(rec, activeProjects);
    if (val > 0) activeDays += 1;
    if (val > peakDayTrips) {
      peakDayTrips = val;
      peakDayDate = rec.formattedDate;
    }
  }

  const avgActiveDay = activeDays > 0 ? totalTrips / activeDays : 0;
  const activeProjectCount = projectSummaries.filter((p) => p.total > 0).length;
  const topProject = projectSummaries[0];

  // Fair YoY comparison: Ene–Nov 2026 vs Ene–Nov 2025 (or matching selected month/week across 2025 & 2026)
  const comparable2025 = allRecords
    .filter((r) => {
      if (r.year !== 2025) return false;
      if (filters.month !== 'all' && r.monthIndex !== filters.month) return false;
      if (filters.week !== 'all' && r.week !== filters.week) return false;
      if (filters.weekday !== 'all' && r.weekdayIndex !== filters.weekday) return false;
      // If comparing full years, align Jan-Nov because 2026 data goes through Nov 30
      if (filters.month === 'all' && filters.week === 'all' && r.monthIndex > 10) return false;
      return true;
    })
    .reduce((sum, r) => sum + getRecordTotalForProjects(r, activeProjects), 0);

  const comparable2026 = allRecords
    .filter((r) => {
      if (r.year !== 2026) return false;
      if (filters.month !== 'all' && r.monthIndex !== filters.month) return false;
      if (filters.week !== 'all' && r.week !== filters.week) return false;
      if (filters.weekday !== 'all' && r.weekdayIndex !== filters.weekday) return false;
      return true;
    })
    .reduce((sum, r) => sum + getRecordTotalForProjects(r, activeProjects), 0);

  const yoyDiff = comparable2026 - comparable2025;
  const yoyPct = comparable2025 > 0 ? (yoyDiff / comparable2025) * 100 : 0;
  const isPositive = yoyDiff > 0;
  const isNegative = yoyDiff < 0;

  return (
    <section
      id="resumen"
      aria-label="Indicadores clave de rendimiento"
      className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
    >
      {/* KPI 1: Total Viajes */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Total de viajes registrados
        </p>
        <p className="mt-2 font-display text-3xl font-bold tracking-tight text-slate-950 dark:text-white font-mono-num">
          {formatNumberEs(totalTrips)}
        </p>
        <div className="mt-2 flex items-center gap-1.5 text-xs font-medium">
          {isPositive ? (
            <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="font-mono-num">+{formatNumberEs(yoyPct, 1)}%</span>
            </span>
          ) : isNegative ? (
            <span className="inline-flex items-center gap-1 text-red-700 dark:text-red-400">
              <ArrowDownRight className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="font-mono-num">{formatNumberEs(yoyPct, 1)}%</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
              <Minus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>0%</span>
            </span>
          )}
          <span className="text-slate-500 dark:text-slate-400">
            {filters.month === 'all' && filters.week === 'all'
              ? '2026 vs 2025 (Ene–Nov)'
              : '2026 vs 2025 mismo filtro'}
          </span>
        </div>
      </div>

      {/* KPI 2: Promedio Diario Activo */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Promedio por día operativo
        </p>
        <p className="mt-2 font-display text-3xl font-bold tracking-tight text-slate-950 dark:text-white font-mono-num">
          {formatNumberEs(avgActiveDay, 1)}
        </p>
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 font-mono-num">
          Máximo diario: {formatNumberEs(peakDayTrips)} viajes · {peakDayDate}
        </p>
      </div>

      {/* KPI 3: Proyecto Líder */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Proyecto con mayor volumen
        </p>
        <div className="mt-2 flex items-baseline gap-2">
          <p className="font-display text-2xl font-bold tracking-tight text-slate-950 dark:text-white truncate">
            {topProject && topProject.total > 0 ? topProject.meta.label : 'Sin datos'}
          </p>
        </div>
        <p className="mt-2.5 text-xs text-slate-500 dark:text-slate-400 font-mono-num">
          {topProject && topProject.total > 0
            ? `${formatNumberEs(topProject.total)} viajes · ${formatNumberEs(topProject.sharePct, 1)}% del total`
            : 'Ajusta los filtros para ver resultados'}
        </p>
      </div>

      {/* KPI 4: Cobertura Temporal */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Días con operación activa
        </p>
        <p className="mt-2 font-display text-3xl font-bold tracking-tight text-slate-950 dark:text-white font-mono-num">
          {formatNumberEs(activeDays)}
          <span className="text-base font-normal text-slate-400 dark:text-slate-500">
            {' '}
            / {formatNumberEs(filteredRecords.length)}
          </span>
        </p>
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 font-mono-num">
          {activeProjectCount} de {activeProjects.length} proyectos con actividad
        </p>
      </div>
    </section>
  );
};
