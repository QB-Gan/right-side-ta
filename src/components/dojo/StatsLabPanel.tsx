import React, { useMemo } from 'react';
import type { EChartsOption } from 'echarts';
import { BarChart3, Trash2 } from 'lucide-react';
import { aggregateExpectancyByStyle } from '../../engine/coachEvaluator';
import { DojoPersistedStats } from '../../types/dojo';
import { fmtR } from '../../utils/format';
import { StatsEChart } from '../charts/StatsEChart';

interface StatsLabPanelProps {
  stats: DojoPersistedStats;
  isDark: boolean;
  onClearStats: () => void;
}

export const StatsLabPanel: React.FC<StatsLabPanelProps> = ({
  stats,
  isDark,
  onClearStats,
}) => {
  const trades = stats.allTrades;
  const buckets = useMemo(() => aggregateExpectancyByStyle(trades), [trades]);

  const totalR = useMemo(
    () => trades.reduce((acc, t) => acc + t.rMultiple, 0),
    [trades]
  );
  const overallWinRate = useMemo(() => {
    if (trades.length === 0) return 0;
    const wins = trades.filter((t) => t.rMultiple > 0).length;
    return (wins / trades.length) * 100;
  }, [trades]);

  const equityCurveOption: EChartsOption = useMemo(() => {
    const textColor = isDark ? '#94a3b8' : '#475569';
    const gridColor = isDark ? 'rgba(148,163,184,0.1)' : 'rgba(15,23,42,0.08)';
    let cum = 0;
    const points = [0, ...trades.map((t) => {
      cum = Math.round((cum + t.rMultiple) * 100) / 100;
      return cum;
    })];
    const labels = points.map((_, idx) => (idx === 0 ? '起点' : `#${idx}`));

    return {
      backgroundColor: 'transparent',
      tooltip: { trigger: 'axis', valueFormatter: (v) => `${Number(v).toFixed(2)}R` },
      grid: { left: 42, right: 16, top: 22, bottom: 26 },
      xAxis: { type: 'category', data: labels, axisLabel: { color: textColor, fontSize: 10 } },
      yAxis: {
        type: 'value',
        axisLabel: { color: textColor, fontSize: 10, formatter: '{value}R' },
        splitLine: { lineStyle: { color: gridColor } },
      },
      series: [
        {
          name: '累计 R 收益',
          type: 'line',
          smooth: 0.15,
          data: points,
          lineStyle: { width: 2.5, color: '#22d3ee' },
          areaStyle: {
            color: 'rgba(34, 211, 238, 0.14)',
          },
          itemStyle: { color: '#22d3ee' },
        },
      ],
    };
  }, [trades, isDark]);

  const styleBarOption: EChartsOption = useMemo(() => {
    const textColor = isDark ? '#94a3b8' : '#475569';
    const gridColor = isDark ? 'rgba(148,163,184,0.1)' : 'rgba(15,23,42,0.08)';
    return {
      backgroundColor: 'transparent',
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      grid: { left: 42, right: 16, top: 22, bottom: 32 },
      xAxis: {
        type: 'category',
        data: buckets.map((b) => b.label),
        axisLabel: { color: textColor, fontSize: 10 },
      },
      yAxis: {
        type: 'value',
        axisLabel: { color: textColor, fontSize: 10, formatter: '{value}R' },
        splitLine: { lineStyle: { color: gridColor } },
      },
      series: [
        {
          name: '单笔期望值 (平均 R)',
          type: 'bar',
          barWidth: '42%',
          data: buckets.map((b) => ({
            value: b.avgR,
            itemStyle: {
              color:
                b.bucket === 'conservative_right'
                  ? '#10b981'
                  : b.bucket === 'aggressive_trend'
                    ? '#f59e0b'
                    : '#f43f5e',
              borderRadius: [4, 4, 0, 0],
            },
          })),
        },
      ],
    };
  }, [buckets, isDark]);

  return (
    <div className="space-y-4 rounded-2xl border border-slate-200/90 bg-white p-4 dark:border-slate-800 dark:bg-[#131a26]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <BarChart3 className="h-4.5 w-4.5 text-cyan-500" />
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              个人盲测期望值实验室（累计 {trades.length} 笔真实历史交易）
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              用你自己的几十次历史回放战绩，亲手验证「稳健右侧 vs 激进试错 vs 逆势抄底」谁才是真正的印钞机。
            </p>
          </div>
        </div>

        {trades.length > 0 && (
          <button
            type="button"
            onClick={onClearStats}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] text-slate-500 hover:border-rose-500/40 hover:text-rose-500 dark:border-slate-700"
          >
            <Trash2 className="h-3 w-3" />
            <span>清空战绩</span>
          </button>
        )}
      </div>

      {/* Top KPIs */}
      <div className="grid grid-cols-3 gap-2.5 font-mono">
        <div className="rounded-xl bg-slate-50 p-3 dark:bg-[#0d131f]">
          <div className="text-[10px] text-slate-400">累计完成笔数</div>
          <div className="mt-1 text-lg font-extrabold text-slate-900 dark:text-white">
            {trades.length}
          </div>
        </div>
        <div className="rounded-xl bg-slate-50 p-3 dark:bg-[#0d131f]">
          <div className="text-[10px] text-slate-400">总胜率</div>
          <div className="mt-1 text-lg font-extrabold text-cyan-600 dark:text-cyan-400">
            {overallWinRate.toFixed(1)}%
          </div>
        </div>
        <div className="rounded-xl bg-slate-50 p-3 dark:bg-[#0d131f]">
          <div className="text-[10px] text-slate-400">累计总 R 收益</div>
          <div
            className={`mt-1 text-lg font-extrabold ${
              totalR >= 0 ? 'text-emerald-500' : 'text-rose-500'
            }`}
          >
            {fmtR(totalR)}
          </div>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200/70 p-3 dark:border-slate-800">
          <div className="mb-1 text-xs font-bold text-slate-700 dark:text-slate-200">
            累计 R 倍数净值曲线
          </div>
          <StatsEChart
            option={equityCurveOption}
            isDark={isDark}
            hasData={trades.length > 0}
            heightClass="h-48"
          />
        </div>
        <div className="rounded-xl border border-slate-200/70 p-3 dark:border-slate-800">
          <div className="mb-1 text-xs font-bold text-slate-700 dark:text-slate-200">
            三类打法单笔期望值对比（平均 R）
          </div>
          <StatsEChart
            option={styleBarOption}
            isDark={isDark}
            hasData={trades.length > 0}
            heightClass="h-48"
          />
        </div>
      </div>

      {/* Detailed Comparison Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 text-[11px] text-slate-400 dark:border-slate-800">
              <th className="py-2 pr-3 font-semibold">入场打法分类</th>
              <th className="px-2 py-2 font-mono font-semibold">笔数</th>
              <th className="px-2 py-2 font-mono font-semibold">胜率</th>
              <th className="px-2 py-2 font-mono font-semibold">单笔期望 (Avg R)</th>
              <th className="px-2 py-2 font-mono font-semibold">累计总 R</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {buckets.map((b) => (
              <tr key={b.bucket}>
                <td className="py-2 pr-3 font-semibold text-slate-800 dark:text-slate-200">
                  {b.label}
                </td>
                <td className="px-2 py-2 font-mono text-slate-600 dark:text-slate-300">
                  {b.count}
                </td>
                <td className="px-2 py-2 font-mono text-slate-600 dark:text-slate-300">
                  {b.count ? `${b.winRate.toFixed(1)}%` : '—'}
                </td>
                <td
                  className={`px-2 py-2 font-mono font-bold ${
                    b.avgR > 0
                      ? 'text-emerald-500'
                      : b.avgR < 0
                        ? 'text-rose-500'
                        : 'text-slate-400'
                  }`}
                >
                  {b.count ? fmtR(b.avgR) : '—'}
                </td>
                <td className="px-2 py-2 font-mono font-semibold text-slate-700 dark:text-slate-200">
                  {b.count ? fmtR(b.totalR) : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
