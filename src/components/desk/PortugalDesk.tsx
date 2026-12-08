"use client";

import { useState } from "react";
import { PORTUGAL_CONTENT } from "@/lib/content/portugal";
import { useLocale, useTranslations } from "next-intl";

/**
 * PORTUGAL LEGAL & FISCAL — Guia estruturado e escaneável (zero parede de texto).
 * 1. 4 Cartões-Resumo Executivos (Regra 365 dias · Cripto↔Cripto · IRS 28% · MiCA/CMVM)
 * 2. Explorador interactivo em 2 colunas (lista de tópicos à esquerda, detalhe limpo à direita)
 * 3. FAQ colapsável + Fontes Oficiais + Aviso TOC claro
 */
export function PortugalDesk() {
  const t = useTranslations("portugal");
  const locale = useLocale();
  const c = PORTUGAL_CONTENT;
  const pt = locale === "pt";
  const [activeId, setActiveId] = useState(c.sections[0]?.id ?? "mica");

  const activeSection = c.sections.find((s) => s.id === activeId) ?? c.sections[0];

  const keyRules = pt
    ? [
        {
          title: "Regra dos 365 dias",
          value: "Isenção ≥ 365d",
          detail: "Mais-valias em cripto detido há mais de 365 dias beneficiam de exclusão de IRS (com excepções legais).",
          tone: "text-up",
        },
        {
          title: "Prazo curto (< 365d)",
          value: "Taxa 28 %",
          detail: "Alienação para euros, bens ou serviços antes de 1 ano é tributada na Categoria G (ou englobamento).",
          tone: "text-ink",
        },
        {
          title: "Cripto ↔ Cripto",
          value: "Sem tributação imediata",
          detail: "Trocas entre criptoactivos transportam o valor de aquisição para o novo activo (folheto AT).",
          tone: "text-ink",
        },
        {
          title: "Regulação UE & PT",
          value: "MiCA · Lei 69/2025",
          detail: "Plataformas a operar na UE seguem o Regulamento MiCA (CASPs supervisionados por CMVM / BdP).",
          tone: "text-ink",
        },
      ]
    : [
        {
          title: "365-Day Rule",
          value: "Exempt ≥ 365d",
          detail: "Capital gains on crypto held for 365+ days qualify for IRS exclusion (subject to legal exceptions).",
          tone: "text-up",
        },
        {
          title: "Short Term (< 365d)",
          value: "28% Rate",
          detail: "Disposal into fiat, goods or services under 1 year is taxed under Category G (or optional aggregation).",
          tone: "text-ink",
        },
        {
          title: "Crypto ↔ Crypto",
          value: "Deferred Tax",
          detail: "Swaps between cryptoassets roll over the original acquisition cost basis until fiat disposal.",
          tone: "text-ink",
        },
        {
          title: "EU & PT Framework",
          value: "MiCA · Law 69/2025",
          detail: "Exchanges serving EU residents operate under MiCA CASP licensing supervised by CMVM / BdP.",
          tone: "text-ink",
        },
      ];

  return (
    <div className="obs-shell section-pad space-y-6 pb-20 pt-6 enter">
      {/* Aviso TOC conciso de 1 faixa */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface px-4 py-3 text-[0.78rem] text-muted">
        <span>{pt ? c.disclaimerPt : c.disclaimerEn}</span>
        <span className="shrink-0 font-mono text-[0.68rem] text-faint">
          {t("reviewedAt", { date: c.reviewedAt })}
        </span>
      </div>

      {/* 4 Cartões-Resumo Executivos */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {keyRules.map((r) => (
          <div key={r.title} className="rounded-xl border border-line bg-surface p-4">
            <span className="text-[0.72rem] text-muted">{r.title}</span>
            <strong className={`mt-1 block font-display text-lg font-bold ${r.tone}`}>
              {r.value}
            </strong>
            <p className="mt-1.5 text-[0.76rem] leading-relaxed text-muted">{r.detail}</p>
          </div>
        ))}
      </div>

      {/* Explorador Interactivo de Tópicos (2 colunas: Índice à esquerda + Detalhe limpo à direita) */}
      <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
        <nav className="flex flex-col gap-1.5" aria-label={t("title")}>
          {c.sections.map((s) => {
            const active = s.id === activeSection?.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setActiveId(s.id)}
                className={`rounded-xl border px-3.5 py-3 text-left transition ${
                  active
                    ? "border-line-strong bg-surface-2 text-ink"
                    : "border-line bg-surface text-muted hover:text-ink"
                }`}
              >
                <span className="block text-[0.82rem] font-semibold">{t(s.id)}</span>
                <span className="mt-0.5 block font-mono text-[0.65rem] text-faint">
                  {t("asOf", { date: s.asOf })}
                </span>
              </button>
            );
          })}
        </nav>

        {activeSection && (
          <article className="rounded-xl border border-line bg-surface p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-3">
              <h2 className="font-display text-title text-ink">{t(activeSection.id)}</h2>
              <span className="font-mono text-[0.68rem] text-faint">
                {t("orientationBadge")} · {t("asOf", { date: activeSection.asOf })}
              </span>
            </div>

            <p className="mt-4 text-[0.875rem] leading-relaxed text-ink">
              {pt ? activeSection.bodyPt : activeSection.bodyEn}
            </p>

            <div className="mt-5 grid gap-4 md:grid-cols-2">
              <div className="rounded-lg border border-line bg-bg p-4">
                <h3 className="text-[0.76rem] font-semibold text-ink">{t("howTo")}</h3>
                <ol className="mt-2.5 list-decimal space-y-2 pl-4 text-[0.78rem] leading-relaxed text-muted">
                  {(pt ? activeSection.howToPt : activeSection.howToEn).map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
              </div>

              {activeSection.examples.length > 0 && (
                <div className="rounded-lg border border-line bg-bg p-4">
                  <h3 className="text-[0.76rem] font-semibold text-ink">{t("examples")}</h3>
                  <ul className="mt-2.5 space-y-2.5">
                    {activeSection.examples.map((ex) => (
                      <li key={ex.titleEn} className="text-[0.78rem]">
                        <p className="font-medium text-ink">
                          {pt ? ex.titlePt : ex.titleEn}
                        </p>
                        <p className="mt-0.5 leading-relaxed text-muted">
                          {pt ? ex.bodyPt : ex.bodyEn}
                        </p>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            {(activeSection.uncertaintyPt || activeSection.uncertaintyEn) && (
              <p className="mt-4 rounded-lg border border-line bg-bg px-3.5 py-2.5 text-[0.78rem] text-muted">
                <strong className="text-ink">{t("uncertainty")}: </strong>
                {pt ? activeSection.uncertaintyPt : activeSection.uncertaintyEn}
              </p>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-line pt-3">
              <span className="font-mono text-[0.68rem] text-faint">{t("sources")}:</span>
              {activeSection.sources.map((src) => (
                <a
                  key={src.url + src.labelEn}
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-md border border-line bg-bg px-2.5 py-1 text-[0.74rem] font-medium text-ink transition hover:border-line-strong"
                >
                  {pt ? src.labelPt : src.labelEn} ↗
                </a>
              ))}
            </div>
          </article>
        )}
      </div>

      {/* Perguntas Frequentes (2 colunas limpas) */}
      <section>
        <h3 className="font-display text-title text-ink">{t("faq")}</h3>
        <div className="mt-3 grid gap-2.5 md:grid-cols-2">
          {c.faq.map((f) => (
            <details
              key={f.qEn}
              className="group rounded-xl border border-line bg-surface px-4 py-3 open:border-line-strong"
            >
              <summary className="cursor-pointer list-none text-[0.82rem] font-medium text-ink">
                {pt ? f.qPt : f.qEn}
              </summary>
              <p className="mt-2 text-[0.78rem] leading-relaxed text-muted">
                {pt ? f.aPt : f.aEn}
              </p>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}
