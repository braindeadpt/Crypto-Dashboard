import type { HistorySnapshot } from "@/lib/history/metrics";
import { utcToday } from "@/lib/history/series";

/** Enrich a server-side snapshot in memory. Its archive timestamp stays unchanged. */
export async function withDailyFunding<T extends HistorySnapshot>(snap: T | null): Promise<T | null> {
  if (!snap) return snap;
  const { recoverDailyFunding } = await import("@/lib/data/binance");
  const blob = snap.series.funding_btc;
  const points = await recoverDailyFunding(blob?.points ?? [], utcToday());
  if (!points.length) return snap;
  return {
    ...snap,
    series: {
      ...snap.series,
      funding_btc: { source: blob?.source ?? "Binance BTCUSDT fundingRate", points },
    },
  };
}
