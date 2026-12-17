import { FrenteDesk } from "@/components/frente/FrenteDesk";
import { fetchWireFeed } from "@/lib/data/wire";
import { getBoardContext } from "@/lib/frente/boardContext";
import { fetchFrenteCandles } from "@/lib/frente/candles";
import { isFrenteCoin, type FrenteCoin } from "@/lib/frente/coins";
import { fetchHeatmap } from "@/lib/frente/heatmap";
import { fetchPackedHeat } from "@/lib/frente/lqfun";
import type { PackedHeat } from "@/lib/frente/heatTransport";
import type { HeatmapData } from "@/lib/frente/heatmapTypes";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Suspense } from "react";
import BoardLoading from "./loading";

export const dynamic = "force-dynamic";
export const revalidate = 60;

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "meta" });
  return { title: `Warzone · ${t("title")}` };
}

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

async function fetchInitialHeatmap(coin: FrenteCoin): Promise<PackedHeat | HeatmapData | null> {
  try {
    const packed = await fetchPackedHeat(coin);
    if (packed) return packed;
  } catch {
    /* passa para a reserva local abaixo */
  }
  return fetchHeatmap(coin).catch(() => null);
}

async function HomeWarzone({ initialCoin }: { initialCoin: FrenteCoin }) {
  const [board, candles, heatmap, wire] = await Promise.all([
    getBoardContext(),
    fetchFrenteCandles(initialCoin, "5m", 288).catch(() => []),
    fetchInitialHeatmap(initialCoin),
    fetchWireFeed().catch(() => null),
  ]);

  return (
    <FrenteDesk
      initialCoin={initialCoin}
      initialBoard={board}
      initialCandles={candles}
      initialHeatmap={heatmap}
      initialWire={wire}
    />
  );
}
