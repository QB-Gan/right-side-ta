import React, { useEffect, useMemo, useState } from 'react';
import { CandlestickChart, Globe, Layers, Waves } from 'lucide-react';
import { evaluateCausalSlice } from '../../engine/causalTa';
import {
  ColorScheme,
  DashboardSnapshot,
  TickerHistoryFile,
  TickerId,
} from '../../types/market';
import { fmtPct, fmtUsd, getUpDownColors } from '../../utils/format';
import { KeyLevelOverlay, KLineTaChart } from '../charts/KLineTaChart';
import { TradingViewWidget } from '../charts/TradingViewWidget';
import { SignalBadge } from '../common/SignalBadge';
import { ChecklistPanel } from './ChecklistPanel';
import { PlaybookCompareCard } from './PlaybookCompareCard';
import { PositionSizerCard } from './PositionSizerCard';

interface AnalysisViewProps {
  dashboard: DashboardSnapshot;
  selectedTicker: TickerId;
  onSelectTicker: (id: TickerId) => void;
  histories: Partial<Record<TickerId, TickerHistoryFile>>;
  ensureTicker: (id: TickerId) => Promise<TickerHistoryFile | null>;
  isDark: boolean;
  colorScheme: ColorScheme;
}

const TICKER_TABS: Array<{ id: TickerId; label: string }> = [
  { id: 'gld', label: '黄金 ETF (GLD)' },
  { id: 'gc', label: '黄金期货 (GC=F)' },
  { id: 'mu', label: '美光科技 (MU)' },
  { id: 'nvda', label: '英伟达 (NVDA)' },
];

type WindowKey = '6M' | '1Y' | '2Y' | 'ALL';
type ChartEngine = 'kline' | 'tv';
type Timeframe = 'daily' | 'weekly';

