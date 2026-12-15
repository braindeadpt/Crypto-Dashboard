/**
 * Agregação de orderflow — funções puras, testáveis.
 *
 * Buckets de fluxo taker em USD: compras agressivas vs vendas agressivas.
 * O seed histórico (Binance takerlongshortRatio, unidades base) converte-se
 * para USD com o preço da vela correspondente; os trades ao vivo chegam já
 * com preço — mesma unidade final, fusão limpa.
 */

export type FlowBucket = {
  /** Início do bucket, epoch segundos. */
  time: number;
  buyUsd: number;
  sellUsd: number;
};

export type RawTrade = {
  /** Epoch ms. */
  time: number;
  price: number;
  qty: number;
  /** true = taker buy (agressão compradora). */
  takerBuy: boolean;
};

/** Soma um trade ao seu bucket (altera `map`). Trades inválidos são ignorados. */
export function addTrade(map: Map<number, FlowBucket>, tr: RawTrade, bucketSec: number): void {
  if (!Number.isFinite(tr.price) || !Number.isFinite(tr.qty) || tr.qty <= 0) return;
  const t = Math.floor(tr.time / 1000 / bucketSec) * bucketSec;
  let b = map.get(t);
  if (!b) {
    b = { time: t, buyUsd: 0, sellUsd: 0 };
    map.set(t, b);
  }
  const usd = tr.price * tr.qty;
  if (tr.takerBuy) b.buyUsd += usd;
  else b.sellUsd += usd;
}

/** Agrega trades em buckets de `bucketSec` segundos, ordenados asc. */
export function bucketizeTrades(
  trades: readonly RawTrade[],
  bucketSec: number,
): FlowBucket[] {
  const map = new Map<number, FlowBucket>();
  for (const tr of trades) addTrade(map, tr, bucketSec);
  return [...map.values()].sort((a, b) => a.time - b.time);
}

/** Funde duas séries de buckets somando os que partilham o mesmo início. */
export function mergeBuckets(
  a: readonly FlowBucket[],
  b: readonly FlowBucket[],
): FlowBucket[] {
  const map = new Map<number, FlowBucket>();
  for (const src of [a, b]) {
    for (const bk of src) {
      const cur = map.get(bk.time);
      if (cur) {
        cur.buyUsd += bk.buyUsd;
        cur.sellUsd += bk.sellUsd;
      } else {
        map.set(bk.time, { time: bk.time, buyUsd: bk.buyUsd, sellUsd: bk.sellUsd });
      }
    }
  }
  return [...map.values()].sort((x, y) => x.time - y.time);
}

/** Re-escala buckets para um timeframe maior (soma exacta, sem perdas). */
export function rescaleBuckets(
  buckets: readonly FlowBucket[],
  targetSec: number,
): FlowBucket[] {
  const map = new Map<number, FlowBucket>();
  for (const bk of buckets) {
    const t = Math.floor(bk.time / targetSec) * targetSec;
    const cur = map.get(t) ?? { time: t, buyUsd: 0, sellUsd: 0 };
    cur.buyUsd += bk.buyUsd;
    cur.sellUsd += bk.sellUsd;
    map.set(t, cur);
  }
  return [...map.values()].sort((x, y) => x.time - y.time);
}

/** CVD — delta acumulado (buy − sell) ao longo da série. */
export function cvdSeries(
  buckets: readonly FlowBucket[],
): { time: number; value: number }[] {
  let acc = 0;
  return buckets.map((b) => {
    acc += b.buyUsd - b.sellUsd;
    return { time: b.time, value: acc };
  });
}

/** Preenche buracos temporais com buckets a zero — a linha não inventa dados,
 *  mas o eixo do tempo fica honesto. */
export function fillGaps(
  buckets: readonly FlowBucket[],
  bucketSec: number,
): FlowBucket[] {
  if (buckets.length < 2) return [...buckets];
  const out: FlowBucket[] = [];
  for (let i = 0; i < buckets.length; i++) {
    out.push(buckets[i]);
    if (i + 1 < buckets.length) {
      let t = buckets[i].time + bucketSec;
      while (t < buckets[i + 1].time) {
        out.push({ time: t, buyUsd: 0, sellUsd: 0 });
        t += bucketSec;
      }
    }
  }
  return out;
}
