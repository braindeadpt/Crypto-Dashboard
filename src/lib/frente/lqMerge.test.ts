import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fromForceLiq, liqKey, mergeTape } from "./lqMerge";

const ws = fromForceLiq({
  id: "x", symbol: "BTCUSDT", side: "long", price: 46747.7, qty: 0.002, notional: 93.4954, time: 1000,
});
const raw = { ts: 1000, venue: "Binance", sym: "BTCUSDT", side: "long" as const, p: 46747.7, usd: 93.49539999999999 };
const board = { ...raw, id: liqKey(raw) };

describe("lqMerge", () => {
  it("a mesma liquidação da Binance pelos dois caminhos conta uma vez", () => {
    assert.equal(ws.id, board.id);
    assert.equal(mergeTape([board], [ws]).length, 1);
  });

  it("junta as novas e ordena da mais recente para a mais antiga", () => {
    const later = { ...ws, ts: 2000, id: liqKey({ ...ws, ts: 2000 }) };
    assert.deepEqual(mergeTape([board], [ws, later]).map((e) => e.ts), [2000, 1000]);
    assert.equal(mergeTape([board], [later], 1)[0].ts, 2000);
  });

  it("noutras bolsas e nas estimativas, o valor distingue", () => {
    const a = { ...raw, venue: "OKX", usd: 10 };
    assert.notEqual(liqKey(a), liqKey({ ...a, usd: 20 }));
    assert.notEqual(liqKey({ ...raw, est: true }), liqKey(raw));
  });
});
