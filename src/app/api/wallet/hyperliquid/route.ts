import { ADDRESS_RE } from "@/lib/data/etherscan";
import { fetchHlWallet } from "@/lib/data/hyperliquid-wallet";
import { NextResponse, type NextRequest } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * A conta Hyperliquid de um endereço EVM (API pública da Hyperliquid).
 * Stateless como /api/wallet: o endereço transita e é esquecido — nem cache,
 * nem logs. Não gasta o orçamento da liquidate.fun.
 */
export async function GET(req: NextRequest) {
  const address = req.nextUrl.searchParams.get("address") ?? "";
  if (!ADDRESS_RE.test(address)) {
    return NextResponse.json({ error: "invalid address" }, { status: 400 });
  }
  try {
    const view = await fetchHlWallet(address);
    return NextResponse.json(view, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "upstream" }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
