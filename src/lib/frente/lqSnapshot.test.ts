import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { slimSnap, takeLqSnapshot } from "./lqSnapshot";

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
});
