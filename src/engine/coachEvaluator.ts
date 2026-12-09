import {
  ClosedTrade,
  CoachLogItem,
  EntryStyleBucket,
  HistoricalCase,
  OpenPosition,
} from '../types/dojo';
import { CausalSnapshot } from './causalTa';

export interface EntryEvaluation {
  bucket: EntryStyleBucket;
  disciplineDelta: number;
  tone: CoachLogItem['tone'];
  title: string;
  message: string;
}

export function evaluateEntryDecision(
  direction: 'long' | 'short',
  snap: CausalSnapshot,
  stopPrice: number
): EntryEvaluation {
  const { signalState, dailyTrend, keyLevels } = snap;

  // 1. Conservative right-side confirmed entry
  if (
    (direction === 'short' && signalState === 'STRONG_SHORT_SIGNAL') ||
    (direction === 'long' && signalState === 'STRONG_LONG_SIGNAL')
  ) {
    return {
      bucket: 'conservative_right',
      disciplineDelta: 15,
      tone: 'good',
      title: `✅ 标准稳健右侧${direction === 'short' ? '做空' : '做多'}`,
      message: `方向顺应${snap.dailyTrendLabel}，已出现破位/量价确认，止损设于 $${stopPrice.toFixed(
        2
      )}。接下来只需按计划持有，走出顺势波段后适时移动止损。`,
    };
  }

  // 2. Aggressive trend-aligned probe entry
  if (
    (direction === 'short' &&
      (signalState === 'AGGRESSIVE_SHORT_WATCH' || dailyTrend === 'bear')) ||
    (direction === 'long' &&
      (signalState === 'AGGRESSIVE_LONG_WATCH' || dailyTrend === 'bull'))
  ) {
    const overWarn =
      signalState === 'TREND_OVEREXTENDED'
        ? '注意当前乖离偏大，追单止损空间偏宽，'
        : '';
    const necklineText =
      direction === 'short' && keyLevels.necklineShort
        ? `尚未跌破前低 $${keyLevels.necklineShort} 确认，若后续放量突破前高须果断止损！`
        : direction === 'long' && keyLevels.necklineLong
          ? `尚未放量突破前高 $${keyLevels.necklineLong}，若跌破前低支撑须果断离场！`
          : '属于顺大势提前试仓，请严守止损。';

    return {
      bucket: 'aggressive_trend',
      disciplineDelta: signalState === 'TREND_OVEREXTENDED' ? -5 : 6,
      tone: 'warn',
      title: `⚡ 激进顺势试${direction === 'short' ? '空' : '多'}（高R:R / 待确认）`,
      message: `${overWarn}大方向顺应${snap.dailyTrendLabel}，止损 $${stopPrice.toFixed(
        2
      )} 紧贴结构位，盈亏比好看；但${necklineText}`,
    };
  }

  // 3. Chop / Neutral trading (overtrading)
  if (dailyTrend === 'chop') {
    return {
      bucket: 'counter_trend',
      disciplineDelta: -10,
      tone: 'warn',
      title: '⚠️ 震荡无序期强行开仓',
      message: `当前均线缠绕、缺乏明确 HH/HL 或 LH/LL 趋势骨架，在此开${
        direction === 'short' ? '空' : '多'
      }容易被上下扫止损。震荡期最佳操作是继续点「下一天」空仓等待。`,
    };
  }

  // 4. Strict violation: contrarian bottom-fishing or top-picking!
  const isKnife = direction === 'long' && dailyTrend === 'bear';
  return {
    bucket: 'counter_trend',
    disciplineDelta: -22,
    tone: 'danger',
    title: isKnife ? '🚫 违规左侧抄底（空头接飞刀）' : '🚫 违规左侧摸顶（逆多头做空）',
    message: isKnife
      ? `日线仍为空头结构（${snap.dailyTrendLabel}），尚未看到任何 CHoCH 见底转多信号！即使侥幸弹一天，这种逆势抄底习惯在单边熊市里极易重伤。`
      : `日线仍为多头上升趋势（${snap.dailyTrendLabel}），尚未跌破关键前低或转空！仅因涨得多就摸顶做空违背右侧铁律。`,
  };
}

