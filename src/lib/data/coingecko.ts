import { cachedFetch } from "@/lib/cache";
import { http } from "@/lib/data/sources";
import {
  isSnapshotStale,
  readSnapshot,
  writeSnapshot,
} from "@/lib/data/snapshotStore";
import type { AssetQuote, MarketSnapshot, Mover, TrendingCoin } from "@/lib/types";

const CG = `${http("coingecko")}/api/v3`;

function cgHeaders(): HeadersInit {
  const headers: Record<string, string> = { Accept: "application/json" };
  const key =
    process.env.COINGECKO_DEMO_API_KEY ||
    process.env.COINGECKO_API_KEY ||
    "";
  if (key) headers["x-cg-demo-api-key"] = key;
  return headers;
}

async function cg<T>(path: string, attempt = 0): Promise<T> {
  const res = await fetch(`${CG}${path}`, {
    cache: "no-store",
    headers: cgHeaders(),
  });
  /**
   * Backoff curto e deliberado: 300ms + 600ms, no máximo ~0,9s.
   *
   * Era 1200+2400+3600 = 7,2s, e como isto corre no caminho de render, cada
   * expiração de cache com a CoinGecko em 429 custava 7,3s de espera ao
   * utilizador (medido em produção em /mundo e /contexto). O cachedFetch passou
   * a servir o último valor bom quando a fonte falha, por isso insistir aqui
   * deixou de valer o tempo — mais vale desistir depressa e servir o que há.
   */
  if (res.status === 429 && attempt < 2) {
    await new Promise((r) => setTimeout(r, 300 * (attempt + 1)));
    return cg(path, attempt + 1);
  }
  if (!res.ok) {
    throw new Error(`CoinGecko ${res.status}: ${path}`);
  }
  return res.json() as Promise<T>;
}

type CgMarket = {
  id: string;
  symbol: string;
  name: string;
  image: string;
  current_price: number;
  market_cap: number;
  market_cap_rank: number;
  total_volume: number;
  price_change_percentage_24h: number | null;
  price_change_percentage_1h_in_currency?: number | null;
  price_change_percentage_24h_in_currency?: number | null;
  price_change_percentage_7d_in_currency?: number | null;
  sparkline_in_7d?: { price: number[] };
};

type CgGlobal = {
  data: {
    total_market_cap: { usd: number };
    total_volume: { usd: number };
    market_cap_percentage: { btc: number; eth: number };
    market_cap_change_percentage_24h_usd: number;
  };
};

function toQuote(c: CgMarket): AssetQuote {
  return {
    id: c.id,
    symbol: c.symbol.toUpperCase(),
    name: c.name,
    price: c.current_price,
    change1h: c.price_change_percentage_1h_in_currency ?? null,
    missingChange24h: c.price_change_percentage_24h_in_currency == null && c.price_change_percentage_24h == null,
    change24h:
      c.price_change_percentage_24h_in_currency ??
      c.price_change_percentage_24h ??
      0,
    change7d: c.price_change_percentage_7d_in_currency ?? null,
    marketCap: c.market_cap,
    volume24h: c.total_volume,
    image: c.image,
    rank: c.market_cap_rank,
    sparkline7d: c.sparkline_in_7d?.price,
  };
}

/** Causes are annotated later via case correlation in the bundle — no template catalysts. */
function toMover(q: AssetQuote): Mover {
  return {
    ...q,
    causePt: "A cruzar com funding, OI, amplitude e ETF…",
    causeEn: "Cross-checking funding, OI, breadth and ETF…",
    caseId: `case-${q.id}`,
  };
}

/** Último bom em disco fica marcado como desactualizado passadas 6h (F0.6). */
const MARKET_SNAPSHOT_STALE_MS = 6 * 60 * 60_000;

function fromMarketSnapshotFile(
  snap: MarketSnapshot & { source?: string },
): MarketSnapshot {
  return {
    btc: snap.btc,
    eth: snap.eth,
    global: snap.global,
    movers: snap.movers,
    top: snap.top,
    stale: isSnapshotStale(snap.updatedAt, MARKET_SNAPSHOT_STALE_MS),
    updatedAt: snap.updatedAt,
  };
}

/**
 * Live CoinGecko first; disk fixture on rate-limit / outage so Agora still
 * renders ritual + Pulso (CI GitHub runners often get 429).
 */
