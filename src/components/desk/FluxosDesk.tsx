"use client";

import { ExpertiseGate } from "@/components/expertise/ExpertiseGate";
import { Instrumento } from "@/components/instrument/Instrumento";
import { Balanca } from "@/components/fluxos/Balanca";
import { CaudalRiver } from "@/components/fluxos/CaudalRiver";
import { Multidao } from "@/components/desk/Multidao";
import { OndeDoeu } from "@/components/board/OndeDoeu";
import { FrenteTeaser } from "@/components/frente/FrenteTeaser";
import { Sparkline } from "@/components/board/Sparkline";
import { LqFlowsSection } from "@/components/fluxos/LqFlowsSection";
import type { EtfSnapshot } from "@/lib/data/etf";
import type { LiquiditySnapshot } from "@/lib/data/liquidity";
import type { MultidaoData } from "@/lib/history/multidao";
import type { ReadingSet } from "@/lib/reading";
import type { SentimentSnapshot } from "@/lib/types";
import type { SeriesPoint } from "@/lib/stats";
import { useForceLiquidations } from "@/lib/hooks/useForceLiquidations";
import { MotionProvider } from "@/lib/motion/useMotion";
import { deltaClass, formatNumber } from "@/lib/format";
import { useLocale, useTranslations } from "next-intl";

type Props = {
  liquidity: LiquiditySnapshot;
  etf: EtfSnapshot | null;
  sentiment: SentimentSnapshot | null;
  /** Rasto multidão (histórico) + marcador de hoje + leituras do Maestro. */
  multidao: MultidaoData | null;
  crowdToday: { ratio: number | null; chgPct: number | null } | null;
  readings: ReadingSet | null;
  volRealizedPct: number | null;
  /** Série diária de OI BTC (USD) — terceira faixa do caudal (F3). */
  oiPoints: SeriesPoint[];
  /** Série diária Fear & Greed — fita 90d (F3). */
  fngPoints: SeriesPoint[];
};

function fmtDay(t: string) {
  return t.slice(5).split("-").reverse().join("/");
}

/**
 * FLUXOS — sala anexa do caudal (F3, DESENHO-V5 §4).
 * Herói = CaudalRiver de três faixas (ETF BTC+ETH, stablecoins, OI);
 * secundários: Balança, Multidão, OndeDoeu completo, F&G em fita;
 * tabela ETF diária atrás do dial Operador+.
 */
