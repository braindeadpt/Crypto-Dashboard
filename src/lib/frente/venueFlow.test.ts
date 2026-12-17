import assert from "node:assert/strict";
import { test } from "node:test";
import { venueFlow } from "./venueFlow";

const empty = { buy: 0, sell: 0, total: 0, net: 0, count: 0, buyPct: null };
const markets = { A: { k: "spot", 5: [3, 1] }, B: { k: "perp", 5: [1, 5] } };

test("ordena por volume e calcula a percentagem sobre o volume agregado", () => {
  const result = venueFlow(markets, "5");
  assert.deepEqual(result.rows, [
    { name: "B", kind: "perp", buy: 1, sell: 5, total: 6, net: -4 },
    { name: "A", kind: "spot", buy: 3, sell: 1, total: 4, net: 2 },
  ]);
  assert.deepEqual(result.all, { buy: 4, sell: 6, total: 10, net: -2, count: 2, buyPct: 40 });
  assert.deepEqual(result.spot, { buy: 3, sell: 1, total: 4, net: 2, count: 1, buyPct: 75 });
  assert.equal(result.perp.net, -4);
});

test("usa apenas a janela pedida, sem recorrer a outras janelas", () => {
  const raw = { ...markets, C: { k: "spot", 5: [8, 9], 15: [2, 0] } };
  const result = venueFlow(raw, "15");
  assert.deepEqual(result.missing, ["A", "B"]);
  assert.equal(result.all.total, 2);
  assert.equal(result.all.buyPct, 100);
});

test("distingue volume zero de dados em falta", () => {
  const result = venueFlow({ A: { k: "spot", 1: [0, 0] } }, "1");
  assert.deepEqual(result.missing, []);
  assert.equal(result.rows.length, 1);
  assert.deepEqual(result.all, { ...empty, count: 1 });
  assert.deepEqual(result.spot, result.all);
  assert.deepEqual(result.perp, empty);
});

test("mantém os excluídos na lista mas retira-os dos totais", () => {
  const result = venueFlow(markets, "5", ["B", "B", "C"]);
  assert.deepEqual(result.rows, venueFlow(markets, "5").rows);
  assert.deepEqual(result.perp, empty);
  assert.deepEqual(result.all, result.spot);
  assert.equal(result.all.count, 1);
  assert.deepEqual(venueFlow(markets, "5", ["A", "B"]).all, empty);
});

test("exige um tipo de mercado explícito e válido", () => {
  const raw = { Spot: { 30: [1, 2] }, B: { k: "future", 30: [1, 2] }, C: null };
  const result = venueFlow(raw, "30", ["B"]);
  assert.deepEqual(result.missing, Object.keys(raw));
  assert.deepEqual(result.all, empty);
});

test("rejeita pares incompletos, excessivos ou com volumes inválidos", () => {
  for (const pair of [null, [], [1], [1, 2, 3], ["1", 2], [0, null], [-1, 0], [1, -2], [NaN, 0], [0, Infinity]]) {
    const result = venueFlow({ A: { k: "perp", 60: pair } }, "60");
    assert.deepEqual(result.missing, ["A"]);
    assert.deepEqual(result.rows, []);
  }
});

test("conta todos os mercados sem limitar a lista aos maiores", () => {
  const raw = Object.fromEntries(
    Array.from({ length: 100 }, (_, i) => [`M${i}`, { k: "perp", 60: [0, i + 1] }]),
  );
  const result = venueFlow(raw, "60");
  assert.equal(result.rows.length, 100);
  assert.equal(result.all.count, 100);
  assert.equal(result.perp.total, 5050);
  assert.equal(result.all.buyPct, 0);
});

test("aceita uma resposta vazia ou inválida sem inventar mercados", () => {
  for (const raw of [undefined, null, {}, [markets.A], "erro"]) {
    assert.deepEqual(venueFlow(raw, "1"), { rows: [], missing: [], all: empty, spot: empty, perp: empty });
  }
});
