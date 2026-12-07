"use client";

import { useEffect, useMemo, useRef } from "react";
import { useLocale } from "next-intl";
import { formatNumber, type FormatLocale } from "@/lib/format";
import { useMotion } from "@/lib/motion/useMotion";
import type { LqBattleState, LqWhale } from "@/lib/hooks/useLiquidateBattle";
import type { FrenteCoin } from "@/lib/frente/coins";

function formatExpiry(exp: string | number | null | undefined, locale: string): string | null {
  if (exp == null) return null;
  if (typeof exp === "number" && exp > 1e11) {
    return new Intl.DateTimeFormat(locale === "pt" ? "pt-PT" : "en-US", {
      day: "2-digit",
      month: "short",
    }).format(new Date(exp));
  }
  return String(exp);
}

/**
 * MODO 4 — BALEIAS & OPÇÕES (100% original CLAREZA).
 * - Topo: Radar Orbital de Proximidade das Baleias Hyperliquid (60fps) centrado no
 *   preço actual — cada bolha proporcional mostra a distância real até à liquidação,
 *   com pulso de perigo (<10%) e cartão forense completo ao passar o rato.
 * - Base: Muralhas de Opções & Gamma (Deribit) com Calls vs Puts por strike,
 *   Max Pain, Gamma Flip e Put/Call Ratio.
 */
