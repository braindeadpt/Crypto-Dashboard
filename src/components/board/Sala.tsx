"use client";

import { CorrenteViva } from "@/components/board/CorrenteViva";
import { HeadlineClaims } from "@/components/board/HeadlineClaims";
import { MarketMap } from "@/components/board/MarketMap";
import { RegimeDial } from "@/components/board/RegimeDial";
import { FitaRegime } from "@/components/board/FitaRegime";
import { OndeDoeu } from "@/components/board/OndeDoeu";
import { Concordancia } from "@/components/board/Concordancia";
import { StatusLine } from "@/components/board/StatusLine";
import { CaudalRiver } from "@/components/fluxos/CaudalRiver";
import { TvlChart } from "@/components/defi/TvlChart";
import { PegWatch } from "@/components/defi/PegWatch";
import { Glyph, type GlyphName } from "@/components/brand/Glyph";
import { Instrumento } from "@/components/instrument/Instrumento";
import { AnimatedNumber } from "@/components/board/AnimatedNumber";
import { useExpertise } from "@/components/expertise/ExpertiseProvider";
import { useHistoryContexts } from "@/components/history/MetricHistoryHint";
import { MotionProvider } from "@/lib/motion/useMotion";
import { Link } from "@/i18n/navigation";
import { useLiveTicker } from "@/lib/hooks/useLiveTicker";
import { useForceLiquidations } from "@/lib/hooks/useForceLiquidations";
import { useRefreshOnReturn } from "@/lib/hooks/useRefreshOnReturn";
import { cn, formatNumber, formatPct } from "@/lib/format";
import { computeBreadthPct } from "@/lib/regime/engine";
import { READING_METHOD_ANCHOR, type ReadingSet } from "@/lib/reading";
import type { MapLayers } from "@/lib/data/mapLayers";
import type { DerivativesSnapshot } from "@/lib/data/derivatives";
import type { EtfSnapshot } from "@/lib/data/etf";
import type { HealthFile } from "@/lib/data/health";
import type { LiquiditySnapshot } from "@/lib/data/liquidity";
import type { Concordancia as ConcordanciaData } from "@/lib/history/concordancia";
import type { RegimeDay } from "@/lib/regime/history";
import type { MarketSnapshot, DefiSnapshot, RegimeResult } from "@/lib/types";
import type { SeriesPoint } from "@/lib/stats";
import { useLocale, useTranslations } from "next-intl";
import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";

const TWO_MIN_MS = 2 * 60_000;

type Props = {
  market: MarketSnapshot;
  regime: RegimeResult;
  readings: ReadingSet;
  asOf: string | null;
  regimeHistory: { days: RegimeDay[]; updatedAt: string | null };
  mapLayers: MapLayers | null;
  concordancia: ConcordanciaData | null;
  defi: DefiSnapshot | null;
  etf: EtfSnapshot | null;
  /** Computado no servidor — etf.updatedAt com mais de 36h. */
  etfStale: boolean;
  liquidity: LiquiditySnapshot | null;
  derivs: DerivativesSnapshot | null;
  tvlPoints: SeriesPoint[];
  tvlAt: string | null;
  btcEur: { eur: number; updatedAt: string } | null;
  /** Série horária BTC (~48h, history.json) — semente real da Corrente. */
  btcHourly: SeriesPoint[];
  healthSeed: HealthFile | null;
  /** ISO do render SSR — referência do StatusLine para classificar o seed. */
  seededAt: string;
  volRealizedPct: number | null;
};

/** Ordem de entrada coreografada (--i) = importância. */
const ORDER = ["btc", "mapa", "regime", "caudal", "alav", "defi", "obs", "status"] as const;

function cell(area: (typeof ORDER)[number]): CSSProperties {
  return {
    gridArea: area,
    viewTransitionName: `sala-${area}`,
    "--i": ORDER.indexOf(area),
  } as CSSProperties;
}

