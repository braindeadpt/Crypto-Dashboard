"use client";

import { Link } from "@/i18n/navigation";
import {
  LOW_CONFIDENCE,
  READING_METHOD_ANCHOR,
  type ReadingSet,
} from "@/lib/reading";
import { cn } from "@/lib/format";
import { useLocale, useTranslations } from "next-intl";
import { Fragment, useState } from "react";

/**
 * A manchete verificável (R5) — cada afirmação abre o recibo da leitura que
 * a sustenta. Extraída do antigo HeroPanel para a célula `btc` da Sala:
 * mesma lógica, a tipografia é decidida pelo pai via className.
 */
export function HeadlineClaims({
  readings,
  className,
  maxClaims,
}: {
  readings: ReadingSet;
  className?: string;
  /** F2b — a Sala mostra no máximo 2 afirmações na manchete. */
  maxClaims?: number;
}) {
  const t = useTranslations("readings");
  const locale = useLocale();
  const isPt = locale === "pt";
  const [openClaim, setOpenClaim] = useState<number | null>(null);
  const claims = (readings.headlineClaims ?? []).slice(0, maxClaims);
  const caveat = isPt ? readings.headlineCaveatPt : readings.headlineCaveatEn;

  return (
    <div>
      <h1 className={cn("text-left text-ink [text-wrap:pretty]", className)}>
        {claims.length
          ? claims.map((c, i) => (
              <Fragment key={i}>
                {i > 0 && " "}
                <button
                  type="button"
                  aria-expanded={openClaim === i}
                  aria-label={`${t("claimAria")}: ${isPt ? c.textPt : c.textEn}`}
                  onClick={() => setOpenClaim(openClaim === i ? null : i)}
                  className={cn(
                    "claim-mark cursor-pointer text-left transition-colors hover:text-accent-2",
                    openClaim === i && "text-accent-2",
                  )}
                  style={{ font: "inherit", letterSpacing: "inherit" }}
                >
                  {isPt ? c.textPt : c.textEn}
                  <sup
                    aria-hidden
                    className="ml-1 font-mono text-[0.42em] font-medium text-accent-2"
                  >
                    {i + 1}
                  </sup>
                </button>
              </Fragment>
            ))
          : isPt
            ? readings.headlinePt
            : readings.headlineEn}
        {caveat ? ` ${caveat}` : ""}
      </h1>
      {openClaim != null && claims[openClaim] && (
        <div className="max-w-xl text-left">
          <ClaimReceipt reading={readings[claims[openClaim].reading]} />
        </div>
      )}
    </div>
  );
}

/**
 * O rasto auditável de uma leitura — ingredientes, lacunas e a regra
 * publicada (partilhado com o recibo da manchete).
 */
export function ReadingAuditBody({
  reading,
}: {
  reading: ReadingSet["direction"];
}) {
  const t = useTranslations("readings");
  const locale = useLocale();
  const isPt = locale === "pt";
  return (
    <>
      <ul>
        {reading.contributors.map((c) => (
          <li
            key={c.id}
            className="flex items-baseline justify-between gap-3 border-b border-line/60 px-2 py-1 text-meta last:border-0"
          >
            <span className="min-w-0">
              <span className="text-ink">
                {isPt ? c.labelPt : c.labelEn}
              </span>
              {c.detailPt && (
                <span className="ml-1.5 text-faint">
                  {isPt ? c.detailPt : c.detailEn}
                </span>
              )}
            </span>
            <span
              className={`shrink-0 font-mono tabular-nums ${
                c.points >= 0 ? "text-up" : "text-down"
              }`}
            >
              {c.points > 0 ? "+" : ""}
              {c.points}
            </span>
          </li>
        ))}
        {reading.gaps.map((g) => (
          <li
            key={g.id}
            className="flex items-baseline justify-between gap-3 border-b border-line/60 px-2 py-1 text-meta last:border-0"
          >
            <span className="min-w-0">
              <span className="text-faint">
                {isPt ? g.labelPt : g.labelEn}
              </span>
              <span className="ml-1.5 text-warn">{t("auditMissing")}</span>
            </span>
            <span className="shrink-0 font-mono tabular-nums text-faint">
              {t("auditWeight", { weight: g.weight })}
            </span>
          </li>
        ))}
      </ul>
      <p className="flex items-baseline justify-between gap-3 border-t border-line px-2 py-1.5 text-meta text-faint">
        <span>
          {t("auditCoverage", {
            pct: Math.round(reading.confidence * 100),
          })}
        </span>
        <Link
          href={`/metodologia#${READING_METHOD_ANCHOR[reading.id]}`}
          className="text-accent-2 transition hover:text-accent"
        >
          {t("auditMethod")}
        </Link>
      </p>
    </>
  );
}

function ClaimReceipt({ reading }: { reading: ReadingSet["direction"] }) {
  const t = useTranslations("readings");
  const isPt = useLocale() === "pt";
  const isRisk = reading.id === "risk";
  return (
    <div
      className="mt-3 max-w-xl border border-line bg-surface"
      data-testid="claim-receipt"
    >
      <p className="flex items-baseline justify-between gap-3 border-b border-line px-2 py-2">
        <span className="text-label text-faint">
          {t(`${reading.id}.label`)} — {t("claimReceipt")}
        </span>
        <span className="font-mono text-meta tabular-nums text-ink">
          {isRisk
            ? reading.value
            : `${reading.value > 0 ? "+" : ""}${reading.value}`}
        </span>
      </p>
      <ReadingAuditBody reading={reading} />
      {reading.confidence > 0 && reading.confidence < LOW_CONFIDENCE && (
        <p className="px-2 py-1.5 text-meta text-warn">
          {t("partial", {
            missing: reading.gaps
              .map((g) => (isPt ? g.labelPt : g.labelEn))
              .join(", "),
          })}
        </p>
      )}
    </div>
  );
}
