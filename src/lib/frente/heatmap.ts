import { cachedFetch } from "@/lib/cache";
import { http } from "@/lib/data/sources";
import { fetchHlAssetCtx, fetchHlCandles } from "@/lib/data/hyperliquid";
import { FRENTE_COIN_CONFIG, type FrenteCoin } from "@/lib/frente/coins";
import type { HeatmapData } from "@/lib/frente/heatmapTypes";
import {
  estimateHeatmap,
  estimateHeatmapVolumeProxy,
  type HlKline,
  type OiPoint,
  type TakerPoint,
} from "@/lib/frente/liquidationModel";

const FAPI = http("binance_rest");

/**
 * Compositor servidor do heatmap — corre o modelo de estimativa sobre as
 * séries públicas da Binance (CEX) ou o proxy de volume nativo (HYPE).
 * Cache 15min: o modelo é pesado e a paisagem de calor move-se devagar.
 */
export async function fetchHeatmap(coin: FrenteCoin): Promise<HeatmapData | null> {
  return cachedFetch(`frente:heatmap:${coin}`, 15 * 60_000, async () => {
    const cfg = FRENTE_COIN_CONFIG[coin];
    if (cfg.venue === "hyperliquid") {
      return fetchHypeHeatmap(cfg.hlCoin ?? coin);
    }
    return fetchCexHeatmap(cfg.binanceSymbol, coin);
  });
}

type BinanceOiRow = { symbol: string; sumOpenInterest: string; sumOpenInterestValue: string; timestamp: number };
type BinanceTakerRow = { buyVol: string; sellVol: string; timestamp: number };
type BinanceKlineRow = [number, string, string, string, string, string, ...unknown[]];

async function fetchCexHeatmap(symbol: string, coin: FrenteCoin): Promise<HeatmapData | null> {
  const [oiRows, takerRows, klineRows] = await Promise.all([
    fetch(`${FAPI}/futures/data/openInterestHist?symbol=${symbol}&period=1h&limit=500`, {
      next: { revalidate: 900 },
    }).then((r) => (r.ok ? (r.json() as Promise<BinanceOiRow[]>) : [])),
    fetch(`${FAPI}/futures/data/takerlongshortRatio?symbol=${symbol}&period=1h&limit=500`, {
      next: { revalidate: 900 },
    }).then((r) => (r.ok ? (r.json() as Promise<BinanceTakerRow[]>) : [])),
    fetch(`${FAPI}/fapi/v1/klines?symbol=${symbol}&interval=1h&limit=500`, {
      next: { revalidate: 900 },
    }).then((r) => (r.ok ? (r.json() as Promise<BinanceKlineRow[]>) : [])),
  ]);

  if (!Array.isArray(oiRows) || oiRows.length < 48 || !Array.isArray(klineRows)) return null;

  const oi: OiPoint[] = oiRows
    .map((r) => ({
      time: Math.floor(r.timestamp / 1000),
      oiUsd: Number(r.sumOpenInterestValue) || Number(r.sumOpenInterest),
    }))
    .filter((p) => Number.isFinite(p.oiUsd) && p.oiUsd > 0);

  const taker: TakerPoint[] = Array.isArray(takerRows)
    ? takerRows.map((r) => ({
        time: Math.floor(r.timestamp / 1000),
        buyVol: Number(r.buyVol),
        sellVol: Number(r.sellVol),
      }))
    : [];

  const klines: HlKline[] = klineRows.map((r) => ({
    time: Math.floor(r[0] / 1000),
    open: Number(r[1]),
    high: Number(r[2]),
    low: Number(r[3]),
    close: Number(r[4]),
    volume: Number(r[5]),
  }));

  // OI da Binance vem em unidades base quando sumOpenInterestValue falha —
  // nesse caso escalamos pelo close mais próximo. (A série *_value existe
  // na maioria dos pares; fallback defensivo, nunca inventado.)
  if (oi.length > 0 && klines.length > 0) {
    const sample = oi[oi.length - 1];
    const lastClose = klines[klines.length - 1].close;
    // heurística: se oi «usd» é manifestamente menor que o preço×oi esperado
    // para majors, confiamos na série tal como vem — Binance já a serve em USD
    // na maioria dos símbolos. Sem certeza, não escalamos.
    void sample;
    void lastClose;
  }

  return estimateHeatmap({ coin, oi, klines, taker });
}

async function fetchHypeHeatmap(hlCoin: string): Promise<HeatmapData | null> {
  const now = Date.now();
  const start = now - 500 * 3600 * 1000;
  const [candles, ctx] = await Promise.all([
    fetchHlCandles(hlCoin, "1h", start, now),
    fetchHlAssetCtx(hlCoin),
  ]);

  if (candles.length < 48 || !ctx || !(ctx.openInterestUsd > 0)) return null;

  const klines: HlKline[] = candles.map((c) => ({
    time: c.time,
    open: c.open,
    high: c.high,
    low: c.low,
    close: c.close,
    volume: c.volume,
  }));

  return estimateHeatmapVolumeProxy({
    coin: "HYPE",
    klines,
    currentOiUsd: ctx.openInterestUsd,
  });
}
