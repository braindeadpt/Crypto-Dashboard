import { cachedFetch } from "@/lib/cache";
import { http } from "@/lib/data/sources";

/**
 * Cliente servidor da API pública da Hyperliquid (sem chave).
 * Tudo é POST a /info com um JSON body — documentado em
 * https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api
 */

const HL = http("hyperliquid");

async function hlInfo<T>(body: object, timeoutMs = 10_000): Promise<T> {
  const res = await fetch(`${HL}/info`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
    // Endpoint é POST — o Next não o cacheia por defeito; o cachedFetch trata.
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Hyperliquid ${res.status}`);
  return res.json() as Promise<T>;
}

export type HlAssetCtx = {
  coin: string;
  fundingRate: number;
  /** Funding anualizado em % (rate 1h × 24 × 365 × 100 — HL cobra de hora a hora). */
  fundingAnnualized: number;
  openInterestUnits: number;
  openInterestUsd: number;
  markPrice: number;
  oraclePrice: number;
  prevDayPrice: number;
  midPrice: number | null;
  dayNotionalVolume: number;
  premium: number | null;
  maxLeverage: number | null;
};

type HlMetaUniverseEntry = {
  name: string;
  maxLeverage?: number;
};

type HlRawCtx = {
  funding: string;
  openInterest: string;
  prevDayPx: string;
  dayNtlVlm: string;
  premium: string;
  oraclePx: string;
  markPx: string;
  midPx: string;
  impactPxs?: string[];
  dayBaseVlm?: string;
};

/**
 * Contexto de mercado de todos os perps — funding, OI, mark, volume.
 * cachedFetch 60s: a resposta cobre o mercado inteiro e é pequena.
 */
export async function fetchHlMetaCtxs(): Promise<Map<string, HlAssetCtx>> {
  return cachedFetch("hyperliquid:meta-ctxs", 60_000, async () => {
    const [meta, ctxs] = await hlInfo<[ { universe: HlMetaUniverseEntry[] }, HlRawCtx[] ]>(
      { type: "metaAndAssetCtxs" },
    );
    const map = new Map<string, HlAssetCtx>();
    meta.universe.forEach((entry, i) => {
      const raw = ctxs[i];
      if (!raw) return;
      const mark = Number(raw.markPx);
      const oiUnits = Number(raw.openInterest);
      const fundingRate = Number(raw.funding);
      if (!Number.isFinite(mark) || !Number.isFinite(oiUnits)) return;
      map.set(entry.name, {
        coin: entry.name,
        fundingRate,
        // HL funding é por hora — anualiza × 24 × 365.
        fundingAnnualized: fundingRate * 24 * 365 * 100,
        openInterestUnits: oiUnits,
        openInterestUsd: oiUnits * mark,
        markPrice: mark,
        oraclePrice: Number(raw.oraclePx),
        prevDayPrice: Number(raw.prevDayPx),
        midPrice: Number.isFinite(Number(raw.midPx)) ? Number(raw.midPx) : null,
        dayNotionalVolume: Number(raw.dayNtlVlm),
        premium: Number.isFinite(Number(raw.premium)) ? Number(raw.premium) : null,
        maxLeverage: entry.maxLeverage ?? null,
      });
    });
    return map;
  });
}

export async function fetchHlAssetCtx(coin: string): Promise<HlAssetCtx | null> {
  const all = await fetchHlMetaCtxs();
  return all.get(coin) ?? null;
}

export type HlCandle = {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  count: number;
};

type HlRawCandle = {
  t: number;
  T: number;
  s: string;
  i: string;
  o: string;
  c: string;
  h: string;
  l: string;
  v: string;
  n: number;
};

/**
 * Velas históricas de um perp HL (OHLCV — sem OI; a HL não publica
 * OI histórico). Janela em ms epoch. cachedFetch 15min: candles fechadas
 * são imutáveis, só a última hora mexe.
 */
export type HlCandleInterval = "1m" | "5m" | "15m" | "1h" | "4h" | "1d";

export async function fetchHlCandles(
  coin: string,
  interval: HlCandleInterval = "1h",
  startTimeMs: number,
  endTimeMs: number,
): Promise<HlCandle[]> {
  const key = `hyperliquid:candles:${coin}:${interval}:${startTimeMs}:${endTimeMs}`;
  return cachedFetch(key, 15 * 60_000, async () => {
    const rows = await hlInfo<HlRawCandle[]>({
      type: "candleSnapshot",
      req: { coin, interval, startTime: startTimeMs, endTime: endTimeMs },
    });
    if (!Array.isArray(rows)) return [];
    return rows.map((r) => ({
      time: Math.floor(r.t / 1000),
      open: Number(r.o),
      high: Number(r.h),
      low: Number(r.l),
      close: Number(r.c),
      volume: Number(r.v),
      count: r.n,
    }));
  });
}
