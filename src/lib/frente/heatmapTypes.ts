import type { FrenteCoin } from "@/lib/frente/coins";

/**
 * Contrato do heatmap de liquidações — modelo estimado, nunca medido.
 * A UI trata-o sempre como estimativa rotulada (metodologia publicada).
 */

export type HeatStrip = {
  /** Início da hora, epoch segundos. */
  time: number;
  /** USD estimado de liquidações LONG por bin de preço (venda forçada). */
  longs: number[];
  /** USD estimado de liquidações SHORT por bin de preço (compra forçada). */
  shorts: number[];
};

export type HeatmapData = {
  coin: FrenteCoin;
  /** oi-delta = modelo por variação de OI (CEX); volume-proxy = HYPE. */
  model: "oi-delta" | "volume-proxy";
  source: "binance" | "hyperliquid" | "liquidate-fun";
  /** Preço do bin 0 — os bins sobem em passos de binSize. */
  priceMin: number;
  binSize: number;
  binCount: number;
  /** Strips horários asc — só a janela de saída (últimas ~72h). */
  strips: HeatStrip[];
  /** Observed end prices of completed strips, in epoch milliseconds. */
  closes?: { t: number; p: number }[];
  /** Totais da última strip — leitura rápida "acima vs abaixo". */
  totalLongsUsd: number;
  totalShortsUsd: number;
  /** Distribuição de alavancagem assumida (publicada em /metodologia). */
  leverageDist: Record<string, number>;
  /** Maintenance margin rate assumido (decimal). */
  mmr: number;
  generatedAt: string;
};
