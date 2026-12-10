import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildReserves, buildTransfers, type RawTransfers } from "@/lib/fluxos/lqFlows";

describe("buildReserves", () => {
  it("usa o total horário e ordena as corretoras pelo saldo", () => {
    const v = buildReserves("BTC", {
      at: "2026-12-10T19:00:00Z",
      total: { balance: 100, usd: 5e6, chg_1d: -1, chg_7d: -5, chg_30d: 3 },
      exchanges: [
        { exchange: "B", balance: 30, share: 0.3, chg_1d: 0, chg_7d: 1, chg_30d: 0 },
        { exchange: "A", balance: 70, share: 0.7, chg_1d: 0, chg_7d: -6, chg_30d: 0 },
        { exchange: "Vazia", balance: 0, share: 0, chg_1d: 0, chg_7d: 0, chg_30d: 0 },
      ],
      rows: [{ day: "2026-12-09", balance: 101, price: 1, exchanges: 21 }],
    });
    assert.equal(v?.balance, 100);
    assert.deepEqual(v?.chg, { d1: -1, d7: -5, d30: 3 });
    assert.deepEqual(v?.exchanges.map((e) => e.name), ["A", "B"]);
    assert.equal(v?.daily.length, 1);
  });

  it("sem total, nada", () => {
    assert.equal(buildReserves("ETH", null), null);
    assert.equal(buildReserves("ETH", {}), null);
  });
});

describe("buildTransfers", () => {
  const row = (t: string, from: string, to: string, usd: number, asset = "DAI") => ({ t, chain: "ethereum", asset, usd, amount: usd, from, to, hops: 1 });
  const raw: RawTransfers = {
    hours: 24,
    total: { transfers: 9, usd: 9e9, from: "a", to: "b" },
    rows: [
      row("2026-12-10T10:00:00Z", "Sky", "unknown wallet", 5e8),
      row("2026-12-10T11:00:00Z", "Sky", "unknown wallet", 5e8 - 1),
      row("2026-12-10T12:00:00Z", "Sky", "unknown wallet", 5e8 - 2), // terceira do mesmo par: fica de fora
      row("2026-12-10T12:00:00Z", "Sky", "unknown wallet", 5e8 - 2), // repetida (mesma perna): fica de fora
      row("2026-12-10T13:00:00Z", "unknown wallet", "unknown wallet", 9e8), // sem nome: só se não houver nenhuma com nome
      row("2026-12-10T14:00:00Z", "Base", "Kraken", 1.5e8, "ETH"),
    ],
    sides: [
      { name: "Sky", received_usd: 0, sent_usd: 8e9, net_usd: -8e9, transfers: 20 },
      { name: "unknown wallet", received_usd: 1, sent_usd: 1, net_usd: 0, transfers: 2 },
      { name: "Coinbase", received_usd: 2e9, sent_usd: 5e8, net_usd: 1.5e9, transfers: 9 },
    ],
    assets: [{ asset: "DAI", transfers: 5, usd: 2e9 }],
  };

  it("primeiro as transferências com nome, no máximo 2 por par, sem pernas repetidas", () => {
    const v = buildTransfers(raw)!;
    assert.deepEqual(
      v.largest.map((r) => [r.from, r.to, r.usd]),
      [
        ["Sky", null, 5e8],
        ["Sky", null, 5e8 - 1],
        ["Base", "Kraken", 1.5e8],
      ],
    );
  });

  it("entidades com nome pelo saldo líquido; 'unknown wallet' fica de fora", () => {
    const v = buildTransfers(raw)!;
    assert.deepEqual(v.netSides.map((s) => s.name), ["Sky", "Coinbase"]);
  });

  it("sem nenhuma com nome, mostra as desconhecidas em vez de nada", () => {
    const v = buildTransfers({ ...raw, rows: [row("2026-12-10T13:00:00Z", "unknown wallet", "unknown wallet", 9e8)] })!;
    assert.equal(v.largest.length, 1);
    assert.equal(v.largest[0].from, null);
  });
});
