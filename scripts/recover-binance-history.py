"""Fill missing BTCUSDT UTC observations from Binance's public daily archives."""

import argparse
import csv
import io
import json
import urllib.request
import zipfile
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from math import isfinite
from pathlib import Path


METRICS = {
    "oi_btc": "sum_open_interest_value",
    "ls_btc": "count_long_short_ratio",
}
BASE = "https://data.binance.vision/data/futures/um/daily/metrics/BTCUSDT"
SPOT = "https://data.binance.vision/data/spot/daily/klines/BTCUSDT/1h"
FUNDING = "https://data.binance.vision/data/futures/um/monthly/fundingRate/BTCUSDT"
HISTORY = Path(__file__).resolve().parents[1] / "data/snapshots/history.json"


def read_archive(day, payload):
    name = f"BTCUSDT-metrics-{day}.csv"
    with zipfile.ZipFile(io.BytesIO(payload)) as archive:
        if archive.getinfo(name).file_size > 256_000:
            raise ValueError("oversized metrics CSV")
        rows = csv.DictReader(io.StringIO(archive.read(name).decode("utf-8-sig")))
        matches = [r for r in rows if r.get("symbol") == "BTCUSDT"
                   and r.get("create_time") == f"{day} 00:00:00"]
    if len(matches) != 1:
        return {}
    result = {}
    for metric, field in METRICS.items():
        try:
            value = float(matches[0][field])
        except (TypeError, ValueError, KeyError):
            continue
        if isfinite(value) and value > 0:
            result[metric] = value
    return result


def fetch_zip(url):
    try:
        with urllib.request.urlopen(url, timeout=8) as response:
            payload = response.read(128_001)
        if len(payload) > 128_000:
            raise ValueError("oversized metrics archive")
        return payload
    except (OSError, ValueError, KeyError, zipfile.BadZipFile) as error:
        code = getattr(error, "code", None)
        print(f"{url.rsplit('/', 1)[-1]}: {'not published' if code == 404 else f'unavailable ({type(error).__name__})'}")
        return None


def archive_points(base, name, parse):
    payload = fetch_zip(f"{base}/{name}.zip")
    if payload is None:
        return {}
    try:
        with zipfile.ZipFile(io.BytesIO(payload)) as archive:
            member = f"{name}.csv"
            if archive.getinfo(member).file_size > 256_000:
                raise ValueError("oversized CSV")
            return parse(io.StringIO(archive.read(member).decode("utf-8-sig")))
    except (OSError, ValueError, KeyError, zipfile.BadZipFile) as error:
        print(f"{name}: invalid archive ({type(error).__name__})")
        return {}


def download(day):
    payload = fetch_zip(f"{BASE}/BTCUSDT-metrics-{day}.zip")
    if payload is not None:
        try:
            return day, read_archive(day, payload)
        except (OSError, ValueError, KeyError, zipfile.BadZipFile):
            print(f"{day}: invalid metrics archive")
    return day, {}


