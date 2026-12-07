import { NextRequest, NextResponse } from "next/server";
import { isFrenteCoin } from "@/lib/frente/coins";
import { LQFUN_COINS } from "@/lib/frente/lqfun";

export const dynamic = "force-dynamic";

/**
 * Proxy leve para o trilho de 1 segundo (/api/trail?w=ticks) e a timeline
 * 24h de liquidações (/api/timeline) da liquidate.fun.
 */
export async function GET(req: NextRequest) {
  const rawCoin = req.nextUrl.searchParams.get("coin")?.toUpperCase() ?? "BTC";
  if (!isFrenteCoin(rawCoin) || !LQFUN_COINS.includes(rawCoin)) {
    return NextResponse.json({ error: "unsupported coin" }, { status: 400 });
  }
  const c = rawCoin.toLowerCase();
  const [trailRes, timelineRes] = await Promise.allSettled([
    fetch(`https://liquidate.fun/api/trail?w=ticks&c=${c}`, {
      signal: AbortSignal.timeout(8_000),
      cache: "no-store",
    }).then((r) => (r.ok ? r.json() : null)),
    fetch(`https://liquidate.fun/api/timeline?c=${c}`, {
      signal: AbortSignal.timeout(8_000),
      cache: "no-store",
    }).then((r) => (r.ok ? r.json() : null)),
  ]);

  const trailRaw = trailRes.status === "fulfilled" ? trailRes.value : null;
  const timelineRaw = timelineRes.status === "fulfilled" ? timelineRes.value : null;

  const ticks: { t: number; p: number }[] = Array.isArray(trailRaw?.pts)
    ? trailRaw.pts
        .filter((pt: unknown): pt is [number, number] => Array.isArray(pt) && pt.length >= 2)
        .map(([t, p]: [number, number]) => ({ t, p }))
    : [];

  const timeline: { t: number; l: number; s: number; p: number }[] = Array.isArray(
    timelineRaw?.buckets,
  )
    ? timelineRaw.buckets
    : [];

  return NextResponse.json(
    { coin: rawCoin, ticks, timeline },
    { headers: { "Cache-Control": "public, s-maxage=10, stale-while-revalidate=20" } },
  );
}
