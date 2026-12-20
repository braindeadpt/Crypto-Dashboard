"use client";

import { ControlIcon } from "@/components/brand/ControlIcon";
import type { HlTriggersView } from "@/lib/frente/lqTriggers";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useLocale, useTranslations } from "next-intl";
import { formatNumber, formatPct, type FormatLocale } from "@/lib/format";
import type { FlowBucket } from "@/lib/frente/orderflowAgg";
import { useMotion } from "@/lib/motion/useMotion";
import { useExpertise } from "@/components/expertise/ExpertiseProvider";
import type { ExpertiseLevel } from "@/lib/expertise";
import { FRENTE_COIN_CONFIG, type FrenteCoin } from "@/lib/frente/coins";
import { chartSeries } from "@/lib/frente/chartSeries";
import { heatRadius, liveColumns, readHeatGrid, type HeatColumn } from "@/lib/frente/liveHeat";
import { heatIndexAt, heatWindow } from "@/lib/frente/heatWindow";
import type { FrenteCandle } from "@/lib/frente/candles";
import type { HeatmapData } from "@/lib/frente/heatmapTypes";
import type { LqBattleState } from "@/lib/hooks/useLiquidateBattle";
import { createImpactGate, IMPACT_WINDOW_MS } from "@/lib/frente/lqMerge";

/**
 * CLAREZA TOPOLOGIA DE LIQUIDEZ — Visualização 100% original.
 * - Vista "Curva Temporal": fita de preço preenchida em área gradiente luminosa
 *   (ticks reais ao segundo), campo topográfico de liquidez com isolinhas,
 *   etiquetas flutuantes arredondadas para muralhas e ímanes de liquidação,
 *   choques de liquidações em tempo real e onda de pulso em espelho na base.
 * - Vista "Perfil de Preço": distribuição por preço + áreas cumulativas suaves
 *   (Longs em esmeralda à esquerda, Shorts em carmesim à direita) + picos etiquetados.
 */

type SpawnLiq = {
  id: string;
  ts: number;
  p: number;
  usd: number;
  side: "long" | "short";
  venue?: string;
  est?: boolean;
};

type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  color: string;
};

type Ring = { x: number; y: number; r1: number; life: number; max: number; color: string };
type Flash = { x: number; y: number; r: number; life: number; max: number; color: string };
type FloatText = {
  x: number;
  y: number;
  txt: string;
  sub?: string;
  color: string;
  life: number;
  max: number;
};
type Spark = {
  x: number;
  y: number;
  vy: number;
  vx: number;
  len: number;
  life: number;
  max: number;
  color: string;
  label?: string;
};
type Layers = { heat: boolean; sparks: boolean; walls: boolean; clusters: boolean; options: boolean };

/** Densidade pelo dial: Essencial mostra só o que pesa, Analista mostra tudo. */
const DENSITY: Record<
  ExpertiseLevel,
  { labels: number; walls: number; clustersPerSide: number }
> = {
  citizen: { labels: 3, walls: 2, clustersPerSide: 1 },
  operator: { labels: 4, walls: 5, clustersPerSide: 3 },
  analyst: { labels: 6, walls: 6, clustersPerSide: 4 },
};
type ViewMode = "curve" | "profile";

const WINDOWS = [
  { key: "LIVE", ms: 5 * 60_000 },
  { key: "15M", ms: 15 * 60_000 },
  { key: "1H", ms: 60 * 60_000 },
  { key: "4H", ms: 4 * 60 * 60_000 },
  { key: "24H", ms: 24 * 60 * 60_000 },
] as const;

const ZOOMS = [
  { key: "Auto", pct: 0 },
  { key: "±2%", pct: 0.02 },
  { key: "±5%", pct: 0.05 },
  { key: "±10%", pct: 0.1 },
  { key: "±15%", pct: 0.15 },
] as const;

// Espectro térmico da casa (Índigo → Azul CLAREZA → Azul claro → Ciano). Fica de propósito
// longe do verde/rosa, que são reservados ao efeito no preço, e longe das bandas âmbar/creme do
// liquidate.fun. Sem branco no topo: em Papel o quente tem de continuar visível. A intensidade
// vem do alfa (k × 200).
const HEAT_STOPS: [number, [number, number, number]][] = [
  [0, [34, 43, 91]],
  [0.4, [66, 79, 181]],
  [0.68, [103, 119, 255]],
  [1, [160, 224, 255]],
];

function heatRGB(t: number): readonly [number, number, number] {
  const x = Math.max(0, Math.min(1, t));
  let i = 0;
  while (i < HEAT_STOPS.length - 2 && x > HEAT_STOPS[i + 1][0]) i++;
  const [t0, a] = HEAT_STOPS[i];
  const [t1, b] = HEAT_STOPS[i + 1];
  const f = (x - t0) / Math.max(1e-4, t1 - t0);
  return [
    Math.round(a[0] + (b[0] - a[0]) * f),
    Math.round(a[1] + (b[1] - a[1]) * f),
    Math.round(a[2] + (b[2] - a[2]) * f),
  ] as const;
}

