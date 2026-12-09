import React from 'react';
import { BookOpen, Gamepad2, Sparkles } from 'lucide-react';
import { ColorScheme, DashboardSnapshot, TabId, TickerId } from '../../types/market';
import { MacroWindBar } from '../common/MacroWindBar';
import { TickerSignalCard } from './TickerSignalCard';

interface OverviewViewProps {
  dashboard: DashboardSnapshot;
  colorScheme: ColorScheme;
  onInspectTicker: (id: TickerId) => void;
  onNavigateTab: (tab: TabId) => void;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  dashboard,
  colorScheme,
  onInspectTicker,
  onNavigateTab,
}) => {
  const primaries = dashboard.primaryOrder
    .map((id) => dashboard.tickers[id])
    .filter(Boolean);

  const bearCount = primaries.filter((t) => t.dailyTrend === 'bear').length;
  const bullCount = primaries.filter((t) => t.dailyTrend === 'bull').length;
  const chopCount = primaries.length - bearCount - bullCount;

  return (
    <div className="space-y-4">
      {/* Macro Liquidity Wind Bar */}
      <MacroWindBar macro={dashboard.macro} />

      {/* Top Discipline Summary Banner */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200/90 bg-white p-4 dark:border-slate-800 dark:bg-[#131a26] sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-md bg-cyan-500/15 px-2 py-0.5 text-[11px] font-bold text-cyan-700 dark:text-cyan-300">
              <Sparkles className="h-3 w-3" />
              右侧顺势雷达
            </span>
            <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
              多头 {bullCount} · 空头 {bearCount} · 震荡 {chopCount}
            </span>
          </div>
          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            严格区分<strong>「顺大势激进试仓（高 R:R、待确认）」</strong>与
            <strong>「稳健右侧确认（形成 LH/HL + 破前低/前高）」</strong>，杜绝逆势抄底与无止损扛单。
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onNavigateTab('dojo')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-cyan-500"
          >
            <Gamepad2 className="h-4 w-4" />
            <span>去逐日刷题防上当</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('course')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <BookOpen className="h-4 w-4" />
            <span>学 LH/LL 与脚本</span>
          </button>
        </div>
      </div>

      {/* 3 Primary Ticker Signal Cards */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        {primaries.map((ticker) => {
          const linked = ticker.linkedFuturesId
            ? dashboard.tickers[ticker.linkedFuturesId]
            : undefined;
          return (
            <TickerSignalCard
              key={ticker.id}
              ticker={ticker}
              linkedFutures={linked}
              colorScheme={colorScheme}
              onInspect={onInspectTicker}
            />
          );
        })}
      </div>

      {/* Quick Methodology Strip */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <div className="rounded-xl border border-slate-200/80 bg-white/80 p-3.5 dark:border-slate-800/80 dark:bg-[#101724]">
          <div className="text-xs font-bold text-slate-900 dark:text-white">
            1. 激进试错 vs 稳健右侧
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
            空头反弹到阻力位（如 MA20/前高）时，激进派靠窄止损博高盈亏比；稳健派耐心等形成 Lower High 并跌破前低颈线才确认做空。
          </p>
        </div>
        <div className="rounded-xl border border-slate-200/80 bg-white/80 p-3.5 dark:border-slate-800/80 dark:bg-[#101724]">
          <div className="text-xs font-bold text-slate-900 dark:text-white">
            2. 双层流动性校验
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
            宏观层（DXY / TIPS / HY OAS）定大顺逆风与仓位上限；微观层（⚡ 扫流动性收针）帮你在阻力位识别诱多假突破。
          </p>
        </div>
        <div className="rounded-xl border border-slate-200/80 bg-white/80 p-3.5 dark:border-slate-800/80 dark:bg-[#101724]">
          <div className="text-xs font-bold text-slate-900 dark:text-white">
            3. 盲测 30 次验证自己
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
            指标提示只是起点——去「逐日训练场」点击下一天亲手做空/做多，用真实历史数据统计你自己的稳健单 vs 激进单期望值。
          </p>
        </div>
      </div>
    </div>
  );
};
