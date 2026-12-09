"use client";

import { useMotion } from "@/lib/motion/useMotion";
import {
  useForceLiquidations,
  type ForceLiqEvent,
} from "@/lib/hooks/useForceLiquidations";
import type { LiveTickerState } from "@/lib/hooks/useLiveTicker";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef } from "react";

/**
 * A CORRENTE VIVA — o mercado desenhado em tempo real, não um gráfico parado.
 *
 * Porque existe: as visualizações do produto eram SVG estático com animação de
 * entrada — faziam wipe uma vez e congelavam. Esta não pára: a onda avança a
 * cada frame, cada tick real empurra uma amostra nova, e cada liquidação real
 * bate no campo. O ecrã está vivo porque o mercado está vivo.
 *
 * Honestidade (Regra nº1): a onda só avança com ticks REAIS. Sem ligação, o
 * campo congela e di-lo — nunca inventa movimento para parecer ocupado.
 */

type Sample = { t: number; v: number; q?: number };
type Impact = { t: number; y: number; side: "long" | "short"; mag: number };

const WINDOW_MS = 90_000; // 90s de história visível
const MAX_SAMPLES = 900;

export function CorrenteViva({
  live,
  className = "",
  fill = false,
  seedPoints,
}: {
  live: LiveTickerState;
  className?: string;
  /** F2 — fundo absoluto da célula btc: sem poço/moldura, canvas a 100%. */
  fill?: boolean;
  /** F2b — série horária real (price_btc_1h, ~48h): dá forma à linha desde
      o primeiro paint enquanto os ticks live são < 20 amostras. */
  seedPoints?: { t: string; v: number }[];
}) {
  const t = useTranslations("corrente");
  const motion = useMotion();
  const liq = useForceLiquidations();

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const samples = useRef<Sample[]>([]);
  const impacts = useRef<Impact[]>([]);
  const seenLiq = useRef<Set<string>>(new Set());
  // O loop de desenho lê o Maestro por ref para não se re-montar a cada
  // mudança de estado — sincronizado em efeito, nunca durante o render.
  const motionRef = useRef(motion);
  useEffect(() => {
    motionRef.current = motion;
  }, [motion]);

  const quote = live.quotes.BTCUSDT;
  const connected = live.connection === "live";

  /* Semente real: a série horária de preço que já existe em history.json —
     nunca pontos inventados. Serve de desenho até haver 20 ticks ao vivo. */
  const seed = useMemo<Sample[]>(
    () =>
      (seedPoints ?? [])
        .map((p) => ({ t: Date.parse(p.t), v: p.v }))
        .filter((s) => Number.isFinite(s.t) && Number.isFinite(s.v)),
    [seedPoints],
  );
  const seedRef = useRef(seed);
  useEffect(() => {
    seedRef.current = seed;
  }, [seed]);

  // Cada tick real empurra uma amostra. Sem tick, nada entra — a onda não
  // inventa pontos para continuar a andar.
  useEffect(() => {
    if (!quote) return;
    const arr = samples.current;
    const last = arr[arr.length - 1];
    if (last && last.t === quote.lastUpdate) return;
    arr.push({
      t: quote.lastUpdate || Date.now(),
      v: quote.price,
      q: quote.volume24h,
    });
    if (arr.length > MAX_SAMPLES) arr.splice(0, arr.length - MAX_SAMPLES);
  }, [quote]);

  // Cada liquidação real vira um impacto no campo.
  useEffect(() => {
    for (const e of liq.events) {
      const id = e.id;
      if (seenLiq.current.has(id)) continue;
      seenLiq.current.add(id);
      impacts.current.push({
        t: Date.now(),
        y: Math.random(),
        side: e.side,
        mag: Math.min(1, e.notional / 250_000),
      });
    }
    if (seenLiq.current.size > 400) seenLiq.current = new Set();
  }, [liq.events]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    let raf = 0;
    let running = true;
    let phase = 0;

    // Palete por tema. Noite: luz sobre poço escuro. Papel: o poço passa a claro
    // (era um bloco quase preto numa página clara) e a tinta escurece para ler sobre papel.
    let cUp = "#00f0a8";
    let cDown = "#ff4d7d";
    let cAccent = "#9b6cff";
    let cAccent2 = "#22e6ff";
    const pickPalette = () => {
      const light = document.documentElement.getAttribute("data-theme") === "light";
      cUp = light ? "#047857" : "#00f0a8";
      cDown = light ? "#be123c" : "#ff4d7d";
      cAccent = light ? "#5b2bd9" : "#9b6cff";
      cAccent2 = light ? "#0a6f96" : "#22e6ff";
    };
    pickPalette();
    const themeObs = new MutationObserver(pickPalette);
    themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

    function resize() {
      if (!canvas) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const r = canvas.getBoundingClientRect();
      canvas.width = Math.max(1, Math.floor(r.width * dpr));
      canvas.height = Math.max(1, Math.floor(r.height * dpr));
      ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    function draw() {
      if (!running || !canvas || !ctx) return;
      const m = motionRef.current;
      const r = canvas.getBoundingClientRect();
      const W = r.width;
      const H = r.height;
      ctx.clearRect(0, 0, W, H);

      const now = Date.now();
      const arr = samples.current;

      // A onda avança sempre — a cadência do Maestro define a velocidade.
      if (!reduced) phase += 0.012 / Math.max(0.4, m.cadence);

      // Escala vertical a partir da janela real de preços.
      const win = arr.filter((s) => now - s.t <= WINDOW_MS);
      // < 20 amostras live → desenha a série horária real seed (os ticks
      // live concatenam no fim — a linha nunca salta de escala) e ganha
      // forma desde o primeiro paint em vez de uma diagonal recta.
      const series =
        win.length >= 20 || seedRef.current.length < 2
          ? win
          : [...seedRef.current, ...win];
      const vals = series.map((s) => s.v);
      const lo = vals.length ? Math.min(...vals) : 0;
      const hi = vals.length ? Math.max(...vals) : 1;
      const span = hi - lo || 1;
      // Margem vertical honesta: 10% em cima e em baixo (F2c).
      const yOf = (v: number) => H * 0.9 - ((v - lo) / span) * (H * 0.8);

      // Campo: bandas que ondulam com amplitude = agitação.
      const amp = 6 + m.agitation * 26;
      const bands = 3;
      for (let b = 0; b < bands; b++) {
        const depth = (b + 1) / bands;
        ctx.beginPath();
        for (let x = 0; x <= W; x += 4) {
          const k = x / W;
          const wobble =
            Math.sin(k * 7 + phase * (1 + b * 0.4)) * amp * depth +
            Math.sin(k * 17 - phase * 1.7) * amp * 0.35 * depth;
          // O preço real deforma a banda de base.
          let py = H * 0.5;
          if (series.length > 1) {
            const idx = Math.min(
              series.length - 1,
              Math.floor(k * (series.length - 1)),
            );
            py = yOf(series[idx]!.v);
          }
          const y = py + wobble;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.lineTo(W, H);
        ctx.lineTo(0, H);
        ctx.closePath();
        const g = ctx.createLinearGradient(0, 0, 0, H);
        const hot = m.temperature >= 0 ? cUp : cDown;
        g.addColorStop(0, withAlpha(hot, 0.16 * depth));
        g.addColorStop(1, withAlpha(cAccent, 0.02));
        ctx.fillStyle = g;
        ctx.fill();
      }

      // Caudal real do intervalo entre ticks (delta do volume 24h rolante)
      // — a mediana recente define o que conta como "pico". Sem delta
      // positivo não há engrossamento: a linha nunca finge actividade.
      let volBoost = 0;
      const deltas: number[] = [];
      for (let i = 1; i < win.length; i++) {
        const dq = (win[i]!.q ?? NaN) - (win[i - 1]!.q ?? NaN);
        if (Number.isFinite(dq) && dq > 0) deltas.push(dq);
      }
      if (deltas.length >= 6) {
        const sorted = [...deltas].sort((a, b) => a - b);
        const med = sorted[Math.floor(sorted.length / 2)]!;
        const lastDelta = deltas[deltas.length - 1]!;
        if (med > 0) volBoost = Math.min(1, Math.max(0, lastDelta / med - 1) / 3);
      }

      // A linha do preço real, por cima — engrossa quando o caudal do
      // intervalo supera a mediana recente (volume real, não decoração).
      if (series.length > 1) {
        ctx.beginPath();
        series.forEach((s, i) => {
          const x = (i / (series.length - 1)) * W;
          const y = yOf(s.v);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.strokeStyle = withAlpha(cAccent2, 0.9);
        ctx.lineWidth = 2 + volBoost * 5;
        ctx.stroke();

        // Cabeça viva — pulsa ao ritmo, marca o agora.
        const lastS = series[series.length - 1]!;
        const hx = W;
        const hy = yOf(lastS.v);
        const pr = 3 + (reduced ? 0 : Math.sin(phase * 4) * 1.5 + 1.5);
        ctx.beginPath();
        ctx.arc(hx - 2, hy, pr, 0, Math.PI * 2);
        ctx.fillStyle = cAccent2;
        ctx.fill();
      }

      // Impactos reais de liquidação — anéis que expandem e desvanecem.
      impacts.current = impacts.current.filter((im) => now - im.t < 1800);
      for (const im of impacts.current) {
        const age = (now - im.t) / 1800;
        const rad = 6 + age * (40 + im.mag * 90);
        ctx.beginPath();
        ctx.arc(W * (0.72 + im.y * 0.26), H * (0.2 + im.y * 0.6), rad, 0, Math.PI * 2);
        ctx.strokeStyle = withAlpha(
          im.side === "long" ? cDown : cUp,
          (1 - age) * 0.75,
        );
        ctx.lineWidth = 1 + im.mag * 2.5;
        ctx.stroke();
      }

      raf = requestAnimationFrame(draw);
    }

    draw();

    function onVis() {
      if (document.hidden) {
        running = false;
        cancelAnimationFrame(raf);
      } else if (!running) {
        running = true;
        draw();
      }
    }
    document.addEventListener("visibilitychange", onVis);

    return () => {
      running = false;
      cancelAnimationFrame(raf);
      ro.disconnect();
      themeObs.disconnect();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  return (
    <figure
      className={`relative ${fill ? "h-full w-full overflow-hidden" : "corrente-well"} ${className}`}
      aria-label={t("aria")}
    >
      <canvas
        ref={canvasRef}
        className={`block w-full ${fill ? "h-full" : "h-[clamp(200px,38vh,420px)]"}`}
        aria-hidden
      />
      {/* Na Sala o estado live já é o ponto phosphor do Instrumento —
          nenhum texto flutua sobre o preço (F2b). */}
      {!fill && (
      <figcaption className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between p-3">
        <span className="text-tag text-faint">{t("label")}</span>
        <span
          className={`text-tag ${connected ? "text-accent-2" : "text-warn"}`}
        >
          {connected
            ? t("live")
            : live.connection === "offline"
              ? t("offline")
              : t("connecting")}
        </span>
      </figcaption>
      )}
      {/* Estado honesto: sem ligação a onda não avança, e o ecrã di-lo.
          Na Sala (fill) o aviso vive no glifo stale do Instrumento — nada
          de texto dentro do canvas (F2d). */}
      {!fill && !connected && (
        <p className="pointer-events-none absolute inset-x-0 bottom-3 text-center text-meta text-warn">
          {t("frozen")}
        </p>
      )}
    </figure>
  );
}

/** Aceita #rrggbb ou rgb(...) e devolve com alfa. */
function withAlpha(color: string, a: number): string {
  const c = color.trim();
  if (c.startsWith("#") && c.length === 7) {
    const r = parseInt(c.slice(1, 3), 16);
    const g = parseInt(c.slice(3, 5), 16);
    const b = parseInt(c.slice(5, 7), 16);
    return `rgba(${r},${g},${b},${a})`;
  }
  const m = c.match(/rgba?\(([^)]+)\)/);
  if (m) {
    const [r, g, b] = m[1]!.split(",").map((n) => parseFloat(n));
    return `rgba(${r},${g},${b},${a})`;
  }
  return c;
}

export type { ForceLiqEvent };
