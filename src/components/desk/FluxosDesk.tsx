"use client";

import { ExpertiseGate } from "@/components/expertise/ExpertiseGate";
import { Instrumento } from "@/components/instrument/Instrumento";
import { Balanca } from "@/components/fluxos/Balanca";
import { FlowSpectrum } from "@/components/fluxos/FlowSpectrum";
import { RiverStudy } from "@/components/fluxos/RiverStudy";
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
import { dailyChanges, dailyPoints, etfSessions, oiCalendarChanges } from "@/lib/data/flowDays";
import { useForceLiquidations } from "@/lib/hooks/useForceLiquidations";
import { MotionProvider } from "@/lib/motion/useMotion";
import { deltaClass, formatNumber, formatPct } from "@/lib/format";
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";

type Props = {
  liquidity: LiquiditySnapshot;
  etf: EtfSnapshot | null;
  sentiment: SentimentSnapshot | null;
  /** Rasto multidão (histórico) + marcador de hoje + leituras do Maestro. */
  multidao: MultidaoData | null;
  crowdToday: { ratio: number | null; chgPct: number | null; ratioAt: string; priceAt: string } | null;
  readings: ReadingSet | null;
  volRealizedPct: number | null;
  /** Série diária de OI BTC (USD) — terceira faixa do caudal (F3). */
  oiPoints: SeriesPoint[];
  /** Série diária Fear & Greed — fita 90d (F3). */
  fngPoints: SeriesPoint[];
  /** Dia civil UTC do servidor — fim fixo da janela de 30 dias. */
  today: string;
};

function fmtDay(t: string, locale: string) {
  const ms = Date.parse(t);
  if (!Number.isFinite(ms)) return t;
  return new Intl.DateTimeFormat(locale === "pt" ? "pt-PT" : "en-GB", {
    day: "2-digit",
    month: "2-digit",
    timeZone: "UTC",
  }).format(new Date(ms));
}

const DAY_MS = 86_400_000;

