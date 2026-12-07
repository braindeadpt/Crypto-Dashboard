import { NextResponse } from "next/server";
import { fetchOrderflowSeed } from "@/lib/frente/orderflow";
import { isFrenteCoin } from "@/lib/frente/coins";

export const revalidate = 900;

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const coin = (searchParams.get("coin") ?? "BTC").toUpperCase();

  if (!isFrenteCoin(coin)) {
    return NextResponse.json({ error: "Invalid params" }, { status: 400 });
  }

  try {
    const data = await fetchOrderflowSeed(coin);
    return NextResponse.json({ coin, ...data });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "orderflow error" },
      { status: 502 },
    );
  }
}
