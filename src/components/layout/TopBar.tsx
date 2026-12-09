import React from 'react';
import {
  ArrowLeftRight,
  Compass,
  ExternalLink,
  Moon,
  RefreshCw,
  Sun,
} from 'lucide-react';
import { ColorScheme, DashboardSnapshot } from '../../types/market';

interface TopBarProps {
  dashboard: DashboardSnapshot | null;
  isDark: boolean;
  onToggleTheme: () => void;
  colorScheme: ColorScheme;
  onToggleColorScheme: () => void;
  onReload: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  dashboard,
  isDark,
  onToggleTheme,
  colorScheme,
  onToggleColorScheme,
  onReload,
}) => {
  const updatedStr = dashboard?.generatedAt
    ? dashboard.generatedAt.replace('T', ' ').slice(0, 16) + ' UTC'
    : '加载中...';

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md dark:border-slate-800/80 dark:bg-[#0b0f17]/90">
      <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-2 px-3 py-2.5 sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-500 to-emerald-500 text-white shadow-sm">
            <Compass className="h-4.5 w-4.5" />
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-sm font-bold tracking-tight text-slate-900 dark:text-white sm:text-base">
              右侧交易技术面看板
            </h1>
            <p className="truncate font-mono text-[10px] text-slate-500 dark:text-slate-400">
              GLD · MU · NVDA | 快照: {updatedStr}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {dashboard?.macro.dashboardUrl && (
            <a
              href={dashboard.macro.dashboardUrl}
              target="_blank"
              rel="noreferrer"
              className="hidden items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 transition hover:border-cyan-500/50 hover:text-cyan-600 dark:border-slate-700/80 dark:bg-[#131a26] dark:text-slate-300 dark:hover:text-cyan-300 md:inline-flex"
            >
              <span>宏观流动性总闸</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          )}

          <button
            type="button"
            onClick={onToggleColorScheme}
            title="切换涨跌配色（美股绿涨红跌 / A股红涨绿跌）"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] font-medium text-slate-700 transition hover:bg-slate-100 dark:border-slate-700/80 dark:bg-[#131a26] dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <ArrowLeftRight className="h-3 w-3 text-cyan-500" />
            <span>{colorScheme === 'us' ? '绿涨红跌' : '红涨绿跌'}</span>
          </button>

          <button
            type="button"
            onClick={onReload}
            title="重新读取最新快照"
            className="rounded-lg border border-slate-200 bg-slate-50 p-1.5 text-slate-600 transition hover:bg-slate-100 dark:border-slate-700/80 dark:bg-[#131a26] dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            title={isDark ? '切换浅色模式' : '切换暗黑终端'}
            className="rounded-lg border border-slate-200 bg-slate-50 p-1.5 text-slate-600 transition hover:bg-slate-100 dark:border-slate-700/80 dark:bg-[#131a26] dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {isDark ? <Sun className="h-3.5 w-3.5 text-amber-400" /> : <Moon className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>
    </header>
  );
};
