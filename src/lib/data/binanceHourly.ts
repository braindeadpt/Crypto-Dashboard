import type { SeriesPoint } from "@/lib/stats";

/** Extract closed Binance 1h klines only. */
export function closedHourlyBtcPoints(raw: unknown, now: number): SeriesPoint[] {
  const hour = 3_600_000;
  if (!Array.isArray(raw)) throw new Error("Binance 1h klines: invalid response");
  const points: SeriesPoint[] = [];
  for (const row of raw) {
    if (!Array.isArray(row)) continue;
    const open = row[0];
    const close = row[6];
    const price = row[4];
    if (!Number.isSafeInteger(open) || open < 0 || open > 8_640_000_000_000_000 - hour ||
        open % hour !== 0 || close !== open + hour - 1 || close >= now ||
        (typeof price !== "string" && typeof price !== "number") ||
        (typeof price === "string" && !price.trim())) continue;
    const v = Number(price);
    if (!Number.isFinite(v) || v <= 0) continue;
    points.push({ t: new Date(open).toISOString().slice(0, 13), v });
  }
  if (!points.length) throw new Error("Binance 1h klines: no closed candles");
  return points;
}
