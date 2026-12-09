import { cachedFetch } from "@/lib/cache";
import { http } from "@/lib/data/sources";
import type { FlowBucket } from "@/lib/frente/orderflowAgg";
import { FRENTE_COIN_CONFIG, type FrenteCoin } from "@/lib/frente/coins";

const FAPI = http("binance_rest");

/**
 * Seed histórico de orderflow — Binance publica taker buy/sell em buckets
 * até ~30 dias (1h × 500). Unidades base → USD com o preço de fecho da
 * hora correspondente (mesma série de klines da venue).
 *
 * HYPE: a Hyperliquid não publica fluxo taker histórico — o seed é vazio
 * e a UI declara a lacuna ("só sessão").
 */
export async function fetchOrderflowSeed(
  coin: FrenteCoin,
): Promise<{ buckets: FlowBucket[]; coverage: "binance" | "none"; updatedAt: string }> {
  const cfg = FRENTE_COIN_CONFIG[coin];

  if (cfg.venue === "hyperliquid") {
    return { buckets: [], coverage: "none", updatedAt: new Date().toISOString() };
  }

  const buckets = await cachedFetch(
    `frente:taker:${cfg.binanceSymbol}`,
    15 * 60_000,
    async () => {
      const [takerRes, klinesRes] = await Promise.all([
        fetch(
          `${FAPI}/futures/data/takerlongshortRatio?symbol=${cfg.binanceSymbol}&period=1h&limit=500`,
          { next: { revalidate: 900 }, headers: { Accept: "application/json" } },
        ),
        fetch(
          `${FAPI}/fapi/v1/klines?symbol=${cfg.binanceSymbol}&interval=1h&limit=500`,
          { next: { revalidate: 900 }, headers: { Accept: "application/json" } },
        ),
      ]);
      if (!takerRes.ok) throw new Error(`Binance taker ${takerRes.status}`);
      if (!klinesRes.ok) throw new Error(`Binance klines ${klinesRes.status}`);

      const rows = (await takerRes.json()) as {
        buyVol: string;
        sellVol: string;
        timestamp: number;
      }[];
      const klines = (await klinesRes.json()) as (string | number)[][];

      // Preço de fecho por hora — converte unidades base em USD honestamente.
      const closeByHour = new Map<number, number>();
      for (const k of klines) {
        closeByHour.set(Math.floor(Number(k[0]) / 1000), Number(k[4]));
      }

      const out: FlowBucket[] = [];
      for (const r of rows) {
        const t = Math.floor(r.timestamp / 1000);
        const px = closeByHour.get(t);
        // Sem preço da hora, o bucket não se converte — lacuna, não estimativa.
        if (!px) continue;
        out.push({
          time: t,
          buyUsd: Number(r.buyVol) * px,
          sellUsd: Number(r.sellVol) * px,
        });
      }
      return out;
    },
  );

  return { buckets, coverage: "binance", updatedAt: new Date().toISOString() };
}

/**
 * Últimas 24 h, minuto a minuto, de compras/vendas a mercado (taker) na Binance USD-M.
 * Velas 1m: k[7] = volume em USD, k[10] = parte comprada a mercado. É só Binance — a UI
 * di-lo e desenha-o mais claro, sem o somar ao fluxo agregado em directo.
 */
export async function fetchTakerMinutes(coin: FrenteCoin): Promise<FlowBucket[]> {
  const cfg = FRENTE_COIN_CONFIG[coin];
  return cachedFetch(`frente:taker1m:${cfg.binanceSymbol}`, 60_000, async () => {
    const res = await fetch(
      `${FAPI}/fapi/v1/klines?symbol=${cfg.binanceSymbol}&interval=1m&limit=1440`,
      { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(8_000) },
    );
    if (!res.ok) throw new Error(`Binance klines 1m ${res.status}`);
    const rows = (await res.json()) as (string | number)[][];
    return rows
      .map((k) => {
        const quote = Number(k[7]);
        const buy = Number(k[10]);
        return { time: Math.floor(Number(k[0]) / 1000), buyUsd: buy, sellUsd: Math.max(0, quote - buy) };
      })
      .filter((x) => Number.isFinite(x.buyUsd) && Number.isFinite(x.sellUsd));
  });
}
