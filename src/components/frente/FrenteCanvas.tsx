"use client";

import { useEffect, useMemo, useRef, useState, useId } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { ForceLiqEvent } from "@/lib/hooks/useForceLiquidations";
import type { FrenteCandle } from "@/lib/frente/candles";
import type { FrenteCoin } from "@/lib/frente/coins";
import type { HeatmapData } from "@/lib/frente/heatmapTypes";
import { FRENTE_COIN_CONFIG } from "@/lib/frente/coins";
import { useMotion } from "@/lib/motion/useMotion";
import { formatNumber, type FormatLocale } from "@/lib/format";

/**
 * O CANVAS DA FRENTE — a peça de assinatura da /frente.
 *
 * Camadas (de baixo para cima):
 *  1. grelha fina de preço/tempo
 *  2. envelope high-low do trilho (a banda por onde o preço passou)
 *  3. pops de liquidações REAIS em preço×tempo (medido — triângulos ▲▼)
 *  4. trilho de preço (linha dos fechos + extensão ao vivo)
 *  5. a linha da frente: horizontal no preço vivo, phosphor, com tag
 *
 * Tudo respira: o ponto vivo pulsa na cadência do Maestro, os pops nascem
 * com física (expansão + decaimento), o preço actualiza-se ao segundo.
 * reduced-motion/repouso → frame estático, redesenhado só com dados novos.
 *
 * Acessibilidade: tabela escondida com as velas recentes + resumo aria.
 */

const ZOOM_STEPS = [1, 2, 3, 5, 8, 10] as const;
const DEFAULT_ZOOM_IDX = 2; // ±3%
const POP_BIRTH_MS = 1100;
const MAX_DT_SEC = 4; // cap de dt para saltos de tab oculto

type Palette = {
  ink: string;
  muted: string;
  faint: string;
  line: string;
  up: string;
  down: string;
  accent: string;
  accent2: string;
  phosphor: string;
  warn: string;
  bg: string;
};

function readPalette(): Palette {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string, fb: string) => css.getPropertyValue(name).trim() || fb;
  return {
    ink: v("--ink", "#eaf0ff"),
    muted: v("--muted", "#9aa8c7"),
    faint: v("--faint", "#6b7a9c"),
    line: v("--line", "rgba(124,156,255,0.12)"),
    up: v("--up", "#00f0a8"),
    down: v("--down", "#ff4d7d"),
    accent: v("--accent", "#9b6cff"),
    accent2: v("--accent-2", "#22e6ff"),
    phosphor: v("--phosphor", "#b6ffe0"),
    warn: v("--warn", "#ffc247"),
    bg: v("--bg", "#05070e"),
  };
}

