#!/usr/bin/env python3
"""
Right-Side Technical Analysis (右侧交易分析台) Pure Python 3 Stdlib ETL Pipeline.

Fetches real 10-year OHLCV market data from Yahoo Finance v8 (via curl --http1.1
with dual-host fallback) and real macro liquidity series from FRED CSV, computes
causal technical indicators, SMC market structure (swings, BOS/CHoCH, sweeps),
weekly/daily trend classification, 6-state right-side signal state machine,
dual playbooks (aggressive/conservative), and automatically scans & curates
8 real historical blind-replay cases for the Dojo.

Zero third-party dependencies (pure Python 3 standard library only).
"""

from __future__ import annotations

import argparse
import csv
import datetime as dt
import io
import json
import math
import shutil
import ssl
import subprocess
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

USER_AGENT = "Mozilla/5.0"

_CURL_BIN = shutil.which("curl")

SCRIPT_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = SCRIPT_DIR.parent
CONFIG_PATH = SCRIPT_DIR / "ta_config.json"


# ---------------------------------------------------------------------------
# HTTP & Data Fetching Helpers
# ---------------------------------------------------------------------------

def http_get(
    url: str,
    timeout: int = 20,
    retries: int = 2,
    headers: dict[str, str] | None = None,
    user_agent: str | None = USER_AGENT,
) -> bytes:
    req_headers: dict[str, str] = {}
    if user_agent:
        req_headers["User-Agent"] = user_agent
    if headers:
        req_headers.update(headers)

    ctx = ssl.create_default_context()
    last_exc: Exception | None = None

    for attempt in range(retries + 1):
        try:
            if _CURL_BIN:
                cmd = [
                    _CURL_BIN,
                    "-fsSL",
                    "--http1.1",
                    "--max-time",
                    str(timeout),
                    "--connect-timeout",
                    str(min(10, timeout)),
                ]
                if "User-Agent" in req_headers:
                    cmd.extend(["-A", req_headers["User-Agent"]])
                for hk, hv in req_headers.items():
                    if hk.lower() != "user-agent":
                        cmd.extend(["-H", f"{hk}: {hv}"])
                cmd.append(url)
                proc = subprocess.run(cmd, capture_output=True, check=False)
                if proc.returncode == 0 and proc.stdout:
                    return proc.stdout
                err_msg = (
                    proc.stderr.decode("utf-8", errors="replace").strip()
                    or f"curl exit {proc.returncode}"
                )
                raise RuntimeError(err_msg)
            req = urllib.request.Request(url, headers=req_headers)
            with urllib.request.urlopen(req, timeout=timeout, context=ctx) as resp:
                return resp.read()
        except Exception as exc:  # noqa: BLE001
            last_exc = exc
            if attempt < retries:
                time.sleep(0.8 + attempt * 0.6)

    assert last_exc is not None
    raise last_exc


def fetch_yahoo_ohlcv(symbol: str, range_str: str = "10y") -> list[dict[str, Any]]:
    """Fetch full daily OHLCV bars from Yahoo Finance v8 with dual-host fallback."""
    encoded = urllib.parse.quote(symbol, safe="")
    raw = ""
    last_err: Exception | None = None
    for host in ("query2.finance.yahoo.com", "query1.finance.yahoo.com"):
        url = f"https://{host}/v8/finance/chart/{encoded}?range={range_str}&interval=1d"
        try:
            raw = http_get(url, timeout=22, retries=1, user_agent=USER_AGENT).decode(
                "utf-8", errors="replace"
            )
            if raw:
                break
        except Exception as exc:  # noqa: BLE001
            last_err = exc
            time.sleep(0.4)

    if not raw:
        assert last_err is not None
        raise last_err

    payload = json.loads(raw)
    results = payload.get("chart", {}).get("result") or []
    if not results:
        err = payload.get("chart", {}).get("error")
        raise ValueError(f"Yahoo {symbol} returned no result: {err}")

    res = results[0]
    timestamps = res.get("timestamp") or []
    quotes = (res.get("indicators", {}).get("quote") or [{}])[0]
    opens = quotes.get("open") or []
    highs = quotes.get("high") or []
    lows = quotes.get("low") or []
    closes = quotes.get("close") or []
    volumes = quotes.get("volume") or []

    n = min(len(timestamps), len(opens), len(highs), len(lows), len(closes))
    by_date: dict[str, dict[str, Any]] = {}

    for idx in range(n):
        ts = timestamps[idx]
        o, h, l, c = opens[idx], highs[idx], lows[idx], closes[idx]
        v = volumes[idx] if idx < len(volumes) else 0
        if ts is None or o is None or h is None or l is None or c is None:
            continue
        try:
            o_f = float(o)
            h_f = float(h)
            l_f = float(l)
            c_f = float(c)
        except (TypeError, ValueError):
            continue
        if not (
            math.isfinite(o_f)
            and math.isfinite(h_f)
            and math.isfinite(l_f)
            and math.isfinite(c_f)
        ):
            continue
        if o_f <= 0 or h_f <= 0 or l_f <= 0 or c_f <= 0:
            continue

        # Enforce OHLC integrity
        h_f = max(h_f, o_f, c_f)
        l_f = min(l_f, o_f, c_f)
        if l_f <= 0:
            continue

        vol_i = 0
        if v is not None:
            try:
                v_f = float(v)
                if math.isfinite(v_f) and v_f >= 0:
                    vol_i = int(round(v_f))
            except (TypeError, ValueError):
                vol_i = 0

        ts_int = int(ts)
        date_str = dt.datetime.fromtimestamp(ts_int, tz=dt.timezone.utc).strftime(
            "%Y-%m-%d"
        )
        by_date[date_str] = {
            "date": date_str,
            "timestamp": ts_int * 1000,
            "open": round(o_f, 4),
            "high": round(h_f, 4),
            "low": round(l_f, 4),
            "close": round(c_f, 4),
            "volume": vol_i,
        }

    bars = [by_date[d] for d in sorted(by_date)]
    if not bars:
        raise ValueError(f"Yahoo {symbol} yielded zero valid OHLCV bars")
    return bars


def fetch_treasury_real_10y(years: list[int]) -> list[tuple[str, float]]:
    """Fetch official US Treasury 10Y Real TIPS yield CSV (Akamai-proof fallback for FRED DFII10)."""
    out: dict[str, float] = {}
    for yr in years:
        url = (
            f"https://home.treasury.gov/resource-center/data-chart-center/interest-rates/"
            f"daily-treasury-rates.csv/{yr}/all?type=daily_treasury_real_yield_curve"
            f"&field_tdr_date_value={yr}&page&_format=csv"
        )
        try:
            raw = http_get(url, timeout=18, retries=1).decode("utf-8", errors="replace")
        except Exception:  # noqa: BLE001
            continue
        rows = list(csv.reader(io.StringIO(raw)))
        if len(rows) < 2:
            continue
        headers = [h.strip().strip('"').upper() for h in rows[0]]
        if "10 YR" not in headers:
            continue
        col_i = headers.index("10 YR")
        for row in rows[1:]:
            if len(row) <= col_i:
                continue
            try:
                d_iso = dt.datetime.strptime(row[0].strip(), "%m/%d/%Y").date().isoformat()
                val = float(row[col_i].strip())
                if math.isfinite(val):
                    out[d_iso] = round(val, 2)
            except ValueError:
                continue
    return sorted(out.items())


def load_synced_macro_dashboard(macro_url: str) -> dict[str, Any] | None:
    """
    Sync with our upgraded Macro + Micro Liquidity Terminal v2.0 so both dashboards
    always agree on regime, score, HY OAS, TIPS, SOFR-IORB, and Reserve Buffer.
    Checks sibling repo `../trading/public/data/dashboard.json` first, then remote Pages URL.
    """
    local_candidate = PROJECT_ROOT.parent / "trading" / "public" / "data" / "dashboard.json"
    if local_candidate.exists():
        try:
            data = json.loads(local_candidate.read_text(encoding="utf-8"))
            if isinstance(data, dict) and data.get("thermometer"):
                return data
        except Exception:  # noqa: BLE001
            pass

    if macro_url:
        try:
            url = macro_url.rstrip("/") + "/data/dashboard.json"
            raw = http_get(url, timeout=15, retries=1).decode("utf-8", errors="replace")
            data = json.loads(raw)
            if isinstance(data, dict) and data.get("thermometer"):
                return data
        except Exception:  # noqa: BLE001
            pass
    return None


def fetch_fred_series(series_id: str) -> list[tuple[str, float]]:
    """Fetch a FRED CSV series (no User-Agent) and return sorted (YYYY-MM-DD, float)."""
    url = f"https://fred.stlouisfed.org/graph/fredgraph.csv?id={urllib.parse.quote(series_id)}"
    raw = http_get(url, timeout=22, retries=1, user_agent=None).decode(
        "utf-8", errors="replace"
    )
    rows = list(csv.reader(io.StringIO(raw)))
    if len(rows) < 2:
        raise ValueError(f"FRED {series_id} returned empty CSV")
    by_date: dict[str, float] = {}
    for row in rows[1:]:
        if len(row) < 2:
            continue
        d_str = row[0].strip()
        v_str = row[1].strip()
        if not d_str or v_str in ("", ".", "NaN", "nan"):
            continue
        try:
            val = float(v_str)
            if math.isfinite(val):
                by_date[d_str] = round(val, 4)
        except ValueError:
            continue
    out = [(d, by_date[d]) for d in sorted(by_date)]
    if not out:
        raise ValueError(f"FRED {series_id} had zero valid numeric rows")
    return out


