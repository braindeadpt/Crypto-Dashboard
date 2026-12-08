"use client";

import { useState } from "react";
import { useExpertise } from "@/components/expertise/ExpertiseProvider";
import { AtlasDiagram } from "@/components/atlas/AtlasDiagram";
import { AtlasIndex } from "@/components/desk/AtlasIndex";
import { CycleDesk } from "@/components/desk/CycleDesk";
import { PortugalDesk } from "@/components/desk/PortugalDesk";
import { SegurancaDesk } from "@/components/desk/SegurancaDesk";
import { Link } from "@/i18n/navigation";
import { ATLAS } from "@/lib/content/atlas";
import type { CycleSnapshot } from "@/lib/types";
import { useLocale, useTranslations } from "next-intl";

type Props = {
  cycle: CycleSnapshot | null;
};

type LearnTab = "portugal" | "cycle" | "atlas" | "security";

/**
 * APRENDER — Literacia Crypto + Enquadramento Legal & Fiscal Português.
 * Organizado em 4 separadores limpos em Carbono Neutro + Platina para que
 * o utilizador chegue à fiscalidade portuguesa, ciclo, Atlas ou segurança num clique.
 */
export function ContextoDesk({ cycle }: Props) {
  const t = useTranslations("contexto");
  const locale = useLocale();
  const isPt = locale === "pt";
  const { show } = useExpertise();
  const [tab, setTab] = useState<LearnTab>("portugal");

  const tabs: readonly { id: LearnTab; label: string }[] = [
    { id: "portugal", label: isPt ? "Legal & Fiscal PT" : "Portugal Tax & Law" },
    { id: "cycle", label: isPt ? "Ciclo BTC" : "BTC Cycle" },
    { id: "atlas", label: "Atlas" },
    { id: "security", label: isPt ? "Segurança" : "Security" },
  ];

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
            {tabs.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={tab === item.id}
                onClick={() => setTab(item.id)}
                className={`rounded-lg px-3.5 py-1.5 text-[0.8125rem] font-medium transition ${
                  tab === item.id
                    ? "bg-ink text-bg"
                    : "text-muted hover:text-ink"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {tab === "portugal" && <PortugalDesk />}

      {tab === "cycle" &&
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
                        <AtlasDiagram
                          slug={c.slug}
                          title={title}
                          className="mb-3 max-w-none"
                        />
                        <span className="font-medium text-ink">{title}</span>
                      </Link>
                    </li>
                  );
                })}
            </ul>
          </div>
        ))}

      {tab === "security" && <SegurancaDesk />}
    </div>
  );
}
