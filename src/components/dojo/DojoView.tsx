import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Eye,
  EyeOff,
  FastForward,
  Flag,
  Pause,
  Play,
  RotateCcw,
  Shield,
  Shuffle,
  StepForward,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { createRandomBlindCase, useDojoReplay } from '../../hooks/useDojoReplay';
import { CasesFile, DojoMode, HistoricalCase } from '../../types/dojo';
import {
  ColorScheme,
  DashboardSnapshot,
  TickerHistoryFile,
  TickerId,
} from '../../types/market';
import { fmtR, fmtUsd } from '../../utils/format';
import { KeyLevelOverlay, KLineTaChart } from '../charts/KLineTaChart';
import { SignalBadge } from '../common/SignalBadge';
import { DebriefModal } from './DebriefModal';
import { StatsLabPanel } from './StatsLabPanel';

interface DojoViewProps {
  dashboard: DashboardSnapshot;
  casesFile: CasesFile | null;
  histories: Partial<Record<TickerId, TickerHistoryFile>>;
  ensureTicker: (id: TickerId) => Promise<TickerHistoryFile | null>;
  initialCaseId: string | null;
  isDark: boolean;
  colorScheme: ColorScheme;
}

export const DojoView: React.FC<DojoViewProps> = ({
  dashboard,
  casesFile,
  histories,
  ensureTicker,
  initialCaseId,
  isDark,
  colorScheme,
}) => {
  const cases = casesFile?.cases ?? [];
  const [selectedCase, setSelectedCase] = useState<HistoricalCase | null>(null);
  const [showStatsLab, setShowStatsLab] = useState(false);
  const [showDebrief, setShowDebrief] = useState(false);

  // Set initial case when casesFile loads or when navigated from a lesson
  useEffect(() => {
    if (cases.length === 0) return;
    if (initialCaseId) {
      const found = cases.find((c) => c.id === initialCaseId);
      if (found) {
        setSelectedCase(found);
        return;
      }
    }
    if (!selectedCase) {
      setSelectedCase(cases[0]);
    }
  }, [cases, initialCaseId, selectedCase]);

  const replay = useDojoReplay(selectedCase, dashboard.config);

  // Open debrief modal automatically upon finishing a case
  useEffect(() => {
    if (replay.finished) {
      setShowDebrief(true);
    } else {
      setShowDebrief(false);
    }
  }, [replay.finished]);

  // Keyboard shortcuts for fluid trading game feel!
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || showDebrief || showStatsLab) return;
      if (e.code === 'Space' || e.key === 'ArrowRight') {
        e.preventDefault();
        replay.stepForward(1);
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        replay.stepForward(5);
      } else if (e.key.toLowerCase() === 'l' && !replay.position) {
        e.preventDefault();
        replay.openTrade('long');
      } else if (e.key.toLowerCase() === 's' && !replay.position) {
        e.preventDefault();
        replay.openTrade('short');
      } else if (e.key.toLowerCase() === 'c' && replay.position) {
        e.preventDefault();
        replay.closeTradeManual();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [replay, showDebrief, showStatsLab]);

  const handleRandomBlindCase = async () => {
    const ids: TickerId[] = ['gld', 'mu', 'nvda'];
    const loaded: TickerHistoryFile[] = [];
    for (const id of ids) {
      const existing = histories[id] ?? (await ensureTicker(id));
      if (existing) loaded.push(existing);
    }
    const rand = createRandomBlindCase(loaded);
    if (rand) {
      setSelectedCase(rand);
      setShowStatsLab(false);
    }
  };

  const handleNextCase = () => {
    if (!selectedCase || cases.length === 0) return;
    const idx = cases.findIndex((c) => c.id === selectedCase.id);
    const next = cases[(idx + 1) % cases.length];
    setSelectedCase(next);
    setShowDebrief(false);
  };

  const snap = replay.causalSnapshot;
  const showScriptOverlays =
    replay.mode === 'coach' ||
    replay.finished ||
    (replay.mode === 'manual_draw' && replay.revealManualScript);

  const keyLevels: KeyLevelOverlay[] = useMemo(() => {
    if (!snap || !showScriptOverlays) return [];
    const list: KeyLevelOverlay[] = [];
    if (snap.keyLevels.necklineShort) {
      list.push({
        price: snap.keyLevels.necklineShort,
        label: `前低 $${snap.keyLevels.necklineShort.toFixed(2)}`,
        color: '#0284c7',
      });
    }
    if (snap.keyLevels.necklineLong) {
      list.push({
        price: snap.keyLevels.necklineLong,
        label: `前高 $${snap.keyLevels.necklineLong.toFixed(2)}`,
        color: '#059669',
      });
    }
    return list;
  }, [snap, showScriptOverlays]);

  const canMoveBreakeven = Boolean(
    replay.position &&
      !replay.position.movedToBreakeven &&
      replay.unrealized.rMultiple >= 0.35
  );

  if (!selectedCase || !snap) {
    return (
      <div className="space-y-4">
        <div className="h-24 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#131a26]" />
        <div className="h-[460px] animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#131a26]" />
      </div>
    );
  }

  return (
    <div className="space-y-3.5">
      {/* Top Bar: 3 Modes + Random Blind + Expectancy Stats Lab */}
      <div className="flex flex-col gap-2.5 rounded-2xl border border-slate-200/90 bg-white p-3 dark:border-slate-800 dark:bg-[#131a26] lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'coach', label: '① 教练带练（脚本全开）' },
              { id: 'manual_draw', label: '② 手动画线验真' },
              { id: 'blind_stats', label: '③ 纯盲测冲榜' },
            ] as Array<{ id: DojoMode; label: string }>
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                replay.setMode(m.id);
                setShowStatsLab(false);
              }}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                replay.mode === m.id && !showStatsLab
                  ? 'bg-cyan-600 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              replay.setStopMode(replay.stopMode === 'intraday' ? 'close' : 'intraday')
            }
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
          >
            止损规则：{replay.stopMode === 'intraday' ? '盘中触价(实盘)' : '仅收盘确认'}
          </button>

          <button
            type="button"
            onClick={() => void handleRandomBlindCase()}
            className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-[11px] font-bold text-amber-700 hover:bg-amber-500/20 dark:text-amber-300"
          >
            <Shuffle className="h-3.5 w-3.5" />
            <span>随机盲测</span>
          </button>

          <button
            type="button"
            onClick={() => setShowStatsLab((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
              showStatsLab
                ? 'border-cyan-500 bg-cyan-600 text-white'
                : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            <BarChart3 className="h-3.5 w-3.5" />
            <span>期望值实验室 ({replay.persistedStats.allTrades.length})</span>
          </button>
        </div>
      </div>

      {/* Curated Case Strip (Zero-Spoiler Blind Titles!) */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {cases.map((c) => {
          const active = selectedCase.id === c.id;
          const record = replay.persistedStats.completedCases[c.id];
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                setSelectedCase(c);
                setShowStatsLab(false);
              }}
              className={`shrink-0 rounded-xl border px-3 py-2 text-left transition ${
                active
                  ? 'border-cyan-500 bg-cyan-500/10 dark:bg-cyan-500/15'
                  : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-[#131a26]'
              }`}
            >
              <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
                <span className="font-bold text-cyan-600 dark:text-cyan-400">{c.code}</span>
                {record ? (
                  <span className="rounded bg-emerald-500/15 px-1.5 text-emerald-600 dark:text-emerald-300">
                    最高 {record.bestDiscipline}分
                  </span>
                ) : (
                  <span className="text-slate-400">
                    {c.difficulty === '高危陷阱' ? '高难' : c.difficulty}
                  </span>
                )}
              </div>
              <div className="mt-0.5 text-xs font-bold text-slate-900 dark:text-white">
                {c.blindTitle}
              </div>
            </button>
          );
        })}
      </div>

      {showStatsLab ? (
        <StatsLabPanel
          stats={replay.persistedStats}
          isDark={isDark}
          onClearStats={replay.clearAllStats}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          {/* Left / Main Chart + Action Deck */}
          <div className="space-y-3 xl:col-span-8">
            {/* Live HUD Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-white px-3.5 py-2.5 dark:border-slate-800 dark:bg-[#131a26]">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                  {replay.finished ? selectedCase.revealTitle : selectedCase.blindTitle}
                </span>
                <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  第 {replay.step + 1} / {replay.maxStep + 1} 天
                </span>
                {!replay.finished && (
                  <span className="rounded bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                    🔒 标的/年份已盲测隐藏 · 零未来函数
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3 font-mono text-xs">
                <div>
                  <span className="text-[10px] text-slate-400">净值 </span>
                  <span className="font-bold text-slate-900 dark:text-white">
                    {fmtUsd(replay.equity + replay.unrealized.pnlUsd, 0)}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400">纪律 </span>
                  <span className="font-bold text-cyan-600 dark:text-cyan-400">
                    {replay.finalDiscipline.score}分
                  </span>
                </div>
                {replay.mode === 'manual_draw' && !replay.finished && (
                  <button
                    type="button"
                    onClick={() => replay.setRevealManualScript((v) => !v)}
                    className="inline-flex items-center gap-1 rounded-lg bg-cyan-500/15 px-2.5 py-1 text-[11px] font-bold text-cyan-700 dark:text-cyan-300"
                  >
                    {replay.revealManualScript ? (
                      <EyeOff className="h-3.5 w-3.5" />
                    ) : (
                      <Eye className="h-3.5 w-3.5" />
                    )}
                    <span>{replay.revealManualScript ? '隐藏脚本答案' : '核对脚本 LH/LL'}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Strictly Causal KLineChart v9 Replay Canvas */}
            <KLineTaChart
              datasetKey={`dojo-${selectedCase.id}`}
              bars={replay.visibleBars}
              isDark={isDark}
              colorScheme={colorScheme}
              swings={showScriptOverlays ? snap.swings : []}
              events={showScriptOverlays ? snap.events : []}
              keyLevels={keyLevels}
              rrBox={showScriptOverlays ? snap.activeRRBox : null}
              openPosition={replay.position}
              closedTrades={replay.caseTrades}
              showSmcOverlays={showScriptOverlays}
              showDrawingToolbar={true}
              maskDates={!replay.finished}
              warmupCount={selectedCase.warmupCount}
              heightClass="h-[390px] sm:h-[470px]"
            />

            {/* Fluid Action Deck (Desktop Hotkeys + Mobile Big Thumb Buttons) */}
            <div className="rounded-2xl border border-slate-200/90 bg-white p-3 dark:border-slate-800 dark:bg-[#131a26]">
              {/* Active Position Status Strip */}
              {replay.position && (
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-3 py-2 font-mono text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded px-1.5 py-0.5 text-[11px] font-bold text-white ${
                        replay.position.direction === 'long' ? 'bg-emerald-600' : 'bg-rose-600'
                      }`}
                    >
                      {replay.position.direction === 'long' ? '持有多单' : '持有空单'}
                    </span>
                    <span>入场 {fmtUsd(replay.position.entryPrice)}</span>
                    <span className="text-rose-500">
                      止损 {fmtUsd(replay.position.currentStop)}
                    </span>
                    <span className="text-slate-400">
                      现价 {fmtUsd(snap.latestBar.close)}
                    </span>
                  </div>
                  <div
                    className={`font-extrabold ${
                      replay.unrealized.rMultiple >= 0 ? 'text-emerald-500' : 'text-rose-500'
                    }`}
                  >
                    浮盈 {fmtR(replay.unrealized.rMultiple)} ({fmtUsd(replay.unrealized.pnlUsd, 0)})
                  </div>
                </div>
              )}

              {/* Primary Buttons */}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <button
                  type="button"
                  disabled={replay.finished}
                  onClick={() => replay.stepForward(1)}
                  className="col-span-2 inline-flex items-center justify-center gap-2 rounded-xl bg-cyan-600 px-4 py-3 text-sm font-extrabold text-white shadow-sm transition hover:bg-cyan-500 active:scale-[0.99] disabled:opacity-40 sm:col-span-1"
                >
                  <StepForward className="h-4.5 w-4.5" />
                  <span>{replay.position ? '持有 · 下一天' : '下一天 →'}</span>
                </button>

                {!replay.position ? (
                  <>
                    <button
                      type="button"
                      disabled={replay.finished}
                      onClick={() => replay.openTrade('long')}
                      className="inline-flex flex-col items-center justify-center rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-emerald-700 transition hover:bg-emerald-500/25 disabled:opacity-40 dark:text-emerald-300"
                    >
                      <span className="inline-flex items-center gap-1 text-xs font-extrabold">
                        <TrendingUp className="h-4 w-4" /> 右侧做多 (L)
                      </span>
                      <span className="font-mono text-[10px] opacity-80">
                        止损 {fmtUsd(snap.suggestedLong.stopLoss)} · R:R {snap.suggestedLong.rr}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={replay.finished}
                      onClick={() => replay.openTrade('short')}
                      className="inline-flex flex-col items-center justify-center rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-rose-700 transition hover:bg-rose-500/25 disabled:opacity-40 dark:text-rose-300"
                    >
                      <span className="inline-flex items-center gap-1 text-xs font-extrabold">
                        <TrendingDown className="h-4 w-4" /> 右侧做空 (S)
                      </span>
                      <span className="font-mono text-[10px] opacity-80">
                        止损 {fmtUsd(snap.suggestedShort.stopLoss)} · R:R {snap.suggestedShort.rr}
                      </span>
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={!canMoveBreakeven || replay.finished}
                      onClick={replay.moveStopToBreakeven}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-2.5 text-xs font-extrabold text-amber-700 transition hover:bg-amber-500/25 disabled:opacity-40 dark:text-amber-300"
                    >
                      <Shield className="h-4 w-4" />
                      <span>
                        {replay.position.movedToBreakeven ? '已设保本保护' : '移止损至保本'}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={replay.finished}
                      onClick={replay.closeTradeManual}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-600 px-3 py-2.5 text-xs font-extrabold text-white transition hover:bg-rose-500 disabled:opacity-40"
                    >
                      <span>立即平仓结算 (C)</span>
                    </button>
                  </>
                )}

                {/* Secondary Playback Controls */}
                <div className="col-span-2 flex items-center justify-between gap-1.5 sm:col-span-1">
                  <button
                    type="button"
                    disabled={replay.finished}
                    onClick={() => replay.stepForward(5)}
                    title="快进 5 天（触及止损自动暂停）"
                    className="flex flex-1 items-center justify-center gap-1 rounded-xl border border-slate-200 bg-slate-50 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <FastForward className="h-3.5 w-3.5" />
                    <span>+5天</span>
                  </button>
                  <button
                    type="button"
                    disabled={replay.finished}
                    onClick={() =>
                      replay.setAutoPlaySpeed(
                        replay.autoPlaySpeed === 0 ? 1 : replay.autoPlaySpeed === 1 ? 2 : 0
                      )
                    }
                    title="自动播放 / 变速 / 暂停"
                    className={`flex flex-1 items-center justify-center gap-1 rounded-xl border py-2.5 text-xs font-semibold transition ${
                      replay.autoPlaySpeed > 0
                        ? 'border-cyan-500 bg-cyan-500/15 text-cyan-600 dark:text-cyan-300'
                        : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                    }`}
                  >
                    {replay.autoPlaySpeed > 0 ? (
                      <>
                        <Pause className="h-3.5 w-3.5" />
                        <span>{replay.autoPlaySpeed}x</span>
                      </>
                    ) : (
                      <>
                        <Play className="h-3.5 w-3.5" />
                        <span>播放</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Footer Shortcuts & End Early */}
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400">
                <span>
                  快捷键: <kbd className="rounded bg-slate-200 px-1 dark:bg-slate-800">Space / →</kbd>{' '}
                  下一天 · <kbd className="rounded bg-slate-200 px-1 dark:bg-slate-800">L</kbd> 做多 ·{' '}
                  <kbd className="rounded bg-slate-200 px-1 dark:bg-slate-800">S</kbd> 做空 ·{' '}
                  <kbd className="rounded bg-slate-200 px-1 dark:bg-slate-800">C</kbd> 平仓（每笔自动以损定仓 2%=1R）
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={replay.restartCase}
                    className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                  >
                    <RotateCcw className="h-3 w-3" /> 重置
                  </button>
                  <button
                    type="button"
                    onClick={() => (replay.finished ? setShowDebrief(true) : replay.finishNow())}
                    className="inline-flex items-center gap-1 font-semibold text-cyan-600 hover:underline dark:text-cyan-400"
                  >
                    <Flag className="h-3 w-3" />
                    <span>{replay.finished ? '查看复盘报告' : '提前结算并揭晓'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Right Panel: Live Coach Radar & Diagnostic Feed */}
          <div className="space-y-3 xl:col-span-4">
            {/* Current Day Coach Panel */}
            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 dark:border-slate-800 dark:bg-[#131a26]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-900 dark:text-white">
                  当期盘面结构教练
                </span>
                {showScriptOverlays ? (
                  <SignalBadge label={snap.signalLabel} tone={snap.signalTone} />
                ) : (
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500 dark:bg-slate-800">
                    盲判中（提示已隐藏）
                  </span>
                )}
              </div>

              {showScriptOverlays ? (
                <div className="mt-2.5 space-y-2.5">
                  <div className="rounded-xl bg-slate-50 p-2.5 text-xs dark:bg-[#0d131f]">
                    <div className="font-bold text-slate-900 dark:text-white">
                      {snap.coachHeadline}
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                      {snap.coachDetail}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2 font-mono text-[11px]">
                    <div className="rounded-lg bg-slate-50 p-2 dark:bg-[#0d131f]">
                      <div className="text-[10px] text-slate-400">日线均线</div>
                      <div className="font-semibold text-slate-800 dark:text-slate-200">
                        MA20 {fmtUsd(snap.ma20)}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        MA50 {fmtUsd(snap.ma50)}
                      </div>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-2 dark:bg-[#0d131f]">
                      <div className="text-[10px] text-slate-400">量能与乖离</div>
                      <div className="font-semibold text-slate-800 dark:text-slate-200">
                        量比 {snap.volumeRatio.toFixed(2)}x
                      </div>
                      <div className="text-[10px] text-slate-500">
                        乖离 {snap.bias20Atr >= 0 ? '+' : ''}
                        {snap.bias20Atr.toFixed(1)} ATR
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="mt-2.5 rounded-xl border border-dashed border-slate-200 p-3 text-xs leading-relaxed text-slate-500 dark:border-slate-700 dark:text-slate-400">
                  {replay.mode === 'manual_draw'
                    ? '当前处于「手动画线验真」模式：请先用图表上方工具栏画出你认出的前高压力/前低颈线并下单，随时可点「核对脚本 LH/LL」验证眼力！'
                    : '当前处于「纯盲测冲榜」模式：所有脚本标签与教练提示均已关闭，你的每笔交易都会计入「期望值实验室」长期统计。'}
                </div>
              )}
            </div>

            {/* Real-time Decision Feedback Feed */}
            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 dark:border-slate-800 dark:bg-[#131a26]">
              <div className="mb-2.5 flex items-center justify-between">
                <span className="text-xs font-bold text-slate-900 dark:text-white">
                  实时操作诊断与陷阱复盘流
                </span>
                <span className="font-mono text-[10px] text-slate-400">
                  本局已平 {replay.caseTrades.length} 笔
                </span>
              </div>

              <div className="max-h-[340px] space-y-2 overflow-y-auto pr-1">
                {replay.coachLogs.map((log) => {
                  const boxTone =
                    log.tone === 'good'
                      ? 'border-emerald-500/30 bg-emerald-500/10'
                      : log.tone === 'warn'
                        ? 'border-amber-500/30 bg-amber-500/10'
                        : log.tone === 'danger'
                          ? 'border-rose-500/35 bg-rose-500/10'
                          : 'border-slate-200/80 bg-slate-50 dark:border-slate-800 dark:bg-[#0d131f]';

                  return (
                    <div
                      key={log.id}
                      className={`rounded-xl border p-2.5 text-[11px] ${boxTone}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-900 dark:text-white">
                          {log.title}
                        </span>
                        <span className="shrink-0 font-mono text-[10px] text-slate-400">
                          Day +{log.step}
                        </span>
                      </div>
                      <p className="mt-1 leading-relaxed text-slate-600 dark:text-slate-300">
                        {log.message}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Post-Match Debrief Modal */}
      <DebriefModal
        open={showDebrief}
        currentCase={selectedCase}
        equity={replay.equity}
        trades={replay.caseTrades}
        discipline={replay.finalDiscipline}
        onClose={() => setShowDebrief(false)}
        onRestart={() => {
          setShowDebrief(false);
          replay.restartCase();
        }}
        onNextCase={handleNextCase}
      />
    </div>
  );
};
