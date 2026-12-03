import React, { useEffect, useMemo, useRef, useState } from 'react';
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
import { SinglePeriodBreakdown } from './SinglePeriodBreakdown';

interface TemporalExplorerProps {
  allRecords: TripRecord[];
  filteredRecords: TripRecord[];
  filters: FilterState;
  projectsMeta: ProjectMeta[];
  onSelectMonth: (monthIndex: number | 'all') => void;
  onSelectWeek: (week: number | 'all') => void;
  onSelectWeekday: (weekday: number | 'all') => void;
  onSelectDate?: (dateKey: string) => void;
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

function computeMovingAverage(values: number[], windowSize: number): number[] {
  return values.map((_, idx) => {
    const start = Math.max(0, idx - (windowSize - 1));
    const slice = values.slice(start, idx + 1);
    return slice.reduce((sum, v) => sum + v, 0) / slice.length;
  });
}

export const TemporalExplorer: React.FC<TemporalExplorerProps> = ({
  allRecords,
  filteredRecords,
  filters,
  projectsMeta,
  onSelectMonth,
  onSelectWeek,
  onSelectWeekday,
  onSelectDate,
}) => {
  const [granularity, setGranularity] = useState<AggregationGranularity>('month');
  const [chartStyle, setChartStyle] = useState<'yoy' | 'stacked'>('yoy');
  const [weekStyle, setWeekStyle] = useState<'yoy' | 'stacked'>('yoy');
  const [weekWindow, setWeekWindow] = useState<'16' | '26' | 'all'>('26');
  const [monthWindow, setMonthWindow] = useState<'12' | 'all'>('all');
  const [dayWindow, setDayWindow] = useState<'30' | '90' | 'all'>('30');
  const [dayStyle, setDayStyle] = useState<'total' | 'stacked'>('total');
  const [yearStyle, setYearStyle] = useState<'cumulative' | 'stacked'>('cumulative');
  const [tooltip, setTooltip] = useState<TooltipData | null>(null);
  const dayScrollRef = useRef<HTMLDivElement | null>(null);
  const weekScrollRef = useRef<HTMLDivElement | null>(null);

  const activeProjects = useMemo(
    () => getActiveProjectKeys(filters.selectedProjects, projectsMeta),
    [filters.selectedProjects, projectsMeta]
  );

  const activeProjectList = useMemo(
    () => projectsMeta.filter((p) => activeProjects.includes(p.key)),
    [projectsMeta, activeProjects]
  );

  // Records filtered by project/weekday/week/month WITHOUT year filter when in YoY comparison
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

  // Latest recorded date overall & for 2026
  const latestInfo = useMemo(() => {
    let latestRec: TripRecord | null = null;
    let latest2026Rec: TripRecord | null = null;
    for (const rec of allRecords) {
      if (!latestRec || rec.dateKey > latestRec.dateKey) latestRec = rec;
      if (rec.year === 2026 && (!latest2026Rec || rec.dateKey > latest2026Rec.dateKey)) {
        latest2026Rec = rec;
      }
    }
    return { latestRec, latest2026Rec };
  }, [allRecords]);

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
      {
        key: string;
        label: string;
        year: number;
        monthIndex: number;
        byProject: Record<string, number>;
        total: number;
      }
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

  // 2. WEEKLY DATA (Weeks 1..52 YoY)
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

  // 2b. CHRONOLOGICAL WEEKLY STACKED DATA
  const weeklyStacked = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        label: string;
        year: number;
        week: number;
        dateRange: string;
        firstDate: string;
        lastDate: string;
        byProject: Record<string, number>;
        total: number;
      }
    >();
    for (const rec of filteredRecords) {
      const key = `${rec.year}-W${String(rec.week).padStart(2, '0')}`;
      let entry = map.get(key);
      if (!entry) {
        entry = {
          key,
          label: `S${rec.week} '${String(rec.year).slice(2)}`,
          year: rec.year,
          week: rec.week,
          dateRange: rec.formattedDate,
          firstDate: rec.formattedDate,
          lastDate: rec.formattedDate,
          byProject: {},
          total: 0,
        };
        map.set(key, entry);
      } else {
        entry.lastDate = rec.formattedDate;
        entry.dateRange =
          entry.firstDate === entry.lastDate
            ? entry.firstDate
            : `${entry.firstDate.slice(0, 5)}–${entry.lastDate.slice(0, 5)}`;
      }
      for (const pKey of activeProjects) {
        const v = rec.projects[pKey] ?? 0;
        entry.byProject[pKey] = (entry.byProject[pKey] ?? 0) + v;
        entry.total += v;
      }
    }
    return Array.from(map.values()).sort((a, b) => a.key.localeCompare(b.key));
  }, [filteredRecords, activeProjects]);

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

  // 4b. ANNUAL PROJECT BREAKDOWN (2025 comparable vs 2025 completo vs 2026 actual)
  const annualProjectSummary = useMemo(() => {
    const active2026Months = cumulativeData.filter((d) => d.cum2026 !== null);
    const cutoffMonthIdx =
      active2026Months.length > 0
        ? active2026Months[active2026Months.length - 1].monthIndex
        : 11;

    const buckets = [
      {
        key: '2025_ytd',
        label: `2025 (Ene–${MONTHS_SHORT_ES[cutoffMonthIdx]})`,
        shortLabel: `2025 (Ene–${MONTHS_SHORT_ES[cutoffMonthIdx]})`,
        byProject: {} as Record<string, number>,
        total: 0,
      },
      {
        key: '2025_full',
        label: '2025 (Año completo)',
        shortLabel: '2025 completo',
        byProject: {} as Record<string, number>,
        total: 0,
      },
      {
        key: '2026_ytd',
        label: `2026 (Ene–${MONTHS_SHORT_ES[cutoffMonthIdx]})`,
        shortLabel: `2026 (Ene–${MONTHS_SHORT_ES[cutoffMonthIdx]})`,
        byProject: {} as Record<string, number>,
        total: 0,
      },
    ];

    for (const rec of recordsForYoY) {
      for (const pKey of activeProjects) {
        const val = rec.projects[pKey] ?? 0;
        if (val <= 0) continue;
        if (rec.year === 2025) {
          buckets[1].byProject[pKey] = (buckets[1].byProject[pKey] ?? 0) + val;
          buckets[1].total += val;
          if (rec.monthIndex <= cutoffMonthIdx) {
            buckets[0].byProject[pKey] = (buckets[0].byProject[pKey] ?? 0) + val;
            buckets[0].total += val;
          }
        } else if (rec.year === 2026) {
          buckets[2].byProject[pKey] = (buckets[2].byProject[pKey] ?? 0) + val;
          buckets[2].total += val;
        }
      }
    }

    return { cutoffMonthIdx, buckets };
  }, [recordsForYoY, activeProjects, cumulativeData]);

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

  useEffect(() => {
    if (granularity === 'day' && dayWindow === 'all' && dayScrollRef.current) {
      dayScrollRef.current.scrollLeft = dayScrollRef.current.scrollWidth;
    }
  }, [granularity, dayWindow, dailySeries.length]);

  useEffect(() => {
    if (granularity === 'week' && weekStyle === 'stacked' && weekWindow === 'all' && weekScrollRef.current) {
      weekScrollRef.current.scrollLeft = weekScrollRef.current.scrollWidth;
    }
  }, [granularity, weekStyle, weekWindow, weeklyStacked.length]);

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
            Analiza la cadencia y tendencia de viajes por días, semanas, meses y años. Haz clic en una barra para filtrar.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {granularity === 'day' && (
            <div
              role="group"
              aria-label="Modo de gráfico diario"
              className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800"
            >
              <button
                type="button"
                onClick={() => setDayStyle('total')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  dayStyle === 'total'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                Totales
              </button>
              <button
                type="button"
                onClick={() => setDayStyle('stacked')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  dayStyle === 'stacked'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                Por proyecto
              </button>
            </div>
          )}

          {granularity === 'week' && (
            <div
              role="group"
              aria-label="Modo de gráfico semanal"
              className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800"
            >
              <button
                type="button"
                onClick={() => setWeekStyle('yoy')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  weekStyle === 'yoy'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                2025 vs 2026
              </button>
              <button
                type="button"
                onClick={() => setWeekStyle('stacked')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  weekStyle === 'stacked'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                Por proyecto
              </button>
            </div>
          )}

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

          {granularity === 'year' && (
            <div
              role="group"
              aria-label="Modo de gráfico anual"
              className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800"
            >
              <button
                type="button"
                onClick={() => setYearStyle('cumulative')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  yearStyle === 'cumulative'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                Curva acumulada
              </button>
              <button
                type="button"
                onClick={() => setYearStyle('stacked')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  yearStyle === 'stacked'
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
          const active2026 = monthlyYoY.filter((d) => d.y2026 > 0);
          const active2025 = monthlyYoY.filter((d) => d.y2025 > 0);
          const trendTarget = active2026.length > 0 ? '2026' : '2025';
          const trendSource = trendTarget === '2026' ? active2026 : active2025;
          const avgValue =
            trendSource.length > 0
              ? trendSource.reduce((s, d) => s + (trendTarget === '2026' ? d.y2026 : d.y2025), 0) /
                trendSource.length
              : 0;
          const avg2025 =
            active2025.length > 0
              ? active2025.reduce((s, d) => s + d.y2025, 0) / active2025.length
              : 0;
          const peakMonth = monthlyYoY.reduce(
            (best, cur) => {
              const curBest = Math.max(cur.y2025, cur.y2026);
              return curBest > best.val
                ? {
                    val: curBest,
                    label: `${cur.shortName} ${cur.y2026 >= cur.y2025 ? '2026' : '2025'}`,
                  }
                : best;
            },
            { val: 0, label: '—' }
          );

          const maxVal = Math.max(
            100,
            ...monthlyYoY.flatMap((d) => [d.y2025, d.y2026])
          );
          const niceMax = Math.ceil(maxVal / 500) * 500;
          const W = 1040;
          const H = 320;
          const pad = { top: 28, right: 20, bottom: 40, left: 54 };
          const plotW = W - pad.left - pad.right;
          const plotH = H - pad.top - pad.bottom;
          const groupW = plotW / 12;
          const barW = Math.min(22, groupW * 0.32);

          // 3-month moving average over active months
          const trendValues = computeMovingAverage(
            trendSource.map((d) => (trendTarget === '2026' ? d.y2026 : d.y2025)),
            3
          );
          const maPath =
            trendSource.length > 2
              ? trendSource
                  .map((d, idx) => {
                    const cx = pad.left + d.monthIndex * groupW + groupW / 2;
                    const cy = pad.top + plotH - (trendValues[idx] / niceMax) * plotH;
                    return `${idx === 0 ? 'M' : 'L'} ${cx.toFixed(1)} ${cy.toFixed(1)}`;
                  })
                  .join(' ')
              : '';

          return (
            <div>
              {/* Summary Strip */}
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-medium text-slate-700 dark:text-slate-200 font-mono-num">
                    Comparando 12 meses
                  </span>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                  <span className="text-slate-500 dark:text-slate-400 font-mono-num">
                    Prom 2025: {formatNumberEs(avg2025, 0)} / mes
                  </span>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                  <span className="text-slate-500 dark:text-slate-400 font-mono-num">
                    Prom {trendTarget}: {formatNumberEs(avgValue, 0)} / mes
                  </span>
                  {peakMonth.val > 0 && (
                    <>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                      <span className="text-slate-500 dark:text-slate-400 font-mono-num">
                        Máximo: {formatNumberEs(peakMonth.val)} ({peakMonth.label})
                      </span>
                    </>
                  )}
                </div>
                <span className="text-slate-500 dark:text-slate-400">
                  {latestInfo.latest2026Rec
                    ? `2026 actualizado al ${latestInfo.latest2026Rec.formattedDate}`
                    : 'Comparativa interanual'}
                </span>
              </div>

              {/* Legend */}
              <div className="mb-3 flex flex-wrap items-center gap-4 text-xs">
                <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300">
                  <span className="h-2.5 w-2.5 rounded-xs bg-slate-400 dark:bg-slate-500" aria-hidden="true" />
                  Año 2025
                </span>
                <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300">
                  <span className="h-2.5 w-2.5 rounded-xs bg-blue-600" aria-hidden="true" />
                  Año 2026
                </span>
                {avgValue > 0 && (
                  <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                    <span className="h-0.5 w-4 border-t-2 border-dashed border-slate-400" aria-hidden="true" />
                    Promedio {trendTarget} ({formatNumberEs(avgValue, 0)})
                  </span>
                )}
                {maPath && (
                  <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                    <span className="h-0.5 w-4 bg-amber-500" aria-hidden="true" />
                    Tendencia 3 meses ({trendTarget})
                  </span>
                )}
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

                {/* Average Reference Line */}
                {avgValue > 0 && (
                  <line
                    x1={pad.left}
                    x2={W - pad.right}
                    y1={pad.top + plotH - (avgValue / niceMax) * plotH}
                    y2={pad.top + plotH - (avgValue / niceMax) * plotH}
                    className="stroke-slate-400 dark:stroke-slate-500"
                    strokeWidth={1.25}
                    strokeDasharray="5 4"
                  />
                )}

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
                        x={cx - barW - 3}
                        y={pad.top + plotH - h25}
                        width={barW}
                        height={Math.max(0, h25)}
                        rx={2}
                        className="fill-slate-400 dark:fill-slate-500 transition-opacity"
                      />
                      {d.y2025 > 0 && (
                        <text
                          x={cx - barW / 2 - 3}
                          y={Math.max(12, pad.top + plotH - h25 - 5)}
                          textAnchor="middle"
                          className="fill-slate-500 dark:fill-slate-400 text-[9px] font-mono-num"
                        >
                          {formatNumberEs(d.y2025)}
                        </text>
                      )}
                      <rect
                        x={cx + 3}
                        y={pad.top + plotH - h26}
                        width={barW}
                        height={Math.max(0, h26)}
                        rx={2}
                        className="fill-blue-600 dark:fill-blue-500 transition-opacity"
                      />
                      {d.y2026 > 0 && (
                        <text
                          x={cx + barW / 2 + 3}
                          y={Math.max(12, pad.top + plotH - h26 - 5)}
                          textAnchor="middle"
                          className="fill-blue-700 dark:fill-blue-300 text-[9px] font-mono-num font-semibold"
                        >
                          {formatNumberEs(d.y2026)}
                        </text>
                      )}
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

                {/* 3-month Moving Average Overlay */}
                {maPath && (
                  <path
                    d={maPath}
                    fill="none"
                    className="stroke-amber-500 dark:stroke-amber-400 pointer-events-none"
                    strokeWidth={2.25}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}
              </svg>
            </div>
          );
        })()}

        {/* VIEW 1B: MONTHS STACKED BY PROJECT */}
        {granularity === 'month' && chartStyle === 'stacked' && (() => {
          const canZoom = monthlyStacked.length > 12;
          const visibleMonths =
            !canZoom || monthWindow === 'all'
              ? monthlyStacked
              : monthlyStacked.slice(-12);

          const maxVal = Math.max(100, ...visibleMonths.map((m) => m.total));
          const niceMax = Math.ceil(maxVal / 500) * 500;
          const visibleSum = visibleMonths.reduce((s, m) => s + m.total, 0);
          const visibleAvg = visibleMonths.length > 0 ? visibleSum / visibleMonths.length : 0;
          const peakMonth = visibleMonths.reduce(
            (best, cur) => (cur.total > best.total ? cur : best),
            visibleMonths[0] ?? { label: '—', total: 0 }
          );

          const W = 1040;
          const H = 320;
          const pad = { top: 28, right: 16, bottom: 44, left: 54 };
          const plotW = W - pad.left - pad.right;
          const plotH = H - pad.top - pad.bottom;
          const count = Math.max(1, visibleMonths.length);
          const slotW = plotW / count;
          const barW = Math.min(34, slotW * 0.66);

          const ma3 = computeMovingAverage(
            visibleMonths.map((m) => m.total),
            3
          );
          const maPath =
            visibleMonths.length > 2
              ? visibleMonths
                  .map((_, idx) => {
                    const cx = pad.left + idx * slotW + slotW / 2;
                    const cy = pad.top + plotH - (ma3[idx] / niceMax) * plotH;
                    return `${idx === 0 ? 'M' : 'L'} ${cx.toFixed(1)} ${cy.toFixed(1)}`;
                  })
                  .join(' ')
              : '';

          return (
            <div>
              {/* Summary Strip + Zoom */}
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-200 font-mono-num">
                    Mostrando {formatNumberEs(visibleMonths.length)} de {formatNumberEs(monthlyStacked.length)} meses
                  </span>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                  <span className="text-slate-500 dark:text-slate-400 font-mono-num">
                    Prom: {formatNumberEs(visibleAvg, 0)} / mes
                  </span>
                  {visibleMonths.length > 0 && (
                    <>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                      <span className="text-slate-500 dark:text-slate-400 font-mono-num">
                        Máximo: {formatNumberEs(peakMonth.total)} ({peakMonth.label})
                      </span>
                    </>
                  )}
                </div>

                {canZoom && (
                  <div
                    role="group"
                    aria-label="Rango de meses visibles"
                    className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800"
                  >
                    {(
                      [
                        { id: '12', label: 'Últimos 12 meses' },
                        { id: 'all', label: `Todo (${monthlyStacked.length})` },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setMonthWindow(opt.id)}
                        className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          monthWindow === opt.id
                            ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Legend */}
              <div className="mb-3 flex flex-wrap items-center gap-3 text-xs">
                {activeProjectList.map((proj) => (
                  <span key={proj.key} className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                    <span className="h-2.5 w-2.5 rounded-xs" style={{ backgroundColor: proj.color }} aria-hidden="true" />
                    <span>{proj.shortLabel}</span>
                  </span>
                ))}
                {visibleMonths.length > 1 && visibleAvg > 0 && (
                  <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                    <span className="h-0.5 w-4 border-t-2 border-dashed border-slate-400" aria-hidden="true" />
                    Promedio ({formatNumberEs(visibleAvg, 0)})
                  </span>
                )}
                {maPath && (
                  <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                    <span className="h-0.5 w-4 bg-amber-500" aria-hidden="true" />
                    Tendencia 3 meses
                  </span>
                )}
              </div>

              {visibleMonths.length === 0 ? (
                <p className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                  No hay meses que coincidan con el filtro seleccionado.
                </p>
              ) : visibleMonths.length === 1 ? (
                <SinglePeriodBreakdown
                  title={`Desglose de ${MONTHS_LABEL_ES[visibleMonths[0].monthIndex]} ${visibleMonths[0].year}`}
                  subtitle="Distribución mensual por proyecto"
                  total={visibleMonths[0].total}
                  emptyMessage="Sin viajes registrados en este mes para los proyectos seleccionados."
                  activeProjectList={activeProjectList}
                  byProject={visibleMonths[0].byProject}
                />
              ) : (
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

                  {/* Average Reference Line */}
                  {visibleAvg > 0 && (
                    <line
                      x1={pad.left}
                      x2={W - pad.right}
                      y1={pad.top + plotH - (visibleAvg / niceMax) * plotH}
                      y2={pad.top + plotH - (visibleAvg / niceMax) * plotH}
                      className="stroke-slate-400 dark:stroke-slate-500"
                      strokeWidth={1.25}
                      strokeDasharray="5 4"
                    />
                  )}

                  {visibleMonths.map((m, i) => {
                    const cx = pad.left + i * slotW + slotW / 2;
                    const x = cx - barW / 2;
                    const totalBarH = (m.total / niceMax) * plotH;
                    let currentY = pad.top + plotH;
                    const topRows = projectsMeta
                      .filter((p) => (m.byProject[p.key] ?? 0) > 0)
                      .map((p) => ({
                        label: p.shortLabel,
                        value: m.byProject[p.key] ?? 0,
                        color: p.color,
                      }))
                      .sort((a, b) => b.value - a.value)
                      .slice(0, 6);

                    return (
                      <g
                        key={m.key}
                        className="cursor-pointer"
                        onClick={() => onSelectMonth(filters.month === m.monthIndex ? 'all' : m.monthIndex)}
                        onMouseMove={(e) =>
                          handleMouseMove(e, {
                            title: `${MONTHS_LABEL_ES[m.monthIndex]} ${m.year}`,
                            subtitle: 'Principales proyectos (clic para filtrar)',
                            rows: topRows,
                            totalLabel: 'Total mes',
                            totalValue: m.total,
                          })
                        }
                      >
                        <rect
                          x={pad.left + i * slotW}
                          y={pad.top}
                          width={slotW}
                          height={plotH}
                          className="fill-transparent hover:fill-slate-100/80 dark:hover:fill-slate-800/60"
                        />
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
                        {m.total > 0 && (
                          <text
                            x={cx}
                            y={Math.max(12, pad.top + plotH - totalBarH - 5)}
                            textAnchor="middle"
                            className="fill-slate-700 dark:fill-slate-300 text-[9.5px] font-mono-num font-medium"
                          >
                            {formatNumberEs(m.total)}
                          </text>
                        )}
                        <text
                          x={cx}
                          y={H - 16}
                          textAnchor="middle"
                          className="fill-slate-600 dark:fill-slate-400 text-[10px] font-mono-num"
                        >
                          {m.label}
                        </text>
                      </g>
                    );
                  })}

                  {/* 3-month Moving Average Overlay */}
                  {maPath && (
                    <path
                      d={maPath}
                      fill="none"
                      className="stroke-amber-500 dark:stroke-amber-400 pointer-events-none"
                      strokeWidth={2.25}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )}
                </svg>
              )}
            </div>
          );
        })()}

        {/* VIEW 2A: WEEKS YoY (Zoomable + Average + 4-week Trendline) */}
        {granularity === 'week' && weekStyle === 'yoy' && (() => {
          const activeWeeks2026 = weeklyData.filter((w) => w.y2026 > 0);
          const activeWeeksAny = weeklyData.filter((w) => w.y2025 > 0 || w.y2026 > 0);
          const trendTarget = activeWeeks2026.length > 0 ? '2026' : '2025';
          const last2026Week =
            activeWeeks2026.length > 0
              ? activeWeeks2026[activeWeeks2026.length - 1].week
              : 52;

          const visibleWeeks =
            weekWindow === 'all'
              ? weeklyData
              : (() => {
                  const limit = Number(weekWindow);
                  const anchorEnd = activeWeeks2026.length > 0 ? last2026Week : 52;
                  const slice = weeklyData.filter((w) => w.week <= anchorEnd).slice(-limit);
                  return slice.length > 0 ? slice : activeWeeksAny.slice(-limit);
                })();

          const trendItems = visibleWeeks.filter((w) =>
            trendTarget === '2026' ? w.y2026 > 0 : w.y2025 > 0
          );
          const avgValue =
            trendItems.length > 0
              ? trendItems.reduce(
                  (s, w) => s + (trendTarget === '2026' ? w.y2026 : w.y2025),
                  0
                ) / trendItems.length
              : 0;
          const peakWeek = visibleWeeks.reduce(
            (best, cur) => {
              const curBest = Math.max(cur.y2025, cur.y2026);
              return curBest > best.val
                ? {
                    val: curBest,
                    label: `S${cur.week} (${cur.y2026 >= cur.y2025 ? '2026' : '2025'})`,
                  }
                : best;
            },
            { val: 0, label: '—' }
          );

          const maxVal = Math.max(
            50,
            ...visibleWeeks.flatMap((w) => [w.y2025, w.y2026])
          );
          const niceMax = Math.ceil(maxVal / 100) * 100;
          const W = 1040;
          const H = 320;
          const pad = { top: 28, right: 16, bottom: 40, left: 50 };
          const plotW = W - pad.left - pad.right;
          const plotH = H - pad.top - pad.bottom;
          const n = Math.max(1, visibleWeeks.length);
          const slotW = plotW / n;
          const barW = Math.min(20, Math.max(3, slotW * 0.36));
          const showBarValues = visibleWeeks.length <= 16;
          const showEveryNthLabel = n <= 18 ? 1 : n <= 28 ? 2 : 4;

          const ma4 = computeMovingAverage(
            trendItems.map((w) => (trendTarget === '2026' ? w.y2026 : w.y2025)),
            4
          );
          const maPath =
            trendItems.length > 3
              ? trendItems
                  .map((w, idx) => {
                    const vIdx = visibleWeeks.findIndex((vw) => vw.week === w.week);
                    const cx = pad.left + vIdx * slotW + slotW / 2;
                    const cy = pad.top + plotH - (ma4[idx] / niceMax) * plotH;
                    return `${idx === 0 ? 'M' : 'L'} ${cx.toFixed(1)} ${cy.toFixed(1)}`;
                  })
                  .join(' ')
              : '';

          return (
            <div>
              {/* Summary Strip + Zoom */}
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-200 font-mono-num">
                    Mostrando {visibleWeeks.length} de 52 semanas
                  </span>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                  <span className="text-slate-500 dark:text-slate-400 font-mono-num">
                    Prom {trendTarget}: {formatNumberEs(avgValue, 0)} / sem
                  </span>
                  {peakWeek.val > 0 && (
                    <>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                      <span className="text-slate-500 dark:text-slate-400 font-mono-num">
                        Máximo: {formatNumberEs(peakWeek.val)} ({peakWeek.label})
                      </span>
                    </>
                  )}
                </div>

                <div
                  role="group"
                  aria-label="Rango de semanas visibles"
                  className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800"
                >
                  {(
                    [
                      { id: '16', label: 'Últimas 16 sem' },
                      { id: '26', label: 'Últimas 26 sem' },
                      { id: 'all', label: 'Todo (52)' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setWeekWindow(opt.id)}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        weekWindow === opt.id
                          ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Legend */}
              <div className="mb-3 flex flex-wrap items-center gap-4 text-xs">
                <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300">
                  <span className="h-2.5 w-2.5 rounded-xs bg-slate-400 dark:bg-slate-500" aria-hidden="true" />
                  Semana 2025
                </span>
                <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300">
                  <span className="h-2.5 w-2.5 rounded-xs bg-blue-600" aria-hidden="true" />
                  Semana 2026
                </span>
                {avgValue > 0 && (
                  <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                    <span className="h-0.5 w-4 border-t-2 border-dashed border-slate-400" aria-hidden="true" />
                    Promedio {trendTarget} ({formatNumberEs(avgValue, 0)})
                  </span>
                )}
                {maPath && (
                  <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                    <span className="h-0.5 w-4 bg-amber-500" aria-hidden="true" />
                    Tendencia 4 sem ({trendTarget})
                  </span>
                )}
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

                {/* Average Reference Line */}
                {avgValue > 0 && (
                  <line
                    x1={pad.left}
                    x2={W - pad.right}
                    y1={pad.top + plotH - (avgValue / niceMax) * plotH}
                    y2={pad.top + plotH - (avgValue / niceMax) * plotH}
                    className="stroke-slate-400 dark:stroke-slate-500"
                    strokeWidth={1.25}
                    strokeDasharray="5 4"
                  />
                )}

                {visibleWeeks.map((w, i) => {
                  const cx = pad.left + i * slotW + slotW / 2;
                  const h25 = (w.y2025 / niceMax) * plotH;
                  const h26 = (w.y2026 / niceMax) * plotH;
                  const isSelected = filters.week === w.week;
                  const diff = w.y2026 - w.y2025;
                  const showTick =
                    showEveryNthLabel === 1 || i === 0 || i === n - 1 || w.week % showEveryNthLabel === 0;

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
                              : 'Totales semanales (clic para filtrar)',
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
                        x={cx - barW - 1}
                        y={pad.top + plotH - h25}
                        width={barW}
                        height={Math.max(0, h25)}
                        rx={1.5}
                        className="fill-slate-400 dark:fill-slate-500"
                      />
                      {showBarValues && w.y2025 > 0 && (
                        <text
                          x={cx - barW / 2 - 1}
                          y={Math.max(12, pad.top + plotH - h25 - 4)}
                          textAnchor="middle"
                          className="fill-slate-500 dark:fill-slate-400 text-[8.5px] font-mono-num"
                        >
                          {formatNumberEs(w.y2025)}
                        </text>
                      )}
                      <rect
                        x={cx + 1}
                        y={pad.top + plotH - h26}
                        width={barW}
                        height={Math.max(0, h26)}
                        rx={1.5}
                        className="fill-blue-600 dark:fill-blue-500"
                      />
                      {showBarValues && w.y2026 > 0 && (
                        <text
                          x={cx + barW / 2 + 1}
                          y={Math.max(12, pad.top + plotH - h26 - 4)}
                          textAnchor="middle"
                          className="fill-blue-700 dark:fill-blue-300 text-[8.5px] font-mono-num font-semibold"
                        >
                          {formatNumberEs(w.y2026)}
                        </text>
                      )}
                      {showTick && (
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

                {/* 4-week Moving Average Overlay */}
                {maPath && (
                  <path
                    d={maPath}
                    fill="none"
                    className="stroke-amber-500 dark:stroke-amber-400 pointer-events-none"
                    strokeWidth={2.25}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}
              </svg>
            </div>
          );
        })()}

        {/* VIEW 2B: WEEKS STACKED BY PROJECT (Chronological + Zoom + 4-week Trendline + Single-week breakdown) */}
        {granularity === 'week' && weekStyle === 'stacked' && (() => {
          const canZoom = weeklyStacked.length > 16;
          const visibleWeeks =
            !canZoom || weekWindow === 'all'
              ? weeklyStacked
              : weeklyStacked.slice(-Number(weekWindow));

          const maxVal = Math.max(50, ...visibleWeeks.map((w) => w.total));
          const niceMax = Math.ceil(maxVal / 100) * 100;
          const visibleSum = visibleWeeks.reduce((s, w) => s + w.total, 0);
          const visibleAvg = visibleWeeks.length > 0 ? visibleSum / visibleWeeks.length : 0;
          const peakWeek = visibleWeeks.reduce(
            (best, cur) => (cur.total > best.total ? cur : best),
            visibleWeeks[0] ?? { label: '—', total: 0 }
          );

          const isScrollableAll = visibleWeeks.length > 52;
          const W = isScrollableAll ? Math.max(1040, visibleWeeks.length * 22) : 1040;
          const H = 320;
          const pad = { top: 28, right: 16, bottom: 44, left: 50 };
          const plotW = W - pad.left - pad.right;
          const plotH = H - pad.top - pad.bottom;
          const n = Math.max(1, visibleWeeks.length);
          const slotW = plotW / n;
          const barW = Math.min(34, Math.max(8, slotW * 0.66));
          const showBarValues = visibleWeeks.length > 1 && visibleWeeks.length <= 28;
          const xLabelInterval = n <= 16 ? 1 : n <= 28 ? 2 : 4;

          const ma4 = computeMovingAverage(
            visibleWeeks.map((w) => w.total),
            4
          );
          const maPath =
            visibleWeeks.length > 3
              ? visibleWeeks
                  .map((_, idx) => {
                    const cx = pad.left + idx * slotW + slotW / 2;
                    const cy = pad.top + plotH - (ma4[idx] / niceMax) * plotH;
                    return `${idx === 0 ? 'M' : 'L'} ${cx.toFixed(1)} ${cy.toFixed(1)}`;
                  })
                  .join(' ')
              : '';

          return (
            <div>
              {/* Summary Strip + Zoom */}
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-200 font-mono-num">
                    Mostrando {formatNumberEs(visibleWeeks.length)} de {formatNumberEs(weeklyStacked.length)} semanas
                  </span>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                  <span className="text-slate-500 dark:text-slate-400 font-mono-num">
                    Prom: {formatNumberEs(visibleAvg, 0)} / sem
                  </span>
                  {visibleWeeks.length > 0 && (
                    <>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                      <span className="text-slate-500 dark:text-slate-400 font-mono-num">
                        Máximo: {formatNumberEs(peakWeek.total)} ({peakWeek.label})
                      </span>
                    </>
                  )}
                </div>

                {canZoom && (
                  <div
                    role="group"
                    aria-label="Rango de semanas visibles"
                    className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800"
                  >
                    {(
                      [
                        { id: '16', label: 'Últimas 16 sem' },
                        { id: '26', label: 'Últimas 26 sem' },
                        { id: 'all', label: `Todo (${weeklyStacked.length})` },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setWeekWindow(opt.id)}
                        className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          weekWindow === opt.id
                            ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Legend */}
              <div className="mb-3 flex flex-wrap items-center gap-3 text-xs">
                {activeProjectList.map((proj) => (
                  <span key={proj.key} className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                    <span className="h-2.5 w-2.5 rounded-xs" style={{ backgroundColor: proj.color }} aria-hidden="true" />
                    <span>{proj.shortLabel}</span>
                  </span>
                ))}
                {visibleWeeks.length > 1 && visibleAvg > 0 && (
                  <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                    <span className="h-0.5 w-4 border-t-2 border-dashed border-slate-400" aria-hidden="true" />
                    Promedio ({formatNumberEs(visibleAvg, 0)})
                  </span>
                )}
                {maPath && (
                  <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                    <span className="h-0.5 w-4 bg-amber-500" aria-hidden="true" />
                    Tendencia 4 sem
                  </span>
                )}
              </div>

              {visibleWeeks.length === 0 ? (
                <p className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                  No hay semanas que coincidan con el filtro seleccionado.
                </p>
              ) : visibleWeeks.length === 1 ? (
                <SinglePeriodBreakdown
                  title={`Desglose de Semana ${visibleWeeks[0].week} (${visibleWeeks[0].year})`}
                  subtitle={`Fechas registradas: ${visibleWeeks[0].dateRange}`}
                  total={visibleWeeks[0].total}
                  emptyMessage="Sin viajes registrados en esta semana para los proyectos seleccionados."
                  activeProjectList={activeProjectList}
                  byProject={visibleWeeks[0].byProject}
                />
              ) : (
                <div
                  ref={weekScrollRef}
                  className={isScrollableAll ? 'overflow-x-auto pb-2' : ''}
                >
                  <svg
                    viewBox={`0 0 ${W} ${H}`}
                    style={isScrollableAll ? { width: `${W}px`, minWidth: '100%' } : undefined}
                    className={isScrollableAll ? 'h-[320px] overflow-visible' : 'w-full h-auto overflow-visible'}
                    role="img"
                    aria-label="Viajes semanales apilados por proyecto"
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

                    {/* Average Reference Line */}
                    {visibleAvg > 0 && (
                      <line
                        x1={pad.left}
                        x2={W - pad.right}
                        y1={pad.top + plotH - (visibleAvg / niceMax) * plotH}
                        y2={pad.top + plotH - (visibleAvg / niceMax) * plotH}
                        className="stroke-slate-400 dark:stroke-slate-500"
                        strokeWidth={1.25}
                        strokeDasharray="5 4"
                      />
                    )}

                    {visibleWeeks.map((w, i) => {
                      const cx = pad.left + i * slotW + slotW / 2;
                      const x = cx - barW / 2;
                      const totalBarH = (w.total / niceMax) * plotH;
                      const isSelected = filters.week === w.week;
                      const showTick =
                        i === 0 || i === n - 1 || (i % xLabelInterval === 0 && n - 1 - i >= xLabelInterval * 0.6);

                      let currentY = pad.top + plotH;
                      const topRows = projectsMeta
                        .filter((p) => (w.byProject[p.key] ?? 0) > 0)
                        .map((p) => ({
                          label: p.shortLabel,
                          value: w.byProject[p.key] ?? 0,
                          color: p.color,
                        }))
                        .sort((a, b) => b.value - a.value)
                        .slice(0, 6);

                      return (
                        <g
                          key={w.key}
                          className="cursor-pointer"
                          onClick={() => onSelectWeek(isSelected ? 'all' : w.week)}
                          onMouseMove={(e) =>
                            handleMouseMove(e, {
                              title: `Semana ${w.week} · ${w.year}`,
                              subtitle: `${w.dateRange} (clic para filtrar)`,
                              rows: topRows,
                              totalLabel: 'Total semana',
                              totalValue: w.total,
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
                          {projectsMeta.map((proj) => {
                            const val = w.byProject[proj.key] ?? 0;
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
                          {showBarValues && w.total > 0 && (
                            <text
                              x={cx}
                              y={Math.max(12, pad.top + plotH - totalBarH - 5)}
                              textAnchor="middle"
                              className="fill-slate-700 dark:fill-slate-300 text-[9.5px] font-mono-num font-medium"
                            >
                              {formatNumberEs(w.total)}
                            </text>
                          )}
                          {showTick && (
                            <text
                              x={cx}
                              y={H - 16}
                              textAnchor="middle"
                              className={`text-[10px] font-mono-num ${
                                isSelected
                                  ? 'fill-blue-600 font-bold'
                                  : 'fill-slate-500 dark:fill-slate-400'
                              }`}
                            >
                              {w.label}
                            </text>
                          )}
                        </g>
                      );
                    })}

                    {/* 4-week Moving Average Overlay */}
                    {maPath && (
                      <path
                        d={maPath}
                        fill="none"
                        className="stroke-amber-500 dark:stroke-amber-400 pointer-events-none"
                        strokeWidth={2.25}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    )}
                  </svg>
                </div>
              )}

              {isScrollableAll && (
                <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">
                  Desliza horizontalmente para recorrer todas las semanas o usa &ldquo;Últimas 16 sem&rdquo; / &ldquo;Últimas 26 sem&rdquo; para ver valores por barra.
                </p>
              )}
            </div>
          );
        })()}

        {/* VIEW 3: DAYS (Organized, zoomable Daily Series + Single-Day Breakdown + Weekday profile) */}
        {granularity === 'day' && (() => {
          const canZoom = dailySeries.length > 31;
          const visibleDaily =
            !canZoom || dayWindow === 'all'
              ? dailySeries
              : dailySeries.slice(-Number(dayWindow));

          const maxDaily = Math.max(10, ...visibleDaily.map((d) => d.total));
          const stepUnit = maxDaily > 200 ? 50 : maxDaily > 60 ? 25 : 10;
          const niceDailyMax = Math.ceil(maxDaily / stepUnit) * stepUnit;

          const visibleSum = visibleDaily.reduce((s, d) => s + d.total, 0);
          const visibleAvg = visibleDaily.length > 0 ? visibleSum / visibleDaily.length : 0;
          const peakItem = visibleDaily.reduce(
            (best, cur) => (cur.total > best.total ? cur : best),
            visibleDaily[0] ?? { rec: null as unknown as TripRecord, total: 0 }
          );

          const isScrollableAll = visibleDaily.length > 100;
          const W = isScrollableAll ? Math.max(1040, visibleDaily.length * 10) : 1040;
          const H = 310;
          const pad = { top: 28, right: 20, bottom: 44, left: 48 };
          const plotW = W - pad.left - pad.right;
          const plotH = H - pad.top - pad.bottom;
          const n = Math.max(1, visibleDaily.length);
          const step = plotW / n;
          const barW = Math.min(34, Math.max(4, step * 0.68));
          const showBarValues = visibleDaily.length > 1 && visibleDaily.length <= 32;

          // 7-day moving average when displaying dense timelines
          const ma7 = computeMovingAverage(
            visibleDaily.map((d) => d.total),
            7
          );
          const maPath =
            visibleDaily.length > 14 && dayStyle === 'total'
              ? visibleDaily
                  .map((_, i) => {
                    const cx = pad.left + i * step + step / 2;
                    const cy = pad.top + plotH - (ma7[i] / niceDailyMax) * plotH;
                    return `${i === 0 ? 'M' : 'L'} ${cx.toFixed(1)} ${cy.toFixed(1)}`;
                  })
                  .join(' ')
              : '';

          const xLabelInterval =
            n <= 15 ? 1 : n <= 32 ? 2 : n <= 65 ? 5 : n <= 100 ? 7 : 15;

          const maxWd = Math.max(100, ...weekdayProfile.flatMap((w) => [w.sum2025, w.sum2026]));
          const niceWdMax = Math.ceil(maxWd / 500) * 500;

          return (
            <div className="space-y-6">
              <div>
                {/* Subheader Controls & Summary */}
                <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    <span className="font-medium text-slate-700 dark:text-slate-200 font-mono-num">
                      Mostrando {formatNumberEs(visibleDaily.length)} de {formatNumberEs(dailySeries.length)} días
                    </span>
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                    <span className="text-slate-500 dark:text-slate-400 font-mono-num">
                      Prom: {formatNumberEs(visibleAvg, 1)} / día
                    </span>
                    {peakItem.rec && (
                      <>
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                        <span className="text-slate-500 dark:text-slate-400 font-mono-num">
                          Máximo: {formatNumberEs(peakItem.total)} ({peakItem.rec.formattedDate})
                        </span>
                      </>
                    )}
                  </div>

                  {canZoom && (
                    <div
                      role="group"
                      aria-label="Rango de días visibles"
                      className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800"
                    >
                      {(
                        [
                          { id: '30', label: 'Últimos 30 días' },
                          { id: '90', label: 'Últimos 90 días' },
                          { id: 'all', label: `Todo (${dailySeries.length})` },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setDayWindow(opt.id)}
                          className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                            dayWindow === opt.id
                              ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
                              : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Legend */}
                <div className="mb-3 flex flex-wrap items-center gap-4 text-xs">
                  {dayStyle === 'total' && visibleDaily.length > 1 ? (
                    <>
                      <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                        <span className="h-2.5 w-2.5 rounded-xs bg-blue-600" aria-hidden="true" />
                        Lun–Vie
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                        <span className="h-2.5 w-2.5 rounded-xs bg-teal-600" aria-hidden="true" />
                        Sáb–Dom
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                        <span className="h-0.5 w-4 border-t-2 border-dashed border-slate-400" aria-hidden="true" />
                        Promedio ({formatNumberEs(visibleAvg, 0)})
                      </span>
                      {maPath && (
                        <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                          <span className="h-0.5 w-4 bg-amber-500" aria-hidden="true" />
                          Tendencia 7 días
                        </span>
                      )}
                    </>
                  ) : (
                    activeProjectList.map((proj) => (
                      <span key={proj.key} className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                        <span className="h-2.5 w-2.5 rounded-xs" style={{ backgroundColor: proj.color }} aria-hidden="true" />
                        <span>{proj.shortLabel}</span>
                      </span>
                    ))
                  )}
                </div>

                {/* Single-day view */}
                {visibleDaily.length === 0 ? (
                  <p className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                    No hay días que coincidan con el filtro seleccionado.
                  </p>
                ) : visibleDaily.length === 1 ? (
                  <SinglePeriodBreakdown
                    title={`Desglose del ${visibleDaily[0].rec.weekdayShort} ${visibleDaily[0].rec.formattedDate}`}
                    subtitle={`Semana ${visibleDaily[0].rec.week} · ${visibleDaily[0].rec.monthName} ${visibleDaily[0].rec.year}`}
                    total={visibleDaily[0].total}
                    emptyMessage="Sin viajes registrados en este día para los proyectos seleccionados."
                    activeProjectList={activeProjectList}
                    byProject={visibleDaily[0].rec.projects}
                  />
                ) : (
                  <div
                    ref={dayScrollRef}
                    className={isScrollableAll ? 'overflow-x-auto pb-2' : ''}
                  >
                    <svg
                      viewBox={`0 0 ${W} ${H}`}
                      style={isScrollableAll ? { width: `${W}px`, minWidth: '100%' } : undefined}
                      className={isScrollableAll ? 'h-[310px] overflow-visible' : 'w-full h-auto overflow-visible'}
                      role="img"
                      aria-label="Serie diaria de viajes"
                      onMouseLeave={() => setTooltip(null)}
                    >
                      {/* Y Gridlines */}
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
                              {formatNumberEs(Math.round(niceDailyMax * ratio))}
                            </text>
                          </g>
                        );
                      })}

                      {/* Average Reference Line */}
                      {visibleAvg > 0 && (
                        <line
                          x1={pad.left}
                          x2={W - pad.right}
                          y1={pad.top + plotH - (visibleAvg / niceDailyMax) * plotH}
                          y2={pad.top + plotH - (visibleAvg / niceDailyMax) * plotH}
                          className="stroke-slate-400 dark:stroke-slate-500"
                          strokeWidth={1.25}
                          strokeDasharray="5 4"
                        />
                      )}

                      {/* Bars */}
                      {visibleDaily.map((d, i) => {
                        const cx = pad.left + i * step + step / 2;
                        const x = cx - barW / 2;
                        const barH = (d.total / niceDailyMax) * plotH;
                        const isWeekend = d.rec.weekdayIndex >= 5;
                        const isPinned =
                          filters.dateFrom === d.rec.dateKey && filters.dateTo === d.rec.dateKey;
                        const showTick =
                          i === 0 || i === n - 1 || (i % xLabelInterval === 0 && n - 1 - i >= xLabelInterval * 0.6);

                        const topRows = projectsMeta
                          .filter((p) => (d.rec.projects[p.key] ?? 0) > 0)
                          .map((p) => ({
                            label: p.shortLabel,
                            value: d.rec.projects[p.key] ?? 0,
                            color: p.color,
                          }))
                          .sort((a, b) => b.value - a.value)
                          .slice(0, 6);

                        let stackY = pad.top + plotH;

                        return (
                          <g
                            key={d.rec.id}
                            className="cursor-pointer"
                            onClick={() => onSelectDate?.(d.rec.dateKey)}
                            onMouseMove={(e) =>
                              handleMouseMove(e, {
                                title: `${d.rec.weekdayShort} ${d.rec.formattedDate}`,
                                subtitle: `Semana ${d.rec.week} · ${d.rec.monthName} (clic para filtrar)`,
                                rows: topRows,
                                totalLabel: 'Total día',
                                totalValue: d.total,
                              })
                            }
                          >
                            <rect
                              x={pad.left + i * step}
                              y={pad.top}
                              width={step}
                              height={plotH}
                              className={
                                isPinned
                                  ? 'fill-blue-600/15'
                                  : 'fill-transparent hover:fill-slate-100/80 dark:hover:fill-slate-800/60'
                              }
                            />

                            {dayStyle === 'total' ? (
                              <rect
                                x={x}
                                y={pad.top + plotH - barH}
                                width={barW}
                                height={Math.max(0.5, barH)}
                                rx={barW >= 6 ? 2.5 : 1}
                                className={
                                  isPinned
                                    ? 'fill-blue-700 dark:fill-blue-400'
                                    : isWeekend
                                      ? 'fill-teal-600 dark:fill-teal-500'
                                      : 'fill-blue-600 dark:fill-blue-500'
                                }
                              />
                            ) : (
                              activeProjectList.map((proj) => {
                                const val = d.rec.projects[proj.key] ?? 0;
                                if (val <= 0) return null;
                                const segH = (val / niceDailyMax) * plotH;
                                stackY -= segH;
                                return (
                                  <rect
                                    key={proj.key}
                                    x={x}
                                    y={stackY}
                                    width={barW}
                                    height={Math.max(0.5, segH)}
                                    fill={proj.color}
                                  />
                                );
                              })
                            )}

                            {showBarValues && d.total > 0 && (
                              <text
                                x={cx}
                                y={Math.max(12, pad.top + plotH - barH - 5)}
                                textAnchor="middle"
                                className="fill-slate-700 dark:fill-slate-300 text-[10px] font-mono-num font-medium"
                              >
                                {d.total}
                              </text>
                            )}

                            {showTick && (
                              <text
                                x={cx}
                                y={H - 14}
                                textAnchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}
                                className={`text-[10px] font-mono-num ${
                                  isPinned
                                    ? 'fill-blue-700 dark:fill-blue-400 font-bold'
                                    : 'fill-slate-500 dark:fill-slate-400'
                                }`}
                              >
                                {d.rec.formattedDate.slice(0, 5)}
                              </text>
                            )}
                          </g>
                        );
                      })}

                      {/* 7-day Moving Average Overlay */}
                      {maPath && (
                        <path
                          d={maPath}
                          fill="none"
                          className="stroke-amber-500 dark:stroke-amber-400 pointer-events-none"
                          strokeWidth={2}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      )}
                    </svg>
                  </div>
                )}

                {isScrollableAll && (
                  <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">
                    Desliza horizontalmente para recorrer todas las fechas o usa &ldquo;Últimos 30 días&rdquo; / &ldquo;Últimos 90 días&rdquo; para ver valores por barra.
                  </p>
                )}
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

        {/* VIEW 4: YEARS (Cumulative Curve with Pace Trend + Annual Project Breakdown) */}
        {granularity === 'year' && (() => {
          const { cutoffMonthIdx, buckets } = annualProjectSummary;
          const cutoffShort = MONTHS_SHORT_ES[cutoffMonthIdx] ?? 'Nov';
          const total2025Full = cumulativeData[11]?.cum2025 ?? 0;
          const total2025Ytd = cumulativeData[cutoffMonthIdx]?.cum2025 ?? 0;
          const total2026Ytd = cumulativeData[cutoffMonthIdx]?.cum2026 ?? 0;
          const ytdDelta = total2026Ytd - total2025Ytd;
          const ytdPct = total2025Ytd > 0 ? (ytdDelta / total2025Ytd) * 100 : 0;

          const activeMonths2026Count = cumulativeData.filter((c) => c.cum2026 !== null).length;
          const avgMonthly2025 = total2025Full / 12;
          const avgMonthly2026 =
            activeMonths2026Count > 0 ? total2026Ytd / activeMonths2026Count : 0;
          const projected2026Dec = avgMonthly2026 * 12;

          return (
            <div className="space-y-5">
              {/* Annual KPI Cards */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/50">
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Año 2025 (Ene–{cutoffShort})
                  </span>
                  <p className="mt-1 font-mono-num text-xl font-bold text-slate-900 dark:text-white">
                    {formatNumberEs(total2025Ytd)} viajes
                  </p>
                  <span className="text-xs font-mono-num text-slate-500 dark:text-slate-400">
                    Total anual completo: {formatNumberEs(total2025Full)}
                  </span>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/50">
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Año 2026 (Ene–{cutoffShort})
                  </span>
                  <p className="mt-1 font-mono-num text-xl font-bold text-blue-700 dark:text-blue-400">
                    {formatNumberEs(total2026Ytd)} viajes
                  </p>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {latestInfo.latest2026Rec
                      ? `Último registro: ${latestInfo.latest2026Rec.formattedDate}`
                      : 'Sin registros en 2026'}
                  </span>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/50">
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Diferencia acumulada (Ene–{cutoffShort})
                  </span>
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

              {/* Summary Strip matching Days view */}
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-200 font-mono-num">
                  Ritmo 2025: {formatNumberEs(avgMonthly2025, 0)} / mes
                </span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                <span className="text-slate-500 dark:text-slate-400 font-mono-num">
                  Ritmo 2026: {formatNumberEs(avgMonthly2026, 0)} / mes
                </span>
                {projected2026Dec > 0 && (
                  <>
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                    <span className="text-slate-500 dark:text-slate-400 font-mono-num">
                      Proyección cierre 2026: {formatNumberEs(projected2026Dec, 0)} viajes
                    </span>
                  </>
                )}
              </div>

              {yearStyle === 'cumulative' ? (() => {
                const maxCum = Math.max(
                  1000,
                  total2025Full,
                  total2026Ytd,
                  projected2026Dec
                );
                const niceMax = Math.ceil(maxCum / 2500) * 2500;
                const W = 1040;
                const H = 310;
                const pad = { top: 28, right: 32, bottom: 40, left: 60 };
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

                // Amber linear pace trendline for 2026 across all 12 months
                const trendPath2026 =
                  avgMonthly2026 > 0
                    ? MONTHS_SHORT_ES.map((_, idx) => {
                        const val = avgMonthly2026 * (idx + 1);
                        return `${idx === 0 ? 'M' : 'L'} ${xAt(idx).toFixed(1)} ${yAt(val).toFixed(1)}`;
                      }).join(' ')
                    : '';

                return (
                  <div>
                    {/* Legend */}
                    <div className="mb-3 flex flex-wrap items-center gap-4 text-xs">
                      <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                        <span className="h-0.5 w-4 border-t-2 border-dashed border-slate-400" aria-hidden="true" />
                        2025 acumulado
                      </span>
                      <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-200">
                        <span className="h-0.5 w-4 bg-blue-600" aria-hidden="true" />
                        2026 acumulado
                      </span>
                      {trendPath2026 && (
                        <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                          <span className="h-0.5 w-4 bg-amber-500" aria-hidden="true" />
                          Tendencia y proyección 2026
                        </span>
                      )}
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

                      {/* 2026 Trend / Pace Projection */}
                      {trendPath2026 && (
                        <path
                          d={trendPath2026}
                          fill="none"
                          className="stroke-amber-500 dark:stroke-amber-400 pointer-events-none"
                          strokeWidth={2}
                          strokeDasharray="4 3"
                        />
                      )}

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
                        const isMilestone = i === 0 || i % 3 === 2 || i === cutoffMonthIdx || i === 11;
                        const label2026Higher = (d.cum2026 ?? 0) >= d.cum2025;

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
                                  ...(avgMonthly2026 > 0
                                    ? [
                                        {
                                          label: 'Tendencia 2026',
                                          value: Math.round(avgMonthly2026 * (i + 1)),
                                          color: '#F59E0B',
                                        },
                                      ]
                                    : []),
                                ],
                              })
                            }
                          >
                            <circle cx={cx} cy={yAt(d.cum2025)} r={4} className="fill-slate-400 dark:fill-slate-500" />
                            {isMilestone && d.cum2025 > 0 && (
                              <text
                                x={cx}
                                y={label2026Higher ? yAt(d.cum2025) + 15 : yAt(d.cum2025) - 9}
                                textAnchor="middle"
                                className="fill-slate-500 dark:fill-slate-400 text-[9.5px] font-mono-num"
                              >
                                {formatNumberEs(d.cum2025)}
                              </text>
                            )}
                            {d.cum2026 !== null && (
                              <>
                                <circle
                                  cx={cx}
                                  cy={yAt(d.cum2026)}
                                  r={4.5}
                                  className="fill-blue-600 dark:fill-blue-400 stroke-white dark:stroke-slate-900"
                                  strokeWidth={1.5}
                                />
                                {isMilestone && (
                                  <text
                                    x={cx}
                                    y={label2026Higher ? yAt(d.cum2026) - 10 : yAt(d.cum2026) + 16}
                                    textAnchor="middle"
                                    className="fill-blue-700 dark:fill-blue-300 text-[9.5px] font-mono-num font-semibold"
                                  >
                                    {formatNumberEs(d.cum2026)}
                                  </text>
                                )}
                              </>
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
              })() : (() => {
                // VIEW 4B: ANNUAL STACKED BY PROJECT + COMPARABLE TREND
                const maxAnnual = Math.max(1000, ...buckets.map((b) => b.total));
                const niceMax = Math.ceil(maxAnnual / 2500) * 2500;
                const avgAnnual =
                  buckets.reduce((s, b) => s + b.total, 0) / Math.max(1, buckets.length);
                const W = 1040;
                const H = 300;
                const pad = { top: 28, right: 24, bottom: 44, left: 60 };
                const plotW = W - pad.left - pad.right;
                const plotH = H - pad.top - pad.bottom;
                const slotW = plotW / buckets.length;
                const barW = Math.min(90, slotW * 0.42);

                const comparableTrendPath = `M ${(pad.left + slotW * 0.5).toFixed(1)} ${(
                  pad.top +
                  plotH -
                  (buckets[0].total / niceMax) * plotH
                ).toFixed(1)} L ${(pad.left + slotW * 2.5).toFixed(1)} ${(
                  pad.top +
                  plotH -
                  (buckets[2].total / niceMax) * plotH
                ).toFixed(1)}`;

                return (
                  <div className="space-y-5">
                    {/* Legend */}
                    <div className="flex flex-wrap items-center gap-3 text-xs">
                      {activeProjectList.map((proj) => (
                        <span key={proj.key} className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                          <span className="h-2.5 w-2.5 rounded-xs" style={{ backgroundColor: proj.color }} aria-hidden="true" />
                          <span>{proj.shortLabel}</span>
                        </span>
                      ))}
                      <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                        <span className="h-0.5 w-4 border-t-2 border-dashed border-slate-400" aria-hidden="true" />
                        Promedio ({formatNumberEs(avgAnnual, 0)})
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                        <span className="h-0.5 w-4 bg-amber-500" aria-hidden="true" />
                        Tendencia interanual (Ene–{cutoffShort})
                      </span>
                    </div>

                    <svg
                      viewBox={`0 0 ${W} ${H}`}
                      className="w-full h-auto overflow-visible"
                      role="img"
                      aria-label="Totales anuales apilados por proyecto"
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

                      {/* Average Reference Line */}
                      {avgAnnual > 0 && (
                        <line
                          x1={pad.left}
                          x2={W - pad.right}
                          y1={pad.top + plotH - (avgAnnual / niceMax) * plotH}
                          y2={pad.top + plotH - (avgAnnual / niceMax) * plotH}
                          className="stroke-slate-400 dark:stroke-slate-500"
                          strokeWidth={1.25}
                          strokeDasharray="5 4"
                        />
                      )}

                      {buckets.map((b, i) => {
                        const cx = pad.left + i * slotW + slotW / 2;
                        const x = cx - barW / 2;
                        const totalH = (b.total / niceMax) * plotH;
                        let currentY = pad.top + plotH;
                        const topRows = projectsMeta
                          .filter((p) => (b.byProject[p.key] ?? 0) > 0)
                          .map((p) => ({
                            label: p.shortLabel,
                            value: b.byProject[p.key] ?? 0,
                            color: p.color,
                          }))
                          .sort((a, b2) => b2.value - a.value)
                          .slice(0, 6);

                        return (
                          <g
                            key={b.key}
                            className="cursor-pointer"
                            onMouseMove={(e) =>
                              handleMouseMove(e, {
                                title: b.label,
                                subtitle: 'Distribución anual por proyecto',
                                rows: topRows,
                                totalLabel: 'Total período',
                                totalValue: b.total,
                              })
                            }
                          >
                            {projectsMeta.map((proj) => {
                              const val = b.byProject[proj.key] ?? 0;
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
                              x={cx}
                              y={Math.max(14, pad.top + plotH - totalH - 6)}
                              textAnchor="middle"
                              className="fill-slate-800 dark:fill-slate-200 text-xs font-mono-num font-bold"
                            >
                              {formatNumberEs(b.total)}
                            </text>
                            <text
                              x={cx}
                              y={H - 14}
                              textAnchor="middle"
                              className="fill-slate-700 dark:fill-slate-300 text-xs font-medium"
                            >
                              {b.shortLabel}
                            </text>
                          </g>
                        );
                      })}

                      {/* Comparable Year-over-Year Trendline */}
                      <path
                        d={comparableTrendPath}
                        fill="none"
                        className="stroke-amber-500 dark:stroke-amber-400 pointer-events-none"
                        strokeWidth={2.25}
                        strokeDasharray="5 3"
                      />
                    </svg>
                  </div>
                );
              })()}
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
