"use client";

import styles from "./Warzone.module.css";
import { ControlIcon } from "@/components/brand/ControlIcon";
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { MotionProvider } from "@/lib/motion/useMotion";
import { useExpertise } from "@/components/expertise/ExpertiseProvider";
import { formatNumber, formatPct, type FormatLocale } from "@/lib/format";
import { FRENTE_COINS, FRENTE_COIN_CONFIG, LQFUN_COINS, type FrenteCoin } from "@/lib/frente/coins";
import type { FlowBucket } from "@/lib/frente/orderflowAgg";
import type { FrenteCandle } from "@/lib/frente/candles";
import type { HeatmapData } from "@/lib/frente/heatmapTypes";
import type { BoardContext } from "@/lib/frente/boardContext";
import { unpackHeat, type PackedHeat } from "@/lib/frente/heatTransport";
import type { WireFeed } from "@/lib/data/wire";
import { useLiquidateBattle } from "@/lib/hooks/useLiquidateBattle";
import { useForceLiquidations, type ForceLiqSymbol } from "@/lib/hooks/useForceLiquidations";
import { useOrderflow, type OrderflowState } from "@/lib/hooks/useOrderflow";
import { LQ_MODE } from "@/lib/frente/lqMode";
import { fromForceLiq, mergeTape } from "@/lib/frente/lqMerge";
import { createSessionBook } from "@/lib/frente/session";
import { SessionPanel } from "./SessionPanel";
import { Replay } from "./Replay";
import type { Recording } from "@/lib/frente/replay";
import { useFrentePrices } from "@/lib/hooks/useFrentePrices";
import { useHyperliquidLive } from "@/lib/hooks/useHyperliquidLive";
import { useVisiblePoll } from "@/lib/hooks/useVisiblePoll";
import { AssetRibbon } from "./AssetRibbon";
import { FrontlineChart } from "./FrontlineChart";
import { AnalystStrip } from "./AnalystStrip";
import { LiquidationTape, tapeLimits, type TapeEvent, type TapeFilter } from "./LiquidationTape";
import { LiveWirePanel } from "./LiveWirePanel";
import { OrderFlowStage } from "./OrderFlowStage";
import { IntelStage } from "./IntelStage";
import type { HlTriggersView } from "@/lib/frente/lqTriggers";
import { RecapStage } from "@/components/frente/RecapStage";
import { WhaleOptionsStage } from "./WhaleOptionsStage";
import { EtfHistory, FearDial, FundingScale } from "./VitalInstruments";

const assetNames: Record<FrenteCoin, string> = {
  BTC: "Bitcoin", ETH: "Ethereum", HYPE: "Hyperliquid", SOL: "Solana", XMR: "Monero",
};

type StageMode = "topology" | "recap" | "flow" | "intel" | "whales";
type RailMode = "split" | "wire" | "liqs" | "session";

/**
 * CLAREZA — Frontpage (/) original assimétrica (72% Palco Principal / 28% Feed em Directo).
 * - Topo: Fita dos 5 activos vivos em simultâneo (BTC, ETH, HYPE, SOL, XMR)
 * - Palco Principal: Preço-herói em Sora + leitura em PT-PT + 3 vistas originais
 *   (Topologia de Liquidez · Fluxo & Pressão · Pulso Mercado) + Barra de Vitais
 * - Coluna Direita: Feed versátil (Dividido Notícias+Liquidações · Só Notícias · Só Liquidações)
 */
const NO_BUCKETS: FlowBucket[] = [];
const SNAPSHOTS = LQ_MODE === "snapshot";
const SESSION_SECONDS = 600;

function navigateTabs(event: KeyboardEvent<HTMLDivElement>) {
  if (event.altKey || event.ctrlKey || event.metaKey || !(event.target instanceof HTMLButtonElement)) return;
  const list = event.target.closest('[role="tablist"]');
  if (!list) return;
  const tabs = Array.from(list.querySelectorAll<HTMLButtonElement>('[role="tab"]:enabled'));
  const index = tabs.indexOf(event.target);
  if (index < 0) return;
  const next = {
    ArrowLeft: (index + tabs.length - 1) % tabs.length,
    ArrowRight: (index + 1) % tabs.length,
    Home: 0,
    End: tabs.length - 1,
  }[event.key];
  if (next == null) return;
  event.preventDefault();
  tabs[next].focus();
  tabs[next].click();
}

function observedPressure(flow: OrderflowState, asset: FrenteCoin) {
  if (flow.coin !== asset || flow.connection !== "live") return null;
  let bought = 0;
  let sold = 0;
  let first = flow.publishedAt;
  for (let i = flow.frames.length - 1; i >= 0; i--) {
    const frame = flow.frames[i];
    if (flow.publishedAt - frame.at >= 60_000) break;
    first = frame.at;
    bought += frame.b;
    sold += frame.s;
  }
  const total = bought + sold;
  if (!Number.isFinite(total) || total <= 0) return null;
  return { share: bought / total, at: flow.frames.at(-1)?.at, delta: bought - sold,
    seconds: Math.floor((flow.publishedAt - first) / 1000) };
}

function expandHeat(h: HeatmapData | PackedHeat | null): HeatmapData | null {
  return h && "grid" in h ? unpackHeat(h) : h;
}