export function Sala({
  market,
  regime,
  readings,
  asOf,
  regimeHistory,
  mapLayers,
  concordancia,
  defi,
  etf,
  etfStale,
  liquidity,
  derivs,
  tvlPoints,
  tvlAt,
  btcEur,
  btcHourly,
  healthSeed,
  seededAt,
  volRealizedPct,
}: Props) {
  const t = useTranslations("sala");
  const tm = useTranslations("marketMap");
  const ti = useTranslations("instrumento");
  const tp = useTranslations("pulso");
  const locale = useLocale();
  const isPt = locale === "pt" ? ("pt" as const) : ("en" as const);
  const { level } = useExpertise();
  const hist = useHistoryContexts();
  useRefreshOnReturn();

  const sol = market.top.find((a) => a.id === "solana");
  const live = useLiveTicker({
    BTCUSDT: { price: market.btc.price, change24h: market.btc.change24h },
    ETHUSDT: { price: market.eth.price, change24h: market.eth.change24h },
    ...(sol ? { SOLUSDT: { price: sol.price, change24h: sol.change24h } } : {}),
  });
  const liq = useForceLiquidations();

  /* Entrada coreografada — uma vez por sessão, sinalizada pelo bootstrap.
     Atributo posto no DOM no layout-effect (antes do paint), sem estado. */
  const salaRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = salaRef.current;
    if (el && document.documentElement.classList.contains("enter-pending")) {
      el.dataset.entry = "1";
    }
  }, []);

  const [mapLayer, setMapLayer] = useState<"price" | "funding" | "volume" | "sector">("price");
  const [mapWin, setMapWin] = useState<"1h" | "24h" | "7d">("24h");
  /* <900px o top-40 fica ilegível — corta ao top-20 (F2b). */
  const [narrow, setNarrow] = useState(false);
  useLayoutEffect(() => {
    const mq = window.matchMedia("(max-width: 899px)");
    const sync = () => setNarrow(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  const rf = level === "citizen"; // Essencial — leitura primeiro
  const analyst = level === "analyst";

  const btcPx = live.quotes.BTCUSDT?.price ?? market.btc.price;
  const btcChg = live.quotes.BTCUSDT?.change24h ?? market.btc.change24h;
  const wsLive = live.connection === "live";

  /* Dias consecutivos no regime actual — o mesmo cálculo do FitaRegime. */
  const days = regimeHistory.days;
  const last = days[days.length - 1];
  let regimeDays = 0;
  if (last) {
    regimeDays = 1;
    for (let i = days.length - 2; i >= 0; i--) {
      if (days[i]!.posture !== last.posture) break;
      regimeDays++;
    }
  }

  /* Caudal — soma diária dos ETF spot (BTC+ETH+SOL) e delta de stables.
     O número do reading é o MESMO campo das leituras: BTC+ETH do último
     dia (etfCombinedUsdM no bundle) — declarado com activo e dia (F2b). */
  const etfDaily = new Map<string, number>();
  for (const flows of [etf?.btc, etf?.eth]) {
    for (const d of flows?.history ?? []) {
      etfDaily.set(d.date, (etfDaily.get(d.date) ?? 0) + d.totalUsdM);
    }
  }
  const etfFlows = [...etfDaily.entries()]
    .map(([t, v]) => ({ t, v }))
    .sort((a, b) => a.t.localeCompare(b.t));
  const btcFlowM = etf?.btc?.latest?.totalUsdM ?? null;
  const ethFlowM = etf?.eth?.latest?.totalUsdM ?? null;
  const etfCombinedUsdM =
    btcFlowM == null && ethFlowM == null ? null : (btcFlowM ?? 0) + (ethFlowM ?? 0);
  const etfLastDay = etf?.btc?.latest?.date ?? etf?.eth?.latest?.date ?? null;
  const stables7dUsd = liquidity?.stables.change7dUsd ?? null;

  /* "17 Set" / "Sep 17" — dia+mês em Lisboa, sem ano. */
  const dayMonth = (iso: string) => {
    const parts = new Intl.DateTimeFormat(isPt === "pt" ? "pt-PT" : "en-US", {
      day: "numeric",
      month: "short",
      timeZone: "Europe/Lisbon",
    }).formatToParts(new Date(iso));
    const d = parts.find((p) => p.type === "day")?.value ?? "";
    const m = (parts.find((p) => p.type === "month")?.value ?? "").replace(
      /\./g,
      "",
    );
    return isPt === "pt"
      ? `${d} ${m.charAt(0).toUpperCase()}${m.slice(1)}`
      : `${m} ${d}`;
  };

  const lev = liquidity?.leverage;
  const oiUsd = derivs?.btc.openInterestUsd ?? lev?.oiUsd ?? null;
  const fundingPct =
    derivs?.btc.fundingRate != null
      ? derivs.btc.fundingRate * 100
      : lev?.fundingBps != null
        ? lev.fundingBps / 100
        : null;
  const lsRatio = derivs?.btc.longShortRatio ?? lev?.longShortRatio ?? null;

  /* pegWatch filtra a |desvio| ≥0,15% — num dia de pegs calmos vem vazio
     e a célula mostrava "—" (parecia down). Fallback honesto: as top
     stablecoins, que mostram o peg estável (F2c). */
  const pegs = defi?.pegWatch?.length
    ? defi.pegWatch
    : (defi?.stablecoins ?? []);
  const pegsOut = pegs.filter(
    (s) => s.pegDeviation != null && Math.abs(s.pegDeviation) > 0.5,
  ).length;

  /* EUR micro-timestamp — só se divergir >2min do seed USD. */
  const eurTs =
    btcEur &&
    (!market.updatedAt ||
      Math.abs(Date.parse(btcEur.updatedAt) - Date.parse(market.updatedAt)) >
        TWO_MIN_MS)
      ? new Intl.DateTimeFormat(isPt === "pt" ? "pt-PT" : "en-GB", {
          hour: "2-digit",
          minute: "2-digit",
          timeZone: "Europe/Lisbon",
        }).format(new Date(btcEur.updatedAt))
      : null;

  const micro = (id: string) => {
    const ctx = hist[id as keyof typeof hist];
    if (!analyst || ctx?.percentil == null) return null;
    return (
      <span className="font-mono text-[0.625rem] text-faint">
        {" "}P{Math.round(ctx.percentil)}, n={ctx.diasDeAmostra}
      </span>
    );
  };

  /* O que observar — a 3.ª leitura é o sinal mais forte EXCLUINDO o ETF,
     que já tem número próprio no caudal (F2b — o mesmo conceito lê o
     mesmo campo e vive uma só vez no ecrã). */
  const topNonEtf = [
    ...readings.risk.contributors,
    ...readings.money.contributors,
    ...readings.direction.contributors,
  ]
    .filter((c) => c.id !== "etf" && c.detailPt)
    .sort((a, b) => Math.abs(b.points) - Math.abs(a.points))[0];
  const watchText = topNonEtf
    ? `${isPt === "pt" ? topNonEtf.labelPt : topNonEtf.labelEn}: ${
        isPt === "pt" ? topNonEtf.detailPt : topNonEtf.detailEn
      }`
    : isPt === "pt"
      ? readings.watchPt
      : readings.watchEn;

  /* Alavancagem — frase construída no cliente a partir dos números,
     sempre no locale activo (F2c; o reading do snapshot é EN-formatado). */
  const oiDelta = derivs?.btc.oiChange24hPct ?? lev?.oiChange24hPct ?? null;
  const levSentence = (() => {
    const parts: string[] = [];
    if (fundingPct != null)
      parts.push(
        t("alavFunding", { f: formatPct(fundingPct, 4, isPt) }),
      );
    if (oiDelta != null)
      parts.push(
        t("alavOi", { d: formatPct(oiDelta, 1, isPt) }),
      );
    if (lsRatio != null)
      parts.push(
        t("alavLs", { r: formatNumber(lsRatio, isPt, { decimals: 2 }) }),
      );
    return parts.length ? parts.join("; ") : null;
  })();

  /* Reading do btc — a variação em palavras + percentil real (MetricContext). */
  const btcCtx = hist.price_btc;
  const btcReadingBase = t(btcChg >= 0 ? "btcMoveUp" : "btcMoveDown", {
    pct: formatNumber(Math.abs(btcChg), isPt, { decimals: 2 }),
  });
  const btcReading =
    btcCtx?.percentil != null && btcCtx.diasDeAmostra != null
      ? t("btcMovePct", {
          base: btcReadingBase,
          p: Math.round(btcCtx.percentil),
          n: btcCtx.diasDeAmostra,
        })
      : btcReadingBase;

  const obsReadings = [
    { id: "risk" as const, r: readings.risk },
    { id: "money" as const, r: readings.money },
    { id: "direction" as const, r: readings.direction },
  ];

  return (
    <MotionProvider readings={readings} realizedVolPct={volRealizedPct}>
      <div ref={salaRef} className="sala sala--home">
        {/* 1 · BTC — a corrente viva é o fundo da célula */}
        <Instrumento
          id="btc"
          title={t("btc")}
          source="coingecko"
          asOf={market.updatedAt}
          state={wsLive ? "live" : "ok"}
          readingFirst={rf}
          reading={btcReading}
          style={cell("btc")}
          className="relative overflow-hidden p-3"
        >
          <div className="absolute inset-0">
            <CorrenteViva live={live} fill seedPoints={btcHourly} />
          </div>
          <div className="relative flex h-full flex-col justify-between">
            <HeadlineClaims
              readings={readings}
              maxClaims={2}
              className="max-w-[34ch] text-left text-[1.125rem] font-medium leading-snug [font-variation-settings:'wdth'_90]"
            />
            <div>
              <p className="text-colossal">
                <span className="breathe num font-semibold text-ink">
                  {btcEur != null
                    ? formatNumber(btcEur.eur, isPt, {
                        currency: "EUR",
                        decimals: 0,
                      })
                    : "—"}
                </span>
              </p>
              <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="num text-2xl font-medium text-muted">
                  <AnimatedNumber
                    value={btcPx}
                    format={(n) =>
                      formatNumber(n, isPt, { currency: "USD", decimals: 0 })
                    }
                  />
                </span>
                <span
                  className={cn(
                    "num inline-flex items-center gap-1 text-[0.9375rem]",
                    btcChg >= 0 ? "delta-up" : "delta-down",
                  )}
                >
                  <Glyph name={btcChg >= 0 ? "up" : "down"} size={12} />
                  {formatPct(btcChg, 2, isPt === "pt" ? "pt" : "en")}
                </span>
                <span className={`chip chip-${regime.posture} inline-flex items-center gap-1`}>
                  <Glyph name={regime.posture as GlyphName} size={12} />
                  {tp(`posture.${regime.posture}`)}
                </span>
                {eurTs && (
                  <span className="font-mono text-[0.625rem] text-faint">
                    EUR {eurTs}
                  </span>
                )}
              </p>
            </div>
          </div>
        </Instrumento>

        {/* 2 · Mapa */}
        <Instrumento
          id="mapa"
          title={t("mapa")}
          asOf={market.updatedAt}
          source="coingecko"
          state={market.stale ? "stale" : "ok"}
          readingFirst={rf}
          reading={
            computeBreadthPct(market.top) != null
              ? t("mapaBreadth", {
                  pct: formatNumber(computeBreadthPct(market.top)!, isPt, { decimals: 0 }),
                })
              : t("mapaDominance", {
                  pct: formatNumber(market.global.btcDominance, isPt, { decimals: 1 }),
                })
          }
          style={cell("mapa")}
          className="p-3"
          actions={
            <span className="flex items-center gap-1">
              {mapLayers && (
                <span
                  className="flex overflow-hidden rounded-[2px] border border-line"
                  role="group"
                  aria-label={tm("layerAria")}
                  title={tm("hint")}
                >
                  {(["price", "funding", "volume", "sector"] as const).map((l) => (
                    <button
                      key={l}
                      type="button"
                      onClick={() => setMapLayer(l)}
                      aria-pressed={mapLayer === l}
                      className={cn(
                        "px-1.5 py-0.5 font-mono text-[10px] transition",
                        mapLayer === l
                          ? "bg-accent text-bg"
                          : "bg-surface text-faint hover:text-ink",
                      )}
                    >
                      {tm(`layer.${l}`)}
                    </button>
                  ))}
                </span>
              )}
              {mapLayer === "price" && (
                <span
                  className="flex overflow-hidden rounded-[2px] border border-line"
                  role="group"
                  aria-label={tm("windowAria")}
                >
                  {(["1h", "24h", "7d"] as const).map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => setMapWin(w)}
                      aria-pressed={mapWin === w}
                      className={cn(
                        "px-1.5 py-0.5 font-mono text-[10px] transition",
                        mapWin === w
                          ? "bg-accent text-bg"
                          : "bg-surface text-faint hover:text-ink",
                      )}
                    >
                      {w}
                    </button>
                  ))}
                </span>
              )}
            </span>
          }
        >
          <MarketMap
            assets={market.top}
            layers={mapLayers}
            fill
            hideControls
            showTitle={false}
            layer={mapLayer}
            win={mapWin}
            onLayerChange={setMapLayer}
            onWinChange={setMapWin}
            limit={narrow ? 20 : 40}
            liveTicks={Object.fromEntries(
              Object.entries(live.quotes).map(([k, q]) => [
                k,
                { price: q!.price, lastUpdate: q!.lastUpdate },
              ]),
            )}
          />
        </Instrumento>

        {/* 3 · Regime */}
        <Instrumento
          id="regime"
          title={t("regime")}
          asOf={asOf}
          source="coingecko"
          state="ok"
          readingFirst={rf}
          reading={t("regimeDays", { n: regimeDays })}
          style={cell("regime")}
          className="p-3"
        >
          <div className="flex h-full min-h-0 flex-col">
            <div className="flex min-h-0 flex-1 items-center">
              <RegimeDial
                score={regime.score}
                posture={regime.posture}
                className="mx-auto"
              />
            </div>
            <FitaRegime days={days} bare />
          </div>
        </Instrumento>

        {/* 4 · Caudal */}
        <Instrumento
          id="caudal"
          title={t("caudal")}
          asOf={etf?.updatedAt ?? null}
          source="farside"
          state={etf == null ? "down" : etfStale ? "stale" : "ok"}
          readingFirst={rf}
          reading={
            <>
              {t("caudalReading", {
                etf:
                  etfCombinedUsdM != null
                    ? formatNumber(etfCombinedUsdM * 1e6, isPt, {
                        compact: true,
                        currency: "USD",
                        sign: true,
                        decimals: 1,
                      })
                    : "—",
                date: etfLastDay ? dayMonth(etfLastDay) : "—",
                stables:
                  stables7dUsd != null
                    ? formatNumber(stables7dUsd, isPt, {
                        compact: true,
                        currency: "USD",
                        decimals: 1,
                        sign: true,
                      })
                    : "—",
              })}
              {etfStale && etfLastDay && (
                <span className="text-[var(--stale)]">
                  {" — "}
                  {t("caudalStale", { date: dayMonth(etfLastDay) })}
                </span>
              )}
            </>
          }
          style={cell("caudal")}
          className="p-3"
        >
          <CaudalRiver
            etfFlows={etfFlows}
            stableSupply={liquidity?.stables.series ?? []}
            updatedAt={etf?.updatedAt ?? null}
            compact
          />
        </Instrumento>

        {/* 5 · Alavancagem */}
        <Instrumento
          id="alav"
          title={t("alav")}
          asOf={derivs?.updatedAt ?? liquidity?.ingestedAt ?? null}
          source="binance_rest"
          state={liq.connection === "live" ? "live" : "ok"}
          readingFirst={rf}
          reading={levSentence}
          style={cell("alav")}
          className="p-3"
        >
          <div className="flex h-full min-h-0 flex-col">
            <dl className="grid grid-cols-[repeat(3,minmax(0,1fr))] gap-2">
              <div className="min-w-0">
                <dd
                  data-lev-num
                  className="num min-w-0 overflow-hidden text-[clamp(20px,1.6vw,28px)] font-medium leading-none text-ink [font-variation-settings:'wdth'_75] [text-overflow:clip]"
                >
                  <AnimatedNumber
                    value={oiUsd}
                    format={(n) => formatNumber(n, isPt, { compact: true, currency: "USD", decimals: 1 })}
                  />
                  {micro("oi_btc")}
                </dd>
                <dt className="mt-1 font-mono text-[0.6875rem] text-faint">
                  {t("oi")}
                </dt>
              </div>
              <div className="min-w-0">
                <dd
                  data-lev-num
                  className="num min-w-0 overflow-hidden text-[clamp(20px,1.6vw,28px)] font-medium leading-none text-ink [font-variation-settings:'wdth'_75] [text-overflow:clip]"
                >
                  {fundingPct != null
                    ? formatPct(fundingPct, 3, isPt === "pt" ? "pt" : "en")
                    : "—"}
                  {micro("funding_btc")}
                </dd>
                <dt className="mt-1 font-mono text-[0.6875rem] text-faint">
                  {t("funding")}
                </dt>
              </div>
              <div className="min-w-0">
                <dd
                  data-lev-num
                  className="num min-w-0 overflow-hidden text-[clamp(20px,1.6vw,28px)] font-medium leading-none text-ink [font-variation-settings:'wdth'_75] [text-overflow:clip]"
                >
                  {lsRatio != null
                    ? formatNumber(lsRatio, isPt, { decimals: 2 })
                    : "—"}
                  {micro("ls_btc")}
                </dd>
                <dt className="mt-1 font-mono text-[0.6875rem] text-faint">
                  {t("ls")}
                </dt>
              </div>
            </dl>
            <div className="mt-2 min-h-0 min-w-0 flex-1">
              {liq.connection === "live" ? (
                liq.events.length > 0 ? (
                  <OndeDoeu data={liq} compact />
                ) : (
                  <p className="text-meta text-faint">{t("noLiq")}</p>
                )
              ) : (
                <p className="text-display leading-none text-faint">—</p>
              )}
            </div>
          </div>
        </Instrumento>

        {/* 6 · DeFi */}
        <Instrumento
          id="defi"
          title="DeFi"
          asOf={defi?.updatedAt ?? tvlAt}
          source="defillama"
          state={defi == null ? "down" : defi.stale ? "stale" : "ok"}
          readingFirst={rf}
          reading={
            defi != null
              ? t("defiReading", {
                  tvl: formatNumber(defi.totalTvl, isPt, { compact: true, currency: "USD" }),
                  n: pegsOut,
                })
              : null
          }
          style={cell("defi")}
          className="relative overflow-hidden p-3"
        >
          <div className="pointer-events-none absolute inset-0 opacity-70">
            <TvlChart points={tvlPoints.slice(-90)} updatedAt={tvlAt} compact />
          </div>
          <div className="relative min-h-[120px]">
            {pegs.length > 0 ? (
              <PegWatch stables={pegs} compact />
            ) : (
              <p className="text-meta text-faint">—</p>
            )}
            {micro("tvl")}
          </div>
        </Instrumento>

        {/* 7 · O que observar */}
        <Instrumento
          id="obs"
          title={t("obs")}
          asOf={asOf}
          source="coingecko"
          state="ok"
          readingFirst={rf}
          reading={watchText}
          hint={t("obsHint")}
          style={cell("obs")}
          className="p-3"
        >
          <ul className="space-y-1.5">
            {obsReadings.map(({ id, r }) => (
              <li key={id} className="flex items-start gap-1.5 text-[0.9375rem] leading-snug text-muted">
                <Link
                  href={`/metodologia#${READING_METHOD_ANCHOR[id]}`}
                  className="mt-0.5 inline-flex shrink-0 text-faint transition hover:text-accent"
                  aria-label={t("sourceLink")}
                >
                  <Glyph name="source" size={12} />
                </Link>
                <span>{isPt === "pt" ? r.sentencePt : r.sentenceEn}</span>
              </li>
            ))}
          </ul>
          {concordancia && <Concordancia data={concordancia} />}
          {rf && (
            <p className="mt-2 text-meta text-faint">{ti("citizenMore")}</p>
          )}
        </Instrumento>

        {/* 8 · Status */}
        <Instrumento
          id="status"
          title={t("statusTitle")}
          state={wsLive ? "live" : "ok"}
          style={cell("status")}
          className="px-3 py-0"
        >
          <StatusLine seed={healthSeed} seededAt={seededAt} wsLive={wsLive} />
        </Instrumento>
      </div>
    </MotionProvider>
  );
}
