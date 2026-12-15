/**
 * Process-local TTL cache + Next unstable_cache for slim results.
 *
 * Heavy DefiLlama payloads are NOT cached here — they are reduced offline into
 * data/snapshots/*.json (see refreshHeavy.ts). This module only memoises small
 * JSON (<2MB) across requests within a warm process / Next data cache.
 */

import { unstable_cache } from "next/cache";

type CacheEntry<T> = { data: T; expires: number };

const memory = new Map<string, CacheEntry<unknown>>();
/** Pedidos em curso por chave — evita cache stampede (vários pedidos pagos em paralelo). */
const inflight = new Map<string, Promise<unknown>>();

/* ------------------------------------------------------------------ */
/* Limite de idade.                                                     */
/* O unstable_cache devolve o valor antigo SEM limite de idade e só     */
/* actualiza por trás: num site com poucas visitas, o primeiro visitante */
/* via números de há dias como se fossem de agora. Passada a folga,      */
/* espera-se pela actualização que o Next já pôs a correr.               */
/*                                                                       */
/* Os fetchers usam `cache: "no-store"`: uma segunda cache por baixo     */
/* devolvia dados velhos com hora de leitura nova (Regra nº1).           */
/* ------------------------------------------------------------------ */

type Stamped<T> = { data: T; at: number };

const STALE_GRACE_MS = 5 * 60_000;
/** Não prender a página a uma fonte lenta: depois disto serve-se o que há. */
const REFRESH_WAIT_MS = 4_000;

/** Actualizações a correr, por chave — as que o Next lança por trás incluídas. */
const refreshing = new Map<string, Promise<Stamped<unknown>>>();

function refresh<T>(key: string, fetcher: () => Promise<T>): Promise<Stamped<T>> {
  const running = refreshing.get(key) as Promise<Stamped<T>> | undefined;
  if (running) return running;
  const p = (async () => ({ data: await fetcher(), at: Date.now() }))();
  refreshing.set(key, p);
  const done = () => {
    if (refreshing.get(key) === p) refreshing.delete(key);
  };
  p.then(done, done);
  return p;
}

/**
 * O valor novo, se o actual passou da idade e o novo chegar a tempo; senão o actual.
 * Uma falha da actualização propaga-se, para contar no circuito.
 */
export async function preferFresh<T>(
  entry: Stamped<T>,
  maxAgeMs: number,
  pending: Promise<Stamped<T>> | undefined,
  waitMs = REFRESH_WAIT_MS,
): Promise<Stamped<T>> {
  if (!pending || Date.now() - entry.at <= maxAgeMs) return entry;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooSlow = new Promise<Stamped<T>>((resolve) => {
    timer = setTimeout(() => resolve(entry), waitMs);
  });
  try {
    return await Promise.race([pending, tooSlow]);
  } finally {
    clearTimeout(timer);
  }
}

/* ------------------------------------------------------------------ */
/* Circuit-breaker por fonte (prefixo da chave = host/família).        */
/* 3 falhas 429/5xx seguidas abrem o circuito durante 5 min: serve-se   */
/* o último valor bom sem bater à rede; sem stale, falha como antes.   */
/* ------------------------------------------------------------------ */

const BREAKER_THRESHOLD = 3;
const BREAKER_OPEN_MS = 300_000;

type BreakerState = { failures: number; openUntil: number };
const breakers = new Map<string, BreakerState>();

/** 429 e 5xx contam para o circuito; erros de rede/parse também (upstream morto). */
function countsTowardBreaker(err: unknown): boolean {
  if (err && typeof err === "object" && "code" in err && (err as { code?: unknown }).code === "rate") {
    return true;
  }
  if (err instanceof Error) {
    if (/\b(429|5\d{2})\b/.test(err.message)) return true;
    // fetch falhou sem resposta (DNS, timeout, reset)
    if (/fetch failed|network|timeout|abort/i.test(err.message)) return true;
  }
  return false;
}

export function breakerState(prefix: string): BreakerState {
  return breakers.get(prefix) ?? { failures: 0, openUntil: 0 };
}

function noteSourceSuccess(prefix: string) {
  breakers.delete(prefix);
}

