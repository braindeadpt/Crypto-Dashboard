import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { WireItem } from "@/lib/data/wire";
import { createRecorder } from "./replay";
import { createSessionBook } from "./session";

type Book = ReturnType<typeof createSessionBook>;
type Sample = Parameters<Book["update"]>[1];

function sample(overrides: Partial<Sample> = {}): Sample {
  return {
    boardAt: null,
    quote: null,
    direct: true,
    flow: true,
    board: [],
    live: [],
    walls: [],
    ...overrides,
  };
}

function liq(id: string, ts: number, side: "long" | "short", usd: number, est = false) {
  return { id, ts, venue: "Binance", sym: "BTCUSDT", side, p: 50_000, usd, ...(est ? { est: true } : {}) };
}

describe("session book", () => {
  it("semeia o quadro sem contar histórico e deduplica directo, quadro, estimativas e muralhas", () => {
    const book = createSessionBook();
    const initial = liq("initial", 1050, "long", 150_000);
    const liveShort = liq("short-live", 1150, "short", 500);
    const estimated = liq("estimated", 1155, "long", 700, true);
    const wall = { kind: "wall_pulled", ts: 1160, side: "bid" as const, p: 49_000, usd: 1_000_000 };

    book.resume("BTC", 1000);
    book.update("BTC", sample({ boardAt: 1100, board: [initial] }), 1100);
    const next = sample({
      boardAt: 1200,
      board: [initial, liveShort, estimated],
      live: [liveShort],
      walls: [wall],
    });
    book.update("BTC", next, 1200);
    book.update("BTC", next, 1200);

    const reading = book.read("BTC", 1200);
    assert.ok(reading);
    assert.equal(reading.count, 1);
    assert.equal(reading.largest?.usd, 500);
    assert.equal(reading.shorts, 500);
    assert.equal(reading.longs, 0);
    assert.equal(reading.pulled, 1);
  });

  it("pausa e retoma sem recontar histórico, medindo só o tempo visível", () => {
    const book = createSessionBook();
    const oldLive = liq("old-live", 8000, "long", 900);
    const historical = liq("historical", 9500, "short", 800);

    book.resume("BTC", 1000);
    book.pause(4000);
    book.resume("BTC", 9000);
    book.update("BTC", sample({ boardAt: 10_000, live: [oldLive], board: [historical] }), 10_000);

    const reading = book.read("BTC", 11_000);
    assert.ok(reading);
    assert.equal(reading.elapsed, 5000);
    assert.equal(reading.count, 0);
    assert.equal(reading.interruptions, 1);
  });

  it("aceita IDs HYPE fora de ordem sem repetir e sem poluir o registo BTC", () => {
    const book = createSessionBook();
    book.resume("BTC", 1000);
    book.resume("HYPE", 1200);

    book.trade("HYPE", { id: 20, time: 1500, usd: 50, buy: true }, 1500);
    book.trade("HYPE", { id: 19, time: 1600, usd: 50, buy: true }, 1600);
    book.trade("HYPE", { id: 20, time: 1700, usd: 50, buy: true }, 1700);

    const hype = book.read("HYPE", 2000);
    const btc = book.read("BTC", 2000);
    assert.ok(hype);
    assert.ok(btc);
    assert.equal(hype.buys, 100);
    assert.equal(btc.buys, 0);
    assert.equal(btc.sells, 0);
    assert.equal(btc.count, 0);
  });
});

function wireItem(id: string, publishedAt: string, tags: string[]): WireItem {
  return {
    id,
    kind: "news",
    title: `Headline ${id}`,
    source: "Fixture",
    url: `https://example.com/${id}`,
    publishedAt,
    tags,
    breaking: false,
  };
}

describe("session replay recorder", () => {
  it("congela segundos completos e separa segmentos depois de retomar", () => {
    const recorder = createRecorder();
    recorder.resume(1000);
    recorder.quote(1100, 500);
    recorder.trade(1300, true, 40);
    recorder.liquidation(1400, "short", 200, "Binance");
    recorder.liquidation(1500, "long", 150, "Binance");

    const frozen = recorder.snapshot(4000);
    assert.ok(frozen);
    assert.equal(frozen.frames[0]?.count, 2);
    assert.equal(frozen.frames[0]?.largest?.usd, 200);
    assert.equal(frozen.frames[0]?.buy, 40);

    recorder.trade(1700, true, 10);
    assert.equal(frozen.frames[0]?.buy, 40);
    assert.equal(frozen.frames[1], null);

    recorder.resume(5000);
    recorder.quote(5100, 502);
    const later = recorder.snapshot(6000);
    assert.ok(later);
    assert.ok(later.frames[0]);
    assert.ok(later.frames[4]);
    assert.notEqual(later.frames[0].segment, later.frames[4].segment);
  });

  it("marca só manchetes BTC dentro da sessão e expira fora da janela", () => {
    const recorder = createRecorder();
    const items = [
      wireItem("valid-btc", new Date(2000).toISOString(), ["BTC"]),
      wireItem("eth", new Date(2000).toISOString(), ["ETH"]),
      wireItem("pre-entry", new Date(500).toISOString(), ["BTC"]),
      wireItem("future", new Date(6000).toISOString(), ["BTC"]),
    ];

    recorder.resume(1000);
    recorder.headlines("BTC", items, 4000);
    const clip = recorder.snapshot(5000);
    assert.ok(clip);
    assert.equal(clip.frames.filter((frame) => frame?.news).length, 1);
    assert.equal(clip.frames[1]?.news?.title, "Headline valid-btc");
    assert.equal(recorder.snapshot(905_000), null);
  });
});
