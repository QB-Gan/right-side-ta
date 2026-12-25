import React, { useEffect, useMemo, useState } from 'react';
import { Calculator, ShieldAlert } from 'lucide-react';
import { TickerSummary } from '../../types/market';
import { fmtUsd } from '../../utils/format';

interface PositionSizerCardProps {
  ticker: TickerSummary;
}

const EQUITY_STORAGE_KEY = 'right-side-ta-account-equity-v1';

export const PositionSizerCard: React.FC<PositionSizerCardProps> = ({ ticker }) => {
  const [accountEquity, setAccountEquity] = useState<number>(() => {
    if (typeof window === 'undefined') return 50000;
    const saved = Number(window.localStorage.getItem(EQUITY_STORAGE_KEY));
    return Number.isFinite(saved) && saved > 0 ? saved : 50000;
  });
  const [riskPct, setRiskPct] = useState<number>(2.5);
  const [mode, setMode] = useState<'conservative' | 'aggressive'>('conservative');
  const [entryPrice, setEntryPrice] = useState<number>(ticker.playbooks.conservative.entryPrice);
  const [stopPrice, setStopPrice] = useState<number>(ticker.playbooks.conservative.stopLoss);
  const [targetPrice, setTargetPrice] = useState<number>(ticker.playbooks.conservative.targetPrice);

  useEffect(() => {
    const leg = mode === 'conservative' ? ticker.playbooks.conservative : ticker.playbooks.aggressive;
    setEntryPrice(leg.entryPrice);
    setStopPrice(leg.stopLoss);
    setTargetPrice(leg.targetPrice);
  }, [ticker, mode]);

  useEffect(() => {
    if (typeof window !== 'undefined' && accountEquity > 0) {
      try {
        window.localStorage.setItem(EQUITY_STORAGE_KEY, String(accountEquity));
      } catch {
        // ignore
      }
    }
  }, [accountEquity]);

  const calc = useMemo(() => {
    const riskPerShare = Math.abs(entryPrice - stopPrice);
    const maxLossUsd = (accountEquity * riskPct) / 100;
    if (entryPrice <= 0 || riskPerShare <= 0.0001) {
      return null;
    }
    const direction = stopPrice > entryPrice ? 'short' : 'long';
    const shares = Math.floor(maxLossUsd / riskPerShare);
    const notionalUsd = shares * entryPrice;
    const positionPct = accountEquity > 0 ? (notionalUsd / accountEquity) * 100 : 0;
    const stopDistPct = (riskPerShare / entryPrice) * 100;
    const stopAtrMult = ticker.atr14 > 0 ? riskPerShare / ticker.atr14 : 0;
    const rewardPerShare =
      direction === 'short' ? Math.max(0, entryPrice - targetPrice) : Math.max(0, targetPrice - entryPrice);
    const rr = riskPerShare > 0 ? rewardPerShare / riskPerShare : 0;
    const potentialProfitUsd = shares * rewardPerShare;

    return {
      direction,
      shares,
      notionalUsd,
      positionPct,
      maxLossUsd: shares * riskPerShare,
      stopDistPct,
      stopAtrMult,
      rr,
      potentialProfitUsd,
    };
  }, [accountEquity, riskPct, entryPrice, stopPrice, targetPrice, ticker.atr14]);

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white p-4 dark:border-slate-800 dark:bg-[#131a26]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Calculator className="h-4.5 w-4.5 text-cyan-500" />
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              以损定仓精确计算器 ({ticker.symbol})
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              开仓股数 = 最大允许亏损 ÷ 每股止损空间（账户净值仅存本地浏览器）
            </p>
          </div>
        </div>

        <div className="flex overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700">
          {(
            [
              { id: 'conservative', label: '套用稳健剧本' },
              { id: 'aggressive', label: '套用激进剧本' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setMode(opt.id)}
              className={`px-2.5 py-1 text-[11px] font-semibold ${
                mode === opt.id
                  ? 'bg-cyan-600 text-white'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Inputs */}
      <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
        <label className="block">
          <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
            账户净值 (USD)
          </span>
          <input
            type="number"
            min={1000}
            step={1000}
            value={accountEquity}
            onChange={(e) => setAccountEquity(Math.max(0, Number(e.target.value)))}
            className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs font-bold text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-[#0d131f] dark:text-white"
          />
        </label>

        <label className="block">
          <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
            单笔风险 ({riskPct.toFixed(1)}%)
          </span>
          <div className="mt-1 flex gap-1">
            {[1.5, 2.0, 2.5, 3.0].map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRiskPct(r)}
                className={`flex-1 rounded-md border py-1.5 font-mono text-[10px] font-bold ${
                  Math.abs(riskPct - r) < 0.05
                    ? 'border-cyan-500 bg-cyan-500/15 text-cyan-700 dark:text-cyan-300'
                    : 'border-slate-200 text-slate-500 dark:border-slate-700 dark:text-slate-400'
                }`}
              >
                {r}%
              </button>
            ))}
          </div>
        </label>

        <label className="block">
          <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
            入场价 ($)
          </span>
          <input
            type="number"
            step="0.01"
            value={entryPrice}
            onChange={(e) => setEntryPrice(Number(e.target.value))}
            className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs font-bold text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-[#0d131f] dark:text-white"
          />
        </label>

        <label className="block">
          <span className="text-[10px] font-semibold text-rose-500">
            硬止损价 (GTC $)
          </span>
          <input
            type="number"
            step="0.01"
            value={stopPrice}
            onChange={(e) => setStopPrice(Number(e.target.value))}
            className="mt-1 w-full rounded-lg border border-rose-500/40 bg-rose-500/5 px-2.5 py-1.5 font-mono text-xs font-bold text-rose-600 outline-none focus:border-rose-500 dark:text-rose-300"
          />
        </label>

        <label className="block">
          <span className="text-[10px] font-semibold text-emerald-500">
            目标止盈价 ($)
          </span>
          <input
            type="number"
            step="0.01"
            value={targetPrice}
            onChange={(e) => setTargetPrice(Number(e.target.value))}
            className="mt-1 w-full rounded-lg border border-emerald-500/40 bg-emerald-500/5 px-2.5 py-1.5 font-mono text-xs font-bold text-emerald-600 outline-none focus:border-emerald-500 dark:text-emerald-300"
          />
        </label>
      </div>

      {/* Output Grid */}
      {calc && (
        <div className="mt-3 grid grid-cols-2 gap-2.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 font-mono dark:border-slate-800 dark:bg-[#0d131f] sm:grid-cols-5">
          <div>
            <div className="text-[10px] text-slate-400">建议开仓股数</div>
            <div className="mt-0.5 text-base font-extrabold text-cyan-600 dark:text-cyan-400">
              {calc.direction === 'short' ? '-' : '+'}
              {calc.shares.toLocaleString()} 股
            </div>
            <div className="text-[10px] text-slate-500">
              {calc.direction === 'short' ? '做空 (Short)' : '做多 (Long)'}
            </div>
          </div>

          <div>
            <div className="text-[10px] text-slate-400">名义市值 / 仓位</div>
            <div className="mt-0.5 text-sm font-bold text-slate-900 dark:text-white">
              {fmtUsd(calc.notionalUsd, 0)}
            </div>
            <div className="text-[10px] text-slate-500">
              占总净值 {calc.positionPct.toFixed(1)}%
            </div>
          </div>

          <div>
            <div className="text-[10px] text-slate-400">止损空间</div>
            <div className="mt-0.5 text-sm font-bold text-rose-500">
              {calc.stopDistPct.toFixed(2)}%
            </div>
            <div className="text-[10px] text-slate-500">
              ≈ {calc.stopAtrMult.toFixed(2)} × ATR14
            </div>
          </div>

          <div>
            <div className="text-[10px] text-slate-400">精确最大风险</div>
            <div className="mt-0.5 text-sm font-bold text-rose-500">
              -{fmtUsd(calc.maxLossUsd, 0)}
            </div>
            <div className="text-[10px] text-slate-500">
              严守 ≤ 3% 单笔红线
            </div>
          </div>

          <div>
            <div className="text-[10px] text-slate-400">潜在收益 / 盈亏比</div>
            <div className="mt-0.5 text-sm font-bold text-emerald-500">
              +{fmtUsd(calc.potentialProfitUsd, 0)}
            </div>
            <div
              className={`text-[10px] font-bold ${
                calc.rr >= 2.5 ? 'text-emerald-500' : calc.rr >= 1.8 ? 'text-amber-500' : 'text-rose-500'
              }`}
            >
              R:R {calc.rr.toFixed(2)} : 1
            </div>
          </div>
        </div>
      )}

      {calc && calc.rr < 2.0 && (
        <div className="mt-2 flex items-center gap-1.5 text-[11px] text-amber-600 dark:text-amber-400">
          <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
          <span>当前盈亏比低于 2:1，建议等待更好反抽/回踩入场位，避免低赔率追单。</span>
        </div>
      )}
    </div>
  );
};
