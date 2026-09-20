"use client";

import { Correntes } from "@/components/board/Correntes";
import { RegimeHistory } from "@/components/board/RegimeHistory";
import { Pulso } from "@/components/instrument/Pulso";
import { WatchlistPanel } from "@/components/watchlist/WatchlistPanel";
import { useHistoryContexts } from "@/components/history/MetricHistoryHint";
import type { CorrentesData } from "@/lib/history/correntes";
import type { RegimeDay } from "@/lib/regime/history";
import type { RegimeResult } from "@/lib/types";
import { useTranslations } from "next-intl";

/**
 * Mesa extras (F2) — os blocos que saíram da entrada vivem aqui:
 * radar do Pulso, histórico de regime, Correntes e a watchlist local.
 */
export function MesaExtras({
  regime,
  regimeDays,
  regimeUpdatedAt,
  correntes,
}: {
  regime: RegimeResult;
  regimeDays: RegimeDay[];
  regimeUpdatedAt: string | null;
  correntes: CorrentesData | null;
}) {
  const t = useTranslations("mesaExtras");
  const hist = useHistoryContexts();

  return (
    <div className="obs-shell section-pad mt-6 space-y-6 border-t border-line pt-6">
      <section>
        <h2 className="text-label text-faint">{t("radar")}</h2>
        <Pulso regime={regime} hist={hist} />
      </section>
      <RegimeHistory days={regimeDays} updatedAt={regimeUpdatedAt} />
      {correntes && <Correntes data={correntes} />}
      <WatchlistPanel />
    </div>
  );
}
