"use client";

import { useTranslations } from "next-intl";

/**
 * RegimeDial (F2c) — mostrador semicircular do stress do regime.
 * Semicírculo exacto de 180° com o centro na base da célula; raio =
 * min(largura/2, altura) − 12. Três zonas do mesmo arco (calm 0–35,
 * unsettled 35–65, storm 65–100); "weird" não é zona — é um tick de
 * 4px na posição do score quando a postura é "estranha". Agulha do
 * centro até raio−14, transição à cadência do Maestro (reduced-motion
 * salta). Score em mono 13 sob o centro.
 */

const W = 200;
const H = 100; // proporção 2:1 — semicírculo exacto, nunca esticado
const CX = 100;
const CY = 92;
const R = Math.min(W / 2, H) - 12; // 88
const R_NEEDLE = R - 14;
const SWEEP = 180;

function pt(angleDeg: number, r: number) {
  const a = (angleDeg * Math.PI) / 180;
  return { x: CX + r * Math.cos(a), y: CY - r * Math.sin(a) };
}

/** Ângulo do score: 0 → 180° (esquerda), 100 → 0° (direita). */
const angleOf = (score: number) => SWEEP - (score / 100) * SWEEP;

/** Arco entre dois ângulos (graus), sempre o mesmo raio R. */
function arc(a0: number, a1: number) {
  const p0 = pt(a0, R);
  const p1 = pt(a1, R);
  const large = a0 - a1 > 180 ? 1 : 0;
  return `M ${p0.x} ${p0.y} A ${R} ${R} 0 ${large} 0 ${p1.x} ${p1.y}`;
}

/** Zonas contíguas do mesmo semicírculo (score 0–35/35–65/65–100). */
const ZONES: { s0: number; s1: number; token: string }[] = [
  { s0: 0, s1: 35, token: "var(--calm)" },
  { s0: 35, s1: 65, token: "var(--unsettled)" },
  { s0: 65, s1: 100, token: "var(--storm)" },
];

export function RegimeDial({
  score,
  posture,
  className = "",
}: {
  /** Stress do regime 0–100 (regime.score). */
  score: number;
  /** Postura actual — "weird" desenha o tick de contradição no score. */
  posture?: string;
  className?: string;
}) {
  const t = useTranslations("sala.regimeDial");
  const clamped = Math.max(0, Math.min(100, score));
  const tip = pt(angleOf(clamped), R_NEEDLE);
  const tickOut = pt(angleOf(clamped), R + 4);
  const tickIn = pt(angleOf(clamped), R - 4);

  return (
    <svg
      data-regime-dial
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="xMidYMax meet"
      className={`h-full w-full ${className}`}
      role="img"
      aria-label={t("aria", { score: Math.round(clamped) })}
    >
      {ZONES.map((z) => (
        <path
          key={z.s0}
          d={arc(angleOf(z.s0), angleOf(z.s1))}
          fill="none"
          stroke={z.token}
          strokeWidth={10}
          strokeOpacity={0.55}
        />
      ))}
      {/* tick "estranho" — 4px na posição do score, não uma zona */}
      {posture === "weird" && (
        <line
          x1={tickOut.x}
          y1={tickOut.y}
          x2={tickIn.x}
          y2={tickIn.y}
          stroke="var(--weird)"
          strokeWidth={4}
          strokeLinecap="round"
        />
      )}
      {/* agulha — do centro até raio−14 */}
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
      {/* score em mono 13 sob o centro (na linha de base do dial) */}
      <text
        x={CX}
        y={H - 1}
        textAnchor="middle"
        className="fill-[var(--faint)] font-mono"
        fontSize={13}
      >
        {Math.round(clamped)}
      </text>
    </svg>
  );
}
