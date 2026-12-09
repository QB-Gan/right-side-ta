import React from 'react';
import { AlertTriangle, Ban, ShieldCheck, Zap } from 'lucide-react';
import { PlaybookLeg, TickerSummary } from '../../types/market';
import { fmtPct, fmtUsd } from '../../utils/format';

interface PlaybookCompareCardProps {
  ticker: TickerSummary;
}

const LegBox: React.FC<{ leg: PlaybookLeg }> = ({ leg }) => {
  const isAgg = leg.style === 'aggressive';
  const accent = isAgg
    ? 'border-amber-500/35 bg-amber-500/5'
    : 'border-cyan-500/35 bg-cyan-500/5';
  const badgeColor = isAgg
    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
    : 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300';

  return (
    <div className={`flex flex-col justify-between rounded-xl border p-3.5 ${accent}`}>
      <div>
        <div className="flex items-center justify-between gap-2">
          <span
            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-bold ${badgeColor}`}
          >
            {isAgg ? <Zap className="h-3 w-3" /> : <ShieldCheck className="h-3 w-3" />}
            <span>{leg.title}</span>
          </span>
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
              leg.active
                ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                : 'bg-slate-200/80 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
            }`}
          >
            {leg.active ? '当前触发中' : '等待条件满足'}
          </span>
        </div>

        <p className="mt-2.5 text-xs font-medium leading-relaxed text-slate-800 dark:text-slate-100">
          <span className="font-bold text-cyan-600 dark:text-cyan-400">IF 条件：</span>
          {leg.triggerCondition}
        </p>

        <div className="mt-3 grid grid-cols-2 gap-2 rounded-lg bg-white/80 p-2.5 font-mono text-[11px] dark:bg-[#0d131f]">
          <div>
            <div className="text-[10px] text-slate-400">参考入场/触发价</div>
            <div className="font-bold text-slate-900 dark:text-white">
              {fmtUsd(leg.entryPrice)}
            </div>
            <div className="text-[10px] text-slate-500">{leg.entryZone}</div>
          </div>
          <div>
            <div className="text-[10px] text-slate-400">结构止损 (SL)</div>
            <div className="font-bold text-rose-500 dark:text-rose-400">
              {fmtUsd(leg.stopLoss)} ({fmtPct(leg.stopPct)})
            </div>
          </div>
          <div>
            <div className="text-[10px] text-slate-400">参考目标 (TP)</div>
            <div className="font-bold text-emerald-600 dark:text-emerald-400">
              {fmtUsd(leg.targetPrice)} ({fmtPct(leg.targetPct)})
            </div>
          </div>
          <div>
            <div className="text-[10px] text-slate-400">预估盈亏比 (R:R)</div>
            <div className="font-extrabold text-cyan-600 dark:text-cyan-400">
              {leg.rr.toFixed(2)} : 1
            </div>
          </div>
        </div>
      </div>

      <p className="mt-2.5 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
        {leg.riskNote}
      </p>
    </div>
  );
};

export const PlaybookCompareCard: React.FC<PlaybookCompareCardProps> = ({ ticker }) => {
  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white p-4 dark:border-slate-800 dark:bg-[#131a26]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            If-Then 实战双剧本：激进试错 vs 稳健右侧
          </h3>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            {ticker.headlineView}
          </p>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
        <LegBox leg={ticker.playbooks.aggressive} />
        <LegBox leg={ticker.playbooks.conservative} />
      </div>

      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-2.5 text-[11px] text-rose-700 dark:text-rose-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <span className="font-bold">剧本证伪红线：</span>
            {ticker.invalidationLine.label}（
            <span className="font-mono font-bold">
              {fmtUsd(ticker.invalidationLine.price)}
            </span>
            ）
          </div>
        </div>
        <div className="flex items-start gap-2 rounded-xl border border-slate-300/70 bg-slate-100/80 p-2.5 text-[11px] text-slate-700 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300">
          <Ban className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
          <div>
            <span className="font-bold">纪律禁止：</span>
            {ticker.forbiddenAction}
          </div>
        </div>
      </div>
    </div>
  );
};
