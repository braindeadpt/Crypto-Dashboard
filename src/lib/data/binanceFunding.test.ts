import { test } from "node:test";
import assert from "node:assert/strict";
import { dailyFundingPoints } from "./binanceFunding";

test("funding accepts only completed BTCUSDT 16:00 UTC settlements", () => {
  const time = Date.parse("2026-12-01T16:00:00.123Z");
  const row = { symbol: "BTCUSDT", fundingTime: time, fundingRate: "-0.0001" };
  assert.deepEqual(dailyFundingPoints([
    row,
    { ...row, symbol: "ETHUSDT" },
    { ...row, fundingTime: -time },
    { ...row, fundingTime: String(time) },
    { ...row, fundingTime: time - 8 * 3600000 },
    { ...row, fundingTime: time + 1000 },
    { ...row, fundingTime: time + 86400000 },
    { ...row, fundingRate: "Infinity" },
    { ...row, fundingRate: "" },
  ], "2026-12-02"), [{ t: "2026-12-01", v: -0.0001 }]);
});

test("latest millisecond within settlement second wins", () => {
  const row = { symbol: "BTCUSDT", fundingTime: Date.parse("2026-12-01T16:00:00Z"), fundingRate: "1" };
  assert.deepEqual(dailyFundingPoints([
    { ...row, fundingTime: row.fundingTime + 1, fundingRate: "2" }, row,
  ], "2026-12-02"), [{ t: "2026-12-01", v: 2 }]);
});

test("recovery preserves archived days and caches a regional denial", async () => {
  const { recoverDailyFunding } = await import("./binance");
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async () => {
    calls++;
    return new Response(null, { status: 451 });
  }) as typeof fetch;
  const local = [{ t: "2026-12-01", v: 0.01 }];
  try {
    assert.deepEqual(await recoverDailyFunding(local, "2026-12-02"), local);
    assert.deepEqual(await recoverDailyFunding(local, "2026-12-02"), local);
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("missing days are filled without replacing archived rates or requesting complete windows", async () => {
  const { recoverDailyFunding } = await import("./binance");
  const originalFetch = globalThis.fetch;
  let calls = 0;
  const local = [{ t: "2026-12-15", v: 0.0001 }];
  globalThis.fetch = async () => {
    calls++;
    return Response.json(["15", "16", "17"].map(day => ({
      symbol: "BTCUSDT", fundingTime: Date.parse(`2026-12-${day}T16:00:00Z`), fundingRate: "-0.0001",
    })));
  };
  try {
    assert.deepEqual(await recoverDailyFunding(local, "2026-12-17"), [...local, { t: "2026-12-16", v: -0.0001 }]);
    assert.equal(calls, 1);
    const complete = Array.from({ length: 30 }, (_, i) => ({
      t: new Date(Date.UTC(2026, 11, i + 1)).toISOString().slice(0, 10), v: 0,
    }));
    assert.deepEqual(await recoverDailyFunding(complete, "2026-12-31"), complete);
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
