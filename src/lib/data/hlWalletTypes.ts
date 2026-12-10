/** Carteira · Hyperliquid — tipos partilhados (client-safe). */

export type HlWalletPosition = {
  coin: string;
  side: "long" | "short";
  size: number;
  valueUsd: number;
  entryPx: number | null;
  markPx: number | null;
  upnlUsd: number | null;
  roePct: number | null;
  liqPx: number | null;
  /** Quanto o preço tem de andar (em %, com sinal) até a posição ser liquidada. */
  liqDistPct: number | null;
  leverage: number | null;
  leverageType: "cross" | "isolated";
  marginUsd: number | null;
};

export type HlWalletView = {
  address: string;
  updatedAt: string;
  /** false = o endereço nunca usou a Hyperliquid (ou está vazio). */
  exists: boolean;
  account: { valueUsd: number; notionalUsd: number; marginUsedUsd: number | null; withdrawableUsd: number | null };
  positions: HlWalletPosition[];
  openOrders: { coin: string; side: "buy" | "sell"; px: number; sizeUsd: number; trigger: boolean; type: string; reduceOnly: boolean; time: string }[] | null;
  /** feesUsd negativo = rebates de maker recebidos. capped = há mais de 2000 execuções em 24 h (os totais são um mínimo). */
  activity24h: { fills: number; volumeUsd: number; realizedUsd: number; feesUsd: number; liquidations: number; capped: boolean } | null;
  /** Funding dos últimos 7 dias: positivo = recebido, negativo = pago. */
  funding7d: { netUsd: number; payments: number; capped: boolean } | null;
  spotBalances: { coin: string; amount: number }[] | null;
};
