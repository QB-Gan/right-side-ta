import React from 'react';
import {
  BookOpen,
  CandlestickChart,
  Gamepad2,
  Radar,
} from 'lucide-react';
import { TabId } from '../../types/market';

interface MobileBottomNavProps {
  activeTab: TabId;
  onSelectTab: (tab: TabId) => void;
}

const ITEMS: Array<{
  id: TabId;
  label: string;
  Icon: React.FC<{ className?: string }>;
}> = [
  { id: 'overview', label: '雷达', Icon: Radar },
  { id: 'analysis', label: 'K线研判', Icon: CandlestickChart },
  { id: 'dojo', label: '逐日刷题', Icon: Gamepad2 },
  { id: 'course', label: '微课脚本', Icon: BookOpen },
];

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeTab,
  onSelectTab,
}) => {
  return (
    <nav className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/90 bg-white/95 backdrop-blur-md dark:border-slate-800/90 dark:bg-[#0b0f17]/95 lg:hidden">
      <div className="grid grid-cols-4 px-1 pt-1.5">
        {ITEMS.map(({ id, label, Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectTab(id)}
              className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[10px] font-semibold transition ${
                active
                  ? 'text-cyan-600 dark:text-cyan-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className={`h-4.5 w-4.5 ${active ? 'scale-105' : ''}`} />
              <span>{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
