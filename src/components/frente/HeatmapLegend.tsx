"use client";

import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { formatNumber, type FormatLocale } from "@/lib/format";
import type { HeatmapData } from "@/lib/frente/heatmapTypes";
import type { FrenteCoin } from "@/lib/frente/coins";

/**
 * Legenda do campo de calor — rótulo permanente "modelo estimado" (regra
 * nº1: nunca apresentar estimativa como medição), totais acima/abaixo
 * e ligação à metodologia publicada.
 */
export function HeatmapLegend({
  heatmap,
  coin,
}: {
  heatmap: HeatmapData | null;
  coin: FrenteCoin;
}) {
  const t = useTranslations("frente");
  const locale = useLocale();
  const fl: FormatLocale = locale === "pt" ? "pt" : "en";

  const usd = (n: number) =>
    formatNumber(n, fl, { compact: true, currency: "USD", decimals: 1 });

  if (!heatmap) {
    return (
      <div className="pointer-events-none absolute bottom-2 left-3 z-10">
        <span className="font-mono text-[0.5625rem] uppercase tracking-wider text-faint">
          {t("heatUnavailable", { coin })}
        </span>
      </div>
    );
  }

  const total = heatmap.totalLongsUsd + heatmap.totalShortsUsd;
  const longFrac = total > 0 ? heatmap.totalLongsUsd / total : 0.5;

  return (
    <div className="pointer-events-none absolute bottom-7 left-3 z-10 flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <span className="font-mono text-[0.5625rem] uppercase tracking-wider text-faint">
          {heatmap.model === "volume-proxy"
            ? t("heatLabelProxy")
            : t("heatLabelModel")}
        </span>
        <Link
          href="/metodologia"
          className="pointer-events-auto font-mono text-[0.5625rem] uppercase tracking-wider text-accent underline decoration-dotted underline-offset-2 hover:decoration-solid"
        >
          {t("heatMethodologyLink")}
        </Link>
      </div>
      {/* Barra acima/abaixo — shorts em cima do preço, longs em baixo. */}
      <div className="flex items-center gap-2">
        <span className="num text-[0.625rem] text-down">
          ▲ {usd(heatmap.totalShortsUsd)}
        </span>
        <div
          className="flex h-1 w-24 overflow-hidden border border-line"
          role="img"
          aria-label={t("heatBalanceAria", {
            shorts: usd(heatmap.totalShortsUsd),
            longs: usd(heatmap.totalLongsUsd),
          })}
        >
          <div
            className="h-full bg-[var(--down)]"
            style={{ width: `${(1 - longFrac) * 100}%`, opacity: 0.8 }}
          />
          <div
            className="h-full bg-[var(--up)]"
            style={{ width: `${longFrac * 100}%`, opacity: 0.8 }}
          />
        </div>
        <span className="num text-[0.625rem] text-up">
          ▼ {usd(heatmap.totalLongsUsd)}
        </span>
      </div>
    </div>
  );
}
