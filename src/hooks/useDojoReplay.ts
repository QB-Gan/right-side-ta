import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CausalSnapshot,
  DEFAULT_TA_CONFIG,
  evaluateCausalSlice,
} from '../engine/causalTa';
import {
  buildStepCoachAlert,
  computeFinalDisciplineScore,
  evaluateEntryDecision,
  evaluateExitOutcome,
} from '../engine/coachEvaluator';
import {
  ClosedTrade,
  CoachLogItem,
  DojoMode,
  DojoPersistedStats,
  HistoricalCase,
  OpenPosition,
  StopTriggerMode,
} from '../types/dojo';
import { TaConfigSnapshot, TickerHistoryFile } from '../types/market';

const STATS_STORAGE_KEY = 'right-side-ta-dojo-stats-v1';
const INITIAL_CAPITAL = 10000;
const RISK_PCT = 0.02;

function loadStats(): DojoPersistedStats {
  if (typeof window === 'undefined') {
    return { completedCases: {}, allTrades: [] };
  }
  try {
    const raw = window.localStorage.getItem(STATS_STORAGE_KEY);
    if (!raw) return { completedCases: {}, allTrades: [] };
    const parsed = JSON.parse(raw) as DojoPersistedStats;
    return {
      completedCases: parsed.completedCases ?? {},
      allTrades: Array.isArray(parsed.allTrades) ? parsed.allTrades : [],
    };
  } catch {
    return { completedCases: {}, allTrades: [] };
  }
}

function saveStats(stats: DojoPersistedStats) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STATS_STORAGE_KEY, JSON.stringify(stats));
  } catch {
    // ignore storage quota errors
  }
}

export function createRandomBlindCase(histories: TickerHistoryFile[]): HistoricalCase | null {
  const valid = histories.filter((h) => h.daily.length >= 340);
  if (valid.length === 0) return null;
  const pick = valid[Math.floor(Math.random() * valid.length)];
  const warmup = 220;
  const playDays = 65;
  const maxStart = pick.daily.length - playDays - 1;
  const minStart = warmup;
  if (maxStart <= minStart) return null;
  const startIdx = minStart + Math.floor(Math.random() * (maxStart - minStart));
  const slice = pick.daily.slice(startIdx - warmup, startIdx + playDays);
  const startBar = slice[warmup];
  const endBar = slice[slice.length - 1];
  const id = `random-${pick.id}-${startBar.date}`;

  return {
    id,
    code: 'BLIND',
    blindTitle: '无限盲测 · 随机历史切片',
    blindSubtitle: '已隐藏真实标的与年份，仅展示截至当日的因果走势，检验真实盘感。',
    revealTitle: `${pick.name} (${pick.symbol}) · ${startBar.date} 至 ${endBar.date}`,
    category: 'short_classic',
    difficulty: '进阶',
    symbol: pick.symbol,
    tickerName: pick.name,
    startDate: startBar.date,
    endDate: endBar.date,
    warmupCount: warmup,
    playDays,
    macroBackdrop: `真实历史区间 ${startBar.date} ~ ${endBar.date}，可结合当时日线均线排列与高低点台阶复盘顺势质量。`,
    teachingTakeaway:
      '随机盲测最能暴露真实习惯：观察你是否在无序震荡里频繁手痒，以及在趋势波段里能否做到亏 1R、赚 2R+。',
    relatedLessonId: 'lesson-4',
    bars: slice,
  };
}

