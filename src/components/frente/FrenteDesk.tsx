"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { MotionProvider } from "@/lib/motion/useMotion";
import { useExpertise } from "@/components/expertise/ExpertiseProvider";
import { formatNumber, formatPct, type FormatLocale } from "@/lib/format";
import type { ReadingSet } from "@/lib/reading";
import type { FrenteCoin } from "@/lib/frente/coins";
import { FRENTE_COIN_CONFIG } from "@/lib/frente/coins";
import type { FrenteContextSeed, FrentePerpSeed } from "@/lib/frente/seeds";
import type { FlowBucket } from "@/lib/frente/orderflowAgg";
import type { FrenteCandle } from "@/lib/frente/candles";
import type { HeatmapData } from "@/lib/frente/heatmapTypes";
import type { WireFeed } from "@/lib/data/wire";
import { useLiquidateBattle } from "@/lib/hooks/useLiquidateBattle";
import { useForceLiquidations, type ForceLiqSymbol } from "@/lib/hooks/useForceLiquidations";
import { useOrderflow } from "@/lib/hooks/useOrderflow";
import { LQFUN_COINS } from "@/lib/frente/lqfun";
import { LQ_MODE, LQ_STALE_MS } from "@/lib/frente/lqMode";
import { fromForceLiq, mergeTape } from "@/lib/frente/lqMerge";
import { useFrentePrices } from "@/lib/hooks/useFrentePrices";
import { useHyperliquidLive } from "@/lib/hooks/useHyperliquidLive";
import { useBoardRefresh } from "@/lib/hooks/useBoardRefresh";
import { AssetRibbon } from "./AssetRibbon";
import { FrontlineChart } from "./FrontlineChart";
import { AnalystStrip } from "./AnalystStrip";
import { LiquidationTape, type TapeEvent } from "./LiquidationTape";
import { LiveWirePanel } from "./LiveWirePanel";
import { OrderFlowStage } from "./OrderFlowStage";
import { IntelStage } from "./IntelStage";
import type { HlTriggersView } from "@/lib/frente/lqTriggers";
import { RecapStage } from "@/components/frente/RecapStage";
import { WhaleOptionsStage } from "./WhaleOptionsStage";

type StageMode = "topology" | "recap" | "flow" | "intel" | "whales";
type RailMode = "split" | "wire" | "liqs";

/**
 * CLAREZA — Frontpage (/) original assimétrica (72% Palco Principal / 28% Feed em Directo).
 * - Topo: Fita dos 5 activos vivos em simultâneo (BTC, ETH, HYPE, SOL, XMR)
 * - Palco Principal: Preço-herói em Sora + leitura em PT-PT + 3 vistas originais
 *   (Topologia de Liquidez · Fluxo & Pressão · Pulso Mercado) + Barra de Vitais
 * - Coluna Direita: Feed versátil (Dividido Notícias+Liquidações · Só Notícias · Só Liquidações)
 */
const NO_BUCKETS: FlowBucket[] = [];
const SNAPSHOTS = LQ_MODE === "snapshot";

