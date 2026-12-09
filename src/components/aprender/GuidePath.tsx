"use client";

import type { ReactNode } from "react";
import { useExpertise } from "@/components/expertise/ExpertiseProvider";
import type { SegurancaSection } from "@/lib/content/seguranca";
import { useLocale, useTranslations } from "next-intl";

/**
 * PERCURSO GUIADO (Aprender) — passos numerados com um índice fixo ao lado.
 *
 * Serve a Autocustódia e as Tecnologias: o conteúdo é o mesmo formato
 * (datado, com fontes e incerteza explícita); muda só a ordem. Cada passo
 * mostra primeiro o que importa (explicação + como fazer); exemplos,
 * incerteza e fontes ficam por baixo, abertos no nível Analista.
 */

type Section = Omit<SegurancaSection, "id"> & { id: string };

export type GuideStep = {
  id: string;
  titlePt: string;
  titleEn: string;
  sections: Section[];
  /** Instrumento interactivo no fim do passo (ex.: entropia, quiz). */
  tool?: ReactNode;
  /** Ligação para outra parte do site que pratica o que o passo ensina. */
  bridge?: ReactNode;
};

export function GuidePath({
  title,
  subtitle,
  disclaimer,
  reviewedAt,
  steps,
  testId,
}: {
  title: string;
  subtitle: string;
  disclaimer: string;
  reviewedAt: string;
  steps: GuideStep[];
  testId?: string;
}) {
  const t = useTranslations("contexto");
  const ts = useTranslations("seguranca");
  const pt = useLocale() === "pt";
  const { show } = useExpertise();
  const openDetails = show("methodSources");
  const num = (i: number) => String(i + 1).padStart(2, "0");

  return (
    <div className="obs-shell section-pad pb-20 pt-8 enter" data-testid={testId}>
      <header className="max-w-3xl">
        <h2 className="font-display text-display text-ink">{title}</h2>
        <p className="mt-2 text-lead text-muted">{subtitle}</p>
        <p className="mt-4 border-l-4 border-[var(--warn)] pl-3 text-[0.875rem] leading-relaxed text-muted">
          {disclaimer}{" "}
          <span className="font-mono text-[0.8125rem] text-faint">{ts("reviewedAt", { date: reviewedAt })}</span>
        </p>
      </header>

      <div className="mt-10 grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[14rem_minmax(0,1fr)]">
        {/* Índice: fixo no ecrã largo, faixa deslizante no telemóvel */}
        <nav aria-label={t("pathNav")} className="min-w-0 lg:sticky lg:top-24 lg:self-start">
          <p className="font-mono text-[0.75rem] uppercase tracking-[0.1em] text-faint">{t("pathNav")}</p>
          <ol className="mt-3 flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:gap-0 lg:overflow-visible" data-scroll-x>
            {steps.map((s, i) => (
              <li key={s.id} className="shrink-0 lg:border-b lg:border-line">
                <a
                  href={`#passo-${s.id}`}
                  className="flex items-baseline gap-2.5 rounded-md border border-line px-3 py-2 text-[0.875rem] text-muted transition hover:text-ink lg:rounded-none lg:border-0 lg:px-0"
                >
                  <span className="font-mono text-[0.8125rem] font-semibold text-[var(--accent)]">{num(i)}</span>
                  <span className="whitespace-nowrap lg:whitespace-normal">{pt ? s.titlePt : s.titleEn}</span>
                </a>
              </li>
            ))}
          </ol>
        </nav>

        <div className="min-w-0 space-y-16">
          {steps.map((step, i) => (
            <section key={step.id} id={`passo-${step.id}`} className="scroll-mt-24" data-testid={`passo-${step.id}`}>
              <header className="flex items-end gap-4 border-b-2 border-ink pb-3">
                <span className="font-display text-[clamp(3rem,7vw,5rem)] font-semibold leading-[0.85] tracking-[-0.04em] text-[var(--accent)] tabular-nums">
                  {num(i)}
                </span>
                <h3 className="pb-1 font-display text-[clamp(1.375rem,2.6vw,2rem)] font-semibold leading-tight text-ink">
                  {pt ? step.titlePt : step.titleEn}
                </h3>
              </header>

              <div className="mt-6 space-y-10">
                {step.sections.map((s) => (
                  <article key={s.id} className="max-w-3xl">
                    {step.sections.length > 1 && (
                      <h4 className="font-display text-title text-ink">{pt ? s.titlePt : s.titleEn}</h4>
                    )}
                    <p className="mt-1 font-mono text-[0.75rem] text-faint">
                      {ts("orientationBadge")} · {ts("asOf", { date: s.asOf })}
                    </p>
                    <p className="mt-3 text-[1.0625rem] leading-[1.65] text-ink">{pt ? s.bodyPt : s.bodyEn}</p>

                    {s.catalog && (
                      <ul className="mt-5 grid gap-px overflow-hidden border border-line bg-[var(--line)] sm:grid-cols-2" data-testid="guide-catalog">
                        {s.catalog.map((c) => (
                          <li key={c.catEn} className="bg-surface px-4 py-3.5">
                            <p className="font-mono text-[0.75rem] uppercase tracking-[0.08em] text-faint">{pt ? c.catPt : c.catEn}</p>
                            <p className="mt-1 font-display text-[1.125rem] font-semibold leading-snug text-ink">{pt ? c.items : (c.itemsEn ?? c.items)}</p>
                            <p className="mt-1 text-[0.875rem] leading-snug text-muted">{pt ? c.notePt : c.noteEn}</p>
                          </li>
                        ))}
                      </ul>
                    )}

                    <h5 className="mt-6 font-mono text-[0.8125rem] uppercase tracking-[0.1em] text-faint">{ts("howTo")}</h5>
                    <ol className="mt-3 space-y-3">
                      {(pt ? s.howToPt : s.howToEn).map((step2, k) => (
                        <li key={step2} className="grid grid-cols-[2rem_1fr] gap-2 text-[0.9375rem] leading-relaxed text-ink">
                          <span className="font-mono text-[0.875rem] font-semibold text-[var(--accent)]">{k + 1}.</span>
                          <span>{step2}</span>
                        </li>
                      ))}
                    </ol>

                    <details className="group mt-6 border-t border-line pt-3" open={openDetails}>
                      <summary className="cursor-pointer list-none font-mono text-[0.8125rem] text-accent hover:underline">
                        <span className="group-open:hidden">+ </span>
                        <span className="hidden group-open:inline">− </span>
                        {t("pathMore")}
                      </summary>
                      <div className="mt-3 space-y-4">
                        {s.examples.map((ex) => (
                          <div key={ex.titleEn} className="border-l-4 border-[var(--accent)] bg-[var(--accent-dim)] px-4 py-3">
                            <p className="font-display text-[1rem] font-semibold text-ink">{pt ? ex.titlePt : ex.titleEn}</p>
                            <p className="mt-1 text-[0.9375rem] leading-relaxed text-ink">{pt ? ex.bodyPt : ex.bodyEn}</p>
                          </div>
                        ))}
                        {(s.uncertaintyPt || s.uncertaintyEn) && (
                          <p className="border-l-4 border-[var(--warn)] pl-3 text-[0.875rem] leading-relaxed text-muted">
                            <span className="font-semibold text-ink">{ts("uncertainty")}: </span>
                            {pt ? s.uncertaintyPt : s.uncertaintyEn}
                          </p>
                        )}
                        <div>
                          <p className="font-mono text-[0.75rem] uppercase tracking-[0.1em] text-faint">{ts("sources")}</p>
                          <ul className="mt-1.5 space-y-1">
                            {s.sources.map((src) => (
                              <li key={src.url + src.labelEn}>
                                <a href={src.url} target="_blank" rel="noopener noreferrer" className="text-[0.875rem] font-medium text-accent hover:underline">
                                  {pt ? src.labelPt : src.labelEn} ↗
                                </a>
                              </li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    </details>
                  </article>
                ))}
                {step.bridge}
                {step.tool && <div className="max-w-3xl">{step.tool}</div>}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
