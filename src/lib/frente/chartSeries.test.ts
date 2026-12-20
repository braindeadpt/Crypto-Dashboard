import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { chartSeries } from "./chartSeries";
import type { FrenteCandle } from "./candles";

const candle = (time: number, open: number, close: number): FrenteCandle => ({
  time, open, close, high: Math.max(open, close), low: Math.min(open, close), volume: 1,
});

describe("chartSeries", () => {
  it("dates opens and completed closes without using future closes", () => {
    const rows = chartSeries([candle(0, 10, 11), candle(300, 11, 99)], [], [], [], 360_000, 400_000, 100, null);
    assert.deepEqual(rows.map(({ t, p }) => [t, p]), [[0, 10], [300_000, 11]]);
    assert.equal(rows[1].gap, false);
  });

  it("prefers minute data and retains sparse five-minute coverage", () => {
    const rows = chartSeries([candle(0, 10, 15), candle(300, 15, 20)],
      [candle(60, 12, 13)], [], [], 600_000, 600_000, 100, null);
    assert.deepEqual(rows.map(({ t, p }) => [t, p]),
      [[0, 10], [60_000, 12], [120_000, 13], [300_000, 15], [600_000, 20]]);
    assert.ok(rows.slice(1).every((p) => !p.gap));
  });

  it("fills with ticks and own observations, marking gaps and retaining one prior point", () => {
    const rows = chartSeries([], [], [{ t: 10_000, p: 2 }, { t: 80_000, p: 3 }],
      [{ t: 85_000, p: 4 }], 100_000, 30_000, 100, 5);
    assert.deepEqual(rows.map(({ t, gap }) => [t, gap]),
      [[10_000, true], [80_000, true], [85_000, false], [100_000, false]]);
  });

  it("ignores invalid and future observations and omits absent current", () => {
    assert.deepEqual(chartSeries([], [], [{ t: 1, p: NaN }, { t: 200, p: 2 }], [],
      100, 100, 10, null), []);
  });

  it("groups a live burst even when most of the day has no ticks", () => {
    const ticks = Array.from({length: 50}, (_, i) => ({t: 86400000 - 50000 + i * 1000, p: 100 + i}));
    const rows = chartSeries([], [], ticks, [], 86400000, 86400000, 1000, 150);
    assert.deepEqual(rows.map(row => row.p), [100, 149, 150]);
  });

  it("preserves extrema, order and last point when sampling dense ticks", () => {
    const ticks = Array.from({ length: 100 }, (_, i) => ({ t: i * 1000, p: i === 20 ? 100 : i === 30 ? 1 : 10 }));
    const rows = chartSeries([], [], ticks, [], 100_000, 100_000, 2, null);
    assert.ok(rows.some((p) => p.p === 100));
    assert.ok(rows.some((p) => p.p === 1));
    assert.equal(rows.at(-1)?.t, 99_000);
    assert.ok(rows.every((p, i) => i === 0 || p.t > rows[i - 1].t));
    assert.ok(rows.length < ticks.length);
  });
});

it("never promotes a cached partial candle to a close as the clock advances", () => {
  const partial = { ...candle(60, 101, 999), partial: true };
  const last = {t: 98_000, p: 103};
  for (const now of [105_000, 120_000, 150_000]) {
    const points = chartSeries([], [partial], [], [last], now, 120_000, 500, null);
    assert.deepEqual(points.map(p => p.p), [101, 103]);
    assert.equal(points.at(-1)?.t, last.t);
  }
  const done = chartSeries([], [candle(60, 101, 105)], [], [last], 150_000, 120_000, 500, null);
  assert.equal(done.at(-1)?.p, 105);
  assert.equal(chartSeries([{...partial, time: 0}], [], [], [], 310_000, 400_000, 500, null).length, 1);
});

it("recovers a ten hour outage from confirmed archive closes without overriding the venue", () => {
  const hour = 3600_000;
  const closes = Array.from({length: 120}, (_, i) => ({t: (i+1) * 300_000, p: 100 + i}));
  const points = chartSeries([candle(0, 98, 99)], [], [], [{t: 10*hour, p: 220}],
    10*hour, 24*hour, 1200, null, closes);
  assert.equal(points.length, 121);
  assert.equal(points[1].p, 99);
  assert.equal(points.at(-1)?.p, 220);
  assert.ok(points.slice(1).every(p => !p.gap));
  const missing = chartSeries([], [], [], [], 10*hour, 24*hour, 1200, null,
    closes.filter((_, i) => i !== 65));
  assert.equal(missing[65].gap, true);
});
