import { NextResponse, type NextRequest } from "next/server";
import { lqBudget } from "@/lib/data/lqapi";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Estado do orçamento da API paga da liquidate.fun — para o dono acompanhar
 * o teste de 30 dias. Não faz pedidos à fonte e nunca devolve a chave.
 * Em produção exige Authorization: Bearer <CRON_SECRET> para não expor
 * consumo partilhado com o bot de Hyperliquid.
 */
export async function GET(req: NextRequest) {
  if (process.env.NODE_ENV !== "development") {
    const secret = process.env.CRON_SECRET?.trim();
    if (!secret) {
      return NextResponse.json({ error: "status disabled" }, { status: 503 });
    }
    const auth = req.headers.get("authorization") ?? "";
    if (auth !== `Bearer ${secret}`) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
  }
  return NextResponse.json(await lqBudget(), { headers: { "Cache-Control": "no-store" } });
}
