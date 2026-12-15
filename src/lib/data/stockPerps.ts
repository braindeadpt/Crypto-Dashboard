import { cachedFetch } from "@/lib/cache";
import { http } from "@/lib/data/sources";
import { takeLqSnapshot } from "@/lib/frente/lqSnapshot";

/**
 * Acções negociadas em contratos perpétuos (Binance "TRADIFI_PERPETUAL").
 * Não são a acção na bolsa: negoceiam 24/7 e afastam-se da cotação quando a
 * bolsa está fechada. O "índice" é a referência que a própria Binance publica
 * para o contrato — mostra-se ao lado, com a diferença, em vez de a esconder.
 */

const FAPI = http("binance_rest");

export const STOCK_PERPS = [
  { ticker: "MSTR", symbol: "MSTRUSDT", name: "Strategy (ex-MicroStrategy)" },
  { ticker: "NVDA", symbol: "NVDAUSDT", name: "NVIDIA" },
] as const;

/** Verificado em /fapi/v1/fundingInfo a 2026-12-15: 8 h nos dois contratos. */
const FUNDING_INTERVAL_H = 8;

export type StockPerpBoard = {
  /** Liquidações confirmadas em 24 h, todas as bolsas grandes (sem as estimativas). */
  longsLiq24: number | null;
  shortsLiq24: number | null;
  liqCount24: number | null;
  /** % de contas long, média ponderada de `longVenues` bolsas. */
  longPct: number | null;
  longVenues: number;
  at: number;
};

export type StockPerp = {
  ticker: string;
  name: string;
  mark: number;
  index: number;
  /** (contrato − índice) / índice, em %. */
  basisPct: number;
  change24hPct: number;
  volume24hUsd: number;
  fundingAnnualPct: number;
  openInterestUsd: number;
  at: number;
  board: StockPerpBoard | null;
};

type Premium = { markPrice: string; indexPrice: string; lastFundingRate: string; time: number };
type Ticker = { priceChangePercent: string; quoteVolume: string };
type OpenInterest = { openInterest: string };

function num(v: unknown): number | null {
  // Number("") é 0: um campo vazio não pode virar um zero verdadeiro.
  const n = typeof v === "string" ? (v.trim() ? Number(v) : NaN) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) ? n : null;
}

/** Junta as três respostas da Binance; null se faltar o essencial (nunca preenche). */
export function toStockPerp(
  meta: { ticker: string; name: string },
  p: Premium,
  t: Ticker,
  oi: OpenInterest,
): Omit<StockPerp, "board"> | null {
  const mark = num(p.markPrice);
  const index = num(p.indexPrice);
  const rate = num(p.lastFundingRate);
  const chg = num(t.priceChangePercent);
  const vol = num(t.quoteVolume);
  const units = num(oi.openInterest);
  if (mark == null || mark <= 0 || index == null || index <= 0) return null;
  if (rate == null || chg == null || vol == null || units == null) return null;
  return {
    ticker: meta.ticker,
    name: meta.name,
    mark,
    index,
    basisPct: ((mark - index) / index) * 100,
    change24hPct: chg,
    volume24hUsd: vol,
    fundingAnnualPct: rate * (24 / FUNDING_INTERVAL_H) * 365 * 100,
    openInterestUsd: units * mark,
    at: p.time,
  };
}

/** Só os números que a página usa, tirados do quadro da liquidate.fun. */
export function toBoard(snap: Record<string, unknown>, at: number): StockPerpBoard {
  const cas = (snap.cas ?? {}) as Record<string, unknown>;
  const troops = (snap.troops ?? {}) as Record<string, unknown>;
  const lsBy = troops.lsBy && typeof troops.lsBy === "object" ? Object.keys(troops.lsBy) : [];
  const long = num(troops.long);
  return {
    longsLiq24: num(cas.L24),
    shortsLiq24: num(cas.S24),
    liqCount24: num(cas.n24),
    longPct: long == null ? null : long > 1 ? long : long * 100,
    longVenues: lsBy.length,
    at,
  };
}

async function binance<T>(path: string): Promise<T> {
  const res = await fetch(`${FAPI}${path}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`Binance ${res.status}: ${path}`);
  return res.json() as Promise<T>;
}

async function fetchBoard(ticker: string): Promise<StockPerpBoard | null> {
  try {
    return await cachedFetch(`lqfun:stockboard:${ticker}`, 5 * 60_000, async () => {
      const s = await takeLqSnapshot(ticker);
      return toBoard(s.msgs[0] ?? {}, s.at);
    });
  } catch {
    return null;
  }
}

export async function fetchStockPerps(): Promise<StockPerp[]> {
  const rows = await Promise.all(
    STOCK_PERPS.map(async (m) => {
      try {
        const [base, board] = await Promise.all([
          cachedFetch(`binance:stockperp:${m.symbol}`, 60_000, async () => {
            const [p, t, oi] = await Promise.all([
              binance<Premium>(`/fapi/v1/premiumIndex?symbol=${m.symbol}`),
              binance<Ticker>(`/fapi/v1/ticker/24hr?symbol=${m.symbol}`),
              binance<OpenInterest>(`/fapi/v1/openInterest?symbol=${m.symbol}`),
            ]);
            return toStockPerp(m, p, t, oi);
          }),
          fetchBoard(m.ticker),
        ]);
        return base ? { ...base, board } : null;
      } catch {
        return null;
      }
    }),
  );
  return rows.filter((r): r is StockPerp => r != null);
}
