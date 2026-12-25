import React from 'react';
import { ExternalLink, Waves } from 'lucide-react';
import { MacroContext } from '../../types/market';

interface MacroWindBarProps {
  macro: MacroContext;
}

export const MacroWindBar: React.FC<MacroWindBarProps> = ({ macro }) => {
  const toneStyles =
    macro.regimeTone === 'green'
      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
      : macro.regimeTone === 'red'
        ? 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300'
        : 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300';

  return (
    <div
      className={`flex flex-col gap-2 rounded-2xl border p-3.5 sm:flex-row sm:items-center sm:justify-between ${toneStyles}`}
    >
      <div className="flex items-start gap-2.5">
        <Waves className="mt-0.5 h-4 w-4 shrink-0" />
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold tracking-wide">
              宏微观流动性风向：{macro.regimeLabel}
            </span>
            {macro.liquidityScore !== null && macro.liquidityScore !== undefined && (
              <span className="rounded border border-current/30 bg-white/40 px-1.5 py-0.5 font-mono text-[11px] font-extrabold dark:bg-slate-900/50">
                温度计 {macro.liquidityScore.toFixed(1)}/100
              </span>
            )}
            <span className="font-mono text-[11px] opacity-85">
              {macro.dxy.value !== null && `DXY ${macro.dxy.value.toFixed(1)}`}
              {macro.tips10y.value !== null && ` · TIPS ${macro.tips10y.value.toFixed(2)}%`}
              {macro.hyOas.value !== null && ` · HY OAS ${macro.hyOas.value.toFixed(2)}%`}
              {macro.sofrIorbBps !== null && macro.sofrIorbBps !== undefined && ` · SOFR-IORB ${macro.sofrIorbBps >= 0 ? '+' : ''}${macro.sofrIorbBps.toFixed(1)}bp`}
              {macro.reserveBufferPct !== null && macro.reserveBufferPct !== undefined && ` · 准备金 ${macro.reserveBufferPct.toFixed(1)}%`}
              {macro.vix.value !== null && ` · VIX ${macro.vix.value.toFixed(1)}`}
            </span>
          </div>
          <p className="text-[11px] leading-relaxed opacity-90">{macro.summary}</p>
        </div>
      </div>

      <a
        href={macro.dashboardUrl}
        target="_blank"
        rel="noreferrer"
        className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-current/25 bg-white/40 px-3 py-1.5 text-xs font-semibold transition hover:bg-white/70 dark:bg-slate-900/40 dark:hover:bg-slate-900/70"
      >
        <span>完整宏观总闸</span>
        <ExternalLink className="h-3.5 w-3.5" />
      </a>
    </div>
  );
};
