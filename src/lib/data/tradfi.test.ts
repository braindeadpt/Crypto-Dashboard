import assert from "node:assert/strict";
import test from "node:test";
import { parseTradfi } from "./tradfi";

const at = 1_700_000_000_000;

test("pairs xyz marks by original index and computes signed percentage changes", () => {
  const universe = ["xyz:GOLD", "xyz:OTHER", "xyz:SILVER", "xyz:XYZ100", "xyz:SP500", "xyz:BRENTOIL"]
    .map((name) => ({ name }));
  const contexts = ["110", "999", "75", "100", "125", "50"]
    .map((markPx) => ({ markPx, prevDayPx: "100", oraclePx: "1" }));
  assert.deepEqual(parseTradfi([{ universe }, contexts], at), {
    at,
    quotes: {
      GOLD: { price: 110, change: 10 },
      SILVER: { price: 75, change: -25 },
      XYZ100: { price: 100, change: 0 },
      SP500: { price: 125, change: 25 },
      BRENTOIL: { price: 50, change: -50 },
    },
  });
});

test("excludes delisted, wrong-dex and invalid marks without shifting contexts", () => {
  const universe = [
    { name: "xyz:GOLD", isDelisted: true },
    { name: "other:SILVER" },
    { name: "SP500" },
    { name: "xyz:BRENTOIL" },
    { name: "xyz:XYZ100" },
  ];
  for (const invalid of [undefined, null, true, "0", "-2", "NaN", "Infinity", ""]) {
    const contexts = [
      { markPx: "1" }, { markPx: "2" }, { markPx: "3" },
      { markPx: invalid }, { markPx: "4", prevDayPx: invalid },
    ];
    assert.deepEqual(parseTradfi([{ universe }, contexts], at).quotes, {
      XYZ100: { price: 4, change: null },
    });
  }
});

test("rejects malformed, misaligned and unusable snapshots", () => {
  const meta = { universe: [{ name: "xyz:GOLD" }] };
  for (const payload of [null, {}, [meta, []], [meta, [{}]], [{ universe: [] }, []]]) {
    assert.throws(() => parseTradfi(payload, at), /Hyperliquid xyz/);
  }
});
