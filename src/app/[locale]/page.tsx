import { FrenteDesk } from "@/components/frente/FrenteDesk";
import { getFrontPageData } from "@/lib/data/bundle";
import { fetchDerivativesSnapshot } from "@/lib/data/derivatives";
import { fetchEtfSnapshot } from "@/lib/data/etf";
import { fetchHlAssetCtx } from "@/lib/data/hyperliquid";
import { fetchWireFeed } from "@/lib/data/wire";
import { fetchFrenteCandles } from "@/lib/frente/candles";
import { isFrenteCoin, type FrenteCoin } from "@/lib/frente/coins";
import { fetchHeatmap } from "@/lib/frente/heatmap";
import { fetchLqHeatmap } from "@/lib/frente/lqfun";
import { fetchOrderflowSeed } from "@/lib/frente/orderflow";
import { buildFrenteSeeds } from "@/lib/frente/seeds";
import { setRequestLocale } from "next-intl/server";
import { Suspense } from "react";
import BoardLoading from "./loading";

export const dynamic = "force-dynamic";
export const revalidate = 60;

export default async function HomePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ moeda?: string }>;
}) {
  const { locale } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);

  const initialCoin: FrenteCoin =
    sp.moeda && isFrenteCoin(sp.moeda.toUpperCase())
      ? (sp.moeda.toUpperCase() as FrenteCoin)
      : "BTC";

  return (
    <Suspense fallback={<BoardLoading />}>
      <HomeWarzone initialCoin={initialCoin} />
    </Suspense>
  );
}

async function fetchEtfWithFreshness() {
  try {
    const snap = await fetchEtfSnapshot();
    if (snap == null) return null;
    const btcM = snap.btc?.latest?.totalUsdM ?? null;
    const ethM = snap.eth?.latest?.totalUsdM ?? null;
    const netM = btcM == null && ethM == null ? null : (btcM ?? 0) + (ethM ?? 0);
    return {
      netM,
      lastDay: snap.btc?.latest?.date ?? snap.eth?.latest?.date ?? null,
      stale36h: Date.now() - Date.parse(snap.updatedAt) > 36 * 60 * 60_000,
    };
  } catch {
    return null;
  }
}

async function HomeWarzone({ initialCoin }: { initialCoin: FrenteCoin }) {
  const [front, derivs, hlCtx, orderflow, candles, heatmap, wire, etf] =
    await Promise.all([
      getFrontPageData().catch(() => null),
      fetchDerivativesSnapshot().catch(() => null),
      fetchHlAssetCtx("HYPE").catch(() => null),
      fetchOrderflowSeed(initialCoin).catch(() => ({
        buckets: [],
        coverage: "none" as const,
      })),
      fetchFrenteCandles(initialCoin, "5m", 288).catch(() => []),
      fetchLqHeatmap(initialCoin)
        .then((h) => h ?? fetchHeatmap(initialCoin).catch(() => null))
        .catch(() => fetchHeatmap(initialCoin).catch(() => null)),
      fetchWireFeed().catch(() => null),
      fetchEtfWithFreshness(),
    ]);

  const seeds = buildFrenteSeeds({
    derivs,
    hlCtx,
    market: front?.market ?? null,
  });

  const sentiment = front?.sentiment ?? null;
  const market = front?.market ?? null;

  return (
    <FrenteDesk
      initialCoin={initialCoin}
      seeds={seeds}
      context={{
        fearGreedValue: sentiment?.fearGreed.value ?? null,
        fearGreedClassification: sentiment?.fearGreed.classification ?? null,
        fearGreedDelta: null,
        btcDominance: market?.global.btcDominance ?? null,
        ethDominance: market?.global.ethDominance ?? null,
        totalMarketCap: market?.global.totalMarketCap ?? null,
        marketCapChange24h: market?.global.marketCapChange24h ?? null,
        totalVolume24h: market?.global.totalVolume ?? null,
        etfNetFlowUsdM: etf?.netM ?? null,
        etfLastDay: etf?.lastDay ?? null,
        etfStale: etf?.stale36h ?? false,
        sentimentUpdatedAt: sentiment?.updatedAt ?? null,
        sentimentStale: sentiment?.stale ?? false,
        marketUpdatedAt: market?.updatedAt ?? null,
        marketStale: market?.stale ?? false,
      }}
      initialOrderflow={orderflow}
      initialCandles={candles}
      initialHeatmap={heatmap}
      initialWire={wire}
      readings={front?.readings ?? null}
      volRealizedPct={front?.volRealizedPct ?? null}
      updatedAt={sentiment?.updatedAt ?? market?.updatedAt ?? null}
    />
  );
}
