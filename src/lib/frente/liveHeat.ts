import type { HeatmapData } from "./heatmapTypes";
import type { LqHeatProfile } from "../hooks/useLiquidateBattle";

export type LiveHeatFrame = { at: number; top: number; step: number; usd: number[] };

export const LIVE_HOLD_MS = 40_000;
const WINDOW_MS = 300_000;
const MIN_INTERVAL_MS = 5_000;
const MAX_FRAMES = 72;

/** Convert the board's USD per reference price unit to USD per bin.
 * The reference unit is fractional for SOL, XMR and HYPE. */
export function readHeatGrid(heat: LqHeatProfile, at: number): LiveHeatFrame | null {
  const grid = heat?.grid;
  if (!grid || !Number.isFinite(grid.pTop) || grid.pTop <= 0 ||
      !Number.isFinite(grid.step) || grid.step <= 0 ||
      !Number.isInteger(grid.n) || grid.n <= 0 ||
      !Number.isFinite(grid.unit) || grid.unit <= 0 || !Array.isArray(heat.live)) return null;

  const count = Math.min(grid.n, heat.live.length);
  if (!count) return null;
  const usd: number[] = [];
  for (let i = 0; i < count; i++) {
    const price = grid.pTop - i * grid.step;
    const raw = heat.live[i];
    if (!Number.isFinite(raw) || raw < 0) return null;
    const value = raw * grid.step / grid.unit;
    // A dense array is required to preserve the price of each bin.
    if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(value) || value < 0) return null;
    usd.push(value);
  }
  return { at, top: grid.pTop, step: grid.step, usd };
}

export function appendLiveHeat(
  history: LiveHeatFrame[], at: number, heat: LqHeatProfile, now: number,
): LiveHeatFrame[] {
  const last = history[history.length - 1];
  if (!Number.isFinite(now) || !Number.isFinite(at) || at < 0 || at > now ||
      (last && at - last.at < MIN_INTERVAL_MS)) return history;

  const frame = readHeatGrid(heat, at);
  if (!frame) return history;
  const frames = [...history, frame];
  const cutoff = now - WINDOW_MS;
  let first = 0;
  while (first + 1 < frames.length && frames[first + 1].at <= cutoff) first++;
  return frames.slice(Math.max(first, frames.length - MAX_FRAMES));
}

export function liveHeatAt(history: LiveHeatFrame[], ms: number): LiveHeatFrame | undefined {
  if (!Number.isFinite(ms)) return undefined;
  let lo = 0;
  let hi = history.length;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (history[mid].at <= ms) lo = mid + 1;
    else hi = mid;
  }
  if (!lo) return undefined;
  const frame = history[lo - 1];
  return ms - frame.at < LIVE_HOLD_MS ? frame : undefined;
}

/** One shared price/time model for the LIVE raster and its readout. */
export type HeatColumn = LiveHeatFrame & { from: number; until: number; session: boolean };

export function liveColumns(
  frames: LiveHeatFrame[], history: HeatmapData | null,
  cadence: number, start: number, end: number,
): HeatColumn[] {
  const columns: HeatColumn[] = [];
  if (!(end > start)) return columns;
  // Older history can fill the time before we began observing the board.
  // Never project a coarse strip across a real gap between observations.
  const boundary = Math.min(end, frames[0]?.at ?? end);
  if (history && cadence > 0 && history.binSize > 0 && boundary > start) {
    for (let i = history.strips.length - 1; i >= 0; i--) {
      const strip = history.strips[i];
      const at = strip.time * 1000;
      if (at + cadence <= start) break;
      const until = Math.min(at + cadence, boundary, (history.strips[i + 1]?.time ?? Infinity) * 1000);
      if (!(at < until)) continue;
      const usd: number[] = [];
      for (let j = history.binCount - 1; j >= 0; j--) {
        usd.push((strip.longs[j] ?? 0) + (strip.shorts[j] ?? 0));
      }
      columns.unshift({
        at, from: Math.max(at, start), until, session: false, usd,
        top: history.priceMin + (history.binCount - 1) * history.binSize, step: history.binSize,
      });
    }
  }
  frames.forEach((frame, i) => {
    const from = Math.max(start, frame.at);
    const until = Math.min(end, frame.at + LIVE_HOLD_MS, frames[i + 1]?.at ?? Infinity);
    if (until > from) columns.push({ ...frame, from, until, session: true });
  });
  return columns;
}

/** In a quiet market the quote can sit in an empty corridor. Include nearby
 * non-empty levels on either side, without zooming out to distant outliers. */
export function heatRadius(price: number, step: number, levels: {p: number; usd: number}[]) {
  if (!(price > 0) || !(step > 0)) return 0;
  const peak = [0, 0];
  const cap = price * .022;
  for (const l of levels) {
    if (l.p === price || Math.abs(l.p - price) > cap || !Number.isFinite(l.usd)) continue;
    const side = Number(l.p > price);
    peak[side] = Math.max(peak[side], l.usd);
  }
  if (!peak[0] && !peak[1]) return 0;
  const sides: number[][] = [[], []];
  for (const { p, usd } of levels) {
    const dist = Math.abs(p - price);
    const side = Number(p > price);
    if (dist > 0 && dist <= cap && usd > 0 && Number.isFinite(usd) && usd >= peak[side] * .015)
      sides[side].push(dist);
  }
  let radius = Math.max(price * .008, step * 10);
  for (const side of sides) {
    if (!side.length) continue;
    side.sort((a,b) => a - b);
    radius = Math.max(radius, side[Math.min(7, side.length - 1)] + step);
  }
  return Math.min(cap, Math.ceil(radius / step) * step);
}
