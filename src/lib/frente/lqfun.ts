import type { FrenteCoin } from "@/lib/frente/coins";
import type { HeatmapData, HeatStrip } from "@/lib/frente/heatmapTypes";

/**
 * Adaptador liquidate.fun — a API pública deles serve o heatmap de
 * liquidações agregado multi-exchange, calculado no servidor deles.
 * Uso com atribuição visível na UI (regra de proveniência da casa).
 *
 * Formato deles (decifrado 2026-12-02):
 *   cols colunas de 5min (t0→t1, ms), rows linhas de preço desde pTop
 *   descendo em step USD; data = base64 row-major [row*cols+col],
 *   1 byte/célula — intensidade = byte/255 × vmax USD.
 *   Campo único: longs/shorts distinguem-se posicionalmente —
 *   calor abaixo do path = longs em risco, acima = shorts.
 * Cobertura: BTC, ETH, SOL, HYPE (AVAX não — devolve BTC, há que filtrar).
 */

const BASE = "https://liquidate.fun";
/** Moedas cobertas pela API deles — AVAX não existe (fallback enganoso). */
export const LQFUN_COINS: readonly FrenteCoin[] = ["BTC", "ETH", "HYPE", "SOL", "XMR"];

type LqHistory = {
  cols: number;
  rows: number;
  pTop: number;
  step: number;
  t0: number;
  t1: number;
  vmax: number;
  path: number[];
  swept24: number;
  data: string;
  ts: number;
};

function decodeGrid(b64: string): Uint8Array {
  const buf = Buffer.from(b64, "base64");
  return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
}

export async function fetchLqHeatmap(coin: FrenteCoin): Promise<HeatmapData | null> {
  if (!LQFUN_COINS.includes(coin)) return null;
  const res = await fetch(`${BASE}/api/history?c=${coin.toLowerCase()}`, {
    cache: "no-store",
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) throw new Error(`liquidate.fun ${res.status}`);
  const h = (await res.json()) as LqHistory;
  if (!h.cols || !h.rows || !h.data) throw new Error("liquidate.fun: payload inválido");

  const grid = decodeGrid(h.data);
  if (grid.length !== h.cols * h.rows) throw new Error("liquidate.fun: grelha truncada");

  // Grelha da casa: bins sobem desde priceMin; a deles desce desde pTop.
  const binCount = h.rows;
  const binSize = h.step;
  const priceMin = h.pTop - (h.rows - 1) * h.step;
  const colSpanMs = (h.t1 - h.t0) / Math.max(1, h.cols - 1);

  const strips: HeatStrip[] = [];
  for (let c = 0; c < h.cols; c++) {
    const longs = new Array<number>(binCount).fill(0);
    const shorts = new Array<number>(binCount).fill(0);
    const pathPrice = h.path[c] ?? 0;
    for (let r = 0; r < h.rows; r++) {
      const v = grid[r * h.cols + c];
      if (v === 0) continue;
      const usd = (v / 255) * h.vmax;
      const rowPrice = h.pTop - r * h.step;
      // flip vertical: bin i = preço priceMin+i*step ⟷ linha r invertida
      const bin = Math.round((rowPrice - priceMin) / binSize);
      if (bin < 0 || bin >= binCount) continue;
      // split posicional: abaixo do preço = longs em risco; acima = shorts
      if (rowPrice <= pathPrice) longs[bin] += usd;
      else shorts[bin] += usd;
    }
    strips.push({
      time: Math.floor((h.t0 + c * colSpanMs) / 1000),
      longs,
      shorts,
    });
  }

  const last = strips[strips.length - 1];
  const sum = (arr: number[]) => arr.reduce((a, b) => a + b, 0);

  return {
    coin,
    model: "oi-delta",
    source: "liquidate-fun",
    priceMin,
    binSize,
    binCount,
    strips,
    totalLongsUsd: last ? sum(last.longs) : 0,
    totalShortsUsd: last ? sum(last.shorts) : 0,
    leverageDist: {},
    mmr: 0,
    generatedAt: new Date(h.ts || Date.now()).toISOString(),
  };
}
