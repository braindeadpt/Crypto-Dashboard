import { test } from "node:test";
import assert from "node:assert/strict";
import { marketRows } from "./marketRows";
import type { AssetQuote } from "../types";

const asset = (name: string, extra: Partial<AssetQuote> = {}): AssetQuote => ({
  id: name, symbol: name, name, price: 1, marketCap: 1, volume24h: 1, change24h: 0, ...extra,
});

test("search folds accents and filters directions without missing values", () => {
  const rows = [asset("Crédito", { change24h: 2 }), asset("B", { change24h: -1 }), asset("C", { change24h: 9, missingChange24h: true })];
  assert.deepEqual(marketRows(rows, "credito", "all", "name", true), [rows[0]]);
  assert.deepEqual(marketRows(rows, "", "up", "name", true), [rows[0]]);
  assert.deepEqual(marketRows(rows, "", "down", "name", true), [rows[1]]);
});
test("unknown values sort last in both directions without mutating input", () => {
  const rows = [asset("A", { marketCap: 0 }), asset("B", { marketCap: 2 }), asset("C", { marketCap: NaN }), asset("D", { marketCap: 1 })];
  const original = rows.slice();
  assert.deepEqual(marketRows(rows, "", "all", "marketCap", true).map(a => a.name), ["D", "B", "A", "C"]);
  assert.deepEqual(marketRows(rows, "", "all", "marketCap", false).map(a => a.name), ["B", "D", "A", "C"]);
  assert.deepEqual(rows, original);
});
test("stable filter uses exact identity pairs", () => {
  const rows = [asset("Euro", { symbol: "XYZ" }), asset("Other", { symbol: "XYZ" })];
  assert.deepEqual(marketRows(rows, "", "stable", "name", true, [{ symbol: "XYZ", name: "Euro" }]), [rows[0]]);
});
