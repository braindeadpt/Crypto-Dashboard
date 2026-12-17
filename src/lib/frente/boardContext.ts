import { getRegimeBundle } from "@/lib/data/bundle";
import { fetchDerivativesSnapshot } from "@/lib/data/derivatives";
import { fetchEtfSnapshot } from "@/lib/data/etf";
import { etfSessions } from "@/lib/data/flowDays";
import { fetchHlAssetCtx } from "@/lib/data/hyperliquid";
import { buildFrenteSeeds } from "@/lib/frente/seeds";

function etfFreshness(snap: Awaited<ReturnType<typeof fetchEtfSnapshot>>) {
  if (snap == null) return null;
  const { latest, rows } = etfSessions(snap.btc, snap.eth);
  return {
    netM: latest?.v ?? null,
    lastDay: latest?.t ?? null,
    stale: snap.stale,
    sessions: rows.slice(-12).map(({ t, v }) => ({ t, v })),
  };
}

/**
 * Contexto partilhado do quadro da Warzone — sem dados por visitante e sem
 * as camadas pesadas da capa editorial que o cliente nunca consome.
 */
export async function getBoardContext() {
  const [front, hlCtx] = await Promise.all([
    getRegimeBundle().catch(() => null),
    fetchHlAssetCtx("HYPE").catch(() => null),
  ]);

  let derivs = front?.derivs ?? null;
  let etfSnap = front?.etf ?? null;
  if (!front) {
    [derivs, etfSnap] = await Promise.all([
      fetchDerivativesSnapshot().catch(() => null),
      fetchEtfSnapshot().catch(() => null),
    ]);
  }

  const etf = etfFreshness(etfSnap);
  const seeds = buildFrenteSeeds({
    derivs,
    hlCtx,
    market: front?.market ?? null,
  });
  const sentiment = front?.sentiment ?? null;
  const market = front?.market ?? null;

  return {
    seeds,
    context: {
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
      etfSessions: etf?.sessions ?? [],
      etfStale: etf?.stale ?? false,
      sentimentUpdatedAt: sentiment?.updatedAt ?? null,
      sentimentStale: sentiment?.stale ?? false,
      marketUpdatedAt: market?.updatedAt ?? null,
      marketStale: market?.stale ?? false,
    },
    readings: front?.readings ?? null,
    volRealizedPct: front?.volRealizedPct ?? null,
  };
}

export type BoardContext = Awaited<ReturnType<typeof getBoardContext>>;