/**
 * Fluxos: três séries diárias com um cursor comum;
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
  today,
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
  const connection = useTranslations("ondeDoeu.conn");

  // ETF BTC+ETH só conta nas sessões com as duas pernas; OI é diferença de níveis.
  const { rows, points: etfCombined, latest: lastEtf } = etfSessions(etf?.btc, etf?.eth);
  const oiFlows = oiCalendarChanges(oiPoints);
  const stableFlows = dailyChanges(liquidity.stables.series);
  const lastOi = oiFlows.at(-1);
  const lastStable = stableFlows.at(-1);
  const matchedOi = oiFlows.find((p) => p.t === lastEtf?.t)?.v ?? null;

  const late = (day?: string | null) =>
    !!day && Date.parse(today) - Date.parse(day) > DAY_MS;
  const windowStart = new Date(Date.parse(today) - 29 * DAY_MS).toISOString().slice(0, 10);
  const inWindow = (day: string) => day >= windowStart && day <= today;
  const hasWindowGap = (points: readonly SeriesPoint[]) => {
    const days = dailyPoints(points).filter((p) => inWindow(p.t));
    return days.some((p, i) => i > 0 && Date.parse(p.t) - Date.parse(days[i - 1]!.t) > DAY_MS);
  };
  const oiCalendarPoints = dailyPoints(oiPoints).map((p) => ({
    t: new Date(Date.parse(p.t) - DAY_MS).toISOString().slice(0, 10),
    v: p.v,
  }));
  const stableGap = hasWindowGap(liquidity.stables.series);
  const crowdLate = late(multidao?.days.at(-1)?.t);
  const stamp = (iso: string) => new Date(iso).toLocaleString(fl === "pt" ? "pt-PT" : "en-GB", {
    day:"2-digit", month:"2-digit", hour:"2-digit", minute:"2-digit", timeZone:"Europe/Lisbon",
  });
  const oiGap = hasWindowGap(oiCalendarPoints);
  const warnings = (...items: Array<string | false | null | undefined>) => {
    const text = items.filter((x): x is string => typeof x === "string").join(" · ");
    return text || undefined;
  };
  const dayOrUnavailable = (day?: string | null) => (day ? fmtDay(day, locale) : t("laneUnavailable"));

  const etfExtra = warnings(
    !lastEtf && t("etfMissing"),
    lastEtf?.v == null && lastEtf && t("etfPartial"),
    etf?.stale && t("laneDelayed"),
  );
  const stableExtra = warnings(
    (liquidity.stale || late(lastStable?.t)) && t("laneDelayed"),
    stableGap && t("laneGaps"),
  );
  const oiExtra = warnings(
    late(lastOi?.t) && t("laneDelayed"),
    oiGap && t("laneGaps"),
  );

  const [day, setDay] = useState<number | null>(null);
  const selectedDay = day == null ? null : new Date(Date.parse(windowStart) + day * DAY_MS).toISOString().slice(0, 10);
  const lanes = [
    { label: t("caudalLaneEtf"), source: "Farside", points: etfCombined, last: lastEtf, warning: etfExtra, factor: 1e6 },
    { label: t("caudalLaneStables"), source: "DefiLlama", points: stableFlows, last: lastStable, warning: stableExtra, factor: 1 },
    { label: t("laneOi"), source: "Binance", points: oiFlows, last: lastOi, warning: oiExtra, factor: 1 },
  ];
  const selectedEtf = selectedDay ? rows.find((r) => r.t === selectedDay) : lastEtf;

  const usd = (n: number) => formatNumber(n, fl, { compact: true, currency: "USD", decimals: 1, sign: true });
  const fng = sentiment && Date.parse(sentiment.fearGreed.timestamp) > 0 ? sentiment.fearGreed : null;
  const funding = sentiment && Date.parse(sentiment.updatedAt) > 0 && Number.isFinite(sentiment.funding?.rate) &&
    (liquidity.leverage.fundingBtc == null || Date.parse(sentiment.updatedAt) > Date.parse(liquidity.ingestedAt))
    ? { rate: sentiment.funding.rate, at: sentiment.updatedAt, stale: sentiment.stale }
    : { rate: liquidity.leverage.fundingBtc, at: liquidity.ingestedAt, stale: liquidity.stale };
  const fngUp =
    fngPoints.length >= 2 &&
    fngPoints[fngPoints.length - 1]!.v >= fngPoints[0]!.v;
  const canBalance = lastEtf?.v != null && matchedOi != null && !etf?.stale;
  const balanceDay = canBalance ? lastEtf?.t ?? null : null;
  const flowClass = (v: number | null) => (v == null || v === 0 ? "text-muted" : deltaClass(v));

  return (
    <MotionProvider readings={readings} realizedVolPct={volRealizedPct}>
      <div className="obs-shell section-pad desk-flows pb-16 pt-5">
        <RiverStudy embedded />
        <section className="spectrum" id="caudal">
          <h2>{t("dailyTitle")}</h2>
          <p>{t("scaleGuide")}</p>
          <div className="desk-scrub">
          <output data-testid="flow-date">{selectedDay ? `${fmtDay(selectedDay, locale)} UTC` : t("window30")}</output>
          <span>{t("readBars")}</span>
          <button data-testid="flow-latest" aria-pressed={day == null} onClick={() => setDay(null)}>{t("latestEach")}</button>
          </div>
          {lanes.map(({ label, source, points, last, warning, factor }, i) => {
            const reading = selectedDay ? points.find((p) => p.t === selectedDay) : last;
            const v = reading?.v == null ? null : reading.v * factor;
            return <div key={source} className="spectrum-row">
              <div className="desk-lane">
                <h3>{label}</h3>
                <b className={flowClass(v)}>{v == null ? "—" : <>
                  {v !== 0 && <i>{v > 0 ? "▲" : "▼"}</i>}
                  {formatNumber(Math.abs(v), fl, { currency: "USD", compact: true, decimals: 1 })}
                </>}</b>
                <small>{source} · {dayOrUnavailable(selectedDay ?? last?.t)} {v == null && t("laneUnavailable")}</small>
                <small>{t("coverage", {n:points.filter(p => inWindow(p.t)).length})}</small>
                {warning && <small className="text-warn">{warning}</small>}
                {i === 0 && <div className="spectrum-split">
                  <span>BTC {selectedEtf?.btcM == null ? "—" : usd(selectedEtf.btcM * 1e6)}</span>
                  <span>ETH {selectedEtf?.ethM == null ? "—" : usd(selectedEtf.ethM * 1e6)}</span>
                </div>}
              </div>
              {points.some(p => inWindow(p.t)) ? <FlowSpectrum points={points} end={today} index={day} onSelect={setDay}
                label={label} primary={!i} date={selectedDay} latest={last?.t} /> : <p>{t("noSeries")}</p>}
              <p className="lane-note">{t((["etfMeaning","stableMeaning","oiMeaning"] as const)[i])}</p>
            </div>;
          })}
        </section>

        {/* Tabela ETF — Operador+ */}
        <ExpertiseGate section="derivsTable">
          {etf && (
            <details className="flow-table">
              <summary>{t("etfTable")} · Farside</summary>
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
                    {rows
                      .slice(-14)
                      .reverse()
                      .map((d) => (
                        <tr key={d.t} className="border-b border-line last:border-0">
                          <td className="px-3 py-2 font-mono text-muted">
                            {fmtDay(d.t, locale)}
                          </td>
                          <td
                            className={`px-3 py-2 text-right font-mono tabular-nums ${flowClass(d.btcM)}`}
                          >
                            {d.btcM != null ? usd(d.btcM * 1e6) : "—"}
                          </td>
                          <td
                            className={`px-3 py-2 text-right font-mono tabular-nums ${flowClass(d.ethM)}`}
                          >
                            {d.ethM != null ? usd(d.ethM * 1e6) : "—"}
                          </td>
                          <td
                            className={`px-3 py-2 text-right font-mono tabular-nums ${flowClass(d.v)}`}
                          >
                            {d.v != null ? usd(d.v * 1e6) : "—"}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </details>
          )}
        </ExpertiseGate>
        <section id="positions" className="flow-group">
          <h2>{t("positions")}</h2>
          <div className="flow-context">
          <div>
          <div className="flow-rate"><span>{t("fundingBtc")}</span>
            <b>{funding.rate == null ? "—" : formatPct(funding.rate * 100, 4, fl)}</b>
            <small>Binance · {new Date(funding.at).toLocaleString(fl === "pt" ? "pt-PT" : "en-GB", {
              day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Lisbon",
            })} {funding.stale && t("laneDelayed")}</small>
          </div>
          {canBalance && lastEtf?.v != null && matchedOi != null && <Instrumento
            title={t("balanceTitle")}
            hint={t("balHint")}
            state="ok"
            reading={
              canBalance && balanceDay
                ? t("balanceSession", { day: fmtDay(balanceDay, locale) })
                : undefined
            }
            className="p-4"
          >
            <Balanca spotUsdM={lastEtf.v} oiDeltaUsd={matchedOi} />
          </Instrumento>}

          <Instrumento
            title={t("fngTitle")}
            hint={t("fngHint")}
            source="alternative"
            state={fng == null ? "down" : sentiment?.stale ? "stale" : "ok"}
            className="p-4"
          >
            {fng != null ? (
              <>
                <p className="font-mono text-[2.5rem] leading-none tabular-nums text-ink">
                  {formatNumber(fng.value, fl, { decimals: 0 })}
                </p>
                <p className="mt-1 text-meta text-muted">{fngLabel(fng.classification)}</p>
                <small>Alternative.me · {fmtDay(fng.timestamp, locale)} {sentiment?.stale && t("laneDelayed")}</small>
                <div className="mt-3">
                  {fngPoints.length >= 7 ? (
                    <Sparkline
                      points={fngPoints.map((p) => p.v)}
                      up={fngUp}
                      height={88}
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
          </div>

          <Instrumento
            title={t("leverageTitle")}
            hint={t("multHint")}
            state={multidao == null ? "short" : crowdLate ? "stale" : "ok"}
            className="p-4"
          >
            <Multidao data={multidao} today={crowdToday} plain />
            {multidao?.days.length ? <small className="block">{fmtDay(multidao.days[0].t,locale)} – {fmtDay(multidao.days.at(-1)!.t,locale)} {crowdLate && t("laneDelayed")}</small> : null}
            {crowdToday?.ratio != null && crowdToday.chgPct != null && <small className="block">Binance · {stamp(crowdToday.ratioAt)} / CoinGecko · {stamp(crowdToday.priceAt)}</small>}
          </Instrumento>
          </div>

          <Instrumento
            title={t("dorTitle")}
            hint={t("dorHint")}
            state={liq.connection === "live" ? "live" : "stale"}
            className="p-4"
          >
            <p className="flow-source">Binance · {connection(liq.connection)} · {t("observed")}{liq.lastEventAt && ` · ${new Date(liq.lastEventAt).toLocaleTimeString(locale,{timeZone:"Europe/Lisbon"})}`}</p>
            <OndeDoeu data={liq} plain />
            <FrenteTeaser />
          </Instrumento>
        </section>

        {/* Reservas nas corretoras e transferências grandes — API paga da liquidate.fun */}
        <section className="flow-group" id="reserves">
          <h2>{t("reserves")}</h2>
          <LqFlowsSection />
        </section>


      </div>
    </MotionProvider>
  );
}
