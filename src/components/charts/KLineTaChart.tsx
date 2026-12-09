import React, { useEffect, useRef, useState } from 'react';
import {
  Chart,
  dispose,
  init,
  KLineData,
  LineType,
  PolygonType,
  registerOverlay,
} from 'klinecharts';
import {
  Eye,
  EyeOff,
  Minus,
  PenTool,
  Slash,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { ClosedTrade, OpenPosition } from '../../types/dojo';
import {
  ActiveRRBox,
  ColorScheme,
  OhlcvBar,
  StructureEvent,
  SwingPoint,
} from '../../types/market';
import { getUpDownColors } from '../../utils/format';

let customOverlaysRegistered = false;

function ensureCustomOverlays() {
  if (customOverlaysRegistered) return;
  customOverlaysRegistered = true;

  // 1. SMC / Trade Pill Tag
  registerOverlay({
    name: 'smcTag',
    totalStep: 2,
    needDefaultPointFigure: false,
    needDefaultXAxisFigure: false,
    needDefaultYAxisFigure: false,
    createPointFigures: ({ coordinates, overlay }) => {
      if (!coordinates.length) return [];
      const pt = coordinates[0];
      const ext = (overlay.extendData || {}) as {
        text?: string;
        bg?: string;
        color?: string;
        pos?: 'above' | 'below';
      };
      const isAbove = ext.pos !== 'below';
      const offsetY = isAbove ? -12 : 12;
      return [
        {
          type: 'text',
          attrs: {
            x: pt.x,
            y: pt.y + offsetY,
            text: ext.text ?? '',
            align: 'center',
            baseline: isAbove ? 'bottom' : 'top',
          },
          styles: {
            style: PolygonType.Fill,
            color: ext.color ?? '#ffffff',
            size: 10,
            weight: 'bold',
            family: 'JetBrains Mono, ui-monospace, monospace',
            backgroundColor: ext.bg ?? '#334155',
            borderRadius: 4,
            paddingLeft: 5,
            paddingRight: 5,
            paddingTop: 2,
            paddingBottom: 2,
          },
        },
      ];
    },
  });

  // 2. Horizontal Key Level / Stop / Neckline
  registerOverlay({
    name: 'smcLevel',
    totalStep: 2,
    needDefaultPointFigure: false,
    needDefaultXAxisFigure: false,
    needDefaultYAxisFigure: false,
    createPointFigures: ({ coordinates, bounding, overlay }) => {
      if (!coordinates.length) return [];
      const pt = coordinates[0];
      const ext = (overlay.extendData || {}) as {
        label?: string;
        color?: string;
        dashed?: boolean;
        fromStart?: boolean;
      };
      const color = ext.color ?? '#22d3ee';
      const startX = ext.fromStart ? 0 : Math.max(0, pt.x);
      return [
        {
          type: 'line',
          attrs: {
            coordinates: [
              { x: startX, y: pt.y },
              { x: bounding.width, y: pt.y },
            ],
          },
          styles: {
            style: ext.dashed === false ? LineType.Solid : LineType.Dashed,
            size: 1.4,
            color,
            dashedValue: [5, 4],
          },
        },
        {
          type: 'text',
          attrs: {
            x: bounding.width - 6,
            y: pt.y - 3,
            text: ext.label ?? '',
            align: 'right',
            baseline: 'bottom',
          },
          styles: {
            style: PolygonType.Fill,
            color: '#ffffff',
            size: 10,
            weight: 'bold',
            family: 'JetBrains Mono, ui-monospace, monospace',
            backgroundColor: color,
            borderRadius: 3,
            paddingLeft: 5,
            paddingRight: 5,
            paddingTop: 2,
            paddingBottom: 2,
          },
        },
      ];
    },
  });

  // 3. TradingView-style Risk-Reward Box (Entry / Stop-Loss / Target)
  registerOverlay({
    name: 'rrBox',
    totalStep: 4,
    needDefaultPointFigure: false,
    needDefaultXAxisFigure: false,
    needDefaultYAxisFigure: false,
    createPointFigures: ({ coordinates, bounding, overlay }) => {
      if (coordinates.length < 3) return [];
      const [cEntry, cStop, cTarget] = coordinates;
      const ext = (overlay.extendData || {}) as {
        label?: string;
        stopText?: string;
        targetText?: string;
      };

      const left = Math.max(8, Math.min(cEntry.x, bounding.width - 130));
      const right = Math.min(bounding.width - 6, Math.max(left + 115, cStop.x));
      const width = Math.max(70, right - left);

      const stopTop = Math.min(cEntry.y, cStop.y);
      const stopHeight = Math.max(2, Math.abs(cStop.y - cEntry.y));

      const targetTop = Math.min(cEntry.y, cTarget.y);
      const targetHeight = Math.max(2, Math.abs(cTarget.y - cEntry.y));

      return [
        {
          type: 'rect',
          attrs: {
            x: left,
            y: stopTop,
            width,
            height: stopHeight,
          },
          styles: {
            style: PolygonType.StrokeFill,
            color: 'rgba(244, 63, 94, 0.18)',
            borderColor: 'rgba(244, 63, 94, 0.72)',
            borderSize: 1,
            borderStyle: LineType.Solid,
            borderDashedValue: [2, 2],
            borderRadius: 2,
          },
        },
        {
          type: 'rect',
          attrs: {
            x: left,
            y: targetTop,
            width,
            height: targetHeight,
          },
          styles: {
            style: PolygonType.StrokeFill,
            color: 'rgba(16, 185, 129, 0.18)',
            borderColor: 'rgba(16, 185, 129, 0.72)',
            borderSize: 1,
            borderStyle: LineType.Solid,
            borderDashedValue: [2, 2],
            borderRadius: 2,
          },
        },
        {
          type: 'line',
          attrs: {
            coordinates: [
              { x: left, y: cEntry.y },
              { x: left + width, y: cEntry.y },
            ],
          },
          styles: {
            style: LineType.Dashed,
            size: 1.5,
            color: '#38bdf8',
            dashedValue: [4, 3],
          },
        },
        {
          type: 'text',
          attrs: {
            x: left + 6,
            y: cEntry.y - 3,
            text: ext.label ?? 'R:R',
            align: 'left',
            baseline: 'bottom',
          },
          styles: {
            style: PolygonType.Fill,
            color: '#ffffff',
            size: 10,
            weight: 'bold',
            family: 'JetBrains Mono, ui-monospace, monospace',
            backgroundColor: '#0284c7',
            borderRadius: 3,
            paddingLeft: 5,
            paddingRight: 5,
            paddingTop: 2,
            paddingBottom: 2,
          },
        },
        {
          type: 'text',
          attrs: {
            x: left + width - 4,
            y: cStop.y + (cStop.y < cEntry.y ? -2 : 2),
            text: ext.stopText ?? '',
            align: 'right',
            baseline: cStop.y < cEntry.y ? 'bottom' : 'top',
          },
          styles: {
            style: PolygonType.Fill,
            color: '#ffffff',
            size: 9,
            weight: 'bold',
            family: 'JetBrains Mono, ui-monospace, monospace',
            backgroundColor: '#e11d48',
            borderRadius: 3,
            paddingLeft: 4,
            paddingRight: 4,
            paddingTop: 1,
            paddingBottom: 1,
          },
        },
        {
          type: 'text',
          attrs: {
            x: left + width - 4,
            y: cTarget.y + (cTarget.y < cEntry.y ? -2 : 2),
            text: ext.targetText ?? '',
            align: 'right',
            baseline: cTarget.y < cEntry.y ? 'bottom' : 'top',
          },
          styles: {
            style: PolygonType.Fill,
            color: '#ffffff',
            size: 9,
            weight: 'bold',
            family: 'JetBrains Mono, ui-monospace, monospace',
            backgroundColor: '#059669',
            borderRadius: 3,
            paddingLeft: 4,
            paddingRight: 4,
            paddingTop: 1,
            paddingBottom: 1,
          },
        },
      ];
    },
  });
}

export interface KeyLevelOverlay {
  price: number;
  label: string;
  color: string;
  dashed?: boolean;
}

type SubIndicator = 'VOL' | 'MACD' | 'RSI' | 'NONE';

interface KLineTaChartProps {
  datasetKey: string;
  bars: OhlcvBar[];
  isDark: boolean;
  colorScheme: ColorScheme;
  swings?: SwingPoint[];
  events?: StructureEvent[];
  keyLevels?: KeyLevelOverlay[];
  rrBox?: ActiveRRBox | null;
  openPosition?: OpenPosition | null;
  closedTrades?: ClosedTrade[];
  showSmcOverlays?: boolean;
  showDrawingToolbar?: boolean;
  maskDates?: boolean;
  warmupCount?: number;
  heightClass?: string;
}

export const KLineTaChart: React.FC<KLineTaChartProps> = ({
  datasetKey,
  bars,
  isDark,
  colorScheme,
  swings = [],
  events = [],
  keyLevels = [],
  rrBox = null,
  openPosition = null,
  closedTrades = [],
  showSmcOverlays = true,
  showDrawingToolbar = true,
  maskDates = false,
  warmupCount = 0,
  heightClass = 'h-[430px] sm:h-[520px]',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<Chart | null>(null);
  const subPaneIdRef = useRef<string | null>(null);
  const lastDatasetKeyRef = useRef<string>('');
  const lastBarLenRef = useRef<number>(0);
  const tsIndexMapRef = useRef<Map<number, number>>(new Map());

  const [showMA, setShowMA] = useState(true);
  const [subInd, setSubInd] = useState<SubIndicator>('VOL');
  const [localSmcVisible, setLocalSmcVisible] = useState(true);
  const [activeTool, setActiveTool] = useState<string | null>(null);

  const effectiveSmcVisible = showSmcOverlays && localSmcVisible;

  // Build timestamp -> index map for blind date masking
  useEffect(() => {
    const map = new Map<number, number>();
    bars.forEach((b, idx) => map.set(b.timestamp, idx));
    tsIndexMapRef.current = map;
  }, [bars]);

  // 1. Initialize KLineChart v9 instance once
  useEffect(() => {
    ensureCustomOverlays();
    const el = containerRef.current;
    if (!el) return;

    const chart = init(el);
    if (!chart) return;
    chartRef.current = chart;
    chart.setPriceVolumePrecision(2, 0);
    chart.setOffsetRightDistance(75);
    chart.setBarSpace(9);

    const observer = new ResizeObserver(() => {
      chartRef.current?.resize();
    });
    observer.observe(el);

    return () => {
      observer.disconnect();
      dispose(el);
      chartRef.current = null;
      subPaneIdRef.current = null;
      lastDatasetKeyRef.current = '';
      lastBarLenRef.current = 0;
    };
  }, []);

  // 2. Apply theme, up/down colors, and blind date formatter
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    const { upHex, downHex } = getUpDownColors(colorScheme);
    const gridColor = isDark ? 'rgba(148, 163, 184, 0.08)' : 'rgba(15, 23, 42, 0.07)';
    const textColor = isDark ? '#94a3b8' : '#475569';
    const borderColor = isDark ? '#1e293b' : '#cbd5e1';

    chart.setStyles({
      grid: {
        show: true,
        horizontal: { show: true, size: 1, color: gridColor, style: LineType.Dashed, dashedValue: [3, 3] },
        vertical: { show: true, size: 1, color: gridColor, style: LineType.Dashed, dashedValue: [3, 3] },
      },
      candle: {
        bar: {
          upColor: upHex,
          downColor: downHex,
          noChangeColor: '#64748b',
          upBorderColor: upHex,
          downBorderColor: downHex,
          noChangeBorderColor: '#64748b',
          upWickColor: upHex,
          downWickColor: downHex,
          noChangeWickColor: '#64748b',
        },
        priceMark: {
          show: true,
          high: { show: false },
          low: { show: false },
          last: {
            show: true,
            upColor: upHex,
            downColor: downHex,
            noChangeColor: '#64748b',
            line: { show: true, style: LineType.Dashed, dashedValue: [3, 3], size: 1 },
            text: {
              show: true,
              size: 11,
              paddingLeft: 4,
              paddingTop: 3,
              paddingRight: 4,
              paddingBottom: 3,
              color: '#ffffff',
              family: 'JetBrains Mono, ui-monospace, monospace',
              borderRadius: 3,
            },
          },
        },
        tooltip: {
          text: {
            size: 11,
            family: 'JetBrains Mono, ui-monospace, monospace',
            color: isDark ? '#cbd5e1' : '#334155',
          },
        },
      },
      indicator: {
        ohlc: { upColor: upHex, downColor: downHex, noChangeColor: '#64748b' },
        bars: [
          {
            style: PolygonType.Fill,
            borderStyle: LineType.Solid,
            borderSize: 1,
            borderDashedValue: [2, 2],
            upColor: `${upHex}88`,
            downColor: `${downHex}88`,
            noChangeColor: '#64748b88',
          },
        ],
        lines: [
          { style: LineType.Solid, smooth: false, size: 1.3, dashedValue: [2, 2], color: '#38bdf8' },
          { style: LineType.Solid, smooth: false, size: 1.6, dashedValue: [2, 2], color: '#f59e0b' },
          { style: LineType.Solid, smooth: false, size: 1.7, dashedValue: [2, 2], color: '#a855f7' },
          { style: LineType.Solid, smooth: false, size: 1.6, dashedValue: [2, 2], color: '#94a3b8' },
        ],
        tooltip: {
          text: {
            size: 11,
            family: 'JetBrains Mono, ui-monospace, monospace',
            color: textColor,
          },
        },
      },
      xAxis: {
        axisLine: { color: borderColor },
        tickLine: { color: borderColor },
        tickText: { color: textColor, size: 10, family: 'JetBrains Mono, ui-monospace, monospace' },
      },
      yAxis: {
        axisLine: { color: borderColor },
        tickLine: { color: borderColor },
        tickText: { color: textColor, size: 10, family: 'JetBrains Mono, ui-monospace, monospace' },
      },
      separator: { size: 1, color: borderColor, fill: true },
      crosshair: {
        show: true,
        horizontal: {
          line: { color: isDark ? '#64748b' : '#94a3b8', size: 1, style: LineType.Dashed, dashedValue: [4, 4] },
          text: { color: '#ffffff', backgroundColor: isDark ? '#334155' : '#475569', size: 10, family: 'JetBrains Mono, ui-monospace, monospace' },
        },
        vertical: {
          line: { color: isDark ? '#64748b' : '#94a3b8', size: 1, style: LineType.Dashed, dashedValue: [4, 4] },
          text: { color: '#ffffff', backgroundColor: isDark ? '#334155' : '#475569', size: 10, family: 'JetBrains Mono, ui-monospace, monospace' },
        },
      },
    });

    chart.setCustomApi({
      formatDate: (_fmt, timestamp) => {
        if (maskDates) {
          const idx = tsIndexMapRef.current.get(timestamp);
          if (idx !== undefined) {
            const rel = idx - warmupCount;
            return rel >= 0 ? `Day +${rel}` : `Pre ${rel}`;
          }
          return '盲测日';
        }
        const d = new Date(timestamp);
        const y = d.getUTCFullYear();
        const m = String(d.getUTCMonth() + 1).padStart(2, '0');
        const day = String(d.getUTCDate()).padStart(2, '0');
        return `${y}-${m}-${day}`;
      },
    });
  }, [isDark, colorScheme, maskDates, warmupCount]);

  // 3. Sync Main MA indicator & Sub-pane indicator
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    if (showMA) {
      chart.createIndicator(
        { name: 'MA', calcParams: [10, 20, 50, 200] },
        true,
        { id: 'candle_pane' }
      );
      chart.overrideIndicator(
        { name: 'MA', calcParams: [10, 20, 50, 200] },
        'candle_pane'
      );
    } else {
      chart.removeIndicator('candle_pane', 'MA');
    }
  }, [showMA, datasetKey]);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    if (subPaneIdRef.current) {
      chart.removeIndicator(subPaneIdRef.current);
      subPaneIdRef.current = null;
    }
    if (subInd !== 'NONE') {
      const id = chart.createIndicator(subInd, false, { height: 92 });
      if (id) subPaneIdRef.current = id;
    }
  }, [subInd]);

  // 4. Push OHLCV bars cleanly (applyNewData on reset, updateData on bar-by-bar replay!)
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || bars.length === 0) return;

    const toKLine = (b: OhlcvBar): KLineData => ({
      timestamp: b.timestamp,
      open: b.open,
      high: b.high,
      low: b.low,
      close: b.close,
      volume: b.volume,
    });

    const isSameDataset = lastDatasetKeyRef.current === datasetKey;
    const prevLen = lastBarLenRef.current;

    if (isSameDataset && prevLen > 0 && bars.length > prevLen && bars.length - prevLen <= 10) {
      for (let i = prevLen; i < bars.length; i++) {
        chart.updateData(toKLine(bars[i]));
      }
      lastBarLenRef.current = bars.length;
    } else {
      chart.applyNewData(bars.map(toKLine));
      lastDatasetKeyRef.current = datasetKey;
      lastBarLenRef.current = bars.length;
      if (!isSameDataset) {
        chart.removeOverlay({ groupId: 'user_draw' });
        chart.setBarSpace(9);
        chart.scrollToRealTime(0);
      }
    }
  }, [bars, datasetKey]);

  // 5. Render System SMC Overlays (isolated in groupId: 'sys_smc', NEVER touches 'user_draw')
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || bars.length === 0) return;

    chart.removeOverlay({ groupId: 'sys_smc' });
    if (!effectiveSmcVisible) return;

    const latestBar = bars[bars.length - 1];
    const minVisibleIdx = Math.max(0, bars.length - 140);

    // Swing HH/HL/LH/LL tags (recent window)
    const recentSwings = swings.filter(
      (s) => s.index >= minVisibleIdx && s.index < bars.length
    );
    recentSwings.forEach((s) => {
      const b = bars[s.index];
      if (!b) return;
      const isBull = s.label === 'HH' || s.label === 'HL';
      const isBear = s.label === 'LH' || s.label === 'LL';
      const bg = isBull ? '#059669' : isBear ? '#e11d48' : '#d97706';
      chart.createOverlay(
        {
          name: 'smcTag',
          groupId: 'sys_smc',
          lock: true,
          points: [{ timestamp: b.timestamp, value: s.price }],
          extendData: {
            text: s.label,
            bg,
            pos: s.type === 'H' ? 'above' : 'below',
          },
        },
        'candle_pane'
      );
    });

    // Recent BOS / CHoCH / Sweep badges (last 6 events within visible window)
    const recentEvts = events
      .filter((e) => e.index >= minVisibleIdx && e.index < bars.length)
      .slice(-6);
    recentEvts.forEach((e) => {
      const b = bars[e.index];
      if (!b) return;
      const isUp =
        e.kind === 'BOS_UP' || e.kind === 'CHOCH_UP' || e.kind === 'BULLISH_SWEEP';
      const isSweep = e.kind === 'BEARISH_SWEEP' || e.kind === 'BULLISH_SWEEP';
      const shortText =
        e.kind === 'BOS_UP'
          ? 'BOS↑'
          : e.kind === 'BOS_DOWN'
            ? 'BOS↓'
            : e.kind === 'CHOCH_UP'
              ? 'CHoCH↑'
              : e.kind === 'CHOCH_DOWN'
                ? 'CHoCH↓'
                : e.kind === 'BEARISH_SWEEP'
                  ? '⚡扫高'
                  : '⚡扫低';
      chart.createOverlay(
        {
          name: 'smcTag',
          groupId: 'sys_smc',
          lock: true,
          points: [{ timestamp: b.timestamp, value: isUp ? b.low : b.high }],
          extendData: {
            text: shortText,
            bg: isSweep ? '#d97706' : isUp ? '#0284c7' : '#be123c',
            pos: isUp ? 'below' : 'above',
          },
        },
        'candle_pane'
      );
    });

    // Horizontal Key Levels (neckline, invalidation)
    const anchorIdx = Math.max(0, bars.length - 35);
    const anchorTs = bars[anchorIdx]?.timestamp ?? latestBar.timestamp;
    keyLevels.forEach((lvl) => {
      if (!Number.isFinite(lvl.price)) return;
      chart.createOverlay(
        {
          name: 'smcLevel',
          groupId: 'sys_smc',
          lock: true,
          points: [{ timestamp: anchorTs, value: lvl.price }],
          extendData: {
            label: lvl.label,
            color: lvl.color,
            dashed: lvl.dashed ?? true,
          },
        },
        'candle_pane'
      );
    });

    // Suggested R:R Box (when no live openPosition overrides it)
    if (rrBox && !openPosition) {
      const startIdx = Math.max(0, bars.length - 12);
      const startTs = bars[startIdx].timestamp;
      chart.createOverlay(
        {
          name: 'rrBox',
          groupId: 'sys_smc',
          lock: true,
          points: [
            { timestamp: startTs, value: rrBox.entry },
            { timestamp: latestBar.timestamp, value: rrBox.stopLoss },
            { timestamp: latestBar.timestamp, value: rrBox.target },
          ],
          extendData: {
            label: rrBox.label,
            stopText: `SL $${rrBox.stopLoss.toFixed(2)}`,
            targetText: `TP $${rrBox.target.toFixed(2)}`,
          },
        },
        'candle_pane'
      );
    }
  }, [bars, swings, events, keyLevels, rrBox, openPosition, effectiveSmcVisible]);

  // 6. Render Active Position & Closed Trade markers (groupId: 'sys_trade')
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || bars.length === 0) return;

    chart.removeOverlay({ groupId: 'sys_trade' });
    const latestBar = bars[bars.length - 1];

    if (openPosition) {
      const entryBar = bars[openPosition.entryIndex] ?? latestBar;
      chart.createOverlay(
        {
          name: 'rrBox',
          groupId: 'sys_trade',
          lock: true,
          points: [
            { timestamp: entryBar.timestamp, value: openPosition.entryPrice },
            { timestamp: latestBar.timestamp, value: openPosition.currentStop },
            { timestamp: latestBar.timestamp, value: openPosition.targetPrice },
          ],
          extendData: {
            label: `${openPosition.direction === 'short' ? '持空' : '持多'} @$${openPosition.entryPrice.toFixed(
              2
            )}`,
            stopText: `${openPosition.movedToBreakeven ? '保本SL' : 'SL'} $${openPosition.currentStop.toFixed(
              2
            )}`,
            targetText: `2.2R $${openPosition.targetPrice.toFixed(2)}`,
          },
        },
        'candle_pane'
      );

      chart.createOverlay(
        {
          name: 'smcTag',
          groupId: 'sys_trade',
          lock: true,
          points: [
            {
              timestamp: entryBar.timestamp,
              value: openPosition.direction === 'long' ? entryBar.low : entryBar.high,
            },
          ],
          extendData: {
            text: openPosition.direction === 'long' ? '开多▲' : '开空▼',
            bg: openPosition.direction === 'long' ? '#059669' : '#e11d48',
            pos: openPosition.direction === 'long' ? 'below' : 'above',
          },
        },
        'candle_pane'
      );
    }

    closedTrades.forEach((tr) => {
      const eBar = bars[tr.entryIndex];
      const xBar = bars[tr.exitIndex];
      if (eBar) {
        chart.createOverlay(
          {
            name: 'smcTag',
            groupId: 'sys_trade',
            lock: true,
            points: [
              { timestamp: eBar.timestamp, value: tr.direction === 'long' ? eBar.low : eBar.high },
            ],
            extendData: {
              text: tr.direction === 'long' ? '多▲' : '空▼',
              bg: tr.direction === 'long' ? '#047857' : '#be123c',
              pos: tr.direction === 'long' ? 'below' : 'above',
            },
          },
          'candle_pane'
        );
      }
      if (xBar) {
        chart.createOverlay(
          {
            name: 'smcTag',
            groupId: 'sys_trade',
            lock: true,
            points: [
              { timestamp: xBar.timestamp, value: tr.direction === 'long' ? xBar.high : xBar.low },
            ],
            extendData: {
              text: `${tr.exitReason === 'stop_loss' ? '止损' : '平'} ${tr.rMultiple >= 0 ? '+' : ''}${tr.rMultiple.toFixed(
                1
              )}R`,
              bg: tr.rMultiple >= 0 ? '#0284c7' : '#64748b',
              pos: tr.direction === 'long' ? 'above' : 'below',
            },
          },
          'candle_pane'
        );
      }
    });
  }, [bars, openPosition, closedTrades]);

  const startDrawing = (toolName: string) => {
    const chart = chartRef.current;
    if (!chart) return;
    setActiveTool(toolName);
    chart.createOverlay(
      {
        name: toolName,
        groupId: 'user_draw',
        onDrawEnd: () => {
          setActiveTool(null);
          return true;
        },
      },
      'candle_pane'
    );
  };

  const clearUserDrawings = () => {
    chartRef.current?.removeOverlay({ groupId: 'user_draw' });
    setActiveTool(null);
  };

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0e1522]">
      {/* Compact Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 px-2.5 py-2 text-[11px] dark:border-slate-800/80">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowMA((v) => !v)}
            className={`rounded-md px-2 py-1 font-medium transition ${
              showMA
                ? 'bg-amber-500/15 text-amber-600 ring-1 ring-amber-500/40 dark:text-amber-300'
                : 'bg-slate-100 text-slate-500 hover:text-slate-800 dark:bg-slate-800/80 dark:text-slate-400'
            }`}
          >
            MA 10/20/50/200
          </button>

          {showSmcOverlays && (
            <button
              type="button"
              onClick={() => setLocalSmcVisible((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition ${
                localSmcVisible
                  ? 'bg-cyan-500/15 text-cyan-700 ring-1 ring-cyan-500/40 dark:text-cyan-300'
                  : 'bg-slate-100 text-slate-500 dark:bg-slate-800/80 dark:text-slate-400'
              }`}
            >
              {localSmcVisible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
              <span>结构 &amp; R:R</span>
            </button>
          )}

          <div className="flex items-center overflow-hidden rounded-md border border-slate-200 dark:border-slate-700/80">
            {(['VOL', 'MACD', 'RSI', 'NONE'] as SubIndicator[]).map((ind) => (
              <button
                key={ind}
                type="button"
                onClick={() => setSubInd(ind)}
                className={`px-2 py-1 font-mono text-[10px] font-semibold transition ${
                  subInd === ind
                    ? 'bg-slate-900 text-white dark:bg-cyan-500/20 dark:text-cyan-300'
                    : 'bg-transparent text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                }`}
              >
                {ind === 'NONE' ? '无副图' : ind}
              </button>
            ))}
          </div>
        </div>

        {showDrawingToolbar && (
          <div className="flex flex-wrap items-center gap-1">
            <span className="mr-0.5 hidden items-center gap-1 text-[10px] text-slate-400 sm:inline-flex">
              <PenTool className="h-3 w-3" /> 画线:
            </span>
            <button
              type="button"
              title="画水平颈线 / 支撑阻力"
              onClick={() => startDrawing('horizontalStraightLine')}
              className={`inline-flex items-center gap-1 rounded px-2 py-1 transition ${
                activeTool === 'horizontalStraightLine'
                  ? 'bg-cyan-500 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
              }`}
            >
              <Minus className="h-3 w-3" />
              <span>水平线</span>
            </button>
            <button
              type="button"
              title="画趋势线"
              onClick={() => startDrawing('straightLine')}
              className={`inline-flex items-center gap-1 rounded px-2 py-1 transition ${
                activeTool === 'straightLine'
                  ? 'bg-cyan-500 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
              }`}
            >
              <Slash className="h-3 w-3" />
              <span>趋势线</span>
            </button>
            <button
              type="button"
              title="画斐波那契回调"
              onClick={() => startDrawing('fibonacciLine')}
              className={`inline-flex items-center gap-1 rounded px-2 py-1 transition ${
                activeTool === 'fibonacciLine'
                  ? 'bg-cyan-500 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
              }`}
            >
              <TrendingUp className="h-3 w-3" />
              <span>斐波那契</span>
            </button>
            <button
              type="button"
              title="清除自己画的线（不影响系统结构标注）"
              onClick={clearUserDrawings}
              className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-1 text-slate-500 hover:bg-rose-500/15 hover:text-rose-500 dark:bg-slate-800 dark:text-slate-400"
            >
              <Trash2 className="h-3 w-3" />
              <span className="hidden sm:inline">清画线</span>
            </button>
          </div>
        )}
      </div>

      {/* Canvas Host */}
      <div ref={containerRef} className={`${heightClass} w-full select-none`} />

      {/* Color Legend Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 bg-slate-50/70 px-3 py-1.5 text-[10px] text-slate-500 dark:border-slate-800/70 dark:bg-[#0b101b] dark:text-slate-400">
        <div className="flex flex-wrap items-center gap-3 font-mono">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-sky-400" /> MA10
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-amber-500" /> MA20
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-purple-500" /> MA50
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-slate-400" /> MA200
          </span>
        </div>
        <span>引擎: KLineChart v9 · 滚轮/双指缩放 · 右侧留白方便观察结构</span>
      </div>
    </div>
  );
};
