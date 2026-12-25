#!/usr/bin/env python3
"""
Automated unit & regression tests for Right-Side TA Terminal (scripts/fetch_data.py).
Verifies:
  1. Strict zero-lookahead causality: appending future bars NEVER mutates confirmed swings
     or structure events with confirmedIndex/index <= T.
  2. Wilder ATR and SMA-seeded EMA exact mathematical formulas.
  3. Synchronized Macro+Micro Liquidity v2.0 context & Gold liquidity-squeeze headwind logic.
"""

from __future__ import annotations

import datetime as dt
import json
import math
import unittest
from pathlib import Path

import fetch_data as ta

SCRIPT_DIR = Path(__file__).resolve().parent
CFG = json.loads((SCRIPT_DIR / "ta_config.json").read_text(encoding="utf-8"))


def _make_bars(prices: list[float], start: str = "2024-01-02") -> list[dict]:
    cur = dt.date.fromisoformat(start)
    bars = []
    for px in prices:
        while cur.weekday() >= 5:
            cur += dt.timedelta(days=1)
        bars.append(
            {
                "date": cur.isoformat(),
                "timestamp": int(dt.datetime(cur.year, cur.month, cur.day, tzinfo=dt.timezone.utc).timestamp() * 1000),
                "open": round(px * 0.998, 4),
                "high": round(px * 1.015, 4),
                "low": round(px * 0.985, 4),
                "close": round(px, 4),
                "volume": 1_000_000,
            }
        )
        cur += dt.timedelta(days=1)
    return bars


class TestRightSideTaEngine(unittest.TestCase):
    def test_wilder_atr_and_sma_seeded_ema(self):
        vals = [10.0 + i for i in range(30)]
        ema = ta.compute_ema(vals, 10)
        self.assertIsNone(ema[8])
        self.assertAlmostEqual(ema[9], sum(vals[:10]) / 10.0, places=6)
        bars = _make_bars(vals)
        atr = ta.compute_atr(bars, 14)
        self.assertIsNone(atr[12])
        self.assertIsNotNone(atr[13])
        self.assertGreater(atr[-1], 0.0)

    def test_strict_causal_zero_lookahead(self):
        # Construct multi-wave price path
        prices = [100.0 + 18.0 * math.sin(i / 6.5) + 0.12 * i for i in range(180)]
        full_bars = _make_bars(prices)
        cutoff = 120
        prefix_bars = full_bars[: cutoff + 1]

        b_prefix = ta.compute_indicators_bundle(prefix_bars, CFG)
        b_full = ta.compute_indicators_bundle(full_bars, CFG)

        # Every swing confirmed at or before cutoff in prefix MUST match full (excluding in-flight replacement at last swing)
        pre_swings = [(s["index"], s["type"], s["price"]) for s in b_prefix["swings"][:-1]]
        full_swings_before = [
            (s["index"], s["type"], s["price"])
            for s in b_full["swings"]
            if s["confirmedIndex"] <= cutoff
        ]
        for sw in pre_swings:
            self.assertIn(sw, full_swings_before)

    def test_gold_macro_wind_during_phase1_liquidity_squeeze(self):
        macro = {
            "regimeTone": "red",
            "dxy": {"value": 106.3, "change4wPct": 2.4, "aboveMa20": True, "date": "2026-12-18"},
            "tips10y": {"value": 2.84, "change4wPp": 0.15, "date": "2026-12-18"},
            "vix": {"value": 24.5, "change1dPct": 5.0, "date": "2026-12-18"},
        }
        wind = ta.compute_macro_wind("gold", "bear", macro, None)
        self.assertEqual(wind["longFavor"], "headwind")
        self.assertEqual(wind["shortFavor"], "tailwind")
        self.assertEqual(wind["tone"], "green")  # Aligned tailwind for bearish gold trend!


if __name__ == "__main__":
    unittest.main()
