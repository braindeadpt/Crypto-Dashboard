import { NextResponse } from "next/server";
import { LqApiError, lqApi } from "@/lib/data/lqapi";
import {
  buildReserves,
  buildTransfers,
  type LqFlowsView,
  type RawReserves,
  type RawTransfers,
} from "@/lib/fluxos/lqFlows";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Fluxos: reservas de BTC e ETH nas corretoras + transferências on-chain de
 * 10 M$ ou mais nas últimas 24 h (API paga da liquidate.fun).
 *
 * Orçamento (o site fica com 500/dia): reservas 1 pedido / 6 h por moeda
 * (8/dia) e transferências 1 pedido / 2 h (12/dia). Total ≤ 20/dia,
 * partilhado por todos os visitantes.
 */
export async function GET() {
  const errors: LqFlowsView["errors"] = {};
  const pausedTimes: (string | null)[] = [];
  const onState = (state: { paused: boolean; lastGoodAt: string | null }) => {
    if (state.paused) pausedTimes.push(state.lastGoodAt);
  };
  const take = async <T,>(part: keyof LqFlowsView["errors"], p: Promise<T>): Promise<T | null> => {
    try {
      return await p;
    } catch (e) {
      errors[part] = e instanceof LqApiError ? e.code : "upstream";
      return null;
    }
  };
  const [btc, eth, transfers] = await Promise.all([
    take("reservesBTC", lqApi<RawReserves>("reserves", { coin: "btc", days: 90 }, 21600, onState)),
    take("reservesETH", lqApi<RawReserves>("reserves", { coin: "eth", days: 90 }, 21600, onState)),
    take("transfers", lqApi<RawTransfers>("transfers", { hours: 24, sort: "size", limit: 100 }, 7200, onState)),
  ]);
  const metas = [btc?.meta, eth?.meta, transfers?.meta].filter(Boolean);
  const asOf = metas.map((m) => m?.as_of).filter((x): x is string => typeof x === "string").sort()[0] ?? null;
  const view: LqFlowsView = {
    paused: pausedTimes.length > 0,
    lastGoodAt: pausedTimes.filter((t): t is string => t !== null).sort()[0] ?? null,
    asOf,
    late: metas.some((m) => Array.isArray(m?.alerts) && m!.alerts!.length > 0),
    reserves: { BTC: buildReserves("BTC", btc), ETH: buildReserves("ETH", eth) },
    transfers: buildTransfers(transfers),
    errors,
  };
  const allFailed = Object.keys(errors).length >= 3;
  return NextResponse.json(view, {
    headers: {
      "Cache-Control": allFailed
        ? "no-store"
        : "public, s-maxage=300, stale-while-revalidate=900",
    },
  });
}