export function useDojoReplay(
  activeCase: HistoricalCase | null,
  config: TaConfigSnapshot = DEFAULT_TA_CONFIG
) {
  const [mode, setMode] = useState<DojoMode>('coach');
  const [stopMode, setStopMode] = useState<StopTriggerMode>('intraday');
  const [revealManualScript, setRevealManualScript] = useState(false);

  const [step, setStep] = useState(0);
  const [equity, setEquity] = useState(INITIAL_CAPITAL);
  const [disciplineRaw, setDisciplineRaw] = useState(75);
  const [position, setPosition] = useState<OpenPosition | null>(null);
  const [caseTrades, setCaseTrades] = useState<ClosedTrade[]>([]);
  const [coachLogs, setCoachLogs] = useState<CoachLogItem[]>([]);
  const [finished, setFinished] = useState(false);
  const [autoPlaySpeed, setAutoPlaySpeed] = useState<0 | 1 | 2>(0);
  const [persistedStats, setPersistedStats] = useState<DojoPersistedStats>(loadStats);

  // Refs for synchronous multi-day step & interval access
  const stateRef = useRef({
    step,
    equity,
    disciplineRaw,
    position,
    caseTrades,
    finished,
    stopMode,
    mode,
  });
  stateRef.current = {
    step,
    equity,
    disciplineRaw,
    position,
    caseTrades,
    finished,
    stopMode,
    mode,
  };

  // Reset when switching cases
  useEffect(() => {
    setStep(0);
    setEquity(INITIAL_CAPITAL);
    setDisciplineRaw(75);
    setPosition(null);
    setCaseTrades([]);
    setFinished(false);
    setAutoPlaySpeed(0);
    setRevealManualScript(false);
    if (activeCase) {
      setCoachLogs([
        {
          id: `init-${activeCase.id}`,
          step: 0,
          date: activeCase.bars[activeCase.warmupCount]?.date ?? '',
          tone: 'info',
          title: `🎬 ${activeCase.blindTitle} 开始`,
          message:
            '当前已隔离全部未来 K 线（含 220 日历史预热均线）。请先观察大结构与均线排列，按空格 / → 推进下一天，或在合适位置演练做多/做空。',
        },
      ]);
    } else {
      setCoachLogs([]);
    }
  }, [activeCase]);

  const maxStep = activeCase ? Math.max(0, activeCase.bars.length - activeCase.warmupCount - 1) : 0;

  // STRICT PHYSICAL ISOLATION: only slice up to warmupCount + step!
  const visibleBars = useMemo(() => {
    if (!activeCase) return [];
    const endExclusive = Math.min(activeCase.bars.length, activeCase.warmupCount + step + 1);
    return activeCase.bars.slice(0, endExclusive);
  }, [activeCase, step]);

  const causalSnapshot: CausalSnapshot | null = useMemo(() => {
    if (visibleBars.length < 30) return null;
    return evaluateCausalSlice(visibleBars, config);
  }, [visibleBars, config]);

  const recordPersistedTrade = useCallback((trade: ClosedTrade) => {
    setPersistedStats((prev) => {
      const next: DojoPersistedStats = {
        ...prev,
        allTrades: [...prev.allTrades, trade].slice(-300),
      };
      saveStats(next);
      return next;
    });
  }, []);

  const recordCaseCompletion = useCallback(
    (c: HistoricalCase, finalDisc: number, totalR: number) => {
      setPersistedStats((prev) => {
        const old = prev.completedCases[c.id];
        const next: DojoPersistedStats = {
          ...prev,
          completedCases: {
            ...prev.completedCases,
            [c.id]: {
              bestDiscipline: old ? Math.max(old.bestDiscipline, finalDisc) : finalDisc,
              lastR: Math.round(totalR * 100) / 100,
              attempts: (old?.attempts ?? 0) + 1,
              lastPlayedAt: new Date().toISOString(),
            },
          },
        };
        saveStats(next);
        return next;
      });
    },
    []
  );

  const openTrade = useCallback(
    (direction: 'long' | 'short', customStop?: number) => {
      if (!activeCase || !causalSnapshot || stateRef.current.position || stateRef.current.finished) {
        return;
      }
      const setup =
        direction === 'short' ? causalSnapshot.suggestedShort : causalSnapshot.suggestedLong;
      const entryPrice = causalSnapshot.latestBar.close;
      let stopLoss = customStop ?? setup.stopLoss;
      if (direction === 'short' && stopLoss <= entryPrice) {
        stopLoss = setup.stopLoss;
      }
      if (direction === 'long' && stopLoss >= entryPrice) {
        stopLoss = setup.stopLoss;
      }

      const riskPerShare = Math.max(Math.abs(entryPrice - stopLoss), 0.01);
      const riskUsd = stateRef.current.equity * RISK_PCT;
      const shares = riskUsd / riskPerShare;
      const targetRR = config.signals.default_target_rr || 2.2;
      const targetPrice =
        direction === 'short'
          ? Math.max(0.01, entryPrice - riskPerShare * targetRR)
          : entryPrice + riskPerShare * targetRR;

      const evalRes = evaluateEntryDecision(direction, causalSnapshot, stopLoss);
      const newPos: OpenPosition = {
        id: `pos-${Date.now()}`,
        direction,
        entryIndex: causalSnapshot.barIndex,
        entryDate: causalSnapshot.latestBar.date,
        entryPrice,
        initialStop: stopLoss,
        currentStop: stopLoss,
        targetPrice: Math.round(targetPrice * 100) / 100,
        shares,
        riskUsd,
        entryStyle: evalRes.bucket,
        entrySignalState: causalSnapshot.signalState,
        entryTrend: causalSnapshot.dailyTrend,
        plannedRR: Math.round((Math.abs(targetPrice - entryPrice) / riskPerShare) * 100) / 100,
        movedToBreakeven: false,
      };

      setPosition(newPos);
      setDisciplineRaw((d) => Math.max(0, Math.min(100, d + evalRes.disciplineDelta)));
      setCoachLogs((logs) => [
        {
          id: `open-${stateRef.current.step}-${Date.now()}`,
          step: stateRef.current.step,
          date: causalSnapshot.latestBar.date,
          tone: evalRes.tone,
          title: evalRes.title,
          message: evalRes.message,
        },
        ...logs,
      ]);
    },
    [activeCase, causalSnapshot]
  );

  const moveStopToBreakeven = useCallback(() => {
    const pos = stateRef.current.position;
    if (!pos || !causalSnapshot) return;
    const price = causalSnapshot.latestBar.close;
    const inProfit =
      pos.direction === 'long' ? price > pos.entryPrice * 1.003 : price < pos.entryPrice * 0.997;
    if (!inProfit) return;

    // Also allow trailing to latest confirmed swing if even tighter than breakeven
    let newStop = pos.entryPrice;
    if (pos.direction === 'short' && causalSnapshot.keyLevels.recentLH) {
      const swingStop = causalSnapshot.keyLevels.recentLH + causalSnapshot.atr14 * 0.25;
      if (swingStop < pos.entryPrice && swingStop > price) {
        newStop = Math.round(swingStop * 100) / 100;
      }
    } else if (pos.direction === 'long' && causalSnapshot.keyLevels.recentHL) {
      const swingStop = causalSnapshot.keyLevels.recentHL - causalSnapshot.atr14 * 0.25;
      if (swingStop > pos.entryPrice && swingStop < price) {
        newStop = Math.round(swingStop * 100) / 100;
      }
    }

    // Never loosen stop or allow repeated +5 discipline farming on unchanged stop!
    const isTightening =
      pos.direction === 'short' ? newStop < pos.currentStop - 0.005 : newStop > pos.currentStop + 0.005;
    if (pos.movedToBreakeven && !isTightening) return;
    const grantBonus = !pos.movedToBreakeven;

    setPosition({
      ...pos,
      currentStop: newStop,
      movedToBreakeven: true,
    });
    if (grantBonus) {
      setDisciplineRaw((d) => Math.min(100, d + 5));
    }
    setCoachLogs((logs) => [
      {
        id: `be-${stateRef.current.step}-${Date.now()}`,
        step: stateRef.current.step,
        date: causalSnapshot.latestBar.date,
        tone: 'good',
        title: `🛡️ 已移动止损至 $${newStop.toFixed(2)}`,
        message: grantBonus
          ? '成功锁定保本/浮盈护城河（纪律 +5），接下来让趋势自然走出完整波段！'
          : '已进一步收紧跟踪止损，保护既得浮盈。',
      },
      ...logs,
    ]);
  }, [causalSnapshot]);

  const closeTradeManual = useCallback(() => {
    const pos = stateRef.current.position;
    if (!activeCase || !pos || !causalSnapshot) return;
    const exitPrice = causalSnapshot.latestBar.close;
    const outcome = evaluateExitOutcome(pos, exitPrice, 'manual_close', causalSnapshot);

    const closed: ClosedTrade = {
      id: pos.id,
      caseId: activeCase.id,
      direction: pos.direction,
      entryIndex: pos.entryIndex,
      entryDate: pos.entryDate,
      entryPrice: pos.entryPrice,
      exitIndex: causalSnapshot.barIndex,
      exitDate: causalSnapshot.latestBar.date,
      exitPrice,
      initialStop: pos.initialStop,
      exitReason: 'manual_close',
      pnlUsd: outcome.pnlUsd,
      rMultiple: outcome.rMultiple,
      entryStyle: pos.entryStyle,
      disciplineDelta: outcome.disciplineDelta,
      verdict: outcome.verdict,
    };

    setPosition(null);
    setEquity((eq) => Math.round((eq + outcome.pnlUsd) * 100) / 100);
    setDisciplineRaw((d) => Math.max(0, Math.min(100, d + outcome.disciplineDelta)));
    setCaseTrades((t) => [...t, closed]);
    recordPersistedTrade(closed);
    setCoachLogs((logs) => [
      {
        id: `close-${stateRef.current.step}-${Date.now()}`,
        step: stateRef.current.step,
        date: causalSnapshot.latestBar.date,
        tone: outcome.tone,
        title: `📤 平仓结算 (${outcome.rMultiple >= 0 ? '+' : ''}${outcome.rMultiple.toFixed(2)}R)`,
        message: outcome.verdict,
      },
      ...logs,
    ]);
  }, [activeCase, causalSnapshot, recordPersistedTrade]);

  const stepForward = useCallback(
    (days = 1) => {
      if (!activeCase || stateRef.current.finished) return;

      let curStep = stateRef.current.step;
      let curPos = stateRef.current.position;
      let curEquity = stateRef.current.equity;
      let curDisc = stateRef.current.disciplineRaw;
      const newTrades: ClosedTrade[] = [];
      const newLogs: CoachLogItem[] = [];
      let shouldStopAuto = false;

      for (let k = 0; k < days; k++) {
        if (curStep >= maxStep) break;
        curStep += 1;
        const endExclusive = activeCase.warmupCount + curStep + 1;
        const nextSlice = activeCase.bars.slice(0, endExclusive);
        const bar = nextSlice[nextSlice.length - 1];
        const snap = evaluateCausalSlice(nextSlice, config);

        // Check Stop-Loss trigger on new bar!
        if (curPos) {
          let stopped = false;
          let fillPrice = curPos.currentStop;

          if (stateRef.current.stopMode === 'intraday') {
            if (curPos.direction === 'short') {
              if (bar.open >= curPos.currentStop) {
                stopped = true;
                fillPrice = bar.open; // Realistic overnight gap slippage!
              } else if (bar.high >= curPos.currentStop) {
                stopped = true;
                fillPrice = curPos.currentStop;
              }
            } else {
              if (bar.open <= curPos.currentStop) {
                stopped = true;
                fillPrice = bar.open;
              } else if (bar.low <= curPos.currentStop) {
                stopped = true;
                fillPrice = curPos.currentStop;
              }
            }
          } else {
            // Close-only stop
            if (
              (curPos.direction === 'short' && bar.close >= curPos.currentStop) ||
              (curPos.direction === 'long' && bar.close <= curPos.currentStop)
            ) {
              stopped = true;
              fillPrice = bar.close;
            }
          }

          if (stopped) {
            const outcome = evaluateExitOutcome(curPos, fillPrice, 'stop_loss', snap);
            const closed: ClosedTrade = {
              id: curPos.id,
              caseId: activeCase.id,
              direction: curPos.direction,
              entryIndex: curPos.entryIndex,
              entryDate: curPos.entryDate,
              entryPrice: curPos.entryPrice,
              exitIndex: snap.barIndex,
              exitDate: bar.date,
              exitPrice: Math.round(fillPrice * 100) / 100,
              initialStop: curPos.initialStop,
              exitReason: 'stop_loss',
              pnlUsd: outcome.pnlUsd,
              rMultiple: outcome.rMultiple,
              entryStyle: curPos.entryStyle,
              disciplineDelta: outcome.disciplineDelta,
              verdict: outcome.verdict,
            };
            curPos = null;
            curEquity = Math.round((curEquity + outcome.pnlUsd) * 100) / 100;
            curDisc = Math.max(0, Math.min(100, curDisc + outcome.disciplineDelta));
            newTrades.push(closed);
            recordPersistedTrade(closed);
            newLogs.push({
              id: `sl-${curStep}-${Date.now()}`,
              step: curStep,
              date: bar.date,
              tone: outcome.tone,
              title: `🛑 触发止损 @ $${closed.exitPrice.toFixed(2)} (${outcome.rMultiple.toFixed(2)}R)`,
              message: outcome.verdict,
            });
            shouldStopAuto = true;
            break; // Stop fast-forward immediately so user sees stop-out!
          }

          // Alert when planned R:R target is reached while holding
          const hitTarget =
            (curPos.direction === 'short' && bar.low <= curPos.targetPrice) ||
            (curPos.direction === 'long' && bar.high >= curPos.targetPrice);
          if (hitTarget) {
            newLogs.push({
              id: `tp-hit-${curStep}-${Date.now()}`,
              step: curStep,
              date: bar.date,
              tone: 'good',
              title: `🎯 触及计划目标价 $${curPos.targetPrice.toFixed(2)} (${curPos.plannedRR.toFixed(1)}R)`,
              message: '已达到预设盈亏比目标！可选择分批落袋（平仓）或收紧移动止损博取主升/主跌延续。',
            });
          }
        }

        // Coach alert (only in coach mode, or when holding a position)
        if (stateRef.current.mode === 'coach' || curPos) {
          const alert = buildStepCoachAlert(curStep, snap, curPos);
          if (alert) newLogs.push(alert);
        }

        // Check end of case
        if (curStep >= maxStep) {
          if (curPos) {
            const outcome = evaluateExitOutcome(curPos, bar.close, 'end_of_case', snap);
            const closed: ClosedTrade = {
              id: curPos.id,
              caseId: activeCase.id,
              direction: curPos.direction,
              entryIndex: curPos.entryIndex,
              entryDate: curPos.entryDate,
              entryPrice: curPos.entryPrice,
              exitIndex: snap.barIndex,
              exitDate: bar.date,
              exitPrice: bar.close,
              initialStop: curPos.initialStop,
              exitReason: 'end_of_case',
              pnlUsd: outcome.pnlUsd,
              rMultiple: outcome.rMultiple,
              entryStyle: curPos.entryStyle,
              disciplineDelta: outcome.disciplineDelta,
              verdict: outcome.verdict,
            };
            curPos = null;
            curEquity = Math.round((curEquity + outcome.pnlUsd) * 100) / 100;
            curDisc = Math.max(0, Math.min(100, curDisc + outcome.disciplineDelta));
            newTrades.push(closed);
            recordPersistedTrade(closed);
          }

          const allCaseTrades = [...stateRef.current.caseTrades, ...newTrades];
          const finalEval = computeFinalDisciplineScore(curDisc, allCaseTrades, activeCase);
          const totalR = allCaseTrades.reduce((acc, t) => acc + t.rMultiple, 0);
          recordCaseCompletion(activeCase, finalEval.score, totalR);
          setFinished(true);
          shouldStopAuto = true;
          break;
        }
      }

      setStep(curStep);
      setPosition(curPos);
      setEquity(curEquity);
      setDisciplineRaw(curDisc);
      if (newTrades.length > 0) {
        setCaseTrades((prev) => [...prev, ...newTrades]);
      }
      if (newLogs.length > 0) {
        setCoachLogs((prev) => [...newLogs.reverse(), ...prev].slice(0, 40));
      }
      if (shouldStopAuto) {
        setAutoPlaySpeed(0);
      }
    },
    [activeCase, config, maxStep, recordCaseCompletion, recordPersistedTrade]
  );

  // Finish early (for immediate debrief if desired)
  const finishNow = useCallback(() => {
    if (!activeCase || !causalSnapshot || stateRef.current.finished) return;
    let curPos = stateRef.current.position;
    let curEquity = stateRef.current.equity;
    let curDisc = stateRef.current.disciplineRaw;
    const extra: ClosedTrade[] = [];

    if (curPos) {
      const outcome = evaluateExitOutcome(
        curPos,
        causalSnapshot.latestBar.close,
        'end_of_case',
        causalSnapshot
      );
      const closed: ClosedTrade = {
        id: curPos.id,
        caseId: activeCase.id,
        direction: curPos.direction,
        entryIndex: curPos.entryIndex,
        entryDate: curPos.entryDate,
        entryPrice: curPos.entryPrice,
        exitIndex: causalSnapshot.barIndex,
        exitDate: causalSnapshot.latestBar.date,
        exitPrice: causalSnapshot.latestBar.close,
        initialStop: curPos.initialStop,
        exitReason: 'end_of_case',
        pnlUsd: outcome.pnlUsd,
        rMultiple: outcome.rMultiple,
        entryStyle: curPos.entryStyle,
        disciplineDelta: outcome.disciplineDelta,
        verdict: outcome.verdict,
      };
      curPos = null;
      curEquity = Math.round((curEquity + outcome.pnlUsd) * 100) / 100;
      curDisc = Math.max(0, Math.min(100, curDisc + outcome.disciplineDelta));
      extra.push(closed);
      recordPersistedTrade(closed);
    }

    const allCaseTrades = [...stateRef.current.caseTrades, ...extra];
    const finalEval = computeFinalDisciplineScore(curDisc, allCaseTrades, activeCase);
    const totalR = allCaseTrades.reduce((acc, t) => acc + t.rMultiple, 0);
    recordCaseCompletion(activeCase, finalEval.score, totalR);

    setPosition(null);
    setEquity(curEquity);
    setDisciplineRaw(curDisc);
    if (extra.length > 0) setCaseTrades(allCaseTrades);
    setFinished(true);
    setAutoPlaySpeed(0);
  }, [activeCase, causalSnapshot, recordCaseCompletion, recordPersistedTrade]);

  const restartCase = useCallback(() => {
    setStep(0);
    setEquity(INITIAL_CAPITAL);
    setDisciplineRaw(75);
    setPosition(null);
    setCaseTrades([]);
    setFinished(false);
    setAutoPlaySpeed(0);
    setRevealManualScript(false);
    if (activeCase) {
      setCoachLogs([
        {
          id: `restart-${Date.now()}`,
          step: 0,
          date: activeCase.bars[activeCase.warmupCount]?.date ?? '',
          tone: 'info',
          title: `🔄 已重置 ${activeCase.blindTitle}`,
          message: '重新开始盲测推演！',
        },
      ]);
    }
  }, [activeCase]);

  const clearAllStats = useCallback(() => {
    const empty: DojoPersistedStats = { completedCases: {}, allTrades: [] };
    setPersistedStats(empty);
    saveStats(empty);
  }, []);

  // Auto-play timer
  useEffect(() => {
    if (autoPlaySpeed === 0 || finished) return;
    const ms = autoPlaySpeed === 2 ? 420 : 900;
    const id = window.setInterval(() => {
      stepForward(1);
    }, ms);
    return () => window.clearInterval(id);
  }, [autoPlaySpeed, finished, stepForward]);

  // Unrealized PnL & R
  const unrealized = useMemo(() => {
    if (!position || !causalSnapshot) return { pnlUsd: 0, rMultiple: 0 };
    const price = causalSnapshot.latestBar.close;
    const diff =
      position.direction === 'long' ? price - position.entryPrice : position.entryPrice - price;
    const riskPerShare = Math.max(Math.abs(position.entryPrice - position.initialStop), 0.01);
    return {
      pnlUsd: Math.round(diff * position.shares * 100) / 100,
      rMultiple: Math.round((diff / riskPerShare) * 100) / 100,
    };
  }, [position, causalSnapshot]);

  const finalDiscipline = useMemo(() => {
    if (!activeCase) return { score: disciplineRaw, grade: 'B', summary: '' };
    return computeFinalDisciplineScore(disciplineRaw, caseTrades, activeCase);
  }, [activeCase, caseTrades, disciplineRaw]);

  return {
    mode,
    setMode,
    stopMode,
    setStopMode,
    revealManualScript,
    setRevealManualScript,
    step,
    maxStep,
    visibleBars,
    causalSnapshot,
    equity,
    unrealized,
    position,
    caseTrades,
    coachLogs,
    finished,
    finalDiscipline,
    autoPlaySpeed,
    setAutoPlaySpeed,
    persistedStats,
    stepForward,
    openTrade,
    moveStopToBreakeven,
    closeTradeManual,
    finishNow,
    restartCase,
    clearAllStats,
  };
}
