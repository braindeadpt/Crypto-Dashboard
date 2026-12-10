import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildTriggersView } from "@/lib/frente/lqTriggers";

describe("buildTriggersView", () => {
  it("junta stops e take-profits por patamar, separados pelo efeito ao disparar; ignora limites", () => {
    const v = buildTriggersView("BTC", {
      snapshot: "2026-12-10T17:40:00Z",
      ref_price: 100,
      band_pct: 3,
      maps: [
        { kind: "stop", side: "sell", intent: "reduce", usd: 10, shelves: [{ dist_pct: -1, price: 99, usd: 6, orders: 3 }] },
        { kind: "tp", side: "sell", intent: "reduce", usd: 4, shelves: [{ dist_pct: -1, price: 99, usd: 4, orders: 1 }] },
        { kind: "stop", side: "buy", intent: "reduce", usd: 8, shelves: [{ dist_pct: 1, price: 101, usd: 8, orders: 2 }] },
        { kind: "limit", side: "buy", intent: "add", usd: 999, shelves: [{ dist_pct: -0.5, price: 99.5, usd: 999, orders: 9 }] },
        { kind: "stop", side: "sell", intent: "add", usd: 0, shelves: [{ dist_pct: -2, price: 98, usd: 0, orders: 0 }] },
      ],
    });
    assert.deepEqual(
      v.levels.map((l) => [l.p, l.sellUsd, l.buyUsd]),
      [
        [101, 0, 8],
        [99, 10, 0],
      ],
    );
    assert.deepEqual(v.totals, { sellUsd: 14, buyUsd: 8 });
    assert.equal(v.snapshotAt, "2026-12-10T17:40:00Z");
    assert.equal(v.error, null);
  });

  it("sem resposta: vazio com o motivo, nada inventado", () => {
    const v = buildTriggersView("BTC", null, "budget");
    assert.deepEqual(v.levels, []);
    assert.equal(v.refPrice, null);
    assert.equal(v.error, "budget");
  });
});