function hexToRgb(hex: string): [number, number, number] | null {
  const m = hex.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return null;
  let h = m[1];
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function withAlpha(color: string, alpha: number): string {
  const rgb = hexToRgb(color);
  if (!rgb) return color;
  return `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha})`;
}

/** Passos "redondos" de preço para a grelha vertical. */
function nicePriceStep(range: number): number {
  const target = range / 5;
  const mag = Math.pow(10, Math.floor(Math.log10(target)));
  for (const mult of [1, 2, 2.5, 5, 10]) {
    if (mag * mult >= target) return mag * mult;
  }
  return mag * 10;
}

/** Leitura forense: calor estimado num ponto (tempo, preço). */
function heatAtPoint(
  hm: HeatmapData,
  timeSec: number,
  price: number,
): { longs: number; shorts: number } | null {
  if (hm.strips.length === 0 || !(price >= hm.priceMin)) return null;
  const idx = Math.floor((price - hm.priceMin) / hm.binSize);
  if (idx < 0 || idx >= hm.binCount) return null;
  // strip mais próxima no tempo
  let best: (typeof hm.strips)[number] | null = null;
  let bestD = Infinity;
  for (const s of hm.strips) {
    const d = Math.abs(s.time + 1800 - timeSec);
    if (d < bestD) {
      bestD = d;
      best = s;
    }
  }
  if (!best || bestD > 7200) return null;
  return { longs: best.longs[idx] ?? 0, shorts: best.shorts[idx] ?? 0 };
}

type HoverInfo = {
  x: number;
  y: number;
  time: number;
  price: number;
  candle: FrenteCandle | null;
  events: ForceLiqEvent[];
  /** largura do wrap no momento do evento — para o painel não sair do ecrã. */
  wrapW: number;
} | null;

export function FrenteCanvas({
  coin,
  candles,
  livePrice,
  liqEvents,
  connected,
  heatmap,
}: {
  coin: FrenteCoin;
  candles: FrenteCandle[];
  livePrice: number | null;
  liqEvents: ForceLiqEvent[];
  connected: boolean;
  heatmap?: HeatmapData | null;
}) {
  const t = useTranslations("frente");
  const locale = useLocale();
  const fl: FormatLocale = locale === "pt" ? "pt" : "en";
  const motion = useMotion();
  const tableId = useId();

  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [zoomIdx, setZoomIdx] = useState(DEFAULT_ZOOM_IDX);
  const [hover, setHover] = useState<HoverInfo>(null);

  // Estado mutável de render — fora do React para o loop de animação.
  const candlesRef = useRef<FrenteCandle[]>(candles);
  const livePriceRef = useRef<number | null>(livePrice);
  const eventsRef = useRef<ForceLiqEvent[]>(liqEvents);
  const paletteRef = useRef<Palette | null>(null);
  const mouseRef = useRef<{ x: number; y: number } | null>(null);
  const bornPopsRef = useRef<Map<string, number>>(new Map());
  const zoomIdxRef = useRef(zoomIdx);
  const animStateRef = useRef({ raf: 0, lastFrame: 0 });
  const heatmapRef = useRef<HeatmapData | null | undefined>(heatmap);
  // Campo de calor pré-renderizado em espaço de dados (1px = bin×strip) —
  // por frame é um único drawImage escalado, custo GPU marginal.
  const heatCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const heatMaxRef = useRef(0);

  const decimals = FRENTE_COIN_CONFIG[coin].priceDecimals;

  // ---- sincronização de props para refs ---------------------------------
  useEffect(() => {
    candlesRef.current = candles;
  }, [candles]);
  useEffect(() => {
    livePriceRef.current = livePrice;
  }, [livePrice]);
  useEffect(() => {
    eventsRef.current = liqEvents;
    // Registar nascimento dos eventos novos (para a animação de entrada).
    const now = performance.now();
    for (const e of liqEvents) {
      if (!bornPopsRef.current.has(e.id)) {
        bornPopsRef.current.set(e.id, now);
      }
    }
  }, [liqEvents]);
  useEffect(() => {
    zoomIdxRef.current = zoomIdx;
  }, [zoomIdx]);

  // Pré-render do campo de calor — a função vive num ref atribuído em
  // effect (nunca durante render) e só lê refs/DOM quando invocada.
  const buildHeatRef = useRef<() => void>(() => {});
  useEffect(() => {
    buildHeatRef.current = () => {
    const hm = heatmapRef.current;
    if (!hm || hm.strips.length === 0) {
      heatCanvasRef.current = null;
      heatMaxRef.current = 0;
      return;
    }
    const W = hm.strips.length;
    const Hh = hm.binCount;
    const off = document.createElement("canvas");
    off.width = W;
    off.height = Hh;
    const octx = off.getContext("2d");
    if (!octx) return;
    const img = octx.createImageData(W, Hh);

    // Escala logarítmica — o calor domina ordens de grandeza.
    let maxV = 0;
    for (const s of hm.strips) {
      for (let i = 0; i < Hh; i++) {
        if (s.longs[i] > maxV) maxV = s.longs[i];
        if (s.shorts[i] > maxV) maxV = s.shorts[i];
      }
    }
    heatMaxRef.current = maxV;
    // Escala de raiz quadrada — a log comprimia tanto que TODOS os bins
    // ficavam saturados (parede sólida). sqrt preserva hierarquia:
    // 10% do pico → alpha 0.32, 1% → 0.1. O calor é um sussurro estruturado,
    // nunca uma parede.
    const sqrtMax = Math.sqrt(Math.max(maxV, 1));
    void sqrtMax;

    // Cores por lado — longs (venda forçada) na família down, shorts na up.
    const pal = readPalette();
    const upRgb = hexToRgb(pal.up) ?? [0, 240, 168];
    const downRgb = hexToRgb(pal.down) ?? [255, 77, 125];

    for (let sx = 0; sx < W; sx++) {
      const strip = hm.strips[sx];
      for (let bin = 0; bin < Hh; bin++) {
        // bin 0 = preço mais baixo → linha de baixo no espaço de dados.
        const row = Hh - 1 - bin;
        const lv = strip.longs[bin];
        const sv = strip.shorts[bin];
        const px = (row * W + sx) * 4;
        // expoente 1.7 sobre a curva sqrt — a névoa fraca some, os clusters
        // fortes estalam. Sem isto o campo é uma nuvem uniforme sem hierarquia.
        const curve = (v: number) => {
          const a = Math.min(Math.sqrt(v) / sqrtMax, 1);
          return Math.pow(a, 1.7);
        };
        if (lv > 0) {
          const a = curve(lv);
          img.data[px] = downRgb[0];
          img.data[px + 1] = downRgb[1];
          img.data[px + 2] = downRgb[2];
          img.data[px + 3] = Math.round(a * 165);
        }
        if (sv > 0) {
          const a = curve(sv);
          // shorts sobrepõem-se com mistura simples — as zonas raramente colidem.
          if (img.data[px + 3] > 0) {
            img.data[px] = Math.round((img.data[px] + upRgb[0]) / 2);
            img.data[px + 1] = Math.round((img.data[px + 1] + upRgb[1]) / 2);
            img.data[px + 2] = Math.round((img.data[px + 2] + upRgb[2]) / 2);
            img.data[px + 3] = Math.min(210, img.data[px + 3] + Math.round(a * 110));
          } else {
            img.data[px] = upRgb[0];
            img.data[px + 1] = upRgb[1];
            img.data[px + 2] = upRgb[2];
            img.data[px + 3] = Math.round(a * 150);
          }
        }
      }
    }
    octx.putImageData(img, 0, 0);

    // Campo contínuo: upscale 4× com interpolação bilinear. As liquidações
    // vivem em preços exactos — a grelha é só a unidade de cálculo; o campo
    // interpolado é a representação visualmente honesta dessa continuidade.
    const SCALE = 4;
    const smooth = document.createElement("canvas");
    smooth.width = W * SCALE;
    smooth.height = Hh * SCALE;
    const sctx = smooth.getContext("2d");
    if (sctx) {
      sctx.imageSmoothingEnabled = true;
      sctx.imageSmoothingQuality = "high";
      sctx.drawImage(off, 0, 0, W * SCALE, Hh * SCALE);
      heatCanvasRef.current = smooth;
    } else {
      heatCanvasRef.current = off;
    }
  };
    // construir uma vez ao montar — os dados actuais são lidos do ref a
    // cada invocação, não do fecho.
    buildHeatRef.current();
  }, []);

  useEffect(() => {
    heatmapRef.current = heatmap;
    buildHeatRef.current();
  }, [heatmap]);

  // Reset do rasto de pops ao trocar de moeda.
  useEffect(() => {
    bornPopsRef.current.clear();
  }, [coin]);

  // ---- loop de render ----------------------------------------------------
  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const maybeCtx = canvas.getContext("2d");
    if (!maybeCtx) return;
    // binding novo — o narrowing do guarda original não atravessa
    // a function declaration hoisted (draw) no typecheck.
    const ctx = maybeCtx;

    paletteRef.current = readPalette();

    // Re-lê a paleta quando o tema muda (data-theme no <html>) —
    // e refaz o pré-render do calor, que usa cores do tema.
    const themeObserver = new MutationObserver(() => {
      paletteRef.current = readPalette();
      buildHeatRef.current();
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });

    let width = 0;
    let height = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      const rect = wrap.getBoundingClientRect();
      width = Math.max(100, rect.width);
      height = Math.max(100, rect.height);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

    const staticMode = motion.subdued;

    function draw(nowMs: number) {
      const pal = paletteRef.current;
      if (!pal) return;
      const dt = Math.min((nowMs - animStateRef.current.lastFrame) / 1000, MAX_DT_SEC);
      animStateRef.current.lastFrame = nowMs;
      void dt;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const bars = candlesRef.current;
      if (bars.length < 2) {
        ctx.fillStyle = pal.faint;
        ctx.font = "12px 'Martian Mono', monospace";
        ctx.textAlign = "center";
        ctx.fillText(t("canvasWaiting"), width / 2, height / 2);
        return;
      }

      // Extensão ao vivo: o último bar acompanha o tick (roll por intervalo).
      const live = livePriceRef.current;
      const intervalSec = Math.max(60, bars[1].time - bars[0].time);
      // ATENÇÃO: nowMs é o relógio do rAF (desde o arranque da página),
      // NÃO epoch — para tudo o que cruza com tempos de dados usa-se
      // Date.now(). Misturar os dois relógios esmaga o tempo para x≈0.
      const nowSec = Math.floor(Date.now() / 1000);
      const barsX = bars.slice();
      const last = barsX[barsX.length - 1];
      if (live != null) {
        if (nowSec - last.time >= intervalSec) {
          barsX.push({
            time: last.time + intervalSec,
            open: last.close,
            high: Math.max(last.close, live),
            low: Math.min(last.close, live),
            close: live,
            volume: 0,
          });
        } else {
          barsX[barsX.length - 1] = {
            ...last,
            close: live,
            high: Math.max(last.high, live),
            low: Math.min(last.low, live),
          };
        }
      }

      const mid = live ?? last.close;
      const zoom = ZOOM_STEPS[zoomIdxRef.current] / 100;
      const padRightSec = intervalSec * 8;

      const t1 = nowSec + padRightSec;
      const t0 = barsX[0].time;
      const pHi = mid * (1 + zoom);
      const pLo = mid * (1 - zoom);

      const marginL = 8;
      const marginR = 74; // escala de preço à direita
      const marginT = 10;
      const marginB = 22; // escala de tempo
      const plotW = width - marginL - marginR;
      const plotH = height - marginT - marginB;

      const x = (time: number) =>
        marginL + ((time - t0) / (t1 - t0)) * plotW;
      const y = (price: number) =>
        marginT + (1 - (price - pLo) / (pHi - pLo)) * plotH;

      // ---- 1. grelha -----------------------------------------------------
      const step = nicePriceStep(pHi - pLo);
      ctx.strokeStyle = pal.line;
      ctx.fillStyle = pal.faint;
      ctx.lineWidth = 1;
      ctx.font = "10px 'Martian Mono', monospace";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      const firstGrid = Math.ceil(pLo / step) * step;
      for (let p = firstGrid; p <= pHi; p += step) {
        const gy = y(p);
        ctx.beginPath();
        ctx.moveTo(marginL, gy);
        ctx.lineTo(width - marginR, gy);
        ctx.stroke();
        const label = formatNumber(p, fl, {
          decimals: step >= 100 ? 0 : decimals + 1,
        });
        ctx.fillText(label, width - marginR + 8, gy);
      }

      // Ticks de tempo — a cada ~quarto da janela visível.
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      const span = t1 - t0;
      // Passo de tempo redondo — 1/2/3/4/6/12h — nunca ímpares tipo 9,5h.
      // Densidade consciente da largura: rótulos com dia+mês pedem ~110px;
      // em ecrãs estreitos há menos ticks, nunca encavalitados.
      const spanSec = t1 - t0;
      const maxTicks = Math.max(2, Math.floor((width - marginL - marginR) / 110));
      const targetStep = spanSec / maxTicks;
      const NICE = [3600, 7200, 10800, 14400, 21600, 43200, 86400];
      const tickEvery = NICE.find((s) => s >= targetStep) ?? 86400;
      const firstTick = Math.ceil(t0 / tickEvery) * tickEvery;
      for (let tt = firstTick; tt <= nowSec; tt += tickEvery) {
        const tx = x(tt);
        if (tx < marginL + 10 || tx > width - marginR - 10) continue;
        // passos ≥12h pedem o dia — horas soltas repetem-se entre dias.
        const fmt: Intl.DateTimeFormatOptions =
          tickEvery >= 43200
            ? { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }
            : { hour: "2-digit", minute: "2-digit" };
        ctx.fillText(
          new Date(tt * 1000).toLocaleString(
            fl === "pt" ? "pt-PT" : "en-US",
            fmt,
          ),
          tx,
          height - marginB + 6,
        );
      }
      void span;

      // ---- 1.5 campo de calor — liquidações estimadas por nível ----------
      // Um drawImage escalado: o offscreen está em espaço de dados
      // (coluna = strip horário, linha = bin de preço) e o viewport faz o
      // recorte+stretch exactos. Fonte e destino usam os MESMOS preços e
      // tempos clampeados — a correspondência é linear nos dois eixos.
      const heatCanvas = heatCanvasRef.current;
      const hm = heatmapRef.current;
      if (heatCanvas && hm && hm.strips.length > 0) {
        const firstStrip = hm.strips[0].time;
        const lastStrip = hm.strips[hm.strips.length - 1].time;
        const stripSpan = Math.max(3600, lastStrip - firstStrip + 3600);
        const hmPriceMax = hm.priceMin + hm.binSize * hm.binCount;
        const hmSpan = hmPriceMax - hm.priceMin;

        const visT0 = Math.max(t0, firstStrip);
        const visT1 = Math.min(t1, firstStrip + stripSpan);
        const pTop = Math.min(pHi, hmPriceMax);
        const pBot = Math.max(pLo, hm.priceMin);

        if (visT1 > visT0 && pTop > pBot) {
          // o offscreen pode estar upscalado (campo suave) — factor de
          // escala horizontal derivado das dimensões reais, nunca assumido.
          // (o vertical é inerente: rowOf já trabalha em pixéis do canvas)
          const scaleX = heatCanvas.width / hm.strips.length;
          const sPerCol = stripSpan / hm.strips.length;
          const sx = ((visT0 - firstStrip) / sPerCol) * scaleX;
          const sw = Math.max(0.5, ((visT1 - visT0) / sPerCol) * scaleX);
          // linha do offscreen para um preço — linear, invertida (row 0 = topo)
          const rowOf = (p: number) =>
            ((hmPriceMax - p) / hmSpan) * heatCanvas.height;
          const sy = Math.max(0, rowOf(pTop));
          const sh = Math.max(0.5, Math.min(heatCanvas.height, rowOf(pBot)) - sy);

          const dx = x(visT0);
          const dw = x(visT1) - dx;
          const dy = y(pTop);
          const dh = y(pBot) - dy;

          if (dw > 0 && dh > 0 && sh > 0 && sx < heatCanvas.width) {
            ctx.save();
            ctx.globalAlpha = 0.8;
            ctx.imageSmoothingEnabled = true;
            ctx.drawImage(
              heatCanvas,
              Math.max(0, sx), sy, sw, sh,
              dx, dy, dw, dh,
            );
            ctx.restore();
          }
        }
      }

      // ---- 2. envelope high-low ------------------------------------------
      ctx.beginPath();
      let started = false;
      for (const b of barsX) {
        const bx = x(b.time);
        if (bx < marginL - 40) continue;
        const yh = y(b.high);
        if (!started) {
          ctx.moveTo(bx, yh);
          started = true;
        } else ctx.lineTo(bx, yh);
      }
      for (let i = barsX.length - 1; i >= 0; i--) {
        const b = barsX[i];
        const bx = x(b.time);
        if (bx < marginL - 40) continue;
        ctx.lineTo(bx, y(b.low));
      }
      ctx.closePath();
      ctx.fillStyle = withAlpha(pal.accent2, 0.05);
      ctx.fill();

      // ---- 3. pops de liquidações reais ----------------------------------
      const x1 = x(nowSec);
      for (const e of eventsRef.current) {
        const ex = x(e.time / 1000);
        if (ex < marginL - 20 || ex > x1 + 20) continue;
        if (e.price < pLo || e.price > pHi) continue;
        const ey = y(e.price);
        const birth = bornPopsRef.current.get(e.id) ?? 0;
        const ageMs = nowMs - birth;
        const born = Math.min(ageMs / POP_BIRTH_MS, 1);
        // Tamanho ∝ raiz do nocional — escala logarítmica suave.
        const base = 3.5 + Math.min(Math.sqrt(e.notional) / 90, 9);
        const color = e.side === "long" ? pal.down : pal.up;

        // Anel de nascimento — expansão + fade, modulado pelo Maestro.
        if (!staticMode && born < 1) {
          const ringR = base + (1 - born) * 26;
          ctx.beginPath();
          ctx.arc(ex, ey, ringR, 0, Math.PI * 2);
          ctx.strokeStyle = withAlpha(color, 0.55 * born);
          ctx.lineWidth = 1.4;
          ctx.stroke();
        }

        // Núcleo: triângulo — ▼ longos varridos (venda forçada), ▲ curtos.
        const r = base * (staticMode ? 1 : 0.6 + 0.4 * (1 - born * 0.4));
        const fade = Math.max(0.35, 1 - (nowSec - e.time / 1000) / 3600);
        ctx.beginPath();
        if (e.side === "long") {
          ctx.moveTo(ex, ey + r);
          ctx.lineTo(ex - r * 0.85, ey - r * 0.6);
          ctx.lineTo(ex + r * 0.85, ey - r * 0.6);
        } else {
          ctx.moveTo(ex, ey - r);
          ctx.lineTo(ex - r * 0.85, ey + r * 0.6);
          ctx.lineTo(ex + r * 0.85, ey + r * 0.6);
        }
        ctx.closePath();
        ctx.fillStyle = withAlpha(color, 0.85 * fade);
        ctx.fill();
        ctx.strokeStyle = withAlpha(pal.bg, 0.8);
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // ---- 4. trilho de preço --------------------------------------------
      ctx.beginPath();
      let first = true;
      for (const b of barsX) {
        const bx = x(b.time);
        if (bx < marginL - 40) continue;
        const by = y(b.close);
        if (first) {
          ctx.moveTo(bx, by);
          first = false;
        } else ctx.lineTo(bx, by);
      }
      // Contorno escuro por baixo — o trilho lê-se sobre qualquer calor.
      ctx.lineJoin = "round";
      ctx.strokeStyle = withAlpha(pal.bg, 0.85);
      ctx.lineWidth = 4.2;
      ctx.stroke();
      ctx.strokeStyle = withAlpha(pal.accent2, 0.95);
      ctx.lineWidth = 1.7;
      ctx.stroke();

      // ---- 5. a linha da frente ------------------------------------------
      if (live != null && live >= pLo && live <= pHi) {
        const fy = y(live);
        ctx.beginPath();
        ctx.moveTo(marginL, fy);
        ctx.lineTo(width - marginR, fy);
        ctx.strokeStyle = withAlpha(pal.phosphor, 0.55);
        ctx.lineWidth = 1;
        ctx.setLineDash([5, 4]);
        ctx.stroke();
        ctx.setLineDash([]);

        // O ponto vivo — pulsa na cadência do Maestro (nunca decoração:
        // é o batimento da ligação; em repouso fica fixo).
        const pulse = staticMode
          ? 0.5
          : 0.5 + 0.5 * Math.sin((nowMs / 1000) * ((2 * Math.PI) / 2.4));
        const dotR = 3 + pulse * 1.6;
        const glowR = 6 + pulse * (4 + 5 * motion.agitation);
        ctx.beginPath();
        ctx.arc(x1, fy, glowR, 0, Math.PI * 2);
        ctx.fillStyle = withAlpha(pal.phosphor, 0.14 + pulse * 0.1);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(x1, fy, dotR, 0, Math.PI * 2);
        ctx.fillStyle = pal.phosphor;
        ctx.fill();

        // Tag de preço na margem direita.
        const tag = formatNumber(live, fl, { decimals });
        ctx.font = "bold 11px 'Martian Mono', monospace";
        const tagW = ctx.measureText(tag).width + 12;
        const tagX = width - marginR + 2;
        const tagY = fy - 9;
        ctx.fillStyle = withAlpha(pal.phosphor, 0.9);
        ctx.fillRect(tagX, tagY, tagW, 18);
        ctx.fillStyle = pal.bg;
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText(tag, tagX + 6, fy + 0.5);
      }

      // Crosshair — desenhado a partir do rasto do rato.
      const mouse = mouseRef.current;
      if (mouse && mouse.x > marginL && mouse.x < width - marginR) {
        ctx.beginPath();
        ctx.moveTo(mouse.x, marginT);
        ctx.lineTo(mouse.x, height - marginB);
        ctx.strokeStyle = withAlpha(pal.faint, 0.5);
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    let running = true;
    const animState = animStateRef.current;
    const loop = (nowMs: number) => {
      if (!running) return;
      draw(nowMs);
      if (!staticMode) {
        animState.raf = requestAnimationFrame(loop);
      }
    };
    animState.raf = requestAnimationFrame(loop);

    // Em modo estático redesenha-se só quando os dados mudam.
    let staticInterval: ReturnType<typeof setInterval> | null = null;
    if (staticMode) {
      staticInterval = setInterval(() => draw(performance.now()), 2000);
    }

    return () => {
      running = false;
      cancelAnimationFrame(animState.raf);
      if (staticInterval) clearInterval(staticInterval);
      ro.disconnect();
      themeObserver.disconnect();
    };
  }, [coin, motion.subdued, motion.agitation, t, fl, decimals]);

  // ---- crosshair → painel de leitura -------------------------------------
  const onMove = (ev: React.PointerEvent<HTMLDivElement>) => {
    const rect = wrapRef.current?.getBoundingClientRect();
    if (!rect) return;
    const px = ev.clientX - rect.left;
    const py = ev.clientY - rect.top;
    mouseRef.current = { x: px, y: py };

    const bars = candlesRef.current;
    if (bars.length < 2) return;
    const width = rect.width;
    const marginL = 8;
    const marginR = 74;
    const plotW = width - marginL - marginR;
    const intervalSec = Math.max(60, bars[1].time - bars[0].time);
    const padRightSec = intervalSec * 8;
    const nowSec = Math.floor(Date.now() / 1000);
    const t1 = nowSec + padRightSec;
    const t0 = bars[0].time;
    const timeAt = t0 + ((px - marginL) / plotW) * (t1 - t0);

    const mid = livePriceRef.current ?? bars[bars.length - 1].close;
    const zoom = ZOOM_STEPS[zoomIdxRef.current] / 100;
    const marginT = 10;
    const marginB = 22;
    const plotH = rect.height - marginT - marginB;
    const pHi = mid * (1 + zoom);
    const pLo = mid * (1 - zoom);
    const priceAt = pLo + (1 - (py - marginT) / plotH) * (pHi - pLo);

    // Vela mais próxima no tempo.
    let candle: FrenteCandle | null = null;
    let best = Infinity;
    for (const b of bars) {
      const d = Math.abs(b.time + intervalSec / 2 - timeAt);
      if (d < best) {
        best = d;
        candle = b;
      }
    }
    if (best > intervalSec) candle = null;

    const near = eventsRef.current.filter(
      (e) => Math.abs(e.time / 1000 - timeAt) < intervalSec / 2,
    );

    setHover({ x: px, y: py, time: timeAt, price: priceAt, candle, events: near, wrapW: rect.width });
  };

  const onLeave = () => {
    mouseRef.current = null;
    setHover(null);
  };

  const usd = (n: number) =>
    formatNumber(n, fl, { compact: true, currency: "USD", decimals: 1 });

  const recentBars = useMemo(() => candles.slice(-12), [candles]);

  return (
    <div className="frente-canvas-wrap relative h-full w-full">
      <div
        ref={wrapRef}
        className="absolute inset-0 cursor-crosshair"
        onPointerMove={onMove}
        onPointerLeave={onLeave}
        role="img"
        aria-label={t("canvasAria", { coin })}
        aria-describedby={tableId}
      >
        <canvas ref={canvasRef} className="block" />
      </div>

      {/* Controlo de zoom — ±% em volta do preço vivo.
          Em ecrãs estreitos o rótulo cede e os passos longos escondem-se —
          o gesto de pinça não existe no canvas, os botões são a única via. */}
      <div className="absolute right-[78px] top-2 z-10 flex items-center gap-1">
        <span className="mr-1 hidden font-mono text-[0.625rem] uppercase tracking-wider text-faint lg:inline">
          {t("zoom")}
        </span>
        {ZOOM_STEPS.map((z, i) => (
          <button
            key={z}
            type="button"
            onClick={() => setZoomIdx(i)}
            aria-pressed={i === zoomIdx}
            className={`border px-1.5 py-0.5 font-mono text-[0.625rem] tabular-nums transition ${
              z >= 8 ? "hidden sm:block" : ""
            } ${
              i === zoomIdx
                ? "border-accent text-accent"
                : "border-line text-faint hover:text-muted"
            }`}
          >
            ±{z}%
          </button>
        ))}
      </div>

      {/* Ligação ao vivo — phosphor, no canto. */}
      <div className="absolute left-2 top-2 z-10 flex items-center gap-1.5">
        <span
          className={`inline-block h-1.5 w-1.5 rounded-full ${
            connected ? "bg-[var(--phosphor)] glyph-live" : "bg-[var(--stale)]"
          }`}
          aria-hidden="true"
        />
        <span className="font-mono text-[0.625rem] uppercase tracking-wider text-faint">
          {connected ? t("canvasLive") : t("canvasStale")}
        </span>
      </div>

      {/* Painel do crosshair — segue o rato, nunca tapa a frente. */}
      {hover && (
        <div
          className="pointer-events-none absolute z-20 border border-line bg-[var(--surface)]/95 px-2.5 py-2 shadow-sm"
          style={{
            left: Math.min(hover.x + 14, hover.wrapW - 190),
            top: Math.max(hover.y - 60, 8),
          }}
        >
          <div className="font-mono text-[0.625rem] uppercase tracking-wider text-faint">
            {new Date(hover.time * 1000).toLocaleString(
              fl === "pt" ? "pt-PT" : "en-US",
              { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" },
            )}
          </div>
          <div className="num mt-0.5 text-sm text-ink">
            {formatNumber(hover.price, fl, { decimals })}
          </div>
          {hover.candle && (
            <div className="mt-1 grid grid-cols-4 gap-2 font-mono text-[0.625rem] tabular-nums text-muted">
              <span>O {formatNumber(hover.candle.open, fl, { decimals })}</span>
              <span>H {formatNumber(hover.candle.high, fl, { decimals })}</span>
              <span>L {formatNumber(hover.candle.low, fl, { decimals })}</span>
              <span>C {formatNumber(hover.candle.close, fl, { decimals })}</span>
            </div>
          )}
          {hover.events.length > 0 && (
            <ul className="mt-1 space-y-0.5">
              {hover.events.slice(0, 3).map((e) => (
                <li
                  key={e.id}
                  className={`font-mono text-[0.625rem] tabular-nums ${
                    e.side === "long" ? "text-down" : "text-up"
                  }`}
                >
                  {e.side === "long" ? "▼" : "▲"} {usd(e.notional)}{" "}
                  {t(e.side === "long" ? "liqLong" : "liqShort")}
                </li>
              ))}
            </ul>
          )}
          {heatmap &&
            (() => {
              const hv = heatAtPoint(heatmap, hover.time, hover.price);
              if (!hv || (hv.longs < 1 && hv.shorts < 1)) return null;
              return (
                <div className="mt-1 border-t border-line pt-1">
                  <div className="font-mono text-[0.5625rem] uppercase tracking-wider text-faint">
                    {t("heatHoverTitle")}
                  </div>
                  {hv.shorts >= 1 && (
                    <div className="num text-[0.625rem] text-up">
                      ▲ {usd(hv.shorts)} {t("heatHoverShorts")}
                    </div>
                  )}
                  {hv.longs >= 1 && (
                    <div className="num text-[0.625rem] text-down">
                      ▼ {usd(hv.longs)} {t("heatHoverLongs")}
                    </div>
                  )}
                </div>
              );
            })()}
        </div>
      )}

      {/* Tabela acessível — as velas recentes em texto. */}
      <div className="sr-only">
        <table id={tableId}>
          <caption>{t("canvasTableCaption", { coin })}</caption>
          <thead>
            <tr>
              <th>{t("colTime")}</th>
              <th>{t("colOpen")}</th>
              <th>{t("colHigh")}</th>
              <th>{t("colLow")}</th>
              <th>{t("colClose")}</th>
            </tr>
          </thead>
          <tbody>
            {recentBars.map((b) => (
              <tr key={b.time}>
                <td>{new Date(b.time * 1000).toISOString()}</td>
                <td>{b.open}</td>
                <td>{b.high}</td>
                <td>{b.low}</td>
                <td>{b.close}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
