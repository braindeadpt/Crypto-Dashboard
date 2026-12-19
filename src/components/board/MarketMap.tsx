"use client";

import styles from "./MarketHeat.module.css";

import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useTranslations } from "next-intl";
import gsap from "gsap";
import { Flip } from "gsap/Flip";
import { equalGrid, treemapBinary } from "@/lib/viz/squarify";
import {
  fundingForAsset,
  medianTurnover,
  sparklineVolatility,
  turnoverRatio,
  type MapLayers,
} from "@/lib/data/mapLayers";
import { useMotion } from "@/lib/motion/useMotion";
import type { AssetQuote } from "@/lib/types";
import { cn, formatNumber, formatPct, priceDecimals } from "@/lib/format";
import { useLocale } from "next-intl";

/**
 * Mapa do mercado — treemap dos maiores activos, agora vivo.
 *
 * Área = capitalização · Cor = camada activa · MOVIMENTO = volatilidade
 * própria de cada activo (sparkline 7d), modulada pela Agitação do Maestro.
 * Um canto agitado do mercado vibra visivelmente; activos sem série ficam
 * estáticos e assinalados — nunca animados a fingir.
 *
 * Ordem e área seguem sempre a capitalização (F2b — ordenar pela camada
 * punha o BTC abaixo da ETH e rasgava o mapa). Transições físicas via GSAP
 * Flip/invert manual continuam para mudanças de geometria.
 */

gsap.registerPlugin(Flip);

const MAX_TILES = 40;
const CHANGE_CLAMP = 8;
const FUNDING_CLAMP = 60;
const SECTOR_CLAMP = 2;
/** Quantas células vibram em simultâneo (as maiores com série). */
const MAX_VIBRANT = 18;

export type MapWindow = "1h" | "24h" | "7d";
export type MapColorLayer = "price" | "funding" | "volume" | "sector";
type Window = MapWindow;
type ColorLayer = MapColorLayer;

function windowChange(a: AssetQuote, w: Window): number {
  if (w === "1h") return a.change1h ?? NaN;
  if (w === "7d") return a.change7d ?? NaN;
  return a.missingChange24h ? NaN : a.change24h;
}

function divergingBg(value: number, clamp: number): string {
  const v = Math.max(-clamp, Math.min(clamp, value));
  const strength = 9 + (Math.abs(v) / clamp) * 43;
  const dir = v >= 0 ? "var(--up)" : "var(--down)";
  return `color-mix(in oklab, ${dir} ${strength}%, var(--surface))`;
}

/** Volume: uma só cor, intensidade = quão acima da mediana do grupo. */
function volumeBg(ratio: number): string {
  const heat = Math.max(0, Math.log2(ratio));
  const strength = Math.min(52, 10 + heat * 21);
  return `color-mix(in oklab, var(--accent) ${strength}%, var(--surface))`;
}

