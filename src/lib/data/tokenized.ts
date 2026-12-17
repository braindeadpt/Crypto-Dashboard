import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { cachedFetch } from "@/lib/cache";
import { http } from "@/lib/data/sources";
import type { AssetQuote } from "@/lib/types";

const SNAP_PATH = path.join(process.cwd(), "data", "snapshots", "tokenized.json");

export type TokenizedAsset = AssetQuote & {
  ticker: string;
  issuer: string;
  assetClass: "stock" | "rwa";
  /** Empresa não cotada em bolsa: o preço é o do token pré-IPO on-chain, não o de uma acção. */
  privateCo?: boolean;
};

/** Empresas privadas que aparecem como "acções tokenizadas" via tokens pré-IPO. */
const PRIVATE_COS = new Set(["SPACEX", "ANTHROP", "SECZ", "OPENAI", "XAI", "STRIPE", "KRAKEN", "DATABRICKS"]);
const withPrivateFlag = (snap: TokenizedSnapshot): TokenizedSnapshot => ({
  ...snap,
  items: snap.items.map((x) => ({ ...x, privateCo: PRIVATE_COS.has(x.ticker) })),
});

export type TokenizedSnapshot = {
  items: TokenizedAsset[];
  totalMarketCap: number;
  updatedAt: string;
  stale?: boolean;
};

type CgRow = {
  id: string;
  symbol: string;
  name: string;
  current_price: number | null;
  market_cap: number | null;
  total_volume: number | null;
  price_change_percentage_1h_in_currency?: number | null;
  price_change_percentage_24h?: number | null;
  price_change_percentage_7d_in_currency?: number | null;
  sparkline_in_7d?: { price?: number[] };
};

const COINGECKO = http("coingecko");

function cgHeaders(): HeadersInit {
  const demo = process.env.COINGECKO_DEMO_API_KEY?.trim();
  const pro = process.env.COINGECKO_API_KEY?.trim();
  const h: Record<string, string> = { Accept: "application/json" };
  if (pro) h["x-cg-pro-api-key"] = pro;
  else if (demo) h["x-cg-demo-api-key"] = demo;
  return h;
}

