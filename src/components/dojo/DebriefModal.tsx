import React from 'react';
import { Award, ArrowRight, RotateCcw, Waves, X } from 'lucide-react';
import { ClosedTrade, HistoricalCase } from '../../types/dojo';
import { fmtR, fmtUsd } from '../../utils/format';

interface DebriefModalProps {
  open: boolean;
  currentCase: HistoricalCase;
  equity: number;
  trades: ClosedTrade[];
  discipline: { score: number; grade: string; summary: string };
  onClose: () => void;
  onRestart: () => void;
  onNextCase: () => void;
}

export const DebriefModal: React.FC<DebriefModalProps> = ({
  open,
  currentCase,
  equity,
  trades,
  discipline,
  onClose,
  onRestart,
  onNextCase,
}) => {
  if (!open) return null;

  const totalR = trades.reduce((acc, t) => acc + t.rMultiple, 0);
  const returnPct = ((equity - 10000) / 10000) * 100;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-[#0e1522] text-slate-100 shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between border-b border-slate-800 px-5 py-4">
          <div>
            <span className="rounded bg-cyan-500/20 px-2 py-0.5 font-mono text-[10px] font-bold text-cyan-300">
              真相揭晓 · {currentCase.symbol} ({currentCase.startDate} ~ {currentCase.endDate})
            </span>
            <h3 className="mt-1.5 text-base font-extrabold text-white">
              {currentCase.revealTitle}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Dual Scorecards: Discipline vs PnL */}
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/10 p-3 text-center">
              <div className="text-[10px] text-cyan-300">纪律执行分（核心）</div>
              <div className="mt-1 flex items-center justify-center gap-1.5 font-mono">
                <Award className="h-5 w-5 text-amber-400" />
                <span className="text-2xl font-black text-white">{discipline.score}</span>
                <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-xs font-bold text-amber-300">
                  {discipline.grade}
                </span>
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-[#131c2e] p-3 text-center font-mono">
              <div className="text-[10px] text-slate-400">本局总 R 收益</div>
              <div
                className={`mt-1 text-2xl font-black ${
                  totalR >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {fmtR(totalR)}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-[#131c2e] p-3 text-center font-mono">
              <div className="text-[10px] text-slate-400">模拟账户净值</div>
              <div className="mt-1 text-lg font-extrabold text-white">
                {fmtUsd(equity, 0)}
              </div>
              <div
                className={`text-[10px] ${
                  returnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {returnPct >= 0 ? '+' : ''}
                {returnPct.toFixed(1)}%
              </div>
            </div>
          </div>

          <p className="rounded-xl bg-slate-800/70 p-3 text-xs leading-relaxed text-slate-200">
            <span className="font-bold text-cyan-300">教练总评：</span>
            {discipline.summary}
          </p>

          {/* Historical Macro Liquidity Context */}
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-100">
            <div className="mb-1 flex items-center gap-1.5 font-bold text-amber-300">
              <Waves className="h-3.5 w-3.5" />
              <span>当时真实的宏观流动性背景</span>
            </div>
            {currentCase.macroBackdrop}
          </div>

          {/* Teaching Takeaway */}
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs leading-relaxed text-emerald-100">
            <div className="mb-1 font-bold text-emerald-300">本局右侧核心复盘</div>
            {currentCase.teachingTakeaway}
          </div>

          {/* Trade Log */}
          <div>
            <div className="mb-2 text-xs font-bold text-slate-300">
              本局交易明细（共 {trades.length} 笔）
            </div>
            {trades.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-700 p-4 text-center text-xs text-slate-400">
                本局你全程保持空仓观望。若本局是震荡绞肉机或暴跌接飞刀局，管住手就是最高境界！
              </div>
            ) : (
              <div className="space-y-2">
                {trades.map((tr) => (
                  <div
                    key={tr.id}
                    className="rounded-xl border border-slate-800 bg-[#131c2e] p-2.5 text-[11px]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 font-mono">
                      <span className="font-bold text-white">
                        {tr.direction === 'long' ? '做多 Long' : '做空 Short'} ·{' '}
                        {tr.entryDate} (${tr.entryPrice.toFixed(2)}) → {tr.exitDate} ($
                        {tr.exitPrice.toFixed(2)})
                      </span>
                      <span
                        className={`font-bold ${
                          tr.rMultiple >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {fmtR(tr.rMultiple)} ({fmtUsd(tr.pnlUsd, 0)})
                      </span>
                    </div>
                    <p className="mt-1 text-slate-400">{tr.verdict}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 px-5 py-3.5">
          <button
            type="button"
            onClick={onRestart}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>重打本局</span>
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800"
            >
              看图复盘
            </button>
            <button
              type="button"
              onClick={onNextCase}
              className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-600 px-4 py-2 text-xs font-bold text-white hover:bg-cyan-500"
            >
              <span>挑战下一关</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
