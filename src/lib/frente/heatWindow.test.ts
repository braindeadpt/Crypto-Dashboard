import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { HeatmapData } from "./heatmapTypes";
import { heatIndexAt, heatWindow } from "./heatWindow";

function heat(times: number[]): HeatmapData {
  return {
    coin: "BTC", model: "oi-delta", source: "binance", priceMin: 1, binSize: 1, binCount: 2,
    strips: times.map((time, i) => ({ time, longs: [i + 1, NaN], shorts: [2, 4] })),
    totalLongsUsd: 0, totalShortsUsd: 0, leverageDist: {}, mmr: 0, generatedAt: "",
  };
}

describe("heatWindow", () => {
  it("uses actual timestamps, removes duplicates and future samples, and averages bins", () => {
    const result = heatWindow(heat([0, 10, 10, 25, 45, 80]), 50_000, 30_000);
    assert.deepEqual(result, {
      indices: [3, 4], cadence: 15_000, means: [6.5, 4], first: 25_000, last: 45_000,
    });
  });
  it("handles absent coverage and a single observation", () => {
    assert.deepEqual(heatWindow(null, 10, 10), { indices: [], cadence: 0, means: [], first: null, last: null });
    assert.deepEqual(heatWindow(heat([1, 2]), 10_000, 100), {
      indices: [], cadence: 1000, means: [], first: null, last: null,
    });
    assert.equal(heatWindow(heat([1]), 1000, 100).cadence, 0);
  });
  it("indexes only observations within one cadence, including irregular gaps", () => {
    const hm = heat([0, 10, 10, 40]);
    assert.equal(heatIndexAt(hm, -1, 10_000), -1);
    assert.equal(heatIndexAt(hm, 10_500, 10_000), 1);
    assert.equal(heatIndexAt(hm, 20_001, 10_000), -1);
    assert.equal(heatIndexAt(hm, 40_000, 0), 3);
    assert.equal(heatIndexAt(hm, 40_001, 0), -1);
    assert.equal(heatIndexAt(hm, 50_000, 10_000), 3);
    assert.equal(heatIndexAt(hm, 50_001, 10_000), -1);
  });
});
