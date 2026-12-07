"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { formatNumber, type FormatLocale } from "@/lib/format";
import { FRENTE_COINS, type FrenteCoin } from "@/lib/frente/coins";
import type { FrentePerpSeed } from "@/lib/frente/seeds";

function MiniSpark({ data, up }: { data?: number[]; up: boolean }) {
  if (!data || data.length < 3) return null;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const span = Math.max(1e-9, max - min);
  const w = 52;
  const h = 18;
  const pts = data
    .map((v, i) => {
      const x = (i / (data.length - 1)) * w;
      const y = h - 2 - ((v - min) / span) * (h - 4);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="cl-mini-spark" aria-hidden="true">
      <polyline
        points={pts}
        fill="none"
        stroke={up ? "var(--wz-up)" : "var(--wz-down)"}
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Fita de 5 activos vivos em simultâneo (BTC · ETH · HYPE · SOL · XMR)
 * com sparkline 7d e micro-flash direccional em cada tick de preço.
 */
export function AssetRibbon({
  activeCoin,
  onSelect,
  seeds,
  livePrices,
  activeLivePrice,
}: {
  activeCoin: FrenteCoin;
  onSelect: (c: FrenteCoin) => void;
  seeds: Record<FrenteCoin, FrentePerpSeed>;
  livePrices: Partial<Record<FrenteCoin, number>>;
  activeLivePrice: number | null;
}) {
  const locale = useLocale();
  const fl: FormatLocale = locale === "pt" ? "pt" : "en";

  const prevRef = useRef<Partial<Record<FrenteCoin, number>>>({});
  const [flash, setFlash] = useState<Partial<Record<FrenteCoin, "up" | "down">>>({});
  // no máximo um realce por moeda por segundo; o regresso à cor nunca é cancelado
  const lastFlashRef = useRef<Partial<Record<FrenteCoin, number>>>({});
  const timersRef = useRef<Partial<Record<FrenteCoin, ReturnType<typeof setTimeout>>>>({});
  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const id of Object.values(timers)) if (id) clearTimeout(id);
    };
  }, []);

  useEffect(() => {
    const changed: Partial<Record<FrenteCoin, "up" | "down">> = {};
    let hasChange = false;
    const at = performance.now();
    for (const c of FRENTE_COINS) {
      const cur = c === activeCoin ? (activeLivePrice ?? livePrices[c]) : livePrices[c];
      const prev = prevRef.current[c];
      if (cur != null) {
        if (prev != null && cur !== prev && at - (lastFlashRef.current[c] ?? 0) >= 1000) {
          changed[c] = cur > prev ? "up" : "down";
          lastFlashRef.current[c] = at;
          hasChange = true;
        }
        prevRef.current[c] = cur;
      }
    }
    if (!hasChange) return;
    const raf = requestAnimationFrame(() => setFlash((f) => ({ ...f, ...changed })));
    for (const k of Object.keys(changed) as FrenteCoin[]) {
      const old = timersRef.current[k];
      if (old) clearTimeout(old);
      timersRef.current[k] = setTimeout(() => {
        setFlash((f) => {
          const next = { ...f };
          delete next[k];
          return next;
        });
      }, 450);
    }
    return () => cancelAnimationFrame(raf);
  }, [activeCoin, activeLivePrice, livePrices]);

  return (
    <div className="cl-ribbon" role="tablist" aria-label="Activos em direto">
      {FRENTE_COINS.map((c) => {
        const active = c === activeCoin;
        const seed = seeds[c];
        const px = active
          ? (activeLivePrice ?? livePrices[c] ?? seed.price)
          : (livePrices[c] ?? seed.price);
        const chg = seed.change24h;
        const up = chg != null && chg >= 0;
        const decimals = px != null && px >= 1000 ? 0 : px != null && px >= 10 ? 2 : 3;
        const dir = flash[c];

        return (
          <button
            key={c}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onSelect(c)}
            className={`cl-asset-pill${active ? " is-active" : ""}`}
          >
            <div className="cl-asset-top">
              <span className="cl-asset-sym">
                {active && <i className="cl-live-dot" aria-hidden="true" />}
                {c}
              </span>
              {chg != null && (
                <span className={`cl-asset-chg ${up ? "is-up" : "is-down"}`}>
                  {up ? "+" : ""}
                  {formatNumber(chg, fl, { decimals: 1 })}%
                </span>
              )}
            </div>
            <div className="cl-asset-bottom">
              <strong
                className={`cl-asset-px${dir === "up" ? " is-tick-up" : dir === "down" ? " is-tick-down" : ""}`}
              >
                {px != null ? formatNumber(px, fl, { decimals, currency: "USD" }) : "—"}
              </strong>
              <MiniSpark data={seed.sparkline7d} up={up} />
            </div>
          </button>
        );
      })}
    </div>
  );
}
