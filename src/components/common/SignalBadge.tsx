import React from 'react';
import { SignalTone } from '../../types/market';

interface SignalBadgeProps {
  label: string;
  tone: SignalTone;
  size?: 'sm' | 'md';
}

const TONE_MAP: Record<SignalTone, string> = {
  green:
    'bg-emerald-500/15 text-emerald-700 border-emerald-500/35 dark:text-emerald-300',
  yellow:
    'bg-amber-500/15 text-amber-700 border-amber-500/35 dark:text-amber-300',
  orange:
    'bg-orange-500/15 text-orange-700 border-orange-500/35 dark:text-orange-300',
  red: 'bg-rose-500/15 text-rose-700 border-rose-500/35 dark:text-rose-300',
  slate:
    'bg-slate-500/15 text-slate-600 border-slate-400/35 dark:text-slate-300',
};

const DOT_MAP: Record<SignalTone, string> = {
  green: 'bg-emerald-500',
  yellow: 'bg-amber-500',
  orange: 'bg-orange-500',
  red: 'bg-rose-500',
  slate: 'bg-slate-400',
};

export const SignalBadge: React.FC<SignalBadgeProps> = ({
  label,
  tone,
  size = 'sm',
}) => {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-semibold ${
        size === 'md' ? 'px-3 py-1 text-xs' : 'px-2.5 py-0.5 text-[11px]'
      } ${TONE_MAP[tone]}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${DOT_MAP[tone]}`} />
      <span>{label}</span>
    </span>
  );
};
