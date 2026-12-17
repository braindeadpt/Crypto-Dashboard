import type { EtfAssetFlows } from "./etf";
import type { SeriesPoint } from "@/lib/stats";

const DAY = 86_400_000;

// Full market closures only. Early closes still produce a session.
// https://www.nyse.com/trade/hours-calendars (2026-2028)
const closures = new Set([
  "2026-01-01", "2026-01-19", "2026-02-16", "2026-04-03", "2026-05-25",
  "2026-06-19", "2026-07-03", "2026-09-07", "2026-11-26", "2026-12-25",
  "2027-01-01", "2027-01-18", "2027-02-15", "2027-03-26", "2027-05-31",
  "2027-06-18", "2027-07-05", "2027-09-06", "2027-11-25", "2027-12-24",
  "2028-01-17", "2028-02-21", "2028-04-14", "2028-05-29", "2028-06-19",
  "2028-07-04", "2028-09-04", "2028-11-23", "2028-12-25",
]);

function validDay(t: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(t) && Number.isFinite(Date.parse(t)) &&
    new Date(t).toISOString().slice(0, 10) === t;
}

function offset(day: string, days: number) {
  return new Date(Date.parse(day) + days * DAY).toISOString().slice(0, 10);
}

function session(day: string) {
  const weekday = new Date(day).getUTCDay();
  return weekday !== 0 && weekday !== 6 && !closures.has(day);
}

// Allow publication until midnight in New York; a fresh download is not a new session.
export function etfDelayed(day: string | null, now: number) {
  if (!day || !validDay(day)) return false;
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/New_York" }).format(now);
  let expected = offset(today, -1);
  while (!session(expected)) expected = offset(expected, -1);
  return day < expected;
}

type Leg = Pick<EtfAssetFlows, "latest" | "history">;

export function etfSessions(btc?: Leg | null, eth?: Leg | null) {
  function leg(asset?: Leg | null) {
    const byDay = new Map<string, number>();
    for (const d of [...(asset?.history ?? []), asset?.latest]) {
      if (d && validDay(d.date) && session(d.date) && Number.isFinite(d.totalUsdM)) {
        byDay.set(d.date, d.totalUsdM);
      }
    }
    return byDay;
  }
  const b = leg(btc);
  const e = leg(eth);
  const rows = [...new Set([...b.keys(), ...e.keys()])].sort().map((t) => {
    const btcM = b.get(t) ?? null;
    const ethM = e.get(t) ?? null;
    return { t, btcM, ethM, v: btcM == null || ethM == null ? null : btcM + ethM };
  });
  const points = rows.flatMap(({ t, v }) => v == null ? [] : [{ t, v }]);
  const latest = rows.at(-1) ?? null;
  const last5 = rows.slice(-5);
  const sum5 = last5.length === 5 && last5.every((row, i) => {
    if (row.v == null || !i) return row.v != null;
    let prev = offset(row.t, -1);
    while (!session(prev)) prev = offset(prev, -1);
    return prev === last5[i - 1].t;
  }) ? last5.reduce((sum, row) => sum + row.v!, 0) : null;
  return { rows, points, latest, sum5 };
}

export function dailyPoints(points: readonly SeriesPoint[]) {
  const byDay = new Map<string, number>();
  for (const { t, v } of points) {
    if (validDay(t) && Number.isFinite(v)) byDay.set(t, v);
  }
  return [...byDay].sort(([a], [b]) => a.localeCompare(b)).map(([t, v]) => ({ t, v }));
}

export function dailyChanges(points: readonly SeriesPoint[], days = 1) {
  const sorted = dailyPoints(points);
  const byDay = new Map(sorted.map(({ t, v }) => [t, v]));
  return sorted.flatMap(({ t, v }) => {
    const prev = byDay.get(offset(t, -days));
    return prev == null ? [] : [{ t, v: v - prev }];
  });
}

// Binance 1d observations are at 00:00 UTC. The change ending Tuesday at
// midnight covers Monday, not the hours preceding Tuesday's US session.
export function oiCalendarChanges(points: readonly SeriesPoint[]) {
  return dailyChanges(points).map(({ t, v }) => ({ t: offset(t, -1), v }));
}

export function flowWindow(points: readonly SeriesPoint[], end: string) {
  const byDay = new Map(points.map(({ t, v }) => [t, v]));
  return Array.from({ length: 30 }, (_, i) => byDay.get(offset(end, i - 29)) ?? null);
}
