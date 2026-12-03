import React from 'react';
import { formatNumberEs } from '../data/tripsData';
import type { ProjectMeta } from '../types/trips';

interface SinglePeriodBreakdownProps {
  title: string;
  subtitle: string;
  total: number;
  emptyMessage: string;
  activeProjectList: ProjectMeta[];
  byProject: Record<string, number>;
}

export const SinglePeriodBreakdown: React.FC<SinglePeriodBreakdownProps> = ({
  title,
  subtitle,
  total,
  emptyMessage,
  activeProjectList,
  byProject,
}) => {
  const items = activeProjectList
    .map((meta) => ({
      meta,
      value: byProject[meta.key] ?? 0,
    }))
    .filter((item) => item.value > 0)
    .sort((a, b) => b.value - a.value);

  const maxSingleProj = Math.max(1, ...items.map((x) => x.value));

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-800/30 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
        <div>
          <p className="text-sm font-bold text-slate-900 dark:text-white">{title}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400 capitalize">{subtitle}</p>
        </div>
        <span className="font-mono-num text-lg font-bold text-blue-700 dark:text-blue-400">
          {formatNumberEs(total)} viajes totales
        </span>
      </div>

      {items.length === 0 ? (
        <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
          {emptyMessage}
        </p>
      ) : (
        <div className="space-y-2.5">
          {items.map((item) => {
            const pct = total > 0 ? (item.value / total) * 100 : 0;
            const wPct = (item.value / maxSingleProj) * 100;
            return (
              <div key={item.meta.key} className="grid grid-cols-12 items-center gap-3 text-xs">
                <div className="col-span-4 sm:col-span-3 flex items-center gap-2 min-w-0">
                  <span
                    className="h-2.5 w-2.5 rounded-xs shrink-0"
                    style={{ backgroundColor: item.meta.color }}
                    aria-hidden="true"
                  />
                  <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                    {item.meta.label}
                  </span>
                </div>
                <div className="col-span-5 sm:col-span-7">
                  <div className="h-3.5 w-full rounded-full bg-slate-200/70 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{ width: `${wPct}%`, backgroundColor: item.meta.color }}
                    />
                  </div>
                </div>
                <div className="col-span-3 sm:col-span-2 text-right font-mono-num font-semibold text-slate-900 dark:text-white">
                  {formatNumberEs(item.value)}{' '}
                  <span className="font-normal text-slate-500 dark:text-slate-400">
                    ({formatNumberEs(pct, 0)}%)
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
