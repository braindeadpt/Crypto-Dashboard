"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Sparkline } from "@/components/board/Sparkline";
import { formatNumber, formatPct, priceDecimals, type FormatLocale } from "@/lib/format";
import { isFrenteCoin } from "@/lib/frente/coins";
import { useMotion } from "@/lib/motion/useMotion";
import type { AssetQuote } from "@/lib/types";

export type BubbleAsset = AssetQuote & {
  badge?: string;
  issuer?: string;
  assetClass?: "crypto" | "stock" | "rwa";
  /** Empresa privada: preço de token pré-IPO, não de acção cotada. */
  preIpo?: boolean;
};

/** Símbolo curto para caber na bolha sem cortar a meio (FIGR_HELOC → FIGR). */
function shortSymbol(sym: string): string {
  const s = sym.toUpperCase();
  return s.length <= 7 ? s : s.split(/[_\-.]/)[0].slice(0, 7);
}

export type BubbleSizeBy = "change" | "mcap" | "volume";
export type BubbleWindow = "1h" | "24h" | "7d";

type SimNode = {
  id: string;
  asset: BubbleAsset;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  targetR: number;
  delta: number;
};

function deltaFor(a: BubbleAsset, win: BubbleWindow): number {
  if (win === "1h") return a.change1h ?? NaN;
  if (win === "7d") return a.change7d ?? NaN;
  return a.missingChange24h ? NaN : a.change24h;
}

/**
 * CLAREZA BUBBLES — Universo físico interactivo a 60fps.
 * Simulação 2D com repulsão suave, gravidade central, flutuação orgânica,
 * arrastar/lançar bolhas com o rato, destaque ao passar e inspector flutuante ao clicar.
 * Suporta tanto Cripto como Acções Tokenizadas & RWA (Noite & Papel).
 */
