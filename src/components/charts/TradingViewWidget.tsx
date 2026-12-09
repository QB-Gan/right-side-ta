import React, { useEffect, useRef } from 'react';
import { ExternalLink, WifiOff } from 'lucide-react';

interface TradingViewWidgetProps {
  tvSymbol: string;
  isDark: boolean;
  heightClass?: string;
}

export const TradingViewWidget: React.FC<TradingViewWidgetProps> = ({
  tvSymbol,
  isDark,
  heightClass = 'h-[480px] sm:h-[540px]',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;

  useEffect(() => {
    if (isOffline) return;
    const container = containerRef.current;
    if (!container) return;
    container.innerHTML = '';

    const widgetHost = document.createElement('div');
    widgetHost.className = 'tradingview-widget-container__widget h-full w-full';
    container.appendChild(widgetHost);

    const script = document.createElement('script');
    script.src =
      'https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js';
    script.type = 'text/javascript';
    script.async = true;
    script.innerHTML = JSON.stringify({
      autosize: true,
      symbol: tvSymbol,
      interval: 'D',
      timezone: 'Asia/Shanghai',
      theme: isDark ? 'dark' : 'light',
      style: '1',
      locale: 'zh_CN',
      allow_symbol_change: true,
      calendar: false,
      hide_side_toolbar: false,
      studies: ['MASimple@tv-basicstudies', 'Volume@tv-basicstudies'],
      support_host: 'https://www.tradingview.com',
    });

    container.appendChild(script);

    return () => {
      container.innerHTML = '';
    };
  }, [tvSymbol, isDark, isOffline]);

  if (isOffline) {
    return (
      <div
        className={`flex ${heightClass} flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-6 text-center dark:border-slate-700 dark:bg-[#0e1522]`}
      >
        <WifiOff className="h-8 w-8 text-slate-400" />
        <p className="mt-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
          当前处于离线状态，无法加载 TradingView 在线实盘图
        </p>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          请切换回左侧「KLineChart 结构图」，支持离线秒开与完整 SMC 标注。
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
        <span>
          嵌入 TradingView 官方免费高级图表（支持自由切 15m/1h/4h/D 与全套画图工具）
        </span>
        <a
          href={`https://www.tradingview.com/chart/?symbol=${encodeURIComponent(tvSymbol)}`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 font-medium text-cyan-600 hover:underline dark:text-cyan-400"
        >
          <span>在 TradingView 新窗口打开</span>
          <ExternalLink className="h-3 w-3" />
        </a>
      </div>
      <div
        ref={containerRef}
        className={`tradingview-widget-container overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0b0f17] ${heightClass} w-full`}
      />
    </div>
  );
};
