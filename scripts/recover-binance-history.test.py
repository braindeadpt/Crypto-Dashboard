import io
import runpy
import unittest
from pathlib import Path


RECOVERY = runpy.run_path(str(Path(__file__).with_name("recover-binance-history.py")))


class ArchiveTests(unittest.TestCase):
    def test_hourly_requires_closed_bar_and_preserves_utc_hour(self):
        rows = io.StringIO(
            "1797292800000000,1,2,1,45717.23,1,1797296399999999\n"
            "1797296400000000,1,2,1,45000,1,1797296400000000\n"
            "1797300000000000,1,2,1,NaN,1,1797303599999999\n"
        )
        self.assertEqual(RECOVERY["parse_hourly"]("2026-12-15", rows),
                         {"2026-12-15T00": 45717.23})

    def test_funding_uses_last_event_per_utc_day_without_averaging(self):
        self.assertEqual(RECOVERY["last_funding"]([
            (1797408000003, "-0.0001"),
            (1797379200000, "0.0002"),
            (1797465600000, "0"),
        ]), {"2026-12-16": -0.0001, "2026-12-17": 0})

    def test_archive_only_fills_missing_points(self):
        history = {"series": {"price_btc_1h": {"points": [{"t": "2026-12-15T00", "v": 45000}]}}}
        added = RECOVERY["save_missing"](history, "price_btc_1h", {
            "2026-12-15T00": 46000,
            "2026-12-15T02": 46500,
        }, 720)
        self.assertEqual(added, 1)
        self.assertEqual(history["series"]["price_btc_1h"]["points"], [
            {"t": "2026-12-15T00", "v": 45000},
            {"t": "2026-12-15T02", "v": 46500, "origin": "binance_archive"},
        ])


if __name__ == "__main__":
    unittest.main()
