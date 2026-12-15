import type { DerivativesSnapshot, PerpMetrics } from "@/lib/data/derivatives";
import type { HlAssetCtx } from "@/lib/data/hyperliquid";
import type { MarketSnapshot } from "@/lib/types";
import { FRENTE_COINS, FRENTE_COIN_CONFIG, type FrenteCoin, type FrenteVenue } from "@/lib/frente/coins";

/**
 * Seed SSR por moeda — o primeiro frame da /frente já chega com dados
 * reais; os streams ao vivo tomam conta a seguir.
 */
export type FrentePerpSeed = {
  coin: FrenteCoin;
  venue: FrenteVenue;
  price: number | null;
  change24h: number | null;
  fundingAnnualized: number | null;
  openInterestUsd: number | null;
  oiChange24hPct: number | null;
  longShortRatio: number | null;
  volume24hUsd: number | null;
  sparkline7d?: number[];
};

export type FrenteContextSeed = {
  fearGreedValue: number | null;
  fearGreedClassification: string | null;
  fearGreedDelta: number | null;
  btcDominance: number | null;
  ethDominance: number | null;
  totalMarketCap: number | null;
  marketCapChange24h: number | null;
  totalVolume24h: number | null;
  etfNetFlowUsdM: number | null;
  etfLastDay: string | null;
  etfStale: boolean;
  /** Hora ISO do último snapshot Alternative.me (F&G) e se passou do prazo. */
  sentimentUpdatedAt: string | null;
  sentimentStale: boolean;
  /** Hora ISO do último snapshot CoinGecko (dominância, capitalização) e se passou do prazo. */
  marketUpdatedAt: string | null;
  marketStale: boolean;
};

const CG_ID_BY_COIN: Partial<Record<FrenteCoin, string>> = {
  BTC: "bitcoin",
  ETH: "ethereum",
  HYPE: "hyperliquid",
  SOL: "solana",
  XMR: "monero",
};

/** "Variação 24 h" de um mercado lido há mais do que isto já não é das últimas 24 h. */
const CHANGE_MAX_AGE_MS = 60 * 60_000;

export function buildFrenteSeeds(input: {
  derivs: DerivativesSnapshot | null;
  hlCtx: HlAssetCtx | null;
  market: MarketSnapshot | null;
}): Record<FrenteCoin, FrentePerpSeed> {
  const { derivs, hlCtx, market } = input;

  const marketAge = market ? Date.now() - Date.parse(market.updatedAt) : Infinity;
  const changeOk = marketAge <= CHANGE_MAX_AGE_MS;

  // chave string — HYPEUSDT não faz parte da união PerpSymbol mas pode
  // aparecer na config; lookup por string é o contrato honesto.
  const derivsBySymbol = new Map<string, PerpMetrics>(
    (derivs?.perps ?? []).map((p) => [p.symbol, p]),
  );

  const out = {} as Record<FrenteCoin, FrentePerpSeed>;

  for (const coin of FRENTE_COINS) {
    const cfg = FRENTE_COIN_CONFIG[coin];
    const quote = market?.top.find(
      (a) => a.id === CG_ID_BY_COIN[coin] || a.symbol === coin,
    );

    if (cfg.venue === "hyperliquid") {
      out[coin] = {
        coin,
        venue: cfg.venue,
        price: hlCtx?.markPrice ?? quote?.price ?? null,
        change24h:
          hlCtx && hlCtx.prevDayPrice > 0
            ? ((hlCtx.markPrice - hlCtx.prevDayPrice) / hlCtx.prevDayPrice) * 100
            : changeOk
              ? (quote?.change24h ?? null)
              : null,
        fundingAnnualized: hlCtx?.fundingAnnualized ?? null,
        openInterestUsd: hlCtx?.openInterestUsd ?? null,
        // HL não publica histórico de OI — lacuna declarada (null, não 0).
        oiChange24hPct: null,
        longShortRatio: null,
        volume24hUsd: hlCtx?.dayNotionalVolume ?? quote?.volume24h ?? null,
        sparkline7d: quote?.sparkline7d?.slice(-28),
      };
      continue;
    }

    const perp = derivsBySymbol.get(cfg.binanceSymbol);
    out[coin] = {
      coin,
      venue: cfg.venue,
      price: perp?.markPrice ?? quote?.price ?? null,
      change24h: changeOk ? (quote?.change24h ?? null) : null,
      fundingAnnualized: perp?.fundingAnnualized ?? null,
      openInterestUsd: perp?.openInterestUsd ?? null,
      oiChange24hPct: perp?.oiChange24hPct ?? null,
      longShortRatio: perp?.longShortRatio ?? null,
      volume24hUsd: quote?.volume24h ?? null,
      sparkline7d: quote?.sparkline7d?.slice(-28),
    };
  }

  return out;
}
