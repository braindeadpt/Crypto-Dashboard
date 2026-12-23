import { NextResponse, type NextRequest } from "next/server";
import { LqApiError, lqApi } from "@/lib/data/lqapi";
import { buildTriggersView, type RawHlOrders } from "@/lib/frente/lqTriggers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const COINS = new Set(["BTC", "ETH", "HYPE", "SOL", "XMR"]);

/**
 * Gatilhos (stops + take-profits) da Hyperliquid para o gráfico do Analista.
 * A fonte lê a cadeia de 15 em 15 min; pedimos de hora a hora para caber nos
 * 500 pedidos diários do site: no máximo 120/dia com as
 * 5 moedas abertas no Analista o dia inteiro. A hora da fotografia está na dica.
 */
const TTL = 3600;

export async function GET(req: NextRequest) {
  const coin = (req.nextUrl.searchParams.get("coin") ?? "").toUpperCase();
  if (!COINS.has(coin)) {
    return NextResponse.json({ error: "unsupported coin" }, { status: 400 });
  }
  let state: { paused: boolean; lastGoodAt: string | null } = { paused: false, lastGoodAt: null };
  const onState = (value: typeof state) => { state = value; };
  try {
    const raw = await lqApi<RawHlOrders>("hl_orders", { coin }, TTL, onState);
    return NextResponse.json({ ...buildTriggersView(coin, raw), ...state }, {
      headers: { "Cache-Control": "public, s-maxage=180, stale-while-revalidate=600" },
    });
  } catch (e) {
    const code = e instanceof LqApiError ? e.code : "upstream";
    return NextResponse.json({ ...buildTriggersView(coin, null, code), ...state }, { headers: { "Cache-Control": "no-store" } });
  }
}
