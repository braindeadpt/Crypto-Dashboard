import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createImpactGate, fromForceLiq, liqKey, mergeTape } from "./lqMerge";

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

  it("impact gate: devolve só eventos novos elegíveis na ordem de entrada", () => {
    const take = createImpactGate();
    const events = [
      { id: "1", ts: 1000, usd: 100_000, est: false },
      { id: "2", ts: 1001, usd: 200_000, est: false },
    ];
    assert.deepEqual(take(events, 1001, true).map((e) => e.id), ["1", "2"]);
    assert.deepEqual(take(events, 1100, true), []);
  });

  it("impact gate: ignorados não produzem impacto e duplicados entram uma vez", () => {
    const take = createImpactGate();
    const now = 10_000;
    assert.deepEqual(
      take(
        [
          { id: "old", ts: now - 4_001, usd: 100_000, est: false },
          { id: "estimated", ts: now, usd: 100_000, est: true },
          { id: "future", ts: now + 1, usd: 100_000, est: false },
          { id: "negative", ts: now, usd: -100_000, est: false },
          { id: "dup", ts: now, usd: 100_000, est: false },
          { id: "dup", ts: now, usd: 100_000, est: false },
        ],
        now,
        true,
      ).map((e) => e.id),
      ["dup"],
    );
  });

  it("impact gate: desligado consome o histórico e ligar não reproduz a pausa", () => {
    const take = createImpactGate();
    const events = [{ id: "paused", ts: 1000, usd: 100_000, est: false }];
    assert.deepEqual(take(events, 1000, false), []);
    assert.deepEqual(take(events, 1100, true), []);
  });
});