def parse_hourly(day, stream):
    points = {}
    for row in csv.reader(stream):
        if len(row) < 7 or not row[0].isdigit():
            continue
        try:
            opened, closed, value = int(row[0]), int(row[6]), float(row[4])
            hour = 3_600_000_000 if opened >= 10**15 else 3_600_000
            t = datetime.fromtimestamp(opened / (hour // 3600), timezone.utc)
            if (opened % hour == 0 and closed == opened + hour - 1
                    and t.date().isoformat() == day and isfinite(value) and value > 0):
                key = t.isoformat(timespec="hours")[:13]
                if key in points:
                    raise ValueError("duplicate hour")
                points[key] = value
        except (OverflowError, IndexError):
            continue
    return points


def last_funding(rows, *, completed_only=False):
    points = {}
    for row in rows:
        try:
            at, rate = int(row[0]), float(row[1])
            stamp = datetime.fromtimestamp(at / 1000, timezone.utc)
            if completed_only and (stamp.hour, stamp.minute, stamp.second) != (16, 0, 0):
                continue
            t = stamp.date().isoformat()
        except (TypeError, ValueError, OverflowError, OSError):
            continue
        if isfinite(rate) and (t not in points or at > points[t][0]):
            points[t] = (at, rate)
    return {t: p[1] for t, p in points.items()}


def parse_funding(month, stream):
    """Read settled funding rates from a Binance USD-M monthly archive."""
    reader = csv.DictReader(stream)
    if not {"calc_time", "last_funding_rate"}.issubset(reader.fieldnames or []):
        raise ValueError("missing funding columns")

    def valid_rows():
        for row in reader:
            try:
                at = int(row["calc_time"])
                rate = float(row["last_funding_rate"])
                # Binance funding archives use Unix milliseconds.
                stamp = datetime.fromtimestamp(at / 1000, timezone.utc)
            except (TypeError, ValueError, OverflowError, OSError):
                continue
            if stamp.strftime("%Y-%m") == month and isfinite(rate):
                yield at, rate

    return last_funding(valid_rows(), completed_only=True)


def save_missing(history, metric, candidates, limit, origin="binance_archive"):
    series = history["series"]
    if not candidates:
        return 0
    blob = series.setdefault(metric, {"points": [], "source": "Binance BTCUSDT 1h klines"})
    known = {p["t"] for p in blob["points"]}
    points = [{"t": t, "v": v, "origin": origin} for t, v in candidates.items() if t not in known]
    if not points:
        return 0
    blob["points"] = sorted(blob["points"] + points, key=lambda p: p["t"])[-limit:]
    return sum(p["t"] not in known for p in blob["points"])


def recover_price_and_funding(history, today, days):
    series = history["series"]
    targets = {(today - timedelta(days=i)).isoformat() for i in range(1, days + 1)}
    hours = Counter(p["t"][:10] for p in series.get("price_btc_1h", {}).get("points", []))
    funding_days = {p["t"] for p in series["funding_btc"]["points"]}
    load_day = lambda day: archive_points(SPOT, f"BTCUSDT-1h-{day}", lambda stream: parse_hourly(day, stream))
    with ThreadPoolExecutor(max_workers=4) as pool:
        prices = {t: v for points in pool.map(load_day, sorted(
            day for day in targets if hours[day] < 24 and day >= (today - timedelta(days=30)).isoformat()
        )) for t, v in points.items()}
    funding = {}
    today_iso = today.isoformat()
    # Monthly ZIPs can appear after their first dates have left the hourly window.
    funding_targets = {(today - timedelta(days=i)).isoformat()
                       for i in range(1, min(days, history["windowDays"]) + 1)}
    # Only completed months have a published archive. The normal ingest uses REST.
    for month in sorted({day[:7] for day in funding_targets - funding_days if day[:7] < today_iso[:7]}):
        rows = archive_points(FUNDING, f"BTCUSDT-fundingRate-{month}", lambda stream:
                              parse_funding(month, stream))
        funding.update({t: v for t, v in rows.items() if t in funding_targets})
    return {
        "price_btc_1h": save_missing(history, "price_btc_1h", prices, 720),
        "funding_btc": save_missing(history, "funding_btc", funding, history["windowDays"]),
    }


def recover_funding_rest(history, today, days):
    since = datetime.combine(today - timedelta(days=days), datetime.min.time(), timezone.utc)
    url = ("https://fapi.binance.com/fapi/v1/fundingRate?symbol=BTCUSDT&limit=1000"
           f"&startTime={int(since.timestamp()) * 1000}")
    with urllib.request.urlopen(url, timeout=12) as response:
        rows = json.load(response)
    points = last_funding(
        ((r.get("fundingTime"), r.get("fundingRate")) for r in rows
         if isinstance(r, dict) and r.get("symbol") == "BTCUSDT"),
        completed_only=True,
    )
    points = {t: v for t, v in points.items() if since.date().isoformat() <= t < today.isoformat()}
    return save_missing(history, "funding_btc", points, history["windowDays"], "binance_rest")


def recover(history, today, days, load=download):
    series = history["series"]
    known = {metric: {point["t"] for point in series[metric]["points"]}
             for metric in METRICS}
    targets = [(today - timedelta(days=i)).isoformat() for i in range(1, days + 1)]
    with ThreadPoolExecutor(max_workers=4) as pool:
        archives = dict(pool.map(load, (day for day in targets
                                       if any(day not in keys for keys in known.values()))))
    added = {}
    for metric, keys in known.items():
        blob = series[metric]
        points = [{"t": day, "v": values[metric], "origin": "binance_archive"}
                  for day, values in archives.items() if metric in values and day not in keys]
        if points:
            blob["points"] = sorted(blob["points"] + points, key=lambda p: p["t"])[-history["windowDays"]:]
        added[metric] = len(points)
    return added


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--days", type=int, choices=range(1, 91), default=90, metavar="1-90")
    parser.add_argument("--write", action="store_true")
    parser.add_argument("--funding-rest", action="store_true", help="also recover completed days from REST")
    args = parser.parse_args()
    history = json.loads(HISTORY.read_text(encoding="utf-8"))
    today = datetime.now(timezone.utc).date()
    added = recover(history, today, args.days)
    added.update(recover_price_and_funding(history, today, args.days))
    if args.funding_rest:
        added["funding_btc"] += recover_funding_rest(history, today, args.days)
    for metric, count in added.items():
        points = history["series"][metric]["points"]
        print(f"{metric}: +{count}; last {points[-1]['t'] if points else 'n/a'}")
    if args.write and any(added.values()):
        tmp = HISTORY.with_suffix(".tmp")
        tmp.write_text(json.dumps(history, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        tmp.replace(HISTORY)


if __name__ == "__main__":
    main()
