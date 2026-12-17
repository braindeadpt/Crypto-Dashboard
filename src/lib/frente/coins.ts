/**
 * Configuração das moedas da /frente — a única fonte de verdade sobre
 * que venue alimenta cada dado de cada moeda.
 *
 * Regras (megaplano §3):
 *  - Posicionamento BTC/ETH/SOL/AVAX mede-se na Binance USD-M.
 *  - Posicionamento HYPE mede-se na Hyperliquid (é onde o OI vive).
 *  - Liquidações reportadas vêm sempre do stream forceOrder da Binance
 *    (a Hyperliquid não tem feed público global) — rótulo visível.
 */

export type FrenteCoin = "BTC" | "ETH" | "HYPE" | "SOL" | "XMR";

export const FRENTE_COINS: readonly FrenteCoin[] = [
  "BTC",
  "ETH",
  "HYPE",
  "SOL",
  "XMR",
] as const;

/** Moedas cobertas pela grelha/stream da liquidate.fun. */
export const LQFUN_COINS: readonly FrenteCoin[] = ["BTC", "ETH", "HYPE", "SOL", "XMR"];

export type FrenteVenue = "binance" | "hyperliquid";

export type FrenteCoinConfig = {
  coin: FrenteCoin;
  /** Símbolo USD-M na Binance — liquidações, klines, orderflow, derivados. */
  binanceSymbol: string;
  /** Nome do perp na Hyperliquid (só HYPE em v1). */
  hlCoin: string | null;
  /** Venue primária de posicionamento (preço/OI/funding na tira de contexto). */
  venue: FrenteVenue;
  /** Casas decimais do preço para formatação. */
  priceDecimals: number;
  /** Limiar de cascata — nocional de um lado varrido dentro de 60s. */
  cascadeUsd: number;
};

export const FRENTE_COIN_CONFIG: Record<FrenteCoin, FrenteCoinConfig> = {
  BTC: {
    coin: "BTC",
    binanceSymbol: "BTCUSDT",
    hlCoin: null,
    venue: "binance",
    priceDecimals: 0,
    cascadeUsd: 2_000_000,
  },
  ETH: {
    coin: "ETH",
    binanceSymbol: "ETHUSDT",
    hlCoin: null,
    venue: "binance",
    priceDecimals: 1,
    cascadeUsd: 1_500_000,
  },
  HYPE: {
    coin: "HYPE",
    binanceSymbol: "HYPEUSDT",
    hlCoin: "HYPE",
    venue: "hyperliquid",
    priceDecimals: 2,
    cascadeUsd: 500_000,
  },
  SOL: {
    coin: "SOL",
    binanceSymbol: "SOLUSDT",
    hlCoin: null,
    venue: "binance",
    priceDecimals: 2,
    cascadeUsd: 750_000,
  },
  XMR: {
    coin: "XMR",
    binanceSymbol: "XMRUSDT",
    hlCoin: null,
    venue: "binance",
    priceDecimals: 2,
    cascadeUsd: 400_000,
  },
};

export function isFrenteCoin(v: string): v is FrenteCoin {
  return (FRENTE_COINS as readonly string[]).includes(v);
}
