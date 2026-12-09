import React from 'react';
import { CheckCircle2, CircleMinus, XCircle } from 'lucide-react';
import { ChecklistItem, StructureEvent } from '../../types/market';

interface ChecklistPanelProps {
  checklist: ChecklistItem[];
  events: StructureEvent[];
}

export const ChecklistPanel: React.FC<ChecklistPanelProps> = ({
  checklist,
  events,
}) => {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {/* 6-Item Objective Checklist */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 dark:border-slate-800 dark:bg-[#131a26]">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
          客观右侧 6 项检查清单（透明无黑盒）
        </h3>
        <div className="mt-3 space-y-2">
          {checklist.map((item) => (
            <div
              key={item.id}
              className="flex items-start gap-2.5 rounded-xl bg-slate-50 px-3 py-2 text-xs dark:bg-[#0d131f]"
            >
              {item.pass ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
              ) : item.neutral ? (
                <CircleMinus className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
              ) : (
                <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
              )}
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-slate-800 dark:text-slate-100">
                  {item.label}
                </div>
                <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  {item.detail}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Recent Structure Events */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 dark:border-slate-800 dark:bg-[#131a26]">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
          近期结构与扫流动性事件日志（因果确认）
        </h3>
        {events.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-400 dark:border-slate-800">
            近期暂无重大 BOS / CHoCH / Sweep 事件
          </div>
        ) : (
          <div className="mt-3 space-y-2">
            {[...events]
              .reverse()
              .slice(0, 8)
              .map((ev, idx) => {
                const isSweep =
                  ev.kind === 'BEARISH_SWEEP' || ev.kind === 'BULLISH_SWEEP';
                const isUp =
                  ev.kind === 'BOS_UP' ||
                  ev.kind === 'CHOCH_UP' ||
                  ev.kind === 'BULLISH_SWEEP';
                const pill = isSweep
                  ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                  : isUp
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'bg-rose-500/15 text-rose-700 dark:text-rose-300';
                return (
                  <div
                    key={`${ev.date}-${ev.kind}-${idx}`}
                    className="flex items-start justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs dark:bg-[#0d131f]"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${pill}`}>
                          {ev.label}
                        </span>
                        <span className="font-mono text-[10px] text-slate-400">
                          {ev.date}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">
                        {ev.detail}
                      </p>
                    </div>
                  </div>
                );
              })}
          </div>
        )}
      </div>
    </div>
  );
};