/** Limpa sufixos de emissor para agrupar por empresa subjacente (ex. NVIDIA bStocks/xStock/Ondo → NVDA). */
function normalizeUnderlying(name: string, symbol: string): { cleanName: string; ticker: string; issuer: string } {
  let issuer = "On-chain";
  if (/xstock/i.test(name)) issuer = "xStocks";
  else if (/bstock/i.test(name)) issuer = "Backed";
  else if (/ondo/i.test(name)) issuer = "Ondo";
  else if (/robinhood/i.test(name)) issuer = "Robinhood";
  else if (/blackrock/i.test(name)) issuer = "BlackRock";
  else if (/tether/i.test(name)) issuer = "Tether";
  else if (/pax/i.test(name)) issuer = "Paxos";

  const cleanName = name
    .replace(/\s*\((?:bStocks|Ondo|Robinhood)?\s*Tokenized\s*Stock\)/gi, "")
    .replace(/\s*(?:xStocks?|bStocks?|Ondo Tokenized Stock|Tokenized Stock|rStock)\b/gi, "")
    .replace(/\s+Class\s+A\b/gi, "")
    .replace(/\s+Group\b/gi, "")
    .replace(/\s+Corporation\b/gi, "")
    .replace(/\s+Technology\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();

  const lower = cleanName.toLowerCase();
  const known: [RegExp, string][] = [
    [/nvidia/i, "NVDA"],
    [/tesla/i, "TSLA"],
    [/alphabet|google/i, "GOOGL"],
    [/apple/i, "AAPL"],
    [/microsoft/i, "MSFT"],
    [/amazon/i, "AMZN"],
    [/meta\b/i, "META"],
    [/spacex/i, "SPACEX"],
    [/microstrategy|^strategy/i, "MSTR"],
    [/circle/i, "CRCL"],
    [/intel\b/i, "INTC"],
    [/micron/i, "MU"],
    [/anthropic/i, "ANTHROP"],
    [/nebius/i, "NBIS"],
    [/sandisk/i, "SNDK"],
    [/securitize/i, "SECZ"],
    [/s&p\s*500|sp500|spy/i, "S&P500"],
    [/coinbase/i, "COIN"],
    [/tether gold/i, "GOLD"],
    [/pax gold/i, "PAXG"],
    [/blackrock.*liquidity/i, "BUIDL"],
    [/ondo us dollar/i, "USDY"],
  ];
  let ticker = symbol.toUpperCase().replace(/(X|B|ON)$/, "");
  for (const [re, tk] of known) {
    if (re.test(lower)) {
      ticker = tk;
      break;
    }
  }
  return { cleanName: cleanName || name, ticker: ticker || symbol.toUpperCase(), issuer };
}

/**
 * Obtém acções tokenizadas reais (NVIDIA, Tesla, Alphabet, SpaceX, MicroStrategy,
 * Circle, Intel, Micron, Anthropic, S&P 500…) via CoinGecko, com fallback honesto
 * para o último snapshot real em disco (nunca inventa dados; marca stale se antigo).
 */
export async function fetchTokenizedStocks(): Promise<TokenizedSnapshot | null> {
  try {
    const fresh = await cachedFetch("coingecko:tokenized:v2", 240_000, async () => {
      const res = await fetch(
        `${COINGECKO}/coins/markets?vs_currency=usd&category=tokenized-stock&order=market_cap_desc&per_page=45&page=1&sparkline=true&price_change_percentage=1h,24h,7d`,
        { headers: cgHeaders(), signal: AbortSignal.timeout(9_000) },
      );
      if (!res.ok) throw new Error(`CoinGecko tokenized-stock ${res.status}`);
      const stocksRaw = (await res.json()) as CgRow[];

      const byKey = new Map<string, TokenizedAsset>();
      for (const row of stocksRaw) {
        if (row.current_price == null || !Number.isFinite(row.current_price)) continue;
        const mcap = row.market_cap ?? 0;
        const { cleanName, ticker, issuer } = normalizeUnderlying(row.name, row.symbol);
        const prev = byKey.get(ticker);
        if (prev && prev.marketCap >= mcap) continue;
        byKey.set(ticker, {
          id: row.id,
          symbol: ticker,
          ticker,
          name: cleanName,
          issuer,
          assetClass: "stock",
          price: row.current_price,
          change1h: row.price_change_percentage_1h_in_currency ?? null,
          change24h: row.price_change_percentage_24h ?? 0,
          missingChange24h: row.price_change_percentage_24h == null,
          change7d: row.price_change_percentage_7d_in_currency ?? null,
          marketCap: mcap,
          volume24h: row.total_volume ?? 0,
          sparkline7d: row.sparkline_in_7d?.price,
        });
      }

      const items = [...byKey.values()]
        .sort((a, b) => b.marketCap - a.marketCap)
        .slice(0, 24);
      if (!items.length) throw new Error("CoinGecko tokenized-stock empty");

      const snap: TokenizedSnapshot = {
        items,
        totalMarketCap: items.reduce((s, x) => s + x.marketCap, 0),
        updatedAt: new Date().toISOString(),
      };
      await mkdir(path.dirname(SNAP_PATH), { recursive: true })
        .then(() => writeFile(SNAP_PATH, JSON.stringify(snap, null, 2), "utf8"))
        .catch(() => undefined);
      return snap;
    });
    return withPrivateFlag(fresh);
  } catch {
    const raw = await readFile(SNAP_PATH, "utf8").catch(() => null);
    if (!raw) return null;
    try {
      const disk = JSON.parse(raw) as TokenizedSnapshot;
      return disk?.items?.length ? withPrivateFlag({ ...disk, stale: true }) : null;
    } catch {
      return null;
    }
  }
}