/** Live CoinGecko — sem cache nem fallback. Usado pelo ingest e pelo render. */
async function fetchMarketSnapshotLive(): Promise<MarketSnapshot> {
  const [markets, global] = await Promise.all([
    cg<CgMarket[]>(
      "/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=50&page=1&sparkline=true&price_change_percentage=1h%2C24h%2C7d",
    ),
    cg<CgGlobal>("/global"),
  ]);

  const quotes = markets.map(toQuote);
  const btc = quotes.find((q) => q.id === "bitcoin") ?? quotes[0];
  const eth = quotes.find((q) => q.id === "ethereum") ?? quotes[1];

  const gainers = quotes
    .filter((q) => q.change24h > 0)
    .sort((a, b) => b.change24h - a.change24h)
    .slice(0, 5)
    .map(toMover);
  const losers = quotes
    .filter((q) => q.change24h < 0)
    .sort((a, b) => a.change24h - b.change24h)
    .slice(0, 5)
    .map(toMover);

  return {
    btc,
    eth,
    global: {
      totalMarketCap: global.data.total_market_cap.usd,
      totalVolume: global.data.total_volume.usd,
      btcDominance: global.data.market_cap_percentage.btc,
      ethDominance: global.data.market_cap_percentage.eth,
      marketCapChange24h: global.data.market_cap_change_percentage_24h_usd,
    },
    movers: { gainers, losers },
    top: quotes.slice(0, 40),
    updatedAt: new Date().toISOString(),
  };
}

/**
 * EUR do BTC via CoinGecko simple/price (F2 — a célula btc mostra EUR
 * primeiro; falha → null, nunca um valor inventado).
 */
export async function fetchBtcEur(): Promise<{
  eur: number;
  updatedAt: string;
} | null> {
  try {
    const data = await cachedFetch("coingecko:btc-eur", 60_000, () =>
      cg<{ bitcoin?: { eur?: number } }>(
        "/simple/price?ids=bitcoin&vs_currencies=eur",
      ),
    );
    const eur = data?.bitcoin?.eur;
    return typeof eur === "number" && Number.isFinite(eur)
      ? { eur, updatedAt: new Date().toISOString() }
      : null;
  } catch {
    return null;
  }
}

export async function fetchMarketSnapshot(): Promise<MarketSnapshot> {
  return cachedFetch("market:snapshot", 90_000, async () => {
    try {
      return await fetchMarketSnapshotLive();
    } catch (err) {
      const snap = await readSnapshot<MarketSnapshot>("market");
      if (snap?.btc && snap?.eth) return fromMarketSnapshotFile(snap);
      throw err;
    }
  });
}

/**
 * Ingest: grava o "último bom" em disco para o fallback do render deixar de
 * ser a fixture de Julho (F0.6). Lança em falha — o caller regista o erro.
 */
export async function ingestMarketSnapshot(): Promise<MarketSnapshot> {
  const snap = await fetchMarketSnapshotLive();
  await writeSnapshot("market", snap, "ingest");
  return snap;
}

/** USD spot prices for CoinGecko ids — used by Carteira native balance. */
export async function fetchUsdPrices(ids: string[]): Promise<Record<string, number>> {
  const clean = [...new Set(ids.map((i) => i.trim().toLowerCase()).filter(Boolean))];
  if (!clean.length) return {};
  return cachedFetch(`market:price:${clean.sort().join(",")}`, 60_000, async () => {
    try {
      const data = await cg<Record<string, { usd?: number }>>(
        `/simple/price?ids=${encodeURIComponent(clean.join(","))}&vs_currencies=usd`,
      );
      const out: Record<string, number> = {};
      for (const [id, v] of Object.entries(data)) {
        if (typeof v.usd === "number") out[id] = v.usd;
      }
      return out;
    } catch {
      return {};
    }
  });
}

/**
 * ERC-20 USD prices by contract on a CoinGecko asset platform
 * ("ethereum", "base", "arbitrum-one"). Unknown contracts simply don't
 * appear in the map — callers show them unpriced, never zero.
 */
export async function fetchTokenPricesUsd(
  platform: string,
  contracts: string[],
): Promise<Record<string, number>> {
  const clean = [...new Set(contracts.map((c) => c.toLowerCase()).filter(Boolean))];
  if (!clean.length) return {};
  return cachedFetch(
    `market:tokprice:${platform}:${clean.slice().sort().join(",").slice(0, 500)}`,
    300_000,
    async () => {
      try {
        const data = await cg<Record<string, { usd?: number }>>(
          `/simple/token_price/${platform}?contract_addresses=${encodeURIComponent(clean.join(","))}&vs_currencies=usd`,
        );
        const out: Record<string, number> = {};
        for (const [addr, v] of Object.entries(data)) {
          if (typeof v.usd === "number") out[addr.toLowerCase()] = v.usd;
        }
        return out;
      } catch {
        return {};
      }
    },
  );
}