export function FluxosDesk({
  liquidity,
  etf,
  sentiment,
  multidao,
  crowdToday,
  readings,
  volRealizedPct,
  oiPoints,
  fngPoints,
}: Props) {
  const t = useTranslations("fluxos");
  const tf = useTranslations("frente");
  // a classificação chega em inglês da Alternative.me: traduzir (mesmas chaves da Warzone)
  const fngLabel = (c: string | null | undefined) => {
    const k = (c ?? "").toLowerCase().replace(/\s+/g, "");
    if (k === "extremefear") return tf("fngExtremeFear");
    if (k === "fear") return tf("fngFear");
    if (k === "neutral") return tf("fngNeutral");
    if (k === "greed") return tf("fngGreed");
    if (k === "extremegreed") return tf("fngExtremeGreed");
    return c ?? "—";
  };
  const locale = useLocale();
  const fl = locale === "pt" ? ("pt" as const) : ("en" as const);
  const liq = useForceLiquidations();

  // ETF BTC+ETH por dia — o mesmo conceito que a Sala lê (F2b).
  const etfCombined: { t: string; v: number }[] = (() => {
    if (!etf) return [];
    const byDay = new Map<string, number>();
    for (const asset of [etf.btc, etf.eth]) {
      for (const d of asset?.history ?? []) {
        byDay.set(d.date, (byDay.get(d.date) ?? 0) + d.totalUsdM);
      }
    }
    return [...byDay.entries()]
      .map(([t, v]) => ({ t, v }))
      .sort((a, b) => a.t.localeCompare(b.t));
  })();

  // OI diário → variação diária (o sinal é a diferença, não o nível).
  const oiSorted = [...oiPoints].sort((a, b) => a.t.localeCompare(b.t));
  const oiFlows = oiSorted.slice(1).map((p, i) => ({
    t: p.t,
    v: p.v - oiSorted[i]!.v,
  }));

  const lastEtf = etfCombined[etfCombined.length - 1] ?? null;
  // "Agora" = a hora do snapshot — determinístico, nunca Date.now() no render.
  const etfGapDays =
    lastEtf && etf
      ? Math.max(
          0,
          Math.round(
            (Date.parse(etf.ingestedAt) - Date.parse(lastEtf.t)) / 86_400_000,
          ),
        )
      : null;
  const lastOi = oiPoints[oiPoints.length - 1] ?? null;
  const lastStable = liquidity.stables.series[liquidity.stables.series.length - 1] ?? null;

  const laneMeta = (unit: string, day: string | null, extra?: string) => (
    <>
      <span className="block text-[0.6875rem] text-muted">
        {t("laneMeta", {
          unit,
          win: locale === "pt" ? "30 dias" : "30 days",
          day: day ?? "—",
        })}
      </span>
      {extra && <span className="block text-[0.625rem] text-warn">{extra}</span>}
    </>
  );

  const laneInfo = [
    <div key="etf">
      <span className="block font-medium text-ink">{t("caudalLaneEtf")}</span>
      {laneMeta(
        "USD M/dia",
        lastEtf ? fmtDay(lastEtf.t) : null,
        etfGapDays != null && etfGapDays >= 2 ? t("etfWeekend") : undefined,
      )}
    </div>,
    <div key="st">
      <span className="block font-medium text-ink">{t("caudalLaneStables")}</span>
      {laneMeta("USD/dia", lastStable ? fmtDay(lastStable.t) : null)}
    </div>,
    <div key="oi">
      <span className="block font-medium text-ink">{t("laneOi")}</span>
      {laneMeta("USD/dia", lastOi ? fmtDay(lastOi.t) : null)}
    </div>,
  ];

  const stables7d = liquidity.stables.change7dUsd ?? null;
  const oiDeltaUsd =
    liquidity.leverage.oiUsd != null && liquidity.leverage.oiChange24hPct != null
      ? liquidity.leverage.oiUsd * (liquidity.leverage.oiChange24hPct / 100)
      : null;

  const usd = (n: number) =>
    formatNumber(n, fl, { compact: true, currency: "USD", decimals: 1, sign: true });

  const fng = sentiment?.fearGreed ?? null;
  const fngUp =
    fngPoints.length >= 2 &&
    fngPoints[fngPoints.length - 1]!.v >= fngPoints[0]!.v;

  return (
    <MotionProvider readings={readings} realizedVolPct={volRealizedPct}>
      <div className="obs-shell section-pad pb-16 pt-5">
        {/* Herói — o caudal é a sala */}
        <Instrumento
          id="caudal"
          title={t("caudalTitle")}
          asOf={etf?.updatedAt ?? liquidity.ingestedAt}
          state={etf == null ? "down" : "ok"}
          hint={t("caudalHeroHint")}
          className="sala-hero"
          bodyClassName="flex flex-col"
          style={{ viewTransitionName: "sala-caudal" } as React.CSSProperties}
        >
          <CaudalRiver
            etfFlows={etfCombined}
            stableSupply={liquidity.stables.series}
            oiFlows={oiFlows}
            laneInfo={laneInfo}
            fill
            updatedAt={etf?.updatedAt ?? liquidity.ingestedAt}
          />
        </Instrumento>

        {/* Frase de leitura */}
        <p className="px-4 py-4 text-[1.125rem] leading-snug text-ink">
          {t("reading", {
            etf: lastEtf ? usd(lastEtf.v * 1e6) : "—",
            stables: stables7d != null ? usd(stables7d) : "—",
            oi: oiDeltaUsd != null ? usd(oiDeltaUsd) : "—",
          })}
        </p>

        {/* Secundários */}
        <div className="sala sala--anexa">
          <Instrumento
            title={t("balanceTitle")}
            hint={t("balHint")}
            state={etf == null ? "down" : "ok"}
            className="anexa-4 p-4"
          >
            <Balanca
              spotUsdM={liquidity.spot.etfCombined1dUsdM}
              oiDeltaUsd={oiDeltaUsd}
            />
          </Instrumento>

          <Instrumento
            title={t("fngTitle")}
            hint={t("fngHint")}
            source="alternative"
            state={fng == null ? "down" : "ok"}
            className="anexa-4 p-4"
          >
            {fng != null ? (
              <>
                <p className="font-mono text-[2.5rem] leading-none tabular-nums text-ink">
                  {formatNumber(fng.value, fl, { decimals: 0 })}
                </p>
                <p className="mt-1 text-meta text-muted">{fngLabel(fng.classification)}</p>
                <div className="mt-3">
                  {fngPoints.length >= 7 ? (
                    <Sparkline
                      points={fngPoints.map((p) => p.v)}
                      up={fngUp}
                      height={44}
                      className="block w-full"
                    />
                  ) : (
                    <p className="text-meta text-faint">{t("fngShort")}</p>
                  )}
                </div>
              </>
            ) : (
              <p className="text-display leading-none text-faint">—</p>
            )}
          </Instrumento>

          <Instrumento
            title={t("leverageTitle")}
            hint={t("multHint")}
            state={multidao == null ? "short" : "ok"}
            className="anexa-4 p-4"
          >
            <Multidao data={multidao} today={crowdToday} plain />
          </Instrumento>

          <Instrumento
            title={t("dorTitle")}
            hint={t("dorHint")}
            state={liq.connection === "live" ? "live" : "stale"}
            className="anexa-12 p-4"
          >
            <OndeDoeu data={liq} plain />
            <FrenteTeaser />
          </Instrumento>
        </div>

        {/* Reservas nas corretoras e transferências grandes — API paga da liquidate.fun */}
        <LqFlowsSection />

        {/* Tabela ETF — Operador+ */}
        <ExpertiseGate section="derivsTable">
          {etf && (
            <section className="mt-6 px-4">
              <h2 className="font-display text-title text-ink">
                {t("etfTable")}
              </h2>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[520px] border-collapse border-y border-line text-meta">
                  <thead>
                    <tr className="border-b border-line text-left text-meta text-faint">
                      <th className="px-3 py-2 font-medium" title={t("colDate")}>
                        {t("colDateLabel")}
                      </th>
                      <th
                        className="px-3 py-2 text-right font-medium"
                        title={t("colNet")}
                      >
                        BTC
                      </th>
                      <th
                        className="px-3 py-2 text-right font-medium"
                        title={t("colNet")}
                      >
                        ETH
                      </th>
                      <th
                        className="px-3 py-2 text-right font-medium"
                        title={t("colNet")}
                      >
                        BTC+ETH
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {etfCombined
                      .slice(-14)
                      .reverse()
                      .map((d) => {
                        const b = etf.btc.history.find((x) => x.date === d.t);
                        const e = etf.eth.history.find((x) => x.date === d.t);
                        return (
                          <tr key={d.t} className="border-b border-line last:border-0">
                            <td className="px-3 py-2 font-mono text-muted">
                              {b?.dateLabel ?? d.t}
                            </td>
                            <td
                              className={`px-3 py-2 text-right font-mono tabular-nums ${deltaClass(b?.totalUsdM ?? 0)}`}
                            >
                              {b ? usd(b.totalUsdM * 1e6) : "—"}
                            </td>
                            <td
                              className={`px-3 py-2 text-right font-mono tabular-nums ${deltaClass(e?.totalUsdM ?? 0)}`}
                            >
                              {e ? usd(e.totalUsdM * 1e6) : "—"}
                            </td>
                            <td
                              className={`px-3 py-2 text-right font-mono tabular-nums ${deltaClass(d.v)}`}
                            >
                              {usd(d.v * 1e6)}
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </ExpertiseGate>
      </div>
    </MotionProvider>
  );
}
