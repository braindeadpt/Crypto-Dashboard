import { NextResponse, type NextRequest } from "next/server";
import { LqApiError, lqApi } from "@/lib/data/lqapi";
import { buildTriggersView, type RawHlOrders } from "@/lib/frente/lqTriggers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const COINS = new Set(["BTC", "ETH", "HYPE", "SOL", "XMR"]);

/**
 * Gatilhos (stops + take-profits) da Hyperliquid para o gráfico do Analista.
 * A fonte lê a cadeia de 15 em 15 min: pedir mais vezes não traz nada novo.
 * Orçamento: 1 pedido / 15 min / moeda → no máximo 480/dia com as 5 moedas
 * abertas no Analista o dia inteiro; só se pede quando alguém as está a ver.
 */
const TTL = 900;

export async function GET(req: NextRequest) {
  const coin = (req.nextUrl.searchParams.get("coin") ?? "").toUpperCase();
  if (!COINS.has(coin)) {
    return NextResponse.json({ error: "unsupported coin" }, { status: 400 });
  }
  try {
    const raw = await lqApi<RawHlOrders>("hl_orders", { coin }, TTL);
    return NextResponse.json(buildTriggersView(coin, raw), { headers: { "Cache-Control": "private, max-age=120" } });
  } catch (e) {
    const code = e instanceof LqApiError ? e.code : "upstream";
    return NextResponse.json(buildTriggersView(coin, null, code), { headers: { "Cache-Control": "no-store" } });
  }
}
