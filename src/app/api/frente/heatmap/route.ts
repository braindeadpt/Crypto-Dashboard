import { NextResponse } from "next/server";
import { fetchHeatmap } from "@/lib/frente/heatmap";
import { isFrenteCoin } from "@/lib/frente/coins";

export const revalidate = 900;

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const coin = (searchParams.get("coin") ?? "BTC").toUpperCase();

  if (!isFrenteCoin(coin)) {
    return NextResponse.json({ error: "Invalid params" }, { status: 400 });
  }

  try {
    const heatmap = await fetchHeatmap(coin);
    return NextResponse.json({ coin, heatmap });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "heatmap error" },
      { status: 502 },
    );
  }
}
