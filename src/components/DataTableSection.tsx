import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Search } from 'lucide-react';
import {
  formatNumberEs,
  getActiveProjectKeys,
  getRecordTotalForProjects,
} from '../data/tripsData';
import type { FilterState, ProjectKey, ProjectMeta, TripRecord } from '../types/trips';

interface DataTableSectionProps {
  records: TripRecord[];
  filters: FilterState;
  projectsMeta: ProjectMeta[];
  onResetFilters: () => void;
}

type SortKey = 'date' | 'week' | 'total' | ProjectKey;

export const DataTableSection: React.FC<DataTableSectionProps> = ({
  records,
  filters,
  projectsMeta,
  onResetFilters,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('date');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  const activeProjects = useMemo(
    () => getActiveProjectKeys(filters.selectedProjects, projectsMeta),
    [filters.selectedProjects, projectsMeta]
  );

  const visibleProjects = useMemo(
    () => projectsMeta.filter((p) => activeProjects.includes(p.key)),
    [activeProjects, projectsMeta]
  );

  const searchedRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return records;
    return records.filter(
      (r) =>
        r.formattedDate.toLowerCase().includes(q) ||
        r.monthName.toLowerCase().includes(q) ||
        r.weekdayShort.toLowerCase().includes(q) ||
        `sem ${r.week}`.includes(q) ||
        String(r.week) === q ||
        String(r.year) === q
    );
  }, [records, searchQuery]);

  const sortedRecords = useMemo(() => {
    const copy = [...searchedRecords];
    copy.sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'date') {
        cmp = a.dateKey.localeCompare(b.dateKey);
      } else if (sortKey === 'week') {
        cmp = a.year !== b.year ? a.year - b.year : a.week - b.week;
      } else if (sortKey === 'total') {
        cmp =
          getRecordTotalForProjects(a, activeProjects) -
          getRecordTotalForProjects(b, activeProjects);
      } else {
        cmp = (a.projects[sortKey] ?? 0) - (b.projects[sortKey] ?? 0);
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return copy;
  }, [searchedRecords, sortKey, sortDir, activeProjects]);

  const totalPages = Math.max(1, Math.ceil(sortedRecords.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pagedRecords = sortedRecords.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  );

  const maxRowTotal = useMemo(() => {
    return Math.max(
      1,
      ...sortedRecords.map((r) => getRecordTotalForProjects(r, activeProjects))
    );
  }, [sortedRecords, activeProjects]);

  const columnTotals = useMemo(() => {
    const totals: Record<string, number> = {};
    for (const p of visibleProjects) totals[p.key] = 0;
    let grand = 0;
    for (const r of sortedRecords) {
      for (const p of visibleProjects) {
        const val = r.projects[p.key] ?? 0;
        totals[p.key] = (totals[p.key] ?? 0) + val;
        grand += val;
      }
    }
    return { totals, grand };
  }, [sortedRecords, visibleProjects]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'date' ? 'desc' : 'desc');
    }
    setPage(1);
  };

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) {
      return <ArrowUpDown className="h-3 w-3 text-slate-400" aria-hidden="true" />;
    }
    return sortDir === 'asc' ? (
      <ArrowUp className="h-3 w-3 text-blue-600 dark:text-blue-400" aria-hidden="true" />
    ) : (
      <ArrowDown className="h-3 w-3 text-blue-600 dark:text-blue-400" aria-hidden="true" />
    );
  };

  return (
    <section
      id="registro"
      aria-label="Registro diario de viajes por proyecto"
      className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900"
    >
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
        <div>
          <h2 className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white">
            Registro diario detallado
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono-num">
            {formatNumberEs(sortedRecords.length)} días listados · {formatNumberEs(columnTotals.grand)} viajes acumulados
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Buscar fecha, mes o semana..."
              aria-label="Buscar en registro diario"
              className="h-9 w-56 rounded-lg border border-slate-200 bg-white pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <select
            aria-label="Filas por página"
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              setPage(1);
            }}
            className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <option value={15}>15 filas</option>
            <option value={30}>30 filas</option>
            <option value={50}>50 filas</option>
          </select>
        </div>
      </div>

      {/* Empty State */}
      {sortedRecords.length === 0 ? (
        <div className="py-12 text-center">
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
            No se encontraron registros con los filtros actuales
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Prueba limpiando el texto de búsqueda o restableciendo los filtros temporales.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              onResetFilters();
            }}
            className="mt-4 inline-flex items-center rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 cursor-pointer"
          >
            Restablecer filtros
          </button>
        </div>
      ) : (
        <>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-y border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                  <th className="py-2.5 px-3 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleSort('date')}
                      className="inline-flex items-center gap-1 cursor-pointer hover:text-slate-950 dark:hover:text-white"
                    >
                      <span>Fecha</span>
                      {renderSortIcon('date')}
                    </button>
                  </th>
                  <th className="py-2.5 px-2 whitespace-nowrap">Día</th>
                  <th className="py-2.5 px-2 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleSort('week')}
                      className="inline-flex items-center gap-1 cursor-pointer hover:text-slate-950 dark:hover:text-white"
                    >
                      <span>Sem</span>
                      {renderSortIcon('week')}
                    </button>
                  </th>
                  <th className="py-2.5 px-2 whitespace-nowrap">Mes</th>
                  {visibleProjects.map((proj) => (
                    <th key={proj.key} className="py-2.5 px-2 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleSort(proj.key)}
                        className="inline-flex items-center justify-end gap-1 cursor-pointer hover:text-slate-950 dark:hover:text-white"
                      >
                        <span>{proj.shortLabel}</span>
                        {renderSortIcon(proj.key)}
                      </button>
                    </th>
                  ))}
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleSort('total')}
                      className="inline-flex items-center justify-end gap-1 cursor-pointer hover:text-slate-950 dark:hover:text-white"
                    >
                      <span>Total</span>
                      {renderSortIcon('total')}
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {pagedRecords.map((rec) => {
                  const rowTotal = getRecordTotalForProjects(rec, activeProjects);
                  const barPct = (rowTotal / maxRowTotal) * 100;
                  return (
                    <tr
                      key={rec.id}
                      className="hover:bg-slate-50/90 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-2 px-3 font-mono-num font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {rec.formattedDate}
                      </td>
                      <td className="py-2 px-2 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {rec.weekdayShort}
                      </td>
                      <td className="py-2 px-2 font-mono-num text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        S{rec.week}
                      </td>
                      <td className="py-2 px-2 capitalize text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {rec.monthName}
                      </td>
                      {visibleProjects.map((proj) => {
                        const val = rec.projects[proj.key] ?? 0;
                        return (
                          <td
                            key={proj.key}
                            className={`py-2 px-2 text-right font-mono-num whitespace-nowrap ${
                              val > 0
                                ? 'text-slate-900 dark:text-slate-100'
                                : 'text-slate-300 dark:text-slate-700'
                            }`}
                          >
                            {val > 0 ? formatNumberEs(val) : '—'}
                          </td>
                        );
                      })}
                      <td className="py-2 px-3 text-right font-mono-num font-bold text-slate-950 dark:text-white whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-2">
                          <span className="hidden sm:inline-block h-1.5 w-12 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <span
                              className="block h-full bg-blue-600 dark:bg-blue-500"
                              style={{ width: `${barPct}%` }}
                            />
                          </span>
                          <span>{formatNumberEs(rowTotal)}</span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-300 bg-slate-50 font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-white">
                  <td colSpan={4} className="py-2.5 px-3">
                    Total ({formatNumberEs(sortedRecords.length)} días)
                  </td>
                  {visibleProjects.map((proj) => (
                    <td key={proj.key} className="py-2.5 px-2 text-right font-mono-num">
                      {formatNumberEs(columnTotals.totals[proj.key])}
                    </td>
                  ))}
                  <td className="py-2.5 px-3 text-right font-mono-num text-blue-700 dark:text-blue-400">
                    {formatNumberEs(columnTotals.grand)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Pagination */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-mono-num">
              Página {currentPage} de {totalPages}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                aria-label="Página anterior"
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Anterior</span>
              </button>
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                aria-label="Página siguiente"
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
              >
                <span>Siguiente</span>
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </>
      )}
    </section>
  );
};
