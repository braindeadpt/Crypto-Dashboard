"use client";

import styles from "./Bubbles.module.css";
import { useEffect, useRef, useState } from "react";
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

export function bubbleChange(a: BubbleAsset, win: BubbleWindow): number {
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
}: {
  assets: BubbleAsset[];
  win: BubbleWindow;
  sizeBy: BubbleSizeBy;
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

  const images = useRef(new Map<string, HTMLImageElement>());
  useEffect(() => {
    const cache = images.current;
    for (const asset of assets) {
      // Only request the small, public CoinGecko icon. Labels work without images.
      if (!asset.image?.startsWith("https://coin-images.coingecko.com/coins/images/") || cache.has(asset.id)) continue;
      const image = new Image();
      image.crossOrigin = "anonymous";
      image.referrerPolicy = "no-referrer";
      image.decoding = "async";
      image.onload = () => invalidate.current?.();
      image.src = asset.image.replace("/large/", "/small/");
      cache.set(asset.id, image);
    }
  }, [assets]);

  const selected = selectedAsset ? assets.find((asset) => asset.id === selectedAsset.id) ?? null : null;

  // Sincroniza nós mantendo posição suave ao mudar filtro/janela
  useEffect(() => {
    const wrap = wrapRef.current;
    const w = wrap ? wrap.clientWidth : 900;
    const h = wrap ? wrap.clientHeight : 540;
    const available = area || w * h;
    if (nodesRef.current.length !== assets.length || assets.some((a, i) => a.id !== nodesRef.current[i]?.id)) {
      layoutDirty.current = true;
    }
    const prevById = new Map(nodesRef.current.map((n) => [n.id, n]));

    const weights = assets.map((a) => {
      if (sizeBy === "mcap") return Math.sqrt(Math.max(a.marketCap || 1e6, 1e6));
      if (sizeBy === "volume") return Math.sqrt(Math.max(a.volume24h || 1e5, 1e5));
      const move = bubbleChange(a, win);
      return Number.isFinite(move) ? Math.pow(Math.abs(move) + 0.65, 0.85) : 0;
    });
    const maxW = Math.max(...weights, 1);
    const minW = Math.min(...weights, 0);
    const spanW = Math.max(1e-6, maxW - minW);

    const unit = Math.sqrt(available / Math.max(12, assets.length));
    const radii = weights.map((weight) => unit * (.28 + .37 * Math.pow((weight - minW) / spanW, .72)));
    const fit = Math.min(1, Math.sqrt(available * .57 / radii.reduce((sum, r) => sum + Math.PI * r * r, 0)));

    nodesRef.current = assets.map((a, i) => {
      const targetR = Math.min(w / 4, h / 4, radii[i] * fit);
      const old = prevById.get(a.id);
      const angle = i * 2.399963;
      const ring = .38 * Math.sqrt((i + 1) / assets.length);
      return {
        id: a.id,
        asset: a,
        x: old ? old.x : w / 2 + Math.cos(angle) * ring * w,
        y: old ? old.y : h / 2 + Math.sin(angle) * ring * h,
        vx: old ? old.vx : Math.cos(angle * 2 + 0.7) * 12,
        vy: old ? old.vy : Math.sin(angle * 2 + 0.7) * 12,
        r: old ? old.r : targetR,
        targetR,
        delta: bubbleChange(a, win),
      };
    });
    invalidate.current?.();
  }, [assets, win, sizeBy, area]);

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
        sans: token("--font-display"),
        paper: document.documentElement.dataset.theme === "light",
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
      const nextW = Math.max(1, r.width);
      const nextH = Math.max(1, r.height);
      if (w && h && (nextW !== w || nextH !== h)) {
        for (const n of nodesRef.current) {
          n.x *= nextW / w;
          n.y *= nextH / h;
          n.vx *= nextW / w;
          n.vy *= nextH / h;
        }
      }
      w = nextW;
      h = nextH;
      layoutDirty.current = true;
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
          n.vx = Math.max(-100, Math.min(100, (nx - n.x) * 8));
          n.vy = Math.max(-100, Math.min(100, (ny - n.y) * 8));
          n.x = nx;
          n.y = ny;
          if (pausedRef.current || motion.subdued) layoutDirty.current = true;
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
          if (n) {
            setSelected(n.asset);
            requestAnimationFrame(() => closeRef.current?.focus({ preventScroll: true }));
          }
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

    const tau = Math.PI * 2;
    const stepAndDraw = (ms: number, dt: number, paint = true, frozen = false) => {
      const nodes = nodesRef.current;
      const cx = w / 2;
      const cy = h / 2;

      const dragging = dragRef.current?.id;
      // Integra primeiro as forças. A resolução dos contactos ocorre depois de todos os movimentos.
      for (let i = 0; !frozen && i < nodes.length; i++) {
        const n = nodes[i];
        n.r += (n.targetR - n.r) * (dt === 0 ? 1 : Math.min(1, dt * 5));
        if (n.id === dragging || dt === 0) continue;
        const side = Number.isFinite(n.delta) ? Math.tanh(n.delta / 2) : 0;
        // A oscilação lenta dá continuidade ao movimento mesmo em mercados calmos.
        const phase = i * 2.39996;
        const driftX = Math.sin(ms * 0.0011 + phase) * (12 + 15 * motion.agitation);
        const driftY = Math.cos(ms * 0.0009 + phase) * (12 + 15 * motion.agitation);
        n.vx += ((cx + side * w * .27 - n.x) * .28 + driftX) * dt;
        n.vy += ((cy - n.y) * .30 + driftY) * dt;
        const damping = Math.exp(-1.35 * dt);
        n.vx *= damping;
        n.vy *= damping;
        const speed = Math.hypot(n.vx, n.vy);
        if (speed > 110) {
          n.vx *= 110 / speed;
          n.vy *= 110 / speed;
        }
        n.x += n.vx * dt;
        n.y += n.vy * dt;
      }

      if (!frozen) {
        // Resolução de contactos com correcção posicional amortecida.
        const passes = dt === 0 ? 2 : 6;
        for (let pass = 0; pass < passes; pass++) {
          for (let i = 0; i < nodes.length; i++) {
            const a = nodes[i];
            for (let j = i + 1; j < nodes.length; j++) {
              const b = nodes[j];
              const dx = b.x - a.x, dy = b.y - a.y;
              const min = a.r + b.r + 4;
              const d2 = dx * dx + dy * dy;
              if (d2 >= min * min) continue;
              const dist = Math.sqrt(d2);
              const nx = dist > .001 ? dx / dist : Math.cos((i + j + 1) * 2.4);
              const ny = dist > .001 ? dy / dist : Math.sin((i + j + 1) * 2.4);
              const wa = a.id === dragging ? 0 : 1;
              const wb = b.id === dragging ? 0 : 1;
              if (!wa && !wb) continue;
              const correction = (min - dist) * .82 / (wa + wb);
              a.x -= nx * correction * wa;
              a.y -= ny * correction * wa;
              b.x += nx * correction * wb;
              b.y += ny * correction * wb;
              const closing = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
              if (closing < 0 && dt > 0) {
                const impulse = -closing * .55 / (wa + wb);
                a.vx -= nx * impulse * wa;
                a.vy -= ny * impulse * wa;
                b.vx += nx * impulse * wb;
                b.vy += ny * impulse * wb;
              }
            }
          }
          for (const n of nodes) {
            const px = Math.min(n.r + 5, w / 2);
            const py = Math.min(n.r + 5, h / 2);
            if (n.x < px) { n.x = px; n.vx = Math.abs(n.vx) * .35; }
            if (n.x > w - px) { n.x = w - px; n.vx = -Math.abs(n.vx) * .35; }
            if (n.y < py) { n.y = py; n.vy = Math.abs(n.vy) * .35; }
            if (n.y > h - py) { n.y = h - py; n.vy = -Math.abs(n.vy) * .35; }
          }
        }
      }

      if (!paint) return;
      // 2. Renderização
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (const n of nodes) {
        const { x, y, r, delta: d, asset } = n;
        if (r < 2) continue;
        const hover = hoverIdRef.current === n.id;
        const valid = Number.isFinite(d);
        const rgb = !valid || d === 0 ? T.flat : d > 0 ? T.up : T.down;
        const strength = valid ? Math.min(1, Math.abs(d) / 10) : 0;
        const ink = `rgb(${rgb})`;
        const token = asset.assetClass === "stock" || asset.assetClass === "rwa";

        // A soft edge keeps the centre quiet. The measured arc starts at noon.
        const shade = ctx.createRadialGradient(x, y - r * .18, 0, x, y, r);
        const alpha = (T.paper ? .085 : .15) + strength * .14 + (hover ? .14 : 0);
        shade.addColorStop(0, `rgba(${rgb},${alpha * .26})`);
        shade.addColorStop(.8, `rgba(${rgb},${alpha * .64})`);
        shade.addColorStop(1, `rgba(${rgb},${alpha})`);
        ctx.beginPath();
        ctx.arc(x, y, r, 0, tau);
        ctx.fillStyle = shade;
        ctx.fill();
        ctx.lineWidth = hover ? 2 : 1;
        ctx.strokeStyle = hover ? T.ink : `rgba(${rgb},${.42 + strength * .24})`;
        ctx.stroke();
        if (token) {
          ctx.beginPath();
          ctx.arc(x, y, Math.max(1, r - 2.7), 0, tau);
          ctx.lineWidth = 1.3;
          ctx.strokeStyle = T.stockRing;
          ctx.stroke();
        }
        if (r > 16 && strength > 0) {
          ctx.beginPath();
          ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + Math.sign(d) * tau * strength, d < 0);
          ctx.lineWidth = r > 40 ? 2.5 : 1.75;
          ctx.lineCap = "round";
          ctx.strokeStyle = ink;
          ctx.stroke();
        }

        const image = images.current.get(n.id);
        const showLogo = r >= 42 && image?.complete && image.naturalWidth > 0;
        const showPrice = r >= 57 && !asset.preIpo;
        const showChange = r >= 21;
        const symSize = Math.max(9, Math.min(23, r * .34));
        const pctSize = Math.max(9, Math.min(15, r * .235));
        const logoSize = Math.min(26, r * .4);
        const foot = showPrice || (asset.preIpo && r >= 40);
        const line = symSize * .55 + pctSize * .68;
        const top = y - (showChange ? line * .45 : 0) - (foot ? 8 : 0)
          + (showLogo ? (logoSize + 5) * .5 : 0);
        if (showLogo) {
          const cy = top - symSize * .6 - logoSize / 2 - 3;
          ctx.save();
          ctx.beginPath();
          ctx.arc(x, cy, logoSize / 2, 0, tau);
          ctx.clip();
          ctx.drawImage(image, x - logoSize / 2, cy - logoSize / 2, logoSize, logoSize);
          ctx.restore();
        }

        ctx.fillStyle = T.ink;
        ctx.font = `715 ${symSize}px ${T.sans}, sans-serif`;
        ctx.fillText(shortSymbol(asset.symbol), x, top, r * 1.63);
        if (showChange) {
          ctx.fillStyle = valid ? ink : T.muted;
          ctx.font = `620 ${pctSize}px ${T.sans}, sans-serif`;
          ctx.fillText(valid ? formatPct(d, 1, fl) : "—", x, top + line, r * 1.54);
        }
        if (foot) {
          ctx.fillStyle = asset.preIpo ? T.stockRing : T.muted;
          ctx.font = `500 ${Math.min(11.5, r * .2)}px ${T.mono}, monospace`;
          const price = formatNumber(asset.price, fl, { currency: "USD", decimals: priceDecimals(asset.price) });
          ctx.fillText(asset.preIpo ? (isPt ? "pré-IPO" : "pre-IPO") : price, x, top + line + 15, r * 1.33);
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
      if (document.hidden || !inView) { last = 0; return; }
      const dt = Math.min((ms - (last || ms)) / 1000, 0.04);
      last = ms;
      const frozen = pausedRef.current || motion.subdued;
      if (layoutDirty.current && (frozen || dt === 0)) {
        // Settle a new field before the first frame, even when motion is disabled.
        for (let i = 0; i < 24; i++) stepAndDraw(ms, 0, false);
      }
      layoutDirty.current = false;
      stepAndDraw(ms, frozen ? 0 : dt, true, frozen);
      if (!frozen) raf = requestAnimationFrame(loop);
    };
    invalidate.current = () => { if (!raf && !document.hidden && inView) raf = requestAnimationFrame(loop); };
    document.addEventListener("visibilitychange", invalidate.current);
    document.fonts.ready.then(() => invalidate.current?.());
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
        className={`${styles.field} relative min-h-0 w-full flex-1 touch-pan-y select-none`}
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
        aria-label={t("bubbleLabel")}
      >
        <canvas ref={canvasRef} className="block" aria-hidden="true" />
        <span id="bubble-keys" className="sr-only">{t("bubbleKeys")}</span>
        <span className="sr-only" aria-live="polite">{announcement}</span>
      </div>
      <div className={styles.key}>
        <span>{t("bubbleHint")}</span>
        <span className={styles.arc}>{t("bubbleArc")}</span>
        {assets.some((a) => a.assetClass === "rwa" || a.assetClass === "stock") && (
          <span className={styles.amber}>{t("bubbleRing")}</span>
        )}
        {assets.some((a) => a.preIpo) && <span>{t("bubbleIpo")}</span>}
        {!motion.subdued && <button
          type="button"
          className={styles.pause}
          aria-label={t(paused ? "resumeBubbles" : "pauseBubbles")}
          title={t(paused ? "resumeBubbles" : "pauseBubbles")}
          onClick={() => setPaused((value) => !value)}
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
            {paused ? <path d="M4 2.5 13 8l-9 5.5z" /> : <path d="M4 3h3v10H4zm5 0h3v10H9z" />}
          </svg>
        </button>}
      </div>

      {/* Cartão flutuante de inspecção ao clicar numa bolha */}
      {selected && (
        <div
          className={styles.detail}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              event.stopPropagation();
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
            <Link href={`/?moeda=${selected.symbol.toUpperCase()}`}>
              {isPt ? "Abrir na Warzone" : "Open in Warzone"}
              <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6">
                <path d="M3 13 13 3M4 3h9v9" />
              </svg>
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
