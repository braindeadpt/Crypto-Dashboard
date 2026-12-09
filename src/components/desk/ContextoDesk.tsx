"use client";

import { useExpertise } from "@/components/expertise/ExpertiseProvider";
import { AtlasDiagram } from "@/components/atlas/AtlasDiagram";
import { GuidePath, type GuideStep } from "@/components/aprender/GuidePath";
import { AtlasIndex } from "@/components/desk/AtlasIndex";
import { CycleDesk } from "@/components/desk/CycleDesk";
import { EntropyInstrument } from "@/components/seguranca/EntropyInstrument";
import { PhishingQuiz } from "@/components/seguranca/PhishingQuiz";
import { Link } from "@/i18n/navigation";
import { ATLAS } from "@/lib/content/atlas";
import { SEGURANCA_CONTENT } from "@/lib/content/seguranca";
import { TECNOLOGIAS_CONTENT } from "@/lib/content/tecnologias";
import { useHashTab } from "@/lib/hooks/useHashTab";
import type { CycleSnapshot } from "@/lib/types";
import { useLocale, useTranslations } from "next-intl";

type Props = {
  cycle: CycleSnapshot | null;
};

const TABS = ["autocustodia", "tecnologias", "ciclo", "atlas"] as const;
type LearnTab = (typeof TABS)[number];
// ligações antigas: #seguranca e #security caem na autocustódia
const TAB_ALIASES: Partial<Record<string, LearnTab>> = { seguranca: "autocustodia", security: "autocustodia" };

/**
 * APRENDER — literacia para guardar o que é teu e perceber o que usas.
 *
 * Autocustódia (percurso de 7 passos: perceber → criar → escolher → guardar →
 * partilhar → usar → herdar), Tecnologias, Ciclo BTC e Atlas. A parte legal e
 * fiscal portuguesa vive na Carteira, ao lado do que a pessoa tem.
 */
export function ContextoDesk({ cycle }: Props) {
  const t = useTranslations("contexto");
  const locale = useLocale();
  const isPt = locale === "pt";
  const { show } = useExpertise();
  const [tab, setTab] = useHashTab(TABS, "autocustodia", TAB_ALIASES);

  const labels: Record<LearnTab, string> = {
    autocustodia: t("tabCustody"),
    tecnologias: t("tabTech"),
    ciclo: t("tabCycle"),
    atlas: "Atlas",
  };

  const sec = (id: string) => SEGURANCA_CONTENT.sections.find((s) => s.id === id)!;
  const walletBridge = (text: string) => (
    <Link
      href="/ferramentas"
      className="block max-w-3xl border-l-4 border-ink px-4 py-3 text-[0.9375rem] font-medium text-ink transition hover:bg-[var(--surface-2)]"
    >
      {text}
    </Link>
  );

  const custodySteps: GuideStep[] = SEGURANCA_CONTENT.path.map((p) => ({
    id: p.id,
    titlePt: p.titlePt,
    titleEn: p.titleEn,
    sections: p.sections.map(sec),
    tool: "tool" in p ? (p.tool === "entropy" ? <EntropyInstrument /> : <PhishingQuiz />) : undefined,
    bridge: p.id === "usar" ? walletBridge(t("bridgeApprovals")) : undefined,
  }));

  const techSteps: GuideStep[] = TECNOLOGIAS_CONTENT.sections.map((s) => ({
    id: s.id,
    titlePt: s.titlePt,
    titleEn: s.titleEn,
    sections: [s],
    bridge: s.id === "modelos" ? walletBridge(t("bridgeUtxo")) : undefined,
  }));

  return (
    <div className="enter pb-16">
      <div className="obs-shell section-pad pt-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
          <header className="max-w-2xl">
            <h1 className="font-display text-display text-ink">{t("title")}</h1>
            <p className="mt-1.5 text-body text-muted">{t("subtitle")}</p>
          </header>

          <div
            className="inline-flex flex-wrap gap-1 rounded-xl border border-line bg-surface p-1"
            role="tablist"
            aria-label={t("title")}
          >
            {TABS.map((id) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
                className={`rounded-lg px-3.5 py-1.5 text-[0.8125rem] font-medium transition ${
                  tab === id ? "bg-ink text-bg" : "text-muted hover:text-ink"
                }`}
              >
                {labels[id]}
              </button>
            ))}
          </div>
        </div>
      </div>

      {tab === "autocustodia" && (
        <GuidePath
          testId="aprender-autocustodia"
          title={t("custodyTitle")}
          subtitle={t("custodySubtitle")}
          disclaimer={isPt ? SEGURANCA_CONTENT.disclaimerPt : SEGURANCA_CONTENT.disclaimerEn}
          reviewedAt={SEGURANCA_CONTENT.reviewedAt}
          steps={custodySteps}
        />
      )}

      {tab === "tecnologias" && (
        <GuidePath
          testId="aprender-tecnologias"
          title={t("techTitle")}
          subtitle={t("techSubtitle")}
          disclaimer={isPt ? TECNOLOGIAS_CONTENT.disclaimerPt : TECNOLOGIAS_CONTENT.disclaimerEn}
          reviewedAt={TECNOLOGIAS_CONTENT.reviewedAt}
          steps={techSteps}
        />
      )}

      {tab === "ciclo" &&
        (cycle ? (
          <CycleDesk cycle={cycle} />
        ) : (
          <p className="obs-shell section-pad py-10 text-muted">{t("noCycle")}</p>
        ))}

      {tab === "atlas" &&
        (show("atlasFull") ? (
          <AtlasIndex />
        ) : (
          <div className="obs-shell section-pad pt-8">
            <h2 className="font-display text-title text-ink">{t("atlasTitle")}</h2>
            <p className="mt-1 text-meta text-muted">{t("atlasHint")}</p>
            <ul className="mt-6 grid gap-4 sm:grid-cols-2 md:grid-cols-3">
              {ATLAS.filter((c) => c.level === "beginner")
                .slice(0, 6)
                .map((c) => {
                  const title = isPt ? c.titlePt : c.titleEn;
                  return (
                    <li key={c.slug}>
                      <Link
                        href={`/atlas/${c.slug}`}
                        className="block rounded-xl border border-line bg-surface p-4 transition hover:border-line-strong"
                      >
                        <AtlasDiagram slug={c.slug} title={title} className="mb-3 max-w-none" />
                        <span className="font-medium text-ink">{title}</span>
                      </Link>
                    </li>
                  );
                })}
            </ul>
          </div>
        ))}
    </div>
  );
}
