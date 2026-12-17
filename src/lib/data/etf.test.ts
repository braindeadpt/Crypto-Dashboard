import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  etfCumulativeSeries,
  etfRecordDays,
  etfWeeklyDelta,
} from "@/lib/data/etfDerived";
import { parseFarsideTable, buildSignal, type EtfAssetFlows, type EtfDailyFlow } from "@/lib/data/etf";
import { recoverDailyOi } from "@/lib/data/binance";
import {
  dailyChanges,
  etfDelayed,
  etfSessions,
  flowWindow,
  oiCalendarChanges,
} from "@/lib/data/flowDays";

function day(date: string, totalUsdM: number): EtfDailyFlow {
  return { date, dateLabel: date, totalUsdM, byTicker: {} };
}

describe("etfCumulativeSeries", () => {
  it("builds a running sum over the sample", () => {
    const cum = etfCumulativeSeries([
      day("2026-09-01", 100),
      day("2026-09-02", -40),
      day("2026-09-03", 10),
    ]);
    assert.deepEqual(
      cum.map((p) => p.cumUsdM),
      [100, 60, 70],
    );
  });

  it("returns empty for empty history", () => {
    assert.deepEqual(etfCumulativeSeries([]), []);
  });
});

describe("etfRecordDays", () => {
  it("finds the largest inflow and outflow inside the sample", () => {
    const rec = etfRecordDays([
      day("2026-09-01", 100),
      day("2026-09-02", 500),
      day("2026-09-03", -200),
      day("2026-09-04", -50),
      day("2026-09-05", 0),
    ]);
    assert.equal(rec.inflow?.date, "2026-09-02");
    assert.equal(rec.inflow?.totalUsdM, 500);
    assert.equal(rec.outflow?.date, "2026-09-03");
    assert.equal(rec.outflow?.totalUsdM, -200);
  });

  it("returns null on the missing side — never an invented record", () => {
    const rec = etfRecordDays([day("2026-09-01", 10)]);
    assert.equal(rec.inflow?.totalUsdM, 10);
    assert.equal(rec.outflow, null);
    assert.deepEqual(etfRecordDays([]), { inflow: null, outflow: null });
  });
});

describe("etfWeeklyDelta", () => {
  it("compares the last 5 days with the previous 5", () => {
    const history = [
      day("d1", 10),
      day("d2", 10),
      day("d3", 10),
      day("d4", 10),
      day("d5", 10), // prev5 = 50
      day("d6", 20),
      day("d7", 20),
      day("d8", -10),
      day("d9", 30),
      day("d10", 40), // last5 = 100
    ];
    const w = etfWeeklyDelta(history);
    assert.equal(w.last5, 100);
    assert.equal(w.prev5, 50);
  });

  it("declares prev5 a gap under 10 days — no partial-week invention", () => {
    const w = etfWeeklyDelta([day("d1", 5), day("d2", 5)]);
    assert.equal(w.last5, 10);
    assert.equal(w.prev5, null);
    assert.deepEqual(etfWeeklyDelta([]), { last5: null, prev5: null });
  });
});

function asset(
  id: "BTC" | "ETH",
  history: EtfDailyFlow[],
  latest: EtfDailyFlow | null = history.at(-1) ?? null,
): EtfAssetFlows {
  return {
    asset: id,
    unit: "USDm",
    latest,
    previous: history.at(-2) ?? null,
    streakDays: 0,
    sum5dUsdM: null,
    sum20dUsdM: null,
    history,
    source: "fixture",
    sourceUrl: "fixture",
    updatedAt: "2026-12-14T00:00:00Z",
  };
}

