import React, { useMemo, useState } from 'react';
import { ArrowLeftRight, ArrowDownRight, ArrowUpRight } from 'lucide-react';
import {
  MONTHS_LABEL_ES,
  formatNumberEs,
  getActiveProjectKeys,
  getRecordTotalForProjects,
} from '../data/tripsData';
import type { ComparisonMode, ProjectKey, ProjectMeta, TripRecord } from '../types/trips';

interface PeriodComparatorProps {
  allRecords: TripRecord[];
  selectedProjects: ProjectKey[];
  projectsMeta: ProjectMeta[];
}

interface PeriodOption {
  id: string;
  label: string;
}

export const PeriodComparator: React.FC<PeriodComparatorProps> = ({
  allRecords,
  selectedProjects,
  projectsMeta,
}) => {
  const [mode, setMode] = useState<ComparisonMode>('month');
  const activeProjects = useMemo(
    () => getActiveProjectKeys(selectedProjects, projectsMeta),
    [selectedProjects, projectsMeta]
  );

  const options = useMemo<PeriodOption[]>(() => {
    if (mode === 'year') {
      const years = Array.from(new Set(allRecords.map((r) => r.year))).sort();
      return years.map((y) => ({ id: String(y), label: `Año ${y}` }));
    }
    if (mode === 'month') {
      const seen = new Set<string>();
      const list: PeriodOption[] = [];
      for (const r of allRecords) {
        const key = `${r.year}-${String(r.monthIndex).padStart(2, '0')}`;
        if (!seen.has(key)) {
          seen.add(key);
          list.push({
            id: key,
            label: `${MONTHS_LABEL_ES[r.monthIndex]} ${r.year}`,
          });
        }
      }
      return list;
    }
    if (mode === 'week') {
      const seen = new Set<string>();
      const list: PeriodOption[] = [];
      for (const r of allRecords) {
        const key = `${r.year}-W${String(r.week).padStart(2, '0')}`;
        if (!seen.has(key)) {
          seen.add(key);
          list.push({
            id: key,
            label: `Semana ${r.week} (${r.year})`,
          });
        }
      }
      return list;
    }
    // day: active days only for meaningful comparison, fallback to all
    return allRecords
      .filter((r) => r.total > 0)
      .map((r) => ({
        id: r.dateKey,
        label: `${r.formattedDate} (${r.weekdayShort})`,
      }));
  }, [allRecords, mode]);

  const [periodA, setPeriodA] = useState<string>('');
  const [periodB, setPeriodB] = useState<string>('');

  // Resolve defaults cleanly when mode changes or selections are invalid
  const resolvedA = useMemo(() => {
    if (options.some((o) => o.id === periodA)) return periodA;
    if (mode === 'year') return options.find((o) => o.id === '2026')?.id ?? options[0]?.id ?? '';
    if (mode === 'month') return options.find((o) => o.id === '2026-10')?.id ?? options[options.length - 1]?.id ?? '';
    if (mode === 'week') return options.find((o) => o.id === '2026-W47')?.id ?? options[options.length - 1]?.id ?? '';
    return options[options.length - 1]?.id ?? '';
  }, [options, periodA, mode]);

  const resolvedB = useMemo(() => {
    if (options.some((o) => o.id === periodB)) return periodB;
    if (mode === 'year') return options.find((o) => o.id === '2025')?.id ?? options[0]?.id ?? '';
    if (mode === 'month') return options.find((o) => o.id === '2025-10')?.id ?? options[0]?.id ?? '';
    if (mode === 'week') return options.find((o) => o.id === '2025-W47')?.id ?? options[0]?.id ?? '';
    return options[Math.max(0, options.length - 2)]?.id ?? '';
  }, [options, periodB, mode]);

  const filterByPeriodId = (id: string): TripRecord[] => {
    if (!id) return [];
    if (mode === 'year') {
      const y = Number(id);
      return allRecords.filter((r) => r.year === y);
    }
    if (mode === 'month') {
      const [yStr, mStr] = id.split('-');
      const y = Number(yStr);
      const m = Number(mStr);
      return allRecords.filter((r) => r.year === y && r.monthIndex === m);
    }
    if (mode === 'week') {
      const [yStr, wStr] = id.split('-W');
      const y = Number(yStr);
      const w = Number(wStr);
      return allRecords.filter((r) => r.year === y && r.week === w);
    }
    return allRecords.filter((r) => r.dateKey === id);
  };

  const rowsA = useMemo(() => filterByPeriodId(resolvedA), [allRecords, resolvedA, mode]);
  const rowsB = useMemo(() => filterByPeriodId(resolvedB), [allRecords, resolvedB, mode]);

  const totalA = useMemo(
    () => rowsA.reduce((s, r) => s + getRecordTotalForProjects(r, activeProjects), 0),
    [rowsA, activeProjects]
  );
  const totalB = useMemo(
    () => rowsB.reduce((s, r) => s + getRecordTotalForProjects(r, activeProjects), 0),
    [rowsB, activeProjects]
  );

  const projectComparison = useMemo(() => {
    return projectsMeta
      .filter((p) => activeProjects.includes(p.key))
      .map((meta) => {
        const valA = rowsA.reduce((s, r) => s + (r.projects[meta.key] ?? 0), 0);
        const valB = rowsB.reduce((s, r) => s + (r.projects[meta.key] ?? 0), 0);
        const diff = valA - valB;
        const pct = valB > 0 ? (diff / valB) * 100 : valA > 0 ? 100 : 0;
        return { meta, valA, valB, diff, pct };
      })
      .filter((item) => item.valA > 0 || item.valB > 0)
      .sort((a, b) => (b.valA !== a.valA ? b.valA - a.valA : b.valB - a.valB));
  }, [rowsA, rowsB, activeProjects, projectsMeta]);

  const maxProjectVal = Math.max(
    1,
    ...projectComparison.flatMap((p) => [p.valA, p.valB])
  );

  const deltaTotal = totalA - totalB;
  const deltaPct = totalB > 0 ? (deltaTotal / totalB) * 100 : totalA > 0 ? 100 : 0;

  const labelA = options.find((o) => o.id === resolvedA)?.label ?? 'Período A';
  const labelB = options.find((o) => o.id === resolvedB)?.label ?? 'Período B';

  const handleSwap = () => {
    setPeriodA(resolvedB);
    setPeriodB(resolvedA);
  };

  return (
    <section
      aria-label="Comparador directo entre períodos"
      className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
        <div>
          <h2 className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white">
            Comparador directo (Período A vs Período B)
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Contrasta dos días, semanas, meses o años específicos proyecto por proyecto.
          </p>
        </div>

        <div
          role="group"
          aria-label="Unidad de comparación"
          className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800"
        >
          {(
            [
              { id: 'day', label: 'Día vs Día' },
              { id: 'week', label: 'Sem vs Sem' },
              { id: 'month', label: 'Mes vs Mes' },
              { id: 'year', label: 'Año vs Año' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setMode(item.id);
                setPeriodA('');
                setPeriodB('');
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                mode === item.id
                  ? 'bg-slate-900 text-white shadow-xs dark:bg-blue-600 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Period Pickers + Summary Strip */}
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-center">
        <div className="lg:col-span-7 flex flex-wrap items-end gap-2.5">
          <div className="flex-1 min-w-[180px]">
            <label htmlFor="comp-a" className="block text-xs font-medium text-blue-700 dark:text-blue-400 mb-1">
              Período A (Principal)
            </label>
            <select
              id="comp-a"
              value={resolvedA}
              onChange={(e) => setPeriodA(e.target.value)}
              className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              {options.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={handleSwap}
            title="Intercambiar períodos"
            aria-label="Intercambiar Período A y Período B"
            className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 cursor-pointer"
          >
            <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
          </button>

          <div className="flex-1 min-w-[180px]">
            <label htmlFor="comp-b" className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
              Período B (Referencia)
            </label>
            <select
              id="comp-b"
              value={resolvedB}
              onChange={(e) => setPeriodB(e.target.value)}
              className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              {options.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Summary Numbers */}
        <div className="lg:col-span-5 grid grid-cols-3 gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
          <div>
            <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {labelA}
            </span>
            <span className="font-mono-num text-lg font-bold text-blue-700 dark:text-blue-400">
              {formatNumberEs(totalA)}
            </span>
          </div>
          <div>
            <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {labelB}
            </span>
            <span className="font-mono-num text-lg font-bold text-slate-700 dark:text-slate-200">
              {formatNumberEs(totalB)}
            </span>
          </div>
          <div>
            <span className="block text-[11px] text-slate-500 dark:text-slate-400">
              Diferencia
            </span>
            <span
              className={`inline-flex items-center gap-0.5 font-mono-num text-base font-bold ${
                deltaTotal > 0
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : deltaTotal < 0
                    ? 'text-red-700 dark:text-red-400'
                    : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {deltaTotal > 0 ? (
                <ArrowUpRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              ) : deltaTotal < 0 ? (
                <ArrowDownRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              ) : null}
              <span>
                {deltaTotal >= 0 ? '+' : ''}
                {formatNumberEs(deltaTotal)} ({deltaPct >= 0 ? '+' : ''}
                {formatNumberEs(deltaPct, 0)}%)
              </span>
            </span>
          </div>
        </div>
      </div>

      {/* Project-by-project Paired Horizontal Bars */}
      <div className="mt-5 space-y-3">
        {projectComparison.length > 0 && (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-12 sm:items-center pb-2 border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
            <div className="sm:col-span-3">Proyecto (ordenado por Período A)</div>
            <div className="sm:col-span-6 flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5 text-blue-700 dark:text-blue-400 font-semibold">
                <span className="h-2 w-3 rounded-full bg-blue-600 dark:bg-blue-500" aria-hidden="true" />
                <span>A: {labelA}</span>
              </span>
              <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 font-semibold">
                <span className="h-2 w-3 rounded-full bg-slate-400 dark:bg-slate-500" aria-hidden="true" />
                <span>B: {labelB}</span>
              </span>
            </div>
            <div className="sm:col-span-3 text-right">Diferencia (A − B)</div>
          </div>
        )}

        {projectComparison.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
            No hay viajes registrados en los períodos seleccionados.
          </p>
        ) : (
          projectComparison.map((row) => {
            const wA = (row.valA / maxProjectVal) * 100;
            const wB = (row.valB / maxProjectVal) * 100;
            return (
              <div
                key={row.meta.key}
                className="grid grid-cols-1 gap-2 sm:grid-cols-12 sm:items-center py-1.5 border-b border-slate-100 last:border-b-0 dark:border-slate-800/70"
              >
                <div className="sm:col-span-3 flex items-center gap-2 min-w-0">
                  <span
                    className="h-2.5 w-2.5 rounded-xs shrink-0"
                    style={{ backgroundColor: row.meta.color }}
                    aria-hidden="true"
                  />
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                    {row.meta.label}
                  </span>
                </div>

                <div className="sm:col-span-6 space-y-1">
                  <div className="flex items-center gap-2">
                    <div className="h-2 flex-1 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-blue-600 dark:bg-blue-500 transition-all duration-300"
                        style={{ width: `${wA}%` }}
                      />
                    </div>
                    <span className="w-14 text-right text-[11px] font-mono-num font-semibold text-blue-700 dark:text-blue-400">
                      {formatNumberEs(row.valA)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="h-2 flex-1 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-slate-400 dark:bg-slate-500 transition-all duration-300"
                        style={{ width: `${wB}%` }}
                      />
                    </div>
                    <span className="w-14 text-right text-[11px] font-mono-num text-slate-600 dark:text-slate-400">
                      {formatNumberEs(row.valB)}
                    </span>
                  </div>
                </div>

                <div className="sm:col-span-3 flex items-center justify-end gap-2 text-xs font-mono-num">
                  <span
                    className={`font-semibold ${
                      row.diff > 0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : row.diff < 0
                          ? 'text-red-700 dark:text-red-400'
                          : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {row.diff > 0 ? '+' : ''}
                    {formatNumberEs(row.diff)}
                  </span>
                  <span className="text-slate-400 dark:text-slate-500 w-14 text-right">
                    {row.diff > 0 ? '+' : ''}
                    {formatNumberEs(row.pct, 0)}%
                  </span>
                </div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
};
