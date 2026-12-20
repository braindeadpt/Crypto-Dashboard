import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { slimSnap, takeLqSnapshot } from "./lqSnapshot";
import { unpackHeat } from "./heatTransport";

function fake() {
  let closed = 0;
  const ws = {
    onmessage: null as ((e: MessageEvent) => void) | null,
    onerror: null as ((e: Event) => void) | null,
    onclose: null as ((e: CloseEvent) => void) | null,
    close: () => {
      closed++;
    },
  };
  const send = (v: unknown) => ws.onmessage?.({ data: typeof v === "string" ? v : JSON.stringify(v) } as MessageEvent);
  return { ws, send, closed: () => closed };
}
const timing = { intelMs: 10, timeoutMs: 40 };

describe("lqSnapshot", () => {
  it("guarda snap + intel e fecha logo a ligação", async () => {
    const f = fake();
    const p = takeLqSnapshot("BTC", () => f.ws, timing);
    f.send("{partido");
    f.send([{ t: "snap", price: 1, marks: "peso a mais" }, { t: "intel", vflow: {} }]);
    const s = await p;
    assert.deepEqual(s.msgs.map((m) => m.t), ["snap", "intel"]);
    assert.equal("marks" in s.msgs[0], false);
    assert.equal(f.closed(), 1);
  });

  it("sem intel, segue só com o quadro", async () => {
    const f = fake();
    const p = takeLqSnapshot("BTC", () => f.ws, timing);
    f.send({ t: "snap", price: 1 });
    assert.equal((await p).msgs.length, 1);
  });

  it("sem quadro falha, nunca devolve um vazio", async () => {
    const f = fake();
    await assert.rejects(takeLqSnapshot("BTC", () => f.ws, timing));
    assert.equal(f.closed(), 1);
  });

  it("não inventa campos em falta", () => {
    assert.deepEqual(slimSnap({ t: "snap" }), { t: "snap" });
  });

  it("intel transporta só fluxo e pressão, nunca histórico nem profundidade", async () => {
    const f = fake();
    const p = takeLqSnapshot("BTC", () => f.ws, timing);
    f.send({ t: "snap", price: 1 });
    f.send({
      t: "intel",
      c: "BTC",
      coin: "BTC",
      vflow: { binance: { "1": [1, 2] } },
      pressure: { score: 3, fuel: 4 },
      hist: [{ heavy: true }],
      depth: { heavy: true },
    });
    const s = await p;
    assert.deepEqual(s.msgs[1], {
      t: "intel",
      c: "BTC",
      coin: "BTC",
      vflow: { binance: { "1": [1, 2] } },
      pressure: { score: 3, fuel: 4 },
    });
  });

  it("descompacta a grelha liquidate.fun na fronteira do navegador", () => {
    const grid = {
      rows: 2,
      cols: 2,
      pTop: 100,
      step: 5,
      t0: 1000,
      t1: 2000,
      vmax: 255,
      path: [97, 100],
      ts: 2000,
      data: "AQIDBA==",
    };
    assert.deepEqual(unpackHeat({ coin: "BTC", grid }).strips, [
      { time: 1, longs: [3, 0], shorts: [0, 1] },
      { time: 2, longs: [4, 2], shorts: [0, 0] },
    ]);
    assert.throws(() => unpackHeat({ coin: "BTC", grid: { ...grid, data: "AQID" } }));
  });
});

it("dates archive prices at the five-minute close and excludes the forming strip", () => {
  const grid = {
    rows: 1, cols: 3, pTop: 100, step: 5, t0: 0, t1: 600_000, vmax: 255,
    path: [97, 98, 99], ts: 650_000, data: "AQID",
  };
  assert.deepEqual(unpackHeat({coin: "BTC",grid}).closes, [
    {t: 300_000, p: 97}, {t: 600_000, p: 98},
  ]);
});
