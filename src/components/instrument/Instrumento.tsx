import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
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
  title,
  asOf,
  source,
  state = "ok",
  reading,
  tier,
  className,
  children,
}: {
  title: string;
  asOf?: string | Date | null;
  source?: SourceId;
  state?: InstrumentoState;
  reading?: ReactNode;
  tier?: "free" | "pro";
  className?: string;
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
      className={`flex min-h-0 min-w-0 flex-col${className ? ` ${className}` : ""}`}
      data-state={state}
    >
      <header className="flex items-baseline justify-between gap-3">
        <h3 className="font-display text-[0.8125rem] font-medium tracking-tight text-ink">
          {title}
        </h3>
        <span className="flex items-center gap-1.5 font-mono text-[0.6875rem] tabular-nums text-faint">
          {state === "live" && (
            <Glyph name="live" size={12} className="text-[var(--phosphor)]" />
          )}
          {staleTone && (
            <Glyph name="stale" size={12} className="text-[var(--stale)]" />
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

      <div
        className="min-h-0 flex-1"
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

      {(reading != null || state === "short" || tier === "pro") && (
        <footer className="mt-1 text-[0.9375rem] leading-snug text-muted [text-wrap:balance]">
          {reading}
          {state === "short" && (
            <span className="text-faint"> · {t("stateShort")}</span>
          )}
          {tier === "pro" && (
            <span className="block text-micro text-faint">{t("proLabel")}</span>
          )}
        </footer>
      )}
    </section>
  );
}
