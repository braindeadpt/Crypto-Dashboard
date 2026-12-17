"use client";

import { useState, type ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { cn, formatNumber } from "@/lib/format";
import { Glyph, type GlyphName } from "@/components/brand/Glyph";
import { Instrumento } from "@/components/instrument/Instrumento";

type Labels = {
  type: string;
  typeHint: string;
  color: string;
  colorHint: string;
  elevation: string;
  elevationHint: string;
  motion: string;
  motionHint: string;
  direction: string;
  regime: string;
  plates: string;
  platesHint: string;
  plateSample: string;
  plateNote: string;
  roles: Record<string, string>;
  rolesExtra: Record<"seam" | "phosphor" | "stale", string>;
  elev: Record<string, string>;
  typeSamples: Record<string, string>;
  deltaSample: string;
  flashHint: string;
  aaNote: string;
  families: string;
  familiesHint: string;
  glyphsTitle: string;
  glyphsHint: string;
  instrumentsTitle: string;
  instrumentsHint: string;
  exampleTag: string;
  exampleReading: string;
  breatheNote: string;
};

const GLYPHS: GlyphName[] = [
  "calm",
  "unsettled",
  "storm",
  "weird",
  "up",
  "down",
  "live",
  "stale",
  "na",
  "source",
  "sort",
  "updated",
];

const SWATCHES: { token: string; varName: string; role: keyof Labels["roles"] }[] =
  [
    { token: "bg", varName: "--bg", role: "bg" },
    { token: "surface", varName: "--surface", role: "surface" },
    { token: "ink", varName: "--ink", role: "ink" },
    { token: "muted", varName: "--muted", role: "muted" },
    { token: "accent", varName: "--accent", role: "accent" },
    { token: "up", varName: "--up", role: "up" },
    { token: "down", varName: "--down", role: "down" },
    { token: "calm", varName: "--calm", role: "calm" },
    { token: "unsettled", varName: "--unsettled", role: "unsettled" },
    { token: "storm", varName: "--storm", role: "storm" },
    { token: "weird", varName: "--weird", role: "weird" },
    { token: "focus", varName: "--focus", role: "focus" },
    { token: "seam", varName: "--seam", role: "seam" },
    { token: "phosphor", varName: "--phosphor", role: "phosphor" },
    { token: "stale", varName: "--stale", role: "stale" },
  ];

export function StyleGuide({
  title,
  subtitle,
  labels,
  maestro,
}: {
  title: string;
  subtitle: string;
  labels: Labels;
  /** O Maestro ao vivo — MotionProvider + MotionChannels vêm da página. */
  maestro?: ReactNode;
}) {
  const [flash, setFlash] = useState<"up" | "down" | null>(null);
  const tg = useTranslations("glyph");
  const locale = useLocale();
  const numLocale = locale === "pt" ? ("pt" as const) : ("en" as const);

  return (
    <div className="obs-shell section-pad pb-20 pt-8 enter">
      <header className="max-w-3xl border-b border-line pb-8">
        <p className="text-label text-faint">CLAREZA · O Observatório</p>
        <h1 className="mt-3 text-display text-ink">{title}</h1>
        <p className="mt-3 text-body text-muted">{subtitle}</p>
        <p className="mt-4 text-meta text-faint">{labels.aaNote}</p>
      </header>

      {/* Typography */}
      <section className="mt-12">
        <h2 className="text-title text-ink">{labels.type}</h2>
        <p className="mt-1 text-meta text-muted">{labels.typeHint}</p>
        <div className="style-samples mt-6 space-y-6 overflow-x-auto border border-line bg-surface p-5 shadow-[var(--elev-1)]">
          <TypeRow
            size="11"
            className="text-micro text-faint"
            sample={labels.typeSamples.micro}
          />
          <TypeRow
            size="13"
            className="text-label text-faint"
            sample={labels.typeSamples.label}
          />
          <TypeRow
            size="15"
            className="text-body text-ink"
            sample={labels.typeSamples.body}
          />
          <TypeRow
            size="18"
            className="text-lead text-ink"
            sample={labels.typeSamples.lead}
          />
          <TypeRow
            size="24"
            className="text-title text-ink"
            sample={labels.typeSamples.title}
          />
          <TypeRow
            size="40"
            className="text-display text-ink"
            sample={labels.typeSamples.display}
          />
          <TypeRow
            size="96"
            className="text-hero text-ink"
            sample={labels.typeSamples.hero}
          />
          <TypeRow
            size="160"
            className="text-colossal text-ink"
            sample={labels.typeSamples.colossal}
          />
          <TypeRow
            size="serif"
            className="text-serif-display text-ink"
            sample={labels.typeSamples.serif}
          />
        </div>

        {/* .breathe — a letra respira com a cadência do Maestro */}
        <div className="mt-6 border border-line bg-surface p-5 shadow-[var(--elev-1)]">
          <p className="breathe text-colossal num text-ink">
            {formatNumber(77417, numLocale, { decimals: 0 })}
          </p>
          <p className="mt-2 text-meta text-faint">{labels.breatheNote}</p>
        </div>
      </section>

      {/* Families — os dois eixos wdth a variar */}
      <section className="mt-14">
        <h2 className="text-title text-ink">{labels.families}</h2>
        <p className="mt-1 text-meta text-muted">{labels.familiesHint}</p>
        <div className="style-samples mt-6 space-y-6 overflow-x-auto border border-line bg-surface p-5 shadow-[var(--elev-1)]">
          <div>
            <p className="text-label text-faint">Archivo · wdth</p>
            <div className="mt-2 space-y-1">
              {[62, 75, 100, 125].map((w) => (
                <p
                  key={w}
                  className="font-display text-display leading-none text-ink"
                  style={{ fontVariationSettings: `"wdth" ${w}` }}
                >
                  <span className="mr-3 font-mono text-meta text-faint">
                    {w}
                  </span>
                  Observatório
                </p>
              ))}
            </div>
          </div>
          <div>
            <p className="text-label text-faint">Martian Mono · wdth</p>
            <div className="mt-2 space-y-1">
              {[75, 87.5, 100, 112.5].map((w) => (
                <p
                  key={w}
                  className="font-mono text-display leading-none text-ink"
                  style={{ fontVariationSettings: `"wdth" ${w}` }}
                >
                  <span className="mr-3 text-meta text-faint">{w}</span>
                  {formatNumber(77417.25, numLocale)}
                </p>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Glyphs — os 12 símbolos com nome */}
      <section className="mt-14">
        <h2 className="text-title text-ink">{labels.glyphsTitle}</h2>
        <p className="mt-1 text-meta text-muted">{labels.glyphsHint}</p>
        <ul className="mt-6 grid grid-cols-2 gap-px border border-line sm:grid-cols-3 lg:grid-cols-6">
          {GLYPHS.map((g) => (
            <li
              key={g}
              className="flex flex-col items-center gap-2 bg-surface p-4"
            >
              <Glyph
                name={g}
                size={16}
                className={
                  g === "live"
                    ? "text-[var(--phosphor)]"
                    : g === "stale"
                      ? "text-[var(--stale)]"
                      : g === "up"
                        ? "delta-up"
                        : g === "down"
                          ? "delta-down"
                          : "text-ink"
                }
              />
              <span className="text-label text-faint">{tg(g)}</span>
            </li>
          ))}
        </ul>
      </section>

      {/* Instrumento — os 5 estados, dados de exemplo */}
      <section className="mt-14">
        <h2 className="text-title text-ink">{labels.instrumentsTitle}</h2>
        <p className="mt-1 text-meta text-muted">{labels.instrumentsHint}</p>
        <div className="sala mt-6 grid-cols-1 sm:grid-cols-2 lg:grid-cols-5">
          {(["live", "ok", "stale", "down", "short"] as const).map((s) => (
            <Instrumento
              key={s}
              title={`${labels.exampleTag} · ${s}`}
              asOf={s === "down" ? null : "2026-09-20T14:32:00Z"}
              source="coingecko"
              state={s}
              reading={
                s === "down" ? undefined : labels.exampleReading
              }
              className="p-4"
            >
              <p className="num mt-4 font-mono text-title text-ink">
                {formatNumber(71934.25, numLocale)}
              </p>
            </Instrumento>
          ))}
        </div>
      </section>

      {/* Plates — the chapter vocabulary */}
      <section className="mt-14">
        <h2 className="text-title text-ink">{labels.plates}</h2>
        <p className="mt-1 text-meta text-muted">{labels.platesHint}</p>
        <div className="mt-6 border border-line bg-surface p-5 shadow-[var(--elev-1)]">
          <div className="placa-head">
            <span className="placa-num">I</span>
            <h3 className="placa-title">{labels.plateSample}</h3>
            <span className="placa-coord">38.72°N · 9.14°W</span>
          </div>
          <p className="placa-note">{labels.plateNote}</p>
        </div>
      </section>

      {/* Color roles */}
      <section className="mt-14">
        <h2 className="text-title text-ink">{labels.color}</h2>
        <p className="mt-1 text-meta text-muted">{labels.colorHint}</p>
        <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {SWATCHES.map((s) => (
            <li
              key={s.token}
              className="flex items-stretch overflow-hidden border border-line bg-surface shadow-[var(--elev-1)]"
            >
              <span
                className="w-14 shrink-0 border-r border-line"
                style={{ background: `var(${s.varName})` }}
                aria-hidden
              />
              <span className="flex min-w-0 flex-col justify-center gap-0.5 p-3">
                <span className="text-label text-faint">{s.token}</span>
                <span className="text-meta text-ink">
                  {labels.roles[s.role] ??
                    labels.rolesExtra[
                      s.role as keyof Labels["rolesExtra"]
                    ]}
                </span>
                <span className="font-mono text-[0.7rem] text-faint">
                  {s.varName}
                </span>
              </span>
            </li>
          ))}
        </ul>

        <div className="mt-8 grid gap-4 md:grid-cols-2">
          <div className="border border-line bg-surface p-4 shadow-[var(--elev-1)]">
            <p className="text-label text-faint">{labels.direction}</p>
            <p className="mt-3 text-data">
              <span className="delta-up">▲ +2,41%</span>
              <span className="mx-3 text-faint">·</span>
              <span className="delta-down">▼ −1,08%</span>
            </p>
            <p className="mt-2 text-meta text-muted">{labels.deltaSample}</p>
          </div>
          <div className="border border-line bg-surface p-4 shadow-[var(--elev-1)]">
            <p className="text-label text-faint">{labels.regime}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <span className="chip chip-calm">calm</span>
              <span className="chip chip-unsettled">unsettled</span>
              <span className="chip chip-storm">storm</span>
              <span className="chip chip-weird">weird</span>
            </div>
          </div>
        </div>
      </section>

      {/* Elevation */}
      <section className="mt-14">
        <h2 className="text-title text-ink">{labels.elevation}</h2>
        <p className="mt-1 text-meta text-muted">{labels.elevationHint}</p>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <ElevCard
            label={labels.elev.flat}
            className="border border-line bg-transparent"
          />
          <ElevCard
            label={labels.elev.raised}
            className="border border-line bg-surface shadow-[var(--elev-1)]"
          />
          <ElevCard
            label={labels.elev.float}
            className="border border-line bg-surface-2 shadow-[var(--elev-2)]"
          />
          <ElevCard label={labels.elev.hero} className="panel-hero" />
        </div>
      </section>

      {/* Motion */}
      <section className="mt-14">
        <h2 className="text-title text-ink">{labels.motion}</h2>
        <p className="mt-1 text-meta text-muted">{labels.motionHint}</p>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button
            type="button"
            className="border border-line bg-surface px-3 py-2 text-label text-ink hover:border-accent"
            onClick={() => {
              setFlash("up");
              window.setTimeout(() => setFlash(null), 320);
            }}
          >
            ▲ flash
          </button>
          <button
            type="button"
            className="border border-line bg-surface px-3 py-2 text-label text-ink hover:border-accent"
            onClick={() => {
              setFlash("down");
              window.setTimeout(() => setFlash(null), 320);
            }}
          >
            ▼ flash
          </button>
          <span
            className={cn(
              "border border-line bg-bg-elevated px-4 py-2 font-mono text-data tabular-nums",
              flash === "up" && "tape-flash-up",
              flash === "down" && "tape-flash-down",
            )}
          >
            87 432,10
          </span>
          <span className="text-meta text-faint">{labels.flashHint}</span>
        </div>
        {maestro && <div className="mt-6">{maestro}</div>}
        <p className="mt-4">
          <button
            type="button"
            className="border border-focus px-3 py-2 text-meta text-ink"
          >
            :focus-visible → {labels.roles.focus}
          </button>
        </p>
      </section>
    </div>
  );
}

function TypeRow({
  size,
  className,
  sample,
}: {
  size: string;
  className: string;
  sample: string;
}) {
  return (
    <div className="flex flex-col gap-1 border-b border-line/70 pb-4 last:border-0 last:pb-0 sm:flex-row sm:items-baseline sm:gap-6">
      <span className="w-16 shrink-0 text-label text-faint">{size}</span>
      <span className={className}>{sample}</span>
    </div>
  );
}

function ElevCard({ label, className }: { label: string; className: string }) {
  return (
    <div className={cn("flex min-h-[7rem] flex-col justify-end p-4", className)}>
      <p className="text-label text-faint">{label}</p>
    </div>
  );
}