export function WhaleOptionsStage({
  coin,
  battle,
  livePrice,
}: {
  coin: FrenteCoin;
  battle: LqBattleState;
  livePrice: number | null;
}) {
  const locale = useLocale();
  const fl: FormatLocale = locale === "pt" ? "pt" : "en";
  const motion = useMotion();

  const radarRef = useRef<HTMLCanvasElement>(null);
  const radarWrapRef = useRef<HTMLDivElement>(null);
  const mouseRef = useRef<{ x: number; y: number } | null>(null);

  // Unifica gens (mais próximas) + whales sem duplicados, ordenadas por tamanho
  const allWhales = useMemo(() => {
    const byAddr = new Map<string, LqWhale & { isGen?: boolean; distPct: number }>();
    const px = livePrice ?? battle.price ?? 0;
    const ingest = (list: LqWhale[], isGen: boolean) => {
      for (const w of list) {
        if (!w.size || !w.liq || !px) continue;
        const distPct = ((w.liq - px) / px) * 100;
        const prev = byAddr.get(w.addr);
        if (!prev || w.size > prev.size) {
          byAddr.set(w.addr, { ...w, isGen: isGen || prev?.isGen, distPct });
        }
      }
    };
    ingest(battle.gens, true);
    ingest(battle.whales, false);
    return [...byAddr.values()]
      .sort((a, b) => b.size - a.size)
      .slice(0, 32);
  }, [battle.gens, battle.whales, livePrice, battle.price]);

  const whaleSummary = useMemo(() => {
    let longUsd = 0;
    let shortUsd = 0;
    let danger = 0;
    for (const w of allWhales) {
      if (w.side === "long") longUsd += w.size;
      else shortUsd += w.size;
      if (Math.abs(w.distPct) <= 12) danger++;
    }
    return { longUsd, shortUsd, danger, count: allWhales.length };
  }, [allWhales]);

  const optData = useMemo(() => {
    const opt = battle.options;
    if (!opt || !opt.strikes.length) return null;
    const strikes = [...opt.strikes].sort((a, b) => a[0] - b[0]);
    let totCalls = 0;
    let totPuts = 0;
    let maxBar = 1;
    for (const [, calls, puts] of strikes) {
      totCalls += calls;
      totPuts += puts;
      if (calls > maxBar) maxBar = calls;
      if (puts > maxBar) maxBar = puts;
    }
    const pcRatio = totCalls > 0 ? totPuts / totCalls : null;
    return {
      strikes,
      totCalls,
      totPuts,
      maxBar,
      pcRatio,
      pain: opt.pain ?? null,
      flip: opt.flip ?? null,
      exp: formatExpiry(opt.exp, locale),
    };
  }, [battle.options, locale]);

  const dataRef = useRef({ allWhales, livePrice: livePrice ?? battle.price });
  useEffect(() => {
    dataRef.current = { allWhales, livePrice: livePrice ?? battle.price };
  }, [allWhales, livePrice, battle.price]);

  // Canvas 60fps: Radar de Proximidade das Baleias Hyperliquid
  useEffect(() => {
    const cv = radarRef.current;
    const wrap = radarWrapRef.current;
    if (!cv || !wrap) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;

    const readTheme = () => {
      const light = document.documentElement.getAttribute("data-theme") === "light";
      return light
        ? {
            bg: "#fbfaf7",
            panel: "#ffffff",
            border: "#cbd5e1",
            grid: "#475569",
            ink: "#0f172a",
            muted: "#475569",
            faint: "#64748b",
            up: "#047857",
            down: "#be123c",
            amber: "#b45309",
          }
        : {
            bg: "#0b0e13",
            panel: "#11161f",
            border: "#232b38",
            grid: "#94a3b8",
            ink: "#f1f5f9",
            muted: "#8b95a5",
            faint: "#556072",
            up: "#10d98e",
            down: "#f43f5e",
            amber: "#f59e0b",
          };
    };
    let C = readTheme();
    const obs = new MutationObserver(() => {
      C = readTheme();
    });
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

    let w = 0;
    let h = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const resize = () => {
      const r = wrap.getBoundingClientRect();
      w = Math.max(260, r.width);
      h = Math.max(180, r.height);
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      cv.style.width = `${w}px`;
      cv.style.height = `${h}px`;
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

    const onMove = (ev: MouseEvent) => {
      const r = wrap.getBoundingClientRect();
      mouseRef.current = { x: ev.clientX - r.left, y: ev.clientY - r.top };
    };
    const onLeave = () => {
      mouseRef.current = null;
    };
    wrap.addEventListener("mousemove", onMove);
    wrap.addEventListener("mouseleave", onLeave);

    let raf = 0;
    const draw = (ms: number) => {
      const { allWhales: ws, livePrice: px } = dataRef.current;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = C.bg;
      ctx.fillRect(0, 0, w, h);

      const padX = 24;
      const padT = 26;
      const padB = 26;
      const plotW = w - padX * 2;
      const plotH = h - padT - padB;
      const midX = padX + plotW / 2;

      // Eixo de distância à liquidação (-40% .. 0% .. +40%)
      const maxDist = 40;
      const xOf = (distPct: number) =>
        midX + (Math.max(-maxDist, Math.min(maxDist, distPct)) / maxDist) * (plotW / 2);

      // Zonas de perigo (-10% a +10%) com brilho âmbar subtil
      const dLeft = xOf(-10);
      const dRight = xOf(10);
      ctx.fillStyle = "rgba(245, 158, 11, 0.05)";
      ctx.fillRect(dLeft, padT, dRight - dLeft, plotH);

      // Grelha de distância
      ctx.font = "9.5px 'Martian Mono', monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      for (const pct of [-30, -20, -10, 0, 10, 20, 30]) {
        const gx = Math.round(xOf(pct)) + 0.5;
        ctx.strokeStyle = pct === 0 ? C.ink : C.border;
        ctx.globalAlpha = pct === 0 ? 0.55 : 0.65;
        ctx.setLineDash(pct === 0 ? [4, 4] : []);
        ctx.beginPath();
        ctx.moveTo(gx, padT);
        ctx.lineTo(gx, padT + plotH);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
        ctx.fillStyle = pct === 0 ? C.ink : C.faint;
        ctx.fillText(pct === 0 ? "PREÇO" : `${pct > 0 ? "+" : ""}${pct}%`, gx, padT + plotH + 7);
      }

      // Feixe radar horizontal subtil centrado no preço
      if (!motion.subdued) {
        const pWave = (ms % 3200) / 3200;
        const spread = pWave * (plotW * 0.45);
        ctx.strokeStyle = C.ink;
        ctx.globalAlpha = (1 - pWave) * 0.12;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(midX - spread, padT);
        ctx.lineTo(midX - spread, padT + plotH);
        ctx.moveTo(midX + spread, padT);
        ctx.lineTo(midX + spread, padT + plotH);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      if (!ws.length) {
        ctx.fillStyle = C.muted;
        ctx.font = "12px 'IBM Plex Sans', sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(`Sem posições de baleias Hyperliquid reportadas para ${coin}`, w / 2, h / 2);
        return;
      }

      const maxSize = Math.max(...ws.map((b) => b.size), 1);
      const m = mouseRef.current;
      let hovered: { w: (typeof ws)[number]; x: number; y: number; r: number } | null = null;

      ws.forEach((b, idx) => {
        const bx = xOf(b.distPct);
        // Distribuição vertical determinística sem sobreposição caótica
        const lane = ((idx * 37) % 100) / 100;
        const by = padT + 18 + lane * (plotH - 36);
        const r = 5 + Math.sqrt(b.size / maxSize) * 16;
        const isDanger = Math.abs(b.distPct) <= 12;
        const col = b.side === "long" ? C.down : C.up; // efeito no preço se for liquidada

        if (isDanger && !motion.subdued) {
          const ringT = ((ms + idx * 240) % 1600) / 1600;
          ctx.strokeStyle = C.amber;
          ctx.globalAlpha = (1 - ringT) * 0.55;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(bx, by, r + ringT * 14, 0, Math.PI * 2);
          ctx.stroke();
          ctx.globalAlpha = 1;
        }

        ctx.fillStyle = col;
        ctx.globalAlpha = isDanger ? 0.34 : 0.22;
        ctx.beginPath();
        ctx.arc(bx, by, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 0.88;
        ctx.strokeStyle = isDanger ? C.amber : col;
        ctx.lineWidth = isDanger ? 1.6 : 1.1;
        ctx.stroke();
        ctx.globalAlpha = 1;

        if (r >= 13) {
          ctx.font = "700 8.5px 'Martian Mono', monospace";
          ctx.fillStyle = C.ink;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(
            formatNumber(b.size, fl, { compact: true, currency: "USD", decimals: 0 }),
            bx,
            by,
          );
        }

        if (m && Math.hypot(m.x - bx, m.y - by) <= r + 4) {
          hovered = { w: b, x: bx, y: by, r };
        }
      });

      // Cabeçalhos subtis
      ctx.font = "600 9.5px 'IBM Plex Sans', sans-serif";
      ctx.fillStyle = C.muted;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillText("◀ Longs liquidam abaixo", padX, 8);
      ctx.textAlign = "right";
      ctx.fillText("Shorts liquidam acima ▶", w - padX, 8);

      // Tooltip forense ao passar o rato numa baleia
      if (hovered) {
        const hw = (hovered as { w: (typeof ws)[number]; x: number; y: number; r: number }).w;
        const hx = (hovered as { x: number }).x;
        const hy = (hovered as { y: number }).y;
        const l1 = `${hw.name} · ${hw.side.toUpperCase()} ${hw.lev}× · ${formatNumber(hw.size, fl, { compact: true, currency: "USD", decimals: 1 })}`;
        const l2 = `Entrada ${formatNumber(hw.entry, fl, { decimals: 0, currency: "USD" })} · Liq ${formatNumber(hw.liq, fl, { decimals: 0, currency: "USD" })} (${hw.distPct >= 0 ? "+" : ""}${hw.distPct.toFixed(1)}%)`;
        ctx.font = "600 9.5px 'Martian Mono', monospace";
        const tw = Math.max(ctx.measureText(l1).width, ctx.measureText(l2).width) + 18;
        const tx = Math.max(8, Math.min(w - tw - 8, hx - tw / 2));
        const ty = hy > h * 0.5 ? hy - 48 : hy + 18;
        ctx.fillStyle = C.panel;
        ctx.fillRect(tx, ty, tw, 36);
        ctx.strokeStyle = C.border;
        ctx.strokeRect(tx, ty, tw, 36);
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillStyle = hw.side === "long" ? C.down : C.up;
        ctx.fillText(l1, tx + 9, ty + 12);
        ctx.fillStyle = C.ink;
        ctx.fillText(l2, tx + 9, ty + 25);
      }

      if (px) {
        ctx.font = "700 9.5px 'Martian Mono', monospace";
        ctx.fillStyle = C.ink;
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.fillText(formatNumber(px, fl, { decimals: px >= 1000 ? 0 : 2, currency: "USD" }), midX, 8);
      }

      if (!motion.subdued) raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    const timer = motion.subdued ? setInterval(() => draw(performance.now()), 1200) : null;
    return () => {
      cancelAnimationFrame(raf);
      if (timer) clearInterval(timer);
      ro.disconnect();
      obs.disconnect();
      wrap.removeEventListener("mousemove", onMove);
      wrap.removeEventListener("mouseleave", onLeave);
    };
  }, [coin, fl, motion.subdued]);

  return (
    <div className="cl-whales-stage" data-testid="whales-stage">
      {/* Topo: Radar de Baleias Hyperliquid + Lista das Maiores Posições */}
      <div className="cl-whales-top">
        <div className="cl-card cl-radar-card">
          <div className="cl-card-bar">
            <h3>Radar de Baleias Hyperliquid · {coin}</h3>
            <span>
              {whaleSummary.count} posições ·{" "}
              <b className="is-down">
                {formatNumber(whaleSummary.longUsd, fl, { compact: true, currency: "USD", decimals: 0 })} L
              </b>{" "}
              /{" "}
              <b className="is-up">
                {formatNumber(whaleSummary.shortUsd, fl, { compact: true, currency: "USD", decimals: 0 })} S
              </b>
            </span>
          </div>
          <div ref={radarWrapRef} className="cl-radar-wrap">
            <canvas ref={radarRef} className="block" />
          </div>
        </div>

        <aside className="cl-card cl-whale-list-card">
          <div className="cl-card-bar">
            <h3>Maiores Posições</h3>
            <span>{whaleSummary.danger} em zona ±12%</span>
          </div>
          <ol className="cl-whale-list">
            {allWhales.slice(0, 12).map((w) => (
              <li key={w.addr} className={Math.abs(w.distPct) <= 12 ? "is-danger" : ""}>
                <div className="cl-whale-row-top">
                  <span className="cl-whale-name">
                    <b className={w.side === "long" ? "is-down" : "is-up"}>
                      {w.side === "long" ? "L" : "S"} {w.lev}×
                    </b>{" "}
                    {w.name}
                  </span>
                  <strong>
                    {formatNumber(w.size, fl, { compact: true, currency: "USD", decimals: 1 })}
                  </strong>
                </div>
                <div className="cl-whale-row-sub">
                  <span>Liq @ {formatNumber(w.liq, fl, { decimals: 0, currency: "USD" })}</span>
                  <span className={Math.abs(w.distPct) <= 12 ? "cl-amber" : ""}>
                    {w.distPct >= 0 ? "+" : ""}
                    {w.distPct.toFixed(1)}%
                  </span>
                </div>
              </li>
            ))}
            {!allWhales.length && (
              <li className="cl-empty-note">A pesquisar posições abertas na Hyperliquid…</li>
            )}
          </ol>
        </aside>
      </div>

      {/* Base: Muralhas de Opções & Gamma (Deribit) */}
      <div className="cl-card cl-options-card">
        <div className="cl-card-bar">
          <h3>
            Opções &amp; Gamma (Deribit){optData?.exp ? ` · Exp. ${optData.exp}` : ""}
          </h3>
          <div className="cl-opt-kpis">
            {optData?.pain != null && (
              <span>
                Max Pain <b>{formatNumber(optData.pain, fl, { decimals: 0, currency: "USD" })}</b>
              </span>
            )}
            {optData?.flip != null && (
              <span>
                Gamma Flip <b>{formatNumber(optData.flip, fl, { decimals: 0, currency: "USD" })}</b>
              </span>
            )}
            {optData?.pcRatio != null && (
              <span>
                Put/Call <b>{optData.pcRatio.toFixed(2)}</b>
              </span>
            )}
          </div>
        </div>

        {optData ? (
          <div className="cl-opt-chart">
            {optData.strikes.map(([strike, calls, puts]) => {
              const callH = (calls / optData.maxBar) * 100;
              const putH = (puts / optData.maxBar) * 100;
              const isPain = optData.pain != null && Math.abs(strike - optData.pain) < 500;
              return (
                <div
                  key={strike}
                  className={`cl-opt-col${isPain ? " is-pain" : ""}`}
                  title={`Strike $${strike.toLocaleString()} · Calls ${formatNumber(calls, fl, { compact: true, currency: "USD", decimals: 1 })} · Puts ${formatNumber(puts, fl, { compact: true, currency: "USD", decimals: 1 })}`}
                >
                  <div className="cl-opt-bars">
                    <i className="is-call" style={{ height: `${Math.max(2, callH)}%` }} />
                    <i className="is-put" style={{ height: `${Math.max(2, putH)}%` }} />
                  </div>
                  <span className="cl-opt-strike">
                    {strike >= 1000 ? `${Math.round(strike / 1000)}k` : strike}
                  </span>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="cl-empty-note">
            Muralhas de opções Deribit disponíveis em activos com mercado de opções líquido (BTC / ETH).
          </p>
        )}
      </div>
    </div>
  );
}
