import { NextResponse, type NextRequest } from "next/server";
import { LqApiError, lqApi } from "@/lib/data/lqapi";
import { buildTriggersView, type RawHlOrders } from "@/lib/frente/lqTriggers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const COINS = new Set(["BTC", "ETH", "HYPE", "SOL", "XMR"]);

/**
 * Gatilhos (stops + take-profits) da Hyperliquid para o gráfico do Analista.
 * A fonte lê a cadeia de 15 em 15 min; pedimos de 30 em 30 para caber nos
 * 1000/dia do site (o bot fica com os outros 1000): no máximo 240/dia com as
 * 5 moedas abertas no Analista o dia inteiro. A hora da fotografia está na dica.
 */
const TTL = 1800;

export async function GET(req: NextRequest) {
  const coin = (req.nextUrl.searchParams.get("coin") ?? "").toUpperCase();
  if (!COINS.has(coin)) {
    return NextResponse.json({ error: "unsupported coin" }, { status: 400 });
  }
  try {
    const raw = await lqApi<RawHlOrders>("hl_orders", { coin }, TTL);
    return NextResponse.json(buildTriggersView(coin, raw), {
      headers: { "Cache-Control": "public, s-maxage=180, stale-while-revalidate=600" },
    });
  } catch (e) {
    const code = e instanceof LqApiError ? e.code : "upstream";
    return NextResponse.json(buildTriggersView(coin, null, code), { headers: { "Cache-Control": "no-store" } });
  }
}
