import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { openLqStream, retryDelay, snapshotAgeMs, splitFrame } from "./lqStreamClient";
import { isBoardExpired } from "./lqMode";

const tickOver = () => new Promise((r) => setTimeout(r, 5));

describe("lqStreamClient", () => {
  it("separa frames agrupados e ignora os malformados", () => {
    assert.deepEqual(splitFrame('[{"t":"px"},{"t":"flow"}]'), [{ t: "px" }, { t: "flow" }]);
    assert.deepEqual(splitFrame('{"t":"px"}'), [{ t: "px" }]);
    assert.deepEqual(splitFrame("{partido"), []);
    assert.deepEqual(splitFrame(null), []);
  });

  it("recuos das fotografias: 15 s, 30 s e teto de 60 s", () => {
    assert.equal(retryDelay(1), 15_000);
    assert.equal(retryDelay(2), 30_000);
    assert.equal(retryDelay(3), 60_000);
    assert.equal(retryDelay(100), 60_000);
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

  it("limites de frescura: 20 s sem primeira mensagem, 90 s em fotografia, 30 s em directo", () => {
    const started = 100_000;
    assert.equal(isBoardExpired(started + 20_000, started, null), false);
    assert.equal(isBoardExpired(started + 20_001, started, null), true);

    const last = 200_000;
    assert.equal(isBoardExpired(last + 90_000, started, last, 90_000), false);
    assert.equal(isBoardExpired(last + 90_001, started, last, 90_000), true);

    assert.equal(isBoardExpired(last + 30_000, started, last, 30_000), false);
    assert.equal(isBoardExpired(last + 30_001, started, last, 30_000), true);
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
