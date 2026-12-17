import { NextResponse } from "next/server";
import { fetchPackedHeat } from "@/lib/frente/lqfun";
import { isFrenteCoin } from "@/lib/frente/coins";
import { unpackHeat } from "@/lib/frente/heatTransport";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const coin = (searchParams.get("coin") ?? "BTC").toUpperCase();

  if (!isFrenteCoin(coin)) {
    return NextResponse.json({ error: "Invalid params" }, { status: 400 });
  }

  try {
    const packed = await fetchPackedHeat(coin);
    if (!packed) {
      return NextResponse.json(
        { coin, heatmap: null, coverage: "none" },
        { headers: { "Cache-Control": "no-store" } },
      );
    }
    const heatmap = searchParams.get("packed") === "1" ? packed : unpackHeat(packed);
    return NextResponse.json(
      { coin, heatmap },
      { headers: { "Cache-Control": "public, max-age=0, s-maxage=15" } },
    );
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "lqheat error" },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
}
