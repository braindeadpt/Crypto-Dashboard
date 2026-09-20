"use client";

import { useTranslations } from "next-intl";

/**
 * RegimeDial (F2) — mostrador semicircular do stress do regime.
 * Arco de 180° em quatro zonas (tokens --calm/--unsettled/--weird/--storm);
 * a agulha interpola score 0–100 para −90°…+90° com transição à cadência
 * do Maestro. Reduced-motion: a agulha salta sem transição.
 */

const W = 200;
const H = 104;
const CX = 100;
const CY = 96;
const R_OUT = 88;
const R_IN = 60;
const R_NEEDLE = 78;

function pt(angleDeg: number, r: number) {
  const a = (angleDeg * Math.PI) / 180;
  return { x: CX + r * Math.cos(a), y: CY + r * Math.sin(a) };
}

/** Fatia de anel entre dois ângulos (180° = esquerda, 0° = direita). */
function zone(a0: number, a1: number) {
  const p0 = pt(a0, R_OUT);
  const p1 = pt(a1, R_OUT);
  const q1 = pt(a1, R_IN);
  const q0 = pt(a0, R_IN);
  const large = a0 - a1 > 180 ? 1 : 0;
  return [
    `M ${p0.x} ${p0.y}`,
    `A ${R_OUT} ${R_OUT} 0 ${large} 1 ${p1.x} ${p1.y}`,
    `L ${q1.x} ${q1.y}`,
    `A ${R_IN} ${R_IN} 0 ${large} 0 ${q0.x} ${q0.y}`,
    "Z",
  ].join(" ");
}

/** Zonas do arco por postura, nos limites reais do motor de regime
 *  (unsettledMin 32, stormMin 60; a fatia "misto" cobre a zona de
 *  contradição entre 32 e 60). */
const ZONES: { a0: number; a1: number; token: string }[] = [
  { a0: 180, a1: 122.4, token: "var(--calm)" }, // 0–32
  { a0: 122.4, a1: 72, token: "var(--unsettled)" }, // 32–60
  { a0: 72, a1: 0, token: "var(--storm)" }, // 60–100
];
const WEIRD = { a0: 96.6, a1: 86.4, token: "var(--weird)" }; // marcas de contradição ~46–52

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
      className={`h-auto w-full ${className}`}
      role="img"
      aria-label={t("aria", { score: Math.round(clamped) })}
    >
      {ZONES.map((z) => (
        <path
          key={z.a0}
          d={zone(z.a0, z.a1)}
          fill={z.token}
          fillOpacity={0.28}
          stroke={z.token}
          strokeOpacity={0.5}
          strokeWidth={0.75}
        />
      ))}
      <path
        d={zone(WEIRD.a0, WEIRD.a1)}
        fill={WEIRD.token}
        fillOpacity={0.35}
      />
      {/* marca zero ao centro */}
      <line
        x1={CX}
        y1={CY - R_OUT}
        x2={CX}
        y2={CY - R_IN}
        stroke="var(--ink)"
        strokeOpacity={0.35}
        strokeWidth={0.75}
      />
      {/* agulha */}
      <line
        x1={CX}
        y1={CY}
        x2={tip.x}
        y2={tip.y}
        stroke="var(--ink)"
        strokeWidth={1.5}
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
        y={H - 2}
        textAnchor="middle"
        className="fill-[var(--faint)] font-mono"
        fontSize={11}
      >
        {Math.round(clamped)}
      </text>
    </svg>
  );
}