function noteSourceFailure(prefix: string, err: unknown) {
  if (!countsTowardBreaker(err)) return;
  const cur = breakerState(prefix);
  const failures = cur.failures + 1;
  breakers.set(prefix, {
    failures,
    openUntil: failures >= BREAKER_THRESHOLD ? Date.now() + BREAKER_OPEN_MS : 0,
  });
}

function isBreakerOpen(prefix: string): boolean {
  const b = breakers.get(prefix);
  if (!b || b.openUntil === 0) return false;
  if (b.openUntil > Date.now()) return true;
  // Janela fechou — half-open: deixa passar um pedido real.
  breakers.delete(prefix);
  return false;
}

/** Só para testes. */
export function _resetBreakers() {
  breakers.clear();
}

/**
 * TTL cache com *stale-while-error*.
 *
 * Porquê: as entradas expiram a cada 90s e a CoinGecko gratuita responde 429 com
 * frequência. Sem isto, a expiração punha o retry com backoff (1.2+2.4+3.6s) no
 * caminho de render e as páginas demoravam 7,3s — medido em produção.
 *
 * Com isto, uma falha a montante devolve o último valor bom em vez de esperar.
 * Dados ligeiramente velhos servidos de imediato valem mais do que dados
 * frescos que chegam sete segundos tarde — e continuam a ser dados REAIS,
 * nunca inventados.
 */
export async function cachedFetch<T>(
  key: string,
  ttlMs: number,
  fetcher: () => Promise<T>,
): Promise<T> {
  const hit = memory.get(key) as CacheEntry<T> | undefined;
  if (hit && hit.expires > Date.now()) {
    return hit.data;
  }

  const sourceKey = key.split(":")[0] ?? "data";

  // Circuito aberto: não bater à rede — serve o stale ou propaga a falha.
  if (isBreakerOpen(sourceKey)) {
    if (hit) return hit.data;
    throw new Error(`circuit-breaker aberto para ${sourceKey}`);
  }

  // Deduplicação in-flight: pedidos simultâneos para a mesma chave partilham uma só chamada.
  const pending = inflight.get(key) as Promise<T> | undefined;
  if (pending) return pending;

  const revalidateSec = Math.max(30, Math.round(ttlMs / 1000));
  const cached = unstable_cache(() => refresh(key, fetcher), [key, "v2"], {
    revalidate: revalidateSec,
    tags: [sourceKey],
  });

  const run = (async (): Promise<T> => {
    try {
      // Fora do servidor Next (scripts, testes) não há incrementalCache —
      // corre o fetcher directamente, a camada de memória continua a valer.
      const stored = await cached().catch((err: unknown) => {
        if (
          err instanceof Error &&
          err.message.includes("incrementalCache missing")
        ) {
          return refresh(key, fetcher);
        }
        throw err;
      });
      const pending = refreshing.get(key) as Promise<Stamped<T>> | undefined;
      let data = stored.data;
      try {
        ({ data } = await preferFresh(stored, ttlMs + STALE_GRACE_MS, pending));
      } catch (err) {
        // Há valor antigo (com a sua hora verdadeira): serve-se, e tenta-se daqui a pouco.
        noteSourceFailure(sourceKey, err);
        memory.set(key, { data, expires: Date.now() + 30_000 });
        return data;
      }
      memory.set(key, { data, expires: Date.now() + ttlMs });
      noteSourceSuccess(sourceKey);
      return data;
    } catch (err) {
      noteSourceFailure(sourceKey, err);
      if (hit) {
        // Prolonga a validade do valor antigo para não martelar a fonte a cada
        // pedido enquanto ela estiver a recusar.
        memory.set(key, { data: hit.data, expires: Date.now() + 30_000 });
        return hit.data;
      }
      throw err;
    } finally {
      inflight.delete(key);
    }
  })();

  inflight.set(key, run);
  return run;
}

export function clearCache(prefix?: string) {
  if (!prefix) {
    memory.clear();
    return;
  }
  for (const key of memory.keys()) {
    if (key.startsWith(prefix)) memory.delete(key);
  }
}
