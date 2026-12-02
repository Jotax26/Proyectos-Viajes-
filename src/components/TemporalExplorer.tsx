import React, { useMemo, useState } from 'react';
import {
  MONTHS_LABEL_ES,
  MONTHS_SHORT_ES,
  WEEKDAYS_FULL_ES,
  WEEKDAYS_SHORT_ES,
  formatNumberEs,
  getActiveProjectKeys,
  getRecordTotalForProjects,
} from '../data/tripsData';
import type { AggregationGranularity, FilterState, ProjectMeta, TripRecord } from '../types/trips';

interface TemporalExplorerProps {
  allRecords: TripRecord[];
  filteredRecords: TripRecord[];
  filters: FilterState;
  projectsMeta: ProjectMeta[];
  onSelectMonth: (monthIndex: number | 'all') => void;
  onSelectWeek: (week: number | 'all') => void;
  onSelectWeekday: (weekday: number | 'all') => void;
}

interface TooltipData {
  title: string;
  subtitle: string;
  rows: Array<{ label: string; value: number; color?: string }>;
  totalLabel?: string;
  totalValue?: number;
  x: number;
  y: number;
}

export const TemporalExplorer: React.FC<TemporalExplorerProps> = ({
  allRecords,
  filteredRecords,
  filters,
  projectsMeta,
  onSelectMonth,
  onSelectWeek,
  onSelectWeekday,
}) => {
  const [granularity, setGranularity] = useState<AggregationGranularity>('month');
  const [chartStyle, setChartStyle] = useState<'yoy' | 'stacked'>('yoy');
  const [tooltip, setTooltip] = useState<TooltipData | null>(null);

  const activeProjects = useMemo(
    () => getActiveProjectKeys(filters.selectedProjects, projectsMeta),
    [filters.selectedProjects, projectsMeta]
  );

  // Records filtered by project/weekday/week/dateRange WITHOUT year filter when in YoY comparison
  const recordsForYoY = useMemo(() => {
    return allRecords.filter((rec) => {
      if (filters.month !== 'all' && granularity !== 'month' && rec.monthIndex !== filters.month)
        return false;
      if (filters.week !== 'all' && granularity !== 'week' && rec.week !== filters.week)
        return false;
      if (filters.weekday !== 'all' && granularity !== 'day' && rec.weekdayIndex !== filters.weekday)
        return false;
      return true;
    });
  }, [allRecords, filters.month, filters.week, filters.weekday, granularity]);

  // 1. MONTHLY DATA (YoY 2025 vs 2026)
  const monthlyYoY = useMemo(() => {
    return MONTHS_SHORT_ES.map((shortName, mIdx) => {
      let y2025 = 0;
      let y2026 = 0;
      for (const rec of recordsForYoY) {
        if (rec.monthIndex !== mIdx) continue;
        const val = getRecordTotalForProjects(rec, activeProjects);
        if (rec.year === 2025) y2025 += val;
        if (rec.year === 2026) y2026 += val;
      }
      return {
        monthIndex: mIdx,
        shortName,
        fullName: MONTHS_LABEL_ES[mIdx],
        y2025,
        y2026,
      };
    });
  }, [recordsForYoY, activeProjects]);

  // 1b. CHRONOLOGICAL MONTHLY STACKED DATA
  const monthlyStacked = useMemo(() => {
    const map = new Map<
      string,
      { key: string; label: string; year: number; monthIndex: number; byProject: Record<string, number>; total: number }
    >();
    for (const rec of filteredRecords) {
      const key = `${rec.year}-${String(rec.monthIndex + 1).padStart(2, '0')}`;
      let entry = map.get(key);
      if (!entry) {
        entry = {
          key,
          label: `${MONTHS_SHORT_ES[rec.monthIndex]} ${String(rec.year).slice(2)}`,
          year: rec.year,
          monthIndex: rec.monthIndex,
          byProject: {},
          total: 0,
        };
        map.set(key, entry);
      }
      for (const pKey of activeProjects) {
        const v = rec.projects[pKey] ?? 0;
        entry.byProject[pKey] = (entry.byProject[pKey] ?? 0) + v;
        entry.total += v;
      }
    }
    return Array.from(map.values()).sort((a, b) => a.key.localeCompare(b.key));
  }, [filteredRecords, activeProjects]);

  // 2. WEEKLY DATA (Weeks 1..52)
  const weeklyData = useMemo(() => {
    const weeks = Array.from({ length: 52 }, (_, i) => i + 1);
    return weeks.map((wk) => {
      let y2025 = 0;
      let y2026 = 0;
      let filteredTotal = 0;
      for (const rec of recordsForYoY) {
        if (rec.week !== wk) continue;
        const val = getRecordTotalForProjects(rec, activeProjects);
        if (rec.year === 2025) y2025 += val;
        if (rec.year === 2026) y2026 += val;
      }
      for (const rec of filteredRecords) {
        if (rec.week !== wk) continue;
        filteredTotal += getRecordTotalForProjects(rec, activeProjects);
      }
      return { week: wk, y2025, y2026, filteredTotal };
    });
  }, [recordsForYoY, filteredRecords, activeProjects]);

  // 3. DAILY DATA + WEEKDAY PROFILE
  const dailySeries = useMemo(() => {
    return filteredRecords.map((rec) => ({
      rec,
      total: getRecordTotalForProjects(rec, activeProjects),
    }));
  }, [filteredRecords, activeProjects]);

  const weekdayProfile = useMemo(() => {
    return WEEKDAYS_SHORT_ES.map((shortLabel, wIdx) => {
      let sum2025 = 0;
      let count2025 = 0;
      let sum2026 = 0;
      let count2026 = 0;
      for (const rec of recordsForYoY) {
        if (rec.weekdayIndex !== wIdx) continue;
        const val = getRecordTotalForProjects(rec, activeProjects);
        if (rec.year === 2025) {
          sum2025 += val;
          if (val > 0) count2025 += 1;
        } else if (rec.year === 2026) {
          sum2026 += val;
          if (val > 0) count2026 += 1;
        }
      }
      return {
        wIdx,
        shortLabel,
        fullLabel: WEEKDAYS_FULL_ES[wIdx],
        sum2025,
        sum2026,
        avg2025: count2025 > 0 ? sum2025 / count2025 : 0,
        avg2026: count2026 > 0 ? sum2026 / count2026 : 0,
      };
    });
  }, [recordsForYoY, activeProjects]);

  // 4. CUMULATIVE ANNUAL DATA (2025 vs 2026)
  const cumulativeData = useMemo(() => {
    let run2025 = 0;
    let run2026 = 0;
    return MONTHS_SHORT_ES.map((shortName, mIdx) => {
      let m2025 = 0;
      let m2026 = 0;
      let has2026 = false;
      for (const rec of recordsForYoY) {
        if (rec.monthIndex !== mIdx) continue;
        const v = getRecordTotalForProjects(rec, activeProjects);
        if (rec.year === 2025) m2025 += v;
        if (rec.year === 2026) {
          m2026 += v;
          has2026 = true;
        }
      }
      run2025 += m2025;
      if (has2026) run2026 += m2026;
      return {
        monthIndex: mIdx,
        shortName,
        fullName: MONTHS_LABEL_ES[mIdx],
        m2025,
        m2026,
        cum2025: run2025,
        cum2026: has2026 ? run2026 : null,
      };
    });
  }, [recordsForYoY, activeProjects]);

  const handleMouseMove = (
    e: React.MouseEvent,
    data: Omit<TooltipData, 'x' | 'y'>
  ) => {
    setTooltip({
      ...data,
      x: Math.min(e.clientX + 14, window.innerWidth - 260),
      y: Math.max(12, Math.min(e.clientY - 24, window.innerHeight - 220)),
    });
  };

  return (
    <section
      id="comparativa"
      aria-label="Explorador temporal de viajes"
      className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
        <div>
          <h2 className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white">
            Evolución y comparativa temporal
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Analiza la cadencia de viajes comparando días, semanas, meses y años. Haz clic en una barra para filtrar.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {granularity === 'month' && (
            <div
              role="group"
              aria-label="Modo de gráfico mensual"
              className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800"
            >
              <button
                type="button"
                onClick={() => setChartStyle('yoy')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  chartStyle === 'yoy'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                2025 vs 2026
              </button>
              <button
                type="button"
                onClick={() => setChartStyle('stacked')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  chartStyle === 'stacked'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                Por proyecto
              </button>
            </div>
          )}

          {/* Granularity Switcher */}
          <div
            role="tablist"
            aria-label="Nivel temporal"
            className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800"
          >
            {(
              [
                { id: 'day', label: 'Días' },
                { id: 'week', label: 'Semanas' },
                { id: 'month', label: 'Meses' },
                { id: 'year', label: 'Años' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={granularity === tab.id}
                onClick={() => setGranularity(tab.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  granularity === tab.id
                    ? 'bg-slate-900 text-white shadow-xs dark:bg-blue-600 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* CHART VIEWPORT */}
      <div className="mt-5">
        {/* VIEW 1A: MONTHS YoY */}
        {granularity === 'month' && chartStyle === 'yoy' && (() => {
          const maxVal = Math.max(
            100,
            ...monthlyYoY.flatMap((d) => [d.y2025, d.y2026])
          );
          const niceMax = Math.ceil(maxVal / 500) * 500;
          const W = 1040;
          const H = 310;
          const pad = { top: 20, right: 20, bottom: 40, left: 54 };
          const plotW = W - pad.left - pad.right;
          const plotH = H - pad.top - pad.bottom;
          const groupW = plotW / 12;
          const barW = Math.min(24, groupW * 0.34);

          return (
            <div>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-4">
                  <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300">
                    <span className="h-2.5 w-2.5 rounded-xs bg-slate-400 dark:bg-slate-500" aria-hidden="true" />
                    Año 2025
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300">
                    <span className="h-2.5 w-2.5 rounded-xs bg-blue-600" aria-hidden="true" />
                    Año 2026
                  </span>
                </div>
                <span className="text-slate-500 dark:text-slate-400">
                  Nota: 2026 cuenta con registros hasta noviembre
                </span>
              </div>

              <svg
                viewBox={`0 0 ${W} ${H}`}
                className="w-full h-auto overflow-visible"
                role="img"
                aria-label="Comparativa mensual de viajes 2025 frente a 2026"
                onMouseLeave={() => setTooltip(null)}
              >
                {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                  const y = pad.top + plotH * (1 - ratio);
                  const val = Math.round(niceMax * ratio);
                  return (
                    <g key={ratio}>
                      <line
                        x1={pad.left}
                        x2={W - pad.right}
                        y1={y}
                        y2={y}
                        className="stroke-slate-200 dark:stroke-slate-800"
                        strokeDasharray={ratio === 0 ? undefined : '3 3'}
                      />
                      <text
                        x={pad.left - 8}
                        y={y + 4}
                        textAnchor="end"
                        className="fill-slate-500 dark:fill-slate-400 text-[11px] font-mono-num"
                      >
                        {formatNumberEs(val)}
                      </text>
                    </g>
                  );
                })}

                {monthlyYoY.map((d, i) => {
                  const cx = pad.left + i * groupW + groupW / 2;
                  const h25 = (d.y2025 / niceMax) * plotH;
                  const h26 = (d.y2026 / niceMax) * plotH;
                  const isSelected = filters.month === d.monthIndex;
                  const diff = d.y2026 - d.y2025;
                  const diffPct = d.y2025 > 0 ? (diff / d.y2025) * 100 : 0;

                  return (
                    <g
                      key={d.shortName}
                      className="cursor-pointer"
                      onClick={() =>
                        onSelectMonth(isSelected ? 'all' : d.monthIndex)
                      }
                      onMouseMove={(e) =>
                        handleMouseMove(e, {
                          title: d.fullName,
                          subtitle:
                            d.y2026 > 0 && d.y2025 > 0
                              ? `Variación: ${diff >= 0 ? '+' : ''}${formatNumberEs(diff)} (${diffPct >= 0 ? '+' : ''}${formatNumberEs(diffPct, 1)}%)`
                              : 'Comparativa anual',
                          rows: [
                            { label: '2025', value: d.y2025, color: '#94A3B8' },
                            { label: '2026', value: d.y2026, color: '#2563EB' },
                          ],
                        })
                      }
                    >
                      <rect
                        x={pad.left + i * groupW + 2}
                        y={pad.top}
                        width={groupW - 4}
                        height={plotH}
                        rx={4}
                        className={
                          isSelected
                            ? 'fill-blue-600/10 stroke-blue-600/40'
                            : 'fill-transparent hover:fill-slate-100/80 dark:hover:fill-slate-800/60'
                        }
                      />
                      <rect
                        x={cx - barW - 2}
                        y={pad.top + plotH - h25}
                        width={barW}
                        height={Math.max(0, h25)}
                        rx={2}
                        className="fill-slate-400 dark:fill-slate-500 transition-opacity"
                      />
                      <rect
                        x={cx + 2}
                        y={pad.top + plotH - h26}
                        width={barW}
                        height={Math.max(0, h26)}
                        rx={2}
                        className="fill-blue-600 dark:fill-blue-500 transition-opacity"
                      />
                      <text
                        x={cx}
                        y={H - 14}
                        textAnchor="middle"
                        className={`text-[11px] font-medium ${
                          isSelected
                            ? 'fill-blue-600 dark:fill-blue-400 font-bold'
                            : 'fill-slate-600 dark:fill-slate-300'
                        }`}
                      >
                        {d.shortName}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          );
        })()}

        {/* VIEW 1B: MONTHS STACKED BY PROJECT */}
        {granularity === 'month' && chartStyle === 'stacked' && (() => {
          const maxVal = Math.max(100, ...monthlyStacked.map((m) => m.total));
          const niceMax = Math.ceil(maxVal / 500) * 500;
          const W = 1040;
          const H = 310;
          const pad = { top: 20, right: 16, bottom: 44, left: 54 };
          const plotW = W - pad.left - pad.right;
          const plotH = H - pad.top - pad.bottom;
          const count = Math.max(1, monthlyStacked.length);
          const slotW = plotW / count;
          const barW = Math.min(30, slotW * 0.68);

          return (
            <div>
              <div className="mb-3 flex flex-wrap items-center gap-3 text-xs">
                {projectsMeta.filter((p) => activeProjects.includes(p.key)).map((proj) => (
                  <span key={proj.key} className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                    <span className="h-2.5 w-2.5 rounded-xs" style={{ backgroundColor: proj.color }} aria-hidden="true" />
                    <span>{proj.shortLabel}</span>
                  </span>
                ))}
              </div>
              <svg
                viewBox={`0 0 ${W} ${H}`}
                className="w-full h-auto overflow-visible"
                role="img"
                aria-label="Viajes mensuales apilados por proyecto"
                onMouseLeave={() => setTooltip(null)}
              >
                {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                  const y = pad.top + plotH * (1 - ratio);
                  const val = Math.round(niceMax * ratio);
                  return (
                    <g key={ratio}>
                      <line
                        x1={pad.left}
                        x2={W - pad.right}
                        y1={y}
                        y2={y}
                        className="stroke-slate-200 dark:stroke-slate-800"
                        strokeDasharray={ratio === 0 ? undefined : '3 3'}
                      />
                      <text
                        x={pad.left - 8}
                        y={y + 4}
                        textAnchor="end"
                        className="fill-slate-500 dark:fill-slate-400 text-[11px] font-mono-num"
                      >
                        {formatNumberEs(val)}
                      </text>
                    </g>
                  );
                })}

                {monthlyStacked.map((m, i) => {
                  const x = pad.left + i * slotW + (slotW - barW) / 2;
                  let currentY = pad.top + plotH;
                  const topRows = projectsMeta
                    .filter((p) => (m.byProject[p.key] ?? 0) > 0)
                    .map((p) => ({
                      label: p.shortLabel,
                      value: m.byProject[p.key] ?? 0,
                      color: p.color,
                    }))
                    .sort((a, b) => b.value - a.value)
                    .slice(0, 5);

                  return (
                    <g
                      key={m.key}
                      className="cursor-pointer"
                      onClick={() => onSelectMonth(m.monthIndex)}
                      onMouseMove={(e) =>
                        handleMouseMove(e, {
                          title: `${MONTHS_LABEL_ES[m.monthIndex]} ${m.year}`,
                          subtitle: 'Principales proyectos',
                          rows: topRows,
                          totalLabel: 'Total mes',
                          totalValue: m.total,
                        })
                      }
                    >
                      {projectsMeta.map((proj) => {
                        const val = m.byProject[proj.key] ?? 0;
                        if (val <= 0) return null;
                        const segH = (val / niceMax) * plotH;
                        currentY -= segH;
                        return (
                          <rect
                            key={proj.key}
                            x={x}
                            y={currentY}
                            width={barW}
                            height={Math.max(0.5, segH)}
                            fill={proj.color}
                          />
                        );
                      })}
                      <text
                        x={x + barW / 2}
                        y={H - 16}
                        textAnchor="middle"
                        className="fill-slate-600 dark:fill-slate-400 text-[10px] font-mono-num"
                      >
                        {m.label}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          );
        })()}

        {/* VIEW 2: WEEKS (1..52) */}
        {granularity === 'week' && (() => {
          const maxVal = Math.max(
            50,
            ...weeklyData.flatMap((w) => [w.y2025, w.y2026])
          );
          const niceMax = Math.ceil(maxVal / 100) * 100;
          const W = 1040;
          const H = 310;
          const pad = { top: 20, right: 16, bottom: 40, left: 50 };
          const plotW = W - pad.left - pad.right;
          const plotH = H - pad.top - pad.bottom;
          const slotW = plotW / 52;
          const barW = Math.max(3, slotW * 0.36);

          return (
            <div>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-4">
                  <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300">
                    <span className="h-2.5 w-2.5 rounded-xs bg-slate-400 dark:bg-slate-500" aria-hidden="true" />
                    Semana 2025
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300">
                    <span className="h-2.5 w-2.5 rounded-xs bg-blue-600" aria-hidden="true" />
                    Semana 2026
                  </span>
                </div>
                <span className="text-slate-500 dark:text-slate-400">
                  Comparativa semanal de las 52 semanas del año
                </span>
              </div>

              <svg
                viewBox={`0 0 ${W} ${H}`}
                className="w-full h-auto overflow-visible"
                role="img"
                aria-label="Comparativa semanal de viajes entre 2025 y 2026"
                onMouseLeave={() => setTooltip(null)}
              >
                {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                  const y = pad.top + plotH * (1 - ratio);
                  const val = Math.round(niceMax * ratio);
                  return (
                    <g key={ratio}>
                      <line
                        x1={pad.left}
                        x2={W - pad.right}
                        y1={y}
                        y2={y}
                        className="stroke-slate-200 dark:stroke-slate-800"
                        strokeDasharray={ratio === 0 ? undefined : '3 3'}
                      />
                      <text
                        x={pad.left - 8}
                        y={y + 4}
                        textAnchor="end"
                        className="fill-slate-500 dark:fill-slate-400 text-[11px] font-mono-num"
                      >
                        {formatNumberEs(val)}
                      </text>
                    </g>
                  );
                })}

                {weeklyData.map((w, i) => {
                  const cx = pad.left + i * slotW + slotW / 2;
                  const h25 = (w.y2025 / niceMax) * plotH;
                  const h26 = (w.y2026 / niceMax) * plotH;
                  const isSelected = filters.week === w.week;
                  const diff = w.y2026 - w.y2025;

                  return (
                    <g
                      key={w.week}
                      className="cursor-pointer"
                      onClick={() => onSelectWeek(isSelected ? 'all' : w.week)}
                      onMouseMove={(e) =>
                        handleMouseMove(e, {
                          title: `Semana ${w.week}`,
                          subtitle:
                            w.y2026 > 0 && w.y2025 > 0
                              ? `Diferencia: ${diff >= 0 ? '+' : ''}${formatNumberEs(diff)} viajes`
                              : 'Totales semanales',
                          rows: [
                            { label: '2025', value: w.y2025, color: '#94A3B8' },
                            { label: '2026', value: w.y2026, color: '#2563EB' },
                          ],
                        })
                      }
                    >
                      <rect
                        x={pad.left + i * slotW}
                        y={pad.top}
                        width={slotW}
                        height={plotH}
                        className={
                          isSelected
                            ? 'fill-blue-600/15'
                            : 'fill-transparent hover:fill-slate-100/80 dark:hover:fill-slate-800/60'
                        }
                      />
                      <rect
                        x={cx - barW - 0.5}
                        y={pad.top + plotH - h25}
                        width={barW}
                        height={Math.max(0, h25)}
                        rx={1}
                        className="fill-slate-400 dark:fill-slate-500"
                      />
                      <rect
                        x={cx + 0.5}
                        y={pad.top + plotH - h26}
                        width={barW}
                        height={Math.max(0, h26)}
                        rx={1}
                        className="fill-blue-600 dark:fill-blue-500"
                      />
                      {(w.week === 1 || w.week % 4 === 0) && (
                        <text
                          x={cx}
                          y={H - 14}
                          textAnchor="middle"
                          className={`text-[10px] font-mono-num ${
                            isSelected
                              ? 'fill-blue-600 font-bold'
                              : 'fill-slate-500 dark:fill-slate-400'
                          }`}
                        >
                          S{w.week}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>
            </div>
          );
        })()}

        {/* VIEW 3: DAYS (Daily series + Weekday profile) */}
        {granularity === 'day' && (() => {
          const maxDaily = Math.max(20, ...dailySeries.map((d) => d.total));
          const niceDailyMax = Math.ceil(maxDaily / 50) * 50;
          const W = 1040;
          const H = 220;
          const pad = { top: 16, right: 16, bottom: 32, left: 46 };
          const plotW = W - pad.left - pad.right;
          const plotH = H - pad.top - pad.bottom;
          const n = Math.max(1, dailySeries.length);
          const step = plotW / n;

          const maxWd = Math.max(100, ...weekdayProfile.flatMap((w) => [w.sum2025, w.sum2026]));
          const niceWdMax = Math.ceil(maxWd / 500) * 500;

          return (
            <div className="space-y-6">
              <div>
                <div className="mb-2 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>Serie cronológica diaria ({formatNumberEs(dailySeries.length)} días en filtro)</span>
                  <span className="font-mono-num">Pico: {formatNumberEs(maxDaily)} viajes/día</span>
                </div>
                <svg
                  viewBox={`0 0 ${W} ${H}`}
                  className="w-full h-auto overflow-visible"
                  role="img"
                  aria-label="Serie diaria de viajes"
                  onMouseLeave={() => setTooltip(null)}
                >
                  {[0, 0.5, 1].map((ratio) => {
                    const y = pad.top + plotH * (1 - ratio);
                    return (
                      <g key={ratio}>
                        <line
                          x1={pad.left}
                          x2={W - pad.right}
                          y1={y}
                          y2={y}
                          className="stroke-slate-200 dark:stroke-slate-800"
                          strokeDasharray={ratio === 0 ? undefined : '3 3'}
                        />
                        <text
                          x={pad.left - 8}
                          y={y + 4}
                          textAnchor="end"
                          className="fill-slate-500 dark:fill-slate-400 text-[11px] font-mono-num"
                        >
                          {formatNumberEs(Math.round(niceDailyMax * ratio))}
                        </text>
                      </g>
                    );
                  })}

                  {dailySeries.map((d, i) => {
                    const barH = (d.total / niceDailyMax) * plotH;
                    const x = pad.left + i * step;
                    const barW = Math.max(1, step * 0.85);
                    const isWeekend = d.rec.weekdayIndex >= 5;
                    const topRows = projectsMeta
                      .filter((p) => (d.rec.projects[p.key] ?? 0) > 0)
                      .map((p) => ({
                        label: p.shortLabel,
                        value: d.rec.projects[p.key] ?? 0,
                        color: p.color,
                      }))
                      .sort((a, b) => b.value - a.value)
                      .slice(0, 4);

                    return (
                      <rect
                        key={d.rec.id}
                        x={x}
                        y={pad.top + plotH - barH}
                        width={barW}
                        height={Math.max(0.5, barH)}
                        className={
                          isWeekend
                            ? 'fill-teal-600 dark:fill-teal-500 cursor-pointer'
                            : 'fill-blue-600 dark:fill-blue-500 cursor-pointer'
                        }
                        onMouseMove={(e) =>
                          handleMouseMove(e, {
                            title: `${d.rec.weekdayShort} ${d.rec.formattedDate}`,
                            subtitle: `Semana ${d.rec.week} · ${d.rec.monthName}`,
                            rows: topRows,
                            totalLabel: 'Total día',
                            totalValue: d.total,
                          })
                        }
                      />
                    );
                  })}

                  {/* Sparse X-axis labels */}
                  {dailySeries
                    .filter((_, idx) => idx === 0 || idx === Math.floor(n / 2) || idx === n - 1)
                    .map((d) => {
                      const originalIdx = dailySeries.indexOf(d);
                      const x = pad.left + originalIdx * step;
                      return (
                        <text
                          key={d.rec.id}
                          x={x}
                          y={H - 8}
                          textAnchor={originalIdx === 0 ? 'start' : originalIdx === n - 1 ? 'end' : 'middle'}
                          className="fill-slate-500 dark:fill-slate-400 text-[10px] font-mono-num"
                        >
                          {d.rec.formattedDate}
                        </text>
                      );
                    })}
                </svg>
              </div>

              {/* Day-of-Week Breakdown */}
              <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Comparativa por día de la semana (Lunes a Domingo)
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Haz clic en un día para aislar ese día en todo el dashboard.
                    </p>
                  </div>
                  <div className="flex items-center gap-4 text-xs">
                    <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                      <span className="h-2.5 w-2.5 rounded-xs bg-slate-400" aria-hidden="true" />
                      2025
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                      <span className="h-2.5 w-2.5 rounded-xs bg-teal-600" aria-hidden="true" />
                      2026
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
                  {weekdayProfile.map((w) => {
                    const isSelected = filters.weekday === w.wIdx;
                    const p25 = (w.sum2025 / niceWdMax) * 100;
                    const p26 = (w.sum2026 / niceWdMax) * 100;
                    return (
                      <button
                        key={w.shortLabel}
                        type="button"
                        onClick={() => onSelectWeekday(isSelected ? 'all' : w.wIdx)}
                        className={`flex flex-col rounded-lg border p-3 text-left transition-colors cursor-pointer ${
                          isSelected
                            ? 'border-blue-600 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/30'
                            : 'border-slate-200 bg-slate-50/60 hover:bg-slate-100/80 dark:border-slate-800 dark:bg-slate-800/40 dark:hover:bg-slate-800'
                        }`}
                      >
                        <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                          {w.fullLabel}
                        </span>
                        <div className="mt-2 space-y-1.5 w-full">
                          <div>
                            <div className="flex justify-between text-[11px] font-mono-num text-slate-500 dark:text-slate-400">
                              <span>2025</span>
                              <span>{formatNumberEs(w.sum2025)}</span>
                            </div>
                            <div className="mt-0.5 h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                              <div className="h-full bg-slate-400" style={{ width: `${Math.min(100, p25)}%` }} />
                            </div>
                          </div>
                          <div>
                            <div className="flex justify-between text-[11px] font-mono-num text-slate-700 dark:text-slate-200">
                              <span>2026</span>
                              <span>{formatNumberEs(w.sum2026)}</span>
                            </div>
                            <div className="mt-0.5 h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                              <div className="h-full bg-teal-600 dark:bg-teal-500" style={{ width: `${Math.min(100, p26)}%` }} />
                            </div>
                          </div>
                        </div>
                        <span className="mt-2 text-[11px] font-mono-num text-slate-500 dark:text-slate-400">
                          Prom: {formatNumberEs(w.avg2026, 1)} / día
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          );
        })()}

        {/* VIEW 4: YEARS (Cumulative Curve + Annual Summary) */}
        {granularity === 'year' && (() => {
          const maxCum = Math.max(
            1000,
            ...cumulativeData.flatMap((c) => [c.cum2025, c.cum2026 ?? 0])
          );
          const niceMax = Math.ceil(maxCum / 2500) * 2500;
          const W = 1040;
          const H = 290;
          const pad = { top: 20, right: 24, bottom: 38, left: 60 };
          const plotW = W - pad.left - pad.right;
          const plotH = H - pad.top - pad.bottom;

          const xAt = (idx: number) => pad.left + (idx / 11) * plotW;
          const yAt = (val: number) => pad.top + plotH - (val / niceMax) * plotH;

          const path2025 = cumulativeData
            .map((d, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i)} ${yAt(d.cum2025)}`)
            .join(' ');

          const points2026 = cumulativeData.filter((d) => d.cum2026 !== null);
          const path2026 = points2026
            .map((d, i) => `${i === 0 ? 'M' : 'L'} ${xAt(d.monthIndex)} ${yAt(d.cum2026 ?? 0)}`)
            .join(' ');

          const total2025Full = cumulativeData[11]?.cum2025 ?? 0;
          const total2025Nov = cumulativeData[10]?.cum2025 ?? 0;
          const total2026Nov = cumulativeData[10]?.cum2026 ?? 0;
          const ytdDelta = total2026Nov - total2025Nov;
          const ytdPct = total2025Nov > 0 ? (ytdDelta / total2025Nov) * 100 : 0;

          return (
            <div className="space-y-5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/50">
                  <span className="text-xs text-slate-500 dark:text-slate-400">Año 2025 (Ene–Nov)</span>
                  <p className="mt-1 font-mono-num text-xl font-bold text-slate-900 dark:text-white">
                    {formatNumberEs(total2025Nov)} viajes
                  </p>
                  <span className="text-xs font-mono-num text-slate-500 dark:text-slate-400">
                    Total anual completo (con Dic): {formatNumberEs(total2025Full)}
                  </span>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/50">
                  <span className="text-xs text-slate-500 dark:text-slate-400">Año 2026 (Ene–Nov)</span>
                  <p className="mt-1 font-mono-num text-xl font-bold text-blue-700 dark:text-blue-400">
                    {formatNumberEs(total2026Nov)} viajes
                  </p>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Último registro: 30/11/2026
                  </span>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/50">
                  <span className="text-xs text-slate-500 dark:text-slate-400">Diferencia acumulada (Ene–Nov)</span>
                  <p
                    className={`mt-1 font-mono-num text-xl font-bold ${
                      ytdDelta >= 0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-red-700 dark:text-red-400'
                    }`}
                  >
                    {ytdDelta >= 0 ? '+' : ''}
                    {formatNumberEs(ytdDelta)} viajes
                  </p>
                  <span className="text-xs font-mono-num text-slate-500 dark:text-slate-400">
                    Variación interanual: {ytdPct >= 0 ? '+' : ''}{formatNumberEs(ytdPct, 1)}%
                  </span>
                </div>
              </div>

              <svg
                viewBox={`0 0 ${W} ${H}`}
                className="w-full h-auto overflow-visible"
                role="img"
                aria-label="Curva acumulada anual de viajes 2025 vs 2026"
                onMouseLeave={() => setTooltip(null)}
              >
                {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                  const y = pad.top + plotH * (1 - ratio);
                  return (
                    <g key={ratio}>
                      <line
                        x1={pad.left}
                        x2={W - pad.right}
                        y1={y}
                        y2={y}
                        className="stroke-slate-200 dark:stroke-slate-800"
                        strokeDasharray={ratio === 0 ? undefined : '3 3'}
                      />
                      <text
                        x={pad.left - 8}
                        y={y + 4}
                        textAnchor="end"
                        className="fill-slate-500 dark:fill-slate-400 text-[11px] font-mono-num"
                      >
                        {formatNumberEs(Math.round(niceMax * ratio))}
                      </text>
                    </g>
                  );
                })}

                <path
                  d={path2025}
                  fill="none"
                  className="stroke-slate-400 dark:stroke-slate-500"
                  strokeWidth={2.5}
                  strokeDasharray="6 4"
                />
                <path
                  d={path2026}
                  fill="none"
                  className="stroke-blue-600 dark:stroke-blue-400"
                  strokeWidth={3}
                />

                {cumulativeData.map((d, i) => {
                  const cx = xAt(i);
                  return (
                    <g
                      key={d.shortName}
                      className="cursor-pointer"
                      onMouseMove={(e) =>
                        handleMouseMove(e, {
                          title: `Acumulado a ${d.fullName}`,
                          subtitle: 'Viajes acumulados desde enero',
                          rows: [
                            { label: '2025 acum.', value: d.cum2025, color: '#94A3B8' },
                            ...(d.cum2026 !== null
                              ? [{ label: '2026 acum.', value: d.cum2026, color: '#2563EB' }]
                              : []),
                          ],
                        })
                      }
                    >
                      <circle cx={cx} cy={yAt(d.cum2025)} r={4} className="fill-slate-400 dark:fill-slate-500" />
                      {d.cum2026 !== null && (
                        <circle
                          cx={cx}
                          cy={yAt(d.cum2026)}
                          r={4.5}
                          className="fill-blue-600 dark:fill-blue-400 stroke-white dark:stroke-slate-900"
                          strokeWidth={1.5}
                        />
                      )}
                      <text
                        x={cx}
                        y={H - 12}
                        textAnchor="middle"
                        className="fill-slate-600 dark:fill-slate-400 text-[11px]"
                      >
                        {d.shortName}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          );
        })()}
      </div>

      {/* Floating Tooltip */}
      {tooltip && (
        <div
          role="status"
          style={{ left: tooltip.x, top: tooltip.y }}
          className="pointer-events-none fixed z-50 w-56 rounded-lg border border-slate-200 bg-white p-3 shadow-lg dark:border-slate-700 dark:bg-slate-900"
        >
          <p className="text-xs font-bold text-slate-900 dark:text-white capitalize">
            {tooltip.title}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-2">
            {tooltip.subtitle}
          </p>
          <div className="space-y-1">
            {tooltip.rows.map((r) => (
              <div key={r.label} className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                  {r.color && (
                    <span
                      className="h-2 w-2 rounded-xs shrink-0"
                      style={{ backgroundColor: r.color }}
                      aria-hidden="true"
                    />
                  )}
                  <span>{r.label}</span>
                </span>
                <span className="font-mono-num font-semibold text-slate-900 dark:text-white">
                  {formatNumberEs(r.value)}
                </span>
              </div>
            ))}
          </div>
          {tooltip.totalValue !== undefined && (
            <div className="mt-2 flex items-center justify-between border-t border-slate-100 pt-1.5 text-xs font-bold text-slate-900 dark:border-slate-800 dark:text-white">
              <span>{tooltip.totalLabel}</span>
              <span className="font-mono-num">{formatNumberEs(tooltip.totalValue)}</span>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
