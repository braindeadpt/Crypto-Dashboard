import type { ForceLiqEvent } from "@/lib/hooks/useForceLiquidations";
import type { LqLiquidation } from "@/lib/hooks/useLiquidateBattle";

/**
 * Identidade de uma liquidação. A Binance chega por dois caminhos — directo da
 * bolsa e dentro do quadro da liquidate.fun — com a mesma hora, lado e preço
 * (verificado a 2026-12-14), mas com o valor em USD arredondado de forma
 * diferente. Por isso, na Binance, o valor fica fora da identidade.
 */
export function liqKey(e: Omit<LqLiquidation, "id">): string {
  const base = `${e.ts}-${e.venue}-${e.sym}-${e.side}-${e.p}`;
  return e.venue === "Binance" && !e.est ? base : `${base}-${e.usd}`;
}

export function fromForceLiq(e: ForceLiqEvent): LqLiquidation {
  const l = {
    ts: e.time,
    venue: "Binance",
    sym: e.symbol,
    side: e.side,
    p: e.price,
    usd: e.notional,
  };
  return { ...l, id: liqKey(l) };
}

/** Quadro + Binance ao segundo, sem contar a mesma liquidação duas vezes. Mais recentes primeiro. */
export function mergeTape(
  board: readonly LqLiquidation[],
  live: readonly LqLiquidation[],
  max = 320,
): LqLiquidation[] {
  const byId = new Map<string, LqLiquidation>();
  for (const e of live) byId.set(e.id, e);
  for (const e of board) byId.set(e.id, e);
  return [...byId.values()].sort((a, b) => b.ts - a.ts).slice(0, max);
}
