import type { SeriesPoint } from "@/lib/stats";

/** Binance's final 16:00 UTC settlement for each completed UTC day. */
export function dailyFundingPoints(rows: unknown, today: string): SeriesPoint[] {
  if (!Array.isArray(rows)) return [];
  const end = Date.parse(today);
  if (!Number.isFinite(end)) return [];
  const byDay = new Map<string, { time: number; v: number }>();
  for (const row of rows) {
    if (!row || row.symbol !== "BTCUSDT" ||
        typeof row.fundingRate !== "string" || !row.fundingRate.trim() ||
        !Number.isSafeInteger(row.fundingTime) || row.fundingTime <= 0 ||
        row.fundingTime >= end) continue;
    const v = Number(row.fundingRate);
    const date = new Date(row.fundingTime);
    if (!Number.isFinite(v) || date.getUTCHours() !== 16 ||
        date.getUTCMinutes() !== 0 || date.getUTCSeconds() !== 0) continue;
    const t = date.toISOString().slice(0, 10);
    const previous = byDay.get(t);
    if (!previous || row.fundingTime > previous.time) byDay.set(t, { time: row.fundingTime, v });
  }
  return [...byDay].sort(([a], [b]) => a.localeCompare(b)).map(([t, { v }]) => ({ t, v }));
}
