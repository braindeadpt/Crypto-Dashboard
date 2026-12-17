import type { ForceLiqEvent } from "@/lib/hooks/useForceLiquidations";
import type { LqLiquidation } from "@/lib/hooks/useLiquidateBattle";

type ImpactCandidate = Pick<LqLiquidation, "id" | "ts" | "usd" | "est">;
export const IMPACT_WINDOW_MS = 4_000;

/** Consumir também em repouso: voltar ao directo não reproduz a pausa. */
export function createImpactGate() {
  const seen = new Map<string, number>();
  return function take<T extends ImpactCandidate>(events: readonly T[], now: number, enabled: boolean): T[] {
    for (const [id, expires] of seen) if (expires < now) seen.delete(id);
    const fresh: T[] = [];
    for (const event of events) {
      const age = now - event.ts;
      if (!Number.isFinite(age) || age > IMPACT_WINDOW_MS || seen.has(event.id)) continue;
      seen.set(event.id, now + IMPACT_WINDOW_MS);
      if (enabled && age >= 0 && !event.est && Number.isFinite(event.usd) && event.usd > 0) {
        fresh.push(event);
      }
    }
    return fresh;
  };
}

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
