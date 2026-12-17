import { NextRequest } from "next/server";
import { isFrenteCoin, LQFUN_COINS } from "@/lib/frente/coins";
import { LQ_SNAPSHOT_MS } from "@/lib/frente/lqMode";
import { takeLqSnapshot, type LqSnapshot } from "@/lib/frente/lqSnapshot";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

/** Um pouco menos do que o intervalo do navegador, para cada volta trazer uma nova. */
const FRESH_MS = LQ_SNAPSHOT_MS - 5_000;
const last = new Map<string, LqSnapshot>();
const inflight = new Map<string, Promise<LqSnapshot>>();
const failedUntil = new Map<string, number>();

/** Quadro da liquidate.fun, partilhado por todos os visitantes durante ~25 s. */
export async function GET(req: NextRequest) {
  const coin = req.nextUrl.searchParams.get("coin")?.toUpperCase() ?? "";
  if (!isFrenteCoin(coin) || !LQFUN_COINS.includes(coin)) {
    return Response.json({ error: "unsupported coin" }, { status: 400 });
  }
  try {
    let snap = last.get(coin);
    if ((!snap || Date.now() - snap.at >= FRESH_MS) && (failedUntil.get(coin) ?? 0) > Date.now()) {
      return Response.json(
        { error: "upstream unavailable" },
        { status: 502, headers: { "Cache-Control": "no-store" } },
      );
    }
    if (!snap || Date.now() - snap.at >= FRESH_MS) {
      let p = inflight.get(coin);
      if (!p) {
        p = takeLqSnapshot(coin)
          .then(
            (fresh) => {
              failedUntil.delete(coin);
              return fresh;
            },
            (err: unknown) => {
              failedUntil.set(coin, Date.now() + 5_000);
              throw err;
            },
          )
          .finally(() => inflight.delete(coin));
        inflight.set(coin, p);
      }
      snap = await p;
      last.set(coin, snap);
    }
    // A CDN guarda só o que falta para os 25 s: a idade real nunca passa disso.
    const left = Math.max(1, Math.round((FRESH_MS - (Date.now() - snap.at)) / 1000));
    return Response.json(snap, {
      headers: { "Cache-Control": `public, max-age=0, s-maxage=${left}` },
    });
  } catch {
    return Response.json(
      { error: "upstream unavailable" },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
}