export function evaluateExitOutcome(
  pos: OpenPosition,
  exitPrice: number,
  exitReason: ClosedTrade['exitReason'],
  snap: CausalSnapshot
): { rMultiple: number; pnlUsd: number; disciplineDelta: number; verdict: string; tone: CoachLogItem['tone'] } {
  const initialRiskPerShare = Math.max(Math.abs(pos.entryPrice - pos.initialStop), 0.01);
  const priceDiff =
    pos.direction === 'long' ? exitPrice - pos.entryPrice : pos.entryPrice - exitPrice;
  const rMultiple = Math.round((priceDiff / initialRiskPerShare) * 100) / 100;
  const pnlUsd = Math.round(priceDiff * pos.shares * 100) / 100;

  if (exitReason === 'stop_loss') {
    if (pos.movedToBreakeven && rMultiple >= -0.15) {
      return {
        rMultiple,
        pnlUsd,
        disciplineDelta: 10,
        tone: 'good',
        verdict: `移动止损保护生效（${rMultiple >= 0 ? '+' : ''}${rMultiple.toFixed(
          2
        )}R），完美锁住本金/利润出局！`,
      };
    }
    if (pos.entryStyle === 'aggressive_trend') {
      return {
        rMultiple,
        pnlUsd,
        disciplineDelta: 5,
        tone: 'warn',
        verdict: `触发止损（${rMultiple.toFixed(
          2
        )}R）— 遇到了假阻力/反转陷阱！但因为严守窄止损仅亏 1R 就出局，依然是合规的风控执行；若等稳健破位可避开这笔止损。`,
      };
    }
    if (pos.entryStyle === 'conservative_right') {
      return {
        rMultiple,
        pnlUsd,
        disciplineDelta: 6,
        tone: 'info',
        verdict: `右侧确认后遇到假突破/假破位触发止损（${rMultiple.toFixed(
          2
        )}R）。右侧不是 100% 胜率，按规则小亏 1R 离场正是系统的正常成本。`,
      };
    }
    return {
      rMultiple,
      pnlUsd,
      disciplineDelta: -8,
      tone: 'danger',
      verdict: `逆势/震荡期开仓被打止损（${rMultiple.toFixed(
        2
      )}R）！这就是不顺大势、不等结构确认的典型教训。`,
    };
  }

  // Manual close or end of case
  if (pos.entryStyle === 'counter_trend') {
    return {
      rMultiple,
      pnlUsd,
      disciplineDelta: rMultiple > 0 ? -6 : -5,
      tone: 'danger',
      verdict:
        rMultiple > 0
          ? `侥幸盈利 +${rMultiple.toFixed(
              2
            )}R，但属于逆势单（纪律扣分）！切忌把逆势赚钱当本事，单边行情一次就会吐光。`
          : `逆势单亏损 ${rMultiple.toFixed(2)}R 离场，请回归顺势右侧纪律。`,
    };
  }

  if (rMultiple >= 1.8) {
    return {
      rMultiple,
      pnlUsd,
      disciplineDelta: 14,
      tone: 'good',
      verdict: `漂亮！顺势拿住主波段，斩获 +${rMultiple.toFixed(
        2
      )}R，完美兑现「亏小钱、赚大波段」的右侧盈亏比优势！`,
    };
  }
  if (rMultiple > 0.3 && snap.dailyTrend === (pos.direction === 'long' ? 'bull' : 'bear')) {
    return {
      rMultiple,
      pnlUsd,
      disciplineDelta: 2,
      tone: 'info',
      verdict: `小盈 +${rMultiple.toFixed(
        2
      )}R 主动落袋。当前趋势尚未破坏，下次可尝试用「移止损到保本」继续让利润奔跑，避免卖飞主升/主跌浪。`,
    };
  }
  return {
    rMultiple,
    pnlUsd,
    disciplineDelta: 3,
    tone: 'info',
    verdict: `手动平仓结算（${rMultiple >= 0 ? '+' : ''}${rMultiple.toFixed(2)}R），纪律可控。`,
  };
}