function hexA(hex: string, a: number): string {
  const m = hex.trim().match(/^#([0-9a-f]{6})$/i);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v));
}

function niceStep(range: number): number {
  const target = range / 6;
  const mag = Math.pow(10, Math.floor(Math.log10(Math.max(target, 1e-9))));
  for (const mult of [1, 2, 2.5, 5, 10]) if (mag * mult >= target) return mag * mult;
  return mag * 10;
}

function drawRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

/** Colour encodes USD per price unit. A bin twice as wide is not twice as bright.
 * Each strip keeps its own price grid, including when the board recentres. */
function paintLiveHeat(
  ctx: CanvasRenderingContext2D, columns: HeatColumn[],
  x: (ms: number) => number, y: (price: number) => number,
  lo: number, hi: number, light: boolean, dpr: number,
) {
  const visible = columns.map(column => {
    const { top, step, usd } = column;
    const first = Math.max(0, Math.ceil((top - hi) / step));
    const last = Math.min(usd.length - 1, Math.floor((top - lo) / step));
    return { column, first, last };
  });
  let peak = 0;
  for (const { column, first, last } of visible) {
    for (let i = first; i <= last; i++) {
      const density = column.usd[i] / column.step;
      if (Number.isFinite(density)) peak = Math.max(peak, density);
    }
  }
  if (!peak) return;
  const px = (value: number) => Math.round(value * dpr) / dpr;
  for (const { column, first, last } of visible) {
    const { top, step, usd } = column;
    const left = px(x(column.from));
    const width = px(x(column.until)) - left;
    if (width <= 0) continue;
    const binHeight = Math.abs(y(top - step) - y(top));
    for (let i = first; i <= last; i++) {
      // Shared logarithmic density scale keeps smaller board bins visible
      // alongside coarse archive bins. A zero is always transparent.
      const intensity = Math.log1p(36 * usd[i] / step / peak) / Math.log1p(36);
      if (!(intensity > .045) || !Number.isFinite(intensity)) continue;
      const cy = y(top - i * step);
      const [r, g, b] = heatRGB(intensity);
      const color = light ? "28,69,166" : r + "," + g + "," + b;
      // The centre line locates the actual level even at high magnification.
      const thickness = clamp(binHeight * .68, 1 / dpr, 8);
      ctx.fillStyle = "rgba(" + color + "," + intensity * (light ? .36 : .39) + ")";
      ctx.fillRect(left, px(cy - thickness / 2), width, thickness);
      if (binHeight > 4) {
        ctx.fillStyle = "rgba(" + color + "," + intensity * .68 + ")";
        ctx.fillRect(left, px(cy), width, 1);
      }
    }
  }
}

const subscribeHydration = () => () => {};
const hydrated = () => true;
const server = () => false;

export function FrontlineChart({
  coin,
  battle,
  candles,
  minuteCandles,
  heatmap,
  livePrice,
  liquidations,
  minUsd,
  onImpact,
  calmMode = false,
  fallbackSrc,
  boardTime,
  flowSrc,
  quoteAt,
  flowHistory,
  hlTriggers,
}: {
  coin: FrenteCoin;
  battle: LqBattleState;
  candles: FrenteCandle[];
  minuteCandles?: FrenteCandle[];
  heatmap: HeatmapData | null;
  livePrice: number | null;
  liquidations: SpawnLiq[];
  minUsd: number;
  onImpact: (id: string) => void;
  calmMode?: boolean;
  /** Fonte de reserva activa quando o stream principal caiu (ex.: "Binance"). */
  fallbackSrc?: string;
  /** Hora do quadro partilhado, quando a página trabalha com fotografias. */
  boardTime?: string | null;
  /** Bolsa única de onde vem o volume; sem valor = agregado. */
  flowSrc?: string;
  /** false enquanto o preço é o do servidor: não se desenha como ponto de agora. */
  quoteAt: number | null;
  /** Últimas 24 h de compras/vendas a mercado, só Binance (1 m) — histórico da faixa de volume. */
  flowHistory?: FlowBucket[];
  /** Analista: stops e take-profits pendentes na Hyperliquid (API paga da liquidate.fun). */
  hlTriggers?: HlTriggersView | null;
}) {
  const t = useTranslations("frente");
  const locale = useLocale();
  const fl: FormatLocale = locale === "pt" ? "pt" : "en";
  const motion = useMotion();
  const { level } = useExpertise();

  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ready = useSyncExternalStore(subscribeHydration, hydrated, server);
  const [viewMode, setViewMode] = useState<ViewMode>("curve");
  const [layersOpen, setLayersOpen] = useState(false);
  const [winIdx, setWinIdx] = useState(2); // 1H
  const [zoomIdx, setZoomIdx] = useState(0); // Auto
  const [choices, setChoices] = useState<Partial<Layers>>({});
  const layers = useMemo<Layers>(() => ({
    heat: true,
    sparks: true,
    walls: level === "analyst",
    clusters: level === "analyst",
    options: false,
    ...choices,
  }), [level, choices]);

  const dataRef = useRef({ battle, candles, minuteCandles, heatmap, livePrice, quoteAt, liquidations, flowHistory, hlTriggers, flowSrc });
  const modeRef = useRef(viewMode);
  const winRef = useRef(winIdx);
  const zoomRef = useRef(zoomIdx);
  const layersRef = useRef(layers);
  const heatBmpRef = useRef<HTMLCanvasElement | null>(null);
  /** Versão Papel: as zonas frias ficam transparentes (no claro viravam um véu lilás). */
  const heatBmpLightRef = useRef<HTMLCanvasElement | null>(null);

  const gateRef = useRef<ReturnType<typeof createImpactGate> | null>(null);
  const seededRef = useRef(false);
  const lastFlowAtRef = useRef<number>(0);
  const queueRef = useRef<SpawnLiq[]>([]);
  const particlesRef = useRef<Particle[]>([]);
  const ringsRef = useRef<Ring[]>([]);
  const textsRef = useRef<FloatText[]>([]);
  const sparksRef = useRef<Spark[]>([]);
  const flashesRef = useRef<Flash[]>([]);
  /** Rasto próprio do preço (1 ponto/s): cobre as falhas do rasto do stream (ex.: reserva activa). */
  const ownTrailRef = useRef<{ t: number; p: number }[]>([]);
  const shakeRef = useRef({ y: 0, v: 0 });
  const agitRef = useRef(motion.agitation);
  const levelRef = useRef<ExpertiseLevel>(level);
  const pinnedRef = useRef(false);
  const clearReadoutRef = useRef<(() => void) | null>(null);
  const mouseRef = useRef<{ x: number; y: number } | null>(null);
  const detailRef = useRef<HTMLSpanElement>(null);
  const layerToggleRef = useRef<HTMLButtonElement>(null);

  const cfg = FRENTE_COIN_CONFIG[coin];
  const decimals = cfg.priceDecimals;
  const subdued = motion.subdued || calmMode;

  const latestAlert = battle.battleEvents.find(
    (ev) => ev.ts && battle.lastMessageAt && Math.abs(battle.lastMessageAt - ev.ts) < 15_000 &&
      (ev.kind === "wall_pulled" || ev.kind === "skirmish" || ev.kind === "cascade"),
  );

  useEffect(() => {
    dataRef.current = { battle, candles, minuteCandles, heatmap, livePrice, quoteAt, liquidations, flowHistory, hlTriggers, flowSrc };
  }, [battle, candles, minuteCandles, heatmap, livePrice, quoteAt, liquidations, flowHistory, hlTriggers, flowSrc]);

  useEffect(() => {
    modeRef.current = viewMode;
  }, [viewMode]);
  useEffect(() => {
    winRef.current = winIdx;
  }, [winIdx]);
  useEffect(() => {
    zoomRef.current = zoomIdx;
  }, [zoomIdx]);
  useEffect(() => {
    layersRef.current = layers;
  }, [layers]);
  useEffect(() => {
    agitRef.current = motion.agitation;
  }, [motion.agitation]);
  useEffect(() => {
    levelRef.current = level;
  }, [level]);

  useEffect(() => {
    gateRef.current = createImpactGate();
    gateRef.current(dataRef.current.liquidations, Date.now(), false);
    seededRef.current = false;
    ownTrailRef.current = [];
  }, [coin]);

  useEffect(() => {
    lastFlowAtRef.current = Date.now();
    queueRef.current = [];
    particlesRef.current = [];
    ringsRef.current = [];
    textsRef.current = [];
    sparksRef.current = [];
    flashesRef.current = [];
    shakeRef.current = { y: 0, v: 0 };
  }, [coin, subdued, viewMode, minUsd, winIdx, zoomIdx]);

  useEffect(() => {
    clearReadoutRef.current?.();
  }, [coin, viewMode, minUsd, winIdx, zoomIdx]);

  const boardReady = battle.lastMessageAt != null && !battle.fallback;
  useEffect(() => {
    const take = gateRef.current;
    if (!take) return;
    // A fita pode montar vazia. A primeira fotografia assíncrona também é histórico.
    if (!seededRef.current && boardReady) take(battle.liquidations, Date.now(), false);
    seededRef.current = boardReady;
    const batch = take(liquidations, Date.now(), !subdued && viewMode === "curve" && !document.hidden);
    for (const event of batch) {
      if (event.usd >= minUsd && Number.isFinite(event.p) && event.p > 0) queueRef.current.push(event);
    }
    if (queueRef.current.length > 60) queueRef.current.splice(0, queueRef.current.length - 60);
  }, [battle.liquidations, boardReady, liquidations, minUsd, subdued, viewMode, coin]);

  // Bitmap offscreen do campo topográfico de liquidez
  useEffect(() => {
    heatBmpRef.current = null;
    heatBmpLightRef.current = null;
    if (winIdx <= 2 || !heatmap?.strips.length) return;
    const cols = heatmap.strips.length;
    const rows = heatmap.binCount;
    const cv = document.createElement("canvas");
    cv.width = cols;
    cv.height = rows * 3;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const img = ctx.createImageData(cols, rows * 3);
    const cvL = document.createElement("canvas");
    cvL.width = cols;
    cvL.height = rows * 3;
    const ctxL = cvL.getContext("2d");
    const imgL = ctxL ? ctxL.createImageData(cols, rows * 3) : null;
    const since = Date.now() - WINDOWS[winIdx].ms;
    const start = Math.max(0, heatmap.strips.findIndex(strip => strip.time * 1000 >= since) - 1);
    const raw = new Float32Array(cols * rows);
    for (let c = 0; c < cols; c++) {
      const strip = heatmap.strips[c];
      for (let i = 0; i < rows; i++) {
        raw[i * cols + c] = (strip.longs[i] || 0) + (strip.shorts[i] || 0);
      }
    }
    // Scale each window independently. Leave quiet cells transparent, with no
    // temporal blur across missing samples or smoothing into adjacent levels.
    let maxS = 0;
    for (let c = start; c < cols; c++) {
      for (let i=0; i<rows; i++) maxS = Math.max(maxS, raw[i*cols+c]);
    }
    if (!(maxS > 0)) return;
    for (let c = start; c < cols; c++) {
      for (let i = 0; i < rows; i++) {
        const v = raw[i * cols + c];
        const k = Math.pow(clamp(v / maxS, 0, 1), .63);
        const row = rows - 1 - i;
        const [r, g, b] = heatRGB(k);
        // Duas linhas de cor e um intervalo fino tornam legíveis os níveis reais.
        for (let stripe = 0; stripe < 3; stripe++) {
          const o = ((row * 3 + stripe) * cols + c) * 4;
          const stripeAlpha = stripe === 1 ? .93 : stripe === 0 ? .50 : .24;
          img.data[o] = r;
          img.data[o + 1] = g;
          img.data[o + 2] = b;
          img.data[o + 3] = Math.round(k * 235 * stripeAlpha);
          if (imgL) {
            // Papel: alfa com curva mais forte — o frio desaparece, o quente mantém-se
            imgL.data[o] = Math.round(r * 0.65);
            imgL.data[o + 1] = Math.round(g * 0.70);
            imgL.data[o + 2] = Math.round(b * 0.85);
            imgL.data[o + 3] = Math.round(Math.pow(k, 1.65) * 245 * stripeAlpha);
          }
        }
      }
    }
    ctx.putImageData(img, 0, 0);
    if (ctxL && imgL) {
      ctxL.putImageData(imgL, 0, 0);
      heatBmpLightRef.current = cvL;
    }
    heatBmpRef.current = cv;
  }, [heatmap, winIdx]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    const detail = detailRef.current;
    if (!canvas || !wrap) return;
    const surface = document.createElement("canvas");
    const output = canvas.getContext("2d", { alpha: false });
    const base = surface.getContext("2d", { alpha: false });
    if (!base || !output) return;
    const ctx = base;
    const screen = output;
    let economical = false;
    let invalid = true;
    const seconds = new Intl.DateTimeFormat(fl, {hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23", timeZone: "Europe/Lisbon"});
    const clock = new Intl.DateTimeFormat(fl, { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Europe/Lisbon" });

    const readC = () => {
      const style = getComputedStyle(wrap);
      const token = (key: string) => style.getPropertyValue(key).trim();
      return {
        ink: token("--ink"),
        muted: token("--muted"),
        sans: token("--font-sans"),
        mono: token("--font-mono"),
        bg: token("--plot-bg"),
        panel: token("--surface"),
        border: token("--plot-border"),
        grid: token("--muted"),
        faint: token("--faint"),
        amber: token("--warn"),
        up: token("--up"),
        down: token("--down"),
      };
    };
    let C = readC();
    const themeObs = new MutationObserver(() => {
      C = readC();
      invalid = true;
      if (subdued) requestPaint();
    });
    themeObs.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });

    let width = 0;
    let height = 0;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      const rect = wrap.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(260, rect.width);
      height = Math.max(240, rect.height);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      surface.width = canvas.width;
      surface.height = canvas.height;
      invalid = true;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    };
    const ro = new ResizeObserver(() => {
      resize();
      if (subdued) requestPaint();
    });
    ro.observe(wrap);

    // Uma leitura por gesto, não um anúncio a cada fotograma do mercado.
    let announce = false;
    const describe = (text: string) => {
      if (announce && detail) detail.textContent = text;
      announce = false;
    };
    const onMove = (ev: PointerEvent) => {
      if (ev.pointerType !== "mouse" || pinnedRef.current) return;
      const rect = wrap.getBoundingClientRect();
      mouseRef.current = { x: ev.clientX - rect.left, y: ev.clientY - rect.top };
      if (subdued) requestPaint();
    };
    const clearDetail = () => {
      pinnedRef.current = false;
      announce = false;
      if (detail) detail.textContent = "";
      mouseRef.current = null;
      if (subdued) requestPaint();
    };
    clearReadoutRef.current = clearDetail;
    const onLeave = () => {
      if (!pinnedRef.current) clearDetail();
    };
    const inspect = (x: number, y: number) => {
      pinnedRef.current = true;
      if (detail) detail.textContent = "";
      announce = true;
      mouseRef.current = { x, y };
      if (subdued) requestPaint();
    };
    // A live headline can wrap between two taps. Test both the chart
    // coordinates and the original touch position in the viewport.
    let lastTap: { x: number; y: number; at: number } | null = null;
    const onTap = (ev: MouseEvent) => {
      const rect = wrap.getBoundingClientRect();
      const x = ev.clientX - rect.left;
      const y = ev.clientY - rect.top;
      const prev = mouseRef.current;
      const sameTouch = lastTap && ev.timeStamp - lastTap.at < 800 &&
        Math.hypot(lastTap.x - ev.clientX, lastTap.y - ev.clientY) < 14;
      lastTap = { x: ev.clientX, y: ev.clientY, at: ev.timeStamp };
      if (pinnedRef.current && prev && (sameTouch || Math.hypot(prev.x - x, prev.y - y) < 14)) {
        return clearDetail();
      }
      wrap.focus({ preventScroll: true });
      inspect(x, y);
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") return clearDetail();
      if (ev.altKey || ev.ctrlKey || ev.metaKey) return;
      if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Enter", " "].includes(ev.key)) return;
      ev.preventDefault();
      lastTap = null;
      const profile = modeRef.current === "profile";
      const prev = mouseRef.current ?? { x: width / 2, y: height / 2 };
      const dx = ev.key === "ArrowRight" ? 12 : ev.key === "ArrowLeft" ? -12 : 0;
      const dy = ev.key === "ArrowDown" ? 12 : ev.key === "ArrowUp" ? -12 : 0;
      const margin = width < 620 ? 14 : 32;
      const rail = layersRef.current.heat && profileAt(Date.now()).levels.length ? (width < 500 ? 23 : 62) : 6;
      inspect(clamp(prev.x + dx, profile ? margin : 14, width - (profile ? margin : (width < 500 ? 66 : 82) + rail) - 1),
        clamp(prev.y + dy, profile ? (width <= 760 ? 108 : 104) : 60, height - (profile ? 52 : 91)));
    };
    wrap.addEventListener("pointermove", onMove);
    wrap.addEventListener("pointerleave", onLeave);
    wrap.addEventListener("click", onTap);
    wrap.addEventListener("keydown", onKey);
    wrap.addEventListener("blur", clearDetail);

    const staticMode = subdued;

    // Explosão com direcção: um long liquidado é uma venda forçada → os estilhaços caem (▼ rosa);
    // um short liquidado é uma compra forçada → sobem (▲ verde). Depois fica a brasa (secção 6).
    const spawnPop = (e: SpawnLiq, x: number, y: number) => {
      if (staticMode || document.hidden || e.usd < minUsd) return;
      onImpact(e.id);
      const color = e.side === "long" ? C.down : C.up;
      const dirY = e.side === "long" ? 1 : -1;
      const tier = e.usd >= 1_000_000 ? 3 : e.usd >= 100_000 ? 2 : 1;
      const mag = clamp(Math.log10(e.usd) - 4, 0, 2.6); // 10 mil → 0, 1 M → 2
      const life = e.usd < 10_000 ? 0.12 : tier === 1 ? 0.28 : 0.48;
      if (flashesRef.current.length < 24) flashesRef.current.push({ x, y, r: e.usd < 10_000 ? 3 : 7 + mag * 9, life, max: life, color });
      if (e.usd < 10_000) return;
      const n = Math.round((tier === 1 ? 9 : tier === 2 ? 18 : 32) * (0.5 + agitRef.current) * (economical ? 0.5 : 1));
      for (let i = 0; i < n && particlesRef.current.length < 180; i++) {
        const debris = i % 5 === 4; // um em cinco é estilhaço solto, em qualquer direcção
        const a = debris
          ? Math.random() * Math.PI * 2
          : (Math.PI / 2) * dirY + (Math.random() - 0.5) * 1.9; // cone de ±55°
        const sp = (debris ? 60 : 150) + Math.random() * (110 + mag * 140);
        particlesRef.current.push({
          x,
          y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp,
          life: 0.55 + Math.random() * 0.45 + tier * 0.08,
          max: 1.1,
          size: debris ? 1.2 : 1.6 + mag * 0.6,
          color: Math.random() < 0.18 ? C.ink : color,
        });
      }
      if (tier >= 2 && ringsRef.current.length < 12) {
        const duration = tier === 3 ? 1.05 : 0.75;
        ringsRef.current.push({ x, y, r1: (tier === 3 ? 56 : 26) + mag * 18, life: duration, max: duration, color });
      }
      if (tier >= 2) {
        // um único empurrão na direcção da ordem forçada (mola amortecida, tecto de 2px),
        // mais forte quando o mercado está agitado — nunca tremor aleatório
        shakeRef.current.v += dirY * 60 * (tier === 3 ? 1 : 0.55) * (0.5 + agitRef.current);
      }
    };

    const spawnSparks = (nowX: number, py: number, frames: LqBattleState["flowFrames"]) => {
      if (staticMode || !layersRef.current.sparks || !frames.length || frames[frames.length - 1].at <= lastFlowAtRef.current) return;
      for (const f of frames) {
        if (f.at <= lastFlowAtRef.current) continue;
        lastFlowAtRef.current = f.at;
        // Whale trades ($100K+) → plasma projectile luminoso etiquetado
        for (const big of f.big) {
          if (sparksRef.current.length >= 90) break;
          const up = big.side === "buy";
          sparksRef.current.push({
            x: nowX + (Math.random() - 0.5) * 18,
            y: py,
            vx: (Math.random() - 0.5) * 28,
            vy: up ? -(190 + Math.random() * 120) : 190 + Math.random() * 120,
            len: 28 + clamp(Math.log10(Math.max(big.usd, 10_000)) * 5.5, 10, 38),
            life: 0.85,
            max: 0.85,
            color: up ? C.up : C.down,
            label:
              big.usd >= 100_000
                ? formatNumber(big.usd, fl, { compact: true, currency: "USD", decimals: 0 })
                : undefined,
          });
        }
        // Rajada contínua proporcional ao volume real do frame (nunca morto)
        const buyVol = f.b || 0;
        const sellVol = f.s || 0;
        const buyCount = buyVol > 5_000 ? clamp(Math.ceil(Math.log10(buyVol) - 3), 1, economical ? 1 : 3) : 0;
        const sellCount = sellVol > 5_000 ? clamp(Math.ceil(Math.log10(sellVol) - 3), 1, economical ? 1 : 3) : 0;
        for (let i = 0; i < buyCount && sparksRef.current.length < 90; i++) {
          sparksRef.current.push({
            x: nowX + (Math.random() - 0.5) * 22,
            y: py,
            vx: (Math.random() - 0.5) * 22,
            vy: -(110 + Math.random() * 120),
            len: 12 + clamp(Math.log10(Math.max(buyVol, 1000)) * 2.5, 4, 24),
            life: 0.5 + Math.random() * 0.25,
            max: 0.75,
            color: C.up,
          });
        }
        for (let i = 0; i < sellCount && sparksRef.current.length < 90; i++) {
          sparksRef.current.push({
            x: nowX + (Math.random() - 0.5) * 22,
            y: py,
            vx: (Math.random() - 0.5) * 22,
            vy: 110 + Math.random() * 120,
            len: 12 + clamp(Math.log10(Math.max(sellVol, 1000)) * 2.5, 4, 24),
            life: 0.5 + Math.random() * 0.25,
            max: 0.75,
            color: C.down,
          });
        }
      }
    };

    let cached: {hm: HeatmapData | null; at: number; ms: number; span: ReturnType<typeof heatWindow>} | undefined;
    function getWindow(hm: HeatmapData | null, now: number, ms: number) {
      if (!cached || cached.hm !== hm || cached.ms !== ms || now - cached.at >= 5000) {
        cached = {hm, at: now, ms, span:heatWindow(hm,now,ms)};
      }
      return cached.span;
    }

    // Snapshot for LIVE, or the mean of observed price levels for the selected window.
    let cachedHeat: LqBattleState["heat"] = null;
    let latestGrid: ReturnType<typeof readHeatGrid> = null;
    const profileAt = (now: number) => {
      const d = dataRef.current;
      const hm = d.heatmap;
      const live = d.battle.heat;
      const win = WINDOWS[winRef.current];
      const span = getWindow(hm, now, win.ms);
      if (live !== cachedHeat || (live && latestGrid?.at !== d.battle.heatAt)) {
        cachedHeat = live;
        latestGrid = live ? readHeatGrid(live, d.battle.heatAt ?? now) : null;
      }
      const grid = latestGrid;
      const useLive = !!grid && (win.key === "LIVE" || !span.indices.length);
      const point = win.key === "LIVE" && !useLive && hm && span.indices.length
        ? hm.strips[span.indices[span.indices.length - 1]] : null;
      const levels: {p:number;usd:number}[] = [];
      if (useLive && grid) {
        grid.usd.forEach((usd, i) => levels.push({ p: grid.top - i * grid.step, usd }));
      } else if (hm && span.indices.length) {
        span.means.forEach((v,i)=>{
          const usd = point ? (point.longs[i] || 0) + (point.shorts[i] || 0) : v;
          levels.push({p:hm.priceMin + hm.binSize*i,usd});
        });
      }
      const heatAt = grid?.at;
      const label = useLive ? (heatAt
        ? t("desk.lastBoard", { time: seconds.format(heatAt) }) : t("desk.snapshotOnly")) :
        span.indices.length === 1 || point ? t("desk.singleSample",{time:clock.format(span.last ?? now)}) :
        t("desk.meanSamples",{n:span.indices.length});
      const caption = levels.length ? label : t("desk.noProfile");
      return { levels, caption, binStep: useLive ? grid?.step : hm?.binSize };
    };

    const drawProfile = (price: number, now: number) => {
      const {levels, caption, binStep} = profileAt(now);
      const small = width < 620;
      const margin = small ? 14 : 32;
      const left = margin;
      const right = width - margin;
      const w = right - left;
      const top = width <= 760 ? 108 : 104;
      const bottom = height - 52;
      const h = Math.max(50, bottom - top);
      const compact = (n: number) => formatNumber(n, fl, {compact:true,currency:"USD",decimals:1});
      if (canvas.dataset.profile !== caption) canvas.dataset.profile = caption;
      ctx.textBaseline = "middle";
      ctx.textAlign = "center";
      ctx.font = `11px ${C.sans}, sans-serif`;
      ctx.fillStyle = C.muted;
      if (!levels.length) {
        ctx.fillText(caption,width/2, height/2, w);
        return;
      }

      // Auto includes the central 95% of available liquidity and leaves space for context.
      const nearby = levels.filter(l => l.usd > 0 && Math.abs(l.p-price) <= price*.15)
        .sort((a,b)=>Math.abs(a.p-price)-Math.abs(b.p-price));
      let remaining = nearby.reduce((s,l)=>s+l.usd,0)*.95;
      let radius = .008;
      for (const l of nearby) {
        radius = Math.max(radius,Math.abs(l.p-price)/price*1.07);
        if ((remaining-=l.usd) <= 0) break;
      }
      const pct = ZOOMS[zoomRef.current].pct || Math.min(.15,radius);
      const lo = price * (1-pct), hi = price * (1+pct);
      const x = (p:number) => left + (p-lo)/(hi-lo)*w;
      const mid = x(price);
      const step = niceStep(hi-lo);
      const bins = levels.filter(l=>l.p>=lo && l.p<=hi && l.p!==price).sort((a,b)=>a.p-b.p);
      const below = bins.filter(b=>b.p<price).reverse();
      const above = bins.filter(b=>b.p>price);
      const sum = (list:typeof levels)=>list.reduce((n,b)=>n+b.usd,0);
      const down = sum(below), up = sum(above);
      const maxTotal = Math.max(down,up,1);
      const max = bins.reduce((m,b)=>Math.max(m,b.usd),0);
      const barW = clamp(w*(binStep ?? 0)/(hi-lo)*.82,1,26);
      const quote = formatNumber(price, fl, {decimals});
      ctx.font = `600 11px ${C.mono}, monospace`;
      const tagW = ctx.measureText(quote).width + 16;
      const sideW = Math.max(40,(w-tagW)/2-10);
      const baseline = top - (small ? 32 : 21);
      drawRoundRect(ctx,mid-tagW/2,baseline-11,tagW,22,5);
      ctx.fillStyle=C.ink;
      ctx.fill();
      ctx.fillStyle=C.bg;
      ctx.fillText(quote,mid,baseline);
      for (const side of [0,1]) {
        const anchor = side ? right : left;
        ctx.textAlign=side ? "right" : "left";
        ctx.fillStyle=side ? C.up : C.down;
        ctx.font=`600 11px ${C.sans}, sans-serif`;
        ctx.fillText(t(side ? "desk.above" : "desk.below"),anchor,baseline-9,sideW);
        ctx.font=`650 ${small ? 12 : 15}px ${C.mono}, monospace`;
        const amount = side ? up : down;
        const value = (side ? above : below).length ? compact(amount) : "—";
        const share = up + down > 0 ? formatPct(amount / (up + down) * 100, 1, fl, false) : "";
        const valueWidth = ctx.measureText(value).width;
        ctx.fillText(value, anchor, baseline + 7, sideW);
        if (share && amount > 0) {
          ctx.font = `500 11px ${C.mono}, monospace`;
          ctx.fillStyle = C.muted;
          const fits = valueWidth + ctx.measureText(share).width + 10 <= sideW;
          const offset = fits ? (side ? -1 : 1) * (valueWidth + 10) : 0;
          ctx.fillText(share, anchor + offset, baseline + (fits ? 7 : 22), sideW);
        }
      }
      ctx.font=`11px ${C.mono}, monospace`;
      ctx.textAlign="center";
      let lastX = -Infinity;
      for(let p=Math.ceil(lo/step)*step;p<=hi;p+=step) {
        const px=x(p);
        const text=formatNumber(p,fl,{decimals: Number.isInteger(step) ? 0 : Math.max(1, decimals)});
        const half=ctx.measureText(text).width/2;
        if(px-half<lastX+10 || px-half<3 || px+half>width-3) continue;
        lastX=px+half;
        ctx.fillStyle=C.muted;
        ctx.fillText(text,px,bottom+13);
        ctx.fillStyle=hexA(C.grid,.13);
        ctx.fillRect(Math.round(px),top,1,h);
      }
      ctx.fillStyle=hexA(C.grid,.35);
      ctx.fillRect(left,bottom,w,1);
      ctx.fillRect(mid,top,1,h);
      ctx.fillStyle=C.muted;
      ctx.font=`11px ${C.sans}, sans-serif`;
      ctx.fillText(caption+" · "+t("desk.profileKey"),width/2,height-14,w);
      if (!max) {
        ctx.fillText(t("desk.noRange"),width/2,top+h/2,w);
        return;
      }
      ctx.save();
      ctx.beginPath();
      ctx.rect(left,top,w,h);
      ctx.clip();
      for (const side of [below,above]) {
        const col=side===below?C.down:C.up;
        let acc=0;
        ctx.beginPath();
        ctx.moveTo(mid,bottom);
        for (const b of side) {
          const bx=x(b.p);
          acc+=b.usd;
          const bh=h*.65*b.usd/max;
          ctx.fillStyle=hexA(col,.53);
          ctx.fillRect(bx-barW/2,bottom-bh,barW,bh);
          ctx.lineTo(bx,bottom-h*.91*acc/maxTotal);
        }
        ctx.lineWidth=1.8;
        ctx.strokeStyle=col;
        ctx.stroke();
        if (side.length) ctx.lineTo(x(side[side.length-1].p),bottom);
        ctx.closePath();
        const gradient=ctx.createLinearGradient(0,top,0,bottom);
        gradient.addColorStop(0,hexA(col,.17));
        gradient.addColorStop(1,hexA(col,.015));
        ctx.fillStyle=gradient;
        ctx.fill();
      }
      ctx.restore();
      const m=mouseRef.current;
      if (m && bins.length && m.x>=left && m.x<=right && m.y>=top && m.y<=bottom) {
        const hover=lo+(m.x-left)/w*(hi-lo);
        const near=bins.reduce((a,b)=>Math.abs(a.p-hover)<Math.abs(b.p-hover)?a:b);
        const hit=Math.abs(near.p-hover) <= (binStep ?? 0)*.51;
        const target=hit?near.p:hover;
        const cumulative=sum((target<price?below:above).filter(b=>Math.abs(b.p-price)<=Math.abs(target-price)));
        const line1=formatNumber(target,fl,{decimals,currency:"USD"})+" · "+formatPct((target/price-1)*100,2,fl);
        const line2=hit?t("desk.depth",{amount:compact(near.usd),total:compact(cumulative)}):t("desk.noLevel");
        describe(line1+" · "+line2);
        ctx.fillStyle=hexA(C.ink,.46);
        ctx.fillRect(x(target),top,1,h);
        ctx.font=`600 11px ${C.mono}, monospace`;
        const tw=Math.min(width-16,Math.max(ctx.measureText(line1).width,ctx.measureText(line2).width)+22);
        const tx=clamp(m.x-tw/2,8,width-tw-8);
        const ty=clamp(m.y-56,top+2,bottom-44);
        drawRoundRect(ctx,tx,ty,tw,42,6);
        ctx.fillStyle=hexA(C.panel,.97);
        ctx.fill();
        ctx.fillStyle=C.ink;
        ctx.fillText(line1,tx+tw/2,ty+13,tw-16);
        ctx.fillText(line2,tx+tw/2,ty+29,tw-16);
      }
    };

    const drawScene = () => {
      const d = dataRef.current;
      const price = d.livePrice ?? d.battle.price;
      const ly = layersRef.current;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = C.bg;
      ctx.fillRect(0, 0, width, height);

      const liveWindow = winRef.current === 0;
      const sessionHeat = !!price && modeRef.current === "curve" && liveWindow && ly.heat;
      const heatFrames = sessionHeat ? d.battle.heatFrames : [];
      const now = Date.now();
      const sessionCount = heatFrames.filter(f => f.at >= now - WINDOWS[0].ms && f.at <= now).length;
      if (canvas.dataset.liveFrames !== String(sessionCount)) canvas.dataset.liveFrames = String(sessionCount);

      if (modeRef.current !== "profile" && canvas.dataset.profile) delete canvas.dataset.profile;
      if (!price) {
        ctx.fillStyle = C.muted;
        ctx.font = `12px ${C.sans}, sans-serif`;
        ctx.textAlign = "center";
        ctx.fillText(t("canvasWaiting"), width / 2, height / 2);
        return;
      }

      const ot = ownTrailRef.current;
      const fresh = d.quoteAt != null && now >= d.quoteAt && now - d.quoteAt < 15_000;
      if (d.quoteAt != null && d.quoteAt <= now && d.quoteAt >= now - WINDOWS[4].ms &&
          (!ot.length || d.quoteAt - ot[ot.length - 1].t >= 1000)) {
        ot.push({ t: d.quoteAt, p: price });
        if (ot.length > 4000) ot.splice(0, ot.length - 4000);
      }
      if (modeRef.current === "profile") {
        drawProfile(price, now);
        return;
      }

      ctx.save();

      const ML = width < 500 ? 8 : 14;
      const axis = width < 500 ? 66 : 82;
      const liveHeat = d.battle.heat;
      const profile = ly.heat ? profileAt(now) : null;
      const rail = profile?.levels.length ? (width < 500 ? 23 : 62) : 6;
      const MR = axis + rail;
      const MT = width < 760 ? 60 : 54;
      const WAVE_H = width < 500 ? 38 : 54; // faixa de volume a mercado
      const MB = 36 + WAVE_H;
      const plotW = Math.max(120, width - ML - MR);
      const plotH = Math.max(100, height - MT - MB);

      const winMs = WINDOWS[winRef.current].ms;
      const tEnd = now;
      const t0w = now - winMs;
      const span = getWindow(d.heatmap,now,winMs);
      // Include the last sub-second update without stamping it with the render time.
      const quoteAt = d.quoteAt;
      const observations = fresh && quoteAt != null && quoteAt > (ot.at(-1)?.t ?? 0)
        ? [...ot, { t: quoteAt, p: price }] : ot;
      const pts = chartSeries(d.candles, d.minuteCandles ?? [], d.battle.priceTrail,
        observations, now, winMs, plotW, null, d.heatmap?.closes);

      const zoomPct = ZOOMS[zoomRef.current].pct;
      let pLo = price * (1 - (zoomPct || 0.015));
      let pHi = price * (1 + (zoomPct || 0.015));
      if (zoomPct === 0) {
        const vis = pts.filter((p) => p.t >= t0w);
        if (vis.length) {
          pLo = Math.min(...vis.map((p) => p.p), price);
          pHi = Math.max(...vis.map((p) => p.p), price);
        }
        const pad = Math.max((pHi - pLo) * .28, price * (winMs <= 900_000 ? .0015 : .003));
        pLo -= pad;
        pHi += pad;
      }

      // Frame observed liquidity as well as price. Snap the limits to
      // actual grid boundaries so an individual tick does not move every row.
      if (!zoomPct && profile?.binStep) {
        const unit = Math.max(profile.binStep, d.heatmap?.binSize ?? 0);
        const radius = heatRadius(price, unit, profile.levels);
        if (radius) {
          const centre = Math.round(price / unit) * unit;
          pLo = Math.min(Math.floor(pLo / unit) * unit, centre - radius);
          pHi = Math.max(Math.ceil(pHi / unit) * unit, centre + radius);
        }
      }
      const x = (ms: number) => ML + ((ms - t0w) / (tEnd - t0w)) * plotW;
      const y = (p: number) => MT + (1 - (p - pLo) / (pHi - pLo)) * plotH;
      const py = y(price);
      const nowX = x(now);

      // 1. Campo de liquidez limitado à cadência observada.
      const isPapel = document.documentElement.getAttribute("data-theme") === "light";
      const bmp = (isPapel ? heatBmpLightRef.current : null) ?? heatBmpRef.current;
      const hm = d.heatmap;
      const columns = ly.heat && winRef.current <= 2
        ? liveColumns(heatFrames, hm, span.cadence, t0w, now) : [];
      if (columns.length) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(ML, MT, plotW, plotH);
        ctx.clip();
        paintLiveHeat(ctx, columns, x, y, pLo, pHi, isPapel, dpr);
        ctx.restore();
      } else if (ly.heat && bmp && hm && span.cadence > 0) {
        const top = hm.priceMin + (hm.binCount - .5) * hm.binSize;
        const low = hm.priceMin - hm.binSize * .5;
        const sy = Math.max(0,(top-pHi)/hm.binSize);
        const sy2 = Math.min(hm.binCount,(top-pLo)/hm.binSize);
        const dy = y(Math.min(pHi,top));
        const dh = y(Math.max(pLo,low))-dy;
        if (dh > 0 && sy2 > sy) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(ML,MT,plotW,plotH);
          ctx.clip();
          ctx.imageSmoothingEnabled = false;
          ctx.globalAlpha = isPapel ? .76 : .88;
          // The last observation expires after its sampling interval, even
          // when zooming. Never carry an old column to the live marker.
          for (let i=0; i<hm.strips.length; i++) {
            const from=hm.strips[i].time*1000;
            const to=Math.min(now,from+span.cadence,(hm.strips[i+1]?.time ?? Infinity)*1000);
            if(to<=t0w || from>=now || from>=to) continue;
            const x1=Math.round(x(Math.max(from,t0w))*dpr)/dpr;
            const x2=Math.round(x(to)*dpr)/dpr;
            if(x2>x1) ctx.drawImage(bmp,i,sy*3,1,(sy2-sy)*3,x1,dy,x2-x1,dh);
          }
          ctx.restore();
        }
      }

      if (sessionHeat) {
        // A missing sample is different from a level with no liquidity.
        let coveredUntil = t0w;
        const showGap = (until: number) => {
          const left = x(coveredUntil), right = x(until);
          if (right - left < 3) return;
          ctx.fillStyle = hexA(C.muted, .05);
          ctx.fillRect(left, MT, right - left, plotH);
          ctx.fillStyle = C.muted;
          ctx.font = `10px ${C.sans}, sans-serif`;
          ctx.textAlign = "center";
          ctx.textBaseline = "bottom";
          const message = t("desk.noHeat");
          if (ctx.measureText(message).width + 10 < right - left)
            ctx.fillText(message, (left + right) / 2, MT + plotH - 5);
        };
        for (const column of columns) {
          showGap(column.from);
          coveredUntil = column.until;
        }
        showGap(now);
      }
      if (!sessionHeat && ly.heat && hm && span.cadence > 0) {
        const last = span.last ?? (hm.strips.at(-1)?.time ?? 0) * 1000;
        const cutoff = last + span.cadence;
        const gapStart = Math.max(ML, x(cutoff));
        if (gapStart < nowX - 2) {
          ctx.fillStyle = hexA(C.muted, 0.045);
          ctx.fillRect(gapStart, MT, nowX - gapStart, plotH);
          ctx.fillStyle = C.muted;
          ctx.font = `10px ${C.sans}, sans-serif`;
          ctx.textAlign = "right";
          const message = t("desk.heatUntil", { time: clock.format(last) });
          if (ctx.measureText(message).width + 12 < nowX - gapStart)
            ctx.fillText(message, nowX - 6, MT + plotH - 10);
        }
      }

      // Grelha fina sob os níveis de preço.
      const step = niceStep(pHi - pLo);
      ctx.strokeStyle = hexA(C.grid, 0.18);
      ctx.setLineDash([3, 5]);
      ctx.fillStyle = C.muted;
      ctx.lineWidth = 1;
      ctx.font = `11px ${C.mono}, monospace`;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      for (let p = Math.ceil(pLo / step) * step; p <= pHi; p += step) {
        const gy = Math.round(y(p)) + 0.5;
        ctx.beginPath();
        ctx.moveTo(ML, gy);
        ctx.lineTo(width - MR, gy);
        ctx.stroke();
        if (Math.abs(gy - py) < 19) continue;
        ctx.fillText(
          formatNumber(p, fl, { decimals: step >= 100 ? 0 : decimals + 1 }),
          width - axis + 7,
          gy, axis-10,
        );
      }

      ctx.setLineDash([]);
      // O perfil lateral usa a mesma janela e a mesma unidade do Perfil completo.
      if (profile?.binStep && profile.levels.length) {
        const visible = profile.levels.filter(l => l.p >= pLo && l.p <= pHi && l.p !== price);
        const maxBar = visible.reduce((m, l) => Math.max(m,l.usd), 0);
        const maxW = rail - 5;
        ctx.fillStyle = hexA(C.grid,.2);
        ctx.fillRect(width-MR+2,MT,1,plotH);
        const barH = clamp(profile.binStep / (pHi-pLo) * plotH, 1, 26);
        for (const {p,usd} of visible) {
          if (!(usd > 0) || !(maxBar > 0)) continue;
          const ratio = usd / maxBar;
          const bw = Math.max(1, ratio * maxW);
          const by = Math.max(MT,y(p)-barH/2);
          const end = Math.min(MT+plotH,y(p)+barH/2);
          ctx.fillStyle = hexA(p > price ? C.up : C.down, .3 + ratio * .48);
          ctx.fillRect(width-axis-bw,by,bw,Math.max(1,end-by-.65));
        }
      }

      // 4a. Gatilhos da Hyperliquid (Analista): stops + take-profits pendentes por patamar de 0,5 %.
      // Coluna fina encostada à esquerda, desenhada antes das muralhas; cor pelo efeito ao
      // disparar (▼ vende, ▲ compra). Os totais vivem na barra de leitura por baixo do gráfico.
      let trigGutter = 0;
      if (levelRef.current === "analyst" && d.hlTriggers && d.hlTriggers.levels.length) {
        const trg = d.hlTriggers.levels.filter((lv) => lv.p > pLo && lv.p < pHi);
        const maxTrg = Math.max(1, ...trg.map((lv) => Math.max(lv.sellUsd, lv.buyUsd)));
        const maxW = Math.min(56, plotW * 0.08);
        const half = Math.max(2, Math.abs(y(price * 1.0025) - y(price)) - 1);
        if (trg.length) {
          trigGutter = maxW * 2 + 6;
          // legenda mínima da coluna: o que são estas barras
          ctx.font = `600 11px ${C.mono}, monospace`;
          ctx.fillStyle = hexA(C.ink, 0.7);
          ctx.textAlign = "left";
          ctx.textBaseline = "bottom";
          ctx.fillText(t("hlGutter"), ML + 3, MT + plotH - 3);
        }
        for (const lv of trg) {
          const ty = y(lv.p);
          let x0 = ML;
          for (const [usd, col] of [
            [lv.sellUsd, C.down],
            [lv.buyUsd, C.up],
          ] as const) {
            if (usd <= 0) continue;
            const w = Math.max(2, Math.sqrt(usd / maxTrg) * maxW);
            ctx.fillStyle = hexA(col, 0.42);
            ctx.fillRect(x0, ty - half, w, half * 2);
            ctx.fillStyle = hexA(col, 0.95);
            ctx.fillRect(x0 + w - 2, ty - half, 2, half * 2);
            x0 += w + 1;
          }
        }
      }

      // Reservar a faixa do preço e do alerta antes das etiquetas secundárias.
      const boxes: { left: number; right: number; y: number }[] = [];
      const reserve = (left: number, cy: number, w: number) => {
        const right = left + w;
        if (left < ML || right > width - MR || cy < MT + 38 || cy > MT + plotH - 12 ||
          Math.abs(cy - py) < 17 ||
          boxes.some((b) => Math.abs(b.y - cy) < 24 && b.left < right + 6 && left < b.right + 6)) return false;
        boxes.push({ left, right, y: cy });
        return true;
      };
      // 4. Muralhas de livro como escudos de energia com brilho proporcional ao tamanho
      if (ly.walls) {
        const walls = [...d.battle.walls]
          .filter((w) => w.p > pLo && w.p < pHi)
          .sort((a, b) => b.usd - a.usd)
          .slice(0, DENSITY[levelRef.current].walls);
        const maxWall = Math.max(...walls.map((w) => w.usd), 1);
        const placedY: number[] = [];
        for (const w of walls) {
          const wy = y(w.p);
          if (
            wy < MT + 14 ||
            wy > MT + plotH - 14 ||
            placedY.some((prev) => Math.abs(prev - wy) < 26)
          ) {
            continue;
          }
          placedY.push(wy);
          const isBid = w.side === "bid";
          const col = isBid ? C.up : C.down;
          const strength = clamp(w.usd / maxWall, 0.25, 1);

          // Aura de escudo de energia (altura proporcional à força da muralha)
          const shieldH = 2 + strength * 3;
          const sg = ctx.createLinearGradient(0, wy - shieldH, 0, wy + shieldH);
          sg.addColorStop(0, hexA(col, 0));
          sg.addColorStop(0.5, hexA(col, 0.045 + strength * 0.105));
          sg.addColorStop(1, hexA(col, 0));
          ctx.fillStyle = sg;
          ctx.fillRect(ML, wy - shieldH, plotW, shieldH * 2);

          // A posição e a intensidade dependem do livro, não do relógio.
          ctx.strokeStyle = hexA(col, 0.24 + strength * 0.22);
          ctx.lineWidth = 0.8;
          ctx.setLineDash([5, 6]);
          ctx.beginPath();
          ctx.moveTo(ML, wy);
          ctx.lineTo(width - MR, wy);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.lineDashOffset = 0;

          const ageTxt =
            w.age != null && w.age >= 60
              ? ` · ${Math.floor(w.age / 60)}m`
              : w.age != null && w.age > 0
                ? ` · ${Math.round(w.age)}s`
                : "";
          const movedTxt = w.moved ? ` · ${t("desk.moved")}` : "";
          const lbl = `${t(isBid ? "desk.bid" : "desk.ask")} · ${formatNumber(w.usd, fl, {
            compact: true,
            currency: "USD",
            decimals: 1,
          })}${ageTxt}${movedTxt}`;
          ctx.font = `500 11px ${C.sans}, sans-serif`;
          const tw = ctx.measureText(lbl).width + 18;
          if (!reserve(ML + 8 + trigGutter, wy, tw)) continue;
          drawRoundRect(ctx, ML + 8 + trigGutter, wy - 10, tw, 20, 6);
          ctx.fillStyle = hexA(C.panel, 0.94);
          ctx.fill();
          ctx.strokeStyle = hexA(col, 0.52);
          ctx.stroke();
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.arc(ML + 16 + trigGutter, wy, 2.8, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = C.ink;
          ctx.textAlign = "left";
          ctx.textBaseline = "middle";
          ctx.fillText(lbl, ML + 23 + trigGutter, wy + 0.5);
        }
      }

      // 4b. Camada de Opções Deribit (activa por defeito em Analista ou pelo botão Opções)
      if ((ly.options || levelRef.current === "analyst") && d.battle.options) {
        const optLines: { p: number; label: string; col: string }[] = [];
        if (d.battle.options.pain) {
          optLines.push({ p: d.battle.options.pain, label: "MAX PAIN", col: C.amber });
        }
        if (d.battle.options.flip) {
          optLines.push({ p: d.battle.options.flip, label: "GAMMA FLIP", col: C.ink });
        }
        for (const ol of optLines) {
          if (ol.p < pLo || ol.p > pHi) continue;
          const oy = y(ol.p);
          ctx.strokeStyle = hexA(ol.col, 0.55);
          ctx.lineWidth = 1.2;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(ML, oy);
          ctx.lineTo(width - MR, oy);
          ctx.stroke();
          ctx.setLineDash([]);
          const tag2 = `${ol.label} · ${formatNumber(ol.p, fl, { decimals: 0 })}`;
          ctx.font = `600 11px ${C.mono}, monospace`;
          const tw2 = ctx.measureText(tag2).width + 14;
          if (!reserve(width / 2 - tw2 / 2, oy, tw2)) continue;
          drawRoundRect(ctx, width / 2 - tw2 / 2, oy - 9, tw2, 18, 5);
          ctx.fillStyle = hexA(C.panel, 0.94);
          ctx.fill();
          ctx.strokeStyle = hexA(ol.col, 0.65);
          ctx.stroke();
          ctx.fillStyle = ol.col;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(tag2, width / 2, oy);
        }
      }

      // 5. Ímanes de liquidação (clusters armados arredondados)
      if (ly.clusters && liveHeat?.levels?.length) {
        const visibleLevels = liveHeat.levels.filter((lv) => lv.p > pLo && lv.p < pHi && !lv.swept);
        const topShorts = visibleLevels
          .filter((lv) => lv.p > price)
          .sort((a, b) => b.usd - a.usd)
          .slice(0, DENSITY[levelRef.current].clustersPerSide);
        const topLongs = visibleLevels
          .filter((lv) => lv.p < price)
          .sort((a, b) => b.usd - a.usd)
          .slice(0, DENSITY[levelRef.current].clustersPerSide);
        const clusterY: number[] = [];
        for (const lv of [...topShorts, ...topLongs].sort((a, b) => b.usd - a.usd)) {
          const cy = y(lv.p);
          if (
            cy < MT + 14 ||
            cy > MT + plotH - 14 ||
            Math.abs(cy - py) < 24 ||
            clusterY.some((prev) => Math.abs(prev - cy) < 28)
          ) {
            continue;
          }
          const distPct = ((lv.p - price) / price) * 100;
          const armed = Math.abs(distPct) <= 0.5;
          const isShort = lv.p > price;
          const col = armed ? C.amber : isShort ? C.up : C.down;
          const mainTxt = `${formatNumber(lv.usd, fl, {
            compact: true,
            currency: "USD",
            decimals: 1,
          })} ${armed ? t("desk.armed") : isShort ? "Shorts" : "Longs"} · ${formatPct(distPct, 1, fl)}`;
          ctx.font = `600 11px ${C.mono}, monospace`;
          const bw = ctx.measureText(mainTxt).width + 16;
          const bx = width - MR - bw - 14;
          if (!reserve(bx, cy, bw)) continue;
          clusterY.push(cy);
          drawRoundRect(ctx, bx, cy - 10, bw, 20, 6);
          ctx.fillStyle = hexA(C.panel, 0.94);
          ctx.fill();
          ctx.strokeStyle = hexA(col, armed ? 0.95 : 0.65);
          ctx.lineWidth = armed ? 1.4 : 1;
          ctx.stroke();
          ctx.fillStyle = col;
          ctx.textAlign = "left";
          ctx.textBaseline = "middle";
          ctx.fillText(mainTxt, bx + 8, cy + 0.5);
        }
      }

      // 7. Traçado de preço sobre os níveis de liquidação.
      if (pts.length > 1) {
        const visPts = pts;
        if (visPts.length > 1) {

          ctx.save();
          ctx.beginPath();
          ctx.rect(ML, MT, plotW, plotH);
          ctx.clip();
          ctx.beginPath();
          visPts.forEach((p, idx) => {
            const px2 = x(p.t);
            const py2 = y(p.p);
            if (idx === 0 || p.gap) ctx.moveTo(px2, py2);
            else ctx.lineTo(px2, py2);
          });
          // Contorno estreito e halo pervinca mantêm o rasto legível sobre o calor.
          ctx.strokeStyle = hexA(C.bg, 0.85);
          ctx.lineJoin = "round";
          ctx.lineWidth = 4;
          ctx.stroke();
          ctx.strokeStyle = hexA("#849aff", 0.42);
          ctx.lineWidth = 2.7;
          ctx.stroke();
          ctx.strokeStyle = isPapel ? C.ink : "#f2f5ff";
          ctx.lineWidth = 1.45;
          ctx.stroke();
          ctx.restore();
        }
      }

      // 7b. Brasas (desenhadas depois da linha do preço, que as tapava: cada liquidação acontece
      //     ao preço desse instante). Cada liquidação fica onde aconteceu (hora × preço) e anda com o gráfico.
      //    Nasce incandescente e arrefece em ~25 s; o tamanho segue o valor; as 4 maiores
      //    da janela levam o valor escrito, do lado para onde empurraram o preço.
      const embers: { x: number; y: number; usd: number; side: "long" | "short"; est?: boolean; age: number }[] = [];
      for (const e of d.liquidations) {
        if (e.ts < t0w || e.ts > now) continue;
        if (e.usd < minUsd || !(e.usd > 0) || !(e.p > 0)) continue;
        const ex = x(e.ts);
        const ey = y(e.p);
        if (ex < ML || ex > width - MR || ey < MT || ey > MT + plotH) continue;
        embers.push({ x: ex, y: ey, usd: e.usd, side: e.side, est: e.est, age: (now - e.ts) / 1000 });
      }
      for (const em of embers) {
        const col = em.side === "long" ? C.down : C.up;
        const heat = staticMode || em.est ? 0 : clamp(1 - em.age / 25, 0, 1);
        const r = clamp(1.6 + (Math.log10(Math.max(em.usd, 1000)) - 3) * 1.2, 2.2, 6.5);
        if (heat > 0.05) {
          const g = ctx.createRadialGradient(em.x, em.y, 0, em.x, em.y, r * 3.2);
          g.addColorStop(0, hexA(col, 0.4 * heat));
          g.addColorStop(1, hexA(col, 0));
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(em.x, em.y, r * 3.2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.strokeStyle = hexA(C.bg, 0.9);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(em.x, em.y, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = hexA(col, em.est ? 0.5 : 0.8 + 0.2 * heat);
        ctx.beginPath();
        ctx.arc(em.x, em.y, r, 0, Math.PI * 2);
        ctx.fill();
        if (heat > 0.5) {
          ctx.fillStyle = hexA(C.ink, (heat - 0.5) * 1.6);
          ctx.beginPath();
          ctx.arc(em.x, em.y, r * 0.45, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      {
        const big = embers
          .filter((em) => em.usd >= 100_000 && !em.est)
          .sort((a, b) => b.usd - a.usd)
          .slice(0, width < 500 ? 1 : DENSITY[levelRef.current].labels);
        ctx.font = `700 11.5px ${C.mono}, monospace`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        for (const em of big) {
          const txt = `${em.side === "long" ? "▼" : "▲"} ${formatNumber(em.usd, fl, {
            compact: true,
            currency: "USD",
            decimals: em.usd >= 1_000_000 ? 1 : 0,
          })}`;
          const w = ctx.measureText(txt).width + 10;
          const ly2 = em.side === "long" ? em.y + 14 : em.y - 14;
          const lx = clamp(em.x, ML + w / 2, width - MR - w / 2);
          if (!reserve(lx - w / 2, ly2, w)) continue;
          drawRoundRect(ctx, lx - w / 2, ly2 - 8, w, 16, 4);
          ctx.fillStyle = hexA(C.bg, 0.86);
          ctx.fill();
          ctx.fillStyle = em.side === "long" ? C.down : C.up;
          ctx.fillText(txt, lx, ly2 + 0.5);
        }
      }
      // Anchor the marker and its halo to the quote, not the right edge.
      // Only a dotted guide crosses the unobserved part of the window.
      const quoteVisible = quoteAt != null && quoteAt >= t0w && quoteAt <= now;
      const markerX = quoteVisible ? x(quoteAt) : nowX;
      ctx.strokeStyle = hexA(C.ink, 0.32);
      ctx.setLineDash([2, 4]);
      ctx.beginPath();
      ctx.moveTo(markerX, py);
      ctx.lineTo(width - axis, py);
      ctx.stroke();
      ctx.setLineDash([]);

      if (quoteVisible) {
        ctx.fillStyle = C.ink;
        ctx.beginPath();
        ctx.arc(markerX, py, 3.5, 0, Math.PI * 2);
        if (fresh) ctx.fill();
        else { ctx.strokeStyle = C.muted; ctx.stroke(); }
      }

      const priceTxt = formatNumber(price, fl, { decimals });
      ctx.font = `700 11.5px ${C.mono}, monospace`;
      const pillW = axis - 7;
      drawRoundRect(ctx, width - axis + 4, py - 11, pillW, 22, 6);
      ctx.fillStyle = C.ink;
      ctx.fill();
      ctx.fillStyle = C.bg;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(priceTxt, width - axis + 4 + pillW / 2, py + 0.5, pillW - 8);

      // 10. Eixo temporal + Onda de Pulso em Espelho (base original CLAREZA)
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.font = `11px ${C.mono}, monospace`;
      const stepMs = [60_000, 300_000, 900_000, 3600_000, 6 * 3600_000][winRef.current];
      const endClock = liveWindow ? seconds : clock;
      const firstLabel = endClock.format(t0w);
      const lastLabel = endClock.format(now);
      const limit = nowX - ctx.measureText(lastLabel).width - 12;
      let occupied = ML + ctx.measureText(firstLabel).width + 12;
      ctx.textAlign = "left";
      ctx.fillStyle = C.muted;
      ctx.fillText(firstLabel, ML, MT + plotH + 6);
      ctx.textAlign = "center";
      for (let ms = Math.ceil(t0w / stepMs) * stepMs; ms < now; ms += stepMs) {
        const tx = x(ms);
        const label = clock.format(ms);
        const half = ctx.measureText(label).width / 2;
        if (tx - half < occupied || tx + half > limit || now - ms < 60_000) continue;
        ctx.fillText(label, tx, MT + plotH + 6);
        occupied = tx + half + 12;
      }
      ctx.fillStyle = C.ink;
      ctx.textAlign = "right";
      ctx.fillText(lastLabel, nowX, MT + plotH + 6);
      if (sessionHeat) {
        const accent = isPapel ? "#2557b9" : "#91b6ff";
        ctx.fillStyle = accent;
        for (const frame of heatFrames) {
          if (frame.at >= t0w && frame.at <= now) ctx.fillRect(Math.round(x(frame.at)), MT + plotH - 4, 1, 5);
        }
        ctx.fillStyle = sessionCount ? accent : C.muted;
        ctx.font = `600 10.5px ${C.sans}, sans-serif`;
        const key = sessionCount ? t("desk.frames", { n: sessionCount }) :
          columns.length ? t("desk.historyOnly") : t("desk.noHeat");
        ctx.fillText(key, width - 8, MT + plotH + 6, MR - 14);
      }
      ctx.textAlign = "center";
      // 10b. Volume a mercado no MESMO tempo do gráfico: compras ▲ verde para cima, vendas ▼ rosa
      //      para baixo, linha = saldo acumulado. Altura = ritmo ($/s), para comparar barras de
      //      larguras diferentes. Recente: fotogramas do fluxo; mais antigo: agregados por minuto.
      //      Antes de a página abrir não há dados — diz-se, não se inventa.
      const laneTop = height - WAVE_H - 4;
      const frames = d.battle.flowFrames;
      const oldestFrame = frames.length ? frames[0].at : Infinity;
      const binMs = Math.max(winMs / Math.max(40, Math.floor(plotW / 5)), 5_000);
      type VBin = { t: number; dur: number; b: number; s: number; hist?: boolean };
      const vbins: VBin[] = [];
      if (binMs < 60_000) {
        const byIdx = new Map<number, VBin>();
        for (const f of frames) {
          if (f.at < t0w || f.at > now) continue;
          const k = Math.floor(f.at / binMs);
          const bin = byIdx.get(k) ?? { t: k * binMs, dur: binMs, b: 0, s: 0 };
          bin.b += f.b;
          bin.s += f.s;
          byIdx.set(k, bin);
        }
        vbins.push(...byIdx.values());
        for (const bk of d.battle.flowBuckets) {
          const t = bk.time * 1000;
          if (t + 60_000 > oldestFrame || t + 60_000 < t0w) continue; // sem contar duas vezes
          vbins.push({ t, dur: 60_000, b: bk.buyUsd, s: bk.sellUsd });
        }
      } else {
        const byIdx = new Map<number, VBin>();
        for (const bk of d.battle.flowBuckets) {
          const t = bk.time * 1000;
          if (t < t0w - binMs || t > now) continue;
          const k = Math.floor(t / binMs);
          const bin = byIdx.get(k) ?? { t: k * binMs, dur: binMs, b: 0, s: 0 };
          bin.b += bk.buyUsd;
          bin.s += bk.sellUsd;
          byIdx.set(k, bin);
        }
        vbins.push(...byIdx.values());
      }
      vbins.sort((a2, b2) => a2.t - b2.t);
      // histórico (só Binance) até onde começa o fluxo em directo — mais claro e fora dos totais
      const liveStart = vbins.length ? vbins[0].t : now;
      const hist = d.flowHistory ?? [];
      let histFrom: number | null = null;
      if (hist.length) {
        const hb = binMs < 60_000 ? 60_000 : binMs;
        const byIdx = new Map<number, VBin>();
        for (const bk of hist) {
          const t = bk.time * 1000;
          if (t + 60_000 > liveStart || t < t0w - hb) continue;
          const k = Math.floor(t / hb);
          const bin = byIdx.get(k) ?? { t: k * hb, dur: hb, b: 0, s: 0, hist: true };
          bin.b += bk.buyUsd;
          bin.s += bk.sellUsd;
          byIdx.set(k, bin);
        }
        const hbins = [...byIdx.values()].filter((v) => v.t + v.dur <= liveStart + 1);
        if (hbins.length) {
          histFrom = Math.min(...hbins.map((v) => v.t));
          vbins.unshift(...hbins.sort((a2, b2) => a2.t - b2.t));
        }
      }
      {
        const mid = laneTop + WAVE_H * 0.58;
        const amp = WAVE_H * 0.38;
        ctx.fillStyle = hexA(C.grid, 0.14);
        ctx.fillRect(ML, mid, plotW, 1);
        // escalas separadas: o histórico (só Binance) e o directo (agregado) são fontes diferentes —
        // na mesma escala o histórico ficava invisível; cada um mostra a sua forma, o histórico mais claro
        const rateMax = (live: boolean) =>
          Math.max(1e-9, ...vbins.filter((v) => !v.hist === live).map((v) => Math.max(v.b, v.s) / v.dur));
        const maxLive = rateMax(true);
        const maxHist = rateMax(false);
        let totB = 0;
        let totS = 0;
        let cum = 0;
        const cumPts: [number, number, boolean][] = [];
        let previousEnd = 0;
        for (const v of vbins) {
          const x0 = Math.max(ML, x(v.t));
          const x1 = Math.min(ML + plotW, x(v.t + v.dur));
          if (x1 <= x0) continue;
          const w = Math.max(1, x1 - x0 - 1);
          const maxRate = v.hist ? maxHist : maxLive;
          const hb = (v.b / v.dur / maxRate) * amp;
          const hs = (v.s / v.dur / maxRate) * amp;
          const alpha = v.hist ? 0.38 : 0.72;
          ctx.fillStyle = hexA(C.up, alpha);
          ctx.fillRect(x0, mid - hb, w, hb);
          ctx.fillStyle = hexA(C.down, alpha);
          ctx.fillRect(x0, mid + 1, w, hs);
          if (v.hist) continue; // o histórico é de outra fonte: não entra nos totais nem no saldo
          totB += v.b;
          totS += v.s;
          cum += v.b - v.s;
          cumPts.push([(x0 + x1) / 2, cum, v.t > previousEnd]);
          previousEnd = v.t + v.dur;
        }
        const maxCum = Math.max(1e-9, ...cumPts.map(([, c]) => Math.abs(c)));
        if (cumPts.length > 1) {
          ctx.strokeStyle = hexA(C.ink, 0.85);
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          cumPts.forEach(([cx, c, gap]) => {
            const cy = mid - (c / maxCum) * amp * 0.9;
            if (gap) ctx.moveTo(cx, cy);
            else ctx.lineTo(cx, cy);
          });
          ctx.stroke();
        }
        const liveBins = vbins.filter((v) => !v.hist);
        const covStart = liveBins.length ? liveBins[0].t : null;
        const hhmm = clock.format;
        const fmtUsd = (v: number) => formatNumber(v, fl, { compact: true, currency: "USD", decimals: 1 });
        const sinceTxt =
          covStart == null
            ? histFrom != null ? t("desk.historyOnly") : t("volWaiting")
            : histFrom != null
              ? ` · ${t("volHistBefore", { time: hhmm(covStart) })}`
              : covStart > t0w + binMs
                ? ` · ${t("volSince", { time: hhmm(covStart) })}`
                : "";
        const head = d.flowSrc ? t("volLaneSrc", { src: d.flowSrc }) : t("volLane");
        const body =
          covStart == null
            ? ` · ${sinceTxt}`
            : ` · ▲ ${fmtUsd(totB)} ${t("volBuy")} · ▼ ${fmtUsd(totS)} ${t("volSell")} · CVD ${
                totB - totS >= 0 ? "▲" : "▼"
              } ${fmtUsd(Math.abs(totB - totS))}${sinceTxt}`;
        ctx.font = `600 11.5px ${C.sans}, sans-serif`;
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        const compact = ctx.measureText(head + body).width + 12 > plotW;
        const suffix = compact ? (covStart == null ? ` · ${sinceTxt}` : sinceTxt) : body;
        const wrap = compact && ctx.measureText(head + suffix).width + 12 > plotW;
        const tw = ctx.measureText(head + suffix).width + 12;
        ctx.fillStyle = hexA(C.bg, 0.82);
        ctx.fillRect(ML, laneTop - 1, Math.min(tw, plotW), 15);
        ctx.fillStyle = C.ink;
        ctx.fillText(head, ML + 6, laneTop + 6.5);
        ctx.fillStyle = C.muted;
        if (wrap) {
          ctx.fillText(suffix.replace(/^ · /, ""), ML + 6, laneTop - 6, plotW - 12);
        } else {
          ctx.fillText(suffix, ML + 6 + ctx.measureText(head).width, laneTop + 6.5);
        }
      }

      // 11. Crosshair forense arredondado (inclui liquidez estimada no cursor + onda 24h)
      const m = mouseRef.current;
      const waveTop = laneTop;
      const hoverBin =
        m && m.x >= ML && m.x <= width - MR && m.y >= waveTop && m.y <= height - 4
          ? vbins.find((v) => {
              const hm = t0w + ((m.x - ML) / plotW) * (tEnd - t0w);
              return hm >= v.t && hm < v.t + v.dur;
            })
          : undefined;
      if (m && hoverBin) {
        const ts = new Date(hoverBin.t).toLocaleTimeString(fl, {
          hour: "2-digit",
          minute: "2-digit",
          second: hoverBin.dur < 60_000 ? "2-digit" : undefined,
          hour12: false,
          timeZone: "Europe/Lisbon",
        });
        const fmtUsd = (v: number) => formatNumber(v, fl, { compact: true, currency: "USD", decimals: 1 });
        const wTip = `${ts} · ▲ ${fmtUsd(hoverBin.b)} ${t("volBuy")} · ▼ ${fmtUsd(hoverBin.s)} ${t("volSell")}`;
        ctx.font = `600 11.5px ${C.mono}, monospace`;
        describe(wTip);
        const tw = Math.min(width - 12, ctx.measureText(wTip).width + 16);
        const tx = clamp(m.x - tw / 2, 6, width - 6 - tw);
        drawRoundRect(ctx, tx, waveTop - 26, tw, 20, 6);
        ctx.fillStyle = hexA(C.panel, 0.96);
        ctx.fill();
        ctx.strokeStyle = C.border;
        ctx.stroke();
        ctx.fillStyle = C.ink;
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText(wTip, tx + 8, waveTop - 16, tw - 16);
      } else if (m && m.x >= ML && m.x <= width - MR && m.y >= MT && m.y <= MT + plotH) {
        const hoverPrice = pLo + (1 - (m.y - MT) / plotH) * (pHi - pLo);
        const hoverMs = t0w + ((m.x - ML) / plotW) * (tEnd - t0w);
        ctx.strokeStyle = hexA(C.ink, 0.22);
        ctx.setLineDash([3, 3]);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(ML, m.y);
        ctx.lineTo(width - MR, m.y);
        ctx.moveTo(m.x, MT);
        ctx.lineTo(m.x, MT + plotH);
        ctx.stroke();
        ctx.setLineDash([]);

        const distPct = ((hoverPrice - price) / price) * 100;
        const timeStr = endClock.format(hoverMs);

        let heatLine = "";
        if (sessionHeat) {
          const column = columns.find(c => hoverMs >= c.from && (hoverMs < c.until || (hoverMs === now && c.until === now)));
          const row = column && Math.round((column.top - hoverPrice) / column.step);
          const usd = column && row !== undefined ? column.usd[row] : undefined;
          heatLine = column && Number.isFinite(usd) && usd !== undefined && usd > 0
            ? t("desk.heatAt", {amount: formatNumber(usd, fl, {compact:true, currency:"USD", decimals:1}), time:seconds.format(column.at)})
            : t(column ? "desk.noLevel" : "desk.noHeat");
        } else if (ly.heat && hm) {
          const index=heatIndexAt(hm,hoverMs,span.cadence);
          const row=Math.round((hoverPrice-hm.priceMin)/hm.binSize);
          const strip=hm.strips[index];
          if (strip && row>=0 && row<hm.binCount) {
            const long=strip.longs[row] ?? 0, short=strip.shorts[row] ?? 0;
            if(long+short>0) heatLine=t("desk.heatAt",{amount:formatNumber(long+short,fl,{compact:true,currency:"USD",decimals:1}),time:clock.format(strip.time*1000)});
          } else heatLine=t("desk.noLevel");
        }

        const tip = t("desk.axis", { price: `${formatNumber(hoverPrice, fl, { decimals })} (${formatPct(distPct, 2, fl)})`, time: timeStr });
        describe(`${tip} ${heatLine}`);
        ctx.font = `600 11px ${C.mono}, monospace`;
        const tipW = Math.min(width - 12, Math.max(ctx.measureText(tip).width, heatLine ? ctx.measureText(heatLine).width : 0) + 18);
        const tipH = heatLine ? 34 : 20;
        const tipX = clamp(m.x + 12 + tipW > width - MR ? m.x - tipW - 10 : m.x + 12, 6, width - tipW - 6);
        const tipY = clamp(m.y - tipH - 6, MT + 36, MT + plotH - tipH - 4);
        drawRoundRect(ctx, tipX, tipY, tipW, tipH, 6);
        ctx.fillStyle = hexA(C.panel, 0.96);
        ctx.fill();
        ctx.strokeStyle = C.border;
        ctx.stroke();
        ctx.fillStyle = C.ink;
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText(tip, tipX + 9, tipY + 10, tipW - 18);
        if (heatLine) {
          ctx.fillStyle = heatLine === t("desk.noLevel") ? C.muted : C.ink;
          ctx.fillText(heatLine, tipX + 9, tipY + 24, tipW - 18);
        }
      }

      ctx.restore();
      return { x, y, nowX: markerX, py, pLo, pHi, plotH, MT, ML, plotW, fresh };
    };

    const paintEffects = (ctx: CanvasRenderingContext2D, scene: NonNullable<ReturnType<typeof drawScene>>, nowMs: number, dt: number) => {
      const { x, y, nowX, py, pLo, pHi } = scene;
      const now = Date.now();
      const d = dataRef.current;
      const ly = layersRef.current;
      // explosões das liquidações novas: no máximo duas por frame, para as cascatas se encadearem
      for (let spawned = 0; queueRef.current.length && spawned < 2; spawned++) {
        const e = queueRef.current.shift();
        if (e && e.ts >= now - IMPACT_WINDOW_MS && e.p >= pLo && e.p <= pHi) spawnPop(e, x(e.ts), y(e.p));
      }

      // Pulso localizado; o preço no eixo permanece estável.
      if (scene.fresh) {
        spawnSparks(nowX, py, d.battle.flowFrames);
        const beacon = (nowMs % 2000) / 2000;
        ctx.strokeStyle = hexA(C.ink, (1 - beacon) * 0.30);
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(nowX, py, 4 + beacon * 10, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 9. Faíscas de fluxo, ondas de choque & partículas
      ctx.globalCompositeOperation = "lighter";
      if (!ly.sparks) sparksRef.current.length = 0;
      if (ly.sparks) {
        for (const sp of sparksRef.current) {
          sp.life -= dt;
          sp.x += sp.vx * dt;
          sp.y += sp.vy * dt;
          const alpha = clamp(sp.life / sp.max, 0, 1);
          const dir = sp.vy < 0 ? 1 : -1;
          ctx.strokeStyle = hexA(sp.color, 0.82 * alpha);
          ctx.lineWidth = sp.label ? 2.1 : 1.3;
          ctx.beginPath();
          ctx.moveTo(sp.x, sp.y);
          ctx.lineTo(sp.x, sp.y + dir * sp.len);
          ctx.stroke();
          if (sp.label && alpha > 0.25) {
            ctx.font = `600 11px ${C.mono}, monospace`;
            ctx.fillStyle = hexA(sp.color, alpha);
            ctx.textAlign = "center";
            ctx.fillText(sp.label, sp.x, sp.y - dir * 6);
          }
        }
        sparksRef.current = sparksRef.current.filter((sp) => sp.life > 0);
      }
      // núcleo branco-quente que acende e arrefece para a cor do lado
      for (const f of flashesRef.current) {
        f.life -= dt;
        const q = clamp(1 - f.life / f.max, 0, 1);
        const rad = f.r * (q < 0.25 ? q / 0.25 : 1 - (q - 0.25) * 0.6) * 2.2;
        if (rad > 0.5) {
          const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, rad);
          g.addColorStop(0, hexA(C.ink, 0.95 * (1 - q)));
          g.addColorStop(0.35, hexA(f.color, 0.75 * (1 - q)));
          g.addColorStop(1, hexA(f.color, 0));
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(f.x, f.y, rad, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      flashesRef.current = flashesRef.current.filter((f) => f.life > 0);
      for (const r of ringsRef.current) {
        r.life -= dt;
        const q = clamp(1 - r.life / r.max, 0, 1);
        const rad = 3 + (r.r1 - 3) * (1 - Math.pow(1 - q, 3));
        ctx.strokeStyle = hexA(r.color, 0.85 * (r.life / r.max));
        ctx.lineWidth = 1.9;
        ctx.beginPath();
        ctx.arc(r.x, r.y, rad, 0, Math.PI * 2);
        ctx.stroke();
        // Segundo anel de choque em eco para explosões grandes
        if (r.r1 > 28) {
          ctx.strokeStyle = hexA(r.color, 0.42 * (r.life / r.max));
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(r.x, r.y, rad * 0.62, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      ringsRef.current = ringsRef.current.filter((r) => r.life > 0);
      // estilhaços em traço curto: o rasto mostra a velocidade e abranda com o atrito
      ctx.lineCap = "round";
      for (const p of particlesRef.current) {
        p.life -= dt;
        const drag = Math.pow(0.08, dt);
        p.vx *= drag;
        p.vy *= drag;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        ctx.strokeStyle = hexA(p.color, 0.95 * clamp(p.life / p.max, 0, 1));
        ctx.lineWidth = p.size;
        ctx.beginPath();
        ctx.moveTo(p.x - p.vx * 0.06, p.y - p.vy * 0.06);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
      }
      particlesRef.current = particlesRef.current.filter((p) => p.life > 0);
      ctx.globalCompositeOperation = "source-over";

      ctx.textAlign = "center";
      ctx.lineJoin = "round";
      for (const txt of textsRef.current) {
        txt.life -= dt;
        txt.y -= 11 * dt;
        const a = clamp(txt.life / txt.max, 0, 1);
        ctx.font = `700 11.5px ${C.mono}, monospace`;
        ctx.strokeStyle = hexA(C.bg, 0.92 * a);
        ctx.lineWidth = 3.5;
        ctx.strokeText(txt.txt, txt.x, txt.y);
        ctx.fillStyle = hexA(txt.color, a);
        ctx.fillText(txt.txt, txt.x, txt.y);
        if (txt.sub) {
          ctx.font = `500 11px ${C.sans}, sans-serif`;
          ctx.strokeText(txt.sub, txt.x, txt.y + 11);
          ctx.fillStyle = hexA(C.ink, 0.75 * a);
          ctx.fillText(txt.sub, txt.x, txt.y + 11);
        }
      }
      textsRef.current = textsRef.current.filter((x2) => x2.life > 0);

    };

    function stepShake(dt: number) {
      // mola crítica: o empurrão de uma liquidação grande volta ao sítio sem oscilar
      const sh = shakeRef.current;
      if (staticMode) {
        sh.y = 0;
        sh.v = 0;
      } else {
        const k = 320;
        sh.v += (-k * sh.y - 2 * Math.sqrt(k) * sh.v) * dt;
        sh.y = clamp(sh.y + sh.v * dt, -2, 2);
      }
      return sh.y;
    }

    // Uma única superfície visível. Só os efeitos precisam do relógio de animação.
    let scene: ReturnType<typeof drawScene>;
    let inputs: unknown[] = [];
    let paintedAt = -Infinity;
    let restoreFull = false;
    let slowFrames = 0;
    let sampleFrames = 0;
    const draw = (ms: number, dt: number) => {
      if (document.hidden) return;
      const d = dataRef.current;
      const next = [d.livePrice, d.quoteAt, d.battle, d.liquidations, d.candles, d.minuteCandles, d.heatmap,
        d.flowHistory, d.hlTriggers, d.flowSrc, modeRef.current, winRef.current, zoomRef.current,
        layersRef.current, levelRef.current, mouseRef.current, heatBmpRef.current];
      const repaint = invalid || announce || ms - paintedAt >= 250 ||
        next.some((value, i) => value !== inputs[i]);
      if (repaint) {
        inputs = next;
        invalid = false;
        paintedAt = ms;
        scene = drawScene();
      }
      const shake = stepShake(dt);
      const full = Math.abs(shake) > 0.03 || particlesRef.current.length > 0 ||
        flashesRef.current.length > 0 || ringsRef.current.length > 0 || queueRef.current.length > 0;
      screen.setTransform(1, 0, 0, 1, 0, 0);
      if (repaint || full || restoreFull) {
        screen.drawImage(surface, 0, 0);
      } else if (scene && !staticMode) {
        // As faíscas partem do preço corrente. Fora desta faixa nada se move.
        const left = Math.max(0, Math.floor((scene.nowX - 140) * dpr));
        const w = surface.width - left;
        screen.drawImage(surface, left, 0, w, surface.height, left, 0, w, surface.height);
      }
      restoreFull = full;
      if (!scene || staticMode) return;
      screen.save();
      screen.setTransform(dpr, 0, 0, dpr, 0, 0);
      screen.beginPath();
      screen.rect(scene.ML, scene.MT, scene.plotW, scene.plotH);
      screen.clip();
      if (Math.abs(shake) > 0.03) {
        screen.drawImage(surface, 0, shake, width, height);
        screen.translate(0, shake);
      }
      paintEffects(screen, scene, ms, dt);
      screen.restore();
    };

    let raf = 0;
    resize();
    function requestPaint() {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame((ms) => draw(ms, 0));
    }
    let last = 0;
    const loop = (ms: number) => {
      const dt = Math.min((ms - (last || ms)) / 1000, 0.05);
      // Histerese: reduzir apenas partículas secundárias, nunca amostras nem DPR.
      if (dt > 0.025) slowFrames++;
      if (++sampleFrames === 120) {
        economical = economical ? slowFrames > 6 : slowFrames >= 24;
        slowFrames = sampleFrames = 0;
      }
      last = ms;
      draw(ms, dt);
      if (!staticMode) raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    const timer = staticMode ? setInterval(() => {
      if (!document.hidden) draw(performance.now(), 0);
    }, 1500) : null;

    return () => {
      cancelAnimationFrame(raf);
      if (timer) clearInterval(timer);
      surface.width = surface.height = 0;
      ro.disconnect();
      themeObs.disconnect();
      wrap.removeEventListener("pointermove", onMove);
      wrap.removeEventListener("pointerleave", onLeave);
      wrap.removeEventListener("click", onTap);
      wrap.removeEventListener("keydown", onKey);
      clearReadoutRef.current = null;
      wrap.removeEventListener("blur", clearDetail);
      if (!pinnedRef.current) mouseRef.current = null;
    };
  }, [coin, subdued, t, fl, decimals, minUsd, onImpact]);

  const toggleLayer = (k: keyof Layers) =>
    setChoices((prev) => ({ ...prev, [k]: !layers[k] }));

  return (
    <div className="frontline-wrap relative h-full w-full overflow-hidden" data-mode={viewMode} data-window={WINDOWS[winIdx].key}>
      <div
        ref={wrapRef}
        className="absolute inset-0 cursor-crosshair"
        role="img"
        tabIndex={0}
        aria-describedby="chart-instructions"
        aria-label={viewMode === "profile" ? t("desk.profileAria", { coin, period: WINDOWS[winIdx].key }) : t("frontlineAria", { coin })}
      >
        <canvas ref={canvasRef} className="block" />
      </div>
      <span id="chart-instructions" className="sr-only">{t("desk.inspect")}</span>
      <span className="sr-only" ref={detailRef} role="status" data-testid="chart-detail" />

      {/* Controlos superiores esquerdos — estado + janela temporal + zoom */}
      <div className="cl-hud cl-hud-tl">
        <span className="cl-live-badge">
          <i
            className={battle.connection === "live" && !fallbackSrc ? "is-live" : "is-warn"}
            aria-hidden="true"
          />
          {fallbackSrc
            ? t("connFallback", { src: fallbackSrc })
            : battle.supported && boardTime && battle.connection === "live"
              ? t("boardShort", { time: boardTime })
            : battle.supported
              ? t(`conn.${battle.connection === "unsupported" ? "offline" : battle.connection}`)
              : t("battleUnsupported")}
        </span>
        <div className="cl-seg" role="group" aria-label={t("windowAria")}>
            {WINDOWS.map((w, i) => (
              <button
                disabled={!ready}
                key={w.key}
                title={w.key === "LIVE" ? t("desk.liveWindow") : undefined}
                type="button"
                onClick={() => setWinIdx(i)}
                aria-pressed={i === winIdx}
                className={i === winIdx ? "is-active" : ""}
              >
                {w.key}
              </button>
            ))}
          </div>
        <select className="cl-zoom-select" aria-label={t("zoomAria")} disabled={!ready}
          value={zoomIdx} onChange={(event) => setZoomIdx(Number(event.target.value))}>
          {ZOOMS.map((z, i) => <option key={z.key} value={i}>{z.key}</option>)}
        </select>
        <div className="cl-seg cl-hud-zoom" role="group" aria-label={t("zoomAria")}>
          {ZOOMS.map((z, i) => (
            <button
              disabled={!ready}
              key={z.key}
              type="button"
              onClick={() => setZoomIdx(i)}
              aria-pressed={i === zoomIdx}
              className={i === zoomIdx ? "is-active" : ""}
            >
              {fl === "pt" ? z.key.replace("%", " %") : z.key}
            </button>
          ))}
        </div>
      </div>

      {/* Controlos superiores direitos — Curva Temporal / Perfil de Preço + Camadas */}
      <div className="cl-hud cl-hud-tr"
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setLayersOpen(false);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape" && layersOpen) {
            setLayersOpen(false);
            layerToggleRef.current?.focus();
          }
        }}>
        <div className="cl-seg" role="group" aria-label={t("desk.chart")}>
          <button
            type="button"
            aria-pressed={viewMode === "curve"}
            disabled={!ready}
            onClick={() => setViewMode("curve")}
            className={viewMode === "curve" ? "is-active" : ""}
          >
            {t("desk.curve")}
          </button>
          <button
            type="button"
            aria-pressed={viewMode === "profile"}
            disabled={!ready}
            onClick={() => setViewMode("profile")}
            className={viewMode === "profile" ? "is-active" : ""}
          >
            {t("desk.profile")}
          </button>
        </div>
        {viewMode === "curve" && level !== "citizen" && (
          <>
          <button type="button" className="cl-layer-toggle" disabled={!ready} aria-label={t("desk.layers")} ref={layerToggleRef} aria-expanded={layersOpen}
            onClick={() => setLayersOpen((open) => !open)}>
            <ControlIcon name="layers" /> <span>{t("desk.layers")}</span>
          </button>
          <div className={`cl-seg cl-hud-layers${layersOpen ? " is-open" : ""}`} role="group" aria-label={t("layersAria")}>
            {(
              [
                ["heat", t("layerHeat")],
                ["sparks", t("desk.trades")],
                ["walls", t("layerWalls")],
                ["clusters", t("layerClusters")],
                ["options", t("desk.options")],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={layers[key]}
                onClick={() => toggleLayer(key)}
                className={layers[key] ? "is-active" : ""}
              >
                {label}
              </button>
            ))}
          </div>
          </>
        )}
      </div>

      {/* Alerta discreto de evento relevante (apenas na curva temporal) */}
      {viewMode === "curve" && latestAlert && latestAlert.usd && (
        <div className="cl-event-pill" aria-live="polite">
          <span className="cl-event-dot" aria-hidden="true" />
          <span>
            {latestAlert.kind === "wall_pulled"
              ? t("desk.pulled")
              : latestAlert.kind === "cascade"
                ? t("desk.cascade")
                : t("desk.clash")}
          </span>
          <strong>
            {formatNumber(latestAlert.usd, fl, { compact: true, currency: "USD", decimals: 1 })}
          </strong>
          {latestAlert.p != null && (
            <em>@ {formatNumber(latestAlert.p, fl, { decimals })}</em>
          )}
        </div>
      )}
    </div>
  );
}
