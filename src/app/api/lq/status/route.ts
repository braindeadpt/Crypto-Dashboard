import { NextResponse } from "next/server";
import { lqBudget } from "@/lib/data/lqapi";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Estado do orçamento da API paga da liquidate.fun — para o dono acompanhar
 * o teste de 30 dias. Não faz pedidos à fonte e nunca devolve a chave.
 */
export function GET() {
  return NextResponse.json(lqBudget(), { headers: { "Cache-Control": "no-store" } });
}
