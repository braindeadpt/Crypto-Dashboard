import { NextResponse } from "next/server";
import { fetchLqHeatmap } from "@/lib/frente/lqfun";
import { isFrenteCoin } from "@/lib/frente/coins";

export const revalidate = 60;

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const coin = (searchParams.get("coin") ?? "BTC").toUpperCase();

  if (!isFrenteCoin(coin)) {
    return NextResponse.json({ error: "Invalid params" }, { status: 400 });
  }

  try {
    const heatmap = await fetchLqHeatmap(coin as never);
    if (!heatmap) {
      return NextResponse.json({ coin, heatmap: null, coverage: "none" });
    }
    return NextResponse.json({ coin, heatmap });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "lqheat error" },
      { status: 502 },
    );
  }
}
