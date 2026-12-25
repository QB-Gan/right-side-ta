import {
  ActiveRRBox,
  OhlcvBar,
  SignalState,
  SignalTone,
  StructureEvent,
  SwingLabel,
  SwingPoint,
  TaConfigSnapshot,
  TrendDir,
} from '../types/market';

export const DEFAULT_TA_CONFIG: TaConfigSnapshot = {
  indicators: {
    ema_fast: 10,
    ma_short: 20,
    ma_mid: 50,
    ma_long: 200,
    atr_period: 14,
    rsi_period: 14,
    vol_ma_period: 20,
    pivot_left: 4,
    pivot_right: 3,
    swing_atr_mult: 1.2,
    equal_level_tol_pct: 0.003,
  },
  signals: {
    volume_breakout_ratio: 1.25,
    volume_pullback_ratio: 0.9,
    overextended_atr_mult: 2.2,
    stop_atr_buffer: 0.5,
    default_target_rr: 2.2,
    pullback_zone_atr: 0.85,
    sweep_wick_min_ratio: 0.35,
  },
};

export interface CausalSetup {
  direction: 'long' | 'short';
  entry: number;
  stopLoss: number;
  target: number;
  rr: number;
  stopPct: number;
  style: 'aggressive' | 'conservative';
  label: string;
}

export interface CausalSnapshot {
  barIndex: number;
  latestBar: OhlcvBar;
  ema10: number;
  ma20: number;
  ma50: number;
  ma200: number | null;
  ma20Slope5d: number;
  ma50Slope5d: number;
  atr14: number;
  atrPct: number;
  rsi14: number;
  volumeRatio: number;
  bias20Pct: number;
  bias20Atr: number;
  dailyTrend: TrendDir;
  dailyTrendLabel: string;
  signalState: SignalState;
  signalLabel: string;
  signalTone: SignalTone;
  swings: SwingPoint[];
  events: StructureEvent[];
  latestEvent: StructureEvent | null;
  keyLevels: {
    resistance: number;
    support: number;
    necklineShort: number | null;
    necklineLong: number | null;
    recentLH: number | null;
    recentLL: number | null;
    recentHH: number | null;
    recentHL: number | null;
  };
  suggestedLong: CausalSetup;
  suggestedShort: CausalSetup;
  activeRRBox: ActiveRRBox | null;
  coachHeadline: string;
  coachDetail: string;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function smaAt(vals: number[], endIdx: number, period: number): number | null {
  if (endIdx + 1 < period) return null;
  let s = 0;
  for (let i = endIdx - period + 1; i <= endIdx; i++) s += vals[i];
  return s / period;
}

function computeEmaLast(vals: number[], period: number): number {
  if (vals.length === 0) return 0;
  const k = 2 / (period + 1);
  if (vals.length < period) {
    let ema = vals[0];
    for (let i = 1; i < vals.length; i++) {
      ema = vals[i] * k + ema * (1 - k);
    }
    return ema;
  }
  // SMA-seeded EMA to match Python fetch_data.py and TradingView ta.ema()
  let sum = 0;
  for (let i = 0; i < period; i++) sum += vals[i];
  let ema = sum / period;
  for (let i = period; i < vals.length; i++) {
    ema = vals[i] * k + ema * (1 - k);
  }
  return ema;
}

function computeAtrSeries(bars: OhlcvBar[], period: number): number[] {
  const n = bars.length;
  if (n === 0) return [];
  const trs: number[] = new Array(n);
  trs[0] = Math.max(0.0001, bars[0].high - bars[0].low);
  for (let i = 1; i < n; i++) {
    const b = bars[i];
    const pc = bars[i - 1].close;
    trs[i] = Math.max(b.high - b.low, Math.abs(b.high - pc), Math.abs(b.low - pc));
  }
  // Wilder's smoothed ATR (RMA) to match Python fetch_data.py and TradingView ta.atr()
  const atrs: number[] = new Array(n);
  let sum = 0;
  let wilder = 0;
  for (let i = 0; i < n; i++) {
    if (i < period) {
      sum += trs[i];
      wilder = sum / (i + 1);
      atrs[i] = wilder;
    } else {
      wilder = (wilder * (period - 1) + trs[i]) / period;
      atrs[i] = wilder;
    }
  }
  return atrs;
}

function computeRsiLast(closes: number[], period: number): number {
  if (closes.length <= period) return 50;
  let avgGain = 0;
  let avgLoss = 0;
  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) avgGain += diff;
    else avgLoss -= diff;
  }
  avgGain /= period;
  avgLoss /= period;
  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
  }
  if (avgLoss <= 1e-9) return 100;
  const rs = avgGain / avgLoss;
  return 100 - 100 / (1 + rs);
}

