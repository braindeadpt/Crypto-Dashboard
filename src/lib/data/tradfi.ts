import { cachedFetch } from "@/lib/cache";
import { http } from "@/lib/data/sources";

const symbols = ["SP500", "GOLD", "SILVER", "BRENTOIL", "XYZ100"] as const;
type SymbolKey = (typeof symbols)[number];

export type TradfiSnapshot = {
  at: number;
  quotes: Partial<Record<SymbolKey, { price: number; change: number | null }>>;
};

function positivePrice(value: unknown): number | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const price = Number(value);
  return Number.isFinite(price) && price > 0 ? price : null;
}

/** A posição no universo, incluindo contratos retirados, identifica o contexto. */
export function parseTradfi(payload: unknown, at: number): TradfiSnapshot {
  const universe = Array.isArray(payload) && payload[0]?.universe;
  const contexts = Array.isArray(payload) && payload[1];
  if (!Array.isArray(universe) || !Array.isArray(contexts) || universe.length !== contexts.length) {
    throw new Error("Hyperliquid xyz: invalid metaAndAssetCtxs");
  }

  const quotes: TradfiSnapshot["quotes"] = {};
  for (const symbol of symbols) {
    const index = universe.findIndex((asset) => asset?.name === `xyz:${symbol}` && !asset.isDelisted);
    if (index < 0) continue;
    const context = contexts[index];
    const price = positivePrice(context?.markPx);
    if (price === null) continue;
    const previous = positivePrice(context?.prevDayPx);
    const change = previous === null ? null : ((price - previous) / previous) * 100;
    quotes[symbol] = { price, change: Number.isFinite(change) ? change : null };
  }
  if (!Object.keys(quotes).length) throw new Error("Hyperliquid xyz: no valid quotes");
  return { at, quotes };
}

export async function fetchTradfi(): Promise<TradfiSnapshot> {
  return cachedFetch("hyperliquid:tradfi:xyz", 120_000, async () => {
    const response = await fetch(`${http("hyperliquid")}/info`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ type: "metaAndAssetCtxs", dex: "xyz" }),
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
    if (!response.ok) throw new Error(`Hyperliquid xyz: ${response.status}`);
    return parseTradfi(await response.json(), Date.now());
  });
}