export type TrendingResult = {
  coins: TrendingCoin[];
  /** When the upstream list was fetched — cached entries keep the real age. */
  updatedAt: string;
};

export async function fetchTrendingCoins(): Promise<TrendingResult> {
  return cachedFetch("market:trending", 180_000, async () => {
    try {
      const data = await cg<{
        coins: {
          item: {
            id: string;
            name: string;
            symbol: string;
            market_cap_rank: number | null;
            score: number;
            data?: {
              price_change_percentage_24h?: { usd?: number };
            };
          };
        }[];
      }>("/search/trending");

      return {
        coins: (data.coins ?? []).slice(0, 8).map((c) => ({
          id: c.item.id,
          name: c.item.name,
          symbol: c.item.symbol.toUpperCase(),
          rank: c.item.market_cap_rank,
          score: c.item.score,
          change24h: c.item.data?.price_change_percentage_24h?.usd ?? null,
        })),
        updatedAt: new Date().toISOString(),
      };
    } catch {
      return { coins: [], updatedAt: new Date().toISOString() };
    }
  });
}

export async function fetchBtcHistoryDays(days: number | "max" = 365) {
  return cachedFetch(`market:btc-history:${days}`, 600_000, async () => {
    const data = await cg<{ prices: [number, number][] }>(
      `/coins/bitcoin/market_chart?vs_currency=usd&days=${days}`,
    );
    return data.prices.map(([t, p]) => ({ time: t, price: p }));
  });
}

/** Keep SVG paths light — stride so ~maxPoints remain. */
export function downsampleSeries<T>(
  points: T[],
  maxPoints = 180,
): T[] {
  if (points.length <= maxPoints) return points;
  const stride = Math.ceil(points.length / maxPoints);
  const out: T[] = [];
  for (let i = 0; i < points.length; i += stride) out.push(points[i]!);
  const last = points[points.length - 1]!;
  if (out[out.length - 1] !== last) out.push(last);
  return out;
}

/** Quotes for arbitrary CoinGecko ids (watchlist). Max ~50 ids. */
export async function fetchMarketsByIds(ids: string[]): Promise<AssetQuote[]> {
  const clean = [...new Set(ids.map((id) => id.trim().toLowerCase()).filter(Boolean))];
  if (!clean.length) return [];
  const key = `market:ids:${clean.slice().sort().join(",")}`;
  return cachedFetch(key, 90_000, async () => {
    try {
      const markets = await cg<CgMarket[]>(
        `/coins/markets?vs_currency=usd&ids=${encodeURIComponent(clean.join(","))}&order=market_cap_desc&sparkline=false&price_change_percentage=1h%2C24h%2C7d`,
      );
      return markets.map(toQuote);
    } catch {
      return [];
    }
  });
}

export type CoinSearchHit = {
  id: string;
  symbol: string;
  name: string;
  marketCapRank: number | null;
};

export async function searchCoins(query: string, limit = 8): Promise<CoinSearchHit[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  return cachedFetch(`market:search:${q.toLowerCase()}`, 120_000, async () => {
    try {
      const data = await cg<{
        coins: {
          id: string;
          name: string;
          symbol: string;
          market_cap_rank: number | null;
        }[];
      }>(`/search?query=${encodeURIComponent(q)}`);
      return (data.coins ?? []).slice(0, limit).map((c) => ({
        id: c.id,
        symbol: c.symbol.toUpperCase(),
        name: c.name,
        marketCapRank: c.market_cap_rank,
      }));
    } catch {
      return [];
    }
  });
}

/** Memecoins by volume — CoinGecko category (≠ DEX liquidity). */
export async function fetchMemeMarkets(perPage = 30): Promise<AssetQuote[]> {
  return cachedFetch("market:memes", 150_000, async () => {
    try {
      const markets = await cg<CgMarket[]>(
        `/coins/markets?vs_currency=usd&category=meme-token&order=volume_desc&per_page=${perPage}&page=1&sparkline=false&price_change_percentage=1h%2C24h%2C7d`,
      );
      return markets.map(toQuote);
    } catch {
      return [];
    }
  });
}
