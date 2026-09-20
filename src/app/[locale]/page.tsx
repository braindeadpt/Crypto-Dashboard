import { Sala } from "@/components/board/Sala";
import { OnboardingHint } from "@/components/layout/OnboardingHint";
import { getFrontPageData } from "@/lib/data/bundle";
import { fetchBtcEur } from "@/lib/data/coingecko";
import { fetchDerivativesSnapshot } from "@/lib/data/derivatives";
import { fetchEtfSnapshot } from "@/lib/data/etf";
import { readHealth } from "@/lib/data/health";
import { fetchLiquiditySnapshot } from "@/lib/data/liquidity";
import { getConcordancia } from "@/lib/history/concordancia";
import { getHistoryPoints } from "@/lib/history/points";
import { setRequestLocale } from "next-intl/server";
import { Suspense } from "react";
import BoardLoading from "./loading";

export const dynamic = "force-dynamic";
export const revalidate = 60;

export default async function HomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  return (
    <Suspense fallback={<BoardLoading />}>
      <HomeBoard locale={locale} />
    </Suspense>
  );
}

/** Fim-de-semana é normal — a janela honesta são 36h sobre o último ponto
 *  publicado (F2). Fora do componente para não contar como impuro em render. */
async function fetchEtfWithFreshness() {
  try {
    const snap = await fetchEtfSnapshot();
    if (snap == null) return null;
    return {
      snap,
      stale36h: Date.now() - Date.parse(snap.updatedAt) > 36 * 60 * 60_000,
    };
  } catch {
    return null;
  }
}

async function HomeBoard({ locale }: { locale: string }) {
  /* Cada fonte falha em isolamento — o instrumento respectivo mostra
   * state "down" em vez de derrubar a Sala inteira (F2/F0). */
  const [
    data,
    concordancia,
    etf,
    liquidity,
    derivs,
    tvlSeries,
    btcHourly,
    btcEur,
    healthSeed,
  ] = await Promise.all([
    getFrontPageData(),
    getConcordancia().catch(() => null),
    fetchEtfWithFreshness(),
    fetchLiquiditySnapshot().catch(() => null),
    fetchDerivativesSnapshot().catch(() => null),
    getHistoryPoints("tvl").catch(() => ({ points: [], updatedAt: null })),
    getHistoryPoints("price_btc_1h").catch(() => ({
      points: [],
      updatedAt: null,
    })),
    fetchBtcEur().catch(() => null),
    readHealth().catch(() => null),
  ]).catch(() => [null, null, null, null, null, null, null, null, null] as const);

  if (!data) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20 text-center">
        <h1 className="text-display">
          CLAREZA <span className="text-accent">Crypto</span>
        </h1>
        <p className="mt-3 text-muted">
          {locale === "pt"
            ? "Não foi possível obter dados de mercado. Tenta novamente em breve."
            : "Could not fetch market data. Please try again shortly."}
        </p>
      </div>
    );
  }

  return (
    <>
      <OnboardingHint />
      <Sala
        market={data.market}
        regime={data.regime}
        readings={data.readings}
        asOf={data.asOf}
        regimeHistory={data.regimeHistory}
        mapLayers={data.mapLayers}
        concordancia={concordancia}
        defi={data.defi}
        etf={etf?.snap ?? null}
        etfStale={etf?.stale36h ?? false}
        liquidity={liquidity}
        derivs={derivs}
        tvlPoints={tvlSeries.points}
        tvlAt={tvlSeries.updatedAt}
        btcEur={btcEur}
        btcHourly={btcHourly.points.slice(-48)}
        healthSeed={healthSeed}
        seededAt={new Date().toISOString()}
        volRealizedPct={data.volRealizedPct}
      />
    </>
  );
}
