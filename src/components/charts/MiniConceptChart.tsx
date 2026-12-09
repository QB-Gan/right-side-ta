import React, { useMemo } from 'react';
import type { EChartsOption } from 'echarts';
import { CourseLesson } from '../../types/dojo';
import { StatsEChart } from './StatsEChart';

interface MiniConceptChartProps {
  type: CourseLesson['diagramType'];
  isDark: boolean;
}

export const MiniConceptChart: React.FC<MiniConceptChartProps> = ({ type, isDark }) => {
  const option: EChartsOption = useMemo(() => {
    const textColor = isDark ? '#94a3b8' : '#475569';
    const gridLine = isDark ? 'rgba(148,163,184,0.12)' : 'rgba(15,23,42,0.08)';

    if (type === 'structure') {
      const xs = ['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8', 'T9', 'T10', 'T11', 'T12'];
      const vals = [108, 102, 95, 101, 104, 98, 91, 88, 95, 97, 89, 81];
      return {
        backgroundColor: 'transparent',
        tooltip: { trigger: 'axis' },
        grid: { left: 36, right: 20, top: 34, bottom: 26 },
        xAxis: { type: 'category', data: xs, axisLabel: { color: textColor, fontSize: 10 }, axisLine: { lineStyle: { color: gridLine } } },
        yAxis: { type: 'value', min: 76, max: 114, axisLabel: { color: textColor, fontSize: 10 }, splitLine: { lineStyle: { color: gridLine } } },
        series: [
          {
            name: '空头台阶示意',
            type: 'line',
            smooth: 0.2,
            data: vals,
            lineStyle: { width: 2.5, color: '#f43f5e' },
            itemStyle: { color: '#f43f5e' },
            markPoint: {
              symbolSize: 38,
              label: { fontSize: 10, fontWeight: 'bold', color: '#fff' },
              data: [
                { name: 'H', coord: ['T1', 108], value: '前高', itemStyle: { color: '#64748b' } },
                { name: 'LL1', coord: ['T3', 95], value: 'LL', itemStyle: { color: '#f43f5e' } },
                { name: 'LH1', coord: ['T5', 104], value: 'LH', itemStyle: { color: '#f59e0b' } },
                { name: 'LL2', coord: ['T8', 88], value: 'LL', itemStyle: { color: '#f43f5e' } },
                { name: 'LH2', coord: ['T10', 97], value: 'LH', itemStyle: { color: '#f59e0b' } },
                { name: 'BOS', coord: ['T12', 81], value: 'BOS↓', itemStyle: { color: '#e11d48' } },
              ],
            },
            markLine: {
              silent: true,
              symbol: 'none',
              lineStyle: { type: 'dashed', color: '#22d3ee', width: 1.5 },
              label: { formatter: '前低颈线 $88 (破位做空)', color: '#22d3ee', fontSize: 10, position: 'insideEndTop' },
              data: [{ yAxis: 88 }],
            },
          },
        ],
      };
    }

    if (type === 'ma_filter') {
      const xs = Array.from({ length: 14 }, (_, i) => `D${i + 1}`);
      const price = [100, 102, 99, 101, 98, 100, 99, 96, 92, 94, 90, 86, 84, 80];
      const ma20 = [100, 100.4, 100.1, 100.2, 99.8, 99.9, 99.7, 98.8, 97.4, 96.5, 95.1, 93.2, 91.1, 88.8];
      const ma50 = [100.3, 100.3, 100.2, 100.2, 100.1, 100.1, 100.0, 99.8, 99.4, 99.0, 98.4, 97.6, 96.6, 95.4];
      return {
        backgroundColor: 'transparent',
        tooltip: { trigger: 'axis' },
        legend: { top: 4, textStyle: { color: textColor, fontSize: 10 } },
        grid: { left: 36, right: 16, top: 32, bottom: 26 },
        xAxis: { type: 'category', data: xs, axisLabel: { color: textColor, fontSize: 10 }, axisLine: { lineStyle: { color: gridLine } } },
        yAxis: { type: 'value', min: 76, max: 106, axisLabel: { color: textColor, fontSize: 10 }, splitLine: { lineStyle: { color: gridLine } } },
        series: [
          {
            name: '价格',
            type: 'line',
            data: price,
            lineStyle: { width: 2.5, color: '#e2e8f0' },
            markArea: {
              silent: true,
              itemStyle: { color: 'rgba(148,163,184,0.12)' },
              label: { color: textColor, fontSize: 10 },
              data: [[{ name: '均线缠绕·空仓区', xAxis: 'D1' }, { xAxis: 'D7' }]],
            },
          },
          { name: 'MA20', type: 'line', smooth: true, showSymbol: false, data: ma20, lineStyle: { width: 2, color: '#f59e0b' } },
          { name: 'MA50', type: 'line', smooth: true, showSymbol: false, data: ma50, lineStyle: { width: 2, color: '#a855f7' } },
        ],
      };
    }

    if (type === 'volume_sweep') {
      const xs = ['D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8', 'D9', 'D10'];
      const price = [96, 98, 100, 97, 98.5, 101.2, 98.2, 95.5, 92.8, 89.5];
      const vol = [1.0, 0.9, 1.1, 0.8, 0.75, 1.85, 1.45, 1.6, 1.35, 1.5];
      return {
        backgroundColor: 'transparent',
        tooltip: { trigger: 'axis' },
        grid: [
          { left: 36, right: 16, top: 28, height: '48%' },
          { left: 36, right: 16, top: '68%', height: '20%' },
        ],
        xAxis: [
          { type: 'category', data: xs, gridIndex: 0, axisLabel: { show: false } },
          { type: 'category', data: xs, gridIndex: 1, axisLabel: { color: textColor, fontSize: 10 } },
        ],
        yAxis: [
          { type: 'value', min: 86, max: 105, gridIndex: 0, axisLabel: { color: textColor, fontSize: 10 }, splitLine: { lineStyle: { color: gridLine } } },
          { type: 'value', max: 2.2, gridIndex: 1, axisLabel: { show: false }, splitLine: { show: false } },
        ],
        series: [
          {
            name: '价格',
            type: 'line',
            xAxisIndex: 0,
            yAxisIndex: 0,
            data: price,
            lineStyle: { width: 2.5, color: '#22d3ee' },
            markPoint: {
              symbolSize: 36,
              label: { fontSize: 9, color: '#fff' },
              data: [
                { name: 'sweep', coord: ['D6', 101.2], value: '扫高回落', itemStyle: { color: '#f59e0b' } },
                { name: 'break', coord: ['D8', 95.5], value: '放量破位', itemStyle: { color: '#f43f5e' } },
              ],
            },
            markLine: {
              silent: true,
              symbol: 'none',
              lineStyle: { type: 'dashed', color: '#f59e0b' },
              label: { formatter: '前高阻力 $100', fontSize: 10, color: '#f59e0b' },
              data: [{ yAxis: 100 }],
            },
          },
          {
            name: '量比',
            type: 'bar',
            xAxisIndex: 1,
            yAxisIndex: 1,
            data: vol.map((v, idx) => ({
              value: v,
              itemStyle: { color: idx >= 5 ? '#f43f5e' : '#475569' },
            })),
          },
        ],
      };
    }

    if (type === 'agg_vs_cons') {
      return {
        backgroundColor: 'transparent',
        tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
        legend: { top: 4, textStyle: { color: textColor, fontSize: 10 } },
        grid: { left: 42, right: 16, top: 34, bottom: 28 },
        xAxis: {
          type: 'category',
          data: ['胜率 (%)', '平均盈亏比 (×10)', '单笔期望值 (×100 R)'],
          axisLabel: { color: textColor, fontSize: 10 },
        },
        yAxis: {
          type: 'value',
          axisLabel: { color: textColor, fontSize: 10 },
          splitLine: { lineStyle: { color: gridLine } },
        },
        series: [
          {
            name: '激进压力位试空',
            type: 'bar',
            data: [38, 30, 52],
            itemStyle: { color: '#f59e0b', borderRadius: [4, 4, 0, 0] },
          },
          {
            name: '稳健 LH+破前低',
            type: 'bar',
            data: [55, 20, 65],
            itemStyle: { color: '#22d3ee', borderRadius: [4, 4, 0, 0] },
          },
        ],
      };
    }

    // stop_risk
    const xs = ['入场', 'D2', 'D4', 'D6(破前低)', 'D8', 'D10', 'D12'];
    const price = [100, 99, 97, 94, 91, 93, 87];
    const trailStop = [104, 104, 104, 100, 97, 97, 94];
    return {
      backgroundColor: 'transparent',
      tooltip: { trigger: 'axis' },
      legend: { top: 4, textStyle: { color: textColor, fontSize: 10 } },
      grid: { left: 36, right: 16, top: 32, bottom: 26 },
      xAxis: { type: 'category', data: xs, axisLabel: { color: textColor, fontSize: 10 } },
      yAxis: { type: 'value', min: 83, max: 107, axisLabel: { color: textColor, fontSize: 10 }, splitLine: { lineStyle: { color: gridLine } } },
      series: [
        { name: '空单价格走势', type: 'line', data: price, lineStyle: { width: 2.5, color: '#10b981' } },
        { name: '移动止损线 (锁定利润)', type: 'line', step: 'end', data: trailStop, lineStyle: { width: 2, type: 'dashed', color: '#f43f5e' } },
      ],
    };
  }, [type, isDark]);

  return <StatsEChart option={option} isDark={isDark} heightClass="h-52 sm:h-56" />;
};
