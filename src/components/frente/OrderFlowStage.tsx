"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { formatNumber, formatPct, type FormatLocale } from "@/lib/format";
import { useMotion } from "@/lib/motion/useMotion";
import type { LqBattleState } from "@/lib/hooks/useLiquidateBattle";
import type { FrenteCoin } from "@/lib/frente/coins";

type WinKey = "1" | "5" | "15" | "30" | "60";
const WINS: WinKey[] = ["1", "5", "15", "30", "60"];

function labelWin(k: WinKey) {
  return k === "60" ? "1H" : `${k}M`;
}

type Orb = {
  sx: number;
  sy: number;
  tx: number;
  ty: number;
  t: number;
  speed: number;
  r: number;
  col: string;
  label?: string;
};

type ImpactWave = { x: number; y: number; r: number; maxR: number; life: number; max: number; col: string };

/**
 * CLAREZA REACTOR DE FLUXO & VOLUME (60fps) — 100% original.
 * - Núcleo Central de Pressão ao vivo: anel orbital dinâmico de domínio (Compradores vs Vendedores)
 *   que inclina, pulsa e reage a cada rajada de volume real.
 * - Emissores laterais por Exchange (Vendas à esquerda em carmesim · Compras à direita em esmeralda)
 *   a disparar orbes cinéticas proporcionais ao volume real de cada exchange + orbes etiquetadas
 *   de baleias ($100K+) que geram ondas de impacto no núcleo!
 * - Faixa inferior sincronizada 60fps: Histograma de Volume Taker + curva CVD luminosa.
 */