export function MarketBubbles({
  assets,
  win,
  sizeBy,
  liveTicks,
}: {
  assets: BubbleAsset[];
  win: BubbleWindow;
  sizeBy: BubbleSizeBy;
  liveTicks?: Record<string, { price: number; change24h: number }>;
}) {
  const locale = useLocale();
  const fl: FormatLocale = locale === "pt" ? "pt" : "en";
  const isPt = fl === "pt";
  const motion = useMotion();
  const t = useTranslations("market");

  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const nodesRef = useRef<SimNode[]>([]);
  const layoutDirty = useRef(true);
  const invalidate = useRef<(() => void) | null>(null);
  const [area, setArea] = useState(0);
  const hoverIdRef = useRef<string | null>(null);
  const dragRef = useRef<{ id: string; ox: number; oy: number; moved: boolean } | null>(null);
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  const focusIndex = useRef(0);
  const [announcement, announce] = useState("");
  const closeRef = useRef<HTMLButtonElement>(null);
  const [selectedAsset, setSelected] = useState<BubbleAsset | null>(null);

  const enriched = useMemo(
    () =>
      assets.map((a) => {
        const tick = a.assetClass === "crypto" ? liveTicks?.[`${a.symbol.toUpperCase()}USDT`] : null;
        return tick ? { ...a, price: tick.price, change24h: tick.change24h, missingChange24h: false } : a;
      }),
    [assets, liveTicks],
  );

  const selected = selectedAsset ? enriched.find((asset) => asset.id === selectedAsset.id) ?? null : null;

  // Sincroniza nós mantendo posição suave ao mudar filtro/janela
  useEffect(() => {
    const wrap = wrapRef.current;
    const w = wrap ? wrap.clientWidth : 900;
    const h = wrap ? wrap.clientHeight : 540;
    const available = area || w * h;
    if (nodesRef.current.length !== enriched.length || enriched.some((a, i) => a.id !== nodesRef.current[i]?.id)) {
      layoutDirty.current = true;
    }
    const prevById = new Map(nodesRef.current.map((n) => [n.id, n]));

    const weights = enriched.map((a) => {
      if (sizeBy === "mcap") return Math.sqrt(Math.max(a.marketCap || 1e6, 1e6));
      if (sizeBy === "volume") return Math.sqrt(Math.max(a.volume24h || 1e5, 1e5));
      const move = deltaFor(a, win);
      return Number.isFinite(move) ? Math.pow(Math.abs(move) + 0.65, 0.85) : 0;
    });
    const maxW = Math.max(...weights, 1);
    const minW = Math.min(...weights, 0);
    const spanW = Math.max(1e-6, maxW - minW);

    const unit = Math.sqrt(available / Math.max(12, enriched.length));
    const radii = weights.map((weight) => unit * (.28 + .37 * Math.pow((weight - minW) / spanW, .72)));
    const fit = Math.min(1, Math.sqrt(available * .57 / radii.reduce((sum, r) => sum + Math.PI * r * r, 0)));

    nodesRef.current = enriched.map((a, i) => {
      const targetR = Math.min(w / 4, h / 4, radii[i] * fit);
      const old = prevById.get(a.id);
      const angle = (i / Math.max(1, enriched.length)) * Math.PI * 2;
      const ring = Math.min(w, h) * (0.14 + (i % 3) * 0.11);
      return {
        id: a.id,
        asset: a,
        x: old ? old.x : w / 2 + Math.cos(angle) * ring,
        y: old ? old.y : h / 2 + Math.sin(angle) * ring,
        vx: old ? old.vx : (Math.random() - 0.5) * 14,
        vy: old ? old.vy : (Math.random() - 0.5) * 14,
        r: old ? old.r : targetR * 0.65,
        targetR,
        delta: deltaFor(a, win),
      };
    });
    invalidate.current?.();
  }, [enriched, win, sizeBy, area]);

  useEffect(() => {
    layoutDirty.current = true;
    pausedRef.current = paused;
    invalidate.current?.();
  }, [paused, win, sizeBy, area]);

  useEffect(() => {
    const cv = canvasRef.current;
    const wrap = wrapRef.current;
    if (!cv || !wrap) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;

    const readTheme = () => {
      const style = getComputedStyle(wrap);
      const token = (key: string) => style.getPropertyValue(key).trim();
      const rgb = (key: string) => {
        const color = parseInt(token(key).slice(1), 16);
        return [color >> 16, (color >> 8) & 255, color & 255] as const;
      };
      return {
        ink: token("--ink"),
        muted: token("--muted"),
        sans: token("--font-sans"),
        mono: token("--font-mono"),
        up: rgb("--up"),
        down: rgb("--down"),
        flat: rgb("--faint"),
        stockRing: token("--warn"),
      };
    };
    let T = readTheme();
    const obs = new MutationObserver(() => {
      T = readTheme();
      invalidate.current?.();
    });
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

    let w = 0;
    let h = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const resize = () => {
      const r = wrap.getBoundingClientRect();
      w = Math.max(300, r.width);
      h = Math.max(320, r.height);
      setArea(w * h);
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      cv.style.width = `${w}px`;
      cv.style.height = `${h}px`;
      invalidate.current?.();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

    const hitNode = (mx: number, my: number): SimNode | null => {
      const nodes = nodesRef.current;
      for (let i = nodes.length - 1; i >= 0; i--) {
        const n = nodes[i];
        if (Math.hypot(mx - n.x, my - n.y) <= n.r) return n;
      }
      return null;
    };

    const onDown = (ev: PointerEvent) => {
      if ((ev.target as HTMLElement).closest("button")) return;
      const r = wrap.getBoundingClientRect();
      const mx = ev.clientX - r.left;
      const my = ev.clientY - r.top;
      const hit = hitNode(mx, my);
      if (hit) {
        dragRef.current = { id: hit.id, ox: mx - hit.x, oy: my - hit.y, moved: false };
        wrap.setPointerCapture(ev.pointerId);
      } else {
        setSelected(null);
      }
    };
    const onMove = (ev: PointerEvent) => {
      invalidate.current?.();
      const r = wrap.getBoundingClientRect();
      const mx = ev.clientX - r.left;
      const my = ev.clientY - r.top;
      if (dragRef.current) {
        const n = nodesRef.current.find((x) => x.id === dragRef.current!.id);
        if (n) {
          const nx = Math.max(n.r, Math.min(w - n.r, mx - dragRef.current.ox));
          const ny = Math.max(n.r, Math.min(h - n.r, my - dragRef.current.oy));
          if (Math.hypot(nx - n.x, ny - n.y) > 3) dragRef.current.moved = true;
          n.vx = (nx - n.x) * 14;
          n.vy = (ny - n.y) * 14;
          n.x = nx;
          n.y = ny;
        }
        return;
      }
      const hit = hitNode(mx, my);
      hoverIdRef.current = hit?.id ?? null;
      wrap.style.cursor = hit ? "pointer" : "default";
    };
    const onUp = (ev: PointerEvent) => {
      if (dragRef.current) {
        if (!dragRef.current.moved) {
          const n = nodesRef.current.find((x) => x.id === dragRef.current!.id);
          if (n) setSelected(n.asset);
        }
        dragRef.current = null;
        try {
          wrap.releasePointerCapture(ev.pointerId);
        } catch {
          /* ignore */
        }
      }
    };
    const onLeave = () => {
      hoverIdRef.current = null;
      invalidate.current?.();
    };

    wrap.addEventListener("pointerdown", onDown);
    wrap.addEventListener("pointermove", onMove);
    wrap.addEventListener("pointerup", onUp);
    wrap.addEventListener("pointerleave", onLeave);
    const cancel = () => { dragRef.current = null; onLeave(); };
    wrap.addEventListener("pointercancel", cancel);

    let raf = 0;
    let last = 0;

    const stepAndDraw = (ms: number, dt: number, paint = true, frozen = false) => {
      const nodes = nodesRef.current;
      const cx = w / 2;
      const cy = h / 2;

      // 1. Física suave 2D (repulsão entre bolhas + atracção suave ao centro + flutuação)
      for (let i = 0; !frozen && i < nodes.length; i++) {
        const a = nodes[i];
        a.r += (a.targetR - a.r) * (motion.subdued || pausedRef.current ? 1 : Math.min(1, dt * 7));
        if (dragRef.current?.id === a.id) continue;

        // Atracção suave ao centro (mais forte na horizontal para encher ecrã widescreen)
        const side = Number.isFinite(a.delta) ? Math.tanh(a.delta / 2) : 0;
        a.vx += (cx + side * w * .29 - a.x) * .38 * dt;
        a.vy += (cy - a.y) * 0.42 * dt;

        // Flutuação orgânica contínua
        if (!motion.subdued) {
          const drift = (8 + 28 * motion.agitation) * dt;
          a.vx += Math.sin(ms * 0.0007 + i * 1.9) * drift;
          a.vy += Math.cos(ms * 0.0006 + i * 2.3) * drift;
        }

        // Colisão elástica suave entre pares
        for (let j = i + 1; j < nodes.length; j++) {
          const b = nodes[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dist = Math.hypot(dx, dy) || 0.01;
          const minDist = a.r + b.r + 5;
          if (dist < minDist) {
            const overlap = (minDist - dist) * 0.52;
            const nx = dx / dist;
            const ny = dy / dist;
            if (dragRef.current?.id !== a.id) {
              a.x -= nx * overlap;
              a.y -= ny * overlap;
              a.vx -= nx * overlap * 3.5;
              a.vy -= ny * overlap * 3.5;
            }
            if (dragRef.current?.id !== b.id) {
              b.x += nx * overlap;
              b.y += ny * overlap;
              b.vx += nx * overlap * 3.5;
              b.vy += ny * overlap * 3.5;
            }
          }
        }

        a.vx *= Math.pow(0.22, dt);
        a.vy *= Math.pow(0.22, dt);
        a.x += a.vx * dt;
        a.y += a.vy * dt;

        const pad = a.r + 8;
        if (a.x < pad) {
          a.x = pad;
          a.vx = Math.abs(a.vx) * 0.4;
        } else if (a.x > w - pad) {
          a.x = w - pad;
          a.vx = -Math.abs(a.vx) * 0.4;
        }
        if (a.y < pad) {
          a.y = pad;
          a.vy = Math.abs(a.vy) * 0.4;
        } else if (a.y > h - pad) {
          a.y = h - pad;
          a.vy = -Math.abs(a.vy) * 0.4;
        }
      }

      if (!paint) return;
      // 2. Renderização
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      if (!nodes.length) {
        ctx.fillStyle = T.muted;
        ctx.font = `13px ${T.sans}, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(
          isPt
            ? "Feed temporariamente indisponível — tenta novamente dentro de instantes."
            : "Feed temporarily unavailable — please try again shortly.",
          w / 2,
          h / 2,
        );
        return;
      }

      for (const n of nodes) {
        const isHover = hoverIdRef.current === n.id;
        const r = isHover ? n.r * 1.06 : n.r;
        const d = n.delta;
        const rgb = !Number.isFinite(d) || Math.abs(d) < 0.08 ? T.flat : d > 0 ? T.up : T.down;
        const intensity = Number.isFinite(d) ? Math.min(1, 0.28 + Math.abs(d) / 10) : 0;

        ctx.beginPath();
        ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${rgb},${isHover ? .24 : .04 + intensity * .1})`;
        ctx.fill();

        ctx.lineWidth = isHover ? 2.2 : 1.3;
        ctx.strokeStyle = `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${isHover ? 0.95 : 0.32})`;
        ctx.stroke();
        if (r > 32 && Number.isFinite(d) && d !== 0) {
          ctx.beginPath();
          ctx.arc(n.x, n.y, r - 3, -Math.PI / 2, -Math.PI / 2 + Math.sign(d) * Math.PI * 2 * Math.min(1, Math.abs(d) / 10), d < 0);
          ctx.lineWidth = 2;
          ctx.strokeStyle = `rgb(${rgb})`;
          ctx.stroke();
        }

        // Anel subtil dourado em acções tokenizadas/RWA para distinguir de cripto
        if (n.asset.assetClass === "stock" || n.asset.assetClass === "rwa") {
          ctx.beginPath();
          ctx.arc(n.x, n.y, Math.max(4, r - 3.5), 0, Math.PI * 2);
          ctx.strokeStyle = T.stockRing;
          ctx.globalAlpha = 0.4;
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.globalAlpha = 1;
        }

        // Texto dentro da bolha (escalado ao raio)
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const symSize = Math.max(9.5, Math.min(20, r * 0.33));
        ctx.font = `700 ${symSize}px ${T.sans}, sans-serif`;
        ctx.fillStyle = T.ink;
        ctx.fillText(shortSymbol(n.asset.symbol), n.x, n.y - (r > 34 ? symSize * 0.55 : 4), r * 1.58);

        const pctSize = Math.max(8.5, Math.min(13, r * 0.22));
        ctx.font = `600 ${pctSize}px ${T.mono}, monospace`;
        ctx.fillStyle = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
        if (r >= 19) ctx.fillText(formatPct(d, 1, fl), n.x, n.y + (r > 34 ? pctSize * 0.6 : 7), r * 1.65);

        if (r >= 52) {
          ctx.font = `500 11px ${T.mono}, monospace`;
          ctx.fillStyle = T.muted;
          ctx.fillText(
            formatNumber(n.asset.price, fl, {
              currency: "USD",
              decimals: priceDecimals(n.asset.price),
            }),
            n.x,
            n.y + pctSize * 1.85,
          );
        }
        // empresa não cotada: o preço é de um token pré-IPO — diz-se na própria bolha
        if (n.asset.preIpo && r >= 40) {
          ctx.font = `600 11px ${T.mono}, monospace`;
          ctx.fillStyle = T.stockRing;
          ctx.fillText(fl === "pt" ? "pré-IPO" : "pre-IPO", n.x, n.y + pctSize * (r >= 52 ? 3.1 : 1.9));
        }
      }
    };

    let inView = true;
    const visibility = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      last = 0;
      if (!inView) {
        cancelAnimationFrame(raf);
        raf = 0;
      } else invalidate.current?.();
    });
    visibility.observe(wrap);
    const loop = (ms: number) => {
      raf = 0;
      if (document.hidden || !inView) return;
      const dt = Math.min((ms - (last || ms)) / 1000, 0.04);
      last = ms;
      const frozen = pausedRef.current || motion.subdued;
      if (motion.subdued || (pausedRef.current && layoutDirty.current)) {
        // Resolve overlaps before one static paint instead of drifting between ticks.
        for (let i = 0; i < 24; i++) stepAndDraw(ms, 0, false);
      }
      layoutDirty.current = false;
      stepAndDraw(ms, frozen ? 0 : dt, true, frozen);
      if (!frozen) raf = requestAnimationFrame(loop);
    };
    invalidate.current = () => { if (!raf && !document.hidden && inView) raf = requestAnimationFrame(loop); };
    document.addEventListener("visibilitychange", invalidate.current);
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      if (invalidate.current) document.removeEventListener("visibilitychange", invalidate.current);
      invalidate.current = null;
      visibility.disconnect();
      ro.disconnect();
      obs.disconnect();
      wrap.removeEventListener("pointerdown", onDown);
      wrap.removeEventListener("pointermove", onMove);
      wrap.removeEventListener("pointerup", onUp);
      wrap.removeEventListener("pointerleave", onLeave);
      wrap.removeEventListener("pointercancel", cancel);
    };
  }, [fl, isPt, motion.subdued, motion.agitation]);

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden" data-testid="market-bubbles">
      <div
        ref={wrapRef}
        className="relative min-h-0 w-full flex-1 touch-pan-y select-none"
        tabIndex={0}
        role="group"
        aria-describedby="bubble-keys"
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return;
          const nodes = nodesRef.current;
          if (!nodes.length) return;
          if (["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"].includes(event.key)) {
            event.preventDefault();
            const direction = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : -1;
            focusIndex.current = (focusIndex.current + direction + nodes.length) % nodes.length;
            const next = nodes[focusIndex.current];
            hoverIdRef.current = next.id;
            announce(next.asset.name + " " + (Number.isFinite(next.delta) ? formatPct(next.delta, 2, fl) : "—"));
            invalidate.current?.();
          } else if (event.key === "Enter") {
            event.preventDefault();
            const node = nodes[focusIndex.current % nodes.length];
            setSelected(node.asset);
            requestAnimationFrame(() => closeRef.current?.focus());
          }
        }}
        onFocus={(event) => {
          if (event.target !== event.currentTarget) return;
          const nodes = nodesRef.current;
          focusIndex.current %= Math.max(1, nodes.length);
          hoverIdRef.current = nodes[focusIndex.current]?.id ?? null;
          invalidate.current?.();
        }}
        onBlur={(event) => {
          if (event.currentTarget !== event.target) return;
          hoverIdRef.current = null;
          invalidate.current?.();
        }}
        aria-label={isPt ? "Mapa interactivo de bolhas do mercado" : "Interactive market bubbles map"}
      >
        <canvas ref={canvasRef} className="block" aria-hidden="true" />
        <span id="bubble-keys" className="sr-only">{t("bubbleKeys")}</span>
        <span className="sr-only" aria-live="polite">{announcement}</span>
        {!motion.subdued && <button
          type="button"
          className="absolute right-2 top-2 rounded-md border border-line bg-surface p-2 text-muted hover:text-ink focus-visible:outline-2"
          aria-label={t(paused ? "resumeBubbles" : "pauseBubbles")}
          title={t(paused ? "resumeBubbles" : "pauseBubbles")}
          onClick={() => setPaused((value) => !value)}
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
            {paused ? <path d="M4 2.5 13 8l-9 5.5z" /> : <path d="M4 3h3v10H4zm5 0h3v10H9z" />}
          </svg>
        </button>}
      </div>

      {/* Legenda subtil */}
      <div className="pointer-events-none flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-t border-line px-3 py-2 font-mono text-[0.6875rem] text-muted">
        <span>{t("bubbleHint")}</span>
        <span className="hidden items-center gap-1.5 sm:inline-flex">
          <i className="inline-block h-2 w-2 rounded-full border border-warn" />
          {isPt ? "Anel âmbar = Acção Tokenizada / RWA" : "Amber ring = Tokenized Stock / RWA"}
        </span>
        <span className="hidden sm:inline">
          {isPt ? "pré-IPO = empresa não cotada (preço do token)" : "pre-IPO = unlisted company (token price)"}
        </span>
      </div>

      {/* Cartão flutuante de inspecção ao clicar numa bolha */}
      {selected && (
        <div
          className="absolute right-2 top-2 z-20 max-h-[95%] w-72 max-w-[95%] overflow-auto rounded-xl border border-line-strong bg-surface/95 p-4 shadow-2xl"
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              setSelected(null);
              canvasRef.current?.parentElement?.focus();
            }
          }}
          role="dialog"
          aria-label={selected.name}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <strong className="font-display text-lg font-bold text-ink">
                  {selected.symbol.toUpperCase()}
                </strong>
                {selected.assetClass && selected.assetClass !== "crypto" && (
                  <span className="rounded-md border border-warn/40 bg-warn/10 px-1.5 py-0.5 font-mono text-[0.6rem] text-warn">
                    {selected.issuer ?? "RWA"}
                  </span>
                )}
              </div>
              <p className="text-xs text-muted">{selected.name}</p>
              {selected.preIpo && (
                <p className="mt-1 text-[0.6875rem] text-warn">
                  {isPt
                    ? "Empresa não cotada: preço de um token pré-IPO on-chain, não de uma acção em bolsa."
                    : "Unlisted company: on-chain pre-IPO token price, not an exchange-listed share."}
                </p>
              )}
            </div>
            <button
              type="button"
              ref={closeRef}
              onClick={() => {
                setSelected(null);
                canvasRef.current?.parentElement?.focus();
              }}
              aria-label={t("closeBubble")}
              className="rounded px-1.5 py-0.5 text-xs text-faint hover:text-ink"
            >
              ✕
            </button>
          </div>

          <div className="mt-3 flex items-baseline justify-between">
            <strong className="font-mono text-xl font-bold tabular-nums text-ink">
              {formatNumber(selected.price, fl, {
                currency: "USD",
                decimals: priceDecimals(selected.price),
              })}
            </strong>
            <span
              className={`font-mono text-xs font-semibold ${
                selected.change24h >= 0 ? "text-up" : "text-down"
              }`}
            >
              {selected.missingChange24h ? "—" : formatPct(selected.change24h, 2, fl)} (24h)
            </span>
          </div>

          <div className="mt-3 grid grid-cols-3 gap-2 rounded-lg border border-line bg-bg p-2 text-center font-mono text-[0.68rem]">
            <div>
              <span className="block text-[0.6rem] text-faint">1h</span>
              <strong className={selected.change1h != null && selected.change1h >= 0 ? "text-up" : "text-down"}>
                {selected.change1h != null ? formatPct(selected.change1h, 1, fl) : "—"}
              </strong>
            </div>
            <div>
              <span className="block text-[0.6rem] text-faint">24h</span>
              <strong className={selected.change24h >= 0 ? "text-up" : "text-down"}>
                {selected.missingChange24h ? "—" : formatPct(selected.change24h, 1, fl)}
              </strong>
            </div>
            <div>
              <span className="block text-[0.6rem] text-faint">7d</span>
              <strong className={selected.change7d != null && selected.change7d >= 0 ? "text-up" : "text-down"}>
                {selected.change7d != null ? formatPct(selected.change7d, 1, fl) : "—"}
              </strong>
            </div>
          </div>

          <div className="mt-2.5 space-y-1 text-xs">
            <div className="flex justify-between text-muted">
              <span>{isPt ? "Capitalização" : "Market Cap"}</span>
              <strong className="font-mono text-ink">
                {formatNumber(selected.marketCap, fl, { compact: true, currency: "USD" })}
              </strong>
            </div>
            <div className="flex justify-between text-muted">
              <span>Volume 24h</span>
              <strong className="font-mono text-ink">
                {formatNumber(selected.volume24h, fl, { compact: true, currency: "USD" })}
              </strong>
            </div>
          </div>

          {selected.sparkline7d && selected.sparkline7d.length > 3 && (
            <div className="mt-3 border-t border-line pt-2.5">
              <Sparkline
                points={selected.sparkline7d}
                up={(selected.change7d ?? selected.change24h) >= 0}
                height={34}
                className="block w-full"
              />
            </div>
          )}

          {isFrenteCoin(selected.symbol.toUpperCase()) && (
            <Link
              href={`/?moeda=${selected.symbol.toUpperCase()}`}
              className="mt-3 block w-full rounded-lg bg-ink py-2 text-center text-xs font-semibold text-bg transition hover:opacity-90"
            >
              {isPt ? "Abrir na Warzone ↗" : "Open in Warzone ↗"}
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
