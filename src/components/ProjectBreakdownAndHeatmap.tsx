import React, { useMemo, useState } from 'react';
import {
  WEEKDAYS_SHORT_ES,
  formatNumberEs,
  getActiveProjectKeys,
  getRecordTotalForProjects,
} from '../data/tripsData';
import type { FilterState, ProjectKey, ProjectMeta, ProjectSummary, TripRecord } from '../types/trips';

interface ProjectBreakdownAndHeatmapProps {
  allRecords: TripRecord[];
  projectSummaries: ProjectSummary[];
  projectsMeta: ProjectMeta[];
  filters: FilterState;
  onToggleProject: (key: ProjectKey) => void;
  onSelectDate: (dateKey: string) => void;
}

export const ProjectBreakdownAndHeatmap: React.FC<ProjectBreakdownAndHeatmapProps> = ({
  allRecords,
  projectSummaries,
  projectsMeta,
  filters,
  onToggleProject,
  onSelectDate,
}) => {
  const [heatmapYear, setHeatmapYear] = useState<number>(2026);
  const [hoveredCell, setHoveredCell] = useState<{
    record: TripRecord;
    total: number;
    x: number;
    y: number;
  } | null>(null);

  // Sync heatmapYear when user picks a specific year in global filters
  const activeHeatmapYear = filters.year === 'all' ? heatmapYear : filters.year;

  const activeProjects = useMemo(
    () => getActiveProjectKeys(filters.selectedProjects, projectsMeta),
    [filters.selectedProjects, projectsMeta]
  );

  const maxProjectTotal = Math.max(1, ...projectSummaries.map((p) => p.total));

  // Build 52-week × 7-day grid for selected heatmap year
  const heatmapData = useMemo(() => {
    const yearRecords = allRecords.filter((r) => r.year === activeHeatmapYear);
    const grid = new Map<string, { record: TripRecord; total: number }>();
    let maxDay = 1;

    for (const rec of yearRecords) {
      const total = getRecordTotalForProjects(rec, activeProjects);
      if (total > maxDay) maxDay = total;
      const cellKey = `${rec.week}-${rec.weekdayIndex}`;
      grid.set(cellKey, { record: rec, total });
    }

    return { grid, maxDay };
  }, [allRecords, activeHeatmapYear, activeProjects]);

  const getIntensityClass = (val: number, maxVal: number): string => {
    if (val <= 0) return 'fill-slate-100 dark:fill-slate-800/80';
    const ratio = val / maxVal;
    if (ratio < 0.25) return 'fill-blue-200 dark:fill-blue-900/70';
    if (ratio < 0.5) return 'fill-blue-400 dark:fill-blue-700';
    if (ratio < 0.75) return 'fill-blue-600 dark:fill-blue-500';
    return 'fill-blue-800 dark:fill-blue-400';
  };

  return (
    <section
      id="proyectos"
      aria-label="Distribución por proyecto y mapa de calor operativo"
      className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch"
    >
      {/* LEFT: Project Ranking & Split */}
      <div className="lg:col-span-5 flex flex-col rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-100 pb-4 dark:border-slate-800">
          <h2 className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white">
            Distribución por proyecto
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Volumen total, participación y comparativa 2025 vs 2026. Clic para filtrar.
          </p>
        </div>

        <div className="mt-4 flex-1 space-y-2.5">
          {projectSummaries.map((item) => {
            const isSelected = filters.selectedProjects.includes(item.meta.key);
            const barWidth = (item.total / maxProjectTotal) * 100;
            const totalBoth = item.trips2025 + item.trips2026;
            const pct2025 = totalBoth > 0 ? (item.trips2025 / totalBoth) * 100 : 0;

            return (
              <button
                key={item.meta.key}
                type="button"
                onClick={() => onToggleProject(item.meta.key)}
                className={`w-full rounded-lg border p-2.5 text-left transition-colors cursor-pointer ${
                  isSelected
                    ? 'border-blue-600 bg-blue-50/50 dark:border-blue-500 dark:bg-blue-950/20'
                    : 'border-slate-100 hover:border-slate-300 hover:bg-slate-50/80 dark:border-slate-800/80 dark:hover:border-slate-700 dark:hover:bg-slate-800/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100 truncate">
                    <span
                      className="h-2.5 w-2.5 rounded-xs shrink-0"
                      style={{ backgroundColor: item.meta.color }}
                      aria-hidden="true"
                    />
                    <span className="truncate">{item.meta.label}</span>
                  </span>
                  <span className="font-mono-num font-bold text-slate-900 dark:text-white shrink-0">
                    {formatNumberEs(item.total)}{' '}
                    <span className="font-normal text-slate-500 dark:text-slate-400">
                      ({formatNumberEs(item.sharePct, 1)}%)
                    </span>
                  </span>
                </div>

                {/* Volume bar */}
                <div className="mt-1.5 h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${Math.max(item.total > 0 ? 2 : 0, barWidth)}%`,
                      backgroundColor: item.meta.color,
                    }}
                  />
                </div>

                {/* Metadata line (unboxed, clean separator) */}
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono-num text-slate-500 dark:text-slate-400">
                  <span>
                    {formatNumberEs(item.activeDays)} días · {formatNumberEs(item.avgPerActiveDay, 1)}/día
                  </span>
                  <span>
                    2025: {formatNumberEs(item.trips2025)} ({formatNumberEs(pct2025, 0)}%) · 2026:{' '}
                    {formatNumberEs(item.trips2026)}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* RIGHT: 52-Week × 7-Day Activity Calendar Heatmap */}
      <div className="lg:col-span-7 flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
            <div>
              <h2 className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white">
                Mapa de calor semanal ({activeHeatmapYear})
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Intensidad diaria de viajes (Semanas 1–52 × Lunes–Domingo). Clic en una celda para filtrar ese día.
              </p>
            </div>

            {filters.year === 'all' && (
              <div
                role="group"
                aria-label="Año del mapa de calor"
                className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800"
              >
                {[2025, 2026].map((yr) => (
                  <button
                    key={yr}
                    type="button"
                    onClick={() => setHeatmapYear(yr)}
                    className={`rounded-md px-3 py-1 text-xs font-medium font-mono-num transition-colors cursor-pointer ${
                      activeHeatmapYear === yr
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                    }`}
                  >
                    {yr}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Heatmap SVG Matrix */}
          <div className="mt-6 overflow-x-auto pb-2">
            <svg
              viewBox="0 0 780 154"
              className="min-w-[640px] w-full h-auto"
              role="img"
              aria-label={`Mapa de calor de viajes diarios en ${activeHeatmapYear}`}
              onMouseLeave={() => setHoveredCell(null)}
            >
              {/* Weekday labels on left */}
              {WEEKDAYS_SHORT_ES.map((dayLabel, dIdx) => (
                <text
                  key={dayLabel}
                  x={28}
                  y={28 + dIdx * 16 + 9}
                  textAnchor="end"
                  className="fill-slate-500 dark:fill-slate-400 text-[10px] font-medium"
                >
                  {dayLabel}
                </text>
              ))}

              {/* Week numbers at top every 4 weeks */}
              {Array.from({ length: 52 }, (_, i) => i + 1).map((wk) => {
                const x = 38 + (wk - 1) * 14;
                return (
                  <g key={wk}>
                    {(wk === 1 || wk % 4 === 0) && (
                      <text
                        x={x + 6}
                        y={16}
                        textAnchor="middle"
                        className="fill-slate-400 dark:fill-slate-500 text-[9px] font-mono-num"
                      >
                        {wk}
                      </text>
                    )}

                    {Array.from({ length: 7 }, (_, dIdx) => {
                      const entry = heatmapData.grid.get(`${wk}-${dIdx}`);
                      const y = 26 + dIdx * 16;
                      if (!entry) {
                        return (
                          <rect
                            key={dIdx}
                            x={x}
                            y={y}
                            width={11.5}
                            height={11.5}
                            rx={2}
                            className="fill-slate-50 stroke-slate-200/70 dark:fill-slate-900 dark:stroke-slate-800/80"
                            strokeWidth={0.5}
                          />
                        );
                      }

                      const isActiveFilter =
                        filters.dateFrom === entry.record.dateKey &&
                        filters.dateTo === entry.record.dateKey;

                      return (
                        <rect
                          key={dIdx}
                          x={x}
                          y={y}
                          width={11.5}
                          height={11.5}
                          rx={2}
                          className={`${getIntensityClass(
                            entry.total,
                            heatmapData.maxDay
                          )} cursor-pointer transition-opacity hover:opacity-80 ${
                            isActiveFilter ? 'stroke-slate-950 dark:stroke-white' : ''
                          }`}
                          strokeWidth={isActiveFilter ? 1.5 : 0}
                          onClick={() => onSelectDate(entry.record.dateKey)}
                          onMouseMove={(e) =>
                            setHoveredCell({
                              record: entry.record,
                              total: entry.total,
                              x: Math.min(e.clientX + 12, window.innerWidth - 230),
                              y: Math.max(12, Math.min(e.clientY - 20, window.innerHeight - 160)),
                            })
                          }
                        />
                      );
                    })}
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Heatmap Legend */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
            <span>
              Pico diario en {activeHeatmapYear}:{' '}
              <strong className="font-mono-num text-slate-900 dark:text-white">
                {formatNumberEs(heatmapData.maxDay)} viajes
              </strong>
            </span>
            <div className="flex items-center gap-1.5">
              <span>Menos</span>
              <span className="h-3 w-3 rounded-xs bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700" />
              <span className="h-3 w-3 rounded-xs bg-blue-200 dark:bg-blue-900" />
              <span className="h-3 w-3 rounded-xs bg-blue-400 dark:bg-blue-700" />
              <span className="h-3 w-3 rounded-xs bg-blue-600 dark:bg-blue-500" />
              <span className="h-3 w-3 rounded-xs bg-blue-800 dark:bg-blue-400" />
              <span>Más</span>
            </div>
          </div>
        </div>

        {/* Selected Day or Insights Summary Box below heatmap */}
        <div className="mt-6 border-t border-slate-100 pt-4 dark:border-slate-800 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Patrón entre semana (Lun–Vie)
            </span>
            <p className="mt-1 text-xs font-medium text-slate-800 dark:text-slate-200">
              Predominan Ronco, Maya y Puzolana con operación constante.
            </p>
          </div>
          <div>
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Jornadas de sábados
            </span>
            <p className="mt-1 text-xs font-medium text-slate-800 dark:text-slate-200">
              Picos concentrados en Desalojo y Agregados para cierre semanal.
            </p>
          </div>
          <div>
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Nuevos frentes en 2026
            </span>
            <p className="mt-1 text-xs font-medium text-slate-800 dark:text-slate-200">
              Cemento, Agregados y Desalojo Desarrollo ganan participación en H2 2026.
            </p>
          </div>
        </div>
      </div>

      {/* Heatmap Hover Tooltip */}
      {hoveredCell && (
        <div
          role="status"
          style={{ left: hoveredCell.x, top: hoveredCell.y }}
          className="pointer-events-none fixed z-50 w-52 rounded-lg border border-slate-200 bg-white p-3 shadow-lg dark:border-slate-700 dark:bg-slate-900"
        >
          <p className="text-xs font-bold text-slate-900 dark:text-white">
            {hoveredCell.record.weekdayShort} {hoveredCell.record.formattedDate}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-1.5">
            Semana {hoveredCell.record.week} · {hoveredCell.record.monthName}
          </p>
          <p className="font-mono-num text-sm font-bold text-blue-700 dark:text-blue-400">
            {formatNumberEs(hoveredCell.total)} viajes totales
          </p>
        </div>
      )}
    </section>
  );
};
