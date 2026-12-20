import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { LqHeatProfile } from "../hooks/useLiquidateBattle";
import { appendLiveHeat, heatRadius, liveColumns, liveHeatAt, LIVE_HOLD_MS, type LiveHeatFrame } from "./liveHeat";

function heat(): LqHeatProfile {
  return { grid: { pTop: 100, step: 2, n: 2, unit: 10 }, live: [5, 0], levels: [] };
}

describe("live heat observations", () => {
  it("converts bins using the grid and copies the observation", () => {
    const profile = heat();
    const frames = appendLiveHeat([], 1000, profile, 1000);
    profile.live[0] = 100;
    assert.deepEqual(frames, [{ at: 1000, top: 100, step: 2, usd: [1, 0] }]);
  });

  it("uses the supplied unit even when it is below one", () => {
    for (const [step, unit, expected] of [
      [25, 100, 25], [1, 5, 20], [.05, .2, 25], [.05, .1, 50], [.1, .5, 20],
    ]) {
      const profile = heat();
      profile.grid = { ...profile.grid, step, unit };
      profile.live = [100, 0];
      assert.deepEqual(appendLiveHeat([], 1000, profile, 1000)[0].usd, [expected, 0]);
    }
  });

  it("rejects future, duplicate, out-of-order and overly frequent observations", () => {
    const frames = appendLiveHeat([], 10000, heat(), 10000);
    for (const at of [NaN, 9000, 10000, 14999, 20000]) {
      assert.equal(appendLiveHeat(frames, at, heat(), 15000), frames);
    }
    assert.equal(appendLiveHeat(frames, 15000, heat(), 15000).length, 2);
    assert.equal(appendLiveHeat(frames, 15000, heat(), NaN), frames);
  });

  it("rejects invalid grids and bins without shifting prices", () => {
    for (const profile of [
      { ...heat(), grid: { ...heat().grid, step: 0 } },
      { ...heat(), grid: { ...heat().grid, unit: 0 } },
      { ...heat(), grid: { ...heat().grid, unit: -1 } },
      { ...heat(), grid: { ...heat().grid, unit: NaN } },
      { ...heat(), grid: { ...heat().grid, pTop: 1 } },
      { ...heat(), live: [1, NaN] },
      { ...heat(), live: [1, -1] },
      { ...heat(), live: [] },
    ]) assert.deepEqual(appendLiveHeat([], 0, profile, 0), []);
  });

  it("retains the cutoff predecessor and bounds storage", () => {
    let frames: LiveHeatFrame[] = [];
    for (let at = 0; at <= 400000; at += 5000) frames = appendLiveHeat(frames, at, heat(), at);
    assert.equal(frames[0].at, 100000);
    assert.equal(frames.length, 61);
    assert.equal(appendLiveHeat(frames, 402500, heat(), 402500), frames);
    const sparse = appendLiveHeat(frames.slice(0, -1), 402500, heat(), 402500);
    assert.equal(sparse.length, 61);
    assert.equal(sparse[0].at, 100000);
    const gap = appendLiveHeat(sparse, 800000, heat(), 800000);
    assert.deepEqual(gap.map((frame) => frame.at), [402500, 800000]);
    assert.ok(gap.length <= 72);
  });

  it("respects subsequent frames and leaves expired gaps empty", () => {
    let frames = appendLiveHeat([], 1000, heat(), 1000);
    frames = appendLiveHeat(frames, 11000, heat(), 11000);
    frames = appendLiveHeat(frames, 70000, heat(), 70000);
    assert.equal(liveHeatAt(frames, 999), undefined);
    assert.equal(liveHeatAt(frames, 10999)?.at, 1000);
    assert.equal(liveHeatAt(frames, 11000)?.at, 11000);
    assert.equal(liveHeatAt(frames, 11000 + LIVE_HOLD_MS - 1)?.at, 11000);
    assert.equal(liveHeatAt(frames, 11000 + LIVE_HOLD_MS), undefined);
    assert.equal(liveHeatAt(frames, 70000)?.at, 70000);
    assert.equal(liveHeatAt(frames, Infinity), undefined);
  });
});

it("clips history at the first board, respects changing price grids and leaves holes", () => {
  const columns = liveColumns([
    { at: 20_000, top: 100, step: 1, usd: [30, 20] },
    { at: 75_000, top: 120, step: 2, usd: [5, 0] },
  ], {
    coin: "BTC", model: "oi-delta", source: "liquidate-fun", priceMin: 90, binCount: 2,
    binSize: 10, totalLongsUsd: 4, totalShortsUsd: 3, leverageDist: {}, mmr: 0, generatedAt: "",
    strips: [{time: 1, longs: [4, 0], shorts: [0, 3]}],
  }, 300_000, 5_000, 80_000);
  assert.deepEqual(columns.map(c => [c.from, c.until, c.top, c.step, c.usd]), [
    [5000, 20000, 100, 10, [3, 4]],
    [20000, 60000, 100, 1, [30, 20]],
    [75000, 80000, 120, 2, [5, 0]],
  ]);
});

it("keeps both sides of a quiet quote visible without chasing distant levels", () => {
  const levels = Array.from({length: 8}, (_, i) => ({ p: 46_700 + 50 * i, usd: 100 }));
  levels.push({p: 46_150, usd: 80}, {p: 40_000, usd: 1e9});
  assert.equal(heatRadius(46_400, 50, levels), 700);
  assert.equal(heatRadius(46_400, 50, []), 0);
  assert.ok(heatRadius(100, 1, [{p: 99, usd: 1}]) <= 2.2);
});

it("keeps the archive visible when there are no live frames", () => {
  const [col] = liveColumns([], {
    coin: "BTC", model: "oi-delta", source: "liquidate-fun", priceMin: 90, binCount: 2,
    binSize: 10, totalLongsUsd: 4, totalShortsUsd: 3, leverageDist: {}, mmr: 0, generatedAt: "",
    strips: [{time: 1, longs: [4, 0], shorts: [0, 3]}],
  }, 300_000, 5_000, 80_000);
  assert.deepEqual([col.from, col.until, col.session, col.usd], [5000, 80000, false, [3, 4]]);
});

it("keeps a smaller opposing cluster in the automatic range", () => {
  const levels = [{p: 9_970, usd: 1e6}, {p: 10_180, usd: 400}];
  assert.ok(heatRadius(10_000, 5, levels) > 180);
});

it("recovers a gap only from a new archive sample and preserves actual live windows", () => {
  const columns = liveColumns([
    {at: 250_000, top: 100, step: 1, usd: [30]},
    {at: 394_000, top: 100, step: 1, usd: [40]},
  ], {
    coin: "BTC", model: "oi-delta", source: "liquidate-fun", priceMin: 100, binCount: 1,
    binSize: 1, totalLongsUsd: 4, totalShortsUsd: 3, leverageDist: {}, mmr: 0, generatedAt: "",
    strips: [{time: 0, longs: [4], shorts: [0]}, {time: 300, longs: [8], shorts: [0]}],
  }, 300_000, 120_000, 420_000);
  assert.deepEqual(columns.map(c => [c.from, c.until, c.usd[0]]), [
    [120_000, 250_000, 4], [250_000, 290_000, 30], [300_000, 394_000, 8], [394_000, 420_000, 40],
  ]);
});
