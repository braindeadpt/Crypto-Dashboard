"use client";

import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

/**
 * Teaser compacto para a /frente — as outras páginas linkam, não repetem
 * (regra de deduplicação). Uma linha, sem dados duplicados: a promessa do
 * que lá vive, com a seta de saída.
 */
export function FrenteTeaser() {
  const t = useTranslations("frente");
  return (
    <Link
      href="/frente"
      className="group mt-3 flex items-baseline justify-between gap-3 border border-line px-3 py-2 transition hover:border-accent"
    >
      {/* text-meta, não text-label — a casa proíbe text-transform: uppercase
          nas páginas (auditoria E8); o rótulo escreve-se em caixa natural. */}
      <span className="text-meta text-muted">
        <span className="font-medium text-ink transition group-hover:text-accent">
          {t("teaserTitle")}
        </span>{" "}
        — {t("teaserBody")}
      </span>
      <span className="font-mono text-[0.6875rem] text-accent transition group-hover:translate-x-0.5">
        →
      </span>
    </Link>
  );
}
