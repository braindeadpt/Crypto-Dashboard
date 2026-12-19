import { NextResponse } from "next/server";
import { fetchFrenteCandles } from "@/lib/frente/candles";
import { isFrenteCoin } from "@/lib/frente/coins";

export const revalidate = 60;

const INTERVALS = new Set(["1m", "5m", "15m", "1h"]);

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const coin = (searchParams.get("coin") ?? "BTC").toUpperCase();
  const interval = searchParams.get("interval") ?? "15m";
  const limit = Math.min(Number(searchParams.get("limit") ?? 192) || 192, 500);

  if (!isFrenteCoin(coin) || !INTERVALS.has(interval)) {
    return NextResponse.json({ error: "Invalid params" }, { status: 400 });
  }

  try {
    const bars = await fetchFrenteCandles(
      coin,
      interval as "1m" | "5m" | "15m" | "1h",
      limit,
    );
    return NextResponse.json({ coin, interval, bars });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "candles error" },
      { status: 502 },
    );
  }
}
