import React from 'react';
import { ArrowRight, Ban, ShieldCheck, Waves } from 'lucide-react';
import { ColorScheme, TickerId, TickerSummary } from '../../types/market';
import { fmtPct, fmtUsd, getUpDownColors } from '../../utils/format';
import { SignalBadge } from '../common/SignalBadge';

interface TickerSignalCardProps {
  ticker: TickerSummary;
  linkedFutures?: TickerSummary;
  colorScheme: ColorScheme;
  onInspect: (id: TickerId) => void;
}

export const TickerSignalCard: React.FC<TickerSignalCardProps> = ({
  ticker,
  linkedFutures,
  colorScheme,
  onInspect,
}) => {
  const { upText, downText } = getUpDownColors(colorScheme);
  const changeClass = ticker.change1dPct >= 0 ? upText : downText;

  const macroToneClass =
    ticker.macroWind.tone === 'green'
      ? 'bg-emerald-500/10 text-emerald-700 border-emerald-500/25 dark:text-emerald-300'
      : ticker.macroWind.tone === 'red'
        ? 'bg-rose-500/10 text-rose-700 border-rose-500/25 dark:text-rose-300'
        : 'bg-amber-500/10 text-amber-700 border-amber-500/25 dark:text-amber-300';

  const { aggressive, conservative } = ticker.playbooks;

  return (
    <div
      onClick={() => onInspect(ticker.id)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') onInspect(ticker.id);
      }}
      className="group flex cursor-pointer flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm transition hover:border-cyan-500/60 hover:shadow-md dark:border-slate-800 dark:bg-[#131a26] dark:hover:border-cyan-500/50"
    >
      <div>
        {/* Header */}
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-base font-bold text-slate-900 dark:text-white">
                {ticker.name}
              </span>
              <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                {ticker.symbol}
              </span>
            </div>
            {linkedFutures && (
              <div className="mt-0.5 font-mono text-[11px] text-amber-600 dark:text-amber-400">
                期货锚 {linkedFutures.symbol}: {fmtUsd(linkedFutures.price)} (
                {fmtPct(linkedFutures.change1dPct)})
              </div>
            )}
          </div>
          <SignalBadge label={ticker.signalLabel} tone={ticker.signalTone} />
        </div>

        {/* Price & Trend Pills */}
        <div className="mt-3 flex items-baseline justify-between gap-2">
          <div className="flex items-baseline gap-2">
            <span className="tabular-nums font-mono text-2xl font-extrabold text-slate-900 dark:text-white">
              {fmtUsd(ticker.price)}
            </span>
            <span className={`tabular-nums font-mono text-xs font-bold ${changeClass}`}>
              {fmtPct(ticker.change1dPct)}
            </span>
          </div>
          <span className="font-mono text-[10px] text-slate-400">
            ATR14 {ticker.atrPct.toFixed(1)}% · 量比 {ticker.volumeRatio.toFixed(2)}x
          </span>
        </div>

        <div className="mt-2.5 flex flex-wrap gap-1.5 text-[11px]">
          <span className="rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-700 dark:bg-slate-800/90 dark:text-slate-300">
            日线: {ticker.dailyTrendLabel}
          </span>
          <span className="rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-600 dark:bg-slate-800/90 dark:text-slate-400">
            周线: {ticker.weeklyTrendLabel}
          </span>
          {ticker.relativeStrength && (
            <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[10px] text-slate-600 dark:bg-slate-800/90 dark:text-slate-300">
              {ticker.relativeStrength.label}
            </span>
          )}
        </div>

        {/* Macro Liquidity Wind Badge */}
        <div
          className={`mt-2.5 flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium ${macroToneClass}`}
        >
          <Waves className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">{ticker.macroWind.label}</span>
        </div>

        {/* Analyst Headline View */}
        <p className="mt-3 text-xs leading-relaxed text-slate-700 dark:text-slate-200">
          {ticker.headlineView}
        </p>

        {/* Key Price Levels Bar */}
        <div className="mt-3 grid grid-cols-3 gap-1.5 rounded-xl bg-slate-50 p-2.5 font-mono text-[11px] dark:bg-[#0d131f]">
          <div>
            <div className="text-[10px] text-slate-400">止损/失效位</div>
            <div className="font-bold text-rose-500 dark:text-rose-400">
              {fmtUsd(ticker.invalidationLine.price)}
            </div>
          </div>
          <div className="border-x border-slate-200/80 px-2 dark:border-slate-800">
            <div className="text-[10px] text-slate-400">激进 R:R</div>
            <div className="font-bold text-amber-600 dark:text-amber-400">
              {aggressive.rr.toFixed(1)} : 1
            </div>
          </div>
          <div className="pl-1">
            <div className="text-[10px] text-slate-400">稳健触发线</div>
            <div className="font-bold text-cyan-600 dark:text-cyan-400">
              {fmtUsd(conservative.entryPrice)}
            </div>
          </div>
        </div>
      </div>

      {/* Footer Forbidden Action & CTA */}
      <div className="mt-3 space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800/80">
        <div className="flex items-start gap-1.5 text-[11px] font-medium text-rose-600 dark:text-rose-400">
          <Ban className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{ticker.forbiddenAction}</span>
        </div>

        <div className="flex items-center justify-between text-xs font-semibold text-cyan-600 dark:text-cyan-400">
          <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
            <span>含激进/稳健双剧本与 SMC 标注</span>
          </span>
          <span className="inline-flex items-center gap-1 transition group-hover:translate-x-0.5">
            <span>深度研判</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </div>
      </div>
    </div>
  );
};
