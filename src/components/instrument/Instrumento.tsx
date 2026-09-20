import { useTranslations } from "next-intl";
import type { CSSProperties, ReactNode } from "react";
import { Glyph } from "@/components/brand/Glyph";
import { SOURCES, type SourceId } from "@/lib/data/sources";

/**
 * Instrumento — a primitiva única da grelha (DESENHO-V5 §2.4).
 * Cabeçalho: título 13 sentence-case + hora de Lisboa + fonte.
 * Corpo: full-bleed, sem borda/fundo/radius — senta-se na .sala.
 * Rodapé: leitura em uma frase.
 *
 * Estados: live (ponto phosphor) · ok · stale (âmbar + ◌) ·
 * down (corpo = "—" grande + frase) · short (◌ + "amostra curta").
 */

export type InstrumentoState = "live" | "ok" | "stale" | "down" | "short";

export function Instrumento({
  id,
  title,
  asOf,
  source,
  state = "ok",
  reading,
  actions,
  hint,
  stateHint,
  readingFirst = false,
  tier,
  className,
  bodyClassName,
  style,
  children,
}: {
  id?: string;
  title: string;
  asOf?: string | Date | null;
  source?: SourceId;
  state?: InstrumentoState;
  reading?: ReactNode;
  /** Controlos junto ao canto direito do cabeçalho (F2 — ex.: camadas do mapa). */
  actions?: ReactNode;
  /** Explicação curta do instrumento — tooltip "i" no cabeçalho (F2b). */
  hint?: string;
  /** F2d — tooltip no glifo de estado (ex.: "sem ligação ao vivo"). */
  stateHint?: string;
  /** Dial Essencial: a leitura sobe para antes do corpo, a 18px (F2). */
  readingFirst?: boolean;
  tier?: "free" | "pro";
  className?: string;
  /** Classes extra no corpo (ex.: "relative" para filhos em absolute inset-0). */
  bodyClassName?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  const t = useTranslations("instrumento");

  // Sala Pro só existe quando a flag está ligada — senão o instrumento
  // simplesmente não renderiza.
  if (tier === "pro" && process.env.NEXT_PUBLIC_PRO_ENABLED !== "1") {
    return null;
  }

  const time =
    asOf == null
      ? null
      : new Intl.DateTimeFormat("pt-PT", {
          hour: "2-digit",
          minute: "2-digit",
          timeZone: "Europe/Lisbon",
        }).format(new Date(asOf));

  const staleTone = state === "stale" || state === "short";

  return (
    <section
      id={id}
      className={`instrumento flex min-h-0 min-w-0 flex-col${className ? ` ${className}` : ""}`}
      data-state={state}
      style={style}
    >
      <header className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <h3 className="font-display text-[0.8125rem] font-medium tracking-tight text-ink">
          {title}
        </h3>
        <span className="flex flex-wrap items-center gap-1.5 font-mono text-[0.6875rem] tabular-nums text-faint">
          {actions}
          {hint && (
            <span
              title={hint}
              aria-label={hint}
              className="inline-flex h-3.5 w-3.5 cursor-help items-center justify-center rounded-full border border-line text-[9px] leading-none"
            >
              i
            </span>
          )}
          {state === "live" && (
            <Glyph name="live" size={12} className="text-[var(--phosphor)]" />
          )}
          {staleTone && (
            <span title={stateHint}><Glyph name="stale" size={12} className="text-[var(--stale)]" /></span>
          )}
          {time != null && (
            <>
              <Glyph name="updated" size={12} />
              <span style={staleTone ? { color: "var(--stale)" } : undefined}>
                {time}
              </span>
            </>
          )}
          {source != null && (
            <span title={SOURCES[source].name} className="inline-flex">
              <Glyph name="source" size={12} className="text-muted" />
            </span>
          )}
        </span>
      </header>

      {readingFirst && reading != null && (
        <p className="mb-1 text-[1.125rem] leading-snug text-ink [text-wrap:balance]">
          {reading}
        </p>
      )}

      <div
        className={`min-h-0 flex-1${bodyClassName ? ` ${bodyClassName}` : ""}`}
        {...(tier === "pro" ? { "data-tier": "pro" } : {})}
      >
        {state === "down" ? (
          <div className="flex h-full flex-col items-start justify-center">
            <span className="font-display text-display leading-none text-faint">
              —
            </span>
            <span className="mt-2 text-meta text-faint">{t("stateDown")}</span>
          </div>
        ) : (
          children
        )}
      </div>

      {((!readingFirst && reading != null) ||
        state === "short" ||
        tier === "pro") && (
        <footer className="mt-1 text-[0.9375rem] leading-snug text-muted [text-wrap:balance]">
          {!readingFirst && reading}
          {state === "short" && (
            <span className="text-faint"> — {t("stateShort")}</span>
          )}
          {tier === "pro" && (
            <span className="block text-micro text-faint">{t("proLabel")}</span>
          )}
        </footer>
      )}
    </section>
  );
}
