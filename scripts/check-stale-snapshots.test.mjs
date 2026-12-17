import assert from "node:assert/strict";
import test from "node:test";
import { stalledSeries } from "./check-stale-snapshots.mjs";

test("a freshly written snapshot cannot hide stalled or missing observations", () => {
  const current = { points: [{ t: "2026-12-16", v: 1 }] };
  const alerts = stalledSeries({
    updatedAt: "2026-12-17T01:00:00Z",
    series: {
      oi_btc: current,
      ls_btc: { points: [{ t: "2026-11-28", v: 1 }, { t: "2026-12-17", v: null }, { t: "2026-12-18", v: 2 }] },
      funding_btc: current,
      price_btc_1h: { points: [{ t: "2026-12-17T00", v: 1 }] },
    },
  }, Date.parse("2026-12-17T01:00:00Z"));
  assert.equal(alerts.length, 1);
  assert.match(alerts[0], /ls_btc.*2026-11-28/);
});
