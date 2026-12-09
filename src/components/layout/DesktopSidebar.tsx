import React from 'react';
import {
  BookOpen,
  CandlestickChart,
  Gamepad2,
  Radar,
  ShieldAlert,
} from 'lucide-react';
import { DashboardSnapshot, TabId } from '../../types/market';

interface DesktopSidebarProps {
  activeTab: TabId;
  onSelectTab: (tab: TabId) => void;
  dashboard: DashboardSnapshot | null;
}

const NAV_ITEMS: Array<{
  id: TabId;
  label: string;
  sub: string;
  Icon: React.FC<{ className?: string }>;
}> = [
  { id: 'overview', label: '实战雷达', sub: '三标的信号总览', Icon: Radar },
  { id: 'analysis', label: 'K线研判台', sub: '结构与双剧本', Icon: CandlestickChart },
  { id: 'dojo', label: '逐日训练场', sub: '盲测刷题防上当', Icon: Gamepad2 },
  { id: 'course', label: '右侧微课', sub: '教程 + Pine脚本', Icon: BookOpen },
];

export const DesktopSidebar: React.FC<DesktopSidebarProps> = ({
  activeTab,
  onSelectTab,
  dashboard,
}) => {
  return (
    <aside className="hidden w-56 shrink-0 border-r border-slate-200/80 bg-white/50 p-3 dark:border-slate-800/80 dark:bg-[#0d121c] lg:block">
      <nav className="space-y-1.5">
        {NAV_ITEMS.map(({ id, label, sub, Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectTab(id)}
              className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                active
                  ? 'bg-cyan-500/15 text-cyan-700 ring-1 ring-cyan-500/35 dark:text-cyan-300'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800/60'
              }`}
            >
              <Icon className="h-4.5 w-4.5 shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-bold">{label}</div>
                <div className="truncate text-[10px] opacity-75">{sub}</div>
              </div>
            </button>
          );
        })}
      </nav>

      <div className="mt-6 rounded-xl border border-slate-200/80 bg-slate-50/90 p-3 text-[11px] dark:border-slate-800 dark:bg-[#131a26]">
        <div className="flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-200">
          <ShieldAlert className="h-3.5 w-3.5 text-amber-500" />
          <span>右侧交易铁律</span>
        </div>
        <ul className="mt-2 space-y-1.5 leading-relaxed text-slate-500 dark:text-slate-400">
          <li>• 只顺主结构，严禁空头抄底或无破位摸顶</li>
          <li>• 激进试仓必须轻仓窄损，稳健等 LH/HL 破颈线</li>
          <li>• 宁可错过，绝不在均线缠绕区来回挨打</li>
        </ul>
      </div>

      {dashboard && (
        <div className="mt-3 rounded-xl border border-slate-200/80 bg-slate-50/60 p-3 text-[10px] text-slate-500 dark:border-slate-800/70 dark:bg-[#111824] dark:text-slate-400">
          <div className="font-semibold text-slate-700 dark:text-slate-300">
            实时快照状态
          </div>
          <div className="mt-1 font-mono">
            源数: {dashboard.dataSources.length} | 告警: {dashboard.warnings.length}
          </div>
        </div>
      )}
    </aside>
  );
};