describe("etfSessions", () => {
  it("does not combine the latest union row when BTC and ETH sessions differ", () => {
    const sharedBtc = day("2026-12-11", 80);
    const sharedEth = day("2026-12-11", 20);
    const btc = asset("BTC", [sharedBtc], day("2026-12-14", 100));
    const eth = asset("ETH", [sharedEth], sharedEth);
    const sessions = etfSessions(btc, eth);

    assert.equal(sessions.latest?.t, "2026-12-14");
    assert.equal(sessions.latest?.btcM, 100);
    assert.equal(sessions.latest?.ethM, null);
    assert.equal(sessions.latest?.v, null);
    assert.deepEqual(sessions.points, [{ t: "2026-12-11", v: 100 }]);
    assert.equal(buildSignal(btc, eth).tone, "warn");
    assert.match(buildSignal(btc, eth).spotBidEn, /Partial coverage/);
  });

  it("preserves an explicit zero and deduplicates latest repeated in history", () => {
    const zeroB = day("2026-12-11", 0);
    const zeroE = day("2026-12-11", 0);
    const sessions = etfSessions(
      asset("BTC", [zeroB], zeroB),
      asset("ETH", [zeroE], zeroE),
    );
    assert.deepEqual(sessions.rows, [{ t: "2026-12-11", btcM: 0, ethM: 0, v: 0 }]);
    assert.deepEqual(sessions.points, [{ t: "2026-12-11", v: 0 }]);
  });

  it("returns null sum5 when one trading session is missing", () => {
    const dates = [
      "2026-12-07",
      "2026-12-08",
      "2026-12-09",
      "2026-12-11",
      "2026-12-14",
    ];
    const history = dates.map((d) => day(d, 10));
    const sessions = etfSessions(
      asset("BTC", history),
      asset("ETH", history),
    );
    assert.equal(sessions.sum5, null);
  });

  it("stays empty when both legs are empty", () => {
    assert.deepEqual(etfSessions(null, null), { rows: [], points: [], latest: null, sum5: null });
  });
});

describe("etfDelayed", () => {
  const noonEt = (day: string) => Date.parse(`${day}T17:00:00Z`);

  it("keeps the previous Thursday fresh through the Christmas weekend and Monday", () => {
    const thu = "2026-12-24";
    assert.equal(etfDelayed(thu, noonEt("2026-12-26")), false);
    assert.equal(etfDelayed(thu, noonEt("2026-12-27")), false);
    assert.equal(etfDelayed(thu, noonEt("2026-12-28")), false);
    assert.equal(etfDelayed(thu, noonEt("2026-12-29")), true);
    assert.equal(etfDelayed("2026-12-28", noonEt("2026-12-29")), false);
  });
});

describe("daily flow helpers", () => {
  it("computes exact daily changes across sorted input without bridging gaps", () => {
    const changes = dailyChanges([
      { t: "2026-12-05", v: 160 },
      { t: "2026-12-01", v: 100 },
      { t: "2026-12-04", v: 180 },
      { t: "2026-12-03", v: 180 },
    ]);
    assert.deepEqual(changes, [
      { t: "2026-12-04", v: 0 },
      { t: "2026-12-05", v: -20 },
    ]);
    assert.deepEqual(flowWindow(changes, "2026-12-05").slice(-3), [null, 0, -20]);
  });

  it("labels the Binance midnight OI delta with the UTC calendar day it covers", () => {
    assert.deepEqual(
      oiCalendarChanges([
        { t: "2026-12-02", v: 100 },
        { t: "2026-12-03", v: 120 },
      ]),
      [{ t: "2026-12-02", v: 20 }],
    );
  });
});

describe("parseFarsideTable", () => {
  it("uses the marked Total column, excludes missing totals and keeps explicit zero rows", () => {
    const html = `
      <table>
        <tr><th>Date</th><th>IBIT</th><th>FBTC</th><th>Total</th></tr>
        <tr><td>1 Dec 2026</td><td>5</td><td>3</td><td>-</td></tr>
        <tr><td>2 Dec 2026</td><td>2</td><td>-2</td><td>0</td></tr>
      </table>`;
    assert.deepEqual(parseFarsideTable(html, "IBIT"), [
      {
        date: "2026-12-02",
        dateLabel: "2 Dec 2026",
        totalUsdM: 0,
        byTicker: { IBIT: 2, FBTC: -2 },
      },
    ]);
  });
});

describe("recoverDailyOi", () => {
  it("keeps the local series after a fetch failure, then repairs only missing valid days", async () => {
    const local = [{ t: "2026-12-02", v: 100 }];
    const originalFetch = globalThis.fetch;
    let fail = true;
    globalThis.fetch = (async () => {
      if (fail) throw new Error("synthetic network failure");
      return new Response(JSON.stringify([
        { timestamp: Date.parse("2026-12-03"), sumOpenInterestValue: "120" },
        { timestamp: Date.parse("2026-12-02"), sumOpenInterestValue: "999" },
        { timestamp: Date.parse("2026-12-01"), sumOpenInterestValue: "" },
      ]));
    }) as typeof fetch;
    try {
      assert.deepEqual(await recoverDailyOi(local, "2026-12-03"), local);
      fail = false;
      assert.deepEqual(await recoverDailyOi(local, "2026-12-03"), [
        { t: "2026-12-02", v: 100 },
        { t: "2026-12-03", v: 120 },
      ]);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
