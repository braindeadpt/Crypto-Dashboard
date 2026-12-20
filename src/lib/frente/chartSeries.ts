import type { FrenteCandle } from "./candles";

type Tick = { t: number; p: number };
type Point = Tick & { gap: boolean };
type Candidate = Tick & { priority: number };
type Interval = { start: number; end: number };

const validPrice = (p: number | null): p is number => p != null && Number.isFinite(p) && p > 0;

/** Merge observed prices on a millisecond clock. Candle closes are dated at completion. */
export function chartSeries(
  five: FrenteCandle[],
  minute: FrenteCandle[],
  trail: Tick[],
  own: Tick[],
  now: number,
  windowMs: number,
  pixels: number,
  current: number | null,
  archiveCloses: Tick[] = [],
): Point[] {
  if (!Number.isFinite(now) || !Number.isFinite(windowMs) || windowMs <= 0) return [];
  const edge = now - windowMs;
  const candidates: Candidate[] = [];
  const intervals: Interval[] = [];
  const minuteIntervals: Interval[] = [];
  const add = (t: number, p: number, priority: number) => {
    if (Number.isFinite(t) && t <= now && validPrice(p)) candidates.push({ t, p, priority });
  };
  for (const c of minute) {
    const start = c.time * 1000;
    if (Number.isFinite(start) && start <= now && validPrice(c.open)) {
      minuteIntervals.push({ start, end: start + 60_000 });
    }
  }
  minuteIntervals.sort((a, b) => a.start - b.start);
  const minuteCovers = (t: number) => {
    let lo = 0;
    let hi = minuteIntervals.length;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (minuteIntervals[mid].start <= t) lo = mid + 1;
      else hi = mid;
    }
    return lo > 0 && minuteIntervals[lo - 1].end >= t;
  };
  for (const [candles, duration, priority] of [[five, 300_000, 1], [minute, 60_000, 2]] as const) {
    for (const c of candles) {
      const start = c.time * 1000;
      const end = start + duration;
      if (!Number.isFinite(start) || start > now) continue;
      const covered = (t: number) => priority === 1 && minuteCovers(t);
      if (!covered(start)) add(start, c.open, priority);
      if (!c.partial && end <= now && !covered(end)) add(end, c.close, priority);
      if (validPrice(c.open) && (end > now || validPrice(c.close))) {
        intervals.push({ start, end: Math.min(end, now) });
      }
    }
  }
  // An archive close is a real observation, but never overrides the venue
  // or fills an unobserved five-minute interval by extending the last price.
  for (const p of archiveCloses) {
    if (!validPrice(p.p) || !Number.isFinite(p.t) || p.t > now || p.t < edge - 300_000) continue;
    add(p.t, p.p, 0);
    intervals.push({ start: p.t - 300_000, end: p.t });
  }
  for (const p of trail) add(p.t, p.p, 3);
  for (const p of own) add(p.t, p.p, 4);
  if (validPrice(current)) add(now, current, 5);

  candidates.sort((a, b) => a.t - b.t || b.priority - a.priority);
  const unique = candidates.filter((p, i) => i === 0 || p.t !== candidates[i - 1].t);
  const first = unique.findIndex((p) => p.t >= edge);
  if (first < 0) return unique.length ? [{ t: unique[unique.length - 1].t, p: unique[unique.length - 1].p, gap: true }] : [];
  const visible = unique.slice(Math.max(0, first - 1));

  // Merge candle coverage so missing intervals are never connected by a long line.
  intervals.sort((a, b) => a.start - b.start);
  const coverage: Interval[] = [];
  for (const item of intervals) {
    const last = coverage[coverage.length - 1];
    if (last && item.start <= last.end) last.end = Math.max(last.end, item.end);
    else coverage.push({ ...item });
  }
  const points: Point[] = visible.map((p, i) => {
    const prev = visible[i - 1];
    const gap = !prev || (p.t - prev.t > 15_000 &&
      !coverage.some((c) => c.start <= prev.t && c.end >= p.t));
    return { t: p.t, p: p.p, gap };
  });

  // Preserve extrema and endpoints in chronological order within each pixel.
  const width = Math.max(1, Math.floor(Number.isFinite(pixels) ? pixels : 1));
  // Even a short series can contain many ticks at the right edge.
  const result: Point[] = [];
  let i = 0;
  while (i < points.length) {
    const pixel = (t: number) => Math.floor(((t - edge) / windowMs) * width);
    let j = i + 1;
    while (j < points.length && !points[j].gap && pixel(points[j].t) === pixel(points[i].t)) j++;
    if (j === i + 1) { result.push(points[i++]); continue; }
    let min = i;
    let max = i;
    for (let k = i + 1; k < j; k++) {
      if (points[k].p < points[min].p) min = k;
      if (points[k].p > points[max].p) max = k;
    }
    const indices = [...new Set([i, min, max, j - 1])].sort((a, b) => a - b);
    for (const k of indices) result.push(points[k]);
    i = j;
  }
  return result;
}
