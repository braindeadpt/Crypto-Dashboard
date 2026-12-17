import { FluxosDesk } from "@/components/desk/FluxosDesk";
import { RiverStudy } from "@/components/fluxos/RiverStudy";
import { fetchEtfSnapshot } from "@/lib/data/etf";
import { fetchLiquiditySnapshot } from "@/lib/data/liquidity";
import { recoverDailyOi } from "@/lib/data/binance";
import { getRegimeBundle } from "@/lib/data/bundle";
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
  const today = new Date().toISOString().slice(0, 10);
  const [liquidity, etf, front, multidao, oiPoints, fngSeries] =
    await Promise.all([
      fetchLiquiditySnapshot(),
      fetchEtfSnapshot().catch(() => null),
      getRegimeBundle().catch(() => null),
      getMultidao().catch(() => null),
      getHistoryPoints("oi_btc")
        .catch(() => emptySeries)
        .then(({ points }) => recoverDailyOi(points, today)),
      getHistoryPoints("fear_greed").catch(() => emptySeries),
    ]);

  if (!liquidity) {
    return (
      <div className="mx-auto max-w-3xl section-pad py-16 text-center">
        <RiverStudy />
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
        front?.market && !front.market.stale && front.derivs &&
        front.derivs.updatedAt.slice(0,10) === today && front.market.updatedAt.slice(0,10) === today
          ? {
              ratio: front.caseContext.longShortRatio,
              chgPct: front.market.btc.missingChange24h ? null : front.market.btc.change24h,
              ratioAt: front.derivs.updatedAt,
              priceAt: front.market.updatedAt,
            }
          : null
      }
      readings={front?.readings ?? null}
      volRealizedPct={front?.volRealizedPct ?? null}
      oiPoints={oiPoints}
      fngPoints={fngSeries.points}
      today={today}
    />
  );
}
