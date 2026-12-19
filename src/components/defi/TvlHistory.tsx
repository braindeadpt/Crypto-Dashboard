"use client";

import { useId, useMemo, useRef, useState, useEffect } from "react";
import { formatNumber, formatPct, deltaClass } from "@/lib/format";
import { useLocale, useTranslations } from "next-intl";
import { useMotion } from "@/lib/motion/useMotion";
import type { SeriesPoint } from "@/lib/stats";
import styles from "./TvlHistory.module.css";

const DAY = 86400000;
export function TvlHistory({ points, updatedAt }: { points: SeriesPoint[]; updatedAt: string | null }) {
  const locale = useLocale() === "pt" ? "pt" : "en";
  const t = useTranslations("defi");
  const motion = useMotion();
  const id = useId().replace(/:/g, "");
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(460);
  const [range, setRange] = useState<30 | 90>(30);
  const [active, setActive] = useState<number | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const data = useMemo(() => {
    const days = new Map<number, number>();
    for (const p of points) {
      const t = Math.floor(Date.parse(p.t) / DAY);
      if (Number.isFinite(t) && Number.isFinite(p.v)) days.set(t, p.v);
    }
    const all = [...days].sort((a,b) => a[0]-b[0]);
    const end = all.at(-1)?.[0];
    return end === undefined ? [] : all.filter(([d]) => d >= end - range + 1);
  }, [points, range]);
  const date = (d: number) => new Intl.DateTimeFormat(locale === "pt" ? "pt-PT" : "en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(d * DAY));
  const money = (v: number) => formatNumber(v, locale, {compact:true,currency:"USD",decimals:2});
  const first = data[0]?.[0] ?? 0;
  const last = data.at(-1)?.[0] ?? first;
  const low = Math.min(...data.map(p => p[1]));
  const high = Math.max(...data.map(p => p[1]));
  const span = high - low || Math.abs(high) * .02 || 1;
  const w = Math.max(width, 1);
  const plotRight = w > 440 ? w - 98 : w;
  const x = (d: number) => 5 + (d-first) / (last-first || 1) * (plotRight-10);
  const y = (v: number) => 9 + (high-v + span*.1) / (span*1.2) * 92;
  const segments: typeof data[] = [];
  data.forEach((p, i) => {
    if (!i || p[0] - data[i-1]![0] > 1) segments.push([]);
    segments[segments.length-1]!.push(p);
  });
  const selected = active === null ? data.length-1 : Math.min(active, data.length-1);
  const current = data[selected];
  const change = current && data[0][1] > 0 && selected > 0 ? (current[1] / data[0][1] - 1) * 100 : null;
  const delayed = updatedAt && Date.parse(updatedAt) / DAY - last > 2;
  function inspect(clientX: number) {
    if (!ref.current || !data.length) return;
    const px = clientX - ref.current.getBoundingClientRect().left;
    let best = 0;
    data.forEach((p,i) => { if (Math.abs(x(p[0])-px) < Math.abs(x(data[best]![0])-px)) best = i; });
    setActive(best);
  }
  return <section className={styles.history} aria-label={t("tvlHistory")}>
    <div className={styles.header}>
      <div className={styles.readout}>
        {current ? <><span>{date(current[0])}</span><strong>{money(current[1])}</strong>
          {change != null && <span className={deltaClass(change)}>{formatPct(change,1,locale)} {t("historyChange", {date:date(first)})}</span>}
          {delayed && <span className="text-warn">{t("late")}</span>}</> : <span>{t("historyMissing")}</span>}
      </div>
      <div className={styles.ranges} role="group" aria-label={t("range")}>
        {([30, 90] as const).map(r => <button key={r} type="button" aria-pressed={range === r} onClick={() => {setRange(r); setActive(null);}}>{r}d</button>)}
      </div>
    </div>
    <div ref={ref} className={styles.plot} tabIndex={data.length ? 0 : undefined}
      role="slider" aria-label={t("historyKeys")} aria-valuemin={0} aria-valuemax={Math.max(0,data.length-1)}
      aria-valuenow={Math.max(0,selected)} aria-valuetext={current ? date(current[0]) + " · " + money(current[1]) : t("historyMissing")}
      onPointerMove={e => inspect(e.clientX)}
      onPointerDown={e => { inspect(e.clientX); if (e.pointerType === "touch") e.currentTarget.setPointerCapture(e.pointerId); }}
      onPointerLeave={e => { if (e.pointerType === "mouse") setActive(null); }}
      onKeyDown={e => {
        if (e.key === "ArrowLeft" || e.key === "ArrowRight" || e.key === "Home" || e.key === "End") {
          e.preventDefault();
          setActive(e.key === "Home" ? 0 : e.key === "End" ? data.length-1 : Math.max(0, Math.min(data.length-1, selected + (e.key === "ArrowLeft" ? -1 : 1))));
        }
      }} onBlur={() => setActive(null)}>
      <svg width="100%" height="124" viewBox={`0 0 ${w} 124`} aria-hidden="true">
        <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1"><stop stopColor="var(--accent)" stopOpacity=".24"/><stop offset="1" stopColor="var(--accent)" stopOpacity="0"/></linearGradient></defs>
        {[15, 44, 73, 102].map(v => <line key={v} x1="0" x2={plotRight} y1={v} y2={v} className={styles.grid}/>)}
        {w > 440 && data.length > 1 && high > low && [high, low].map(value =>
          <text key={value} x={w - 2} y={y(value) + 4} textAnchor="end" className={styles.tick}>{money(value)}</text>
        )}
        <g key={range} className={motion.subdued ? undefined : styles.enter}>
        {segments.map((seg, index) => {
          const start = seg[0]!;
          const end = seg.at(-1)!;
          let path = `M ${x(start[0])} ${y(start[1])}`;
          for (let i=1;i<seg.length;i++) {
            const b = seg[i]!;
            path += ` L ${x(b[0])} ${y(b[1])}`;
          }
          return <g key={index}>
            {seg.length > 1 ? <><path d={`${path} L ${x(end[0])} 103 L ${x(start[0])} 103 Z`} fill={`url(#${id})`}/><path d={path} fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></> :
              <circle cx={x(start[0])} cy={y(start[1])} r="2" fill="var(--accent)"/>}
          </g>;
        })}
        </g>
        {current && <><line x1={x(current[0])} x2={x(current[0])} y1="8" y2="103" className={styles.cursor}/><circle cx={x(current[0])} cy={y(current[1])} r="4" fill="var(--bg)" stroke="var(--accent)" strokeWidth="2"/></>}
        {data.length > 0 && Array.from({length: Math.min(last-first+1, w < 360 ? 3 : 4)}, (_,i) => i).map((i,_,arr) => {
          const d = Math.round(first + (last-first)*i/Math.max(1,arr.length-1));
          return <text key={i} x={i === 0 ? 2 : i === arr.length-1 ? plotRight-2 : x(d)} y="119" textAnchor={i === 0 ? "start" : i === arr.length-1 ? "end" : "middle"} className={styles.tick}>{date(d)}</text>;
        })}
      </svg>
    </div>
  </section>;
}
