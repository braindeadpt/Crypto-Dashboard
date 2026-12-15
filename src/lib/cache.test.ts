import { test } from "node:test";
import assert from "node:assert/strict";
import {
  _resetBreakers,
  breakerState,
  cachedFetch,
  clearCache,
  preferFresh,
} from "@/lib/cache";

function failing(msg: string) {
  return () => Promise.reject(new Error(msg));
}

test("serve valor fresco dentro do TTL", async () => {
  _resetBreakers();
  clearCache();
  let calls = 0;
  const v = await cachedFetch("t:a", 60_000, async () => {
    calls++;
    return 42;
  });
  assert.equal(v, 42);
  const v2 = await cachedFetch("t:a", 60_000, async () => {
    calls++;
    return 43;
  });
  assert.equal(v2, 42);
  assert.equal(calls, 1);
});

test("falha sem stale propaga o erro", async () => {
  _resetBreakers();
  clearCache();
  await assert.rejects(
    cachedFetch("t:b", 60_000, failing("CoinGecko 500: /x")),
    /500/,
  );
});

test("falha com stale serve o último bom", async () => {
  _resetBreakers();
  clearCache();
  const good = await cachedFetch("t:c", 1, async () => "bom");
  assert.equal(good, "bom");
  await new Promise((r) => setTimeout(r, 5)); // expira o TTL
  const stale = await cachedFetch("t:c", 1, failing("CoinGecko 429"));
  assert.equal(stale, "bom");
});

test("3 falhas 429 seguidas abrem o circuito e servem stale sem rede", async () => {
  _resetBreakers();
  clearCache();
  // Stale entry na família "t2".
  await cachedFetch("t2:d", 1, async () => "bom");
  await new Promise((r) => setTimeout(r, 5));
  // Abre o circuito com falhas noutra chave da mesma fonte (sem stale).
  for (let i = 0; i < 3; i++) {
    await assert.rejects(
      cachedFetch(`t2:x${i}`, 60_000, failing("HTTP 429")),
    );
  }
  assert.equal(breakerState("t2").openUntil > Date.now(), true);
  // Com o circuito aberto, a chave com stale é servida sem bater à rede.
  let calls = 0;
  const v = await cachedFetch("t2:d", 1, () => {
    calls++;
    return Promise.resolve("novo");
  });
  assert.equal(v, "bom");
  assert.equal(calls, 0);
});

test("breaker aberto sem stale falha sem chamar a rede", async () => {
  _resetBreakers();
  clearCache();
  for (let i = 0; i < 3; i++) {
    await assert.rejects(
      cachedFetch("t:e", 60_000, failing("CoinGecko 503")),
    );
  }
  assert.equal(breakerState("t").openUntil > Date.now(), true);
  let calls = 0;
  await assert.rejects(
    cachedFetch("t:e", 60_000, () => {
      calls++;
      return Promise.resolve(1);
    }),
    /circuit-breaker/,
  );
  assert.equal(calls, 0);
});

test("sucesso repõe o contador de falhas", async () => {
  _resetBreakers();
  clearCache();
  await assert.rejects(cachedFetch("t:f", 1, failing("HTTP 500")));
  await assert.rejects(cachedFetch("t:f", 1, failing("HTTP 500")));
  assert.equal(breakerState("t").failures, 2);
  await cachedFetch("t:f", 1, async () => "ok");
  assert.equal(breakerState("t").failures, 0);
});

test("pedidos simultâneos para a mesma chave fazem apenas 1 chamada real (in-flight)", async () => {
  _resetBreakers();
  clearCache();
  let calls = 0;
  const fetcher = async () => {
    calls++;
    await new Promise((r) => setTimeout(r, 20));
    return "partilhado";
  };
  const results = await Promise.all([
    cachedFetch("t:stampede", 60_000, fetcher),
    cachedFetch("t:stampede", 60_000, fetcher),
    cachedFetch("t:stampede", 60_000, fetcher),
    cachedFetch("t:stampede", 60_000, fetcher),
  ]);
  assert.deepEqual(results, ["partilhado", "partilhado", "partilhado", "partilhado"]);
  assert.equal(calls, 1);
});

test("erro com code === 'rate' conta para o circuit-breaker mesmo sem '429' na mensagem", async () => {
  _resetBreakers();
  clearCache();
  const rateErr = () => {
    const e = new Error("limite de pedidos atingido") as Error & { code: string };
    e.code = "rate";
    return Promise.reject(e);
  };
  for (let i = 0; i < 3; i++) {
    await assert.rejects(cachedFetch(`lqtest:r${i}`, 60_000, rateErr));
  }
  assert.equal(breakerState("lqtest").openUntil > Date.now(), true);
});

test("valor dentro da idade serve-se sem esperar pela actualização", async () => {
  const entry = { data: "agora", at: Date.now() - 1_000 };
  const never = new Promise<typeof entry>(() => {});
  assert.equal((await preferFresh(entry, 60_000, never)).data, "agora");
});

test("valor com dias nunca passa por actual: espera pelo novo", async () => {
  const old = { data: "há 9 dias", at: Date.now() - 9 * 86_400_000 };
  const fresh = new Promise<typeof old>((r) => setTimeout(() => r({ data: "novo", at: Date.now() }), 10));
  assert.equal((await preferFresh(old, 60_000, fresh)).data, "novo");
});

test("fonte lenta não prende a página; falha propaga-se para o circuito", async () => {
  const old = { data: "velho", at: 0 };
  assert.equal((await preferFresh(old, 60_000, new Promise<typeof old>(() => {}), 10)).data, "velho");
  await assert.rejects(preferFresh(old, 60_000, Promise.reject(new Error("HTTP 500"))), /500/);
  assert.equal((await preferFresh(old, 60_000, undefined)).data, "velho");
});