export function FrenteDesk({
  initialCoin,
  seeds,
  context,
  initialOrderflow,
  initialCandles,
  initialHeatmap,
  initialWire,
  readings,
  volRealizedPct,
  updatedAt,
}: {
  initialCoin: FrenteCoin;
  seeds: Record<FrenteCoin, FrentePerpSeed>;
  context: FrenteContextSeed;
  initialOrderflow: { buckets: FlowBucket[]; coverage: "binance" | "none" };
  initialCandles: FrenteCandle[];
  initialHeatmap: HeatmapData | null;
  initialWire: WireFeed | null;
  readings: ReadingSet | null;
  volRealizedPct: number | null;
  updatedAt: string | null;
}) {
  const t = useTranslations("frente");
  const locale = useLocale();
  const fl: FormatLocale = locale === "pt" ? "pt" : "en";
  const [coin, setCoin] = useState<FrenteCoin>(initialCoin);
  const [stageModeChosen, setStageMode] = useState<StageMode>("topology");
  const { level } = useExpertise();
  // Essencial: só o gráfico; os separadores de análise aparecem a partir de Operador
  const stageMode: StageMode = level === "citizen" ? "topology" : stageModeChosen;
  // Analista + Topologia: gatilhos da Hyperliquid (API paga). A fonte só muda de
  // 15 em 15 min; pedimos de 5 em 5 e a cache do servidor segura o resto.
  const [hlTriggers, setHlTriggers] = useState<HlTriggersView | null>(null);
  const wantTriggers = level === "analyst" && stageMode === "topology";
  useEffect(() => {
    if (!wantTriggers) return;
    let alive = true;
    let lastLoad = 0;
    const INTERVAL = 5 * 60_000;
    const load = () => {
      if (document.hidden) return;
      lastLoad = Date.now();
      void fetch(`/api/lq/hltriggers?coin=${coin}`)
        .then((r) => (r.ok ? (r.json() as Promise<HlTriggersView>) : Promise.reject(new Error(String(r.status)))))
        .then((v) => alive && setHlTriggers(v))
        .catch(() => undefined);
    };
    const onVis = () => {
      if (!document.hidden && Date.now() - lastLoad >= INTERVAL) load();
    };
    load();
    const id = setInterval(load, INTERVAL);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      alive = false;
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [coin, wantTriggers]);
  const [railMode, setRailMode] = useState<RailMode>("split");
  const [calmMode, setCalmMode] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [heroFlash, setHeroFlash] = useState<"up" | "down" | null>(null);
  const prevHeroRef = useRef<number | null>(null);

  void initialOrderflow;
  void updatedAt;

  const [candlesByCoin, setCandlesByCoin] = useState<
    Partial<Record<FrenteCoin, FrenteCandle[]>>
  >(() => ({ [initialCoin]: initialCandles }));
  const [heatmapByCoin, setHeatmapByCoin] = useState<
    Partial<Record<FrenteCoin, HeatmapData | null>>
  >(() => ({ [initialCoin]: initialHeatmap }));
  // histórico 24 h da faixa de volume (Binance, minuto a minuto), carregado uma vez por moeda
  const [flowHistoryByCoin, setFlowHistoryByCoin] = useState<Partial<Record<FrenteCoin, FlowBucket[]>>>({});
  useEffect(() => {
    if (flowHistoryByCoin[coin]) return;
    let alive = true;
    fetch(`/api/frente/orderflow?coin=${coin}&res=1m`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${r.status}`))))
      .then((d: { buckets?: FlowBucket[] }) => {
        if (alive) setFlowHistoryByCoin((prev) => ({ ...prev, [coin]: d.buckets ?? [] }));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [coin, flowHistoryByCoin]);

  const requestedRef = useRef<Set<FrenteCoin>>(new Set([initialCoin]));

  const loadCoin = useCallback((c: FrenteCoin) => {
    if (requestedRef.current.has(c)) return;
    requestedRef.current.add(c);

    fetch(`/api/frente/candles?coin=${c}&interval=5m&limit=288`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${r.status}`))))
      .then((d) => {
        setCandlesByCoin((prev) => ({ ...prev, [c]: d.bars ?? [] }));
      })
      .catch(() => undefined);

    fetch(`/api/frente/lqheat?coin=${c}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${r.status}`))))
      .then((d) => {
        if (d.heatmap) {
          setHeatmapByCoin((prev) => ({ ...prev, [c]: d.heatmap }));
          return;
        }
        throw new Error("no lq heat");
      })
      .catch(() => {
        fetch(`/api/frente/heatmap?coin=${c}`)
          .then((r2) => (r2.ok ? r2.json() : Promise.reject(new Error(`${r2.status}`))))
          .then((d2) => {
            setHeatmapByCoin((prev) => ({ ...prev, [c]: d2.heatmap ?? null }));
          })
          .catch(() => undefined);
      });
  }, []);

  const onCoinChange = useCallback(
    (c: FrenteCoin) => {
      setCoin(c);
      loadCoin(c);
      if (typeof window !== "undefined") {
        const url = new URL(window.location.href);
        url.searchParams.set("moeda", c);
        window.history.replaceState(null, "", url.toString());
      }
    },
    [loadCoin],
  );

  const seedPrices = useMemo(() => {
    const out: Partial<Record<FrenteCoin, { price: number; fundingRate: number | null }>> = {};
    for (const c of Object.keys(seeds) as FrenteCoin[]) {
      if (seeds[c].price != null && FRENTE_COIN_CONFIG[c].venue === "binance") {
        out[c] = { price: seeds[c].price!, fundingRate: null };
      }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const prices = useFrentePrices(seedPrices);

  const hypeSeed = seeds.HYPE;
  const hlSeed = useMemo(
    () =>
      hypeSeed?.price != null
        ? {
            price: hypeSeed.price,
            fundingRate: 0,
            fundingAnnualized: hypeSeed.fundingAnnualized ?? 0,
            openInterestUnits: 0,
            openInterestUsd: hypeSeed.openInterestUsd ?? 0,
            oraclePrice: hypeSeed.price,
            prevDayPrice: 0,
            dayNotionalVolume: hypeSeed.volume24hUsd ?? 0,
            lastUpdate: 0,
          }
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const hl = useHyperliquidLive("HYPE", hlSeed);
  const battle = useLiquidateBattle(coin);

  // Reserva se o liquidate.fun cair (ou não arrancar): liquidações pelo stream público
  // forceOrder da Binance e volume pelos trades da Binance (Hyperliquid na HYPE) —
  // fontes da lista aprovada. O calor já tem reserva própria (modelo OI × alavancagem).
  const mountedAtRef = useRef<number | null>(null);
  const [lqStalled, setLqStalled] = useState(false);
  const lqConn = battle.connection;
  const lqLastAt = battle.lastMessageAt;
  useEffect(() => {
    if (mountedAtRef.current == null) mountedAtRef.current = Date.now();
    const check = () => {
      const now = Date.now();
      const since = mountedAtRef.current ?? now;
      const dead =
        lqConn === "offline" ||
        lqConn === "unsupported" ||
        (lqLastAt == null ? now - since > 20_000 : now - lqLastAt > LQ_STALE_MS);
      setLqStalled(dead);
    };
    const id = setInterval(check, 5_000);
    const first = setTimeout(check, 0);
    return () => {
      clearInterval(id);
      clearTimeout(first);
    };
  }, [lqConn, lqLastAt]);
  const fallbackOn = lqStalled;
  // Com fotografias, o que muda ao segundo vem sempre directo da bolsa; em modo
  // "live" só quando o stream pára.
  const venueFeeds = SNAPSHOTS || fallbackOn;
  const fbLiq = useForceLiquidations({
    enabled: venueFeeds,
    symbols: [FRENTE_COIN_CONFIG[coin].binanceSymbol as ForceLiqSymbol],
  });
  const fbFlow = useOrderflow(coin, NO_BUCKETS, { enabled: venueFeeds });
  const chartBattle = useMemo(
    () =>
      fallbackOn
        ? {
            ...battle,
            flowFrames: fbFlow.frames,
            flowBuckets: fbFlow.buckets,
            // Mudam ao segundo: com o stream parado, o último valor já não é verdade.
            walls: [],
            flowWindows: {},
            rest: null,
            vflow: {},
          }
        : SNAPSHOTS
          ? { ...battle, flowFrames: fbFlow.frames, flowBuckets: fbFlow.buckets }
          : battle,
    [fallbackOn, battle, fbFlow.frames, fbFlow.buckets],
  );

  useBoardRefresh({ intervalMs: 60_000 });

  useEffect(() => {
    if (!LQFUN_COINS.includes(coin)) return;
    const id = setInterval(() => {
      fetch(`/api/frente/lqheat?coin=${coin}`)
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${r.status}`))))
        .then((d) => {
          if (d.heatmap) setHeatmapByCoin((prev) => ({ ...prev, [coin]: d.heatmap }));
        })
        .catch(() => undefined);
    }, 5 * 60_000);
    return () => clearInterval(id);
  }, [coin]);

  const cfg = FRENTE_COIN_CONFIG[coin];
  const seed = seeds[coin];
  const candles = candlesByCoin[coin] ?? [];
  const heatmap = heatmapByCoin[coin] ?? null;

  const livePriceMap = useMemo<Partial<Record<FrenteCoin, number>>>(() => {
    const m: Partial<Record<FrenteCoin, number>> = {};
    for (const c of Object.keys(seeds) as FrenteCoin[]) {
      if (c === "HYPE" && hl.ctx?.price) m[c] = hl.ctx.price;
      else if (prices.ticks[c]?.price) m[c] = prices.ticks[c]!.price;
    }
    return m;
  }, [hl.ctx, prices.ticks, seeds]);

  const venueLivePrice =
    cfg.venue === "hyperliquid"
      ? (hl.ctx?.price ?? seed.price)
      : (prices.ticks[coin]?.price ?? seed.price);
  const venueTickLive =
    cfg.venue === "hyperliquid"
      ? hl.connection === "live" && (hl.ctx?.lastUpdate ?? 0) > 0
      : prices.connection === "live" && (prices.ticks[coin]?.lastUpdate ?? 0) > 0;
  // Em fotografia ou em reserva, o preço do quadro é antigo: manda o da bolsa.
  const usesVenuePrice = venueTickLive && venueFeeds;
  const livePrice = usesVenuePrice ? venueLivePrice : (battle.price ?? venueLivePrice);

  // Realce do preço: no máximo um por segundo. O regresso à cor normal é agendado
  // num ref e nunca cancelado pelo tique seguinte (antes ficava preso a vermelho).
  const heroFlashAtRef = useRef(0);
  const heroFlashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (livePrice == null) return;
    const prev = prevHeroRef.current;
    prevHeroRef.current = livePrice;
    if (prev == null || prev === livePrice) return;
    const at = performance.now();
    if (at - heroFlashAtRef.current < 1500) return;
    heroFlashAtRef.current = at;
    const dir = livePrice > prev ? "up" : "down";
    const raf = requestAnimationFrame(() => setHeroFlash(dir));
    if (heroFlashTimerRef.current) clearTimeout(heroFlashTimerRef.current);
    heroFlashTimerRef.current = setTimeout(() => setHeroFlash(null), 220);
    return () => cancelAnimationFrame(raf);
  }, [livePrice]);
  useEffect(
    () => () => {
      if (heroFlashTimerRef.current) clearTimeout(heroFlashTimerRef.current);
    },
    [],
  );

  const rawTroopsFunding = battle.troops?.funding;
  const liveFunding =
    rawTroopsFunding != null
      ? Math.abs(rawTroopsFunding) < 0.05
        ? rawTroopsFunding * 1095 * 100
        : rawTroopsFunding
      : cfg.venue === "hyperliquid"
        ? (hl.ctx?.fundingAnnualized ?? seed.fundingAnnualized)
        : prices.ticks[coin]?.fundingRate != null
          ? prices.ticks[coin]!.fundingRate! * 3 * 365 * 100
          : seed.fundingAnnualized;

  const liveOi =
    battle.troops?.oiAll ??
    battle.troops?.oi ??
    (cfg.venue === "hyperliquid" ? (hl.ctx?.openInterestUsd ?? seed.openInterestUsd) : seed.openInterestUsd);

  const tapeEvents = useMemo<TapeEvent[]>(() => {
    const symbol = FRENTE_COIN_CONFIG[coin].binanceSymbol;
    const live = venueFeeds ? fbLiq.events.filter((e) => e.symbol === symbol).map(fromForceLiq) : [];
    return mergeTape(fallbackOn ? [] : battle.liquidations, live).map((e) => ({
      id: e.id,
      ts: e.ts,
      side: e.side,
      price: e.p,
      usd: e.usd,
      venue: e.venue,
      symbol: e.sym,
      est: e.est,
    }));
  }, [coin, venueFeeds, fallbackOn, fbLiq.events, battle.liquidations]);

  // Manchete do dia: veredicto curto + frase de suporte, sempre a partir de dados reais
  // (liquidações 24h, variação do dia, alavancagem estimada a ±2 %). Correlação, nunca causa.
  const longs24 = battle.casualties?.L24 ?? null;
  const shorts24 = battle.casualties?.S24 ?? null;
  const chg = seed.change24h;
  const headline = useMemo(() => {
    if (longs24 == null || shorts24 == null) {
      return { head: t("hlWaiting"), sub: t("battleSentenceFallback"), tone: "" };
    }
    const usd = (v: number) => formatNumber(v, fl, { compact: true, currency: "USD", decimals: 1 });
    const kind = shorts24 > longs24 * 1.25 ? "shorts" : longs24 > shorts24 * 1.25 ? "longs" : "both";
    const up = chg != null && chg >= 0;
    const down = chg != null && chg < 0;
    const head =
      kind === "shorts"
        ? down
          ? t("hlShortsButDown")
          : t("hlShorts")
        : kind === "longs"
          ? up
            ? t("hlLongsButUp")
            : t("hlLongs")
          : t("hlBoth");
    const tone =
      kind === "shorts" && !down ? "is-up" : kind === "longs" && !up ? "is-down" : "";
    const parts: string[] = [
      kind === "both"
        ? t("hlSubBoth", { total: usd(longs24 + shorts24), longs: usd(longs24), shorts: usd(shorts24) })
        : t("hlSub", {
            main: usd(kind === "shorts" ? shorts24 : longs24),
            mainSide: kind === "shorts" ? "shorts" : "longs",
            other: usd(kind === "shorts" ? longs24 : shorts24),
            otherSide: kind === "shorts" ? "longs" : "shorts",
          }),
    ];
    if (chg != null) {
      parts.push(
        t(chg >= 0 ? "hlMoveUp" : "hlMoveDown", { pct: formatNumber(Math.abs(chg), fl, { decimals: 1 }) }),
      );
    }
    // alavancagem estimada que ainda está a menos de 2 % do preço, do lado do caminho actual
    const levels = battle.heat?.levels ?? [];
    if (livePrice && levels.length) {
      let above = 0;
      let below = 0;
      for (const lv of levels) {
        if (lv.swept || !(lv.usd > 0)) continue;
        const d = (lv.p - livePrice) / livePrice;
        if (d > 0 && d <= 0.02) above += lv.usd;
        else if (d < 0 && d >= -0.02) below += lv.usd;
      }
      const side = kind === "shorts" ? "shorts" : kind === "longs" ? "longs" : above >= below ? "shorts" : "longs";
      const risk = side === "shorts" ? above : below;
      if (risk > 0) {
        parts.push(t(side === "shorts" ? "hlRiskShorts" : "hlRiskLongs", { risk: usd(risk) }));
      }
    }
    return { head, sub: parts.join(" "), tone };
  }, [longs24, shorts24, chg, battle.heat, livePrice, fl, t]);

  const fng = context.fearGreedValue;
  const fngWord = (() => {
    const k = (context.fearGreedClassification ?? "").toLowerCase().replace(/\s+/g, "");
    if (k === "extremefear") return t("fngExtremeFear");
    if (k === "fear") return t("fngFear");
    if (k === "neutral") return t("fngNeutral");
    if (k === "greed") return t("fngGreed");
    if (k === "extremegreed") return t("fngExtremeGreed");
    return "—";
  })();

  // Regra nº1: cada número diz de onde vem e de quando. Horas no fuso de quem lê
  // (por isso suppressHydrationWarning nos spans: o servidor não sabe o fuso).
  const tz = locale === "pt" ? "pt-PT" : "en-GB";
  const toMs = (v: number | null | undefined) => (v == null ? null : v < 1e12 ? v * 1000 : v);
  const fmtTime = (v: number | null | undefined) => {
    const ms = toMs(v);
    return ms ? new Date(ms).toLocaleTimeString(tz, { hour: "2-digit", minute: "2-digit" }) : "—";
  };
  const fmtIso = (iso: string | null) => (iso ? fmtTime(Date.parse(iso)) : "—");
  const fmtDay = (d: string | null) => {
    if (!d) return "—";
    const p = Date.parse(d);
    return Number.isNaN(p) ? d : new Date(p).toLocaleDateString(tz, { day: "2-digit", month: "2-digit" });
  };
  const venueName = cfg.venue === "hyperliquid" ? "Hyperliquid" : "Binance";
  const liveAt = battle.lastMessageAt;
  const srcLq = t("srcLiquidate");
  // "em directo" só com a ligação viva — o preço do servidor no arranque também é um preço
  const priceSrc =
    battle.price != null && !usesVenuePrice
      ? t("vitalWhen", { src: srcLq, time: fmtTime(liveAt) })
      : venueTickLive
        ? t("vitalLive", { src: venueName })
        : livePrice != null
          ? t("vitalWhenLoad", { src: venueName })
          : null;
  // De quando é o quadro partilhado; vazio sem quadro, em reserva ou em modo "live".
  const boardTime =
    SNAPSHOTS && !fallbackOn && liveAt
      ? new Date(liveAt).toLocaleTimeString(tz, { hour: "2-digit", minute: "2-digit", second: "2-digit" })
      : null;
  const flowSrc = venueFeeds ? venueName : undefined;
  const liqWhen = fallbackOn
    ? t("vitalLqDown")
    : battle.casualties
    ? t("vitalWhen", { src: srcLq, time: fmtTime(battle.casualties.countedAt ?? liveAt) })
    : battle.connection === "unsupported"
      ? t("vitalNoData")
      : t("vitalConnecting");
  const oiScope =
    battle.troops?.oiAll != null
      ? battle.troops.oiAllVenues
        ? t("vitalOiAll", { n: battle.troops.oiAllVenues })
        : t("vitalOiAgg")
      : battle.troops?.oi != null
        ? t("vitalOiSingle")
        : t("vitalOiOne", { venue: venueName });
  const oiWhen = battle.troops
    ? t("vitalWhen", { src: srcLq, time: fmtTime(liveAt) })
    : liveOi != null
      ? t("vitalWhenLoad", { src: venueName })
      : t("vitalNoData");
  const etfM = context.etfNetFlowUsdM;

  return (
    <MotionProvider readings={readings} realizedVolPct={volRealizedPct}>
      <div className="cl-shell" data-testid="frente-board">
        {/* Faixa superior — 5 activos vivos em simultâneo */}
        <div className="cl-area-ribbon">
          <AssetRibbon
            activeCoin={coin}
            onSelect={onCoinChange}
            seeds={seeds}
            livePrices={livePriceMap}
            activeLivePrice={livePrice}
          />
        </div>

        {/* Coluna Principal (~72%) — Palco Cinematográfico */}
        <main className="cl-area-stage">
          {/* Cabeçalho do activo + 3 vistas originais CLAREZA */}
          <header className="cl-stage-head">
            <div className="cl-stage-identity">
              <div className="cl-stage-price-row">
                <h1
                  className={`cl-hero-price${heroFlash === "up" ? " is-tick-up" : heroFlash === "down" ? " is-tick-down" : ""}`}
                  data-testid="warzone-price"
                >
                  {livePrice != null
                    ? formatNumber(livePrice, fl, {
                        decimals: livePrice >= 1000 ? 1 : livePrice >= 10 ? 2 : 3,
                        currency: "USD",
                      })
                    : "—"}
                </h1>
                {chg != null && (
                  <span className={`cl-chg-pill ${chg >= 0 ? "is-up" : "is-down"}`}>
                    {chg >= 0 ? "▲ " : "▼ "}
                    {formatPct(chg, 2, fl)}
                  </span>
                )}
              </div>
              {priceSrc && (
                <p className="cl-hero-src" suppressHydrationWarning>
                  {coin} · {priceSrc}
                  {boardTime ? ` · ${t("boardAt", { src: srcLq, time: boardTime })}` : ""}
                </p>
              )}
              <div data-testid="battle-narrative">
                <h2 className={`cl-headline ${headline.tone}`}>{headline.head}</h2>
                <p className="cl-stage-summary">{headline.sub}</p>
              </div>
            </div>

            <div className="cl-stage-controls">
              {level !== "citizen" && (
              <div className="cl-mode-seg" role="tablist" aria-label="Vistas do mercado">
                {(
                  [
                    ["topology", "Topologia"],
                    ["recap", t("lq.tab")],
                    ["flow", "Fluxo & Pressão"],
                    ["intel", "Pulso Mercado"],
                    ["whales", "Baleias & Opções"],
                  ] as const
                ).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    role="tab"
                    aria-selected={stageMode === k}
                    onClick={() => setStageMode(k)}
                    className={stageMode === k ? "is-active" : ""}
                  >
                    {label}
                  </button>
                ))}
              </div>
              )}
              <button
                type="button"
                aria-expanded={guideOpen}
                onClick={() => setGuideOpen((v) => !v)}
                className={`cl-calm-btn${guideOpen ? " is-active" : ""}`}
              >
                Como ler
              </button>
              <button
                type="button"
                aria-pressed={calmMode}
                onClick={() => setCalmMode((v) => !v)}
                className={`cl-calm-btn${calmMode ? " is-active" : ""}`}
                title={t("calmModeHint")}
              >
                {calmMode ? t("calmModeOn") : t("calmModeOff")}
              </button>
            </div>
          </header>

          {guideOpen && (
            <div className="cl-guide-panel" role="region" aria-label="Guia rápido de leitura">
              <div className="cl-guide-head">
                <strong>Como ler este painel em 20 segundos</strong>
                <button type="button" onClick={() => setGuideOpen(false)} aria-label="Fechar guia">
                  ✕
                </button>
              </div>
              <div className="cl-guide-grid">
                <div>
                  <b>Bandas quentes (Calor)</b>
                  <p>Mostram onde estão acumuladas posições alavancadas. Quando o preço lá chega, liquidações forçadas aceleram o movimento.</p>
                </div>
                <div>
                  <b>Muralhas de livro</b>
                  <p>Ordens grandes de compra (abaixo) ou venda (acima) que funcionam como travão ou íman temporário de preço.</p>
                </div>
                <div>
                  <b>Cabo-de-Guerra (Fluxo)</b>
                  <p>Compara quem está a agredir o mercado agora (compradores em verde vs vendedores em vermelho) em cada exchange.</p>
                </div>
                <div>
                  <b>{t("guideColorsTitle")}</b>
                  <p>{t("guideColorsBody")}</p>
                </div>
                <div>
                  <b>Open Interest &amp; Funding</b>
                  <p>OI mede o total de contratos abertos; Funding positivo significa que os longs pagam aos shorts (mercado mais inclinado para alta).</p>
                </div>
              </div>
            </div>
          )}

          {/* Palco visual espaçoso */}
          <div className="cl-stage-body">
            {stageMode === "topology" && (
              <div className="cl-canvas-card">
                {livePrice != null ? (
                  <FrontlineChart
                    coin={coin}
                    battle={chartBattle}
                    fallbackSrc={fallbackOn ? "Binance" : undefined}
                    boardTime={boardTime}
                    flowSrc={flowSrc}
                    flowHistory={flowHistoryByCoin[coin]}
                    hlTriggers={hlTriggers?.coin === coin ? hlTriggers : null}
                    candles={candles}
                    heatmap={heatmap}
                    livePrice={livePrice}
                    priceIsLive={venueTickLive || battle.price != null}
                    calmMode={calmMode}
                    liquidations={tapeEvents.map((e) => ({
                      id: e.id,
                      ts: e.ts,
                      p: e.price,
                      usd: e.usd,
                      side: e.side,
                      venue: e.venue,
                      est: e.est,
                    }))}
                  />
                ) : (
                  <div className="flex h-full items-center justify-center">
                    <p className="text-[0.8125rem] text-[#8b95a5]">{t("canvasWaiting")}</p>
                  </div>
                )}
              </div>
            )}
            {stageMode === "recap" && <RecapStage coin={coin} />}
            {stageMode === "flow" && (
              <OrderFlowStage coin={coin} battle={chartBattle} livePrice={livePrice} flowSrc={flowSrc} />
            )}
            {stageMode === "intel" && (
              <IntelStage
                battle={battle}
                seed={seed}
                context={context}
                livePrice={livePrice}
              />
            )}
            {stageMode === "whales" && (
              <WhaleOptionsStage coin={coin} battle={battle} livePrice={livePrice} />
            )}
          </div>

          {/* Analista: leitura densa do que estava escondido nos separadores */}
          {level === "analyst" && stageMode === "topology" && (
            <AnalystStrip battle={chartBattle} livePrice={livePrice} hlTriggers={hlTriggers?.coin === coin ? hlTriggers : null} />
          )}

          {/* Barra inferior de vitais sempre visível com tooltips em PT-PT */}
          <footer className={`cl-vitals-bar${level === "citizen" ? " is-compact" : ""}`} data-testid="market-vitals-bar">
            <div
              className="cl-vital-item"
              title="Posições alavancadas encerradas à força nas últimas 24 horas. Longs liquidados são vendas forçadas (▼); shorts liquidados são compras forçadas (▲)."
            >
              <span className="cl-vital-k">{t("vitalLiq")}</span>
              <div className="cl-vital-v is-stack">
                <span className="is-down">
                  <span className="cl-vital-arrow" aria-hidden="true">▼</span>{" "}
                  {longs24 != null
                    ? formatNumber(longs24, fl, { compact: true, currency: "USD", decimals: 1 })
                    : "—"}{" "}
                  <span className="cl-vital-sub">{t("vitalLongs")}</span>
                </span>
                <span className="is-up">
                  <span className="cl-vital-arrow" aria-hidden="true">▲</span>{" "}
                  {shorts24 != null
                    ? formatNumber(shorts24, fl, { compact: true, currency: "USD", decimals: 1 })
                    : "—"}{" "}
                  <span className="cl-vital-sub">{t("vitalShorts")}</span>
                </span>
              </div>
              <span className="cl-vital-when" suppressHydrationWarning>{liqWhen}</span>
            </div>

            {level !== "citizen" && (
            <div className="cl-vital-item" title={t("hintOi")}>
              <span className="cl-vital-k">{t("vitalOi")}</span>
              <div className="cl-vital-v">
                <strong>
                  {liveOi != null
                    ? formatNumber(liveOi, fl, { compact: true, currency: "USD", decimals: 1 })
                    : "—"}
                </strong>
                {liveFunding != null && (
                  <span className={`cl-vital-sub ${liveFunding < 0 ? "is-down" : "is-up"}`}>
                    {t("vitalFundingYear", {
                      value: `${liveFunding >= 0 ? "+" : "−"}${formatNumber(Math.abs(liveFunding), fl, { decimals: 1 })}`,
                    })}
                  </span>
                )}
              </div>
              <span className="cl-vital-when" suppressHydrationWarning>
                {oiScope} · {oiWhen}
              </span>
            </div>
            )}

            <div
              className="cl-vital-item"
              title="Índice Fear & Greed (0 = pânico extremo, 100 = euforia extrema) — resume o estado emocional do mercado."
            >
              <span className="cl-vital-k">{t("vitalFng")}</span>
              <div className="cl-vital-v">
                <strong>{fng ?? "—"}</strong>
                <span className="cl-vital-sub">{fngWord}</span>
              </div>
              <span
                className={`cl-vital-when${context.sentimentStale ? " is-stale" : ""}`}
                suppressHydrationWarning
              >
                {fng != null
                  ? t("vitalWhen", { src: "Alternative.me", time: fmtIso(context.sentimentUpdatedAt) })
                  : t("vitalNoData")}
                {context.sentimentStale ? ` · ${t("vitalStale")}` : ""}
              </span>
            </div>

            <div className="cl-vital-item" title={t("ctxDomHint")}>
              <span className="cl-vital-k">{t("vitalDom")}</span>
              <div className="cl-vital-v">
                <strong>
                  {context.btcDominance != null
                    ? formatPct(context.btcDominance, 1, fl, false)
                    : "—"}
                </strong>
                <span className="cl-vital-sub">
                  {context.totalMarketCap != null
                    ? formatNumber(context.totalMarketCap, fl, {
                        compact: true,
                        currency: "USD",
                        decimals: 2,
                      })
                    : ""}
                </span>
              </div>
              <span
                className={`cl-vital-when${context.marketStale ? " is-stale" : ""}`}
                suppressHydrationWarning
              >
                {context.btcDominance != null
                  ? t("vitalWhen", { src: "CoinGecko", time: fmtIso(context.marketUpdatedAt) })
                  : t("vitalNoData")}
                {context.marketStale ? ` · ${t("vitalStale")}` : ""}
              </span>
            </div>

            {level !== "citizen" && (
            <div className="cl-vital-item">
              <span className="cl-vital-k">{t("vitalEtf")}</span>
              <div className="cl-vital-v">
                <strong className={etfM == null ? "" : etfM >= 0 ? "is-up" : "is-down"}>
                  {etfM != null && (
                    <span className="cl-vital-arrow" aria-hidden="true">
                      {etfM >= 0 ? "▲ " : "▼ "}
                    </span>
                  )}
                  {etfM != null
                    ? formatNumber(Math.abs(etfM) * 1e6, fl, { compact: true, currency: "USD", decimals: 1 })
                    : "—"}
                </strong>
                {etfM != null && (
                  <span className="cl-vital-sub">{etfM >= 0 ? t("vitalEtfIn") : t("vitalEtfOut")}</span>
                )}
              </div>
              <span className={`cl-vital-when${context.etfStale ? " is-stale" : ""}`}>
                {etfM != null ? t("vitalWhenDay", { src: "Farside", day: fmtDay(context.etfLastDay) }) : t("vitalNoData")}
                {context.etfStale ? ` · ${t("vitalStale")}` : ""}
              </span>
            </div>
            )}
          </footer>
        </main>

        {/* Coluna Direita (~28%) — Feed de Inteligência Versátil */}
        <aside className="cl-area-rail">
          <div className="cl-rail-switch" role="tablist" aria-label="Painel lateral">
            {(
              [
                ["split", "Dividido"],
                ["wire", "Notícias & X"],
                ["liqs", "Liquidações"],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={railMode === k}
                onClick={() => setRailMode(k)}
                className={railMode === k ? "is-active" : ""}
              >
                {label}
              </button>
            ))}
          </div>

          <div className={`cl-rail-stack is-${railMode}${level === "analyst" ? " is-analyst" : ""}`}>
            {(railMode === "split" || railMode === "wire") && (
              <div className="cl-rail-pane cl-rail-wire">
                <LiveWirePanel initialFeed={initialWire} activeCoin={coin} />
              </div>
            )}
            {(railMode === "split" || railMode === "liqs") && (
              <div className="cl-rail-pane cl-rail-liqs">
                <LiquidationTape
                  key={level}
                  defaultFilter={level === "citizen" ? "100k" : level === "analyst" ? "all" : "10k"}
                  events={tapeEvents}
                  casualties={battle.casualties}
                  dispatches={battle.battleEvents}
                  aggregate={!fallbackOn}
                  connectionLabel={
                    fallbackOn
                      ? t("connFallback", { src: "Binance" })
                      : boardTime
                        ? t(fbLiq.connection === "live" ? "tapeLiveBoard" : "boardShort", { time: boardTime })
                      : t(`conn.${battle.connection === "unsupported" ? "offline" : battle.connection}`)
                  }
                />
              </div>
            )}
          </div>
        </aside>
      </div>
    </MotionProvider>
  );
}
