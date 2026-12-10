import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildRecapView, type RawContext, type RawRecap } from "@/lib/frente/lqRecap";

/** Dados sintéticos (não se guardam respostas reais da API paga no repositório). */
const recap: RawRecap = {
  meta: { as_of: "2026-12-10T17:00:05Z", alerts: [] },
  coins: [
    {
      price_then: 100,
      price_now: 98,
      high: 101,
      low: 97,
      liq_long_usd: 3e6,
      liq_short_usd: 1e6,
      liquidations: 120,
      largest_liq_usd: 5e5,
      oi_chg: -0.02,
      funding_then_8h_pct: -0.001,
      funding_now_8h_pct: 0.002,
      long_then_pct: 60,
      long_now_pct: 64,
      chg: -0.02,
      cascades: 2,
      clusters_reached: 1,
    },
  ],
  notable: [
    { t: "2026-12-10T16:00:00Z", kind: "funding_flip", to: "positive" },
    { t: "2026-12-10T15:00:00Z", kind: "cascade", side: "long", usd: 2e6, n: 3 },
    { t: "2026-12-10T14:00:00Z", kind: "skirmish", usd: 1 }, // tipo que não sabemos descrever: fica de fora
    { t: "2026-12-10T13:00:00Z", kind: "wall_held", side: "middle", usd: 1, p: 1 }, // lado inválido: fica de fora
  ],
  hyperliquid: {
    takers_sold: { longs_liquidated_usd: 10, closing_longs_usd: 20, opening_shorts_usd: 30, twap_usd: 5, total_usd: 65 },
    takers_bought: { shorts_liquidated_usd: 1, closing_shorts_usd: 2, opening_longs_usd: 3, twap_usd: 0, total_usd: 6 },
    fired: { sell_stops_usd: 7, buy_stops_usd: 8 },
  },
};

const context: RawContext = {
  meta: { as_of: "2026-12-10T16:59:00Z", alerts: ["price late"] },
  figures: [
    { figure: "accounts_long_pct", now: 64, above_30d: 0.05, low_30d: 55, median_30d: 70, high_30d: 80 },
    { figure: "funding_8h_pct", now: 0.002, above_30d: 0.5, low_30d: -0.01, median_30d: 0.002, high_30d: 0.01 },
    { figure: "something_new", now: 1, above_30d: 0.99, low_30d: 0, median_30d: 0, high_30d: 1 },
  ],
};

describe("buildRecapView", () => {
  it("converte fracções em percentagens e guarda o período", () => {
    const v = buildRecapView("BTC", { recap, liquidations: null, cascades: null, context: null });
    assert.equal(v.period?.chgPct, -2);
    assert.equal(v.period?.oiChgPct, -2);
    assert.equal(v.period?.longNow, 64);
    assert.equal(v.period?.liqLongUsd, 3e6);
  });

  it("só passa acontecimentos que sabe descrever, e com campos válidos", () => {
    const v = buildRecapView("BTC", { recap, liquidations: null, cascades: null, context: null });
    assert.deepEqual(
      v.notable.map((n) => n.kind),
      ["funding_flip", "cascade"],
    );
  });

  it("fora do normal = só os indicadores conhecidos no extremo dos 30 dias", () => {
    const v = buildRecapView("BTC", { recap: null, liquidations: null, cascades: null, context });
    assert.deepEqual(
      v.unusual.map((u) => u.figure),
      ["accounts_long_pct"],
    );
  });

  it("a idade é a do dado mais antigo, e um aviso de feed atrasado passa", () => {
    const v = buildRecapView("BTC", { recap, liquidations: null, cascades: null, context });
    assert.equal(v.asOf, "2026-12-10T16:59:00Z");
    assert.equal(v.late, true);
  });

  it("Hyperliquid: separa liquidações, fechos, aberturas e TWAP de cada lado", () => {
    const v = buildRecapView("BTC", { recap, liquidations: null, cascades: null, context: null });
    assert.deepEqual(v.hl?.sold, { liquidated: 10, closing: 20, opening: 30, twap: 5, total: 65 });
    assert.deepEqual(v.hl?.stopsFired, { sell: 7, buy: 8 });
  });

  it("sem nenhuma resposta, nada é inventado", () => {
    const v = buildRecapView("BTC", { recap: null, liquidations: null, cascades: null, context: null }, { recap: "budget" });
    assert.equal(v.period, null);
    assert.equal(v.day, null);
    assert.equal(v.hl, null);
    assert.equal(v.asOf, null);
    assert.deepEqual(v.notable, []);
    assert.deepEqual(v.errors, { recap: "budget" });
  });

  it("cascatas: lado pelo maior dos dois, ordenadas por tamanho", () => {
    const v = buildRecapView("BTC", {
      recap: null,
      liquidations: null,
      context: null,
      cascades: {
        threshold_usd_per_min: 2e6,
        count: 2,
        cascades: [
          { start: "a", minutes: 2, long_usd: 1e6, short_usd: 3e6, side: "shorts", peak_minute_usd: 2e6, open: 1, close: 2 },
          { start: "b", minutes: 1, long_usd: 9e6, short_usd: 0, side: "longs", peak_minute_usd: 9e6, open: 2, close: 1 },
        ],
      },
    });
    assert.deepEqual(
      v.cascades?.items.map((c) => [c.start, c.side, c.usd]),
      [
        ["b", "long", 9e6],
        ["a", "short", 4e6],
      ],
    );
  });
});
