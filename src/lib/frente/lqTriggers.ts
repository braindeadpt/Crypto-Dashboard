/**
 * Gatilhos da Hyperliquid — ordens condicionadas (stops e take-profits) que,
 * ao disparar, entram a mercado. Vêm de `hl_orders` da API paga da
 * liquidate.fun (lidas da cadeia da Hyperliquid de 15 em 15 minutos),
 * agrupadas em patamares de 0,5 % até ±3 % do preço.
 *
 * Agrupamos pelo efeito no preço, a regra de cores do site: os que vendem
 * ao disparar empurram para baixo (▼), os que compram empurram para cima (▲).
 * Client-safe: só tipos e uma função pura.
 */

export type RawHlOrders = {
  meta?: { as_of?: string; alerts?: unknown[] };
  snapshot?: string;
  ref_price?: number;
  band_pct?: number;
  maps?: {
    kind: string;
    side: string;
    intent: string;
    usd: number;
    shelves?: { dist_pct: number; price: number; usd: number; orders: number }[];
  }[];
  large_triggers?: { standing?: number; standing_usd?: number; placed_last_hour?: number; gone_last_hour?: number };
};

export type HlTriggerLevel = { p: number; distPct: number; sellUsd: number; buyUsd: number };

export type HlTriggersView = {
  paused?: boolean;
  lastGoodAt?: string | null;
  coin: string;
  /** Quando a Hyperliquid foi lida (a fotografia é de 15 em 15 min). */
  snapshotAt: string | null;
  refPrice: number | null;
  bandPct: number;
  levels: HlTriggerLevel[];
  totals: { sellUsd: number; buyUsd: number };
  late: boolean;
  error: "no-key" | "budget" | "rate" | "upstream" | null;
};

const TRIGGER_KINDS = new Set(["stop", "tp"]);

export function buildTriggersView(coin: string, raw: RawHlOrders | null, error: HlTriggersView["error"] = null): HlTriggersView {
  const byPrice = new Map<string, HlTriggerLevel>();
  let sellUsd = 0;
  let buyUsd = 0;
  for (const m of raw?.maps ?? []) {
    if (!TRIGGER_KINDS.has(m.kind) || (m.side !== "sell" && m.side !== "buy")) continue;
    for (const s of m.shelves ?? []) {
      if (!Number.isFinite(s.price) || !Number.isFinite(s.usd) || s.usd <= 0) continue;
      const k = s.price.toFixed(8);
      const cur = byPrice.get(k) ?? { p: s.price, distPct: s.dist_pct, sellUsd: 0, buyUsd: 0 };
      if (m.side === "sell") cur.sellUsd += s.usd;
      else cur.buyUsd += s.usd;
      byPrice.set(k, cur);
    }
    if (m.side === "sell") sellUsd += m.usd ?? 0;
    else buyUsd += m.usd ?? 0;
  }
  return {
    coin,
    snapshotAt: raw?.snapshot ?? raw?.meta?.as_of ?? null,
    refPrice: typeof raw?.ref_price === "number" ? raw.ref_price : null,
    bandPct: raw?.band_pct ?? 3,
    levels: [...byPrice.values()].sort((a, b) => b.p - a.p),
    totals: { sellUsd, buyUsd },
    late: Array.isArray(raw?.meta?.alerts) && raw!.meta!.alerts!.length > 0,
    error,
  };
}
