"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { AssetQuote } from "@/lib/types";
import { formatNumber, formatPct } from "@/lib/format";
import { useMotion } from "@/lib/motion/useMotion";
import styles from "./CompareTrend.module.css";

const colors = ["var(--accent)", "var(--warn)", "var(--up)"];
const dashes = [undefined, "9 5", "2 5"];

export function CompareTrend({ assets }: { assets: AssetQuote[] }) {
  const t = useTranslations("market");
  const locale = useLocale() === "pt" ? "pt" : "en";
  const motion = useMotion();
  const [sample, setSample] = useState<number | null>(null);
  const series = assets.slice(0, 3).flatMap((asset, index) => {
    const prices = asset.sparkline7d;
    if (!prices || prices.length !== 168 || !prices.every(p => Number.isFinite(p) && p > 0)) return [];
    const values = prices.map(p => (p / prices[0] - 1) * 100);
    if (!values.every(Number.isFinite)) return [];
    return [{ asset, index, values }];
  });
  const active = sample ?? 167;
  const offset = formatNumber(active - 167, locale, {decimals:0}) + " h";
  if (series.length < 2) return <section className={styles.panel}><h3>{t("trendTitle")}</h3><p className={styles.missing}>{t("trendMissing")}</p></section>;
  const all = series.flatMap(s => s.values);
  let min = Math.min(0, ...all);
  let max = Math.max(0, ...all);
  if (min === max) { min = -1; max = 1; }
  const pad = (max - min) * .08;
  min -= pad;
  max += pad;
  const y = (v: number) => 140 - (v - min) / (max - min) * 140;
  const pct = (v: number) => formatPct(v, 2, locale);
  const axis = (v: number) => formatPct(v,1,locale,false);
  return (
    <section className={styles.panel} data-subdued={motion.subdued}>
      <h3>{t("trendTitle")}</h3>
      <div className={styles.legend}>
        {series.map(s => <div key={s.asset.id} className={styles.item} style={{ color: colors[s.index] }}>
          <svg width="23" height="8" aria-hidden="true"><line x1="0" x2="23" y1="4" y2="4" stroke="currentColor" strokeWidth="2" strokeDasharray={dashes[s.index]} /></svg>
          <strong>{s.asset.symbol.toUpperCase()}</strong><span>{pct(s.values[active])}</span>
        </div>)}
      </div>
      <div className={styles.chart}>
        <div className={styles.axis} aria-hidden="true"><span>{axis(max)}</span><span>{axis(min)}</span></div>
        <div className={styles.plot} tabIndex={0} role="slider" aria-label={t("trendSample")} aria-valuemin={0} aria-valuemax={167} aria-valuenow={active}
          aria-valuetext={offset + " · " + series.map(s => s.asset.symbol + " " + pct(s.values[active])).join(", ")}
          onPointerMove={e => { const r = e.currentTarget.getBoundingClientRect(); setSample(Math.max(0, Math.min(167, Math.round((e.clientX - r.left) / r.width * 167)))); }}
          onPointerDown={e => { if (e.pointerType === "touch") e.currentTarget.setPointerCapture(e.pointerId); const r = e.currentTarget.getBoundingClientRect(); setSample(Math.max(0, Math.min(167, Math.round((e.clientX - r.left) / r.width * 167)))); }}
          onPointerLeave={e => { if(e.pointerType==="mouse") setSample(null); }} onBlur={() => setSample(null)}
          onKeyDown={e => { if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) { e.preventDefault(); setSample(e.key === "Home" ? 0 : e.key === "End" ? 167 : Math.max(0, Math.min(167, active + (e.key === "ArrowLeft" ? -1 : 1)))); } }}>
          <svg viewBox="0 0 1000 140" preserveAspectRatio="none" aria-hidden="true">
            <line x1="0" x2="1000" y1={y(0)} y2={y(0)} className={styles.zero} vectorEffect="non-scaling-stroke" />
            {series.map(s => <polyline key={s.asset.id} points={s.values.map((v, i) => `${i / 167 * 1000},${y(v)}`).join(" ")} fill="none" stroke={colors[s.index]} strokeWidth="2" strokeDasharray={dashes[s.index]} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />)}
            {sample !== null && <line x1={active / 167 * 1000} x2={active / 167 * 1000} y1="0" y2="140" className={styles.cursor} vectorEffect="non-scaling-stroke" />}
          </svg>
        </div>
      </div>
      <div className={styles.footer}><span>{t("trendStart")}</span><b>{sample !== null && offset}</b><span>{t("trendEnd")}</span></div>
      <p className={styles.hint}>{series.length < assets.length && t("trendPartial")+" "}{t("trendKeys")}</p>
    </section>
  );
}
