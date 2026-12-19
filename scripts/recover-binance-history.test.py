import io
import zipfile
from unittest.mock import patch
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


    def test_metrics_requires_unique_midnight_btc_and_finite_values(self):
        def archive(rows):
            buf = io.BytesIO()
            with zipfile.ZipFile(buf, "w") as z:
                z.writestr("BTCUSDT-metrics-2026-12-15.csv",
                           "create_time,symbol,sum_open_interest_value,count_long_short_ratio\n" + rows)
            return buf.getvalue()

        row = "2026-12-15 00:00:00,BTCUSDT,123456,1.25\n"
        read = RECOVERY["read_archive"]
        self.assertEqual(read("2026-12-15", archive(row)), {"oi_btc": 123456, "ls_btc": 1.25})
        self.assertEqual(read("2026-12-15", archive(row + row)), {})
        self.assertEqual(read("2026-12-15", archive(
            "2026-12-15 00:00:00,BTCUSDT,NaN,-1\n")), {})

    def test_unavailable_or_corrupt_archive_is_skipped(self):
        download = RECOVERY["download"]
        with patch.dict(download.__globals__, {"fetch_zip": lambda url: None}):
            self.assertEqual(download("2026-12-15"), ("2026-12-15", {}))
        with patch.dict(download.__globals__, {"fetch_zip": lambda url: b"bad zip"}):
            self.assertEqual(download("2026-12-15"), ("2026-12-15", {}))

    def test_metrics_recovery_preserves_existing_observations(self):
        import datetime
        history = {"windowDays": 10, "series": {
            "oi_btc": {"points": [{"t": "2026-12-15", "v": 7}]},
            "ls_btc": {"points": []},
        }}
        def load(day):
            return day, {"oi_btc": 99, "ls_btc": 1.2}
        RECOVERY["recover"](history, datetime.date(2026, 12, 16), 1, load)
        self.assertEqual(history["series"]["oi_btc"]["points"], [{"t": "2026-12-15", "v": 7}])
        self.assertEqual(history["series"]["ls_btc"]["points"][0]["v"], 1.2)

    def test_funding_archive_filters_invalid_and_other_months(self):
        parse = RECOVERY["parse_funding"]
        rows = io.StringIO("calc_time,last_funding_rate\n"
                           "1797379200000,0.0002\n"
                           "1797436800003,-0.0001\n"
                           "1797465600000,0.0004\n"
                           "bad,0.5\n")
        self.assertEqual(parse("2026-12", rows), {"2026-12-16": -0.0001})
        self.assertEqual(parse("2027-01", io.StringIO(
            "calc_time,last_funding_rate\n1797379200000,0.1\n")), {})
        with self.assertRaises(ValueError):
            parse("2026-12", io.StringIO("wrong,columns\n1,2\n"))

    def test_monthly_archive_fills_gaps_older_than_hourly_window(self):
        import datetime
        history = {"windowDays": 90, "series": {"funding_btc": {"points": [
            {"t": "2026-11-02", "v": 0.001}]}}}
        def archive(base, name, parse):
            if name == "BTCUSDT-fundingRate-2026-11":
                return {"2026-11-01": 0.0001, "2026-11-02": 0.0002}
            return {}
        fn = RECOVERY["recover_price_and_funding"]
        with patch.dict(fn.__globals__, {"archive_points": archive}):
            added = fn(history, datetime.date(2026, 12, 18), 90)
        self.assertEqual(added["funding_btc"], 1)
        self.assertEqual(history["series"]["funding_btc"]["points"], [
            {"t": "2026-11-01", "v": 0.0001, "origin": "binance_archive"},
            {"t": "2026-11-02", "v": 0.001}])

    def test_archive_points_skips_missing_member(self):
        archive = io.BytesIO()
        with zipfile.ZipFile(archive, "w") as z:
            z.writestr("unexpected.csv", "x")
        fn = RECOVERY["archive_points"]
        with patch.dict(fn.__globals__, {"fetch_zip": lambda url: archive.getvalue()}):
            self.assertEqual(fn("https://example.invalid", "expected", lambda stream: {}), {})


if __name__ == "__main__":
    unittest.main()
