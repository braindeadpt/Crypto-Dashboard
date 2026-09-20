import { FluxosDesk } from "@/components/desk/FluxosDesk";
import { fetchEtfSnapshot } from "@/lib/data/etf";
import { fetchLiquiditySnapshot } from "@/lib/data/liquidity";
import { getFrontPageData } from "@/lib/data/bundle";
import { getMultidao } from "@/lib/history/multidao.server";
import { getHistoryPoints } from "@/lib/history/points";
import type { SeriesPoint } from "@/lib/stats";
import { getTranslations, setRequestLocale } from "next-intl/server";

export const dynamic = "force-dynamic";
export const revalidate = 60;

export default async function FluxosPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("fluxos");

  const emptySeries = { points: [] as SeriesPoint[], updatedAt: null };
  const [liquidity, etf, front, multidao, oiSeries, fngSeries] =
    await Promise.all([
      fetchLiquiditySnapshot(),
      fetchEtfSnapshot().catch(() => null),
      getFrontPageData().catch(() => null),
      getMultidao().catch(() => null),
      getHistoryPoints("oi_btc").catch(() => emptySeries),
      getHistoryPoints("fear_greed").catch(() => emptySeries),
    ]);

  if (!liquidity) {
    return (
      <div className="mx-auto max-w-3xl section-pad py-16 text-center">
        <h1 className="font-display text-display">{t("title")}</h1>
        <p className="mt-3 text-muted">{t("empty")}</p>
        <p className="mt-2 text-meta text-faint">{t("emptyHint")}</p>
      </div>
    );
  }

  return (
    <FluxosDesk
      liquidity={liquidity}
      etf={etf}
      sentiment={front?.sentiment ?? null}
      multidao={multidao}
      crowdToday={
        front
          ? {
              ratio: front.caseContext.longShortRatio,
              chgPct: front.market?.btc?.change24h ?? null,
            }
          : null
      }
      readings={front?.readings ?? null}
      volRealizedPct={front?.volRealizedPct ?? null}
      oiPoints={oiSeries.points}
      fngPoints={fngSeries.points}
    />
  );
}
