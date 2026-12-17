"use client";

import { dailyChanges, flowWindow } from "@/lib/data/flowDays";
import { useMotion } from "@/lib/motion/useMotion";
import { useEffect, useRef, type ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";

/**
 * O CAUDAL — o dinheiro como rio animado.
 *
 * Fluxo de ETF, variação da oferta de stablecoins e, em Fluxos, variação
 * das posições abertas de BTC. A largura da faixa num
 * dia é |magnitude| desse dia; as partículas correm no sentido do sinal —
 * entrada para a direita, saída para a esquerda. Velocidade = cadência do
 * Maestro; subdued → frame estático honesto.
 */

const MAX_PARTICLES = 140;

type DayFlow = { t: string; v: number }; // v > 0 entrada, < 0 saída

function laneData(points: DayFlow[], end: string) {
  const values = flowWindow(points, end);
  const max = Math.max(1, ...values.map((v) => Math.abs(v ?? 0)));
  const runs: { start: number; end: number }[] = [];
  values.forEach((v, i) => {
    if (v == null) return;
    const last = runs.at(-1);
    if (last?.end === i) last.end++;
    else runs.push({ start: i, end: i + 1 });
  });
  return { values, max, runs };
}

export function CaudalRiver({
  etfFlows,
  stableSupply,
  oiFlows,
  laneInfo,
  dayIndex,
  endDay,
  updatedAt,
  compact = false,
  fill = false,
}: {
  /** USD M por sessão comum aos ETF de BTC e ETH. */
  etfFlows: { t: string; v: number }[];
  /** Oferta total de stablecoins por dia (USD) — usamos o delta diário. */
  stableSupply: { t: string; v: number }[];
  /** F3 — terceira faixa: Δ diário de open interest (USD), sinal incluído. */
  oiFlows?: { t: string; v: number }[];
  /** F3 — legendas das faixas fora do canvas (unidade, janela, último dia). */
  laneInfo?: ReactNode[];
  dayIndex?: number | null;
  endDay?: string;
  updatedAt?: string | null;
  /** F2 — modo Sala: preenche a célula, sem legendas internas. */
  compact?: boolean;
  /** F3 — herói de sala anexa: estica para a altura do Instrumento. */
  fill?: boolean;
}) {
  const t = useTranslations("fluxos");
  const locale = useLocale();
  const isPt = locale === "pt";
  const motion = useMotion();
  const motionRef = useRef(motion);
  useEffect(() => {
    motionRef.current = motion;
  }, [motion]);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const end = endDay ?? updatedAt?.slice(0, 10) ?? stableSupply.at(-1)?.t ?? etfFlows.at(-1)?.t;
  const dataRef = useRef<ReturnType<typeof laneData>[]>([]);
  const redraw = useRef<(() => void) | null>(null);
  useEffect(() => {
    dataRef.current = end ? [
      laneData(etfFlows, end),
      laneData(dailyChanges(stableSupply), end),
      ...(oiFlows ? [laneData(oiFlows, end)] : []),
    ] : [];
    if (motionRef.current.subdued) redraw.current?.();
  }, [etfFlows, stableSupply, oiFlows, end]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    // Palete por tema. Noite: luz sobre poço escuro. Papel: o poço é claro (antes era um
    // bloco quase preto numa página clara) e a tinta escurece para ler sobre papel.
    let cUp = "#00f0a8";
    let cDown = "#ff4d7d";
    let cAccent = "#9b6cff";
    let cLine = "rgba(226,230,244,0.35)";
    const pickPalette = () => {
      const light = document.documentElement.getAttribute("data-theme") === "light";
      cUp = light ? "#047857" : "#00f0a8";
      cDown = light ? "#be123c" : "#ff4d7d";
      cAccent = light ? "#5b2bd9" : "#9b6cff";
      cLine = light ? "rgba(23,20,16,0.28)" : "rgba(226,230,244,0.35)";
      redraw.current?.();
    };
    pickPalette();
    const themeObs = new MutationObserver(pickPalette);
    themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    function resize() {
      if (!canvas) return;
      const r = canvas.getBoundingClientRect();
      canvas.width = Math.max(1, Math.floor(r.width * dpr));
      canvas.height = Math.max(1, Math.floor(r.height * dpr));
      ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
      redraw.current?.();
    }
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    type Particle = {
      lane: 0 | 1 | 2;
      x: number; // 0..1
      off: number; // -1..1 dentro da faixa
      sp: number;
      size: number;
    };
    const particles: Particle[] = [];
    for (let i = 0; i < MAX_PARTICLES; i++) {
      particles.push({
        lane: (i % 3) as 0 | 1 | 2,
        x: Math.random(),
        off: Math.random() * 2 - 1,
        sp: 0.5 + Math.random(),
        size: 0.7 + Math.random() * 1.6,
      });
    }

    let running = true;
    let raf = 0;
    let last = performance.now();

    function draw(dt: number) {
      if (!canvas || !ctx) return;
      const r = canvas.getBoundingClientRect();
      const W = r.width;
      const H = r.height;
      ctx.clearRect(0, 0, W, H);

      const data = dataRef.current ?? [];
      const nLanes = Math.max(2, data.length);
      const laneH = H / nLanes;
      const lanes = data.map(({ values, max, runs }, i) => ({
        values, runs,
        radius: (v: number) => 3 + Math.abs(v) / max * laneH * 0.36,
        cy: laneH * i + laneH / 2,
      }));

      // Separadores entre faixas — as etiquetas vivem fora do canvas.
      ctx.strokeStyle = cLine;
      ctx.lineWidth = 1;
      for (let i = 1; i < nLanes; i++) {
        ctx.beginPath();
        ctx.moveTo(0, laneH * i);
        ctx.lineTo(W, laneH * i);
        ctx.stroke();
      }

      for (const lane of lanes) {

        // Uma coluna por dia UTC. Nunca ligar pontos separados por uma lacuna.
        const width = W / lane.values.length;
        for (const { start, end } of lane.runs) {
          ctx.beginPath();
          for (const side of [-1, 1]) {
            const first = side < 0 ? start : end - 1;
            const last = side < 0 ? end - 1 : start;
            const y = (i: number) => lane.cy + side * lane.radius(lane.values[i]!);
            ctx.lineTo((side < 0 ? start : end) * width, y(first));
            for (let i = first; i !== last; i -= side) {
              const x = (i + (side < 0 ? 1 : 0)) * width;
              ctx.bezierCurveTo(x, y(i), x, y(i - side), (i - side + 0.5) * width, y(i - side));
            }
            ctx.lineTo((side < 0 ? end : start) * width, y(last));
          }
          ctx.closePath();
          ctx.fillStyle = withAlpha(cAccent, 0.13);
          ctx.fill();
          ctx.strokeStyle = withAlpha(cAccent, 0.55);
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }

      // Partículas — direcção = sinal do dia sob a partícula.
      const m = motionRef.current;
      const speedBase = (0.03 + m.agitation * 0.05) / Math.max(0.4, m.cadence);
      for (const p of particles) {
        const lane = lanes[p.lane % lanes.length];
        if (!lane) continue;
        const index = Math.floor(p.x * lane.values.length);
        const v = lane.values[index];
        if (v == null || v === 0) continue;
        const dir = Math.sign(v);
        // Recircular dentro do próprio dia: nenhuma partícula atravessa um intervalo sem dados.
        const count = lane.values.length;
        const phase = (p.x * count - index + dir * speedBase * p.sp * dt / 1000 * count + 1) % 1;
        p.x = (index + phase) / count;
        const neighbour = lane.values[index + (phase < 0.5 ? -1 : 1)] ?? v;
        const y = lane.cy + p.off * (Math.min(lane.radius(v), lane.radius(neighbour)) - 2);
        ctx.beginPath();
        ctx.arc(p.x * W, y, p.size, 0, Math.PI * 2);
        ctx.fillStyle = withAlpha(dir > 0 ? cUp : cDown, 0.75);
        ctx.fill();
      }
    }

    function frame(now: number) {
      const dt = Math.min(64, now - last);
      last = now;
      draw(dt);
      if (running && !motionRef.current.subdued)
        raf = requestAnimationFrame(frame);
    }

    redraw.current = () => draw(0);
    draw(0);
    if (!motionRef.current.subdued) raf = requestAnimationFrame(frame);

    function onVis() {
      if (document.hidden) {
        running = false;
        cancelAnimationFrame(raf);
      } else if (!running && !motionRef.current.subdued) {
        running = true;
        last = performance.now();
        raf = requestAnimationFrame(frame);
      }
    }
    document.addEventListener("visibilitychange", onVis);

    return () => {
      redraw.current = null;
      running = false;
      cancelAnimationFrame(raf);
      ro.disconnect();
      themeObs.disconnect();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [motion.subdued]);

  return (
    <figure
      className={`m-0 ${compact || fill ? "h-full" : ""} ${fill ? "flex min-h-0 flex-1 flex-col" : ""}`}
    >
      {/* O rio corre sobre escuro mesmo em Papel — a luz em movimento
          precisa do poço, como a Corrente (V4 §2①). */}
      <div className={compact || fill ? "flex h-full min-h-0 flex-1" : "flex"}>
        {compact && !laneInfo && (
          <div className="flex w-16 shrink-0 flex-col justify-around py-1 text-[0.6875rem] text-faint">
            <span>{t("caudalLaneEtf")}</span>
            <span>{t("caudalLaneStables")}</span>
          </div>
        )}
        {laneInfo && (
          <div className="desk-lanes grid w-24 shrink-0 grid-rows-3 items-center text-[0.6875rem] text-faint sm:w-40">
            {laneInfo.map((info, i) => (
              <div key={i} className="min-w-0">
                {info}
              </div>
            ))}
          </div>
        )}
        <div
          className={`corrente-well relative min-w-0 flex-1 px-2 ${
            compact ? "h-full py-1" : fill ? "min-h-0 py-1" : "py-3"
          }`}
        >
          <canvas
            ref={canvasRef}
            className={`block w-full ${
              fill
                ? "absolute inset-0 h-full"
                : compact
                  ? "h-full"
                  : "h-full min-h-[300px]"
            }`}
            aria-hidden
          />
          {dayIndex != null && <i className="desk-day" style={{ left: `${100 * dayIndex / 30}%` }} aria-hidden="true" />}
        </div>
      </div>
      {!compact && (
      <figcaption className="mt-2 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-meta text-faint">
        {end && <span>{t("caudalNote", { day: new Date(end).toLocaleDateString(isPt ? "pt-PT" : "en-GB", { timeZone: "UTC" }) })}</span>}
        <span className="font-mono text-meta">
          {t("caudalDirection")}
        </span>
      </figcaption>
      )}
      {/* Texto alternativo para leitor de ecrã — o canvas é aria-hidden. */}
      <p className="sr-only">{t("caudalAria")}</p>
    </figure>
  );
}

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
