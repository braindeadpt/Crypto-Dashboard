import { test } from "node:test";
import assert from "node:assert/strict";
import { closedHourlyBtcPoints } from "./binanceHourly";

const hour = 3_600_000;
const open = Date.parse("2026-12-01T16:00:00Z");
function candle(start: number, price: string | number = "123") {
  return [start, "", "", "", price, "", start + hour - 1];
}

test("only elapsed aligned hourly candles with valid close and price are accepted", () => {
  const now = open + hour;
  assert.deepEqual(closedHourlyBtcPoints([
    candle(open), candle(open + hour), candle(open + 1),
    candle(open - hour, "NaN"), candle(open - 2 * hour, "0"),
    [open - 3 * hour, "", "", "", "12", "", open - 2 * hour],
  ], now), [{ t: "2026-12-01T16", v: 123 }]);
});

test("no closed candles fails ingestion", () => {
  assert.throws(() => closedHourlyBtcPoints([candle(open)], open + hour - 1));
  assert.throws(() => closedHourlyBtcPoints([], open));
});
