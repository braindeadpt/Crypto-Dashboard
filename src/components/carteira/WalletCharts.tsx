"use client";

import type { WalletMonth } from "@/lib/data/etherscan";
import { formatNumber, type FormatLocale } from "@/lib/format";

/**
 * Gráficos da análise da Carteira — SVG próprio, cores só por tokens
 * (--up entradas ▲, --down saídas ▼, --accent intensidade). Escalam pelo
 * viewBox, por isso servem no telemóvel e no ecrã largo sem medir o DOM.
 */

const monthFmt = (locale: FormatLocale) =>
  new Intl.DateTimeFormat(locale === "pt" ? "pt-PT" : "en-GB", { month: "short", timeZone: "UTC" });

export function monthLabel(month: string, locale: FormatLocale, withYear = false): string {
  const d = new Date(`${month}-01T00:00:00Z`);
  const m = monthFmt(locale).format(d).replace(".", "");
  return withYear ? `${m} ${month.slice(2, 4)}` : m;
}

/** Colunas espelhadas: entradas para cima, saídas para baixo, mês a mês. */
export function MonthBars({
  months,
  mode,
  locale,
  ariaLabel,
  partialUpTo = null,
}: {
  months: WalletMonth[];
  mode: "count" | "volume";
  locale: FormatLocale;
  ariaLabel: string;
  /** Meses até este (inclusive, "AAAA-MM") só estão parcialmente na amostra: desenham-se esbatidos. */
  partialUpTo?: string | null;
}) {
  const W = 720;
  const H = 240;
  const top = 22;
  const bottom = 22;
  const mid = top + (H - top - bottom) / 2;
  const half = (H - top - bottom) / 2 - 4;
  const inV = (m: WalletMonth) => (mode === "count" ? m.txIn : m.volIn);
  const outV = (m: WalletMonth) => (mode === "count" ? m.txOut : m.volOut);
  const max = Math.max(1e-12, ...months.map((m) => Math.max(inV(m), outV(m))));
  const n = Math.max(months.length, 1);
  const slot = W / n;
  const bw = Math.max(3, Math.min(34, slot * 0.62));
  const fmt = (v: number) =>
    mode === "count"
      ? formatNumber(v, locale, { decimals: 0 })
      : formatNumber(v, locale, { decimals: v >= 100 ? 0 : v >= 1 ? 2 : 4, compact: v >= 1e4 });
  // rótulos de mês: no máximo ~12, sempre o primeiro e o último
  const every = Math.ceil(n / 12);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label={ariaLabel}>
      <line x1={0} x2={W} y1={mid} y2={mid} stroke="var(--line-strong)" strokeWidth={1} />
      {months.map((m, i) => {
        const x = i * slot + (slot - bw) / 2;
        const hi = (inV(m) / max) * half;
        const ho = (outV(m) / max) * half;
        const showLabel = i % every === 0 || i === n - 1;
        const isJan = m.month.endsWith("-01");
        const partial = partialUpTo != null && m.month <= partialUpTo;
        return (
          <g key={m.month} opacity={partial ? 0.35 : 1}>
            <title>
              {`${monthLabel(m.month, locale, true)} — ▲ ${fmt(inV(m))} · ▼ ${fmt(outV(m))}`}
            </title>
            {hi > 0 && <rect x={x} y={mid - hi} width={bw} height={hi} fill="var(--up)" rx={1.5} />}
            {ho > 0 && <rect x={x} y={mid} width={bw} height={ho} fill="var(--down)" rx={1.5} />}
            {/* área invisível para o tooltip apanhar meses vazios */}
            <rect x={i * slot} y={top} width={slot} height={H - top - bottom} fill="transparent" />
            {showLabel && (
              <text
                x={x + bw / 2}
                y={H - 6}
                textAnchor="middle"
                fontSize={11}
                fill="var(--faint)"
                style={{ fontFamily: "var(--font-mono)" }}
              >
                {monthLabel(m.month, locale, isJan || i === 0)}
              </text>
            )}
          </g>
        );
      })}
      <text x={2} y={13} fontSize={11} fill="var(--up)" style={{ fontFamily: "var(--font-mono)" }}>
        ▲ {fmt(max)}
      </text>
      <text x={2} y={H - bottom + 2} fontSize={11} fill="var(--down)" style={{ fontFamily: "var(--font-mono)" }} dy={-4}>
        ▼
      </text>
    </svg>
  );
}

/** Mapa de calor dia × hora (Lisboa). A intensidade é relativa ao máximo da própria carteira. */
export function WeekHourHeat({
  grid,
  days,
  ariaLabel,
}: {
  grid: number[][];
  days: string[];
  ariaLabel: string;
}) {
  const cell = 26;
  const gap = 3;
  const left = 40;
  const topPad = 18;
  const W = left + 24 * (cell + gap);
  const H = topPad + 7 * (cell + gap);
  const max = Math.max(1, ...grid.flat());
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label={ariaLabel}>
      {[0, 6, 12, 18, 23].map((h) => (
        <text
          key={h}
          x={left + h * (cell + gap) + cell / 2}
          y={12}
          textAnchor="middle"
          fontSize={11}
          fill="var(--faint)"
          style={{ fontFamily: "var(--font-mono)" }}
        >
          {h}h
        </text>
      ))}
      {grid.map((row, d) => (
        <g key={d}>
          <text
            x={0}
            y={topPad + d * (cell + gap) + cell * 0.68}
            fontSize={11}
            fill="var(--muted)"
            style={{ fontFamily: "var(--font-mono)" }}
          >
            {days[d]}
          </text>
          {row.map((v, h) => {
            const k = v / max;
            return (
              <rect
                key={h}
                x={left + h * (cell + gap)}
                y={topPad + d * (cell + gap)}
                width={cell}
                height={cell}
                rx={3}
                fill={v === 0 ? "var(--surface-2)" : "var(--accent)"}
                fillOpacity={v === 0 ? 1 : 0.18 + 0.82 * Math.sqrt(k)}
              >
                <title>{`${days[d]} ${h}h–${(h + 1) % 24}h: ${v}`}</title>
              </rect>
            );
          })}
        </g>
      ))}
    </svg>
  );
}

/** Barra horizontal simples (percentagem 0–1) com cor por token. */
export function ShareBar({ frac, color = "var(--accent)", className }: { frac: number; color?: string; className?: string }) {
  const w = Math.max(0, Math.min(1, frac)) * 100;
  return (
    <span className={`relative block h-2 overflow-hidden rounded-sm bg-[var(--surface-2)] ${className ?? ""}`} aria-hidden="true">
      <span className="absolute inset-y-0 left-0 rounded-sm" style={{ width: `${w}%`, background: color }} />
    </span>
  );
}
