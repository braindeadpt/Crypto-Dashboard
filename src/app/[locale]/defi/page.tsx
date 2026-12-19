import { DefiDesk } from "@/components/desk/DefiDesk";
import { fetchDefiSnapshot } from "@/lib/data/defillama";
import { fetchTopYieldPools } from "@/lib/data/yields";
import { getRegimeBundle } from "@/lib/data/bundle";
import { getHistoryPoints } from "@/lib/history/points";
import { MotionProvider } from "@/lib/motion/useMotion";
import { getTranslations, setRequestLocale } from "next-intl/server";

export const dynamic = "force-dynamic";
export const revalidate = 60;

export default async function DefiPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("defi");

  const [defi, yields, regimeBundle, tvlSeries] = await Promise.all([
    fetchDefiSnapshot().catch(() => null),
    fetchTopYieldPools(80).catch(() => null),
    getRegimeBundle().catch(() => null),
    getHistoryPoints("tvl").catch(() => ({ points: [], updatedAt: null })),
  ]);

  if (!defi) {
    return (
      <div className="mx-auto max-w-3xl section-pad py-16 text-center">
        <h1 className="font-display text-display">{t("title")}</h1>
        <p className="mt-3 text-muted">{t("empty")}</p>
      </div>
    );
  }

  return (
    <MotionProvider
      readings={regimeBundle?.readings ?? null}
      realizedVolPct={regimeBundle?.volRealizedPct ?? null}
    >
      <DefiDesk
        data={defi}
        yields={yields?.pools ?? []}
        yieldsAt={yields?.updatedAt ?? null}
        yieldsStale={yields?.stale ?? true}
        tvlPoints={tvlSeries.points}
        tvlAt={tvlSeries.updatedAt}
      />
    </MotionProvider>
  );
}
