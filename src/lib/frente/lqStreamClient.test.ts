import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { openLqStream, snapshotAgeMs, splitFrame } from "./lqStreamClient";

const tickOver = () => new Promise((r) => setTimeout(r, 5));

describe("lqStreamClient", () => {
  it("separa frames agrupados e ignora os malformados", () => {
    assert.deepEqual(splitFrame('[{"t":"px"},{"t":"flow"}]'), [{ t: "px" }, { t: "flow" }]);
    assert.deepEqual(splitFrame('{"t":"px"}'), [{ t: "px" }]);
    assert.deepEqual(splitFrame("{partido"), []);
    assert.deepEqual(splitFrame(null), []);
  });

  it("a idade vem dos relógios do servidor e soma o tempo na CDN", () => {
    const at = Date.parse("2026-12-14T10:00:00Z");
    const h = (date?: string, age?: string) =>
      new Headers({ ...(date ? { date } : {}), ...(age ? { age } : {}) });
    assert.equal(snapshotAgeMs(at, h("Mon, 14 Dec 2026 10:00:08 GMT")), 8_000);
    assert.equal(snapshotAgeMs(at, h("Mon, 14 Dec 2026 10:00:01 GMT", "20")), 21_000);
    assert.equal(snapshotAgeMs(at, h("Mon, 14 Dec 2026 09:59:59 GMT")), 0);
    assert.equal(snapshotAgeMs(at, h()), 0);
  });

  it("fotografias: entrega com a hora certa, avisa das falhas e cala-se depois de close()", async () => {
    const prev = globalThis.fetch;
    const log: string[] = [];
    const h = {
      onOpen: () => log.push("open"),
      onMessage: (m: unknown, at: number) =>
        log.push(`${(m as { t: string }).t}:${Math.round((Date.now() - at) / 1000)}s`),
      onInterrupted: () => log.push("interrupted"),
    };
    try {
      const at = Date.parse("2026-12-14T10:00:00Z");
      globalThis.fetch = async () =>
        new Response(JSON.stringify({ at, msgs: [{ t: "snap" }, { t: "intel" }] }), {
          headers: { date: "Mon, 14 Dec 2026 10:00:12 GMT" },
        });
      const a = openLqStream("ETH", h, "snapshot");
      await tickOver();
      a.close();
      assert.deepEqual(log, ["open", "snap:12s", "intel:12s"]);

      log.length = 0;
      globalThis.fetch = async () => new Response("", { status: 502 });
      const b = openLqStream("ETH", h, "snapshot");
      await tickOver();
      b.close();
      assert.deepEqual(log, ["interrupted"]);

      log.length = 0;
      openLqStream("ETH", h, "snapshot").close();
      await tickOver();
      assert.deepEqual(log, []);
    } finally {
      globalThis.fetch = prev;
    }
  });
});