export function OrderFlowStage({
  coin,
  battle,
  livePrice,
  flowSrc,
}: {
  coin: FrenteCoin;
  battle: LqBattleState;
  livePrice: number | null;
  /** Bolsa única de onde vêm os negócios ao segundo; sem valor = agregado. */
  flowSrc?: string;
}) {
  const locale = useLocale();
  const fl: FormatLocale = locale === "pt" ? "pt" : "en";
  const motion = useMotion();
  const [win, setWin] = useState<WinKey>("5");

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const orbsRef = useRef<Orb[]>([]);
  const wavesRef = useRef<ImpactWave[]>([]);
  const lastFrameAtRef = useRef(0);
  const recoilRef = useRef({ dx: 0, dy: 0 });

  const venues = useMemo(() => {
    const entries = Object.entries(battle.vflow).map(([name, entry]) => {
      const pair = entry[win] ?? entry["5"] ?? entry["1"] ?? [0, 0];
      const buy = pair[0] || 0;
      const sell = pair[1] || 0;
      return { name, kind: entry.k ?? "perp", buy, sell, net: buy - sell, total: buy + sell };
    });
    return entries
      .filter((v) => v.total > 0)
      .sort((a, b) => b.total - a.total)
      .slice(0, 7);
  }, [battle.vflow, win]);

  const totals = useMemo(() => {
    let buy = 0;
    let sell = 0;
    for (const v of venues) {
      buy += v.buy;
      sell += v.sell;
    }
    const wFrame = battle.flowWindows[win === "1" ? "5" : win];
    return {
      buy,
      sell,
      total: buy + sell,
      net: buy - sell,
      sb: wFrame?.sb ?? 0,
      ss: wFrame?.ss ?? 0,
    };
  }, [venues, battle.flowWindows, win]);

  const whalePrints = useMemo(
    () =>
      battle.flowFrames
        .flatMap((f) => f.big.map((b) => ({ ...b, at: f.at })))
        .sort((a, b) => b.at - a.at)
        .slice(0, 22),
    [battle.flowFrames],
  );

  const maxWhale = useMemo(
    () => Math.max(...whalePrints.map((w) => w.usd), 100_000),
    [whalePrints],
  );

  const deltaSeries = useMemo(() => {
    const frames = battle.flowFrames.slice(-72);
    return frames.reduce<{ buy: number; sell: number; d: number; cum: number }[]>((acc, f) => {
      const d = f.b - f.s;
      const prev = acc.length ? acc[acc.length - 1].cum : 0;
      acc.push({ buy: f.b, sell: f.s, d, cum: prev + d });
      return acc;
    }, []);
  }, [battle.flowFrames]);

  const dataRef = useRef({ venues, totals, livePrice, deltaSeries, flowFrames: battle.flowFrames });
  useEffect(() => {
    dataRef.current = { venues, totals, livePrice, deltaSeries, flowFrames: battle.flowFrames };
  }, [venues, totals, livePrice, deltaSeries, battle.flowFrames]);

  useEffect(() => {
    const cv = canvasRef.current;
    const wrap = wrapRef.current;
    if (!cv || !wrap) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;

    const readTheme = () => {
      const light = document.documentElement.getAttribute("data-theme") === "light";
      return light
        ? {
            bg: "#fbfaf7",
            card: "#ffffff",
            border: "#cbd5e1",
            ink: "#0f172a",
            muted: "#475569",
            faint: "#64748b",
            up: "#047857",
            down: "#be123c",
          }
        : {
            bg: "#0b0e13",
            card: "#11161f",
            border: "#232b38",
            ink: "#f1f5f9",
            muted: "#8b95a5",
            faint: "#556072",
            up: "#10d98e",
            down: "#f43f5e",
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
      w = Math.max(300, r.width);
      h = Math.max(260, r.height);
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      cv.style.width = `${w}px`;
      cv.style.height = `${h}px`;
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

    let raf = 0;
    let last = 0;
    let emitAcc = 0;

    const draw = (ms: number, dt: number) => {
      const { venues: vs, totals: tot, livePrice: pxVal, deltaSeries: ds, flowFrames: ffs } =
        dataRef.current;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = C.bg;
      ctx.fillRect(0, 0, w, h);

      const reactorH = Math.round(h * 0.72);
      const cx = w * 0.5 + recoilRef.current.dx;
      const cy = reactorH * 0.5 + recoilRef.current.dy;
      recoilRef.current.dx *= Math.pow(0.02, dt);
      recoilRef.current.dy *= Math.pow(0.02, dt);

      const buyPct = tot.total > 0 ? tot.buy / tot.total : 0.5;
      const maxVenueSide = Math.max(...vs.map((v) => Math.max(v.buy, v.sell)), 1);
      const count = Math.max(1, vs.length);
      const leftX = 128;
      const rightX = w - 128;

      // 1. Orbes de baleias reais ($100K+) a partir dos frames live
      if (!motion.subdued && ffs.length) {
        for (const f of ffs) {
          if (f.at <= lastFrameAtRef.current) continue;
          lastFrameAtRef.current = f.at;
          for (const big of f.big) {
            if (orbsRef.current.length >= 90) break;
            const isBuy = big.side === "buy";
            const idx = Math.max(
              0,
              vs.findIndex((v) => big.venue && v.name.toLowerCase().includes(big.venue.toLowerCase())),
            );
            const sy = 34 + ((idx + 0.5) / count) * (reactorH - 68);
            orbsRef.current.push({
              sx: isBuy ? rightX : leftX,
              sy,
              tx: cx,
              ty: cy,
              t: 0,
              speed: 1.05,
              r: 4.5 + Math.min(4, Math.log10(Math.max(big.usd, 100_000)) - 4),
              col: isBuy ? C.up : C.down,
              label: formatNumber(big.usd, fl, { compact: true, currency: "USD", decimals: 0 }),
            });
          }
        }
      }

      // 2. Emissão contínua proporcional ao volume de cada exchange (efeito reactor vivo)
      emitAcc += dt;
      if (!motion.subdued && emitAcc > 0.14 && vs.length && orbsRef.current.length < 85) {
        emitAcc = 0;
        const pick = vs[Math.floor(Math.random() * vs.length)];
        const idx = vs.indexOf(pick);
        const sy = 34 + ((idx + 0.5) / count) * (reactorH - 68);
        if (pick.sell > 0) {
          orbsRef.current.push({
            sx: leftX,
            sy,
            tx: cx,
            ty: cy,
            t: 0,
            speed: 0.72 + (pick.sell / maxVenueSide) * 0.75,
            r: 1.8 + (pick.sell / maxVenueSide) * 2.8,
            col: C.down,
          });
        }
        if (pick.buy > 0) {
          orbsRef.current.push({
            sx: rightX,
            sy,
            tx: cx,
            ty: cy,
            t: 0,
            speed: 0.72 + (pick.buy / maxVenueSide) * 0.75,
            r: 1.8 + (pick.buy / maxVenueSide) * 2.8,
            col: C.up,
          });
        }
      }

      // 3. Canais de energia das exchanges (Vendas à esquerda · Compras à direita)
      ctx.font = "600 9.5px 'IBM Plex Sans', sans-serif";
      ctx.fillStyle = C.faint;
      ctx.textAlign = "left";
      ctx.fillText("PRESSÃO VENDEDORA", 16, 18);
      ctx.textAlign = "right";
      ctx.fillText("PRESSÃO COMPRADORA", w - 16, 18);

      vs.forEach((v, i) => {
        const yPos = 34 + ((i + 0.5) / count) * (reactorH - 68);
        const sellN = v.sell / maxVenueSide;
        const buyN = v.buy / maxVenueSide;
        const shortName = v.name.replace(/Binance Spot/i, "Bin Spot").slice(0, 11);

        // Canal esquerdo (Vendas -> Núcleo)
        ctx.strokeStyle = C.down;
        ctx.globalAlpha = 0.14 + sellN * 0.34;
        ctx.lineWidth = 1 + sellN * 3.5;
        ctx.beginPath();
        ctx.moveTo(leftX, yPos);
        ctx.quadraticCurveTo((leftX + cx) * 0.52, yPos, cx, cy);
        ctx.stroke();

        // Canal direito (Compras -> Núcleo)
        ctx.strokeStyle = C.up;
        ctx.globalAlpha = 0.14 + buyN * 0.34;
        ctx.lineWidth = 1 + buyN * 3.5;
        ctx.beginPath();
        ctx.moveTo(rightX, yPos);
        ctx.quadraticCurveTo((rightX + cx) * 0.52, yPos, cx, cy);
        ctx.stroke();
        ctx.globalAlpha = 1;

        // Etiquetas & volumes de cada exchange
        ctx.font = "500 10px 'IBM Plex Sans', sans-serif";
        ctx.textBaseline = "middle";
        ctx.textAlign = "left";
        ctx.fillStyle = C.muted;
        ctx.fillText(shortName, 16, yPos);
        ctx.font = "600 9.5px 'Martian Mono', monospace";
        ctx.textAlign = "right";
        ctx.fillStyle = C.down;
        ctx.fillText(
          formatNumber(v.sell, fl, { compact: true, currency: "USD", decimals: 1 }),
          leftX - 8,
          yPos,
        );

        ctx.font = "500 10px 'IBM Plex Sans', sans-serif";
        ctx.textAlign = "right";
        ctx.fillStyle = C.muted;
        ctx.fillText(shortName, w - 16, yPos);
        ctx.font = "600 9.5px 'Martian Mono', monospace";
        ctx.textAlign = "left";
        ctx.fillStyle = C.up;
        ctx.fillText(
          formatNumber(v.buy, fl, { compact: true, currency: "USD", decimals: 1 }),
          rightX + 8,
          yPos,
        );
      });

      // 4. Orbes em voo + ondas de impacto ao atingir o núcleo
      const remainingOrbs: Orb[] = [];
      for (const o of orbsRef.current) {
        o.t += o.speed * dt;
        if (o.t >= 1) {
          wavesRef.current.push({
            x: cx,
            y: cy,
            r: 46,
            maxR: o.label ? 92 : 66,
            life: o.label ? 0.65 : 0.38,
            max: o.label ? 0.65 : 0.38,
            col: o.col,
          });
          if (o.label) {
            recoilRef.current.dx += (o.sx < cx ? 1 : -1) * 4.5;
          }
          continue;
        }
        const inv = 1 - o.t;
        const cpx = (o.sx + o.tx) * 0.52;
        const ox = inv * inv * o.sx + 2 * inv * o.t * cpx + o.t * o.t * o.tx;
        const oy = inv * inv * o.sy + 2 * inv * o.t * o.sy + o.t * o.t * o.ty;
        ctx.fillStyle = o.col;
        ctx.globalAlpha = 0.85;
        ctx.beginPath();
        ctx.arc(ox, oy, o.r, 0, Math.PI * 2);
        ctx.fill();
        if (o.label) {
          ctx.font = "700 9px 'Martian Mono', monospace";
          ctx.textAlign = "center";
          ctx.fillText(o.label, ox, oy - o.r - 6);
        }
        remainingOrbs.push(o);
      }
      ctx.globalAlpha = 1;
      orbsRef.current = remainingOrbs;

      // Ondas de impacto à volta do núcleo
      wavesRef.current = wavesRef.current.filter((wv) => {
        wv.life -= dt;
        if (wv.life <= 0) return false;
        const q = 1 - wv.life / wv.max;
        const rad = wv.r + (wv.maxR - wv.r) * (1 - Math.pow(1 - q, 3));
        ctx.strokeStyle = wv.col;
        ctx.globalAlpha = 0.45 * (wv.life / wv.max);
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(wv.x, wv.y, rad, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
        return true;
      });

      // 5. Núcleo Central de Pressão Orbital
      const coreR = Math.min(54, reactorH * 0.23);
      const pulse = motion.subdued ? 1 : 0.96 + 0.04 * Math.sin(ms * 0.005);
      const domCol = buyPct >= 0.5 ? C.up : C.down;

      const glow = ctx.createRadialGradient(cx, cy, coreR * 0.4, cx, cy, coreR * 1.9);
      glow.addColorStop(0, domCol === C.up ? "rgba(16,217,142,0.18)" : "rgba(244,63,94,0.18)");
      glow.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, coreR * 1.9, 0, Math.PI * 2);
      ctx.fill();

      // Círculo interior
      ctx.fillStyle = C.card;
      ctx.beginPath();
      ctx.arc(cx, cy, coreR * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = C.border;
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Arco orbital de domínio (Esmeralda compras à direita · Carmesim vendas à esquerda)
      const startA = -Math.PI / 2;
      const buySpan = buyPct * Math.PI * 2;
      ctx.lineWidth = 5;
      ctx.lineCap = "round";
      ctx.strokeStyle = C.up;
      ctx.beginPath();
      ctx.arc(cx, cy, coreR + 6, startA, startA + buySpan - 0.06);
      ctx.stroke();

      ctx.strokeStyle = C.down;
      ctx.beginPath();
      ctx.arc(cx, cy, coreR + 6, startA + buySpan + 0.06, startA + Math.PI * 2 - 0.06);
      ctx.stroke();
      ctx.lineCap = "butt";

      // Texto central: % domínio + preço vivo
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "700 17px 'Sora', sans-serif";
      ctx.fillStyle = domCol;
      ctx.fillText(formatPct(Math.round(Math.max(buyPct, 1 - buyPct) * 100), 0, fl, false), cx, cy - 8);
      ctx.font = "600 9.5px 'Martian Mono', monospace";
      ctx.fillStyle = C.ink;
      ctx.fillText(
        pxVal != null
          ? formatNumber(pxVal, fl, { decimals: pxVal >= 1000 ? 0 : 2, currency: "USD" })
          : "—",
        cx,
        cy + 10,
      );
      ctx.font = "500 8.5px 'IBM Plex Sans', sans-serif";
      ctx.fillStyle = C.muted;
      ctx.fillText(buyPct >= 0.5 ? "COMPRADORES" : "VENDEDORES", cx, cy + 24);

      // 6. Faixa inferior 60fps: Volume Taker + CVD
      const subY = reactorH + 4;
      const subH = h - subY - 8;
      ctx.strokeStyle = C.border;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, reactorH);
      ctx.lineTo(w, reactorH);
      ctx.stroke();

      if (subH > 36 && ds.length > 2) {
        const padL = 16;
        const padR = 16;
        const pw2 = w - padL - padR;
        const midY = subY + subH * 0.55;

        ctx.font = "600 9px 'IBM Plex Sans', sans-serif";
        ctx.fillStyle = C.faint;
        ctx.textAlign = "left";
        ctx.fillText(flowSrc ? `VOLUME TAKER & CVD · ${flowSrc.toUpperCase()}` : "VOLUME TAKER & CVD AO VIVO", padL, subY + 10);

        const maxD = Math.max(...ds.map((x) => Math.abs(x.d)), 1);
        const bw2 = pw2 / ds.length;
        ds.forEach((pt, idx) => {
          const bh = (Math.abs(pt.d) / maxD) * (subH * 0.36);
          ctx.fillStyle = pt.d >= 0 ? C.up : C.down;
          ctx.globalAlpha = 0.68;
          ctx.fillRect(
            padL + idx * bw2,
            pt.d >= 0 ? midY - bh : midY,
            Math.max(2, bw2 - 1.5),
            bh,
          );
        });
        ctx.globalAlpha = 1;

        const minC = Math.min(...ds.map((x) => x.cum));
        const maxC = Math.max(...ds.map((x) => x.cum));
        const spanC = Math.max(1, maxC - minC);
        ctx.beginPath();
        ds.forEach((pt, idx) => {
          const x2 = padL + (idx / (ds.length - 1)) * pw2;
          const y2 = subY + subH - 6 - ((pt.cum - minC) / spanC) * (subH - 22);
          if (idx === 0) ctx.moveTo(x2, y2);
          else ctx.lineTo(x2, y2);
        });
        ctx.strokeStyle = C.ink;
        ctx.lineWidth = 1.7;
        ctx.stroke();
      }
    };

    const loop = (ms: number) => {
      const dt = Math.min((ms - (last || ms)) / 1000, 0.05);
      last = ms;
      draw(ms, dt);
      if (!motion.subdued) raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    const timer = motion.subdued ? setInterval(() => draw(performance.now(), 0.016), 1200) : null;

    return () => {
      cancelAnimationFrame(raf);
      if (timer) clearInterval(timer);
      ro.disconnect();
      obs.disconnect();
    };
  }, [fl, motion.subdued, flowSrc]);

  const buyPct = totals.total > 0 ? (totals.buy / totals.total) * 100 : 50;
  const spotBuyPct = totals.sb + totals.ss > 0 ? (totals.sb / (totals.sb + totals.ss)) * 100 : 50;

  return (
    <div className="cl-flow-stage" data-testid="orderflow-stage">
      {/* Barra superior de telemetria Order Flow */}
      <div className="cl-card cl-flow-hero">
        <div className="cl-flow-hero-top">
          <div>
            <div className="cl-flow-hero-pct">
              <strong className={buyPct >= 50 ? "is-up" : "is-down"}>
                {buyPct >= 50
                  ? `${formatPct(buyPct, 0, fl, false)} compradores`
                  : `${formatPct(100 - buyPct, 0, fl, false)} vendedores`}
              </strong>
              <span className={totals.net >= 0 ? "is-up" : "is-down"}>
                {totals.net >= 0 ? "+" : "-"}
                {formatNumber(Math.abs(totals.net), fl, {
                  compact: true,
                  currency: "USD",
                  decimals: 1,
                })}
              </span>
            </div>
            <div className="cl-flow-hero-sub">
              <span>
                Volume ({labelWin(win)}):{" "}
                <b>{formatNumber(totals.total, fl, { compact: true, currency: "USD", decimals: 1 })}</b>
              </span>
              <span>
                Spot: <b>{formatPct(spotBuyPct, 0, fl, false)} compra</b>
              </span>
              <span>
                Prémio Coinbase:{" "}
                <b className={battle.premium != null && battle.premium >= 0 ? "is-up" : "is-down"}>
                  {battle.premium != null
                    ? formatPct(battle.premium * 100, 3, fl)
                    : "—"}
                </b>
              </span>
            </div>
          </div>
          <div className="cl-seg" role="group" aria-label="Janela de fluxo">
            {WINS.map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setWin(k)}
                className={win === k ? "is-active" : ""}
              >
                {labelWin(k)}
              </button>
            ))}
          </div>
        </div>
        <div className="cl-dom-track">
          <div className="is-up" style={{ width: `${buyPct}%` }} />
          <div className="is-down" style={{ width: `${100 - buyPct}%` }} />
        </div>
      </div>

      {/* Reactor Cinético 60fps + Fita de Grandes Ordens ($100K+) */}
      <div className="cl-flow-body">
        <div ref={wrapRef} className="cl-card relative min-h-[340px]">
          <canvas ref={canvasRef} className="block" />
        </div>

        <aside className="cl-card cl-prints-card">
          <div className="cl-card-bar">
            <h3>Grandes Ordens · {coin}</h3>
            <span>$100K+</span>
          </div>
          <ol className="cl-prints-list">
            {whalePrints.map((tr, i) => {
              const barPct = Math.min(100, (tr.usd / maxWhale) * 100);
              return (
                <li
                  key={`${tr.at}-${tr.usd}-${i}`}
                  className={tr.side === "buy" ? "is-up" : "is-down"}
                >
                  <i className="cl-print-bg" style={{ width: `${barPct}%` }} aria-hidden="true" />
                  <span className="cl-print-side">{tr.side === "buy" ? "Compra" : "Venda"}</span>
                  <strong>
                    {formatNumber(tr.usd, fl, { compact: true, currency: "USD", decimals: 1 })}
                  </strong>
                  <em>{tr.venue ?? "—"}</em>
                </li>
              );
            })}
            {!whalePrints.length && (
              <li className="cl-empty-note">À escuta de ordens institucionais ($100K+)…</li>
            )}
          </ol>
        </aside>
      </div>
    </div>
  );
}
