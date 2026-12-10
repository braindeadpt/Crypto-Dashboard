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
 * Orçamento: as reservas são lidas de hora a hora pela fonte → 1 pedido/h por
 * moeda (48/dia); as transferências chegam de 5 em 5 min → 1 pedido/15 min
 * (96/dia). Total ≤ 144/dia, partilhado por todos os visitantes.
 */
export async function GET() {
  const errors: LqFlowsView["errors"] = {};
  const take = async <T,>(part: keyof LqFlowsView["errors"], p: Promise<T>): Promise<T | null> => {
    try {
      return await p;
    } catch (e) {
      errors[part] = e instanceof LqApiError ? e.code : "upstream";
      return null;
    }
  };
  const [btc, eth, transfers] = await Promise.all([
    take("reservesBTC", lqApi<RawReserves>("reserves", { coin: "btc", days: 90 }, 3600)),
    take("reservesETH", lqApi<RawReserves>("reserves", { coin: "eth", days: 90 }, 3600)),
    take("transfers", lqApi<RawTransfers>("transfers", { hours: 24, sort: "size", limit: 100 }, 900)),
  ]);
  const metas = [btc?.meta, eth?.meta, transfers?.meta].filter(Boolean);
  const asOf = metas.map((m) => m?.as_of).filter((x): x is string => typeof x === "string").sort()[0] ?? null;
  const view: LqFlowsView = {
    asOf,
    late: metas.some((m) => Array.isArray(m?.alerts) && m!.alerts!.length > 0),
    reserves: { BTC: buildReserves("BTC", btc), ETH: buildReserves("ETH", eth) },
    transfers: buildTransfers(transfers),
    errors,
  };
  return NextResponse.json(view, { headers: { "Cache-Control": "private, max-age=300" } });
}
