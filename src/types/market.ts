export type TabId = 'overview' | 'analysis' | 'dojo' | 'course';

export type TickerId = 'gld' | 'gc' | 'mu' | 'nvda';

export type ColorScheme = 'us' | 'cn';

export type TrendDir = 'bull' | 'bear' | 'chop';

export type SignalState =
  | 'STRONG_LONG_SIGNAL'
  | 'AGGRESSIVE_LONG_WATCH'
  | 'STRONG_SHORT_SIGNAL'
  | 'AGGRESSIVE_SHORT_WATCH'
  | 'TREND_OVEREXTENDED'
  | 'NEUTRAL_CHOP';

export type SignalTone = 'green' | 'yellow' | 'orange' | 'red' | 'slate';

export interface OhlcvBar {
  date: string;
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export type SwingLabel = 'HH' | 'LH' | 'EH' | 'HL' | 'LL' | 'EL' | 'H' | 'L';

export interface SwingPoint {
  index: number;
  confirmedIndex: number;
  date: string;
  confirmedDate: string;
  type: 'H' | 'L';
  label: SwingLabel;
  price: number;
}

export type StructureEventKind =
  | 'BOS_UP'
  | 'BOS_DOWN'
  | 'CHOCH_UP'
  | 'CHOCH_DOWN'
  | 'BEARISH_SWEEP'
  | 'BULLISH_SWEEP';

export interface StructureEvent {
  index: number;
  date: string;
  kind: StructureEventKind;
  price: number;
  refPrice: number;
  label: string;
  detail: string;
}

export interface MacroWind {
  label: string;
  tone: 'green' | 'yellow' | 'red';
  shortFavor: 'tailwind' | 'neutral' | 'headwind';
  longFavor: 'tailwind' | 'neutral' | 'headwind';
  detail: string;
  metrics: { name: string; value: string; trend: string }[];
}

export interface ChecklistItem {
  id: string;
  label: string;
  pass: boolean;
  neutral?: boolean;
  detail: string;
}

export interface PlaybookLeg {
  style: 'aggressive' | 'conservative';
  title: string;
  direction: 'long' | 'short' | 'wait';
  active: boolean;
  triggerCondition: string;
  entryZone: string;
  entryPrice: number;
  stopLoss: number;
  stopPct: number;
  targetPrice: number;
  targetPct: number;
  rr: number;
  riskNote: string;
}

export interface ActiveRRBox {
  direction: 'long' | 'short';
  entry: number;
  stopLoss: number;
  target: number;
  rr: number;
  style: 'aggressive' | 'conservative';
  label: string;
  startIndex?: number;
}

export interface TickerSummary {
  id: TickerId;
  symbol: string;
  tvSymbol: string;
  name: string;
  category: string;
  isPrimary: boolean;
  linkedFuturesId: TickerId | null;
  latestDate: string;
  price: number;
  change1dPct: number;
  change5dPct: number | null;
  change20dPct: number | null;
  volumeRatio: number;
  atr14: number;
  atrPct: number;
  rsi14: number;
  bias20Pct: number;
  bias20Atr: number;
  ema10: number;
  ma20: number;
  ma50: number;
  ma200: number | null;
  ma20Slope5d: number;
  ma50Slope5d: number;
  dailyTrend: TrendDir;
  dailyTrendLabel: string;
  weeklyTrend: TrendDir;
  weeklyTrendLabel: string;
  relativeStrength: {
    benchmark: string;
    ratio: number;
    aboveMa20: boolean;
    aboveMa50: boolean;
    label: string;
  } | null;
  signalState: SignalState;
  signalLabel: string;
  signalTone: SignalTone;
  headlineView: string;
  forbiddenAction: string;
  invalidationLine: {
    price: number;
    label: string;
  };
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
  macroWind: MacroWind;
  checklist: ChecklistItem[];
  playbooks: {
    aggressive: PlaybookLeg;
    conservative: PlaybookLeg;
  };
  recentSwings: SwingPoint[];
  recentEvents: StructureEvent[];
  activeRRBox: ActiveRRBox | null;
}

export interface MacroContext {
  dashboardUrl: string;
  updatedAt: string;
  regimeLabel: string;
  regimeTone: 'green' | 'yellow' | 'red';
  liquidityScore?: number | null;
  sofrIorbBps?: number | null;
  reserveBufferPct?: number | null;
  summary: string;
  dxy: { value: number | null; change4wPct: number | null; aboveMa20: boolean | null; date: string | null };
  tips10y: { value: number | null; change4wPp: number | null; date: string | null };
  hyOas: { value: number | null; change4wPp: number | null; date: string | null };
  vix: { value: number | null; change1dPct: number | null; date: string | null };
  us10y: { value: number | null; change4wPp: number | null; date: string | null };
  soxx: { value: number | null; aboveMa20: boolean | null; aboveMa50: boolean | null; date: string | null };
}

export interface TaConfigSnapshot {
  indicators: {
    ema_fast: number;
    ma_short: number;
    ma_mid: number;
    ma_long: number;
    atr_period: number;
    rsi_period: number;
    vol_ma_period: number;
    pivot_left: number;
    pivot_right: number;
    swing_atr_mult: number;
    equal_level_tol_pct: number;
  };
  signals: {
    volume_breakout_ratio: number;
    volume_pullback_ratio: number;
    overextended_atr_mult: number;
    stop_atr_buffer: number;
    default_target_rr: number;
    pullback_zone_atr: number;
    sweep_wick_min_ratio: number;
  };
}

export interface DashboardSnapshot {
  generatedAt: string;
  dataSources: string[];
  warnings: string[];
  config: TaConfigSnapshot;
  macro: MacroContext;
  tickers: Record<TickerId, TickerSummary>;
  primaryOrder: TickerId[];
}

export interface TickerHistoryFile {
  id: TickerId;
  symbol: string;
  tvSymbol: string;
  name: string;
  updatedAt: string;
  daily: OhlcvBar[];
  weekly: OhlcvBar[];
}
