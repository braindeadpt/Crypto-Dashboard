import { test } from "node:test";
import assert from "node:assert/strict";
import {
  bucketizeTrades,
  mergeBuckets,
  rescaleBuckets,
  cvdSeries,
  fillGaps,
} from "@/lib/frente/orderflowAgg";

test("bucketizeTrades agrega por lado e soma USD correctamente", () => {
  const trades = [
    { time: 1_000, price: 100, qty: 1, takerBuy: true }, // 100 usd buy @ t=1s
    { time: 2_000, price: 100, qty: 2, takerBuy: false }, // 200 usd sell
    { time: 61_000, price: 50, qty: 4, takerBuy: true }, // 200 usd buy no bucket seguinte
  ];
  const out = bucketizeTrades(trades, 60);
  assert.equal(out.length, 2);
  assert.deepEqual(out[0], { time: 0, buyUsd: 100, sellUsd: 200 });
  assert.deepEqual(out[1], { time: 60, buyUsd: 200, sellUsd: 0 });
});

test("bucketizeTrades ignora trades inválidos", () => {
  const out = bucketizeTrades(
    [
      { time: 1_000, price: NaN, qty: 1, takerBuy: true },
      { time: 1_000, price: 100, qty: 0, takerBuy: true },
      { time: 1_000, price: 100, qty: -1, takerBuy: true },
    ],
    60,
  );
  assert.equal(out.length, 0);
});

test("mergeBuckets soma buckets do mesmo instante", () => {
  const merged = mergeBuckets(
    [{ time: 0, buyUsd: 100, sellUsd: 50 }],
    [
      { time: 0, buyUsd: 20, sellUsd: 10 },
      { time: 60, buyUsd: 5, sellUsd: 0 },
    ],
  );
  assert.deepEqual(merged, [
    { time: 0, buyUsd: 120, sellUsd: 60 },
    { time: 60, buyUsd: 5, sellUsd: 0 },
  ]);
});

test("rescaleBuckets soma exacta para timeframe maior", () => {
  const out = rescaleBuckets(
    [
      { time: 0, buyUsd: 10, sellUsd: 5 },
      { time: 60, buyUsd: 10, sellUsd: 5 },
      { time: 120, buyUsd: 10, sellUsd: 5 },
      { time: 3600, buyUsd: 1, sellUsd: 1 },
    ],
    3600,
  );
  assert.equal(out.length, 2);
  assert.deepEqual(out[0], { time: 0, buyUsd: 30, sellUsd: 15 });
  assert.deepEqual(out[1], { time: 3600, buyUsd: 1, sellUsd: 1 });
});

test("cvdSeries acumula o delta buy−sell", () => {
  const cvd = cvdSeries([
    { time: 0, buyUsd: 100, sellUsd: 40 },
    { time: 60, buyUsd: 10, sellUsd: 80 },
    { time: 120, buyUsd: 50, sellUsd: 0 },
  ]);
  assert.deepEqual(
    cvd.map((c) => c.value),
    [60, -10, 40],
  );
});

test("fillGaps preenche buracos a zero sem inventar volume", () => {
  const filled = fillGaps(
    [
      { time: 0, buyUsd: 10, sellUsd: 0 },
      { time: 180, buyUsd: 5, sellUsd: 0 },
    ],
    60,
  );
  assert.deepEqual(
    filled.map((f) => f.time),
    [0, 60, 120, 180],
  );
  assert.equal(filled[1].buyUsd + filled[2].buyUsd, 0);
});
