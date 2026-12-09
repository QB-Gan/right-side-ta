import { ColorScheme } from '../types/market';

export function fmtPrice(val: number | null | undefined, decimals = 2): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  return val.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function fmtUsd(val: number | null | undefined, decimals = 2): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  const sign = val < 0 ? '-' : '';
  return `${sign}$${fmtPrice(Math.abs(val), decimals)}`;
}

export function fmtPct(val: number | null | undefined, signed = true, decimals = 2): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  const prefix = signed && val > 0 ? '+' : '';
  return `${prefix}${val.toFixed(decimals)}%`;
}

export function fmtR(val: number | null | undefined, signed = true): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  const prefix = signed && val > 0 ? '+' : '';
  return `${prefix}${val.toFixed(2)}R`;
}

export function getUpDownColors(scheme: ColorScheme) {
  if (scheme === 'cn') {
    return {
      upHex: '#ef4444',
      downHex: '#10b981',
      upText: 'text-rose-500 dark:text-rose-400',
      downText: 'text-emerald-600 dark:text-emerald-400',
      upBg: 'bg-rose-500/15 text-rose-600 dark:text-rose-300 border-rose-500/30',
      downBg: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
    };
  }
  return {
    upHex: '#10b981',
    downHex: '#ef4444',
    upText: 'text-emerald-600 dark:text-emerald-400',
    downText: 'text-rose-500 dark:text-rose-400',
    upBg: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
    downBg: 'bg-rose-500/15 text-rose-600 dark:text-rose-300 border-rose-500/30',
  };
}