def resample_weekly(daily_bars: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Resample ascending daily OHLCV bars into ISO weekly OHLCV bars."""
    if not daily_bars:
        return []
    weekly: list[dict[str, Any]] = []
    current_key: tuple[int, int] | None = None
    bucket: list[dict[str, Any]] = []

    def flush(grp: list[dict[str, Any]]) -> dict[str, Any]:
        return {
            "date": grp[-1]["date"],
            "timestamp": grp[-1]["timestamp"],
            "open": grp[0]["open"],
            "high": max(b["high"] for b in grp),
            "low": min(b["low"] for b in grp),
            "close": grp[-1]["close"],
            "volume": sum(int(b["volume"]) for b in grp),
        }

    for bar in daily_bars:
        d = dt.date.fromisoformat(bar["date"])
        iso = d.isocalendar()
        key = (iso[0], iso[1])
        if current_key is None:
            current_key = key
            bucket = [bar]
        elif key == current_key:
            bucket.append(bar)
        else:
            weekly.append(flush(bucket))
            current_key = key
            bucket = [bar]
    if bucket:
        weekly.append(flush(bucket))
    return weekly


# ---------------------------------------------------------------------------
# Causal Technical Indicators & SMC Market Structure Engine
# ---------------------------------------------------------------------------

def safe_round(val: float, digits: int = 2) -> float:
    if not math.isfinite(val):
        return 0.0
    return round(val, digits)


def price_decimals(price: float) -> int:
    if price < 10:
        return 3
    return 2


def fmt_price(price: float) -> str:
    return f"{price:.{price_decimals(price)}f}"


def compute_sma(values: list[float], period: int) -> list[float | None]:
    n = len(values)
    out: list[float | None] = [None] * n
    if period <= 0 or n < period:
        return out
    running = sum(values[:period])
    out[period - 1] = running / period
    for i in range(period, n):
        running += values[i] - values[i - period]
        out[i] = running / period
    return out


def compute_ema(values: list[float], period: int) -> list[float | None]:
    n = len(values)
    out: list[float | None] = [None] * n
    if period <= 0 or n < period:
        return out
    k = 2.0 / (period + 1.0)
    ema = sum(values[:period]) / period
    out[period - 1] = ema
    for i in range(period, n):
        ema = values[i] * k + ema * (1.0 - k)
        out[i] = ema
    return out


def compute_atr(bars: list[dict[str, Any]], period: int) -> list[float | None]:
    n = len(bars)
    out: list[float | None] = [None] * n
    if n == 0 or period <= 0:
        return out
    trs: list[float] = []
    for i, bar in enumerate(bars):
        h = bar["high"]
        l = bar["low"]
        if i == 0:
            tr = h - l
        else:
            pc = bars[i - 1]["close"]
            tr = max(h - l, abs(h - pc), abs(l - pc))
        trs.append(max(tr, 0.0))
    if n < period:
        return out
    atr = sum(trs[:period]) / period
    out[period - 1] = atr
    for i in range(period, n):
        atr = (atr * (period - 1) + trs[i]) / period
        out[i] = atr
    return out


def compute_rsi(closes: list[float], period: int) -> list[float | None]:
    n = len(closes)
    out: list[float | None] = [None] * n
    if n <= period or period <= 0:
        return out
    gains = 0.0
    losses = 0.0
    for i in range(1, period + 1):
        delta = closes[i] - closes[i - 1]
        if delta > 0:
            gains += delta
        else:
            losses += -delta
    avg_gain = gains / period
    avg_loss = losses / period
    out[period] = 100.0 if avg_loss == 0 else 100.0 - 100.0 / (1.0 + avg_gain / avg_loss)
    for i in range(period + 1, n):
        delta = closes[i] - closes[i - 1]
        gain = delta if delta > 0 else 0.0
        loss = -delta if delta < 0 else 0.0
        avg_gain = (avg_gain * (period - 1) + gain) / period
        avg_loss = (avg_loss * (period - 1) + loss) / period
        if avg_loss == 0:
            out[i] = 100.0
        else:
            rs = avg_gain / avg_loss
            out[i] = 100.0 - 100.0 / (1.0 + rs)
    return out


def compute_slope_pct(series: list[float | None], lookback: int = 5) -> list[float]:
    n = len(series)
    out = [0.0] * n
    for i in range(lookback, n):
        cur = series[i]
        prev = series[i - lookback]
        if cur is not None and prev is not None and prev > 0:
            out[i] = ((cur - prev) / prev) * 100.0
    return out


def detect_causal_swings(
    bars: list[dict[str, Any]],
    atr14: list[float | None],
    left: int = 4,
    right: int = 3,
    atr_mult: float = 1.2,
    equal_tol: float = 0.003,
) -> list[dict[str, Any]]:
    """
    Strictly causal swing pivot detector:
    - Pivot at index p is ONLY confirmed at confirm_idx = p + right.
    - Enforces alternating H / L swings filtered by >= atr_mult * ATR14[p].
    - Labels each swing HH/LH/EH/H or HL/LL/EL/L using equal_tol tolerance.
    """
    n = len(bars)
    if n < left + right + 1:
        return []

    raw_swings: list[dict[str, Any]] = []

    for confirm_idx in range(left + right, n):
        p = confirm_idx - right
        hi_p = bars[p]["high"]
        lo_p = bars[p]["low"]

        left_highs = [bars[k]["high"] for k in range(p - left, p)]
        right_highs = [bars[k]["high"] for k in range(p + 1, p + right + 1)]
        is_ph = hi_p > max(left_highs) and hi_p >= max(right_highs)

        left_lows = [bars[k]["low"] for k in range(p - left, p)]
        right_lows = [bars[k]["low"] for k in range(p + 1, p + right + 1)]
        is_pl = lo_p < min(left_lows) and lo_p <= min(right_lows)

        if not is_ph and not is_pl:
            continue

        atr_val = atr14[p]
        if atr_val is None or atr_val <= 0:
            atr_val = max(hi_p - lo_p, bars[p]["close"] * 0.01)
        min_move = atr_mult * atr_val

        # If a single bar is both PH and PL (outside bar), pick the opposite of last swing
        candidates: list[tuple[str, float]] = []
        if is_ph and is_pl:
            if raw_swings and raw_swings[-1]["type"] == "H":
                candidates.append(("L", lo_p))
            else:
                candidates.append(("H", hi_p))
        elif is_ph:
            candidates.append(("H", hi_p))
        else:
            candidates.append(("L", lo_p))

        for s_type, s_price in candidates:
            if not raw_swings:
                raw_swings.append(
                    {
                        "index": p,
                        "confirmedIndex": confirm_idx,
                        "date": bars[p]["date"],
                        "confirmedDate": bars[confirm_idx]["date"],
                        "type": s_type,
                        "label": s_type,
                        "price": safe_round(s_price, 4),
                    }
                )
                continue

            last = raw_swings[-1]
            if last["type"] == s_type:
                if (s_type == "H" and s_price > last["price"]) or (
                    s_type == "L" and s_price < last["price"]
                ):
                    raw_swings[-1] = {
                        "index": p,
                        "confirmedIndex": confirm_idx,
                        "date": bars[p]["date"],
                        "confirmedDate": bars[confirm_idx]["date"],
                        "type": s_type,
                        "label": s_type,
                        "price": safe_round(s_price, 4),
                    }
            else:
                if abs(s_price - last["price"]) >= min_move:
                    raw_swings.append(
                        {
                            "index": p,
                            "confirmedIndex": confirm_idx,
                            "date": bars[p]["date"],
                            "confirmedDate": bars[confirm_idx]["date"],
                            "type": s_type,
                            "label": s_type,
                            "price": safe_round(s_price, 4),
                        }
                    )

    # Label HH / LH / EH / HL / LL / EL causally
    last_h: float | None = None
    last_l: float | None = None
    for sw in raw_swings:
        px = sw["price"]
        if sw["type"] == "H":
            if last_h is None:
                sw["label"] = "H"
            elif abs(px - last_h) / last_h <= equal_tol:
                sw["label"] = "EH"
            elif px > last_h:
                sw["label"] = "HH"
            else:
                sw["label"] = "LH"
            last_h = px
        else:
            if last_l is None:
                sw["label"] = "L"
            elif abs(px - last_l) / last_l <= equal_tol:
                sw["label"] = "EL"
            elif px > last_l:
                sw["label"] = "HL"
            else:
                sw["label"] = "LL"
            last_l = px

    return raw_swings


def detect_structure_events(
    bars: list[dict[str, Any]],
    swings: list[dict[str, Any]],
    sweep_wick_min_ratio: float = 0.35,
) -> list[dict[str, Any]]:
    """
    Causal walk across bars to detect BOS_UP, BOS_DOWN, CHOCH_UP, CHOCH_DOWN,
    BEARISH_SWEEP, and BULLISH_SWEEP using ONLY swings with confirmedIndex <= i.
    """
    n = len(bars)
    if n == 0 or not swings:
        return []

    swings_by_confirm: dict[int, list[dict[str, Any]]] = {}
    for sw in swings:
        swings_by_confirm.setdefault(sw["confirmedIndex"], []).append(sw)

    confirmed_highs: list[dict[str, Any]] = []
    confirmed_lows: list[dict[str, Any]] = []
    broken_high_ids: set[int] = set()
    broken_low_ids: set[int] = set()
    swept_high_bars: set[tuple[int, int]] = set()
    swept_low_bars: set[tuple[int, int]] = set()

    structure_bias: str | None = None  # 'bull' | 'bear' | None
    events: list[dict[str, Any]] = []

    for i in range(n):
        if i in swings_by_confirm:
            for sw in swings_by_confirm[i]:
                if sw["type"] == "H":
                    confirmed_highs.append(sw)
                else:
                    confirmed_lows.append(sw)

        bar = bars[i]
        o, h, l, c = bar["open"], bar["high"], bar["low"], bar["close"]
        bar_range = h - l
        fired_break_up = False
        fired_break_down = False

        # Check bullish BOS / CHoCH against latest confirmed swing high
        if confirmed_highs:
            ref_h = confirmed_highs[-1]
            if ref_h["index"] not in broken_high_ids and c > ref_h["price"]:
                broken_high_ids.add(ref_h["index"])
                fired_break_up = True
                if structure_bias == "bear":
                    kind = "CHOCH_UP"
                    label = "CHoCH↑"
                    detail = (
                        f"收盘 {fmt_price(c)} 有效站上前高 {fmt_price(ref_h['price'])} "
                        f"({ref_h['date']} {ref_h['label']})，空转多结构信号"
                    )
                else:
                    kind = "BOS_UP"
                    label = "BOS↑"
                    detail = (
                        f"收盘 {fmt_price(c)} 放量突破前高 {fmt_price(ref_h['price'])} "
                        f"({ref_h['date']} {ref_h['label']})，多头结构延续"
                    )
                structure_bias = "bull"
                events.append(
                    {
                        "index": i,
                        "date": bar["date"],
                        "kind": kind,
                        "price": safe_round(c, 4),
                        "refPrice": safe_round(ref_h["price"], 4),
                        "label": label,
                        "detail": detail,
                    }
                )

        # Check bearish BOS / CHoCH against latest confirmed swing low
        if confirmed_lows:
            ref_l = confirmed_lows[-1]
            if ref_l["index"] not in broken_low_ids and c < ref_l["price"]:
                broken_low_ids.add(ref_l["index"])
                fired_break_down = True
                if structure_bias == "bull":
                    kind = "CHOCH_DOWN"
                    label = "CHoCH↓"
                    detail = (
                        f"收盘 {fmt_price(c)} 有效跌破前低 {fmt_price(ref_l['price'])} "
                        f"({ref_l['date']} {ref_l['label']})，多转空结构警报"
                    )
                else:
                    kind = "BOS_DOWN"
                    label = "BOS↓"
                    detail = (
                        f"收盘 {fmt_price(c)} 跌破前低 {fmt_price(ref_l['price'])} "
                        f"({ref_l['date']} {ref_l['label']})，空头结构延续"
                    )
                structure_bias = "bear"
                events.append(
                    {
                        "index": i,
                        "date": bar["date"],
                        "kind": kind,
                        "price": safe_round(c, 4),
                        "refPrice": safe_round(ref_l["price"], 4),
                        "label": label,
                        "detail": detail,
                    }
                )

        # Check SMC Liquidity Sweeps (pierce & reject with wick >= 35% of range)
        if bar_range > 0:
            upper_wick_ratio = (h - max(o, c)) / bar_range
            lower_wick_ratio = (min(o, c) - l) / bar_range

            if not fired_break_up and upper_wick_ratio >= sweep_wick_min_ratio:
                recent_hs = [
                    sw
                    for sw in confirmed_highs[-3:]
                    if (i - sw["index"]) <= 90 and sw["index"] not in broken_high_ids
                ]
                for ref_h in reversed(recent_hs):
                    if h > ref_h["price"] and c < ref_h["price"]:
                        key = (ref_h["index"], i // 3)
                        if key not in swept_high_bars:
                            swept_high_bars.add(key)
                            events.append(
                                {
                                    "index": i,
                                    "date": bar["date"],
                                    "kind": "BEARISH_SWEEP",
                                    "price": safe_round(h, 4),
                                    "refPrice": safe_round(ref_h["price"], 4),
                                    "label": "猎杀↓",
                                    "detail": (
                                        f"盘中冲高至 {fmt_price(h)} 刺破前高 {fmt_price(ref_h['price'])} 后"
                                        f"收回到 {fmt_price(c)}（上影占比 {upper_wick_ratio*100:.0f}%），"
                                        "空头流动性猎杀/假突破"
                                    ),
                                }
                            )
                        break

            if not fired_break_down and lower_wick_ratio >= sweep_wick_min_ratio:
                recent_ls = [
                    sw
                    for sw in confirmed_lows[-3:]
                    if (i - sw["index"]) <= 90 and sw["index"] not in broken_low_ids
                ]
                for ref_l in reversed(recent_ls):
                    if l < ref_l["price"] and c > ref_l["price"]:
                        key = (ref_l["index"], i // 3)
                        if key not in swept_low_bars:
                            swept_low_bars.add(key)
                            events.append(
                                {
                                    "index": i,
                                    "date": bar["date"],
                                    "kind": "BULLISH_SWEEP",
                                    "price": safe_round(l, 4),
                                    "refPrice": safe_round(ref_l["price"], 4),
                                    "label": "猎杀↑",
                                    "detail": (
                                        f"盘中下探至 {fmt_price(l)} 刺破前低 {fmt_price(ref_l['price'])} 后"
                                        f"收回至 {fmt_price(c)}（下影占比 {lower_wick_ratio*100:.0f}%），"
                                        "多头流动性猎杀/诱空收回"
                                    ),
                                }
                            )
                        break

    return events


def compute_indicators_bundle(
    bars: list[dict[str, Any]], cfg: dict[str, Any]
) -> dict[str, Any]:
    ind_cfg = cfg["indicators"]
    sig_cfg = cfg["signals"]
    closes = [b["close"] for b in bars]
    vols = [float(b["volume"]) for b in bars]

    ema10 = compute_ema(closes, ind_cfg["ema_fast"])
    ma20 = compute_sma(closes, ind_cfg["ma_short"])
    ma50 = compute_sma(closes, ind_cfg["ma_mid"])
    ma200 = compute_sma(closes, ind_cfg["ma_long"])
    atr14 = compute_atr(bars, ind_cfg["atr_period"])
    rsi14 = compute_rsi(closes, ind_cfg["rsi_period"])
    vol_ma20 = compute_sma(vols, ind_cfg["vol_ma_period"])
    ma20_slope5 = compute_slope_pct(ma20, 5)
    ma50_slope5 = compute_slope_pct(ma50, 5)

    swings = detect_causal_swings(
        bars,
        atr14,
        left=ind_cfg["pivot_left"],
        right=ind_cfg["pivot_right"],
        atr_mult=ind_cfg["swing_atr_mult"],
        equal_tol=ind_cfg["equal_level_tol_pct"],
    )
    events = detect_structure_events(
        bars,
        swings,
        sweep_wick_min_ratio=sig_cfg["sweep_wick_min_ratio"],
    )

    return {
        "ema10": ema10,
        "ma20": ma20,
        "ma50": ma50,
        "ma200": ma200,
        "atr14": atr14,
        "rsi14": rsi14,
        "vol_ma20": vol_ma20,
        "ma20_slope5": ma20_slope5,
        "ma50_slope5": ma50_slope5,
        "swings": swings,
        "events": events,
    }


def classify_weekly_trend(weekly_bars: list[dict[str, Any]]) -> tuple[str, str]:
    if len(weekly_bars) < 25:
        return "chop", "周线样本不足 · 震荡"
    closes = [b["close"] for b in weekly_bars]
    w_ma10 = compute_sma(closes, 10)
    w_ma20 = compute_sma(closes, 20)
    w_ma50 = compute_sma(closes, 50)
    w_slope4 = compute_slope_pct(w_ma20, 4)

    i = len(weekly_bars) - 1
    c = closes[i]
    m10 = w_ma10[i] or c
    m20 = w_ma20[i] or c
    m50 = w_ma50[i]
    sl = w_slope4[i]

    bull_ma = c > m20 and sl > 0 and (m10 >= m20 * 0.995 or (m50 is not None and c > m50))
    bear_ma = c < m20 and sl < 0 and (m10 <= m20 * 1.005 or (m50 is not None and c < m50))

    if bull_ma:
        return "bull", "周线多头趋势"
    if bear_ma:
        return "bear", "周线空头趋势"
    return "chop", "周线震荡过渡"


def classify_daily_trend_at(
    bars: list[dict[str, Any]],
    bundle: dict[str, Any],
    idx: int,
) -> tuple[str, str]:
    c = bars[idx]["close"]
    m20 = bundle["ma20"][idx]
    m50 = bundle["ma50"][idx]
    sl20 = bundle["ma20_slope5"][idx]
    sl50 = bundle["ma50_slope5"][idx]
    if m20 is None or m50 is None:
        return "chop", "日线震荡无序"

    # Gather causal swings & structure breaks up to idx
    conf_swings = [s for s in bundle["swings"] if s["confirmedIndex"] <= idx]
    conf_events = [
        e
        for e in bundle["events"]
        if e["index"] <= idx
        and e["kind"] in ("BOS_UP", "BOS_DOWN", "CHOCH_UP", "CHOCH_DOWN")
    ]
    last_struct = conf_events[-1]["kind"] if conf_events else None

    recent_hs = [s for s in conf_swings if s["type"] == "H"][-2:]
    recent_ls = [s for s in conf_swings if s["type"] == "L"][-2:]
    bull_struct = (
        last_struct in ("BOS_UP", "CHOCH_UP")
        or (recent_hs and recent_hs[-1]["label"] == "HH")
        or (recent_ls and recent_ls[-1]["label"] == "HL")
    )
    bear_struct = (
        last_struct in ("BOS_DOWN", "CHOCH_DOWN")
        or (recent_ls and recent_ls[-1]["label"] == "LL")
        or (recent_hs and recent_hs[-1]["label"] == "LH")
    )

    ma_gap = abs(m20 - m50) / m50 if m50 > 0 else 0.0

    # Clear bullish trend
    if c > m20 and m20 > m50 and sl20 > -0.15:
        return "bull", "日线多头趋势"
    # Healthy pullback inside established bull trend
    if m20 > m50 and sl50 > 0 and c > m50 and last_struct not in ("CHOCH_DOWN", "BOS_DOWN"):
        if bull_struct or ma_gap >= 0.015:
            return "bull", "日线多头趋势"
    # Early bullish reversal with CHoCH_UP above MA20
    if c > m20 and sl20 > 0.2 and last_struct in ("CHOCH_UP", "BOS_UP") and c > m50 * 0.99:
        return "bull", "日线多头趋势"

    # Clear bearish trend
    if c < m20 and m20 < m50 and sl20 < 0.15:
        return "bear", "日线空头趋势"
    # Dead-cat bounce inside established bear trend
    if m20 < m50 and sl50 < 0 and c < m50 and last_struct not in ("CHOCH_UP", "BOS_UP"):
        if bear_struct or ma_gap >= 0.015:
            return "bear", "日线空头趋势"
    # Early bearish breakdown with CHoCH_DOWN below MA20
    if c < m20 and sl20 < -0.2 and last_struct in ("CHOCH_DOWN", "BOS_DOWN") and c < m50 * 1.01:
        return "bear", "日线空头趋势"

    return "chop", "日线震荡无序"


# ---------------------------------------------------------------------------
# Macro Context & Macro Wind
# ---------------------------------------------------------------------------

def find_series_on_or_before(
    series: list[tuple[str, float]], target_date: dt.date, max_lag_days: int = 30
) -> tuple[str, float] | None:
    if not series:
        return None
    t_str = target_date.isoformat()
    for d_str, val in reversed(series):
        if d_str <= t_str:
            lag = (target_date - dt.date.fromisoformat(d_str)).days
            if lag <= max_lag_days:
                return d_str, val
            return None
    return None


def compute_macro_context(
    macro_url: str,
    dxy_bars: list[dict[str, Any]] | None,
    vix_bars: list[dict[str, Any]] | None,
    tnx_bars: list[dict[str, Any]] | None,
    soxx_bars: list[dict[str, Any]] | None,
    tips_series: list[tuple[str, float]] | None,
    hy_series: list[tuple[str, float]] | None,
    dgs10_series: list[tuple[str, float]] | None,
    generated_at: str,
    synced_macro: dict[str, Any] | None = None,
) -> dict[str, Any]:
    # DXY
    dxy_obj: dict[str, Any] = {
        "value": None,
        "change4wPct": None,
        "aboveMa20": None,
        "date": None,
    }
    if dxy_bars and len(dxy_bars) >= 21:
        closes = [b["close"] for b in dxy_bars]
        ma20 = compute_sma(closes, 20)[-1]
        latest = dxy_bars[-1]
        prev_20 = dxy_bars[-21]["close"]
        dxy_obj = {
            "value": safe_round(latest["close"], 2),
            "change4wPct": safe_round(((latest["close"] - prev_20) / prev_20) * 100.0, 2),
            "aboveMa20": bool(ma20 is not None and latest["close"] > ma20),
            "date": latest["date"],
        }

    # TIPS 10Y (DFII10)
    tips_obj: dict[str, Any] = {"value": None, "change4wPp": None, "date": None}
    if tips_series:
        lat_d, lat_v = tips_series[-1]
        prev = find_series_on_or_before(
            tips_series, dt.date.fromisoformat(lat_d) - dt.timedelta(days=28), 21
        )
        tips_obj = {
            "value": safe_round(lat_v, 2),
            "change4wPp": safe_round(lat_v - prev[1], 2) if prev else None,
            "date": lat_d,
        }

    # HY OAS (BAMLH0A0HYM2)
    hy_obj: dict[str, Any] = {"value": None, "change4wPp": None, "date": None}
    if hy_series:
        lat_d, lat_v = hy_series[-1]
        prev = find_series_on_or_before(
            hy_series, dt.date.fromisoformat(lat_d) - dt.timedelta(days=28), 21
        )
        hy_obj = {
            "value": safe_round(lat_v, 2),
            "change4wPp": safe_round(lat_v - prev[1], 2) if prev else None,
            "date": lat_d,
        }

    # VIX
    vix_obj: dict[str, Any] = {"value": None, "change1dPct": None, "date": None}
    if vix_bars and len(vix_bars) >= 2:
        lat = vix_bars[-1]
        prev = vix_bars[-2]["close"]
        vix_obj = {
            "value": safe_round(lat["close"], 2),
            "change1dPct": safe_round(((lat["close"] - prev) / prev) * 100.0, 2),
            "date": lat["date"],
        }

    # US10Y (^TNX or fallback FRED DGS10)
    us10y_obj: dict[str, Any] = {"value": None, "change4wPp": None, "date": None}
    if tnx_bars and len(tnx_bars) >= 21:
        lat_val = tnx_bars[-1]["close"]
        prev_val = tnx_bars[-21]["close"]
        if lat_val > 20.0:
            lat_val /= 10.0
            prev_val /= 10.0
        us10y_obj = {
            "value": safe_round(lat_val, 2),
            "change4wPp": safe_round(lat_val - prev_val, 2),
            "date": tnx_bars[-1]["date"],
        }
    elif dgs10_series:
        lat_d, lat_v = dgs10_series[-1]
        prev = find_series_on_or_before(
            dgs10_series, dt.date.fromisoformat(lat_d) - dt.timedelta(days=28), 21
        )
        us10y_obj = {
            "value": safe_round(lat_v, 2),
            "change4wPp": safe_round(lat_v - prev[1], 2) if prev else None,
            "date": lat_d,
        }

    # SOXX
    soxx_obj: dict[str, Any] = {
        "value": None,
        "aboveMa20": None,
        "aboveMa50": None,
        "date": None,
    }
    if soxx_bars and len(soxx_bars) >= 50:
        closes = [b["close"] for b in soxx_bars]
        ma20 = compute_sma(closes, 20)[-1]
        ma50 = compute_sma(closes, 50)[-1]
        lat = soxx_bars[-1]
        soxx_obj = {
            "value": safe_round(lat["close"], 2),
            "aboveMa20": bool(ma20 is not None and lat["close"] > ma20),
            "aboveMa50": bool(ma50 is not None and lat["close"] > ma50),
            "date": lat["date"],
        }

    # Fill HY OAS / TIPS from synced Macro Dashboard v2.0 if FRED CSV was 403-blocked
    synced_metrics = (synced_macro or {}).get("metrics") or {}
    if hy_obj["value"] is None and isinstance(synced_metrics.get("hy_oas"), dict):
        sm_hy = synced_metrics["hy_oas"]
        if sm_hy.get("latest_value") is not None:
            hy_obj = {
                "value": safe_round(float(sm_hy["latest_value"]), 2),
                "change4wPp": safe_round(float(sm_hy["change_4w"]), 2) if sm_hy.get("change_4w") is not None else None,
                "date": sm_hy.get("latest_date"),
            }
    if tips_obj["value"] is None and isinstance(synced_metrics.get("tips_10y"), dict):
        sm_t = synced_metrics["tips_10y"]
        if sm_t.get("latest_value") is not None:
            tips_obj = {
                "value": safe_round(float(sm_t["latest_value"]), 2),
                "change4wPp": safe_round(float(sm_t["change_4w"]), 2) if sm_t.get("change_4w") is not None else None,
                "date": sm_t.get("latest_date"),
            }

    # Macro Regime synthesis — prefer synced Macro+Micro Liquidity v2.0 Thermometer when available!
    liq_score: float | None = None
    sofr_iorb_bps: float | None = None
    reserve_buf_pct: float | None = None

    if synced_macro and isinstance(synced_macro.get("thermometer"), dict):
        th = synced_macro["thermometer"]
        if th.get("score") is not None and th.get("light") in ("green", "yellow", "red"):
            liq_score = safe_round(float(th["score"]), 1)
            regime_tone = str(th["light"])
            regime_label = str(th.get("regime_label") or "宏微观流动性同步")
        else:
            regime_tone = ""
            regime_label = ""
        lens = synced_macro.get("liquidity_lens") or {}
        if isinstance(lens.get("structure"), dict) and lens["structure"].get("sofr_iorb_bps") is not None:
            sofr_iorb_bps = safe_round(float(lens["structure"]["sofr_iorb_bps"]), 1)
        if isinstance(lens.get("quantity"), dict) and lens["quantity"].get("reserve_buffer_pct") is not None:
            reserve_buf_pct = safe_round(float(lens["quantity"]["reserve_buffer_pct"]), 2)
    else:
        regime_tone = ""
        regime_label = ""

    if not regime_tone:
        # Standalone fallback regime synthesis (level + momentum aware, includes TIPS 10Y & DXY!)
        stress_score = 0
        if hy_obj["value"] is not None:
            if hy_obj["value"] >= 4.2 or (hy_obj["change4wPp"] or 0) >= 0.4:
                stress_score += 2
            elif hy_obj["value"] >= 3.5 or (hy_obj["change4wPp"] or 0) >= 0.2:
                stress_score += 1
        if tips_obj["value"] is not None:
            if tips_obj["value"] >= 2.4:
                stress_score += 2
            elif tips_obj["value"] >= 2.0:
                stress_score += 1
        if us10y_obj["value"] is not None and (us10y_obj["value"] >= 4.75 or (us10y_obj["change4wPp"] or 0) >= 0.3):
            stress_score += 1
        if dxy_obj["value"] is not None and dxy_obj["value"] >= 104.5 and dxy_obj["aboveMa20"]:
            stress_score += 1
        if vix_obj["value"] is not None:
            if vix_obj["value"] >= 25:
                stress_score += 2
            elif vix_obj["value"] >= 19:
                stress_score += 1
        if soxx_obj["aboveMa50"] is False:
            stress_score += 1

        if stress_score >= 4:
            regime_label = "流动性紧缩警戒 · 防御优先"
            regime_tone = "red"
        elif stress_score >= 2:
            regime_label = "宏观分化 · 精选右侧结构"
            regime_tone = "yellow"
        else:
            regime_label = "流动性温和 · 顺势环境友好"
            regime_tone = "green"

    parts: list[str] = []
    if dxy_obj["value"] is not None:
        parts.append(
            f"DXY {dxy_obj['value']:.2f} ({dxy_obj['change4wPct']:+.1f}%/4W)"
        )
    if tips_obj["value"] is not None:
        chg = f"{tips_obj['change4wPp']:+.2f}pp" if tips_obj["change4wPp"] is not None else "--"
        parts.append(f"10Y TIPS {tips_obj['value']:.2f}% ({chg})")
    if hy_obj["value"] is not None:
        chg = f"{hy_obj['change4wPp']:+.2f}pp" if hy_obj["change4wPp"] is not None else "--"
        parts.append(f"HY OAS {hy_obj['value']:.2f}% ({chg})")
    if vix_obj["value"] is not None:
        parts.append(f"VIX {vix_obj['value']:.1f}")
    if us10y_obj["value"] is not None:
        parts.append(f"US10Y {us10y_obj['value']:.2f}%")
    if soxx_obj["value"] is not None:
        st = "多头" if (soxx_obj["aboveMa20"] and soxx_obj["aboveMa50"]) else (
            "空头" if (not soxx_obj["aboveMa20"] and not soxx_obj["aboveMa50"]) else "震荡"
        )
        parts.append(f"SOXX {st}")

    summary = " · ".join(parts) if parts else "宏观数据同步中"

    return {
        "dashboardUrl": macro_url,
        "updatedAt": generated_at,
        "regimeLabel": regime_label,
        "regimeTone": regime_tone,
        "liquidityScore": liq_score,
        "sofrIorbBps": sofr_iorb_bps,
        "reserveBufferPct": reserve_buf_pct,
        "summary": summary,
        "dxy": dxy_obj,
        "tips10y": tips_obj,
        "hyOas": hy_obj,
        "vix": vix_obj,
        "us10y": us10y_obj,
        "soxx": soxx_obj,
    }


def compute_relative_strength(
    ticker_bars: list[dict[str, Any]],
    bench_bars: list[dict[str, Any]] | None,
    benchmark_name: str | None,
) -> dict[str, Any] | None:
    if not benchmark_name or not bench_bars:
        return None
    bench_map = {b["date"]: b["close"] for b in bench_bars}
    ratios: list[float] = []
    for b in ticker_bars:
        bc = bench_map.get(b["date"])
        if bc and bc > 0:
            ratios.append(b["close"] / bc)
    if len(ratios) < 50:
        return None
    ma20 = compute_sma(ratios, 20)[-1]
    ma50 = compute_sma(ratios, 50)[-1]
    cur = ratios[-1]
    above20 = bool(ma20 is not None and cur > ma20)
    above50 = bool(ma50 is not None and cur > ma50)
    if above20 and above50:
        label = f"强于 {benchmark_name} (板块领涨)"
    elif not above20 and not above50:
        label = f"弱于 {benchmark_name} (板块跑输)"
    else:
        label = f"与 {benchmark_name} 强弱拉锯"
    return {
        "benchmark": benchmark_name,
        "ratio": safe_round(cur, 4),
        "aboveMa20": above20,
        "aboveMa50": above50,
        "label": label,
    }


def compute_macro_wind(
    category: str,
    daily_trend: str,
    macro: dict[str, Any],
    rel_strength: dict[str, Any] | None,
) -> dict[str, Any]:
    metrics: list[dict[str, str]] = []
    long_score = 0  # positive favors longs, negative favors shorts

    if category == "gold":
        dxy = macro["dxy"]
        tips = macro["tips10y"]
        vix = macro["vix"]

        if dxy["value"] is not None:
            dxy_chg = dxy["change4wPct"] or 0.0
            dxy_up = bool(dxy["aboveMa20"]) and dxy_chg > 0.3
            dxy_dn = (dxy["aboveMa20"] is False) and dxy_chg < -0.3
            if dxy_up:
                long_score -= 1
                dxy_tr = f"强势 ({dxy_chg:+.1f}%/4W · 压制黄金)"
            elif dxy_dn:
                long_score += 1
                dxy_tr = f"走弱 ({dxy_chg:+.1f}%/4W · 利好黄金)"
            else:
                dxy_tr = f"震荡 ({dxy_chg:+.1f}%/4W)"
            metrics.append(
                {"name": "美元指数 DXY", "value": f"{dxy['value']:.2f}", "trend": dxy_tr}
            )

        if tips["value"] is not None:
            t_chg = tips["change4wPp"] or 0.0
            if t_chg >= 0.12 or tips["value"] >= 2.25:
                long_score -= 1
                t_tr = f"高位压制 ({t_chg:+.2f}pp/4W · 压制无息黄金)"
            elif t_chg <= -0.12:
                long_score += 1
                t_tr = f"回落 ({t_chg:+.2f}pp/4W · 利好黄金)"
            else:
                t_tr = f"平稳 ({t_chg:+.2f}pp/4W)"
            metrics.append(
                {
                    "name": "10Y TIPS 实际利率",
                    "value": f"{tips['value']:.2f}%",
                    "trend": t_tr,
                }
            )

        if vix["value"] is not None:
            # In a Phase-1 liquidity squeeze (red regime + high real yields), high VIX causes
            # margin-call liquidation across gold too and does NOT cancel USD/TIPS headwinds.
            liq_squeeze = macro.get("regimeTone") == "red" and (tips["value"] or 0.0) >= 2.35
            v_tr = (
                "流动性紧缩高波 (谨防保证金抛压)"
                if (vix["value"] >= 22 and liq_squeeze)
                else ("避险升温 (支撑金价)" if vix["value"] >= 22 else ("低波平静" if vix["value"] <= 15 else "中性波动"))
            )
            if vix["value"] >= 22 and not liq_squeeze:
                long_score += 1
            metrics.append(
                {"name": "VIX 恐慌指数", "value": f"{vix['value']:.1f}", "trend": v_tr}
            )

        if long_score >= 1:
            long_favor, short_favor = "tailwind", "headwind"
            label = "黄金宏观顺风 (美元/利率温和)"
            detail = "美元与实际利率对金价构成顺风支撑，做多胜率高于逆势做空。"
        elif long_score <= -1:
            long_favor, short_favor = "headwind", "tailwind"
            label = "黄金宏观逆风 (强美元/高实际利率)"
            detail = "强美元与偏高实际利率对金价形成压制，顺势做空或严控追高风控。"
        else:
            long_favor, short_favor = "neutral", "neutral"
            label = "黄金宏观中性 · 以结构为主"
            detail = "美元与实际利率方向互抵，严格服从盘面均线与结构信号。"
    else:
        hy = macro["hyOas"]
        us10y = macro["us10y"]
        vix = macro["vix"]
        soxx = macro["soxx"]

        if hy["value"] is not None:
            h_chg = hy["change4wPp"] or 0.0
            if hy["value"] >= 4.2 or h_chg >= 0.35:
                long_score -= 1
                h_tr = f"信用走阔 ({h_chg:+.2f}pp/4W · 风险偏好承压)"
            elif hy["value"] <= 3.5 and h_chg <= 0.15:
                long_score += 1
                h_tr = f"信用紧缩低位 ({h_chg:+.2f}pp/4W · 风险友好)"
            else:
                h_tr = f"中性区间 ({h_chg:+.2f}pp/4W)"
            metrics.append(
                {"name": "高收益债利差 HY OAS", "value": f"{hy['value']:.2f}%", "trend": h_tr}
            )

        if us10y["value"] is not None:
            u_chg = us10y["change4wPp"] or 0.0
            if u_chg >= 0.30 or us10y["value"] >= 4.75:
                long_score -= 1
                u_tr = f"利率承压 ({u_chg:+.2f}pp/4W · 压制估值)"
            elif u_chg <= -0.20:
                long_score += 1
                u_tr = f"利率回落 ({u_chg:+.2f}pp/4W · 利好成长)"
            else:
                u_tr = f"温和 ({u_chg:+.2f}pp/4W)"
            metrics.append(
                {"name": "美国 10Y 国债收益率", "value": f"{us10y['value']:.2f}%", "trend": u_tr}
            )

        if vix["value"] is not None:
            if vix["value"] >= 24:
                long_score -= 1
                v_tr = "高波动避险 (科技股承压)"
            elif vix["value"] <= 18:
                long_score += 1
                v_tr = "低波风险偏好佳"
            else:
                v_tr = "温和波动"
            metrics.append(
                {"name": "VIX 恐慌指数", "value": f"{vix['value']:.1f}", "trend": v_tr}
            )

        if soxx["value"] is not None:
            if soxx["aboveMa20"] and soxx["aboveMa50"]:
                long_score += 1
                s_tr = "站稳 MA20 & MA50 (板块多头)"
            elif not soxx["aboveMa20"] and not soxx["aboveMa50"]:
                long_score -= 1
                s_tr = "位于 MA20 & MA50 下方 (板块弱势)"
            else:
                s_tr = "均线交错 (板块分化)"
            metrics.append(
                {"name": "半导体 ETF SOXX", "value": f"${soxx['value']:.2f}", "trend": s_tr}
            )

        if rel_strength is not None:
            if rel_strength["aboveMa20"] and rel_strength["aboveMa50"]:
                long_score += 1
            elif not rel_strength["aboveMa20"] and not rel_strength["aboveMa50"]:
                long_score -= 1
            metrics.append(
                {
                    "name": f"相对强度 /{rel_strength['benchmark']}",
                    "value": f"{rel_strength['ratio']:.4f}",
                    "trend": rel_strength["label"],
                }
            )

        if long_score >= 2:
            long_favor, short_favor = "tailwind", "headwind"
            label = "科技流动性顺风 · 板块共振"
            detail = "信用利差可控且半导体板块/相对强度偏强，优先顺势做多思路。"
        elif long_score <= -2:
            long_favor, short_favor = "headwind", "tailwind"
            label = "科技流动性逆风 · 防御/顺空"
            detail = "利率/波动率或半导体板块走弱，个股反弹宜防范遇阻回落风险。"
        else:
            long_favor, short_favor = "neutral", "neutral"
            label = "宏观与板块分化 · 严守个股结构"
            detail = "宏观因子多空参半，以个股自身均线、结构与量价为最高准绳。"

    # Tone relative to current daily trend
    if daily_trend == "bull":
        tone = "green" if long_favor == "tailwind" else ("red" if long_favor == "headwind" else "yellow")
    elif daily_trend == "bear":
        tone = "green" if short_favor == "tailwind" else ("red" if short_favor == "headwind" else "yellow")
    else:
        tone = "yellow"

    return {
        "label": label,
        "tone": tone,
        "shortFavor": short_favor,
        "longFavor": long_favor,
        "detail": detail,
        "metrics": metrics,
    }


# ---------------------------------------------------------------------------
# Signal State Machine, Dual Playbooks & Checklist
# ---------------------------------------------------------------------------

def analyze_ticker(
    ticker_cfg: dict[str, Any],
    daily: list[dict[str, Any]],
    weekly: list[dict[str, Any]],
    macro: dict[str, Any],
    soxx_bars: list[dict[str, Any]] | None,
    cfg: dict[str, Any],
) -> dict[str, Any]:
    bundle = compute_indicators_bundle(daily, cfg)
    sig_cfg = cfg["signals"]
    n = len(daily)
    i = n - 1
    bar = daily[i]
    price = bar["close"]

    ema10 = bundle["ema10"][i] or price
    ma20 = bundle["ma20"][i] or price
    ma50 = bundle["ma50"][i] or price
    ma200 = bundle["ma200"][i]
    atr14 = bundle["atr14"][i] or max(bar["high"] - bar["low"], price * 0.015)
    rsi14 = bundle["rsi14"][i] if bundle["rsi14"][i] is not None else 50.0
    vol_ma20 = bundle["vol_ma20"][i]
    ma20_slope = bundle["ma20_slope5"][i]
    ma50_slope = bundle["ma50_slope5"][i]

    # Volume ratio (guard against zero intraday/futures volume glitch)
    raw_vol = bar["volume"]
    if raw_vol <= 0 and i >= 1 and daily[i - 1]["volume"] > 0:
        raw_vol = daily[i - 1]["volume"]
    volume_ratio = (raw_vol / vol_ma20) if (vol_ma20 and vol_ma20 > 0) else 1.0

    change_1d = (
        ((price - daily[i - 1]["close"]) / daily[i - 1]["close"]) * 100.0 if i >= 1 else 0.0
    )
    change_5d = (
        ((price - daily[i - 5]["close"]) / daily[i - 5]["close"]) * 100.0 if i >= 5 else None
    )
    change_20d = (
        ((price - daily[i - 20]["close"]) / daily[i - 20]["close"]) * 100.0 if i >= 20 else None
    )

    atr_pct = (atr14 / price) * 100.0 if price > 0 else 0.0
    bias20_pct = ((price - ma20) / ma20) * 100.0 if ma20 > 0 else 0.0
    bias20_atr = (price - ma20) / atr14 if atr14 > 0 else 0.0

    weekly_trend, weekly_trend_label = classify_weekly_trend(weekly)
    daily_trend, daily_trend_label = classify_daily_trend_at(daily, bundle, i)

    rel_strength = compute_relative_strength(daily, soxx_bars, ticker_cfg.get("benchmark"))
    macro_wind = compute_macro_wind(
        ticker_cfg["category"], daily_trend, macro, rel_strength
    )

    swings = bundle["swings"]
    events = bundle["events"]

    # Key structural levels
    recent_hh = next((s["price"] for s in reversed(swings) if s["label"] in ("HH", "H")), None)
    recent_lh = next((s["price"] for s in reversed(swings) if s["label"] == "LH"), None)
    recent_hl = next((s["price"] for s in reversed(swings) if s["label"] == "HL"), None)
    recent_ll = next((s["price"] for s in reversed(swings) if s["label"] in ("LL", "L")), None)

    recent_high_swings = [s["price"] for s in swings[-12:] if s["type"] == "H"]
    recent_low_swings = [s["price"] for s in swings[-12:] if s["type"] == "L"]
    high_20 = max(b["high"] for b in daily[max(0, i - 19) : i + 1])
    low_20 = min(b["low"] for b in daily[max(0, i - 19) : i + 1])

    above_res = [p for p in recent_high_swings + [ma20, ma50, high_20] if p > price * 1.003]
    below_sup = [p for p in recent_low_swings + [ma20, ma50, low_20] if p < price * 0.997]
    resistance = min(above_res) if above_res else max(high_20, price + atr14)
    support = max(below_sup) if below_sup else min(low_20, price - atr14)

    neckline_long = recent_high_swings[-1] if recent_high_swings else high_20
    neckline_short = recent_low_swings[-1] if recent_low_swings else low_20

    # Recent events within last 5 bars
    recent_5_events = [e for e in events if e["index"] >= i - 5]
    recent_5_kinds = {e["kind"] for e in recent_5_events}
    vol_bo_ratio = sig_cfg["volume_breakout_ratio"]
    vol_pb_ratio = sig_cfg["volume_pullback_ratio"]
    overext_mult = sig_cfg["overextended_atr_mult"]
    pb_zone_atr = sig_cfg["pullback_zone_atr"]
    stop_buf = sig_cfg["stop_atr_buffer"]
    target_rr = sig_cfg["default_target_rr"]

    # Check pullback touch & reversal candle within last 3 bars
    recent_3 = daily[max(0, i - 2) : i + 1]
    touched_ma20_bull = any(
        b["low"] <= max(ema10, ma20) + pb_zone_atr * atr14 and b["low"] >= ma50 - 0.5 * atr14
        for b in recent_3
    )
    touched_ma20_bear = any(
        b["high"] >= min(ema10, ma20) - pb_zone_atr * atr14 and b["high"] <= ma50 + 0.5 * atr14
        for b in recent_3
    )
    bull_break_vol = any(
        e["kind"] in ("BOS_UP", "CHOCH_UP")
        and (
            (daily[e["index"]]["volume"] / (bundle["vol_ma20"][e["index"]] or 1.0)) >= vol_bo_ratio
            or volume_ratio >= vol_bo_ratio
        )
        for e in recent_5_events
    )
    bear_break_vol = any(
        e["kind"] in ("BOS_DOWN", "CHOCH_DOWN")
        and (
            (daily[e["index"]]["volume"] / (bundle["vol_ma20"][e["index"]] or 1.0)) >= vol_bo_ratio
            or volume_ratio >= vol_bo_ratio
        )
        for e in recent_5_events
    )
    bull_reclaim = (
        bar["close"] > bar["open"]
        and price > ema10
        and (i >= 1 and price > daily[i - 1]["high"] or volume_ratio >= 1.15)
    )
    bear_reject = (
        bar["close"] < bar["open"]
        and price < ema10
        and (i >= 1 and price < daily[i - 1]["low"] or volume_ratio >= 1.15)
    )

    # 6-state Right-Side Signal State Machine
    if daily_trend == "chop":
        signal_state = "NEUTRAL_CHOP"
        signal_label = "震荡观望 · 空仓保护"
        signal_tone = "slate"
        headline_view = (
            f"日线处于无序震荡区（MA20 {fmt_price(ma20)} 与 MA50 {fmt_price(ma50)} 缺乏单边共振），"
            f"耐心等待收盘有效突破 {fmt_price(resistance)} 或跌破 {fmt_price(support)} 后再站队。"
        )
        forbidden_action = "严禁在均线粘合震荡区频繁追涨杀跌，避免被双边扫损消耗本金。"
    elif daily_trend == "bull":
        if bias20_atr >= overext_mult:
            signal_state = "TREND_OVEREXTENDED"
            signal_label = "多头超买乖离 · 禁追高"
            signal_tone = "yellow"
            headline_view = (
                f"趋势虽强但收盘高于 MA20 达 +{bias20_atr:.1f} ATR（+{bias20_pct:.1f}%），"
                f"短线盈亏比恶化；已有底仓移动止损保护，新仓静待缩量回踩 EMA10({fmt_price(ema10)})/MA20({fmt_price(ma20)})。"
            )
            forbidden_action = "严禁在高乖离区情绪化追高，更不可因涨多而逆势摸顶做空！"
        elif (
            price > ema10
            and price > ma20
            and weekly_trend != "bear"
            and (
                bull_break_vol
                or ("BULLISH_SWEEP" in recent_5_kinds and price > ema10)
                or (touched_ma20_bull and bull_reclaim)
            )
        ):
            signal_state = "STRONG_LONG_SIGNAL"
            signal_label = "右侧顺势做多信号"
            signal_tone = "green"
            headline_view = (
                f"周/日趋势与量价结构形成右侧共振，价格站稳 EMA10({fmt_price(ema10)}) 与 MA20({fmt_price(ma20)})，"
                f"以结构 HL/MA20 下方作防守顺势看多。"
            )
            forbidden_action = "严禁逆势摸顶做空；若收盘跌破失效防线则果断止损，不扛单。"
        else:
            signal_state = "AGGRESSIVE_LONG_WATCH"
            signal_label = "多头回踩观察区"
            signal_tone = "yellow"
            headline_view = (
                f"日线维持多头结构（MA20>{fmt_price(ma50)} MA50），当前等待缩量回踩 "
                f"EMA10({fmt_price(ema10)})/MA20({fmt_price(ma20)}) 企稳阳线或放量突破 {fmt_price(neckline_long)} 确认。"
            )
            forbidden_action = "严禁在上升趋势中逆势做空；未出现右侧企稳确认前控制轻仓试错。"
    else:  # daily_trend == 'bear'
        if bias20_atr <= -overext_mult:
            signal_state = "TREND_OVEREXTENDED"
            signal_label = "空头超卖乖离 · 禁接飞刀"
            signal_tone = "yellow"
            headline_view = (
                f"空头急跌导致价格低于 MA20 达 {bias20_atr:.1f} ATR（{bias20_pct:.1f}%），"
                f"追空易遇暴力反抽；静待弱反弹回抽 EMA10({fmt_price(ema10)})/MA20({fmt_price(ma20)}) 遇阻后再评估做空。"
            )
            forbidden_action = "严禁因 RSI 超卖而左侧抄底接飞刀！亦不在极端负乖离处盲目追空。"
        elif (
            price < ema10
            and price < ma20
            and weekly_trend != "bull"
            and (
                bear_break_vol
                or ("BEARISH_SWEEP" in recent_5_kinds and price < ema10)
                or (touched_ma20_bear and bear_reject)
            )
        ):
            signal_state = "STRONG_SHORT_SIGNAL"
            signal_label = "右侧顺势做空信号"
            signal_tone = "red"
            headline_view = (
                f"空头均线压制且结构破位/反弹遇阻确认，价格受压于 EMA10({fmt_price(ema10)}) 与 MA20({fmt_price(ma20)}) 下方，"
                f"以 LH/均线上方作防守顺势做空。"
            )
            forbidden_action = "严禁左侧抄底接飞刀！未出现带量 CHoCH 向上翻多前禁止做多。"
        else:
            signal_state = "AGGRESSIVE_SHORT_WATCH"
            signal_label = "空头反弹压制观察"
            signal_tone = "orange"
            headline_view = (
                f"日线空头格局（MA20<{fmt_price(ma50)} MA50），密切观察价格反弹至 "
                f"EMA10({fmt_price(ema10)})/MA20({fmt_price(ma20)}) 压制带后的滞涨阴线或跌破 {fmt_price(neckline_short)}。"
            )
            forbidden_action = "严禁在下降趋势中把死猫跳当成反转抄底！只顺空或空仓等待。"

    # Invalidation line
    if daily_trend == "bull":
        base_inv = min(recent_hl, ma50) if recent_hl and recent_hl < price else min(support, ma50)
        inv_price = max(0.01, base_inv - 0.3 * atr14)
        inv_label = f"多头结构失效线 ({fmt_price(inv_price)})"
    elif daily_trend == "bear":
        base_inv = max(recent_lh, ma50) if recent_lh and recent_lh > price else max(resistance, ma50)
        inv_price = base_inv + 0.3 * atr14
        inv_label = f"空头结构失效线 ({fmt_price(inv_price)})"
    else:
        inv_price = support
        inv_label = f"震荡下沿观察线 ({fmt_price(inv_price)})"

    # Helper to clamp stop distance cleanly within [0.8*ATR, 2.8*ATR]
    def clamp_stop(entry: float, raw_stop: float, direction: str) -> float:
        min_dist = min(max(0.8 * atr14, entry * 0.015), entry * 0.06)
        max_dist = min(max(2.5 * atr14, entry * 0.04), entry * 0.14)
        if direction == "long":
            dist = entry - raw_stop
            dist = min(max(dist, min_dist), max_dist)
            return max(0.01, entry - dist)
        dist = raw_stop - entry
        dist = min(max(dist, min_dist), max_dist)
        return entry + dist

    def make_leg(
        style: str,
        title: str,
        direction: str,
        active: bool,
        trigger: str,
        entry_zone: str,
        entry: float,
        stop: float,
        risk_note: str,
    ) -> dict[str, Any]:
        dec = price_decimals(entry)
        e_r = safe_round(entry, dec)
        s_r = safe_round(stop, dec)
        risk = abs(e_r - s_r)
        if risk < 1e-6:
            risk = max(atr14, e_r * 0.02)
            s_r = safe_round(e_r - risk if direction == "long" else e_r + risk, dec)
        if direction == "short":
            t_r = safe_round(max(0.01, e_r - target_rr * risk), dec)
        else:
            t_r = safe_round(e_r + target_rr * risk, dec)
        stop_pct = safe_round((abs(e_r - s_r) / e_r) * 100.0, 2)
        target_pct = safe_round((abs(t_r - e_r) / e_r) * 100.0, 2)
        rr = safe_round(abs(t_r - e_r) / abs(e_r - s_r), 2)
        return {
            "style": style,
            "title": title,
            "direction": direction,
            "active": active,
            "triggerCondition": trigger,
            "entryZone": entry_zone,
            "entryPrice": e_r,
            "stopLoss": s_r,
            "stopPct": stop_pct,
            "targetPrice": t_r,
            "targetPct": target_pct,
            "rr": rr,
            "riskNote": risk_note,
        }

    # Build Dual Playbooks (Aggressive vs Conservative)
    if daily_trend == "bull":
        agg_entry = (
            price
            if (ma20 - 0.5 * atr14 <= price <= ema10 + 0.5 * atr14)
            else max(ma20, ema10)
        )
        agg_raw_stop = min(ma20, support) - stop_buf * atr14
        agg_stop = clamp_stop(agg_entry, agg_raw_stop, "long")
        agg_active = signal_state in ("AGGRESSIVE_LONG_WATCH", "STRONG_LONG_SIGNAL")
        agg_leg = make_leg(
            style="aggressive",
            title="激进顺势 · 均线回踩企稳做多",
            direction="long",
            active=agg_active,
            trigger=(
                f"回踩 EMA10({fmt_price(ema10)})~MA20({fmt_price(ma20)}) 缩量止跌并收出阳线反包"
            ),
            entry_zone=f"{fmt_price(min(ema10, ma20))} - {fmt_price(max(ema10, ma20))}",
            entry=agg_entry,
            stop=agg_stop,
            risk_note=(
                "激进单止损更紧、盈亏比更高，但存在二次下探 MA50 被扫风险，建议半仓分批。"
            ),
        )

        cons_entry = price if signal_state == "STRONG_LONG_SIGNAL" else max(neckline_long, price)
        cons_raw_stop = (recent_hl if recent_hl and recent_hl < cons_entry else support) - stop_buf * atr14
        cons_stop = clamp_stop(cons_entry, cons_raw_stop, "long")
        cons_active = signal_state == "STRONG_LONG_SIGNAL"
        cons_leg = make_leg(
            style="conservative",
            title="稳健右侧 · 放量突破前高确认做多",
            direction="long",
            active=cons_active,
            trigger=(
                f"收盘放量（量比≥{vol_bo_ratio}x）站稳前高颈线 {fmt_price(neckline_long)} 上方，确认 BOS↑"
            ),
            entry_zone=f"收盘 ≥ {fmt_price(cons_entry)}",
            entry=cons_entry,
            stop=cons_stop,
            risk_note="右侧突破确认胜率更高，但入场点高于回踩位，务必按止损距离反推仓位。",
        )
    elif daily_trend == "bear":
        agg_entry = (
            price
            if (ema10 - 0.5 * atr14 <= price <= ma20 + 0.5 * atr14)
            else min(ma20, ema10)
        )
        agg_raw_stop = max(ma20, resistance) + stop_buf * atr14
        agg_stop = clamp_stop(agg_entry, agg_raw_stop, "short")
        agg_active = signal_state in ("AGGRESSIVE_SHORT_WATCH", "STRONG_SHORT_SIGNAL")
        agg_leg = make_leg(
            style="aggressive",
            title="激进顺势 · 反弹均线遇阻试空",
            direction="short",
            active=agg_active,
            trigger=(
                f"弱反弹至 EMA10({fmt_price(ema10)})~MA20({fmt_price(ma20)}) 阻力带出现长上影或阴包阳"
            ),
            entry_zone=f"{fmt_price(min(ema10, ma20))} - {fmt_price(max(ema10, ma20))}",
            entry=agg_entry,
            stop=agg_stop,
            risk_note="激进试空需严防空头陷阱（V型逼空），触及 LH/MA20 上方止损线必须无条件离场。",
        )

        cons_entry = price if signal_state == "STRONG_SHORT_SIGNAL" else min(neckline_short, price)
        cons_raw_stop = (recent_lh if recent_lh and recent_lh > cons_entry else resistance) + stop_buf * atr14
        cons_stop = clamp_stop(cons_entry, cons_raw_stop, "short")
        cons_active = signal_state == "STRONG_SHORT_SIGNAL"
        cons_leg = make_leg(
            style="conservative",
            title="稳健右侧 · 跌破颈线确认做空",
            direction="short",
            active=cons_active,
            trigger=(
                f"收盘放量（量比≥{vol_bo_ratio}x）有效跌破前低颈线 {fmt_price(neckline_short)}，确认 BOS↓"
            ),
            entry_zone=f"收盘 ≤ {fmt_price(cons_entry)}",
            entry=cons_entry,
            stop=cons_stop,
            risk_note="等待破位确认可有效躲过绝大多数诱空陷阱，代价是放弃最顶部一段利润。",
        )
    else:  # chop
        up_entry = resistance
        up_stop = clamp_stop(up_entry, up_entry - 1.5 * atr14, "long")
        agg_leg = make_leg(
            style="aggressive",
            title="观察预案 A · 向上突破箱体转多",
            direction="wait",
            active=False,
            trigger=f"放量（≥{vol_bo_ratio}x）收盘突破箱体上沿 {fmt_price(resistance)} 且 MA20 拐头向上",
            entry_zone=f"突破 {fmt_price(resistance)} 后回踩确认",
            entry=up_entry,
            stop=up_stop,
            risk_note="当前震荡无序，此预案尚未激活，严禁提前在箱体中部赌方向。",
        )

        dn_entry = support
        dn_stop = clamp_stop(dn_entry, dn_entry + 1.5 * atr14, "short")
        cons_leg = make_leg(
            style="conservative",
            title="观察预案 B · 向下跌破箱体转空",
            direction="wait",
            active=False,
            trigger=f"放量（≥{vol_bo_ratio}x）收盘跌破箱体下沿 {fmt_price(support)} 且均线空头散发",
            entry_zone=f"跌破 {fmt_price(support)} 后反抽遇阻",
            entry=dn_entry,
            stop=dn_stop,
            risk_note="震荡期空仓本身就是高胜率策略，等待市场自己选出方向。",
        )

    # Active RR Box for chart overlay
    active_rr_box: dict[str, Any] | None = None
    if daily_trend in ("bull", "bear"):
        chosen_leg = (
            cons_leg
            if signal_state in ("STRONG_LONG_SIGNAL", "STRONG_SHORT_SIGNAL")
            else agg_leg
        )
        if chosen_leg["direction"] in ("long", "short"):
            active_rr_box = {
                "direction": chosen_leg["direction"],
                "entry": chosen_leg["entryPrice"],
                "stopLoss": chosen_leg["stopLoss"],
                "target": chosen_leg["targetPrice"],
                "rr": chosen_leg["rr"],
                "style": chosen_leg["style"],
                "label": f"{'稳健' if chosen_leg['style'] == 'conservative' else '激进'} {chosen_leg['rr']:.1f}R 计划",
                "startIndex": max(0, n - 10),
            }

    # 6-item Checklist
    weekly_ok = (weekly_trend == daily_trend) and daily_trend != "chop"
    weekly_neutral = weekly_trend == "chop" or daily_trend == "chop"
    ma_ok = (
        (daily_trend == "bull" and ma20 > ma50 and ma20_slope > 0)
        or (daily_trend == "bear" and ma20 < ma50 and ma20_slope < 0)
    )
    last_ev = events[-1] if events else None
    struct_ok = (
        (daily_trend == "bull" and last_ev is not None and last_ev["kind"] in ("BOS_UP", "CHOCH_UP", "BULLISH_SWEEP"))
        or (daily_trend == "bear" and last_ev is not None and last_ev["kind"] in ("BOS_DOWN", "CHOCH_DOWN", "BEARISH_SWEEP"))
    )
    vol_ok = (
        (signal_state in ("STRONG_LONG_SIGNAL", "STRONG_SHORT_SIGNAL") and volume_ratio >= vol_bo_ratio)
        or (signal_state in ("AGGRESSIVE_LONG_WATCH", "AGGRESSIVE_SHORT_WATCH") and volume_ratio <= vol_pb_ratio)
        or (bull_break_vol if daily_trend == "bull" else (bear_break_vol if daily_trend == "bear" else False))
    )
    bias_ok = abs(bias20_atr) < overext_mult
    macro_ok = (
        (daily_trend == "bull" and macro_wind["longFavor"] == "tailwind")
        or (daily_trend == "bear" and macro_wind["shortFavor"] == "tailwind")
    )
    macro_neutral = (
        daily_trend == "chop"
        or (daily_trend == "bull" and macro_wind["longFavor"] == "neutral")
        or (daily_trend == "bear" and macro_wind["shortFavor"] == "neutral")
    )

    checklist = [
        {
            "id": "weekly_align",
            "label": "周线大趋势同向",
            "pass": weekly_ok,
            "neutral": weekly_neutral and not weekly_ok,
            "detail": f"{weekly_trend_label} vs {daily_trend_label}",
        },
        {
            "id": "ma_structure",
            "label": "日线均线排列与斜率",
            "pass": ma_ok,
            "neutral": daily_trend == "chop",
            "detail": f"MA20 {fmt_price(ma20)} ({ma20_slope:+.2f}%/5d) / MA50 {fmt_price(ma50)} ({ma50_slope:+.2f}%/5d)",
        },
        {
            "id": "price_structure",
            "label": "SMC 市场结构确认",
            "pass": struct_ok,
            "neutral": last_ev is None,
            "detail": (
                f"最近事件: {last_ev['label']} ({last_ev['date']})"
                if last_ev
                else "近期无明显结构突破"
            ),
        },
        {
            "id": "volume_confirm",
            "label": "量价配合 (突破放量/回踩缩量)",
            "pass": vol_ok,
            "neutral": not vol_ok and (0.9 <= volume_ratio <= 1.25),
            "detail": f"当日量比 {volume_ratio:.2f}x（突破需≥{vol_bo_ratio}x，回踩宜≤{vol_pb_ratio}x）",
        },
        {
            "id": "bias_room",
            "label": "MA20 乖离空间健康",
            "pass": bias_ok,
            "neutral": False,
            "detail": f"乖离 {bias20_pct:+.1f}% ({bias20_atr:+.2f} ATR，警戒阈值 ±{overext_mult} ATR)",
        },
        {
            "id": "macro_wind",
            "label": "宏观流动性顺风",
            "pass": macro_ok,
            "neutral": macro_neutral,
            "detail": macro_wind["label"],
        },
    ]

    dec = price_decimals(price)
    return {
        "id": ticker_cfg["id"],
        "symbol": ticker_cfg["symbol"],
        "tvSymbol": ticker_cfg["tv_symbol"],
        "name": ticker_cfg["name"],
        "category": ticker_cfg["category"],
        "isPrimary": bool(ticker_cfg["is_primary"]),
        "linkedFuturesId": ticker_cfg.get("linked_futures_id"),
        "latestDate": bar["date"],
        "price": safe_round(price, dec),
        "change1dPct": safe_round(change_1d, 2),
        "change5dPct": safe_round(change_5d, 2) if change_5d is not None else None,
        "change20dPct": safe_round(change_20d, 2) if change_20d is not None else None,
        "volumeRatio": safe_round(volume_ratio, 2),
        "atr14": safe_round(atr14, dec),
        "atrPct": safe_round(atr_pct, 2),
        "rsi14": safe_round(rsi14, 1),
        "bias20Pct": safe_round(bias20_pct, 2),
        "bias20Atr": safe_round(bias20_atr, 2),
        "ema10": safe_round(ema10, dec),
        "ma20": safe_round(ma20, dec),
        "ma50": safe_round(ma50, dec),
        "ma200": safe_round(ma200, dec) if ma200 is not None else None,
        "ma20Slope5d": safe_round(ma20_slope, 2),
        "ma50Slope5d": safe_round(ma50_slope, 2),
        "dailyTrend": daily_trend,
        "dailyTrendLabel": daily_trend_label,
        "weeklyTrend": weekly_trend,
        "weeklyTrendLabel": weekly_trend_label,
        "relativeStrength": rel_strength,
        "signalState": signal_state,
        "signalLabel": signal_label,
        "signalTone": signal_tone,
        "headlineView": headline_view,
        "forbiddenAction": forbidden_action,
        "invalidationLine": {
            "price": safe_round(inv_price, dec),
            "label": inv_label,
        },
        "keyLevels": {
            "resistance": safe_round(resistance, dec),
            "support": safe_round(support, dec),
            "necklineShort": safe_round(neckline_short, dec) if neckline_short else None,
            "necklineLong": safe_round(neckline_long, dec) if neckline_long else None,
            "recentLH": safe_round(recent_lh, dec) if recent_lh else None,
            "recentLL": safe_round(recent_ll, dec) if recent_ll else None,
            "recentHH": safe_round(recent_hh, dec) if recent_hh else None,
            "recentHL": safe_round(recent_hl, dec) if recent_hl else None,
        },
        "macroWind": macro_wind,
        "checklist": checklist,
        "playbooks": {
            "aggressive": agg_leg,
            "conservative": cons_leg,
        },
        "recentSwings": swings[-20:],
        "recentEvents": events[-15:],
        "activeRRBox": active_rr_box,
    }


# ---------------------------------------------------------------------------
# Historical Dojo Case Scanner & Curator (8 Verified Real Market Cases)
# ---------------------------------------------------------------------------

def _window_overlaps(
    sym: str, start_idx: int, end_idx: int, used: list[tuple[str, int, int]], pad: int = 15
) -> bool:
    for u_sym, u_s, u_e in used:
        if u_sym == sym and not (end_idx + pad < u_s or start_idx - pad > u_e):
            return True
    return False


def _macro_snapshot_for_range(
    start_date: str,
    end_date: str,
    dxy_bars: list[dict[str, Any]] | None,
    tips_series: list[tuple[str, float]] | None,
    hy_series: list[tuple[str, float]] | None,
    vix_bars: list[dict[str, Any]] | None,
    is_gold: bool,
) -> str:
    bits: list[str] = []

    def range_val_bars(bars: list[dict[str, Any]] | None) -> tuple[float, float] | None:
        if not bars:
            return None
        sub = [b["close"] for b in bars if start_date <= b["date"] <= end_date]
        if len(sub) < 2:
            return None
        return sub[0], sub[-1]

    def range_val_series(ser: list[tuple[str, float]] | None) -> tuple[float, float] | None:
        if not ser:
            return None
        sub = [v for d, v in ser if start_date <= d <= end_date]
        if len(sub) < 2:
            return None
        return sub[0], sub[-1]

    if is_gold:
        dxy_r = range_val_bars(dxy_bars)
        if dxy_r:
            pct = ((dxy_r[1] - dxy_r[0]) / dxy_r[0]) * 100.0
            bits.append(f"同期美元指数 DXY 从 {dxy_r[0]:.1f} 变动至 {dxy_r[1]:.1f} ({pct:+.1f}%)")
        tips_r = range_val_series(tips_series)
        if tips_r:
            bits.append(f"10Y TIPS 实际利率从 {tips_r[0]:.2f}% 变动至 {tips_r[1]:.2f}%")
    else:
        hy_r = range_val_series(hy_series)
        if hy_r:
            bits.append(f"高收益债利差 HY OAS 从 {hy_r[0]:.2f}% 变动至 {hy_r[1]:.2f}%")
        vix_r = range_val_bars(vix_bars)
        if vix_r:
            bits.append(f"VIX 恐慌指数区间从 {vix_r[0]:.1f} 变动至 {vix_r[1]:.1f}")

    return "；".join(bits) if bits else "同期宏观流动性与市场风险偏好处于切换阶段"


def scan_and_curate_cases(
    bars_by_sym: dict[str, list[dict[str, Any]]],
    bundles_by_sym: dict[str, dict[str, Any]],
    dxy_bars: list[dict[str, Any]] | None,
    tips_series: list[tuple[str, float]] | None,
    hy_series: list[tuple[str, float]] | None,
    vix_bars: list[dict[str, Any]] | None,
    cfg: dict[str, Any],
) -> list[dict[str, Any]]:
    """
    Automatically scan 10-year real daily bars to select 8 textbook historical
    cases matching exact IDs case-01 .. case-08 with warmupCount = 220.
    """
    warmup = int(cfg["dojo"]["warmup_bars"])  # 220
    play_days = int(cfg["dojo"]["default_play_days"])  # 65

    ticker_names = {
        "GLD": "黄金 ETF (GLD)",
        "MU": "美光科技 (MU)",
        "NVDA": "英伟达 (NVDA)",
    }

    used_ranges: list[tuple[str, int, int]] = []

    def window_stats(sym: str, s: int, length: int) -> dict[str, Any]:
        bars = bars_by_sym[sym]
        b = bundles_by_sym[sym]
        e = s + length - 1
        win = bars[s : e + 1]
        c0 = win[0]["close"]
        c_end = win[-1]["close"]
        total_ret = (c_end - c0) / c0

        highs = [x["high"] for x in win]
        lows = [x["low"] for x in win]
        peak_val = max(highs)
        peak_rel = highs.index(peak_val)
        trough_val = min(lows)
        trough_rel = lows.index(trough_val)

        # Drawdown from peak after peak_rel
        post_peak_low = min(lows[peak_rel:])
        dd_from_peak = (post_peak_low - peak_val) / peak_val
        # Rally from trough after trough_rel
        post_trough_high = max(highs[trough_rel:])
        rally_from_trough = (post_trough_high - trough_val) / trough_val

        # First 15 bars stats
        early = win[:15]
        early_high = max(x["high"] for x in early)
        early_ret = (early[-1]["close"] - c0) / c0

        # MA metrics
        ma20_s = b["ma20"][s] or c0
        ma50_s = b["ma50"][s] or c0
        ma20_e = b["ma20"][e] or c_end
        ma50_e = b["ma50"][e] or c_end

        below_ma50_cnt = 0
        above_ma50_cnt = 0
        ma20_crosses = 0
        ma_gaps: list[float] = []
        vol_bo_cnt = 0

        for k in range(s, e + 1):
            ck = bars[k]["close"]
            m20k = b["ma20"][k] or ck
            m50k = b["ma50"][k] or ck
            if ck < m50k:
                below_ma50_cnt += 1
            else:
                above_ma50_cnt += 1
            if m50k > 0:
                ma_gaps.append(abs(m20k - m50k) / m50k)
            if k > s:
                prev_c = bars[k - 1]["close"]
                prev_m20 = b["ma20"][k - 1] or prev_c
                if (prev_c - prev_m20) * (ck - m20k) < 0:
                    ma20_crosses += 1
            vma = b["vol_ma20"][k]
            if vma and vma > 0 and bars[k]["volume"] / vma >= 1.25:
                vol_bo_cnt += 1

        sw_win = [sw for sw in b["swings"] if s <= sw["index"] <= e]
        ev_win = [ev for ev in b["events"] if s <= ev["index"] <= e]
        sw_labels = [sw["label"] for sw in sw_win]
        ev_kinds = [ev["kind"] for ev in ev_win]

        # Prior 30d high before start
        prior30_high = max(x["high"] for x in bars[max(0, s - 30) : s])

        return {
            "sym": sym,
            "s": s,
            "e": e,
            "length": length,
            "startDate": bars[s]["date"],
            "endDate": bars[e]["date"],
            "c0": c0,
            "c_end": c_end,
            "total_ret": total_ret,
            "peak_val": peak_val,
            "peak_rel": peak_rel,
            "trough_val": trough_val,
            "trough_rel": trough_rel,
            "dd_from_peak": dd_from_peak,
            "rally_from_trough": rally_from_trough,
            "early_high": early_high,
            "early_ret": early_ret,
            "ma20_s": ma20_s,
            "ma50_s": ma50_s,
            "ma20_e": ma20_e,
            "ma50_e": ma50_e,
            "below_ma50_ratio": below_ma50_cnt / length,
            "above_ma50_ratio": above_ma50_cnt / length,
            "ma20_crosses": ma20_crosses,
            "avg_ma_gap": sum(ma_gaps) / len(ma_gaps) if ma_gaps else 0.0,
            "range_pct": (peak_val - trough_val) / c0,
            "vol_bo_cnt": vol_bo_cnt,
            "sw_labels": sw_labels,
            "ev_kinds": ev_kinds,
            "prior30_high": prior30_high,
        }

    def pick_best(
        symbols: list[str],
        score_fn: Any,
        length: int = play_days,
        step: int = 5,
        min_date: str = "2018-01-01",
        max_date: str | None = None,
    ) -> dict[str, Any]:
        best_st: dict[str, Any] | None = None
        best_score = -1e9
        for sym in symbols:
            bars = bars_by_sym[sym]
            max_s = len(bars) - length
            for s in range(warmup, max_s, step):
                e = s + length - 1
                if bars[s]["date"] < min_date:
                    continue
                if max_date and bars[e]["date"] > max_date:
                    continue
                if _window_overlaps(sym, s, e, used_ranges):
                    continue
                st = window_stats(sym, s, length)
                sc = score_fn(st)
                if sc > best_score:
                    best_score = sc
                    best_st = st
        if best_st is None:
            raise RuntimeError(f"Failed to find valid case window for {symbols}")
        used_ranges.append((best_st["sym"], best_st["s"], best_st["e"]))
        return best_st

    def build_case_obj(
        case_id: str,
        code: str,
        st: dict[str, Any],
        blind_title: str,
        blind_subtitle: str,
        reveal_title: str,
        category: str,
        difficulty: str,
        macro_extra: str,
        takeaway: str,
        lesson_id: str,
    ) -> dict[str, Any]:
        sym = st["sym"]
        bars = bars_by_sym[sym]
        slice_bars = bars[st["s"] - warmup : st["s"] + st["length"]]
        assert len(slice_bars) == warmup + st["length"]
        macro_live = _macro_snapshot_for_range(
            st["startDate"],
            st["endDate"],
            dxy_bars,
            tips_series,
            hy_series,
            vix_bars,
            is_gold=(sym == "GLD"),
        )
        return {
            "id": case_id,
            "code": code,
            "blindTitle": blind_title,
            "blindSubtitle": blind_subtitle,
            "revealTitle": reveal_title,
            "category": category,
            "difficulty": difficulty,
            "symbol": sym,
            "tickerName": ticker_names[sym],
            "startDate": st["startDate"],
            "endDate": st["endDate"],
            "warmupCount": warmup,
            "playDays": st["length"],
            "macroBackdrop": f"{macro_extra}（{macro_live}）",
            "teachingTakeaway": takeaway,
            "relatedLessonId": lesson_id,
            "bars": slice_bars,
        }

    cases: list[dict[str, Any]] = []

    # ------------------------------------------------------------------
    # CASE-01: MU short_classic (bounce -> LH -> breakdown lower)
    # ------------------------------------------------------------------
    def score_case_01(st: dict[str, Any]) -> float:
        if st["total_ret"] > -0.14 or st["dd_from_peak"] > -0.22:
            return -1e6
        if st["ma20_s"] >= st["ma50_s"] * 1.03:
            return -1e6
        # Must bounce or form an early peak (bars 4..28) before breaking down
        if not (3 <= st["peak_rel"] <= 30):
            return -1e6
        sc = 0.0
        sc += abs(st["dd_from_peak"]) * 80.0
        sc += abs(st["total_ret"]) * 60.0
        if "LH" in st["sw_labels"]:
            sc += 35.0
        if "BOS_DOWN" in st["ev_kinds"]:
            sc += 30.0
        if "LL" in st["sw_labels"]:
            sc += 20.0
        if st["below_ma50_ratio"] >= 0.70:
            sc += 20.0
        # Prefer 2022 or 2024 H2 classic down legs
        if "2022-" in st["startDate"] or "2024-" in st["startDate"]:
            sc += 25.0
        return sc

    st01 = pick_best(["MU"], score_case_01, length=65, min_date="2021-06-01")
    cases.append(
        build_case_obj(
            "case-01",
            "CASE-01",
            st01,
            blind_title="训练局 #01 · 弱势反弹的关键抉择",
            blind_subtitle="均线空头排列下迎来反弹回抽，测试你的右侧顺势节奏",
            reveal_title=(
                f"美光科技 MU 经典空头反弹遇阻跌破（{st01['startDate'][:7]} ~ {st01['endDate'][:7]}，"
                f"区间 {st01['total_ret']*100:+.1f}%）"
            ),
            category="short_classic",
            difficulty="基础",
            macro_extra=(
                f"存储芯片周期下行/杀估值阶段，MU 在 {st01['startDate']} 至 {st01['endDate']} 期间"
                f"出现反弹高点 {fmt_price(st01['peak_val'])} 后形成更低高点 LH 并向下破位，最大回撤 {st01['dd_from_peak']*100:.1f}%"
            ),
            takeaway=(
                "标准右侧顺空教科书：MA20 位于 MA50 下方且斜率向下时，反抽均线滞涨即是高盈亏比做空观察点，"
                "跌破颈线形成 BOS↓ 后顺势持有、止损放于 LH 上方，切忌在下跌中继抄底。"
            ),
            lesson_id="lesson-1",
        )
    )

    # ------------------------------------------------------------------
    # CASE-02: GLD short_trap (looks like short near resistance, reverses UP)
    # ------------------------------------------------------------------
    def score_case_02(st: dict[str, Any]) -> float:
        # Starts below/near MA50 or bear/pullback MA alignment, then breaks UP strongly
        if st["total_ret"] < 0.06:
            return -1e6
        if st["ma20_s"] > st["ma50_s"] * 1.015:
            return -1e6
        if st["c0"] > st["ma50_s"] * 1.02:
            return -1e6
        if "BOS_UP" not in st["ev_kinds"] and "CHOCH_UP" not in st["ev_kinds"]:
            return -1e6
        sc = st["total_ret"] * 120.0 + st["rally_from_trough"] * 60.0
        if "CHOCH_UP" in st["ev_kinds"]:
            sc += 45.0
        if "BOS_UP" in st["ev_kinds"]:
            sc += 25.0
        if st["ma20_s"] < st["ma50_s"]:
            sc += 35.0
        # Reward an initial dip/resistance stall in first 15 bars before ripping up
        if st["trough_rel"] <= 22:
            sc += 25.0
        if st["ma20_e"] > st["ma50_e"]:
            sc += 30.0
        return sc

    st02 = pick_best(["GLD"], score_case_02, length=65, min_date="2019-01-01")
    cases.append(
        build_case_obj(
            "case-02",
            "CASE-02",
            st02,
            blind_title="训练局 #02 · 阻力位多空博弈",
            blind_subtitle="价格回抽至中期均线阻力带，是遇阻延续还是转势突破？",
            reveal_title=(
                f"黄金 GLD 诱空反转与 CHoCH 向上翻多（{st02['startDate'][:7]} ~ {st02['endDate'][:7]}，"
                f"区间 {st02['total_ret']*100:+.1f}%）"
            ),
            category="short_trap",
            difficulty="高危陷阱",
            macro_extra=(
                f"金价前期处于弱势回撤，看似反弹至 MA20/MA50 阻力带给空头机会，"
                f"随后却带量突破前高走出 {st02['total_ret']*100:+.1f}% 逼空反攻"
            ),
            takeaway=(
                "激进做空与稳健右侧的分水岭！激进派在阻力位提前埋伏试空若不严守 LH 上方止损将被直接轧空；"
                "稳健派等待跌破颈线 BOS↓ 未出现便自然躲过陷阱，待 CHoCH↑ 确认后反手顺多。"
            ),
            lesson_id="lesson-4",
        )
    )

    # ------------------------------------------------------------------
    # CASE-03: GLD short_classic (2022 strong-USD Fed-hike bear channel)
    # ------------------------------------------------------------------
    def score_case_03(st: dict[str, Any]) -> float:
        if st["total_ret"] > -0.06:
            return -1e6
        if st["below_ma50_ratio"] < 0.72:
            return -1e6
        sc = abs(st["total_ret"]) * 140.0 + abs(st["dd_from_peak"]) * 80.0
        if st["ma20_s"] < st["ma50_s"]:
            sc += 25.0
        if st["ma20_e"] < st["ma50_e"]:
            sc += 25.0
        if "LH" in st["sw_labels"]:
            sc += 30.0
        if "LL" in st["sw_labels"]:
            sc += 25.0
        if "BOS_DOWN" in st["ev_kinds"]:
            sc += 30.0
        # Strongly prioritize 2022 Fed aggressive hike cycle
        if "2022-04-01" <= st["startDate"] <= "2022-09-01":
            sc += 80.0
        return sc

    st03 = pick_best(["GLD"], score_case_03, length=65, min_date="2020-08-01")
    cases.append(
        build_case_obj(
            "case-03",
            "CASE-03",
            st03,
            blind_title="训练局 #03 · 均线通道节奏演练",
            blind_subtitle="中期均线呈单边斜率运行，考验顺势耐心与风控执行",
            reveal_title=(
                f"黄金 GLD 强美元加息周期下跌通道（{st03['startDate'][:7]} ~ {st03['endDate'][:7]}，"
                f"区间 {st03['total_ret']*100:+.1f}%）"
            ),
            category="short_classic",
            difficulty="基础",
            macro_extra=(
                f"美联储激进加息推动实际利率与美元共振飙升，GLD 全程 {st03['below_ma50_ratio']*100:.0f}% "
                f"交易日受制于 MA50 下方，区间跌幅 {st03['total_ret']*100:.1f}%"
            ),
            takeaway=(
                "宏观逆风 + 均线空头排列共振时，每次弱反弹回抽 MA20 都是极佳的顺势减多/做空节奏点；"
                "黄金并非任何时候都抗跌，必须用客观结构代替信仰。"
            ),
            lesson_id="lesson-4",
        )
    )

    # ------------------------------------------------------------------
    # CASE-04: NVDA long_classic (volume breakout + HL pullback uptrend)
    # ------------------------------------------------------------------
    def score_case_04(st: dict[str, Any]) -> float:
        if not (0.22 <= st["total_ret"] <= 0.85):
            return -1e6
        if st["above_ma50_ratio"] < 0.75:
            return -1e6
        if "BOS_UP" not in st["ev_kinds"]:
            return -1e6
        sc = st["total_ret"] * 70.0
        if "HL" in st["sw_labels"]:
            sc += 35.0
        if "HH" in st["sw_labels"]:
            sc += 30.0
        sc += min(st["vol_bo_cnt"], 12) * 3.0
        # Prefer smooth trend (not huge drawdown inside window)
        if st["dd_from_peak"] > -0.15:
            sc += 25.0
        if st["startDate"] >= "2023-01-01":
            sc += 25.0
        return sc

    st04 = pick_best(["NVDA"], score_case_04, length=65, min_date="2020-01-01")
    cases.append(
        build_case_obj(
            "case-04",
            "CASE-04",
            st04,
            blind_title="训练局 #04 · 放量突围与回踩验证",
            blind_subtitle="盘整末期出现量价异动，演练右侧跟进与移动止损策略",
            reveal_title=(
                f"英伟达 NVDA 放量突破与 HL 回踩主升浪（{st04['startDate'][:7]} ~ {st04['endDate'][:7]}，"
                f"区间 {st04['total_ret']*100:+.1f}%）"
            ),
            category="long_classic",
            difficulty="基础",
            macro_extra=(
                f"AI 算力景气周期催化资金持续流入，NVDA 从 {fmt_price(st04['c0'])} 稳步抬升至 "
                f"{fmt_price(st04['c_end'])}（+{st04['total_ret']*100:.1f}%），全程紧贴均线多头推进"
            ),
            takeaway=(
                "真正的主升浪特征是：突破前高放量、回踩 EMA10/MA20 缩量并不断抬高 HL。"
                "一旦在右侧买点上车，最忌赚一点小钱就恐高下车或逆势摸顶，应沿 HL 与 MA20 移动止损让利润奔跑。"
            ),
            lesson_id="lesson-3",
        )
    )

    # ------------------------------------------------------------------
    # CASE-05: MU or NVDA long_trap (failed breakout above prior high -> hard rollover)
    # ------------------------------------------------------------------
    def score_case_05(st: dict[str, Any]) -> float:
        # Must push above prior 30d high in first 25 bars, then roll over >= 18%
        if not (3 <= st["peak_rel"] <= 26):
            return -1e6
        if st["peak_val"] <= st["prior30_high"] * 1.005:
            return -1e6
        if st["dd_from_peak"] > -0.18:
            return -1e6
        if st["total_ret"] > -0.05:
            return -1e6
        sc = abs(st["dd_from_peak"]) * 100.0 + abs(st["total_ret"]) * 50.0
        if "BEARISH_SWEEP" in st["ev_kinds"]:
            sc += 45.0
        if "CHOCH_DOWN" in st["ev_kinds"]:
            sc += 40.0
        if "BOS_DOWN" in st["ev_kinds"]:
            sc += 25.0
        if st["ma20_s"] >= st["ma50_s"] * 0.99:
            sc += 25.0
        if st["startDate"] >= "2021-01-01":
            sc += 20.0
        return sc

    st05 = pick_best(["MU", "NVDA"], score_case_05, length=65, min_date="2020-01-01")
    cases.append(
        build_case_obj(
            "case-05",
            "CASE-05",
            st05,
            blind_title="训练局 #05 · 前高突破真伪考验",
            blind_subtitle="价格冲击阶段前高阻力带，考验突破确认与止损风控纪律",
            reveal_title=(
                f"{ticker_names[st05['sym']]} 假突破诱多与高位滑落（{st05['startDate'][:7]} ~ {st05['endDate'][:7]}，"
                f"冲高后回撤 {st05['dd_from_peak']*100:.1f}%）"
            ),
            category="long_trap",
            difficulty="高危陷阱",
            macro_extra=(
                f"行情初期突破前 30 日高点 {fmt_price(st05['prior30_high'])} 并冲高至 {fmt_price(st05['peak_val'])}，"
                f"诱使追高资金入场后迅速跌回区间并触发 CHoCH↓，自高点回撤 {st05['dd_from_peak']*100:.1f}%"
            ),
            takeaway=(
                "高乖离或无量刺破前高是最危险的诱多陷阱（Bearish Sweep）。"
                "右侧追突破必须严格检查量比与收盘站稳度，一旦收盘重新跌回前高下方并击穿防守位，立刻止损离场绝不幻想。"
            ),
            lesson_id="lesson-3",
        )
    )

    # ------------------------------------------------------------------
    # CASE-06: NVDA or MU reversal (HH/HL top transition -> first CHoCH Down)
    # ------------------------------------------------------------------
    def score_case_06(st: dict[str, Any]) -> float:
        if st["ma20_s"] <= st["ma50_s"]:
            return -1e6
        if st["c0"] <= st["ma50_s"]:
            return -1e6
        if "CHOCH_DOWN" not in st["ev_kinds"]:
            return -1e6
        if st["dd_from_peak"] > -0.18:
            return -1e6
        if st["ma20_e"] >= st["ma50_e"]:
            return -1e6
        sc = abs(st["dd_from_peak"]) * 90.0 + abs(st["total_ret"]) * 50.0
        if "LH" in st["sw_labels"]:
            sc += 35.0
        if "BOS_DOWN" in st["ev_kinds"]:
            sc += 25.0
        if 8 <= st["peak_rel"] <= 35:
            sc += 30.0
        if st["sym"] == "NVDA":
            sc += 20.0
        return sc

    st06 = pick_best(["NVDA", "MU"], score_case_06, length=65, min_date="2021-01-01")
    cases.append(
        build_case_obj(
            "case-06",
            "CASE-06",
            st06,
            blind_title="训练局 #06 · 高位结构临界点",
            blind_subtitle="强势趋势运行至高位宽幅波动区，演练趋势延续或转折应对",
            reveal_title=(
                f"{ticker_names[st06['sym']]} 高位见顶与 CHoCH 向下转势（{st06['startDate'][:7]} ~ {st06['endDate'][:7]}，"
                f"峰值回撤 {st06['dd_from_peak']*100:.1f}%）"
            ),
            category="reversal",
            difficulty="进阶",
            macro_extra=(
                f"开局仍处完整多头排列，冲高至 {fmt_price(st06['peak_val'])} 后动能衰减并率先跌破关键 HL 触发 CHoCH↓，"
                f"随后 MA20 死叉 MA50，完成由多转空的结构切换"
            ),
            takeaway=(
                "趋势不会靠猜顶结束，而是以『无法创出新高 + 有效跌破最近 HL（CHoCH↓）』正式宣告终结。"
                "看到第一个 CHoCH↓ 时，多单必须坚决兑现离场，不再把暴跌当成健康回踩去加仓摊平。"
            ),
            lesson_id="lesson-5",
        )
    )

    # ------------------------------------------------------------------
    # CASE-07: GLD chop (sideways whipsaw range, flat tangled MAs)
    # ------------------------------------------------------------------
    def score_case_07(st: dict[str, Any]) -> float:
        if abs(st["total_ret"]) > 0.035:
            return -1e6
        if not (0.04 <= st["range_pct"] <= 0.11):
            return -1e6
        if st["avg_ma_gap"] > 0.016:
            return -1e6
        if st["ma20_crosses"] < 6:
            return -1e6
        sc = (
            st["ma20_crosses"] * 12.0
            + (0.02 - st["avg_ma_gap"]) * 1800.0
            + (0.04 - abs(st["total_ret"])) * 600.0
        )
        return sc

    st07 = pick_best(["GLD"], score_case_07, length=65, min_date="2019-01-01")
    cases.append(
        build_case_obj(
            "case-07",
            "CASE-07",
            st07,
            blind_title="训练局 #07 · 均线缠绕拉锯考题",
            blind_subtitle="价格围绕中短期均线反复穿插，考验交易频率控制与空仓耐心",
            reveal_title=(
                f"黄金 GLD 无序箱体拉锯战（{st07['startDate'][:7]} ~ {st07['endDate'][:7]}，"
                f"65日净涨跌仅 {st07['total_ret']*100:+.1f}%）"
            ),
            category="chop",
            difficulty="进阶",
            macro_extra=(
                f"宏观催化真空期，GLD 在 {st07['range_pct']*100:.1f}% 窄幅箱体内反复拉锯，"
                f"收盘价 65 个交易日内穿越 MA20 多达 {st07['ma20_crosses']} 次，MA20 与 MA50 平均间距仅 {st07['avg_ma_gap']*100:.2f}%"
            ),
            takeaway=(
                "趋势系统的最大敌人就是均线缠绕的震荡市！在 MA20/MA50 粘合走平阶段，"
                "每一次『突破』都是假动作，最高级的右侧操作就是识别 NEUTRAL_CHOP 并全程空仓保护本金。"
            ),
            lesson_id="lesson-2",
        )
    )

    # ------------------------------------------------------------------
    # CASE-08: MU knife (relentless bear waterfall punishing bottom-fishers)
    # ------------------------------------------------------------------
    def score_case_08(st: dict[str, Any]) -> float:
        if st["total_ret"] > -0.24:
            return -1e6
        if st["below_ma50_ratio"] < 0.80:
            return -1e6
        sc = abs(st["total_ret"]) * 120.0 + abs(st["dd_from_peak"]) * 80.0
        ll_cnt = st["sw_labels"].count("LL")
        bos_dn_cnt = st["ev_kinds"].count("BOS_DOWN")
        sc += ll_cnt * 20.0 + bos_dn_cnt * 25.0
        if st["ma20_e"] < st["ma50_e"]:
            sc += 25.0
        return sc

    st08 = pick_best(["MU"], score_case_08, length=60, min_date="2018-06-01")
    cases.append(
        build_case_obj(
            "case-08",
            "CASE-08",
            st08,
            blind_title="训练局 #08 · 连续急挫与风控底线",
            blind_subtitle="价格大幅回落且短线乖离拉大，考验情绪克制与右侧铁律",
            reveal_title=(
                f"美光科技 MU 瀑布式连跌与接飞刀教训（{st08['startDate'][:7]} ~ {st08['endDate'][:7]}，"
                f"区间暴跌 {st08['total_ret']*100:.1f}%）"
            ),
            category="knife",
            difficulty="高危陷阱",
            macro_extra=(
                f"基本面下修与流动性退潮叠加，MU 在 60 个交易日内从 {fmt_price(st08['c0'])} 连续重挫至 "
                f"{fmt_price(st08['c_end'])}（{st08['total_ret']*100:.1f}%），全程 {st08['below_ma50_ratio']*100:.0f}% 时间位于 MA50 下方"
            ),
            takeaway=(
                "下跌趋势中『跌多了就会涨』是最致命的错觉！连续新低 LL 阶段，RSI 超卖可以一再钝化；"
                "严禁左侧伸手接飞刀，哪怕错过底部第一段 10%，也必须等到右侧结构站稳与 CHoCH↑ 再考虑做多。"
            ),
            lesson_id="lesson-5",
        )
    )

    return cases


# ---------------------------------------------------------------------------
# Main Pipeline Execution
# ---------------------------------------------------------------------------

def write_json(path: Path, payload: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(payload, ensure_ascii=False, indent=2, allow_nan=False)
    path.write_text(text + "\n", encoding="utf-8")


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Fetch live market & macro data and build Right-Side TA JSON snapshots."
    )
    parser.add_argument(
        "--output-dir",
        type=str,
        default=str(PROJECT_ROOT / "public" / "data"),
        help="Output directory for generated JSON files (default: public/data)",
    )
    args = parser.parse_args()
    out_dir = Path(args.output_dir).resolve()

    cfg = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    generated_at = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    warnings: list[str] = []

    # 1. Fetch Yahoo Finance 10y daily OHLCV
    yahoo_symbols = ["GLD", "GC=F", "MU", "NVDA", "SOXX", "DX-Y.NYB", "^VIX", "^TNX"]
    yahoo_data: dict[str, list[dict[str, Any]]] = {}

    for idx, sym in enumerate(yahoo_symbols):
        if idx > 0:
            time.sleep(0.25)
        try:
            bars = fetch_yahoo_ohlcv(sym, range_str="10y")
            yahoo_data[sym] = bars
            print(
                f"[OK] Yahoo {sym:9s}: {len(bars):4d} daily bars "
                f"({bars[0]['date']} -> {bars[-1]['date']}, last={bars[-1]['close']})"
            )
        except Exception as exc:  # noqa: BLE001
            msg = f"Yahoo {sym} fetch failed: {exc}"
            warnings.append(msg)
            print(f"[WARN] {msg}", file=sys.stderr)

    # Require core 4 tickers (with automatic carry-forward from existing snapshot on transient Yahoo glitch)
    for t_cfg in cfg["tickers"]:
        tid = t_cfg["id"]
        sym = t_cfg["symbol"]
        if sym not in yahoo_data or len(yahoo_data[sym]) < 260:
            prev_file = out_dir / "tickers" / f"{tid}.json"
            if prev_file.exists():
                try:
                    prev_payload = json.loads(prev_file.read_text(encoding="utf-8"))
                    prev_daily = prev_payload.get("daily") or []
                    if len(prev_daily) >= 260:
                        yahoo_data[sym] = prev_daily
                        warnings.append(f"Yahoo {sym} carried forward from existing snapshot ({prev_daily[-1]['date']}).")
                        continue
                except Exception:  # noqa: BLE001
                    pass
            raise RuntimeError(f"Critical ticker {sym} missing or insufficient bars")

    # 2. Fetch official US Treasury Real TIPS (Akamai-proof) + Sync Macro Liquidity Dashboard v2.0 + optional FRED
    cur_yr = dt.datetime.now(dt.timezone.utc).year
    treasury_tips = fetch_treasury_real_10y(list(range(cur_yr - 8, cur_yr + 1)))
    if treasury_tips:
        print(f"[OK] Treasury 10Y TIPS: {len(treasury_tips):4d} rows (latest {treasury_tips[-1][0]} = {treasury_tips[-1][1]})")

    synced_macro = load_synced_macro_dashboard(cfg["macro_dashboard_url"])
    if synced_macro:
        th = synced_macro.get("thermometer") or {}
        print(f"[OK] Synced Macro+Micro v2.0: score={th.get('score')} ({th.get('light')} · {th.get('regime_label')})")

    fred_data: dict[str, list[tuple[str, float]] | None] = {"DFII10": treasury_tips or None, "BAMLH0A0HYM2": None, "DGS10": None}
    for fid in ("DFII10", "BAMLH0A0HYM2", "DGS10"):
        if fid == "DFII10" and treasury_tips:
            continue
        try:
            ser = fetch_fred_series(fid)
            fred_data[fid] = ser
            print(f"[OK] FRED  {fid:12s}: {len(ser):5d} rows (latest {ser[-1][0]} = {ser[-1][1]})")
        except Exception as exc:  # noqa: BLE001
            msg = f"FRED {fid} unavailable ({exc}); using Treasury/synced fallback."
            warnings.append(msg)
            print(f"[WARN] {msg}", file=sys.stderr)

    # 3. Compute Macro Context (synchronized with Macro+Micro v2.0)
    macro_ctx = compute_macro_context(
        macro_url=cfg["macro_dashboard_url"],
        dxy_bars=yahoo_data.get("DX-Y.NYB"),
        vix_bars=yahoo_data.get("^VIX"),
        tnx_bars=yahoo_data.get("^TNX"),
        soxx_bars=yahoo_data.get("SOXX"),
        tips_series=fred_data.get("DFII10"),
        hy_series=fred_data.get("BAMLH0A0HYM2"),
        dgs10_series=fred_data.get("DGS10"),
        generated_at=generated_at,
        synced_macro=synced_macro,
    )

    # 4. Analyze each ticker & write public/data/tickers/{id}.json
    ticker_summaries: dict[str, Any] = {}
    bundles_by_sym: dict[str, dict[str, Any]] = {}
    primary_order: list[str] = []

    for t_cfg in cfg["tickers"]:
        tid = t_cfg["id"]
        sym = t_cfg["symbol"]
        daily = yahoo_data[sym]
        weekly = resample_weekly(daily)
        bundles_by_sym[sym] = compute_indicators_bundle(daily, cfg)

        summary = analyze_ticker(
            ticker_cfg=t_cfg,
            daily=daily,
            weekly=weekly,
            macro=macro_ctx,
            soxx_bars=yahoo_data.get("SOXX"),
            cfg=cfg,
        )
        ticker_summaries[tid] = summary
        if t_cfg.get("is_primary"):
            primary_order.append(tid)

        history_payload = {
            "id": tid,
            "symbol": sym,
            "tvSymbol": t_cfg["tv_symbol"],
            "name": t_cfg["name"],
            "updatedAt": generated_at,
            "daily": daily,
            "weekly": weekly,
        }
        write_json(out_dir / "tickers" / f"{tid}.json", history_payload)

    # 5. Write public/data/dashboard.json
    dashboard_payload = {
        "generatedAt": generated_at,
        "dataSources": [
            "Yahoo Finance v8 OHLCV (GLD, GC=F, MU, NVDA, SOXX, DX-Y.NYB, ^VIX, ^TNX)",
            "FRED St. Louis Fed CSV (DFII10, BAMLH0A0HYM2, DGS10)",
        ],
        "warnings": warnings,
        "config": {
            "indicators": cfg["indicators"],
            "signals": cfg["signals"],
        },
        "macro": macro_ctx,
        "tickers": ticker_summaries,
        "primaryOrder": primary_order,
    }
    write_json(out_dir / "dashboard.json", dashboard_payload)

    # 6. Scan & Curate 8 Real Historical Dojo Cases -> public/data/cases.json
    cases = scan_and_curate_cases(
        bars_by_sym=yahoo_data,
        bundles_by_sym=bundles_by_sym,
        dxy_bars=yahoo_data.get("DX-Y.NYB"),
        tips_series=fred_data.get("DFII10"),
        hy_series=fred_data.get("BAMLH0A0HYM2"),
        vix_bars=yahoo_data.get("^VIX"),
        cfg=cfg,
    )
    cases_payload = {
        "generatedAt": generated_at,
        "cases": cases,
    }
    write_json(out_dir / "cases.json", cases_payload)

    # 7. Concise summary printout
    print("\n=== LATEST SIGNALS SUMMARY ===")
    for tid in ("gld", "gc", "mu", "nvda"):
        s = ticker_summaries[tid]
        print(
            f"  {s['symbol']:5s} | {s['latestDate']} | px={s['price']:<8} ({s['change1dPct']:+5.2f}%) "
            f"| W:{s['weeklyTrend']:4s} D:{s['dailyTrend']:4s} | {s['signalState']:22s} "
            f"| Bias20={s['bias20Atr']:+.2f}ATR | RSI={s['rsi14']:4.1f}"
        )

    print("\n=== CURATED DOJO CASES (8) ===")
    for c in cases:
        b = c["bars"]
        c0 = b[c["warmupCount"]]["close"]
        c1 = b[-1]["close"]
        ret = ((c1 - c0) / c0) * 100.0
        print(
            f"  {c['id']} | {c['category']:13s} | {c['symbol']:4s} | "
            f"{c['startDate']} -> {c['endDate']} | bars={len(b)} ({c['warmupCount']}+{c['playDays']}) "
            f"| move={ret:+6.1f}% | {c['blindTitle']}"
        )

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