/**
 * Strictly causal TA engine:
 * Receives ONLY bars[0..t]. Never accesses future bars.
 * Swing pivots at index i are confirmed ONLY when i + R <= bars.length - 1.
 */
export function evaluateCausalSlice(
  bars: OhlcvBar[],
  cfg: TaConfigSnapshot = DEFAULT_TA_CONFIG
): CausalSnapshot {
  const n = bars.length;
  const lastIdx = n - 1;
  const latest = bars[lastIdx];
  const ind = cfg.indicators;
  const sig = cfg.signals;

  const closes = bars.map((b) => b.close);
  const vols = bars.map((b) => b.volume);
  const atrs = computeAtrSeries(bars, ind.atr_period);

  const ema10 = computeEmaLast(closes, ind.ema_fast);
  const ma20 = smaAt(closes, lastIdx, ind.ma_short) ?? latest.close;
  const ma50 = smaAt(closes, lastIdx, ind.ma_mid) ?? ma20;
  const ma200 = smaAt(closes, lastIdx, ind.ma_long);
  const ma20Prev5 = smaAt(closes, Math.max(0, lastIdx - 5), ind.ma_short) ?? ma20;
  const ma50Prev5 = smaAt(closes, Math.max(0, lastIdx - 5), ind.ma_mid) ?? ma50;
  const ma20Slope5d = ma20 - ma20Prev5;
  const ma50Slope5d = ma50 - ma50Prev5;

  const atr14 = Math.max(atrs[lastIdx] || latest.close * 0.015, 0.01);
  const atrPct = (atr14 / Math.max(latest.close, 0.01)) * 100;
  const rsi14 = computeRsiLast(closes, ind.rsi_period);

  const volMa20 = smaAt(vols, lastIdx, ind.vol_ma_period) ?? Math.max(latest.volume, 1);
  const volumeRatio = volMa20 > 0 ? latest.volume / volMa20 : 1;

  const bias20Pct = ma20 > 0 ? ((latest.close - ma20) / ma20) * 100 : 0;
  const bias20Atr = (latest.close - ma20) / atr14;

  // 1. Causal Swing Pivots (ONLY confirmed up to lastIdx - R)
  const L = ind.pivot_left;
  const R = ind.pivot_right;
  const rawPivots: Array<{
    index: number;
    confirmedIndex: number;
    type: 'H' | 'L';
    price: number;
    atr: number;
  }> = [];

  for (let i = L; i <= lastIdx - R; i++) {
    let isHigh = true;
    let isLow = true;
    const hVal = bars[i].high;
    const lVal = bars[i].low;
    // Strict on left (j < i), non-strict on right (j > i) — exact parity with Python fetch_data.py
    for (let j = i - L; j < i; j++) {
      if (bars[j].high >= hVal) isHigh = false;
      if (bars[j].low <= lVal) isLow = false;
    }
    for (let j = i + 1; j <= i + R; j++) {
      if (bars[j].high > hVal) isHigh = false;
      if (bars[j].low < lVal) isLow = false;
    }
    if (!isHigh && !isLow) continue;
    // Outside bar tie-breaker: choose opposite of previous pivot type
    if (isHigh && isLow) {
      const prevType = rawPivots.length > 0 ? rawPivots[rawPivots.length - 1].type : 'L';
      if (prevType === 'H') {
        rawPivots.push({ index: i, confirmedIndex: i + R, type: 'L', price: lVal, atr: atrs[i] || atr14 });
      } else {
        rawPivots.push({ index: i, confirmedIndex: i + R, type: 'H', price: hVal, atr: atrs[i] || atr14 });
      }
    } else if (isHigh) {
      rawPivots.push({ index: i, confirmedIndex: i + R, type: 'H', price: hVal, atr: atrs[i] || atr14 });
    } else {
      rawPivots.push({ index: i, confirmedIndex: i + R, type: 'L', price: lVal, atr: atrs[i] || atr14 });
    }
  }

  // Alternating significance filter (>= swing_atr_mult * ATR)
  const filtered: typeof rawPivots = [];
  for (const pt of rawPivots) {
    if (filtered.length === 0) {
      filtered.push(pt);
      continue;
    }
    const last = filtered[filtered.length - 1];
    if (pt.type === last.type) {
      if (
        (pt.type === 'H' && pt.price > last.price) ||
        (pt.type === 'L' && pt.price < last.price)
      ) {
        filtered[filtered.length - 1] = pt;
      }
    } else if (Math.abs(pt.price - last.price) >= ind.swing_atr_mult * pt.atr) {
      filtered.push(pt);
    }
  }

  let prevH: number | null = null;
  let prevL: number | null = null;
  const swings: SwingPoint[] = filtered.map((pt) => {
    let label: SwingLabel;
    if (pt.type === 'H') {
      if (prevH === null) label = 'H';
      else if (pt.price > prevH * (1 + ind.equal_level_tol_pct)) label = 'HH';
      else if (pt.price < prevH * (1 - ind.equal_level_tol_pct)) label = 'LH';
      else label = 'EH';
      prevH = pt.price;
    } else {
      if (prevL === null) label = 'L';
      else if (pt.price > prevL * (1 + ind.equal_level_tol_pct)) label = 'HL';
      else if (pt.price < prevL * (1 - ind.equal_level_tol_pct)) label = 'LL';
      else label = 'EL';
      prevL = pt.price;
    }
    return {
      index: pt.index,
      confirmedIndex: pt.confirmedIndex,
      date: bars[pt.index].date,
      confirmedDate: bars[pt.confirmedIndex].date,
      type: pt.type,
      label,
      price: round2(pt.price),
    };
  });

  // 2. Causal BOS / CHoCH / Liquidity Sweep events (scan recent 120 bars causally)
  const events: StructureEvent[] = [];
  let runningBias: TrendDir = 'chop';
  const brokenHighIds = new Set<number>();
  const brokenLowIds = new Set<number>();
  const scanStart = Math.max(L + R + 1, n - 120);

  for (let i = scanStart; i < n; i++) {
    const b = bars[i];
    // Find latest confirmed H and L BEFORE bar i (confirmedIndex < i)
    let latestH: SwingPoint | null = null;
    let latestL: SwingPoint | null = null;
    for (let k = swings.length - 1; k >= 0; k--) {
      const s = swings[k];
      if (s.confirmedIndex >= i) continue;
      if (s.type === 'H' && !latestH) latestH = s;
      if (s.type === 'L' && !latestL) latestL = s;
      if (latestH && latestL) break;
    }

    const barRange = Math.max(b.high - b.low, 0.0001);
    const upperWickRatio = (b.high - Math.max(b.open, b.close)) / barRange;
    const lowerWickRatio = (Math.min(b.open, b.close) - b.low) / barRange;

    if (latestH && !brokenHighIds.has(latestH.index)) {
      if (b.close > latestH.price) {
        const isChoch = runningBias === 'bear' || latestH.label === 'LH';
        events.push({
          index: i,
          date: b.date,
          kind: isChoch ? 'CHOCH_UP' : 'BOS_UP',
          price: round2(b.close),
          refPrice: latestH.price,
          label: isChoch ? 'CHoCH↑ 空转多预警' : 'BOS↑ 突破前高',
          detail: `收盘 $${round2(b.close)} 突破前高 $${latestH.price}`,
        });
        runningBias = 'bull';
        brokenHighIds.add(latestH.index);
      } else if (
        b.high > latestH.price &&
        b.close < latestH.price &&
        upperWickRatio >= sig.sweep_wick_min_ratio
      ) {
        events.push({
          index: i,
          date: b.date,
          kind: 'BEARISH_SWEEP',
          price: round2(b.high),
          refPrice: latestH.price,
          label: '⚡ 向上扫流动性',
          detail: `盘中刺破前高 $${latestH.price} 至 $${round2(b.high)} 后回落收上影`,
        });
      }
    }

    if (latestL && !brokenLowIds.has(latestL.index)) {
      if (b.close < latestL.price) {
        const isChoch = runningBias === 'bull' || latestL.label === 'HL';
        events.push({
          index: i,
          date: b.date,
          kind: isChoch ? 'CHOCH_DOWN' : 'BOS_DOWN',
          price: round2(b.close),
          refPrice: latestL.price,
          label: isChoch ? 'CHoCH↓ 多转空破位' : 'BOS↓ 跌破前低',
          detail: `收盘 $${round2(b.close)} 跌破前低 $${latestL.price}`,
        });
        runningBias = 'bear';
        brokenLowIds.add(latestL.index);
      } else if (
        b.low < latestL.price &&
        b.close > latestL.price &&
        lowerWickRatio >= sig.sweep_wick_min_ratio
      ) {
        events.push({
          index: i,
          date: b.date,
          kind: 'BULLISH_SWEEP',
          price: round2(b.low),
          refPrice: latestL.price,
          label: '⚡ 向下扫流动性',
          detail: `盘中刺破前低 $${latestL.price} 至 $${round2(b.low)} 后强势拉回`,
        });
      }
    }
  }

  // Extract latest confirmed highs/lows
  const lastHighs = swings.filter((s) => s.type === 'H');
  const lastLows = swings.filter((s) => s.type === 'L');
  const latestH = lastHighs[lastHighs.length - 1] ?? null;
  const latestL = lastLows[lastLows.length - 1] ?? null;

  const recentLH = [...lastHighs].reverse().find((s) => s.label === 'LH')?.price ?? null;
  const recentHH = [...lastHighs].reverse().find((s) => s.label === 'HH')?.price ?? null;
  const recentLL = [...lastLows].reverse().find((s) => s.label === 'LL')?.price ?? null;
  const recentHL = [...lastLows].reverse().find((s) => s.label === 'HL')?.price ?? null;

  const last4Swings = swings.slice(-4);
  const bullVotes = last4Swings.filter((s) => s.label === 'HH' || s.label === 'HL').length;
  const bearVotes = last4Swings.filter((s) => s.label === 'LH' || s.label === 'LL').length;

  let dailyTrend: TrendDir = 'chop';
  let dailyTrendLabel = '震荡整理';

  const bullMa = latest.close > ma20 && ma20 > ma50 && ma20Slope5d > 0;
  const bearMa = latest.close < ma50 && (ma20 < ma50 || ma50Slope5d < 0);

  if ((bullVotes >= 2 && latest.close >= ma50) || (bullMa && bearVotes <= 1)) {
    dailyTrend = 'bull';
    dailyTrendLabel = bullMa ? '多头排列 (HH/HL)' : '偏多结构 (回踩考验)';
  } else if ((bearVotes >= 2 && latest.close <= ma50) || (bearMa && bullVotes <= 1)) {
    dailyTrend = 'bear';
    dailyTrendLabel =
      latest.close < ma20 && ma20 < ma50 ? '空头排列 (LH/LL)' : '空头结构 (反弹测试)';
  } else {
    dailyTrend = 'chop';
    dailyTrendLabel = '均线缠绕 / 震荡无序';
  }

  // Key levels
  const recent20High = Math.max(...bars.slice(-20).map((b) => b.high));
  const recent20Low = Math.min(...bars.slice(-20).map((b) => b.low));
  const resistance = round2(latestH ? Math.max(latestH.price, ma50 > latest.close ? ma50 : latestH.price) : recent20High);
  const support = round2(latestL ? Math.min(latestL.price, recent20Low) : recent20Low);
  const necklineShort = latestL ? latestL.price : round2(recent20Low);
  const necklineLong = latestH ? latestH.price : round2(recent20High);

  // Recent 3-day events
  const recentEvents3d = events.filter((e) => e.index >= lastIdx - 2);
  const hasRecentBosDown = recentEvents3d.some(
    (e) => e.kind === 'BOS_DOWN' || e.kind === 'CHOCH_DOWN'
  );
  const hasRecentBosUp = recentEvents3d.some(
    (e) => e.kind === 'BOS_UP' || e.kind === 'CHOCH_UP'
  );
  const hasBearSweep = recentEvents3d.some((e) => e.kind === 'BEARISH_SWEEP');
  const hasBullSweep = recentEvents3d.some((e) => e.kind === 'BULLISH_SWEEP');

  const barRange = Math.max(latest.high - latest.low, 0.0001);
  const upperWickRatio = (latest.high - Math.max(latest.open, latest.close)) / barRange;
  const lowerWickRatio = (Math.min(latest.open, latest.close) - latest.low) / barRange;
  const isBearCandle = latest.close < latest.open;
  const isBullCandle = latest.close > latest.open;
  const prevBar = n >= 2 ? bars[lastIdx - 1] : latest;
  const isBearEngulfing =
    isBearCandle && latest.open >= prevBar.close && latest.close <= prevBar.open;
  const isBullEngulfing =
    isBullCandle && latest.open <= prevBar.close && latest.close >= prevBar.open;

  const nearResistance =
    Math.abs(latest.high - ma20) <= sig.pullback_zone_atr * atr14 ||
    Math.abs(latest.high - ma50) <= sig.pullback_zone_atr * atr14 ||
    (latestH !== null &&
      latest.high >= latestH.price - sig.pullback_zone_atr * atr14 &&
      latest.close <= latestH.price);

  const nearSupport =
    Math.abs(latest.low - ma20) <= sig.pullback_zone_atr * atr14 ||
    Math.abs(latest.low - ma50) <= sig.pullback_zone_atr * atr14 ||
    (latestL !== null &&
      latest.low <= latestL.price + sig.pullback_zone_atr * atr14 &&
      latest.close >= latestL.price);

  const isOverextended = Math.abs(bias20Atr) > sig.overextended_atr_mult;
  const isStrongDownCandle = isBearCandle && volumeRatio >= sig.volume_breakout_ratio;
  const isStrongUpCandle = isBullCandle && volumeRatio >= sig.volume_breakout_ratio;
  const justBrokeEma10Down = prevBar.close >= ema10 && latest.close < ema10 && isBearCandle;
  const justReclaimedEma10Up = prevBar.close <= ema10 && latest.close > ema10 && isBullCandle;

  // 3. 6-state Right-Side Signal State Machine
  let signalState: SignalState = 'NEUTRAL_CHOP';
  let signalLabel = '震荡无序 · 空仓观望';
  let signalTone: SignalTone = 'slate';

  if (dailyTrend === 'bear') {
    if (isOverextended && bias20Atr < -sig.overextended_atr_mult) {
      signalState = 'TREND_OVEREXTENDED';
      signalLabel = '空头乖离过大 · 忌追空';
      signalTone = 'yellow';
    } else if (
      (hasRecentBosDown && latest.close < ma20) ||
      (latestH?.label === 'LH' &&
        latest.close < ma20 &&
        (isStrongDownCandle || (justBrokeEma10Down && volumeRatio >= 1.05)))
    ) {
      signalState = 'STRONG_SHORT_SIGNAL';
      signalLabel = '稳健右侧 · 做空确认';
      signalTone = 'red';
    } else if (
      nearResistance &&
      (hasBearSweep || isBearEngulfing || upperWickRatio >= 0.35 || (isBearCandle && latest.close < ma50))
    ) {
      signalState = 'AGGRESSIVE_SHORT_WATCH';
      signalLabel = '空头反弹 · 激进试空观察';
      signalTone = 'orange';
    } else if (latest.close > ma20 && isBullCandle && (latest.close - prevBar.close) / Math.max(prevBar.close, 1) > 0.03) {
      signalState = 'NEUTRAL_CHOP';
      signalLabel = '空头暴力反抽 · 忌迎头硬空';
      signalTone = 'slate';
    } else {
      signalState = 'AGGRESSIVE_SHORT_WATCH';
      signalLabel = '空头反弹观察 · 等破前低确认';
      signalTone = 'orange';
    }
  } else if (dailyTrend === 'bull') {
    if (isOverextended && bias20Atr > sig.overextended_atr_mult) {
      signalState = 'TREND_OVEREXTENDED';
      signalLabel = '多头乖离过大 · 忌追高';
      signalTone = 'yellow';
    } else if (
      (hasRecentBosUp && latest.close > ma20) ||
      (latestL?.label === 'HL' &&
        latest.close > ma20 &&
        (isStrongUpCandle || (justReclaimedEma10Up && volumeRatio >= 1.05)))
    ) {
      signalState = 'STRONG_LONG_SIGNAL';
      signalLabel = '稳健右侧 · 做多确认';
      signalTone = 'green';
    } else if (
      nearSupport &&
      (hasBullSweep || isBullEngulfing || lowerWickRatio >= 0.35 || volumeRatio <= sig.volume_pullback_ratio)
    ) {
      signalState = 'AGGRESSIVE_LONG_WATCH';
      signalLabel = '多头回踩 · 激进观察';
      signalTone = 'yellow';
    } else {
      signalState = 'AGGRESSIVE_LONG_WATCH';
      signalLabel = '多头持有 · 等回踩或破前高';
      signalTone = 'yellow';
    }
  } else {
    if (hasRecentBosUp && isStrongUpCandle && latest.close > ma20) {
      signalState = 'STRONG_LONG_SIGNAL';
      signalLabel = '结构转多 · 右侧突破确认';
      signalTone = 'green';
    } else if (hasRecentBosDown && isStrongDownCandle && latest.close < ma20) {
      signalState = 'STRONG_SHORT_SIGNAL';
      signalLabel = '结构转空 · 右侧破位确认';
      signalTone = 'red';
    } else {
      signalState = 'NEUTRAL_CHOP';
      signalLabel = '震荡无序 · 空仓观望';
      signalTone = 'slate';
    }
  }

  // 4. Compute Suggested Short & Long setups (with ATR stop buffer)
  const buf = sig.stop_atr_buffer * atr14;
  const entry = round2(latest.close);

  const shortRefHigh = Math.max(
    latestH && latestH.price > entry ? latestH.price : entry + atr14,
    latest.high
  );
  const shortStop = round2(Math.min(shortRefHigh + buf, entry + 2.4 * atr14));
  const shortRisk = Math.max(shortStop - entry, atr14 * 0.5);
  const shortStructTarget =
    latestL && latestL.price < entry - shortRisk * 1.4
      ? latestL.price
      : entry - shortRisk * sig.default_target_rr;
  const shortTarget = round2(Math.max(0.01, Math.min(shortStructTarget, entry - shortRisk * 1.8)));
  const shortRR = round2((entry - shortTarget) / shortRisk);

  const longRefLow = Math.min(
    latestL && latestL.price < entry ? latestL.price : entry - atr14,
    latest.low
  );
  const longStop = round2(Math.max(0.01, Math.max(longRefLow - buf, entry - 2.4 * atr14)));
  const longRisk = Math.max(entry - longStop, atr14 * 0.5);
  const longStructTarget =
    latestH && latestH.price > entry + longRisk * 1.4
      ? latestH.price
      : entry + longRisk * sig.default_target_rr;
  const longTarget = round2(Math.max(longStructTarget, entry + longRisk * 1.8));
  const longRR = round2((longTarget - entry) / longRisk);

  const suggestedShort: CausalSetup = {
    direction: 'short',
    entry,
    stopLoss: shortStop,
    target: shortTarget,
    rr: shortRR,
    stopPct: round2(((shortStop - entry) / entry) * 100),
    style: signalState === 'STRONG_SHORT_SIGNAL' ? 'conservative' : 'aggressive',
    label:
      signalState === 'STRONG_SHORT_SIGNAL'
        ? `稳健空 R:R ${shortRR}`
        : `激进空 R:R ${shortRR}`,
  };

  const suggestedLong: CausalSetup = {
    direction: 'long',
    entry,
    stopLoss: longStop,
    target: longTarget,
    rr: longRR,
    stopPct: round2(((entry - longStop) / entry) * 100),
    style: signalState === 'STRONG_LONG_SIGNAL' ? 'conservative' : 'aggressive',
    label:
      signalState === 'STRONG_LONG_SIGNAL'
        ? `稳健多 R:R ${longRR}`
        : `激进多 R:R ${longRR}`,
  };

  let activeRRBox: ActiveRRBox | null = null;
  if (signalState === 'STRONG_SHORT_SIGNAL' || signalState === 'AGGRESSIVE_SHORT_WATCH') {
    activeRRBox = {
      direction: 'short',
      entry: suggestedShort.entry,
      stopLoss: suggestedShort.stopLoss,
      target: suggestedShort.target,
      rr: suggestedShort.rr,
      style: suggestedShort.style,
      label: suggestedShort.label,
      startIndex: lastIdx,
    };
  } else if (signalState === 'STRONG_LONG_SIGNAL' || signalState === 'AGGRESSIVE_LONG_WATCH') {
    activeRRBox = {
      direction: 'long',
      entry: suggestedLong.entry,
      stopLoss: suggestedLong.stopLoss,
      target: suggestedLong.target,
      rr: suggestedLong.rr,
      style: suggestedLong.style,
      label: suggestedLong.label,
      startIndex: lastIdx,
    };
  }

  // Coach point-in-time summary
  const latestEvent = events.length > 0 ? events[events.length - 1] : null;
  let coachHeadline = `${dailyTrendLabel} · ${signalLabel}`;
  let coachDetail = `收盘 $${entry}，量比 ${volumeRatio.toFixed(2)}x，距 MA20 乖离 ${bias20Pct >= 0 ? '+' : ''}${bias20Pct.toFixed(1)}%。`;

  if (signalState === 'STRONG_SHORT_SIGNAL') {
    coachHeadline = '🔴 稳健右侧空头确认窗口';
    coachDetail = `日线空头结构下出现破位/放量转弱，结构止损 $${shortStop}（+${suggestedShort.stopPct}%），潜在盈亏比 ${shortRR}:1。`;
  } else if (signalState === 'AGGRESSIVE_SHORT_WATCH') {
    coachHeadline = '🟠 空头反弹观察（激进 vs 稳健分歧区）';
    coachDetail = `主趋势偏空，当前接近压力区。激进试空止损 $${shortStop}（R:R ${shortRR}:1），但尚未跌破前低 $${necklineShort ?? '—'} 确认，谨防假阻力反转！`;
  } else if (signalState === 'STRONG_LONG_SIGNAL') {
    coachHeadline = '🟢 稳健右侧多头确认窗口';
    coachDetail = `多头结构配合均线向上与放量确认，结构止损 $${longStop}（-${suggestedLong.stopPct}%），潜在盈亏比 ${longRR}:1。`;
  } else if (signalState === 'AGGRESSIVE_LONG_WATCH') {
    coachHeadline = '🟡 多头回踩观察区';
    coachDetail = `趋势偏多，价格回踩均线/支撑带，激进止损 $${longStop}（R:R ${longRR}:1）；稳健派可等放量阳线或破前高 $${necklineLong ?? '—'}。`;
  } else if (signalState === 'TREND_OVEREXTENDED') {
    coachHeadline = '⚠️ 顺势乖离过大，禁止追单';
    coachDetail = `现价偏离 MA20 达 ${Math.abs(bias20Atr).toFixed(1)}×ATR，此时追单止损极宽；已有顺势仓可移动止损持有，空仓耐心等修复。`;
  } else {
    coachHeadline = '⚪ 结构不明或暴力反抽，保持耐心';
    coachDetail = `均线缺乏清晰单边排列或短线反向拉升，当前无明显右侧优势，空仓等待下一根 K 线给出方向。`;
  }

  return {
    barIndex: lastIdx,
    latestBar: latest,
    ema10: round2(ema10),
    ma20: round2(ma20),
    ma50: round2(ma50),
    ma200: ma200 !== null ? round2(ma200) : null,
    ma20Slope5d: round2(ma20Slope5d),
    ma50Slope5d: round2(ma50Slope5d),
    atr14: round2(atr14),
    atrPct: round2(atrPct),
    rsi14: round2(rsi14),
    volumeRatio: round2(volumeRatio),
    bias20Pct: round2(bias20Pct),
    bias20Atr: round2(bias20Atr),
    dailyTrend,
    dailyTrendLabel,
    signalState,
    signalLabel,
    signalTone,
    swings,
    events,
    latestEvent,
    keyLevels: {
      resistance,
      support,
      necklineShort,
      necklineLong,
      recentLH,
      recentLL,
      recentHH,
      recentHL,
    },
    suggestedLong,
    suggestedShort,
    activeRRBox,
    coachHeadline,
    coachDetail,
  };
}