export function FrenteDesk({
  initialCoin,
  initialBoard,
  initialCandles,
  initialHeatmap,
  initialWire,
}: {
  initialCoin: FrenteCoin;
  initialBoard: BoardContext;
  initialCandles: FrenteCandle[];
  initialHeatmap: HeatmapData | PackedHeat | null;
  initialWire: WireFeed | null;
}) {
  const [{ seeds, context, readings, volRealizedPct }, setBoard] = useState(initialBoard);
  const t = useTranslations("frente");
  const locale = useLocale();
  const fl: FormatLocale = locale === "pt" ? "pt" : "en";
  const [coin, setCoin] = useState<FrenteCoin>(initialCoin);
  const [book] = useState(createSessionBook);
  const [recording, setRecording] = useState<Recording | null>(null);
  const [remaining, setRemaining] = useState(SESSION_SECONDS);
  const [session, setSession] = useState(0);
  const active = remaining > 0;
  useEffect(() => {
    const deadline = Date.now() + SESSION_SECONDS * 1000;
    const tick = () => {
      const seconds = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setRemaining(seconds);
      if (seconds === 0) clearInterval(timer);
    };
    const timer = setInterval(tick, 1000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [session]);
  useEffect(() => {
    const visibility = () => {
      if (!active || document.hidden) book.pause(Date.now());
      else book.resume(coin, Date.now());
    };
    visibility();
    document.addEventListener("visibilitychange", visibility);
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      book.pause(Date.now());
    };
  }, [active, book, coin]);
  const [stageModeChosen, setStageMode] = useState<StageMode>("topology");
  const { level } = useExpertise();
  // Essencial: só o gráfico; os separadores de análise aparecem a partir de Operador
  const stageMode: StageMode = level === "citizen" ? "topology" : stageModeChosen;
  // Analista + Topologia: gatilhos da Hyperliquid (API paga). A fonte só muda de
  // 15 em 15 min; a leitura do cliente é horária.
  const [hlTriggers, setHlTriggers] = useState<HlTriggersView | null>(null);
  const [hlTriggersFailed, setHlTriggersFailed] = useState<FrenteCoin | null>(null);
  const wantTriggers = active && level === "analyst" && stageMode === "topology";
  useEffect(() => {
    if (!wantTriggers) return;
    let alive = true;
    const controller = new AbortController();
    let lastLoad = 0;
    const INTERVAL = 60 * 60_000;
    const load = () => {
      if (document.hidden) return;
      lastLoad = Date.now();
      void fetch(`/api/lq/hltriggers?coin=${coin}`, { signal: controller.signal })
        .then((r) => (r.ok ? (r.json() as Promise<HlTriggersView>) : Promise.reject(new Error(String(r.status)))))
        .then((v) => {
          if (!alive) return;
          setHlTriggers(v);
          setHlTriggersFailed(null);
        })
        .catch(() => alive && setHlTriggersFailed(coin));
    };
    const onVis = () => {
      if (!document.hidden && Date.now() - lastLoad >= INTERVAL) load();
    };
    load();
    const id = setInterval(load, INTERVAL);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      alive = false;
      controller.abort();
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [coin, wantTriggers]);
  const [railMode, setRailMode] = useState<RailMode>("split");
  const [calmMode, setCalmMode] = useState(false);
  const directory = useTranslations("directory");
  const [focused, setFocused] = useState(false);
  const focusButton = useRef<HTMLButtonElement>(null);
  const [tv, setTv] = useState(false);
  const deskRef = useRef<HTMLDivElement>(null);
  const tvRef = useRef<HTMLButtonElement>(null);
  const leaveTv = useCallback(() => {
    setTv(false);
    if (document.fullscreenElement === deskRef.current && document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
    }
    tvRef.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (active || !tv) return;
    const id = setTimeout(leaveTv, 0);
    return () => clearTimeout(id);
  }, [active, tv, leaveTv]);
  useEffect(() => {
    if (!tv) return;
    const key = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape" && !recording) leaveTv();
    };
    const sync = () => { if (!document.fullscreenElement) leaveTv(); };
    document.addEventListener("keydown", key);
    document.addEventListener("fullscreenchange", sync);
    return () => {
      document.removeEventListener("keydown", key);
      document.removeEventListener("fullscreenchange", sync);
    };
  }, [tv, leaveTv, recording]);
  const [filters, setFilters] = useState<Record<typeof level, TapeFilter>>({
    citizen: "100k", operator: "10k", analyst: "all",
  });
  const filter = filters[level];
  const listRef = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const clear = () => listRef.current?.querySelectorAll("[data-impact]").forEach((row) => row.removeAttribute("data-impact"));
    if (calmMode) clear();
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    preference.addEventListener("change", clear);
    document.addEventListener("visibilitychange", clear);
    return () => {
      preference.removeEventListener("change", clear);
      document.removeEventListener("visibilitychange", clear);
    };
  }, [calmMode]);
  const markImpact = useCallback((id: string) => {
    const row = listRef.current?.querySelector<HTMLElement>(`[data-liq-id="${CSS.escape(id)}"]`);
    if (row) row.dataset.impact = "true";
  }, []);
  const [guideOpen, setGuideOpen] = useState(false);
  useEffect(() => {
    if (!focused || tv || recording) return;
    function restore(e: globalThis.KeyboardEvent) {
      if (e.key !== "Escape" || e.defaultPrevented || document.querySelector("dialog[open]")) return;
      setFocused(false);
      focusButton.current?.focus({ preventScroll: true });
    }
    window.addEventListener("keydown", restore);
    return () => window.removeEventListener("keydown", restore);
  }, [focused, tv, recording]);
  const [heroFlash, setHeroFlash] = useState<"up" | "down" | null>(null);
  const prevHeroRef = useRef<number | null>(null);

  const [candlesByCoin, setCandlesByCoin] = useState<
    Partial<Record<FrenteCoin, FrenteCandle[]>>
  >(() => ({ [initialCoin]: initialCandles }));
  const [minuteCandlesByCoin, setMinuteCandlesByCoin] = useState<
    Partial<Record<FrenteCoin, FrenteCandle[]>>
  >({});
  useEffect(() => {
    if (!active) return;
    const controllers = new Map<string, AbortController>();
    const load = (interval: "1m" | "5m", limit: number) => {
      if (document.hidden || controllers.has(interval)) return;
      const controller = new AbortController();
      controllers.set(interval, controller);
      void fetch(`/api/frente/candles?coin=${coin}&interval=${interval}&limit=${limit}`, {
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]),
      })
        .then((response) => response.ok ? response.json() as Promise<{ bars?: FrenteCandle[] }> : null)
        .then((data) => {
          const bars = data?.bars;
          if (controller.signal.aborted || !bars?.length) return;
          const update = interval === "1m" ? setMinuteCandlesByCoin : setCandlesByCoin;
          update((previous) => ({ ...previous, [coin]: bars }));
        })
        .catch(() => undefined)
        .finally(() => {
          if (controllers.get(interval) === controller) controllers.delete(interval);
        });
    };
    const refresh = () => { load("1m", 90); load("5m", 288); };
    const onVisibility = () => {
      if (document.hidden) {
        controllers.forEach((controller) => controller.abort());
        controllers.clear();
      } else refresh();
    };
    refresh();
    const minuteTimer = setInterval(() => load("1m", 90), 60_000);
    const fiveMinuteTimer = setInterval(() => load("5m", 288), 5 * 60_000);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearInterval(minuteTimer);
      clearInterval(fiveMinuteTimer);
      document.removeEventListener("visibilitychange", onVisibility);
      controllers.forEach((controller) => controller.abort());
    };
  }, [active, coin]);
  const [heatmapByCoin, setHeatmapByCoin] = useState<
    Partial<Record<FrenteCoin, HeatmapData | null>>
  >(() => ({ [initialCoin]: expandHeat(initialHeatmap) }));
  // histórico 24 h da faixa de volume (Binance, minuto a minuto), carregado uma vez por moeda
  const [flowHistoryByCoin, setFlowHistoryByCoin] = useState<Partial<Record<FrenteCoin, FlowBucket[]>>>({});
  useEffect(() => {
    if (!active || flowHistoryByCoin[coin]) return;
    let alive = true;
    const controller = new AbortController();
    fetch(`/api/frente/orderflow?coin=${coin}&res=1m`, { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${r.status}`))))
      .then((d: { buckets?: FlowBucket[] }) => {
        if (alive) setFlowHistoryByCoin((prev) => ({ ...prev, [coin]: d.buckets ?? [] }));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
      controller.abort();
    };
  }, [active, coin, flowHistoryByCoin]);

  const requestedRef = useRef<Set<FrenteCoin>>(new Set([initialCoin]));

  useEffect(() => {
    const c = coin;
    const requested = requestedRef.current;
    if (!active || requested.has(c)) return;
    requested.add(c);
    const controller = new AbortController();
    const { signal } = controller;

    const heatRequest = fetch(`/api/frente/lqheat?coin=${c}&packed=1`, { signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${r.status}`))))
      .then((d) => {
        if (signal.aborted) return;
        const heat = expandHeat(d.heatmap ?? null);
        if (heat) {
          setHeatmapByCoin((prev) => ({ ...prev, [c]: heat }));
          return;
        }
        throw new Error("no lq heat");
      })
      .catch(() => {
        if (signal.aborted) return;
        return fetch(`/api/frente/heatmap?coin=${c}`, { signal })
          .then((r2) => (r2.ok ? r2.json() : Promise.reject(new Error(`${r2.status}`))))
          .then((d2) => {
            if (!signal.aborted) setHeatmapByCoin((prev) => ({ ...prev, [c]: d2.heatmap ?? null }));
          })
          .catch(() => undefined);
      });
    let finished = false;
    void heatRequest.then(() => { finished = true; });
    return () => {
      controller.abort();
      if (!finished) requested.delete(c);
    };
  }, [active, coin]);

  const onCoinChange = useCallback(
    (c: FrenteCoin) => {
      if (!active) return;
      setCoin(c);
      if (typeof window !== "undefined") {
        const url = new URL(window.location.href);
        url.searchParams.set("moeda", c);
        window.history.replaceState(null, "", url.toString());
      }
    },
    [active],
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

  const prices = useFrentePrices(seedPrices, active);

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
  const hl = useHyperliquidLive("HYPE", hlSeed, { enabled: active });
  const battle = useLiquidateBattle(coin, active);

  // Reserva se o liquidate.fun cair (ou não arrancar): liquidações pelo stream público
  // forceOrder da Binance e volume pelos trades da Binance (Hyperliquid na HYPE) —
  // fontes da lista aprovada. O calor já tem reserva própria (modelo OI × alavancagem).
  const fallbackOn = battle.fallback || !battle.supported;
  const hasBoard = !fallbackOn && battle.lastMessageAt != null;
  // Com fotografias, o que muda ao segundo vem sempre directo da bolsa; em modo
  // "live" só quando o stream pára.
  const venueFeeds = SNAPSHOTS || fallbackOn;
  const fbLiq = useForceLiquidations({
    enabled: active && venueFeeds,
    symbols: [FRENTE_COIN_CONFIG[coin].binanceSymbol as ForceLiqSymbol],
  });
  const fbFlow = useOrderflow(coin, NO_BUCKETS, { enabled: active && venueFeeds, onTrade: book.trade });
  const pressure = useMemo(() => observedPressure(fbFlow, coin), [fbFlow, coin]);
  const chartBattle = useMemo(
    () => (venueFeeds ? { ...battle, flowFrames: fbFlow.frames, flowBuckets: fbFlow.buckets } : battle),
    [venueFeeds, battle, fbFlow.frames, fbFlow.buckets],
  );

  useVisiblePoll(async (signal) => {
    try {
      const r = await fetch("/api/frente/context", {
        signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
      });
      if (!r.ok) throw new Error(String(r.status));
      const next: BoardContext = await r.json();
      if (!next?.context || !FRENTE_COINS.every((c) => next.seeds?.[c])) throw new Error("invalid context");
      if (!signal.aborted) setBoard(next);
    } catch {
      if (!signal.aborted) {
        setBoard((prev) => ({
          ...prev,
          context: {
            ...prev.context,
            marketStale: true,
            sentimentStale: true,
            etfStale: true,
          },
        }));
      }
    }
  }, 60_000, active, session > 0);

  const coinRef = useRef(coin);
  useEffect(() => {
    coinRef.current = coin;
  }, [coin]);

  useVisiblePoll(async (signal) => {
    const asset = coin;
    if (!LQFUN_COINS.includes(asset)) return;
    // The 5m archive is aligned to the exchange clock, not the page load.
    // Check expiry locally and retry a late publication on the next poll.
    const archive = heatmapByCoin[asset];
    const last = archive?.strips.at(-1)?.time;
    if (archive?.source === "liquidate-fun" && last && (last + 300) * 1000 > Date.now()) return;
    let heat: HeatmapData | null = null;
    try {
      const r = await fetch(`/api/frente/lqheat?coin=${asset}&packed=1`, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
      });
      if (!r.ok) throw new Error(String(r.status));
      const d = (await r.json()) as { heatmap?: HeatmapData | PackedHeat | null };
      heat = expandHeat(d.heatmap ?? null);
      if (!heat) throw new Error("no lq heat");
    } catch {
      if (signal.aborted || asset !== coinRef.current) return;
      try {
        const r = await fetch(`/api/frente/heatmap?coin=${asset}`, {
          signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
        });
        if (!r.ok) return;
        const d = (await r.json()) as { heatmap?: HeatmapData | null };
        heat = d.heatmap ?? null;
      } catch {
        return;
      }
    }
    if (!signal.aborted && heat && asset === coinRef.current) {
      setHeatmapByCoin((prev) => ({ ...prev, [asset]: heat }));
    }
  }, 30_000, active, session > 0);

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
        ? (hl.ctx?.lastUpdate ? hl.ctx.fundingAnnualized : seed.fundingAnnualized)
        : prices.ticks[coin]?.fundingRate != null
          ? prices.ticks[coin]!.fundingRate! * 3 * 365 * 100
          : seed.fundingAnnualized;

  const liveOi =
    battle.troops?.oiAll ??
    battle.troops?.oi ??
    (cfg.venue === "hyperliquid" && hl.ctx?.lastUpdate ? hl.ctx.openInterestUsd : seed.openInterestUsd);
  const troops = battle.troops;
  const hour = troops?.oiAll != null ? troops.oiAll1h : troops?.oi != null ? troops.oi1h : null;
  const oiChange = typeof hour === "number" ? hour : hour?.pct;

  const directLiqs = useMemo(() => {
    const symbol = FRENTE_COIN_CONFIG[coin].binanceSymbol;
    return venueFeeds ? fbLiq.events.filter((e) => e.symbol === symbol).map(fromForceLiq) : [];
  }, [coin, venueFeeds, fbLiq.events]);
  const tapeEvents = useMemo<TapeEvent[]>(() => {
    return mergeTape(fallbackOn ? [] : battle.liquidations, directLiqs).map((e) => ({
      id: e.id,
      ts: e.ts,
      side: e.side,
      price: e.p,
      usd: e.usd,
      venue: e.venue,
      symbol: e.sym,
      est: e.est,
    }));
  }, [directLiqs, fallbackOn, battle.liquidations]);
  const chartEvents = useMemo(() => tapeEvents.map((e) => ({ ...e, p: e.price })), [tapeEvents]);

  const fbState = t(`conn.${fbLiq.connection}`);
  const reserveSrc = fbLiq.connection === "live" ? "Binance" : `Binance · ${fbState}`;

  // Manchete do dia: veredicto curto + frase de suporte, sempre a partir de dados reais
  // (liquidações 24h, variação do dia, alavancagem estimada a ±2 %). Correlação, nunca causa.
  const longs24 = battle.casualties?.L24 ?? null;
  const shorts24 = battle.casualties?.S24 ?? null;
  const chg = seed.change24h;
  const headline = useMemo(() => {
    if (!hasBoard) {
      return fallbackOn
        ? {
            head: t("hlFallback"),
            sub:
              venueFeeds && fbLiq.connection === "live"
                ? t("hlFallbackLive")
                : t("hlFallbackWaiting", { state: fbState }),
            tone: "",
          }
        : { head: t("hlWaiting"), sub: t("battleSentenceFallback", { coin }), tone: "" };
    }
    if (longs24 == null || shorts24 == null) {
      return { head: t("hlPartial"), sub: t("hlPartialNote", { coin }), tone: "" };
    }
    if (longs24 === 0 && shorts24 === 0) {
      return { head: t("hlZero"), sub: t("hlZeroSub", { src: t("srcLiquidate"), coin }), tone: "" };
    }
    const usd = (v: number) => formatNumber(v, fl, { compact: true, currency: "USD", decimals: 1 });
    const kind = shorts24 > longs24 * 1.25 ? "shorts" : longs24 > shorts24 * 1.25 ? "longs" : "both";
    const head = t.rich(kind === "shorts" ? "hlShorts" : kind === "longs" ? "hlLongs" : "hlBoth", {
      side: (text) => <em>{text}</em>,
    });
    const main = Math.max(longs24, shorts24);
    const sub = kind === "both"
      ? t("hlSubBoth", { total: usd(longs24 + shorts24), longs: usd(longs24), shorts: usd(shorts24) })
      : t("hlSub", {
          main: usd(main),
          share: formatPct((100 * main) / (longs24 + shorts24), 1, fl, false),
          coin,
        });
    let estimate: string | null = null;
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
        estimate = t(side === "shorts" ? "hlRiskShorts" : "hlRiskLongs", { risk: usd(risk) });
      }
    }
    return { head, sub, estimate, tone: "" };
  }, [hasBoard, fallbackOn, venueFeeds, fbLiq.connection, fbState, coin, longs24, shorts24, battle.heat, livePrice, fl, t]);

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
    return Number.isNaN(p)
      ? d
      : new Date(p).toLocaleDateString(tz, { day: "2-digit", month: "2-digit", timeZone: "UTC" });
  };
  const venueName = cfg.venue === "hyperliquid" ? "Hyperliquid" : "Binance";
  const tickAt = cfg.venue === "hyperliquid" ? hl.ctx?.lastUpdate : prices.ticks[coin]?.lastUpdate;
  useEffect(() => {
    const now = Date.now();
    const quote = venueTickLive && tickAt && now - tickAt < 15_000 && venueLivePrice != null
      ? { value: venueLivePrice, at: tickAt, source: venueName } : null;
    book.update(coin, {
      quote, boardAt: hasBoard ? battle.lastMessageAt : null,
      direct: venueFeeds && fbLiq.connection === "live",
      flow: venueFeeds && fbFlow.coin === coin && fbFlow.connection === "live",
      board: battle.liquidations, live: directLiqs, walls: battle.battleEvents,
    }, now);
  }, [book, coin, tickAt, venueTickLive, venueLivePrice, venueName, hasBoard, battle,
    venueFeeds, fbLiq.connection, fbFlow.coin, fbFlow.connection, directLiqs]);
  const liveAt = battle.lastMessageAt;
  const srcLq = t("srcLiquidate");
  // "em directo" só com a ligação viva — o preço do servidor no arranque também é um preço
  const priceSrc =
    battle.price != null && !usesVenuePrice
      ? t("vitalWhen", { src: srcLq, time: fmtTime(battle.priceAt) })
      : venueTickLive && active
        ? t("vitalLive", { src: venueName })
        : venueTickLive
          ? t("vitalWhen", { src: venueName, time: fmtTime(tickAt) })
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
      : hasBoard
        ? t("vitalNoData")
        : battle.connection === "unsupported"
          ? t("vitalNoData")
          : t("vitalConnecting");
  const sessionTime = `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, "0")}`;
  const boardTotalsComplete = longs24 != null && shorts24 != null;
  const oiScope =
    battle.troops?.oiAll != null
      ? battle.troops.oiAllVenues
        ? t("vitalOiAll", { n: battle.troops.oiAllVenues })
        : t("vitalOiAgg")
      : battle.troops?.oi != null
        ? t("vitalOiSingle")
        : t("vitalOiOne", { venue: venueName });
  const oiWhen = troops?.oiAll != null || troops?.oi != null
    ? t("vitalWhen", { src: srcLq, time: fmtTime(liveAt) })
    : liveOi != null
      ? cfg.venue === "hyperliquid" && hl.ctx?.lastUpdate
        ? t("vitalWhen", { src: venueName, time: fmtTime(hl.ctx.lastUpdate) })
        : t("vitalWhenLoad", { src: venueName })
      : t("vitalNoData");
  const etfM = context.etfNetFlowUsdM;

  return (
    <MotionProvider readings={readings} realizedVolPct={volRealizedPct}>
      <div ref={deskRef} className={`cl-shell ${styles.desk}`} data-focus={focused && !tv} data-tv={tv} data-level={level} data-calm={calmMode} data-testid="frente-board" onKeyDown={navigateTabs}>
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
        <section className="cl-area-stage" aria-labelledby="warzone-heading">
          {/* Cabeçalho do activo + 3 vistas originais CLAREZA */}
          <header className="cl-stage-head">
            <div className="cl-stage-identity">
              <div className={styles.quote}>
                <span className={styles.instrument} aria-hidden="true">
                  {assetNames[coin]} / {coin} · USD
                </span>
                <div className="cl-stage-price-row">
                  <h1
                    id="warzone-heading"
                    className={`cl-hero-price${heroFlash === "up" ? " is-tick-up" : heroFlash === "down" ? " is-tick-down" : ""}`}
                    data-testid="warzone-price"
                  >
                    <span className="sr-only">Warzone · {coin} </span>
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
                      <small>24 h</small>
                    </span>
                  )}
                </div>
                {priceSrc && (
                  <p className="cl-hero-src" suppressHydrationWarning>
                    {boardTime && boardTotalsComplete && battle.price != null && !usesVenuePrice
                      ? t("boardAt", { src: srcLq, time: boardTime })
                      : priceSrc}
                    {boardTime && (!boardTotalsComplete || usesVenuePrice || battle.price == null)
                      ? ` · ${boardTotalsComplete ? t("boardAt", { src: srcLq, time: boardTime }) : t("boardShort", { time: boardTime })}`
                      : ""}
                  </p>
                )}
              </div>
              <div data-testid="battle-narrative" className={styles.reading}>
                <h2 className={`cl-headline ${headline.tone}`}>{headline.head}</h2>
                <p className="cl-stage-summary">{headline.sub}</p>
                {headline.estimate && (
                  <p className={styles.estimate}>
                    <span>{t("hlEstimate")}</span> {headline.estimate}
                  </p>
                )}
              </div>
            </div>

            <div className="cl-stage-controls">
              {level !== "citizen" && (
              <div className="cl-mode-seg" role="tablist" aria-label={t("desk.views")}>
                {(
                  [
                    ["topology", t("desk.map")],
                    ["recap", t("lq.tab")],
                    ["flow", t("desk.flow")],
                    ["intel", t("desk.intel")],
                    ["whales", t("desk.whales")],
                  ] as const
                ).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    role="tab"
                    tabIndex={stageMode === k ? 0 : -1}
                    aria-selected={stageMode === k}
                    aria-label={label}
                    onClick={() => setStageMode(k)}
                    className={stageMode === k ? "is-active" : ""}
                  >
                    <span className="cl-mode-long">{label}</span>
                    <span className="cl-mode-short">{t(`desk.short.${k}`)}</span>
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
                <ControlIcon name="guide" />
                {t("desk.guide")}
              </button>
              <button
                type="button"
                aria-label={calmMode ? t("calmModeOn") : t("calmModeOff")}
                aria-pressed={calmMode}
                onClick={() => setCalmMode((v) => !v)}
                className={`cl-calm-btn${calmMode ? " is-active" : ""}`}
                title={t("calmModeHint")}
              >
                <ControlIcon name={calmMode ? "play" : "pause"} />
                <span>{calmMode ? t("calmModeOn") : t("calmModeOff")}</span>
              </button>
              {!tv && (
                <button type="button" className="cl-stage-focus" ref={focusButton}
                  data-testid="stage-focus" aria-pressed={focused}
                  title={directory(focused ? "restore" : "focus")}
                  aria-label={directory(focused ? "restore" : "focus")}
                  onClick={() => setFocused((value) => !value)}>
                  <ControlIcon name={focused ? "restore" : "focus"} />
                </button>
              )}
              <button type="button" ref={tvRef} className="cl-tv" data-testid="tv-toggle"
                aria-label={t(tv ? "desk.exit" : "desk.tv")} title={t(tv ? "desk.exit" : "desk.tv")}
                aria-pressed={tv} disabled={!active && !tv} onClick={() => {
                  if (tv) return leaveTv();
                  setTv(true);
                  // Em navegadores sem Fullscreen API, a própria mesa ocupa a janela.
                  void deskRef.current?.requestFullscreen?.().catch(() => undefined);
                }}>
                <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                  <path d={tv ? "M1 5h4V1M11 1v4h4M15 11h-4v4M5 15v-4H1" : "M1 6V1h5M10 1h5v5M15 10v5h-5M6 15H1v-5"} />
                </svg>
                <span>{t(tv ? "desk.exit" : "desk.tv")}</span>
              </button>
              {active ? (
                <span className="cl-countdown" data-testid="warzone-session-clock" aria-live={remaining === 60 ? "polite" : "off"}>
                  <ControlIcon name="timer" />
                  <span>{t("sessionLimit.remaining", { time: sessionTime })}</span>
                  <b aria-hidden="true">{sessionTime}</b>
                </span>
              ) : (
                <>
                  <span role="status" data-testid="warzone-session-paused">
                    {t("sessionLimit.paused", { time: fmtTime(usesVenuePrice ? tickAt : battle.price != null ? battle.priceAt : tickAt || Date.parse(context.marketUpdatedAt ?? "")) })}
                  </span>
                  <button type="button" className="cl-tv" onClick={() => {
                    setRemaining(SESSION_SECONDS);
                    setSession((value) => value + 1);
                  }}>{t("sessionLimit.resume")}</button>
                </>
              )}
            </div>
          </header>

          {guideOpen && (
            <div className="cl-guide-panel" role="region" aria-label={t("desk.guideTitle")}>
              <div className="cl-guide-head">
                <strong>{t("desk.guideTitle")}</strong>
                <button type="button" onClick={() => setGuideOpen(false)} aria-label={t("desk.close")}>
                  ✕
                </button>
              </div>
              <div className="cl-guide-grid">
                <div>
                  <b>{t("desk.heat")}</b>
                  <p>{t("desk.heatBody")}</p>
                </div>
                <div>
                  <b>{t("desk.walls")}</b>
                  <p>{t("desk.wallsBody")}</p>
                </div>
                <div>
                  <b>{t("desk.flow")}</b>
                  <p>{t("desk.flowBody")}</p>
                </div>
                <div>
                  <b>{t("guideColorsTitle")}</b>
                  <p>{t("guideColorsBody")}</p>
                </div>
                <div>
                  <b>Open Interest &amp; Funding</b>
                  <p>{t("desk.oiBody")}</p>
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
                    fallbackSrc={fallbackOn ? reserveSrc : undefined}
                    boardTime={boardTime}
                    flowSrc={flowSrc}
                    flowHistory={flowHistoryByCoin[coin]}
                    hlTriggers={hlTriggers?.coin === coin ? hlTriggers : null}
                    candles={candles}
                    minuteCandles={minuteCandlesByCoin[coin]}
                    heatmap={heatmap}
                    livePrice={livePrice}
                    quoteAt={!active ? null : usesVenuePrice || battle.price == null
                      ? (venueTickLive ? tickAt ?? null : null)
                      : battle.connection === "live" ? battle.priceAt : null}
                    calmMode={!active || calmMode || !!recording}
                    liquidations={chartEvents}
                    minUsd={tapeLimits[filter]}
                    onImpact={markImpact}
                  />
                ) : (
                  <div className="flex h-full items-center justify-center">
                    <p className="text-[0.8125rem] text-[#8b95a5]">{t("canvasWaiting")}</p>
                  </div>
                )}
              </div>
            )}
            {stageMode === "recap" && <RecapStage coin={coin} enabled={active} onReturn={() => {
              setStageMode("topology");
              deskRef.current?.querySelector<HTMLButtonElement>(".cl-mode-seg button")?.focus();
            }} />}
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

          {stageMode === "topology" && venueFeeds && (
            <div className="cl-pressure" data-testid="observed-pressure">
              <span>{t("desk.pressure")} · {venueName}{pressure && ` · ${fmtTime(pressure.at)}`}
                {pressure && pressure.seconds < 58 && <small> · {t("desk.sample", { seconds: pressure.seconds })}</small>}
              </span>
              {pressure ? (
                <>
                  <strong className="is-up">▲ {t("desk.buys")} {formatPct(100 * pressure.share, 1, fl, false)}</strong>
                  <div className="cl-pressure-track" aria-hidden="true">
                    <i style={{ transform: `scaleX(${pressure.share})` }} />
                  </div>
                  <strong className="is-down">{formatPct(100 * (1 - pressure.share), 1, fl, false)} {t("desk.sells")} ▼</strong>
                  <span className="cl-cvd" title={t("desk.cvdHint")}>{t("desk.cvd")} <b className={pressure.delta < 0 ? "is-down" : pressure.delta > 0 ? "is-up" : ""}>
                    {formatNumber(pressure.delta, fl, { sign: true, compact: true, currency: "USD" })}
                  </b></span>
                </>
              ) : <span>{t("desk.waiting")}</span>}
            </div>
          )}

          {/* Analista: leitura densa do que estava escondido nos separadores */}
          {level === "analyst" && stageMode === "topology" && (
            <AnalystStrip battle={chartBattle} livePrice={livePrice} hlTriggers={hlTriggers?.coin === coin ? hlTriggers : null} triggersFailed={hlTriggersFailed === coin} />
          )}

          {/* Barra inferior de vitais sempre visível com tooltips em PT-PT */}
          <footer className={`cl-vitals-bar${level === "citizen" ? " is-compact" : ""}`} data-testid="market-vitals-bar">
            <div
              className="cl-vital-item"
              title={t("desk.liqHint")}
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
              {longs24 != null && shorts24 != null && longs24 + shorts24 > 0 && (
                <div className="cl-liq-meter" aria-hidden="true">
                  <i style={{ transform: `scaleX(${longs24 / (longs24 + shorts24)})` }} />
                </div>
              )}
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
                {oiChange != null && <span className={`cl-vital-sub ${oiChange < 0 ? "is-down" : oiChange > 0 ? "is-up" : ""}`}>
                  {formatPct(oiChange * 100, 2, fl)} 1 h
                </span>}
              </div>
              {liveFunding != null && (
                <>
                  <span className={`cl-vital-sub ${liveFunding < 0 ? "is-down" : liveFunding > 0 ? "is-up" : ""}`}>
                    {t("vitalFundingYear", {
                      value: formatNumber(liveFunding, fl, { decimals: 1, sign: true }),
                    })}
                  </span>
                  <FundingScale rate={liveFunding} />
                </>
              )}
              <span className="cl-vital-when" suppressHydrationWarning>
                {oiScope} · {oiWhen}
              </span>
            </div>
            )}

            <div
              className="cl-vital-item cl-sentiment"
              title={t("desk.fearHint")}
            >
              <span className="cl-vital-k">{t("vitalFng")}</span>
              <div className="cl-vital-v">
                {fng != null && <FearDial value={fng} />}
                <strong>{fng ?? "—"}</strong>
              </div>
              <span className="cl-vital-sub">{fngWord}</span>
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
              {context.btcDominance != null && context.btcDominance >= 0 && context.btcDominance <= 100 && (
                <div className="cl-dominance" aria-hidden="true">
                  <i style={{ transform: `scaleX(${context.btcDominance / 100})` }} />
                </div>
              )}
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
                <strong className={etfM == null || etfM === 0 ? "" : etfM > 0 ? "is-up" : "is-down"}>
                  {etfM != null && etfM !== 0 && (
                    <span className="cl-vital-arrow" aria-hidden="true">
                      {etfM > 0 ? "▲ " : "▼ "}
                    </span>
                  )}
                  {etfM != null
                    ? formatNumber(Math.abs(etfM) * 1e6, fl, { compact: true, currency: "USD", decimals: 1 })
                    : "—"}
                </strong>
                {etfM != null && (
                  <span className="cl-vital-sub">
                    {etfM === 0 ? t("vitalEtfFlat") : etfM > 0 ? t("vitalEtfIn") : t("vitalEtfOut")}
                  </span>
                )}
              </div>
              <EtfHistory sessions={context.etfSessions} />
              <span className={`cl-vital-when${context.etfStale ? " is-stale" : ""}`}>
                {etfM != null || context.etfLastDay
                  ? t("vitalWhenDay", { src: "Farside", day: fmtDay(context.etfLastDay) })
                  : t("vitalNoData")}
                {etfM == null && context.etfLastDay ? ` · ${t("vitalEtfPartial")}` : ""}
                {context.etfStale ? ` · ${t("vitalStale")}` : ""}
              </span>
            </div>
            )}
          </footer>
        </section>

        {/* Coluna Direita (~28%) — Feed de Inteligência Versátil */}
        <aside className="cl-area-rail">
          <div className="cl-rail-switch" role="tablist" aria-label={t("desk.rail")}>
            {(
              [
                ["split", t("desk.split")],
                ["liqs", t("desk.liqs")],
                ["wire", t("desk.news")],
                ["session", t("session.tab")],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                role="tab"
                tabIndex={railMode === k ? 0 : -1}
                aria-selected={railMode === k}
                onClick={() => setRailMode(k)}
                className={railMode === k ? "is-active" : ""}
              >
                {label}
              </button>
            ))}
          </div>

          <div className={`cl-rail-stack is-${railMode}${level === "analyst" ? " is-analyst" : ""}`}>
            {railMode === "session" && <SessionPanel key={coin} coin={coin} book={book} venue={venueName} onReplay={setRecording} />}
            {(railMode === "split" || railMode === "liqs") && (
              <div className="cl-rail-pane cl-rail-liqs">
                <LiquidationTape
                  key={level}
                  listRef={listRef}
                  filter={filter}
                  onFilter={(next) => setFilters((prev) => ({ ...prev, [level]: next }))}
                  events={tapeEvents}
                  casualties={battle.casualties}
                  dispatches={battle.battleEvents}
                  aggregate={hasBoard}
                  venueLive={active && venueFeeds && fbLiq.connection === "live"}
                  connectionLabel={
                    fallbackOn
                      ? t("connFallback", { src: reserveSrc })
                      : boardTime
                        ? t(fbLiq.connection === "live" ? "tapeLiveBoard" : "boardShort", { time: boardTime })
                      : t(`conn.${battle.connection === "unsupported" ? "offline" : battle.connection}`)
                  }
                />
              </div>
            )}
            {railMode !== "liqs" && (
              <div className="cl-rail-pane cl-rail-wire" style={railMode === "session" ? { display: "none" } : undefined}>
                <LiveWirePanel initialFeed={initialWire} activeCoin={coin} onFeed={book.headlines} enabled={active} />
              </div>
            )}
          </div>
        </aside>
        {recording && <Replay coin={coin} recording={recording} venue={venueName} close={() => setRecording(null)} />}
      </div>
    </MotionProvider>
  );
}
