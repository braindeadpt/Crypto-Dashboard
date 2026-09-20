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

test("compact: k/M/B/T em ambos os locales; decimal segue o locale", () => {
  assert.equal(formatNumber(1500, "en", { compact: true, decimals: 1 }), "1.5K");
  const pt = formatNumber(1500, "pt", { compact: true, decimals: 1 });
  assert.ok(pt.startsWith("1,5"), `esperava 1,5… em ${JSON.stringify(pt)}`);
  assert.equal(formatNumber(2_400_000, "en", { compact: true }), "2.4M");
});

test("sign: prefixa + nos positivos, nada nos negativos/zero", () => {
  assert.equal(formatNumber(1.8, "en", { sign: true, decimals: 1 }), "+1.8");
  assert.equal(formatNumber(-1.8, "en", { sign: true, decimals: 1 }), "-1.8");
  assert.equal(formatNumber(0, "en", { sign: true }), "0");
});

test("currency: USD/EUR respeitam o locale", () => {
  const pt = formatNumber(71934, "pt", { currency: "USD", decimals: 0 });
  assert.ok(pt.includes("US$") || pt.includes("$"), JSON.stringify(pt));
  assert.equal(formatNumber(100, "en", { currency: "EUR" }), "€100.00");
});

test("não finito devolve —", () => {
  assert.equal(formatNumber(Number.NaN, "pt"), "—");
  assert.equal(formatNumber(Infinity, "en"), "—");
});
