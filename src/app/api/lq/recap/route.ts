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
 * Orçamento (plano de 30 dias, 2000/dia): cada ferramenta é pedida no máximo
 * uma vez a cada 30 min por moeda → 4 × 5 × 48 = 960/dia no pior caso (as 5
 * moedas vistas o dia inteiro). Só se pede quando alguém abre o separador.
 */
const TTL = 1800;

export async function GET(req: NextRequest) {
  const coin = (req.nextUrl.searchParams.get("coin") ?? "").toUpperCase();
  if (!COINS.has(coin)) {
    return NextResponse.json({ error: "unsupported coin" }, { status: 400 });
  }
  const errors: Partial<Record<LqPart, LqPartError>> = {};
  const take = async <T,>(part: LqPart, p: Promise<T>): Promise<T | null> => {
    try {
      return await p;
    } catch (e) {
      errors[part] = e instanceof LqApiError ? e.code : "upstream";
      return null;
    }
  };
  const [recap, liquidations, cascades, context] = await Promise.all([
    take("recap", lqApi<RawRecap>("recap", { coin, hours: 12 }, TTL)),
    take("liquidations", lqApi<RawLiquidations>("liquidations", { coin, hours: 24 }, TTL)),
    take("cascades", lqApi<RawCascades>("cascades", { coin, hours: 24 }, TTL)),
    take("context", lqApi<RawContext>("context", { coin }, TTL)),
  ]);
  const view = buildRecapView(coin, { recap, liquidations, cascades, context }, errors);
  return NextResponse.json(view, {
    // o navegador pode reutilizar 5 min; a fonte só é consultada de 30 em 30
    headers: { "Cache-Control": "private, max-age=300" },
  });
}