export function buildStepCoachAlert(
  step: number,
  snap: CausalSnapshot,
  pos: OpenPosition | null
): CoachLogItem | null {
  const { latestBar, latestEvent, signalState } = snap;

  // If holding a position, only alert on high-value moments
  if (pos) {
    const risk = Math.max(Math.abs(pos.entryPrice - pos.initialStop), 0.01);
    const curR =
      (pos.direction === 'long'
        ? latestBar.close - pos.entryPrice
        : pos.entryPrice - latestBar.close) / risk;

    if (!pos.movedToBreakeven && curR >= 1.4) {
      return {
        id: `hint-be-${step}`,
        step,
        date: latestBar.date,
        tone: 'good',
        title: `🎯 浮盈已达 +${curR.toFixed(1)}R，建议移动止损！`,
        message: '趋势已经顺着你的方向走出安全垫，可点击「移止损至保本」把这笔单变成零风险单，安心让利润奔跑。',
      };
    }

    if (
      latestEvent &&
      latestEvent.index === snap.barIndex &&
      ((pos.direction === 'short' &&
        (latestEvent.kind === 'BOS_DOWN' || latestEvent.kind === 'CHOCH_DOWN')) ||
        (pos.direction === 'long' &&
          (latestEvent.kind === 'BOS_UP' || latestEvent.kind === 'CHOCH_UP')))
    ) {
      return {
        id: `hint-confirm-${step}`,
        step,
        date: latestBar.date,
        tone: 'good',
        title: `🔥 ${latestEvent.label} — 持仓得到右侧确认`,
        message: `${latestEvent.detail}。结构继续站在你这边，不要因为一点小盈利就急着跑！`,
      };
    }
    return null;
  }

  // Flat position: alert on fresh structure events or actionable setups (sparse, never spam!)
  if (latestEvent && latestEvent.index === snap.barIndex) {
    const tone: CoachLogItem['tone'] =
      latestEvent.kind === 'BEARISH_SWEEP' || latestEvent.kind === 'BULLISH_SWEEP'
        ? 'warn'
        : 'info';
    return {
      id: `evt-${step}`,
      step,
      date: latestBar.date,
      tone,
      title: `📌 触发结构事件：${latestEvent.label}`,
      message: `${latestEvent.detail}。${snap.coachDetail}`,
    };
  }

  if (
    step > 0 &&
    step % 6 === 0 &&
    (signalState === 'STRONG_SHORT_SIGNAL' ||
      signalState === 'STRONG_LONG_SIGNAL' ||
      signalState === 'AGGRESSIVE_SHORT_WATCH')
  ) {
    return {
      id: `watch-${step}`,
      step,
      date: latestBar.date,
      tone: signalState === 'AGGRESSIVE_SHORT_WATCH' ? 'warn' : 'info',
      title: snap.coachHeadline,
      message: snap.coachDetail,
    };
  }

  return null;
}

export function computeFinalDisciplineScore(
  baseScore: number,
  trades: ClosedTrade[],
  currentCase: HistoricalCase
): { score: number; grade: string; summary: string } {
  let score = baseScore;
  // Bonus for staying disciplined and flat in a chop/knife case
  if (currentCase.category === 'chop' && trades.length <= 1) {
    score = Math.max(score, 88);
  }
  if (
    currentCase.category === 'knife' &&
    trades.every((t) => t.direction !== 'long')
  ) {
    score = Math.min(100, score + 10);
  }
  score = Math.max(0, Math.min(100, Math.round(score)));

  let grade = 'B';
  let summary = '整体具备一定顺势意识，继续打磨入场耐心与移动止损。';
  if (score >= 90) {
    grade = 'S';
    summary = '顶级右侧纪律！顺势果断、止损机械、该空仓时管住了手。';
  } else if (score >= 78) {
    grade = 'A';
    summary = '执行稳健，懂得用结构止损保护本金，已跑赢绝大多数追涨杀跌的散户。';
  } else if (score >= 60) {
    grade = 'B';
    summary = '思路尚可，但存在过早试单或震荡期手痒现象，可对比稳健右侧触发线再复盘。';
  } else {
    grade = 'C';
    summary = '出现了明显的逆势抄底/摸顶或频繁乱做单！请先回看教程第 4、5 课再战一局。';
  }
  return { score, grade, summary };
}

export interface StyleBucketStats {
  bucket: EntryStyleBucket;
  label: string;
  count: number;
  winRate: number;
  avgR: number;
  totalR: number;
  avgWinR: number;
  avgLossR: number;
}

export function aggregateExpectancyByStyle(trades: ClosedTrade[]): StyleBucketStats[] {
  const defs: Array<{ bucket: EntryStyleBucket; label: string }> = [
    { bucket: 'conservative_right', label: '稳健右侧确认单' },
    { bucket: 'aggressive_trend', label: '激进顺势试错单' },
    { bucket: 'counter_trend', label: '违规逆势 / 震荡单' },
  ];

  return defs.map(({ bucket, label }) => {
    const list = trades.filter((t) => t.entryStyle === bucket);
    if (list.length === 0) {
      return {
        bucket,
        label,
        count: 0,
        winRate: 0,
        avgR: 0,
        totalR: 0,
        avgWinR: 0,
        avgLossR: 0,
      };
    }
    const wins = list.filter((t) => t.rMultiple > 0);
    const losses = list.filter((t) => t.rMultiple <= 0);
    const totalR = list.reduce((acc, t) => acc + t.rMultiple, 0);
    const avgWinR = wins.length
      ? wins.reduce((acc, t) => acc + t.rMultiple, 0) / wins.length
      : 0;
    const avgLossR = losses.length
      ? losses.reduce((acc, t) => acc + t.rMultiple, 0) / losses.length
      : 0;
    return {
      bucket,
      label,
      count: list.length,
      winRate: Math.round((wins.length / list.length) * 1000) / 10,
      avgR: Math.round((totalR / list.length) * 100) / 100,
      totalR: Math.round(totalR * 100) / 100,
      avgWinR: Math.round(avgWinR * 100) / 100,
      avgLossR: Math.round(avgLossR * 100) / 100,
    };
  });
}