export const AnalysisView: React.FC<AnalysisViewProps> = ({
  dashboard,
  selectedTicker,
  onSelectTicker,
  histories,
  ensureTicker,
  isDark,
  colorScheme,
}) => {
  const [chartEngine, setChartEngine] = useState<ChartEngine>('kline');
  const [timeframe, setTimeframe] = useState<Timeframe>('daily');
  const [windowKey, setWindowKey] = useState<WindowKey>('1Y');

  useEffect(() => {
    void ensureTicker(selectedTicker);
  }, [selectedTicker, ensureTicker]);

  const summary = dashboard.tickers[selectedTicker];
  const history = histories[selectedTicker];
  const { upText, downText } = getUpDownColors(colorScheme);

  const slicedBars = useMemo(() => {
    if (!history) return [];
    const src = timeframe === 'weekly' ? history.weekly : history.daily;
    if (timeframe === 'weekly') {
      return src.slice(-260);
    }
    const map: Record<WindowKey, number> = {
      '6M': 140,
      '1Y': 270,
      '2Y': 520,
      ALL: src.length,
    };
    const count = map[windowKey];
    // Include extra 200 bars before display slice so MA200 is accurate on left edge,
    // KLineChart zooms to latest bars automatically.
    return src.slice(-Math.min(src.length, count + 200));
  }, [history, timeframe, windowKey]);

  const liveCausal = useMemo(() => {
    if (slicedBars.length < 30) return null;
    return evaluateCausalSlice(slicedBars, dashboard.config);
  }, [slicedBars, dashboard.config]);

  const keyLevels: KeyLevelOverlay[] = useMemo(() => {
    if (!summary || timeframe === 'weekly') return [];
    const list: KeyLevelOverlay[] = [];
    if (summary.invalidationLine?.price) {
      list.push({
        price: summary.invalidationLine.price,
        label: `失效红线 $${summary.invalidationLine.price.toFixed(2)}`,
        color: '#e11d48',
        dashed: true,
      });
    }
    if (summary.keyLevels.necklineShort) {
      list.push({
        price: summary.keyLevels.necklineShort,
        label: `前低颈线 $${summary.keyLevels.necklineShort.toFixed(2)}`,
        color: '#0284c7',
        dashed: true,
      });
    }
    if (summary.keyLevels.necklineLong) {
      const inv = summary.invalidationLine?.price ?? 0;
      const tooCloseToInvalidation =
        inv > 0 && Math.abs(summary.keyLevels.necklineLong - inv) / Math.max(summary.price, 1) < 0.02;
      if (!tooCloseToInvalidation) {
        list.push({
          price: summary.keyLevels.necklineLong,
          label: `前高颈线 $${summary.keyLevels.necklineLong.toFixed(2)}`,
          color: '#059669',
          dashed: true,
        });
      }
    }
    return list;
  }, [summary, timeframe]);

  if (!summary) return null;

  return (
    <div className="space-y-4">
      {/* Ticker Selector & Chart Engine Toggle */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200/90 bg-white p-3.5 dark:border-slate-800 dark:bg-[#131a26] lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          {TICKER_TABS.map((t) => {
            const active = selectedTicker === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onSelectTicker(t.id)}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                  active
                    ? 'bg-cyan-600 text-white shadow-sm'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800/80 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {chartEngine === 'kline' && (
            <>
              <div className="flex overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700">
                {(['daily', 'weekly'] as Timeframe[]).map((tf) => (
                  <button
                    key={tf}
                    type="button"
                    onClick={() => setTimeframe(tf)}
                    className={`px-2.5 py-1 text-[11px] font-semibold ${
                      timeframe === tf
                        ? 'bg-slate-900 text-white dark:bg-cyan-500/20 dark:text-cyan-300'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {tf === 'daily' ? '日线' : '周线'}
                  </button>
                ))}
              </div>
              {timeframe === 'daily' && (
                <div className="flex overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700">
                  {(['6M', '1Y', '2Y', 'ALL'] as WindowKey[]).map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => setWindowKey(w)}
                      className={`px-2 py-1 font-mono text-[10px] font-semibold ${
                        windowKey === w
                          ? 'bg-slate-900 text-white dark:bg-cyan-500/20 dark:text-cyan-300'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {w}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}

          {/* Switch between KLineChart & TradingView Free Widget */}
          <div className="flex overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700">
            <button
              type="button"
              onClick={() => setChartEngine('kline')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold ${
                chartEngine === 'kline'
                  ? 'bg-cyan-600 text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <CandlestickChart className="h-3.5 w-3.5" />
              <span>KLine 结构图</span>
            </button>
            <button
              type="button"
              onClick={() => setChartEngine('tv')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold ${
                chartEngine === 'tv'
                  ? 'bg-cyan-600 text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Globe className="h-3.5 w-3.5" />
              <span>TV 实盘图</span>
            </button>
          </div>
        </div>
      </div>

      {/* Ticker Live Metrics Header */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 xl:grid-cols-6">
        <div className="col-span-2 rounded-xl border border-slate-200/80 bg-white p-3 dark:border-slate-800 dark:bg-[#131a26]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-900 dark:text-white">
              {summary.name}
            </span>
            <SignalBadge label={summary.signalLabel} tone={summary.signalTone} />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2 font-mono">
            <span className="text-xl font-extrabold text-slate-900 dark:text-white">
              {fmtUsd(summary.price)}
            </span>
            <span
              className={`text-xs font-bold ${
                summary.change1dPct >= 0 ? upText : downText
              }`}
            >
              {fmtPct(summary.change1dPct)}
            </span>
            <span className="text-[10px] text-slate-400">({summary.latestDate})</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/80 bg-white p-3 font-mono dark:border-slate-800 dark:bg-[#131a26]">
          <div className="text-[10px] text-slate-400">MA20 / MA50</div>
          <div className="mt-1 text-xs font-bold text-slate-900 dark:text-white">
            {fmtUsd(summary.ma20)} / {fmtUsd(summary.ma50)}
          </div>
          <div className="mt-0.5 text-[10px] text-slate-500">
            MA200: {fmtUsd(summary.ma200)}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/80 bg-white p-3 font-mono dark:border-slate-800 dark:bg-[#131a26]">
          <div className="text-[10px] text-slate-400">波动与量能</div>
          <div className="mt-1 text-xs font-bold text-slate-900 dark:text-white">
            ATR {summary.atrPct.toFixed(1)}% · 量比 {summary.volumeRatio.toFixed(2)}x
          </div>
          <div className="mt-0.5 text-[10px] text-slate-500">
            RSI14 {summary.rsi14.toFixed(1)} · 乖离 {fmtPct(summary.bias20Pct)}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/80 bg-white p-3 dark:border-slate-800 dark:bg-[#131a26]">
          <div className="flex items-center gap-1 text-[10px] text-slate-400">
            <Layers className="h-3 w-3" /> 双周期趋势
          </div>
          <div className="mt-1 text-xs font-bold text-slate-900 dark:text-white">
            日: {summary.dailyTrendLabel}
          </div>
          <div className="mt-0.5 text-[10px] text-slate-500">
            周: {summary.weeklyTrendLabel}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/80 bg-white p-3 dark:border-slate-800 dark:bg-[#131a26]">
          <div className="flex items-center gap-1 text-[10px] text-slate-400">
            <Waves className="h-3 w-3" /> 宏观流动性风向
          </div>
          <div className="mt-1 truncate text-xs font-bold text-slate-900 dark:text-white">
            {summary.macroWind.label}
          </div>
          <div className="mt-0.5 truncate text-[10px] text-slate-500">
            {summary.macroWind.detail}
          </div>
        </div>
      </div>

      {/* Main Chart Container */}
      {chartEngine === 'kline' ? (
        slicedBars.length === 0 ? (
          <div className="h-[460px] animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#131a26]" />
        ) : (
          <KLineTaChart
            datasetKey={`${selectedTicker}-${timeframe}-${windowKey}`}
            bars={slicedBars}
            isDark={isDark}
            colorScheme={colorScheme}
            swings={liveCausal?.swings ?? []}
            events={liveCausal?.events ?? []}
            keyLevels={keyLevels}
            rrBox={timeframe === 'daily' ? summary.activeRRBox : null}
            showSmcOverlays={true}
            showDrawingToolbar={true}
          />
        )
      ) : (
        <TradingViewWidget tvSymbol={summary.tvSymbol} isDark={isDark} />
      )}

      {/* Dual Playbook Card */}
      <PlaybookCompareCard ticker={summary} />

      {/* Built-in 以损定仓 Position Sizer */}
      <PositionSizerCard ticker={summary} />

      {/* Checklist & Structure Events */}
      <ChecklistPanel
        checklist={summary.checklist}
        events={liveCausal?.events ?? summary.recentEvents}
      />
    </div>
  );
};
