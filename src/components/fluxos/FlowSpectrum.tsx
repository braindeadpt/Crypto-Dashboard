"use client";

import { useTranslations } from "next-intl";
import { flowWindow } from "@/lib/data/flowDays";
import { useMotion } from "@/lib/motion/useMotion";
import type { SeriesPoint } from "@/lib/stats";

export function FlowSpectrum({ points, end, index, onSelect, label, primary, date, latest }: {
  points: SeriesPoint[]; end: string; index: number | null; onSelect: (day: number) => void;
  label: string; primary: boolean; date: string | null; latest?: string;
}) {
  const t = useTranslations("fluxos");
  const motion = useMotion();
  const values = flowWindow(points, end);
  const peak = Math.max(...values.map((v) => Math.abs(v ?? 0))) || 1;
  const days = values.map((_, i) => new Date(Date.parse(end) - (29 - i) * 86400000).toISOString().slice(0, 10));
  const cursor = index ?? days.indexOf(latest ?? "");
  return <div className="spectrum-chart" data-rest={motion.subdued}>
    <div className="spectrum-bars" aria-hidden="true">
      {values.map((v, i) => (
        <div key={days[i]} data-active={cursor === i} data-sign={v == null ? "missing" : Math.sign(v)}>
          {v != null && <i style={{height: `${46 * Math.abs(v) / peak}%`}}/>}
        </div>
      ))}
    </div>
    <input type="range" min={0} max={29} value={index ?? 29} data-testid={primary ? "flow-day" : undefined}
      aria-label={`${t("inspectDay")} · ${label}`} aria-valuetext={date ?? t("latestEach")}
      onChange={(e) => onSelect(e.currentTarget.valueAsNumber)}
      onKeyDown={(e) => { if (e.key === "End") onSelect(29); }}
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.focus({preventScroll:true});
        e.currentTarget.setPointerCapture(e.pointerId);
        onSelect(Math.max(0, Math.min(29, Math.floor(30 * e.nativeEvent.offsetX / e.currentTarget.clientWidth))));
      }}
      onPointerMove={(e) => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
        const next = Math.max(0, Math.min(29, Math.floor(30 * e.nativeEvent.offsetX / e.currentTarget.clientWidth)));
        if (next !== index) onSelect(next);
      }} />
    <div className="spectrum-dates" aria-hidden="true">
      {[0, 7, 14, 21, 29].map((i) => <span key={i} style={{gridColumn: i+1}}>{days[i].slice(8)}/{days[i].slice(5,7)}</span>)}
    </div>
  </div>;
}
