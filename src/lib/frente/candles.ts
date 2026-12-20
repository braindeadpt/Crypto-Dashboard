import { cachedFetch } from "@/lib/cache";
import { http } from "@/lib/data/sources";
import { fetchHlCandles } from "@/lib/data/hyperliquid";
import { FRENTE_COIN_CONFIG, type FrenteCoin } from "@/lib/frente/coins";

export type FrenteCandle = {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  /** Still open when fetched. Advancing the client clock cannot confirm its close. */
  partial?: boolean;
};

export type FrenteCandleInterval = "1m" | "5m" | "15m" | "1h";

const FAPI = http("binance_rest");

/**
 * Velas da venue de posicionamento de cada moeda — futuros USD-M para as
 * CEX (o preço que governa liquidações é o do perp, não o spot), velas
 * nativas Hyperliquid para HYPE.
 */
export async function fetchFrenteCandles(
  coin: FrenteCoin,
  interval: FrenteCandleInterval = "15m",
  limit = 192,
): Promise<FrenteCandle[]> {
  const cfg = FRENTE_COIN_CONFIG[coin];

  const msPerBar =
    interval === "1m" ? 60_000 : interval === "5m" ? 5 * 60_000 : interval === "15m" ? 15 * 60_000 : 3_600_000;
  if (cfg.venue === "hyperliquid" && cfg.hlCoin) {
    const end = Date.now();
    const start = end - limit * msPerBar;
    const candles = await fetchHlCandles(cfg.hlCoin, interval, start, end).catch(
      () => null,
    );
    if (!candles) throw new Error("Hyperliquid candles indisponíveis");
    return candles.slice(-limit).map((c) => ({
      time: c.time,
      ...(c.time * 1000 + msPerBar > end ? { partial: true } : {}),
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
      volume: c.volume,
    }));
  }

  return cachedFetch(
    `frente:candles:${cfg.binanceSymbol}:${interval}:${limit}`,
    60_000,
    async () => {
      const requestedAt = Date.now();
      const res = await fetch(
        `${FAPI}/fapi/v1/klines?symbol=${cfg.binanceSymbol}&interval=${interval}&limit=${limit}`,
        { cache: "no-store", headers: { Accept: "application/json" } },
      );
      if (!res.ok) throw new Error(`Binance futures klines ${res.status}`);
      const raw = (await res.json()) as (string | number)[][];
      return raw.map((k) => ({
        time: Math.floor(Number(k[0]) / 1000),
        ...(Number(k[0]) + msPerBar > requestedAt ? { partial: true } : {}),
        open: Number(k[1]),
        high: Number(k[2]),
        low: Number(k[3]),
        close: Number(k[4]),
        volume: Number(k[5]),
      }));
    },
  );
}
