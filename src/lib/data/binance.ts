import { dailyFundingPoints } from "./binanceFunding";
import { cachedFetch } from "@/lib/cache";
import { dailyPoints } from "@/lib/data/flowDays";
import { http } from "@/lib/data/sources";
import { mergeDailyPoints } from "@/lib/history/series";
import type { SeriesPoint } from "@/lib/stats";

const FAPI = http("binance_rest");

/** Same BTCUSDT series as the daily ingest. Only repair missing dates in memory. */
export async function recoverDailyOi(history: SeriesPoint[], today: string): Promise<SeriesPoint[]> {
  const local = dailyPoints(history).filter(({ t }) => t <= today);
  const end = Date.parse(today);
  const day = 86_400_000;
  const recent = local.filter(({ t }) => Date.parse(t) >= end - 29 * day);
  if (recent.length === 30) return local;

  const incoming = await cachedFetch("binance-oi:BTCUSDT:1d", 60 * 60_000, async () => {
    const res = await fetch(`${FAPI}/futures/data/openInterestHist?symbol=BTCUSDT&period=1d&limit=30`, {
      cache: "no-store",
      signal: AbortSignal.timeout(2500),
    });
    // A region without coverage should not retry the same request per visitor.
    if (res.status === 451 || res.status === 403) return [];
    if (!res.ok) throw new Error(`Binance OI ${res.status}`);
    const rows: { timestamp: number; sumOpenInterestValue: string }[] = await res.json();
    const points = rows.flatMap(({ timestamp, sumOpenInterestValue }) => {
      const v = Number(sumOpenInterestValue);
      if (!Number.isSafeInteger(timestamp) || timestamp % day !== 0 ||
          !sumOpenInterestValue?.trim() || !Number.isFinite(v) || v < 0) return [];
      return [{ t: new Date(timestamp).toISOString().slice(0, 10), v }];
    });
    if (!points.length) throw new Error("Binance OI: empty daily series");
    return points;
  }).catch(() => []);

  return mergeDailyPoints(incoming.filter(({ t }) => t <= today), local, 90);
}

const DAY_MS = 86_400_000;

/** Repair missing completed days in memory, preserving all archived values. */
export async function recoverDailyFunding(history: SeriesPoint[], today: string): Promise<SeriesPoint[]> {
  const local = mergeDailyPoints([], history, 90);
  const end = Date.parse(today);
  if (!Number.isFinite(end)) return local;
  const start = end - 30 * DAY_MS;
  const present = new Set(local.map(({ t }) => t));
  let missing = false;
  for (let time = start; time < end; time += DAY_MS) {
    if (!present.has(new Date(time).toISOString().slice(0, 10))) {
      missing = true;
      break;
    }
  }
  if (!missing) return local;
  const incoming = await cachedFetch(`binance-funding-daily:BTCUSDT:${today}`, 60 * 60_000, async () => {
    const res = await fetch(`${FAPI}/fapi/v1/fundingRate?symbol=BTCUSDT&limit=100`, {
      cache: "no-store",
      signal: AbortSignal.timeout(2500),
      redirect: "error",
    });
    // Cache denials and temporary failures so one outage does not slow every page.
    if (!res.ok) return [];
    return dailyFundingPoints(await res.json(), today);
  }).catch(() => []);
  const missingPoints = incoming.filter(({ t }) =>
    !present.has(t) && Date.parse(t) >= start && Date.parse(t) < end);
  return mergeDailyPoints(missingPoints, local, 90);
}

async function binance<T>(path: string): Promise<T> {
  const res = await fetch(`${FAPI}${path}`, {
    cache: "no-store",
    headers: { Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`Binance ${res.status}: ${path}`);
  return res.json() as Promise<T>;
}

export async function fetchFundingRate(symbol = "BTCUSDT") {
  return cachedFetch(`binance:funding:${symbol}`, 60_000, async () => {
    const data = await binance<{ symbol: string; lastFundingRate: string; markPrice: string }[]>(
      `/fapi/v1/premiumIndex?symbol=${symbol}`,
    );
    const row = Array.isArray(data) ? data[0] : data;
    const rate = Number(row.lastFundingRate);
    return {
      rate,
      annualized: rate * 3 * 365 * 100,
      markPrice: Number(row.markPrice),
    };
  });
}

export async function fetchOpenInterest(symbol = "BTCUSDT") {
  return cachedFetch(`binance:oi:${symbol}`, 60_000, async () => {
    const data = await binance<{ openInterest: string; symbol: string; time: number }>(
      `/fapi/v1/openInterest?symbol=${symbol}`,
    );
    return {
      value: Number(data.openInterest),
      time: data.time,
    };
  });
}

export type KlineBar = {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

/** Spot klines — good free OHLCV for charts. */
export async function fetchKlines(
  symbol = "BTCUSDT",
  interval: "15m" | "1h" | "4h" | "1d" = "1h",
  limit = 168,
): Promise<KlineBar[]> {
  return cachedFetch(
    `binance:klines:${symbol}:${interval}:${limit}`,
    60_000,
    async () => {
      const res = await fetch(
        `${http("binance_spot")}/api/v3/klines?symbol=${symbol}&interval=${interval}&limit=${limit}`,
        { cache: "no-store", headers: { Accept: "application/json" } },
      );
      if (!res.ok) throw new Error(`Binance klines ${res.status}`);
      const raw = (await res.json()) as (string | number)[][];
      return raw.map((k) => ({
        time: Math.floor(Number(k[0]) / 1000),
        open: Number(k[1]),
        high: Number(k[2]),
        low: Number(k[3]),
        close: Number(k[4]),
        volume: Number(k[5]),
      }));
    },
  );
}
