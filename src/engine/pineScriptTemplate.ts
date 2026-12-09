export const PINE_SCRIPT_TITLE =
  'Right-Side TA Pro — SMC 因果市场结构 & 自动风控 Pine Script v5';

export const PINE_SCRIPT_DESCRIPTION =
  '完全开源、零收费锁定的 Pine Script v5 指标脚本，所有核心参数（EMA10 / MA20 / MA50 / MA200、Left=4 / Right=3 因果波段确认、1.2×ATR14 过滤、BOS / CHoCH、Liquidity Sweep 及 0.5×ATR 结构止损 / 2.2R 目标框）与本看板 100% 一致，可直接复制到 TradingView 或 DegenView 叠加实盘图表使用。';

export const PINE_SCRIPT_USAGE_STEPS: string[] = [
  '点击下方「一键复制 Pine Script v5」，获取完整源码（无需任何付费权限或外链库）。',
  '打开 TradingView 或 DegenView 任意标的图表（推荐 AMEX:GLD、COMEX:GC1!、NASDAQ:MU、NASDAQ:NVDA 日线或周线）。',
  '点击底部「Pine 编辑器 (Pine Editor)」，清空默认代码后粘贴本脚本，点击「保存到图表 / Add to chart」。',
  '在指标设置面板中可按需开关均线、HH/HL/LH/LL 结构标签、BOS/CHoCH 虚线、Sweep 扫损箭头及自动 2.2R 盈亏比框。',
];

