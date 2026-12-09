import { OhlcvBar, SignalState, TrendDir } from './market';

export type DojoMode = 'coach' | 'manual_draw' | 'blind_stats';

export type StopTriggerMode = 'intraday' | 'close';

export type CaseCategory =
  | 'short_classic'
  | 'short_trap'
  | 'long_classic'
  | 'long_trap'
  | 'reversal'
  | 'chop'
  | 'knife';

export interface HistoricalCase {
  id: string;
  code: string;
  blindTitle: string;
  blindSubtitle: string;
  revealTitle: string;
  category: CaseCategory;
  difficulty: '基础' | '进阶' | '高危陷阱';
  symbol: string;
  tickerName: string;
  startDate: string;
  endDate: string;
  warmupCount: number;
  playDays: number;
  macroBackdrop: string;
  teachingTakeaway: string;
  relatedLessonId: string;
  bars: OhlcvBar[];
}

export interface CasesFile {
  generatedAt: string;
  cases: HistoricalCase[];
}

export type EntryStyleBucket = 'conservative_right' | 'aggressive_trend' | 'counter_trend';

export interface OpenPosition {
  id: string;
  direction: 'long' | 'short';
  entryIndex: number;
  entryDate: string;
  entryPrice: number;
  initialStop: number;
  currentStop: number;
  targetPrice: number;
  shares: number;
  riskUsd: number;
  entryStyle: EntryStyleBucket;
  entrySignalState: SignalState;
  entryTrend: TrendDir;
  plannedRR: number;
  movedToBreakeven: boolean;
}

export interface ClosedTrade {
  id: string;
  caseId: string;
  direction: 'long' | 'short';
  entryIndex: number;
  entryDate: string;
  entryPrice: number;
  exitIndex: number;
  exitDate: string;
  exitPrice: number;
  initialStop: number;
  exitReason: 'stop_loss' | 'manual_close' | 'end_of_case';
  pnlUsd: number;
  rMultiple: number;
  entryStyle: EntryStyleBucket;
  disciplineDelta: number;
  verdict: string;
}

export interface CoachLogItem {
  id: string;
  step: number;
  date: string;
  tone: 'info' | 'good' | 'warn' | 'danger';
  title: string;
  message: string;
}

export interface DojoPersistedStats {
  completedCases: Record<
    string,
    {
      bestDiscipline: number;
      lastR: number;
      attempts: number;
      lastPlayedAt: string;
    }
  >;
  allTrades: ClosedTrade[];
}

export interface LessonQuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface CourseLesson {
  id: string;
  number: string;
  title: string;
  subtitle: string;
  durationMin: number;
  coreRule: string;
  keyPoints: {
    heading: string;
    body: string;
    highlight?: string;
  }[];
  diagramType: 'structure' | 'ma_filter' | 'volume_sweep' | 'agg_vs_cons' | 'stop_risk';
  relatedCaseId: string;
  relatedCaseLabel: string;
  quizzes: LessonQuizQuestion[];
}
