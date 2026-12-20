import type { FrenteCoin } from "@/lib/frente/coins";
import type { HeatmapData, HeatStrip } from "@/lib/frente/heatmapTypes";

/**
 * Formato compacto da grelha liquidate.fun — os bytes viajam uma vez em
 * base64 e só são expandidos para arrays aninhados na fronteira do navegador.
 */
export type LqHistory = {
  cols: number;
  rows: number;
  pTop: number;
  step: number;
  t0: number;
  t1: number;
  vmax: number;
  path: number[];
  data: string;
  ts: number;
};

export type PackedHeat = { coin: FrenteCoin; grid: LqHistory };

export function unpackHeat({ coin, grid: h }: PackedHeat): HeatmapData {
  const grid = Uint8Array.from(atob(h.data), (ch) => ch.charCodeAt(0));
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
    // path[c] is the price at the end of the bucket starting at strip.time.
    // The last bucket is normally still forming. Never date it in the future.
    closes: colSpanMs === 300_000 ? h.path.flatMap((p, i) => {
      const t = h.t0 + (i + 1) * colSpanMs;
      return t <= h.ts && p > 0 && Number.isFinite(p) ? [{ t, p }] : [];
    }) : [],
    totalLongsUsd: last ? sum(last.longs) : 0,
    totalShortsUsd: last ? sum(last.shorts) : 0,
    leverageDist: {},
    mmr: 0,
    generatedAt: new Date(h.ts).toISOString(),
  };
}