export const PINE_SCRIPT_V5 = `//@version=5
// ============================================================================
// Right-Side TA Pro — Causal SMC Structure, Liquidity Sweep & Risk Engine
// Open-source Pine Script v5 template synced 100% with Right-Side TA Dashboard
// Defaults: EMA10 / MA20 / MA50 / MA200 | Pivot (4, 3) | 1.2x ATR14 Swing Filter
//           1.25x Vol Breakout | 0.35 Wick Sweep | 0.5x ATR Stop | 2.2R Target
// ============================================================================
indicator(
     title           = "Right-Side TA Pro | SMC Structure & Risk Engine",
     shorttitle      = "Right-Side TA",
     overlay         = true,
     max_labels_count = 500,
     max_lines_count  = 500,
     max_boxes_count  = 100
 )

// ----------------------------------------------------------------------------
// 1. INPUT PARAMETERS (Synced with ta_config.json)
// ----------------------------------------------------------------------------
grpMA     = "1. Moving Averages (Trend Filter)"
showMAs   = input.bool(true, "Show Moving Averages", group=grpMA)
emaFastLn = input.int(10,    "EMA Fast",  minval=1, group=grpMA)
maShortLn = input.int(20,    "MA Short",  minval=1, group=grpMA)
maMidLn   = input.int(50,    "MA Mid",    minval=1, group=grpMA)
maLongLn  = input.int(200,   "MA Long",   minval=1, group=grpMA)

grpStruct    = "2. Causal Market Structure (SMC)"
pivotLeft    = input.int(4,     "Pivot Left Bars",                 minval=1, group=grpStruct)
pivotRight   = input.int(3,     "Pivot Right Bars (Causal Lag)",   minval=1, group=grpStruct)
atrLen       = input.int(14,    "ATR Period",                      minval=1, group=grpStruct)
swingAtrMult = input.float(1.2, "Min Swing Distance (x ATR14)",    step=0.1, minval=0.1, group=grpStruct)
equalTolPct  = input.float(0.3, "Equal High/Low Tolerance (%)",    step=0.05, minval=0.05, group=grpStruct) / 100.0
showSwings   = input.bool(true, "Show HH / HL / LH / LL Labels",   group=grpStruct)
showBreaks   = input.bool(true, "Show BOS & CHoCH Dashed Lines",   group=grpStruct)

grpVol        = "3. Volume Confirmation & Liquidity Sweeps"
volMaLen      = input.int(20,     "Volume MA Period",              minval=1, group=grpVol)
volBreakRatio = input.float(1.25, "Breakout Volume Ratio (x MA)",  step=0.05, minval=0.5, group=grpVol)
sweepWickMin  = input.float(0.35, "Min Sweep Wick Ratio",          step=0.05, minval=0.1, maxval=0.9, group=grpVol)
overextAtr    = input.float(2.2,  "Overextended MA20 Dist (x ATR)", step=0.1, minval=0.5, group=grpVol)
showSweeps    = input.bool(true,  "Show Bearish / Bullish Sweeps", group=grpVol)

grpRisk       = "4. Active Right-Side Setup (Entry / SL / TP)"
stopAtrBuf    = input.float(0.5,  "Structure Stop Buffer (x ATR)", step=0.1, minval=0.0, group=grpRisk)
targetRR      = input.float(2.2,  "Take-Profit Multiple (R)",      step=0.1, minval=0.5, group=grpRisk)
boxExtendBars = input.int(14,     "Setup Box Projection Bars",     minval=3, maxval=60, group=grpRisk)
showSetupBox  = input.bool(true,  "Show Entry / SL / TP Boxes",    group=grpRisk)
showHudTable  = input.bool(true,  "Show Live Status HUD",          group=grpRisk)

// ----------------------------------------------------------------------------
// 2. CORE INDICATORS & MOVING AVERAGES
// ----------------------------------------------------------------------------
ema10    = ta.ema(close, emaFastLn)
ma20     = ta.sma(close, maShortLn)
ma50     = ta.sma(close, maMidLn)
ma200    = ta.sma(close, maLongLn)
atr      = ta.atr(atrLen)
volMa    = ta.sma(volume, volMaLen)
volRatio = volMa > 0 ? volume / volMa : 1.0
highVol  = volRatio >= volBreakRatio

plot(showMAs ? ema10 : na, "EMA 10", color=color.new(#38bdf8, 15), linewidth=1)
plot(showMAs ? ma20  : na, "MA 20",  color=color.new(#f59e0b, 0),  linewidth=2)
plot(showMAs ? ma50  : na, "MA 50",  color=color.new(#a855f7, 10), linewidth=2)
plot(showMAs ? ma200 : na, "MA 200", color=color.new(#94a3b8, 25), linewidth=2)

// ----------------------------------------------------------------------------
// 3. CAUSAL SWING HIGH / LOW ENGINE (ta.pivothigh / ta.pivotlow + 1.2x ATR)
// ----------------------------------------------------------------------------
ph = ta.pivothigh(high, pivotLeft, pivotRight)
pl = ta.pivotlow(low, pivotLeft, pivotRight)

var float lastSH        = na
var int   lastSHBar     = na
var float prevSH        = na
var label lastSHLbl     = na
var bool  shBroken      = false

var float lastSL        = na
var int   lastSLBar     = na
var float prevSL        = na
var label lastSLLbl     = na
var bool  slBroken      = false

var int   lastPivotSide = 0   // 1 = Swing High, -1 = Swing Low
var int   trendDir      = 0   // 1 = Bullish Structure, -1 = Bearish Structure

// Helper to classify High vs Previous High
f_highTag(float curr, float prev, float tol) =>
    if na(prev)
        "SH"
    else if math.abs(curr - prev) / prev <= tol
        "EH"
    else
        curr > prev ? "HH" : "LH"

// Helper to classify Low vs Previous Low
f_lowTag(float curr, float prev, float tol) =>
    if na(prev)
        "SL"
    else if math.abs(curr - prev) / prev <= tol
        "EL"
    else
        curr > prev ? "HL" : "LL"

// Process Causal Swing High (confirmed pivotRight bars later, zero lookahead)
if not na(ph)
    int   phBar = bar_index - pivotRight
    float phAtr = nz(atr[pivotRight], atr)
    bool  moveOk = na(lastSL) or (ph - lastSL) >= swingAtrMult * phAtr

    if lastPivotSide != 1 and moveOk
        prevSH        := lastSH
        lastSH        := ph
        lastSHBar     := phBar
        shBroken      := false
        lastPivotSide := 1
        string tag = f_highTag(lastSH, prevSH, equalTolPct)
        if showSwings
            color tagCol = tag == "HH" ? #22c55e : tag == "LH" ? #ef4444 : #f59e0b
            lastSHLbl := label.new(
                 phBar, ph, tag,
                 xloc      = xloc.bar_index,
                 style     = label.style_label_down,
                 color     = color.new(tagCol, 82),
                 textcolor = tagCol,
                 size      = size.tiny
             )
    else if lastPivotSide == 1 and not na(lastSH) and ph > lastSH
        // Extend active leg high without overwriting previous leg reference
        lastSH    := ph
        lastSHBar := phBar
        shBroken  := false
        string tag = f_highTag(lastSH, prevSH, equalTolPct)
        if showSwings
            if not na(lastSHLbl)
                label.delete(lastSHLbl)
            color tagCol = tag == "HH" ? #22c55e : tag == "LH" ? #ef4444 : #f59e0b
            lastSHLbl := label.new(
                 phBar, ph, tag,
                 xloc      = xloc.bar_index,
                 style     = label.style_label_down,
                 color     = color.new(tagCol, 82),
                 textcolor = tagCol,
                 size      = size.tiny
             )

// Process Causal Swing Low (confirmed pivotRight bars later, zero lookahead)
if not na(pl)
    int   plBar = bar_index - pivotRight
    float plAtr = nz(atr[pivotRight], atr)
    bool  moveOk = na(lastSH) or (lastSH - pl) >= swingAtrMult * plAtr

    if lastPivotSide != -1 and moveOk
        prevSL        := lastSL
        lastSL        := pl
        lastSLBar     := plBar
        slBroken      := false
        lastPivotSide := -1
        string tag = f_lowTag(lastSL, prevSL, equalTolPct)
        if showSwings
            color tagCol = tag == "HL" ? #22c55e : tag == "LL" ? #ef4444 : #f59e0b
            lastSLLbl := label.new(
                 plBar, pl, tag,
                 xloc      = xloc.bar_index,
                 style     = label.style_label_up,
                 color     = color.new(tagCol, 82),
                 textcolor = tagCol,
                 size      = size.tiny
             )
    else if lastPivotSide == -1 and not na(lastSL) and pl < lastSL
        // Extend active leg low without overwriting previous leg reference
        lastSL    := pl
        lastSLBar := plBar
        slBroken  := false
        string tag = f_lowTag(lastSL, prevSL, equalTolPct)
        if showSwings
            if not na(lastSLLbl)
                label.delete(lastSLLbl)
            color tagCol = tag == "HL" ? #22c55e : tag == "LL" ? #ef4444 : #f59e0b
            lastSLLbl := label.new(
                 plBar, pl, tag,
                 xloc      = xloc.bar_index,
                 style     = label.style_label_up,
                 color     = color.new(tagCol, 82),
                 textcolor = tagCol,
                 size      = size.tiny
             )

// ----------------------------------------------------------------------------
// 4. BOS & CHoCH STRUCTURE BREAK DETECTION (Close-Confirmed)
// ----------------------------------------------------------------------------
bool bullBreak = not na(lastSH) and not shBroken and close > lastSH
bool bearBreak = not na(lastSL) and not slBroken and close < lastSL

if bullBreak
    bool   isChoch  = trendDir == -1
    string brkLabel = (isChoch ? "CHoCH ↑" : "BOS ↑") + (highVol ? " [Vol]" : "")
    color  brkColor = isChoch ? #22d3ee : #22c55e
    if showBreaks and not na(lastSHBar)
        line.new(
             lastSHBar, lastSH, bar_index, lastSH,
             xloc  = xloc.bar_index,
             color = brkColor,
             style = line.style_dashed,
             width = 1
         )
        int midBar = int(math.round((lastSHBar + bar_index) / 2.0))
        label.new(
             midBar, lastSH, brkLabel,
             xloc      = xloc.bar_index,
             style     = label.style_label_down,
             color     = color.new(brkColor, 85),
             textcolor = brkColor,
             size      = size.tiny
         )
    shBroken := true
    trendDir := 1

if bearBreak
    bool   isChoch  = trendDir == 1
    string brkLabel = (isChoch ? "CHoCH ↓" : "BOS ↓") + (highVol ? " [Vol]" : "")
    color  brkColor = isChoch ? #fb923c : #ef4444
    if showBreaks and not na(lastSLBar)
        line.new(
             lastSLBar, lastSL, bar_index, lastSL,
             xloc  = xloc.bar_index,
             color = brkColor,
             style = line.style_dashed,
             width = 1
         )
        int midBar = int(math.round((lastSLBar + bar_index) / 2.0))
        label.new(
             midBar, lastSL, brkLabel,
             xloc      = xloc.bar_index,
             style     = label.style_label_up,
             color     = color.new(brkColor, 85),
             textcolor = brkColor,
             size      = size.tiny
         )
    slBroken := true
    trendDir := -1

// ----------------------------------------------------------------------------
// 5. LIQUIDITY SWEEP DETECTION (Stop-Hunt Wick Rejection)
// ----------------------------------------------------------------------------
float barRange       = high - low
float upperWickRatio = barRange > 0 ? (high - math.max(open, close)) / barRange : 0.0
float lowerWickRatio = barRange > 0 ? (math.min(open, close) - low) / barRange : 0.0

bool bearSweep = not na(lastSH) and not shBroken and high > lastSH and close < lastSH and upperWickRatio >= sweepWickMin
bool bullSweep = not na(lastSL) and not slBroken and low  < lastSL and close > lastSL and lowerWickRatio >= sweepWickMin

plotshape(
     showSweeps and bearSweep,
     title     = "Bearish Liquidity Sweep",
     style     = shape.triangledown,
     location  = location.abovebar,
     color     = color.new(#f97316, 0),
     text      = "SWEEP",
     textcolor = color.new(#f97316, 0),
     size      = size.tiny
 )

plotshape(
     showSweeps and bullSweep,
     title     = "Bullish Liquidity Sweep",
     style     = shape.triangleup,
     location  = location.belowbar,
     color     = color.new(#10b981, 0),
     text      = "SWEEP",
     textcolor = color.new(#10b981, 0),
     size      = size.tiny
 )

// ----------------------------------------------------------------------------
// 6. AUTOMATIC ACTIVE RIGHT-SIDE SETUP (Entry / SL / 2.2R TP Boxes + Live R:R)
// ----------------------------------------------------------------------------
var box   rewardBox = na
var box   riskBox   = na
var line  entryLine = na
var line  slLine    = na
var line  tpLine    = na
var label rrLabel   = na

bool validLongSetup  = trendDir == 1  and not na(lastSL) and close > lastSL
bool validShortSetup = trendDir == -1 and not na(lastSH) and close < lastSH

float activeEntry  = na
float activeStop   = na
float activeTarget = na
float activeRisk   = na
string setupSide   = "WAIT"

if validLongSetup
    activeEntry  := close
    activeStop   := lastSL - stopAtrBuf * atr
    activeRisk   := activeEntry - activeStop
    activeTarget := activeRisk > 0 ? activeEntry + activeRisk * targetRR : na
    setupSide    := "LONG"
else if validShortSetup
    activeEntry  := close
    activeStop   := lastSH + stopAtrBuf * atr
    activeRisk   := activeStop - activeEntry
    activeTarget := activeRisk > 0 ? activeEntry - activeRisk * targetRR : na
    setupSide    := "SHORT"

if barstate.islast
    // Clean previous drawings on live tick updates
    if not na(rewardBox)
        box.delete(rewardBox)
    if not na(riskBox)
        box.delete(riskBox)
    if not na(entryLine)
        line.delete(entryLine)
    if not na(slLine)
        line.delete(slLine)
    if not na(tpLine)
        line.delete(tpLine)
    if not na(rrLabel)
        label.delete(rrLabel)

    if showSetupBox and not na(activeEntry) and not na(activeStop) and not na(activeTarget) and activeRisk > 0
        int xLeft  = bar_index
        int xRight = bar_index + boxExtendBars

        rewardBox := box.new(
             xLeft, math.max(activeEntry, activeTarget), xRight, math.min(activeEntry, activeTarget),
             border_color = color.new(#22c55e, 35),
             bgcolor      = color.new(#22c55e, 86)
         )
        riskBox := box.new(
             xLeft, math.max(activeEntry, activeStop), xRight, math.min(activeEntry, activeStop),
             border_color = color.new(#ef4444, 35),
             bgcolor      = color.new(#ef4444, 86)
         )

        entryLine := line.new(xLeft, activeEntry,  xRight, activeEntry,  color=#e2e8f0, style=line.style_solid,  width=1)
        slLine    := line.new(xLeft, activeStop,   xRight, activeStop,   color=#ef4444, style=line.style_dashed, width=1)
        tpLine    := line.new(xLeft, activeTarget, xRight, activeTarget, color=#22c55e, style=line.style_dashed, width=1)

        float stopPct = (activeRisk / activeEntry) * 100.0
        string slSign = setupSide == "LONG" ? "-" : "+"
        string rrText = setupSide + " Setup (" + str.tostring(targetRR, "#.#") + "R)\\n" +
             "Entry: " + str.tostring(activeEntry, format.mintick) + "\\n" +
             "SL: "    + str.tostring(activeStop, format.mintick)  + " (" + slSign + str.tostring(stopPct, "#.##") + "%)\\n" +
             "TP: "    + str.tostring(activeTarget, format.mintick)

        rrLabel := label.new(
             xRight, activeTarget, rrText,
             xloc      = xloc.bar_index,
             style     = label.style_label_left,
             color     = setupSide == "LONG" ? color.new(#15803d, 15) : color.new(#b91c1c, 15),
             textcolor = color.white,
             size      = size.small
         )

// ----------------------------------------------------------------------------
// 7. LIVE RIGHT-SIDE STATUS HUD (Top-Right Compact Table)
// ----------------------------------------------------------------------------
var table hud = table.new(position.top_right, 2, 5, bgcolor=color.new(#0f172a, 12), border_color=color.new(#334155, 25), border_width=1)

if showHudTable and barstate.islast
    bool maBull   = ema10 > ma20 and ma20 > ma50
    bool maBear   = ema10 < ma20 and ma20 < ma50
    string maTxt  = maBull ? "BULL ALIGN" : maBear ? "BEAR ALIGN" : "CHOP / MIXED"
    color  maCol  = maBull ? #22c55e : maBear ? #ef4444 : #f59e0b

    string trTxt  = trendDir == 1 ? "BULLISH (HH/HL)" : trendDir == -1 ? "BEARISH (LH/LL)" : "NEUTRAL"
    color  trCol  = trendDir == 1 ? #22c55e : trendDir == -1 ? #ef4444 : #94a3b8

    float ma20DistAtr = atr > 0 ? (close - ma20) / atr : 0.0
    bool  isOverext   = math.abs(ma20DistAtr) >= overextAtr
    string distTxt    = str.tostring(ma20DistAtr, "#.##") + " ATR" + (isOverext ? " (EXT)" : "")
    color  distCol    = isOverext ? #f97316 : #e2e8f0

    string volTxt = str.tostring(volRatio, "#.##") + "x MA20"
    color  volCol = highVol ? #38bdf8 : #cbd5e1

    string planTxt = not na(activeStop) ? setupSide + " | R:R " + str.tostring(targetRR, "#.#") : "WAIT STRUCTURE"
    color  planCol = setupSide == "LONG" ? #22c55e : setupSide == "SHORT" ? #ef4444 : #94a3b8

    table.cell(hud, 0, 0, "Structure",  text_color=#94a3b8, text_size=size.tiny, text_halign=text.align_left)
    table.cell(hud, 1, 0, trTxt,        text_color=trCol,   text_size=size.tiny, text_halign=text.align_right)
    table.cell(hud, 0, 1, "MA Filter",  text_color=#94a3b8, text_size=size.tiny, text_halign=text.align_left)
    table.cell(hud, 1, 1, maTxt,        text_color=maCol,   text_size=size.tiny, text_halign=text.align_right)
    table.cell(hud, 0, 2, "MA20 Dist",  text_color=#94a3b8, text_size=size.tiny, text_halign=text.align_left)
    table.cell(hud, 1, 2, distTxt,      text_color=distCol, text_size=size.tiny, text_halign=text.align_right)
    table.cell(hud, 0, 3, "Volume",     text_color=#94a3b8, text_size=size.tiny, text_halign=text.align_left)
    table.cell(hud, 1, 3, volTxt,       text_color=volCol,  text_size=size.tiny, text_halign=text.align_right)
    table.cell(hud, 0, 4, "Active Plan", text_color=#94a3b8, text_size=size.tiny, text_halign=text.align_left)
    table.cell(hud, 1, 4, planTxt,      text_color=planCol, text_size=size.tiny, text_halign=text.align_right)

// ----------------------------------------------------------------------------
// 8. ALERTS (Ready for TradingView Webhook / Mobile Push)
// ----------------------------------------------------------------------------
alertcondition(bullBreak, title="Right-Side Bullish BOS / CHoCH", message="Right-Side TA: Bullish Structure Break on {{ticker}} ({{interval}}) at {{close}}")
alertcondition(bearBreak, title="Right-Side Bearish BOS / CHoCH", message="Right-Side TA: Bearish Structure Break on {{ticker}} ({{interval}}) at {{close}}")
alertcondition(bearSweep, title="Bearish Liquidity Sweep",        message="Right-Side TA: Bearish Liquidity Sweep on {{ticker}} ({{interval}}) at {{close}}")
alertcondition(bullSweep, title="Bullish Liquidity Sweep",        message="Right-Side TA: Bullish Liquidity Sweep on {{ticker}} ({{interval}}) at {{close}}")
`;
