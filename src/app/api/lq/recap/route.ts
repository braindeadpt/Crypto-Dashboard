import { NextResponse, type NextRequest } from "next/server";
import { LqApiError, lqApi } from "@/lib/data/lqapi";
import {
  buildRecapView,
  type LqPart,
  type LqPartError,
  type RawCascades,
  type RawContext,
  type RawLiquidations,
  type RawRecap,
} from "@/lib/frente/lqRecap";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** As moedas da Warzone que a liquidate.fun cobre por inteiro. */
const COINS = new Set(["BTC", "ETH", "HYPE", "SOL", "XMR"]);

/**
 * "Últimas 12 h" de uma moeda: 4 ferramentas da API paga numa só resposta.
 *
 * Orçamento: o site pode usar até 500 pedidos por dia. Cada ferramenta é pedida no
 * máximo uma vez por 2 h por moeda → 4 × 5 × 12 = 240/dia no pior caso (as 5
 * moedas vistas o dia inteiro). A hora dos dados está sempre visível.
 */
const TTL = 7200;

export async function GET(req: NextRequest) {
  const coin = (req.nextUrl.searchParams.get("coin") ?? "").toUpperCase();
  if (!COINS.has(coin)) {
    return NextResponse.json({ error: "unsupported coin" }, { status: 400 });
  }
  const errors: Partial<Record<LqPart, LqPartError>> = {};
  const pausedTimes: (string | null)[] = [];
  const onState = (state: { paused: boolean; lastGoodAt: string | null }) => {
    if (state.paused) pausedTimes.push(state.lastGoodAt);
  };
  const take = async <T,>(part: LqPart, p: Promise<T>): Promise<T | null> => {
    try {
      return await p;
    } catch (e) {
      errors[part] = e instanceof LqApiError ? e.code : "upstream";
      return null;
    }
  };
  const [recap, liquidations, cascades, context] = await Promise.all([
    take("recap", lqApi<RawRecap>("recap", { coin, hours: 12 }, TTL, onState)),
    take("liquidations", lqApi<RawLiquidations>("liquidations", { coin, hours: 24 }, TTL, onState)),
    take("cascades", lqApi<RawCascades>("cascades", { coin, hours: 24 }, TTL, onState)),
    take("context", lqApi<RawContext>("context", { coin }, TTL, onState)),
  ]);
  const view = buildRecapView(coin, { recap, liquidations, cascades, context }, errors);
  const allFailed = Object.keys(errors).length >= 4;
  return NextResponse.json({ ...view, paused: pausedTimes.length > 0, lastGoodAt: pausedTimes.filter((t): t is string => t !== null).sort()[0] ?? null }, {
    headers: {
      "Cache-Control": allFailed
        ? "no-store"
        : "public, s-maxage=300, stale-while-revalidate=900",
    },
  });
}
