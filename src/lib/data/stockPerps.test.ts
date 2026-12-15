import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { toBoard, toStockPerp } from "./stockPerps";

const meta = { ticker: "NVDA", name: "NVIDIA" };
const p = { markPrice: "120.07", indexPrice: "120.00", lastFundingRate: "0.0001", time: 1 };
const t = { priceChangePercent: "-2.84", quoteVolume: "1062027598.7" };

describe("stockPerps", () => {
  it("diferença ao índice, funding ao ano e posições em USD", () => {
    const r = toStockPerp(meta, p, t, { openInterest: "10" })!;
    assert.equal(r.basisPct.toFixed(4), "0.0583");
    assert.equal(r.fundingAnnualPct.toFixed(2), "10.95"); // 0,01 % × 3 por dia × 365
    assert.equal(r.openInterestUsd.toFixed(2), "1200.70");
    assert.equal(r.change24hPct, -2.84);
  });

  it("sem preço ou com campos estragados devolve null, nunca um zero", () => {
    assert.equal(toStockPerp(meta, { ...p, indexPrice: "0" }, t, { openInterest: "1" }), null);
    assert.equal(toStockPerp(meta, { ...p, markPrice: "abc" }, t, { openInterest: "1" }), null);
    assert.equal(toStockPerp(meta, p, { ...t, quoteVolume: "" as string }, { openInterest: "1" }), null);
  });

  it("quadro: só liquidações confirmadas; ausente fica null", () => {
    const b = toBoard(
      { cas: { L24: 66619.6, S24: 11339.1, n24: 10, est: { L: 8270 } }, troops: { long: 71.3, lsBy: { Binance: {}, OKX: {} } } },
      5,
    );
    assert.deepEqual(b, { longsLiq24: 66619.6, shortsLiq24: 11339.1, liqCount24: 10, longPct: 71.3, longVenues: 2, at: 5 });
    assert.deepEqual(toBoard({}, 5), { longsLiq24: null, shortsLiq24: null, liqCount24: null, longPct: null, longVenues: 0, at: 5 });
  });
});