/** Sparkline 7d real desenhada no rodapé do tile (margem 2–3px). */
function sparkPath(values: number[], w: number, h: number): string | null {
  if (values.length < 2) return null;
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const span = hi - lo || 1;
  const n = values.length;
  return values
    .map((v, i) => {
      const x = 2 + (i / (n - 1)) * Math.max(0, w - 4);
      const y = h - 3 - ((v - lo) / span) * Math.max(1, h - 6);
      return `${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(" ");
}

export function MarketMap({
  equal = false,
  action,
  assets,
  layers,
  tall = false,
  screen = false,
  showTitle = true,
  liveTicks,
  fill = false,
  hideControls = false,
  layer: layerProp,
  win: winProp,
  onLayerChange,
  onWinChange,
  limit,
}: {
  equal?: boolean;
  action?: (asset: AssetQuote) => React.ReactNode;
  assets: AssetQuote[];
  /** Camadas de cor alternativas (R4). Sem layers → só a janela de preço. */
  layers?: MapLayers | null;
  /** Versão alta para a entrada — o mapa respira mais. */
  tall?: boolean;
  /** Ecrã inteiro — /mercado, onde o mapa é o protagonista da página. */
  screen?: boolean;
  /** false quando o pai já tem cabeçalho de acto — evita título duplicado. */
  showTitle?: boolean;
  /** F2 — preenche a célula (altura 100%, flex), controlos no cabeçalho do Instrumento. */
  fill?: boolean;
  hideControls?: boolean;
  /** F2 — modo controlado: a Sala segura o estado e passa os selectores. */
  layer?: ColorLayer;
  win?: Window;
  onLayerChange?: (l: ColorLayer) => void;
  onWinChange?: (w: Window) => void;
  /** F2b — em ecrã estreito o top-40 fica ilegível: corta ao top-N por cap. */
  limit?: number;
  /** Ticks ao vivo por símbolo de perp (BTCUSDT…) — flash na célula. */
  liveTicks?: Partial<
    Record<string, { price: number; lastUpdate: number }>
  >;
}) {
  const tm = useTranslations("market");
  const [pinned, setPinned] = useState<string | null>(null);
  const t = useTranslations("marketMap");
  const locale = useLocale();
  const isPt = locale === "pt" ? ("pt" as const) : undefined;
  const wrapRef = useRef<HTMLDivElement>(null);
  const motion = useMotion();
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [active, setActive] = useState<AssetQuote | null>(null);
  const [winState, setWin] = useState<Window>("24h");
  const [layerState, setLayer] = useState<ColorLayer>("price");
  const win = winProp ?? winState;
  const layer = layerProp ?? layerState;
  const [onScreen, setOnScreen] = useState(true);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      setSize({ w: entry.contentRect.width, h: entry.contentRect.height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  /* A vibração pausa quando o mapa sai do ecrã — animar o que ninguém vê
     é custo sem informação. */
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => {
      setOnScreen(entry.isIntersecting);
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const top = useMemo(
    () => assets.filter((a) => equal || a.marketCap > 0).slice(0, limit ?? MAX_TILES),
    [assets, limit, equal],
  );

  const median = useMemo(() => medianTurnover(top), [top]);

  /* A ordem por capitalização mantém-se nas duas escalas. Ordenar pela métrica da
     camada punha o BTC abaixo da ETH e rasgava o layout em colunas mortas
     (o treemapBinary preserva a ordem de entrada). A camada só pinta. */
  const ordered = useMemo(
    () => [...top].sort((a, b) => b.marketCap - a.marketCap),
    [top],
  );

  const tiles = useMemo(() => {
    const rects = equal ? equalGrid(ordered.map(a => a.id), size.w, size.h) : treemapBinary(
      ordered.map((a) => ({ id: a.id, value: a.marketCap })),
      size.w,
      size.h,
    );
    return ordered
      .map((a, i) => ({ asset: a, rect: rects[i] }))
      .filter((r) => r.rect);
  }, [ordered, size, equal]);

  /** Volatilidade própria por activo, normalizada à coorte (0..1). */
  const volById = useMemo(() => {
    const raw = new Map<string, number>();
    let max = 0;
    for (const a of top) {
      const v = sparklineVolatility(a.sparkline7d);
      if (v != null) {
        raw.set(a.id, v);
        if (v > max) max = v;
      }
    }
    const norm = new Map<string, number>();
    if (max > 0) for (const [id, v] of raw) norm.set(id, Math.min(1, v / max));
    return norm;
  }, [top]);

  /** As células que vibram: as maiores com série, até ao limite. */
  const vibrantIds = useMemo(() => {
    if (motion.subdued || !onScreen) return new Set<string>();
    const eligible = tiles
      .filter(({ asset, rect }) => volById.has(asset.id) && rect.w * rect.h > 2600)
      .sort((a, b) => b.rect.w * b.rect.h - a.rect.w * a.rect.h)
      .slice(0, MAX_VIBRANT);
    return new Set(eligible.map(({ asset }) => asset.id));
  }, [tiles, volById, motion.subdued, onScreen]);

  /* GSAP Flip real — na troca de camada/janela o estado é capturado no
     clique (antes do React reordenar o DOM) e o Flip.from desloca as
     células fisicamente no commit seguinte. Para mudanças silenciosas de
     geometria (resize, refresh) mantém-se o invert manual — é o mesmo
     truque do Flip, mas sem evento para capturar antes. */
  const prevRects = useRef<Map<string, { x: number; y: number; w: number; h: number }>>(
    new Map(),
  );
  const tileEls = useRef<Map<string, HTMLButtonElement>>(new Map());
  const pendingFlip = useRef<Flip.FlipState | null>(null);

  function captureFlip() {
    if (motion.subdued) return;
    const els = tiles
      .map(({ asset }) => tileEls.current.get(asset.id))
      .filter((el): el is HTMLButtonElement => !!el);
    if (els.length) pendingFlip.current = Flip.getState(els);
  }

  function switchLayer(l: ColorLayer) {
    if (l === layer) return;
    captureFlip();
    setLayer(l);
    onLayerChange?.(l);
  }

  function switchWin(w: Window) {
    if (w === win) return;
    captureFlip();
    setWin(w);
    onWinChange?.(w);
  }

  useLayoutEffect(() => {
    const pending = pendingFlip.current;
    pendingFlip.current = null;
    if (pending && !motion.subdued) {
      // O utilizador trocou a vista — deslocação física completa.
      const tween = Flip.from(pending, {
        duration: 0.7 * motion.cadence,
        ease: "power2.inOut",
        stagger: { each: 0.006, from: "start" },
        absolute: true,
        scale: false,
      });
      prevRects.current = new Map(
        tiles.map(({ asset, rect }) => [asset.id, { ...rect }]),
      );
      return () => {
        tween.kill();
      };
    }
    const prev = prevRects.current;
    const anims: gsap.core.Tween[] = [];
    for (const { asset, rect } of tiles) {
      const el = tileEls.current.get(asset.id);
      const p = prev.get(asset.id);
      if (!el || !p || motion.subdued) continue;
      const dx = p.x - rect.x;
      const dy = p.y - rect.y;
      const sx = rect.w > 0 ? p.w / rect.w : 1;
      const sy = rect.h > 0 ? p.h / rect.h : 1;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && Math.abs(sx - 1) < 0.01 && Math.abs(sy - 1) < 0.01) {
        continue;
      }
      anims.push(
        gsap.fromTo(
          el,
          { x: dx, y: dy, scaleX: sx, scaleY: sy, transformOrigin: "0 0" },
          {
            x: 0,
            y: 0,
            scaleX: 1,
            scaleY: 1,
            duration: 0.55 * motion.cadence,
            ease: "power2.out",
            overwrite: "auto",
          },
        ),
      );
    }
    prevRects.current = new Map(
      tiles.map(({ asset, rect }) => [asset.id, { ...rect }]),
    );
    return () => anims.forEach((a) => { a.progress(1); a.kill(); });
  }, [tiles, motion.cadence, motion.subdued]);

  /* Sweep de camada — ao trocar a vista, um pulso varre o campo a partir
     do maior tile: a continuidade espacial deixa o olho seguir o activo. */
  const prevLayer = useRef<{ layer: ColorLayer; win: Window }>({ layer, win });
  useLayoutEffect(() => {
    const changed =
      prevLayer.current.layer !== layer || prevLayer.current.win !== win;
    prevLayer.current = { layer, win };
    if (!changed || motion.subdued) return;
    // pulso: cada célula mergulha brevemente em opacity, a partir do centro
    // do maior tile — o olho segue a onda e não perde o activo de vista
    const big = tiles.reduce(
      (m, { rect }) => (rect.w * rect.h > m.w * m.h ? rect : m),
      { x: 0, y: 0, w: 0, h: 0 },
    );
    const cx = big.x + big.w / 2;
    const cy = big.y + big.h / 2;
    const els = tiles
      .map(({ asset, rect }) => ({
        el: tileEls.current.get(asset.id),
        d: Math.hypot(rect.x + rect.w / 2 - cx, rect.y + rect.h / 2 - cy),
      }))
      .filter((r) => r.el)
      .sort((a, b) => a.d - b.d);
    if (!els.length) return;
    const tween = gsap.fromTo(
      els.map((r) => r.el!),
      { opacity: 0.55 },
      {
        opacity: 1,
        duration: 0.5 * motion.cadence,
        ease: "power1.out",
        stagger: { each: 0.012, from: "start" },
        overwrite: "auto",
      },
    );
    return () => {
      tween.progress(1);
      tween.kill();
    };
  }, [layer, win, tiles, motion.cadence, motion.subdued]);

  /* Flash de tick — evento real chega, a célula golpeia uma vez.
     Directo no DOM (classe + timeout): sem re-render por tick. */
  const lastTickAt = useRef<Record<string, number>>({});
  useEffect(() => {
    if (!liveTicks) return;
    const timers: ReturnType<typeof setTimeout>[] = [];
    for (const [sym, q] of Object.entries(liveTicks)) {
      if (!q?.lastUpdate) continue;
      const prev = lastTickAt.current[sym] ?? 0;
      if (q.lastUpdate <= prev) continue;
      lastTickAt.current[sym] = q.lastUpdate;
      const asset = top.find(
        (a) => `${a.symbol.toUpperCase()}USDT` === sym,
      );
      if (!asset) continue;
      const el = tileEls.current.get(asset.id);
      if (!el) continue;
      const cls = (q.price ?? 0) >= (asset.price ?? 0)
        ? "tape-flash-up"
        : "tape-flash-down";
      el.classList.remove("tape-flash-up", "tape-flash-down");
      void el.offsetWidth; // re-arm da animação
      el.classList.add(cls);
      timers.push(
        setTimeout(() => el.classList.remove(cls), 400),
      );
    }
    return () => timers.forEach(clearTimeout);
  }, [liveTicks, top]);

  /** Cobertura honesta por camada — quantos tiles têm dado real. */
  const coverage = useMemo(
    () => ({
      funding: layers
        ? top.filter((a) => fundingForAsset(a.symbol, layers.funding) != null)
            .length
        : 0,
      sector: layers ? top.filter((a) => layers.sector[a.id]?.shareDelta7d != null).length : 0,
      total: top.length,
    }),
    [layers, top],
  );

  /** Valor + cor do tile conforme a camada activa. Null → neutro declarado. */
  function tileLook(a: AssetQuote): {
    text: string;
    bg: string;
    fg: "strong" | "weak";
    dir: number | null;
  } {
    if (layer === "funding") {
      const v = layers ? fundingForAsset(a.symbol, layers.funding) : null;
      if (v == null)
        return { text: "—", bg: "var(--surface)", fg: "weak", dir: null };
      return {
        text: formatPct(v, 1, isPt),
        bg: divergingBg(v, FUNDING_CLAMP),
        fg: Math.abs(v) >= FUNDING_CLAMP * 0.6 ? "strong" : "weak",
        // direcção coerente com o display (1 dígito): abaixo de meia
        // unidade exibida arredonda a zero sem sinal — é flat, nunca
        // contradição entre cor e número.
        dir: Math.abs(v) < 0.05 ? 0 : Math.sign(v),
      };
    }
    if (layer === "volume") {
      const r = turnoverRatio(a, median);
      if (r == null)
        return { text: "—", bg: "var(--surface)", fg: "weak", dir: null };
      return {
        text: `×${formatNumber(r, isPt, { decimals: r >= 9.95 ? 0 : 1 })}`,
        bg: volumeBg(r),
        fg: Math.log2(Math.max(r, 0.125)) >= 1.5 ? "strong" : "weak",
        dir: null,
      };
    }
    if (layer === "sector") {
      const s = layers?.sector[a.id];
      if (!s || s.shareDelta7d == null)
        return { text: "—", bg: "var(--surface)", fg: "weak", dir: null };
      const v = s.shareDelta7d;
      return {
        text: `${formatNumber(v, isPt, { sign: true, decimals: 2 })} pp`,
        bg: divergingBg(v, SECTOR_CLAMP),
        fg: Math.abs(v) >= SECTOR_CLAMP * 0.6 ? "strong" : "weak",
        dir: Math.abs(v) < 0.005 ? 0 : Math.sign(v),
      };
    }
    const v = windowChange(a, win);
    if (!Number.isFinite(v)) return { text: "—", bg: "var(--surface)", fg: "weak", dir: null };
    return {
      text: formatPct(v, 2, isPt),
      bg: divergingBg(v, CHANGE_CLAMP),
      fg: Math.abs(v) >= 3.5 ? "strong" : "weak",
      // 2 dígitos no display — sub-0.005 arredonda a «0,00 %» sem sinal.
      dir: Math.abs(v) < 0.005 ? 0 : Math.sign(v),
    };
  }

  const lock = top.find((a) => a.id === pinned);
  const shown = lock ?? top.find((a) => a.id === active?.id) ?? ordered[0] ?? null;
  const shownSector = shown ? layers?.sector[shown.id] : undefined;
  const layerNote =
    layer === "funding"
      ? t("noteFunding", { covered: coverage.funding, total: coverage.total })
      : layer === "volume"
        ? t("noteVolume")
        : layer === "sector"
          ? t("noteSector", {
              covered: coverage.sector,
              total: coverage.total,
            })
          : null;

  return (
    <figure
      className={cn("m-0", fill && "flex h-full min-h-0 flex-1 flex-col")}
      style={{ viewTransitionName: "market-map" }}
    >
      {!hideControls && (
      <p className="mb-2 flex flex-wrap items-baseline justify-between gap-3 text-label text-faint">
        {showTitle ? <span>{t("title")}</span> : <span />}
        <span className="flex flex-wrap items-center gap-2">
          {layers && (
            <span
              className="flex overflow-hidden rounded-[2px] border border-line"
              role="group"
              aria-label={t("layerAria")}
            >
              {(["price", "funding", "volume", "sector"] as const).map((l) => (
                <button
                  key={l}
                  type="button"
                  onClick={() => switchLayer(l)}
                  aria-pressed={layer === l}
                  className={cn(
                    "px-2 py-0.5 font-mono text-[10px] transition",
                    layer === l
                      ? "ctl-sel"
                      : "bg-surface text-faint hover:text-ink",
                  )}
                >
                  {t(`layer.${l}`)}
                </button>
              ))}
            </span>
          )}
          {layer === "price" && (
            <span className="hidden tabular-nums sm:inline">
              {t("hintShort")}
            </span>
          )}
          {layer === "price" && (
            <span
              className="flex overflow-hidden rounded-[2px] border border-line"
              role="group"
              aria-label={t("windowAria")}
            >
              {(["1h", "24h", "7d"] as const).map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => switchWin(w)}
                  aria-pressed={win === w}
                  className={cn(
                    "px-2 py-0.5 font-mono text-[10px] transition",
                    win === w
                      ? "ctl-sel"
                      : "bg-surface text-faint hover:text-ink",
                  )}
                >
                  {w}
                </button>
              ))}
            </span>
          )}
        </span>
      </p>
      )}
      <div
        ref={wrapRef}
        className={cn(
          "relative w-full overflow-hidden bg-bg",
          fill
            ? "min-h-0 flex-1"
            : cn(
                "border-y border-line",
                screen
                  ? "h-[68vh] min-h-[420px]"
                  : tall
                    ? "h-[380px] sm:h-[560px]"
                    : "h-[320px] sm:h-[420px]",
              ),
        )}
        role="group"
        aria-label={equal ? tm("equalAria")+" · "+t(`layer.${layer}`) : t(`aria.${layer}`)}
      >
        {tiles.map(({ asset, rect }) => {
          const { x, y, w, h } = rect;
          const look = tileLook(asset);
          const big = w > 190 && h > 140;
          const rich = (action ? big && layer === "price" && h > 200 :
            size.w > 0 && size.h > 0 && (w * h) / (size.w * size.h) > 0.12) &&
            (asset.sparkline7d?.length ?? 0) > 1;
          const sparkHeight = action ? Math.min(94, Math.round(h * .21)) : 28;
          const spark = rich ? sparkPath(asset.sparkline7d!, w, sparkHeight) : null;
          const both = !big && (action ? w > 56 && h > 40 : w > 68 && h > 46);
          const symbolOnly = !big && !both && w > 30 && h > 24;
          const vol = volById.get(asset.id);
          const vibrates = !action && vibrantIds.has(asset.id) && vol != null;
          const noVol = vol == null;
          return (
            <button
              key={asset.id}
              ref={(el) => {
                if (el) tileEls.current.set(asset.id, el);
                else tileEls.current.delete(asset.id);
              }}
              type="button"
              data-dir={
                look.dir == null
                  ? "flat"
                  : look.dir > 0
                    ? "up"
                    : look.dir < 0
                      ? "down"
                      : "flat"
              }
              onMouseEnter={() => setActive(asset)}
              onFocus={() => setActive(asset)}
              data-testid={action ? "market-tile" : undefined}
              aria-pressed={action ? lock?.id === asset.id : undefined}
              onClick={() => {
                setActive(asset);
                if (action) setPinned(id => id === asset.id ? null : asset.id);
              }}
              aria-label={`${asset.name} ${look.text}`}
              className={cn(
                action && styles.tile,
                "absolute border border-bg/70 text-left outline-none transition-[background-color] duration-500 ease-out focus-visible:ring-2 focus-visible:ring-accent",
              )}
              style={{
                left: x,
                top: y,
                width: w,
                height: h,
                backgroundColor: action && look.dir === 0 ? "var(--surface-2)" : look.bg,
                color: "var(--ink)",
              }}
            >
              <span
                className={cn("relative flex h-full flex-col justify-center overflow-hidden", vibrates && "map-tile-vibe")}
                style={
                  vibrates
                    ? ({
                        "--vib-amp": `${(0.6 + vol * 2.2 * motion.agitation).toFixed(2)}px`,
                        "--vib-dur": `${(2.8 - vol * 1.9).toFixed(2)}s`,
                      } as React.CSSProperties)
                    : undefined
                }
              >
              {big && (
                <span className="block px-3 py-2.5 leading-tight" style={action && rich ? {paddingBottom: sparkHeight} : undefined}>
                  <span className="desk-map-symbol block font-mono text-[13px] font-semibold tracking-tight">
                    {asset.symbol.toUpperCase()}
                    {!action && noVol && (
                      <span className="ml-1 opacity-40" title={t("noVol")}>·</span>
                    )}
                  </span>
                  {(rich || action) && (
                    <span className="mt-0.5 block text-[11px] font-normal opacity-80">
                      {asset.name}
                      {action && layer === "price" && <> · {formatNumber(asset.price, isPt, {currency:"USD",decimals:priceDecimals(asset.price)})}</>}
                    </span>
                  )}
                  <span className="desk-map-reading mt-1 block font-mono text-sm font-medium tabular-nums opacity-90">
                    {look.dir ? (look.dir > 0 ? "▲ " : "▼ ") : ""}{look.text}
                  </span>
                </span>
              )}
              {rich && big && h > 185 && spark && (
                <svg
                  aria-hidden
                  className="pointer-events-none absolute inset-x-0 bottom-0 w-full"
                  height={sparkHeight}
                  viewBox={`0 0 ${Math.max(1, Math.round(w))} ${sparkHeight}`}
                  preserveAspectRatio="none"
                >
                  <path
                    d={spark}
                    fill="none"
                    stroke="var(--ink)"
                    strokeOpacity={action ? 0.64 : 0.4}
                    strokeWidth={action ? 1.5 : 1}
                  />
                  {action && <text x="8" y="12" fontSize="10" fill="currentColor">7d</text>}
                </svg>
              )}
              {both && (
                <span className={action ? styles.small : "block px-1.5 py-1 leading-none"}>
                  <span className="block truncate font-mono text-[11px] font-semibold tracking-tight">
                    {asset.symbol.toUpperCase()}
                    {!action && noVol && <span className="ml-0.5 opacity-40">·</span>}
                  </span>
                  <span className="mt-0.5 block font-mono text-[10px] tabular-nums opacity-90">
                    {look.text}
                  </span>
                </span>
              )}
              {symbolOnly && (
                <span className="block truncate px-1 pt-1 font-mono text-[9px] font-semibold leading-none">
                  {asset.symbol.toUpperCase()}
                </span>
              )}
              </span>
            </button>
          );
        })}
      </div>
      {fill && hideControls && shown && (
        <figcaption className={action ? styles.inspector : "desk-inspect"}>
          <div className={action ? styles.info : "contents"}>
          <b>{shown.name}</b>
          <span>{formatNumber(shown.price, isPt, { currency: "USD", decimals: priceDecimals(shown.price) })}</span>
          <span>{t("cap")} {shown.marketCap > 0 ? formatNumber(shown.marketCap, isPt, { currency: "USD", compact: true }) : "—"}</span>
          <b>{t(`layer.${layer}`)} {tileLook(shown).text}</b>
          {layer === "sector" && shownSector?.name}
          </div>
          {action && <div className={styles.actions}>
            {lock && <button type="button" onClick={()=>setPinned(null)}>{tm("release")}</button>}
            {action(shown)}
          </div>}
          <small>{action && (lock ? tm("selectedHint")+" ·" : tm("mapHint"))} {layerNote ?? t("priceGuide", { win })}</small>
        </figcaption>
      )}
      {!fill && (
      <figcaption className="mt-2 flex min-h-6 flex-wrap items-center gap-x-4 gap-y-1 border-t border-line pt-2 font-mono text-[11px] text-faint">
        {shown ? (
          <>
            <span className="font-semibold text-ink">{shown.name}</span>
            <span className="tabular-nums">{formatNumber(shown.price, isPt, { currency: "USD", decimals: priceDecimals(shown.price) })}</span>
            {layer === "price" && !Number.isFinite(windowChange(shown, win)) && "—"}
            {layer === "price" && Number.isFinite(windowChange(shown, win)) && (
              <span
                className={cn(
                  "tabular-nums",
                  windowChange(shown, win) >= 0 ? "delta-up" : "delta-down",
                )}
              >
                {windowChange(shown, win) >= 0 ? "▲" : "▼"}{" "}
                {formatPct(windowChange(shown, win), 2, isPt)}
              </span>
            )}
            {layer !== "price" && (
              <span
                className={cn(
                  "tabular-nums",
                  tileLook(shown).dir == null
                    ? "text-ink"
                    : tileLook(shown).dir! >= 0
                      ? "delta-up"
                      : "delta-down",
                )}
              >
                {tileLook(shown).dir != null &&
                  (tileLook(shown).dir! >= 0 ? "▲ " : "▼ ")}
                {tileLook(shown).text}
              </span>
            )}
            {layer === "sector" && shownSector && (
              <span className="truncate">{shownSector.name}</span>
            )}
            <span className="tabular-nums">
              {t("cap")} {shown.marketCap > 0 ? formatNumber(shown.marketCap, isPt, { currency: "USD", compact: true }) : "—"}
            </span>
            <span className="ml-auto hidden sm:inline">
              {layerNote ?? t("hint")}
            </span>
          </>
        ) : (
          <span>{layerNote ?? t("hint")}</span>
        )}
      </figcaption>
      )}
    </figure>
  );
}
