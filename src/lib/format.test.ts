import assert from "node:assert/strict";
import test from "node:test";
import { formatNumber } from "@/lib/format";

test("PT: milhares com espaço fino U+202F, decimal vírgula", () => {
  const s = formatNumber(71934.5, "pt");
  assert.ok(s.includes(" "), `esperava U+202F em ${JSON.stringify(s)}`);
  assert.ok(s.endsWith(",5"), `esperava vírgula decimal em ${JSON.stringify(s)}`);
  assert.equal(formatNumber(1234567, "pt", { decimals: 0 }), "1 234 567");
});

test("EN: milhares com vírgula, decimal ponto", () => {
  assert.equal(formatNumber(71934.5, "en"), "71,934.5");
  assert.equal(formatNumber(1234567, "en", { decimals: 0 }), "1,234,567");
});

test("compact: EN k/M/B/T; PT mil/M/mil M/biliões (bilião = 10¹² em PT-PT)", () => {
  assert.equal(formatNumber(1500, "en", { compact: true, decimals: 1 }), "1.5 k");
  assert.equal(formatNumber(1500, "pt", { compact: true, decimals: 1 }), "1,5 mil");
  assert.equal(formatNumber(2_400_000, "en", { compact: true }), "2.4 M");
  assert.equal(formatNumber(8.67e9, "en", { compact: true }), "8.7 B");
  assert.equal(formatNumber(8.67e9, "pt", { compact: true }), "8,7 mil M");
  assert.equal(formatNumber(1.76e12, "pt", { compact: true, decimals: 2 }), "1,76 biliões");
  assert.equal(formatNumber(1e12, "pt", { compact: true }), "1 bilião");
});

test("sign: prefixa + nos positivos, nada nos negativos/zero", () => {
  assert.equal(formatNumber(1.8, "en", { sign: true, decimals: 1 }), "+1.8");
  assert.equal(formatNumber(-1.8, "en", { sign: true, decimals: 1 }), "-1.8");
  assert.equal(formatNumber(0, "en", { sign: true }), "0");
});

test("currency: símbolo antes/nunca ISO — $ em EN, sufixo €/$ em PT", () => {
  assert.equal(
    formatNumber(71934, "pt", { currency: "USD", decimals: 0 }),
    "71 934 $",
  );
  assert.equal(formatNumber(100, "en", { currency: "EUR" }), "€100");
  assert.equal(
    formatNumber(8.67e9, "en", { compact: true, currency: "USD" }),
    "$8.7 B",
  );
  assert.equal(
    formatNumber(8.67e9, "pt", { compact: true, currency: "USD" }),
    "8,7 mil M $",
  );
});

test("não finito devolve —", () => {
  assert.equal(formatNumber(Number.NaN, "pt"), "—");
  assert.equal(formatNumber(Infinity, "en"), "—");
});
