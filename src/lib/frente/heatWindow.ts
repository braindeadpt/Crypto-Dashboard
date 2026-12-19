import type { HeatmapData } from "./heatmapTypes";

type Sample = { index: number; time: number };

function samples(hm: HeatmapData, until = Infinity): Sample[] {
  const ordered = hm.strips
    .map((strip, index) => ({ index, time: strip.time * 1000 }))
    .filter((s) => Number.isFinite(s.time) && s.time <= until)
    .sort((a, b) => a.time - b.time || a.index - b.index);
  return ordered.filter((s, i) => i === 0 || s.time !== ordered[i - 1].time);
}

export function heatWindow(hm: HeatmapData | null, now: number, ms: number): {
  indices: number[];
  cadence: number;
  means: number[];
  first: number | null;
  last: number | null;
} {
  const empty = { indices: [], cadence: 0, means: [], first: null, last: null };
  if (!hm || !Number.isFinite(now)) return empty;
  const all = samples(hm, now);
  const deltas = all.slice(1).map((s, i) => s.time - all[i].time)
    .filter((d) => d > 0).sort((a, b) => a - b);
  const middle = Math.floor(deltas.length / 2);
  const cadence = !deltas.length ? 0 : deltas.length % 2
    ? deltas[middle] : (deltas[middle - 1] + deltas[middle]) / 2;
  const selected = Number.isFinite(ms) && ms >= 0 ? all.filter((s) => s.time >= now - ms) : [];
  if (!selected.length) return { ...empty, cadence };
  const means: number[] = [];
  for (let bin = 0; bin < hm.binCount; bin++) {
    let sum = 0;
    let count = 0;
    for (const { index } of selected) {
      const strip = hm.strips[index];
      const values = [strip.longs[bin], strip.shorts[bin]]
        .filter((v) => Number.isFinite(v) && v >= 0);
      if (values.length) {
        sum += values.reduce((a, b) => a + b, 0);
        count++;
      }
    }
    means.push(count ? sum / count : 0);
  }
  return {
    indices: selected.map((s) => s.index), cadence, means,
    first: selected[0].time, last: selected[selected.length - 1].time,
  };
}

export function heatIndexAt(hm: HeatmapData, time: number, cadence: number): number {
  if (!Number.isFinite(time) || !Number.isFinite(cadence) || cadence < 0) return -1;
  // HeatmapData strips are ordered by time. Fall back to ordered samples if
  // an invalid timestamp is encountered during the search.
  let lo = 0;
  let hi = hm.strips.length;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    const at = hm.strips[mid].time * 1000;
    if (!Number.isFinite(at)) return indexInSamples(hm, time, cadence);
    if (at <= time) lo = mid + 1;
    else hi = mid;
  }
  if (!lo) return -1;
  const at = hm.strips[lo - 1].time * 1000;
  if (!Number.isFinite(at)) return indexInSamples(hm, time, cadence);
  if (time - at > cadence) return -1;
  // Match the first occurrence of a duplicate timestamp.
  let first = 0;
  let end = lo;
  while (first < end) {
    const mid = Math.floor((first + end) / 2);
    const t = hm.strips[mid].time * 1000;
    if (!Number.isFinite(t)) return indexInSamples(hm, time, cadence);
    if (t < at) first = mid + 1;
    else end = mid;
  }
  return first;
}

function indexInSamples(hm: HeatmapData, time: number, cadence: number): number {
  const ordered = samples(hm);
  let lo = 0;
  let hi = ordered.length;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (ordered[mid].time <= time) lo = mid + 1;
    else hi = mid;
  }
  if (!lo) return -1;
  const sample = ordered[lo - 1];
  return time - sample.time <= cadence ? sample.index : -1;
}
