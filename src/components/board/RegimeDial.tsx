"use client";

import { useTranslations } from "next-intl";

/**
 * RegimeDial (F2b) — mostrador semicircular do stress do regime.
 * Arco de 180° em três zonas stroke 10px (tokens --calm/--unsettled/
 * --storm) + marca --weird na zona de contradição; a agulha interpola
 * score 0–100 para −90°…+90° com transição à cadência do Maestro.
 * Reduced-motion: a agulha salta sem transição.
 */

const W = 200;
const H = 112;
const CX = 100;
const CY = 100;
const R_ARC = 84;
const R_NEEDLE = 74;

function pt(angleDeg: number, r: number) {
  const a = (angleDeg * Math.PI) / 180;
  return { x: CX + r * Math.cos(a), y: CY - r * Math.sin(a) };
}

/** Arco entre dois ângulos (180° = esquerda, 0° = direita). */
function arc(a0: number, a1: number, r = R_ARC) {
  const p0 = pt(a0, r);
  const p1 = pt(a1, r);
  const large = a0 - a1 > 180 ? 1 : 0;
  return `M ${p0.x} ${p0.y} A ${r} ${r} 0 ${large} 0 ${p1.x} ${p1.y}`;
}

/** Zonas do arco por postura, nos limites reais do motor de regime
 *  (unsettledMin 32 → 122.4°, stormMin 60 → 72°). */
const ZONES: { a0: number; a1: number; token: string }[] = [
  { a0: 180, a1: 122.4, token: "var(--calm)" }, // 0–32
  { a0: 122.4, a1: 72, token: "var(--unsettled)" }, // 32–60
  { a0: 72, a1: 0, token: "var(--storm)" }, // 60–100
];
const WEIRD = { a0: 96.6, a1: 86.4 }; // marca de contradição ~46–52

export function RegimeDial({
  score,
  className = "",
}: {
  /** Stress do regime 0–100 (regime.score). */
  score: number;
  className?: string;
}) {
  const t = useTranslations("sala.regimeDial");
  const clamped = Math.max(0, Math.min(100, score));
  const tip = pt(180 - (clamped / 100) * 180, R_NEEDLE);

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="xMidYMid meet"
      className={`h-full w-full ${className}`}
      role="img"
      aria-label={t("aria", { score: Math.round(clamped) })}
    >
      {ZONES.map((z) => (
        <path
          key={z.a0}
          d={arc(z.a0, z.a1)}
          fill="none"
          stroke={z.token}
          strokeWidth={10}
          strokeOpacity={0.55}
        />
      ))}
      {/* marca weird — a zona onde contradição + stress ≥30 vira "estranho" */}
      <path
        d={arc(WEIRD.a0, WEIRD.a1, R_ARC - 10)}
        fill="none"
        stroke="var(--weird)"
        strokeWidth={3}
        strokeOpacity={0.9}
      />
      {/* marca zero ao centro */}
      <line
        x1={CX}
        y1={CY - R_ARC - 5}
        x2={CX}
        y2={CY - R_ARC + 5}
        stroke="var(--ink)"
        strokeOpacity={0.4}
        strokeWidth={1}
      />
      {/* agulha */}
      <line
        x1={CX}
        y1={CY}
        x2={tip.x}
        y2={tip.y}
        stroke="var(--ink)"
        strokeWidth={2}
        strokeLinecap="round"
        className="regime-needle"
        style={{
          transition:
            "x2 var(--cadence, 6s) ease-in-out, y2 var(--cadence, 6s) ease-in-out",
        }}
      />
      <circle cx={CX} cy={CY} r={3.5} fill="var(--ink)" />
      <text
        x={CX}
        y={CY - 12}
        textAnchor="middle"
        className="fill-[var(--faint)] font-mono"
        fontSize={13}
      >
        {Math.round(clamped)}
      </text>
    </svg>
  );
}
