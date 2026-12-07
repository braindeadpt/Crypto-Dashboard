"use client";

import { useMemo } from "react";
import { useLocale, useTranslations } from "next-intl";
import { formatNumber, type FormatLocale } from "@/lib/format";
import type { LqBattleState, LqHeatProfile } from "@/lib/hooks/useLiquidateBattle";
import type { FrenteCoin } from "@/lib/frente/coins";

function heatNear(heat: LqHeatProfile | null, price: number | null) {
  if (!heat?.grid || !Array.isArray(heat.live) || !price) return { below: null, above: null };
  const band = 0.03;
  const scale = heat.grid.step / Math.max(1, heat.grid.unit || 100);
  let below = 0;
  let above = 0;
  for (let r = 0; r < Math.min(heat.grid.n, heat.live.length); r++) {
    const p = heat.grid.pTop - r * heat.grid.step;
    const usd = (heat.live[r] || 0) * scale;
    if (p < price && p >= price * (1 - band)) below += usd;
    if (p > price && p <= price * (1 + band)) above += usd;
  }
  return { below, above };
}

/**
 * LEITURA EM DIRECTO — barra táctica enquadrada ACIMA do campo de batalha
 * (como o "THE READ" da liquidate.fun/flow), sem nunca colidir com o gráfico.
 */
export function BattleNarrative({
  coin,
  price,
  battle,
}: {
  coin: FrenteCoin;
  price: number | null;
  change24h: number | null;
  battle: LqBattleState;
}) {
  const t = useTranslations("frente");
  const locale = useLocale();
  const fl: FormatLocale = locale === "pt" ? "pt" : "en";

  const risk = useMemo(() => heatNear(battle.heat, price), [battle.heat, price]);
  const cas = battle.casualties;
  const longs24 = cas?.L24 ?? null;
  const shorts24 = cas?.S24 ?? null;

  const fmtRisk = (v: number | null) =>
    v == null ? "—" : formatNumber(v, fl, { compact: true, currency: "USD", decimals: 1 });

  let sentence = t("battleSentenceFallback");
  if (longs24 != null && shorts24 != null && risk.below != null && risk.above != null) {
    const longDominant = longs24 > shorts24 * 1.12;
    const shortDominant = shorts24 > longs24 * 1.12;
    const wiped = longDominant
      ? formatNumber(longs24, fl, { compact: true, currency: "USD", decimals: 1 })
      : shortDominant
        ? formatNumber(shorts24, fl, { compact: true, currency: "USD", decimals: 1 })
        : formatNumber(longs24 + shorts24, fl, { compact: true, currency: "USD", decimals: 1 });
    sentence = longDominant
      ? t("battleSentenceLongs", { wiped, risk: fmtRisk(risk.below) })
      : shortDominant
        ? t("battleSentenceShorts", { wiped, risk: fmtRisk(risk.above) })
        : t("battleSentenceBoth", {
            wiped,
            longs: fmtRisk(risk.below),
            shorts: fmtRisk(risk.above),
          });
  }

  return (
    <div className="wz-read-bar" data-testid="battle-narrative">
      <span className="wz-read-tag">LEITURA · {coin}</span>
      <h1 className="wz-read-text">{sentence}</h1>
      <div className="wz-read-risk" aria-label={t("battleRiskAria")}>
        <span className="is-down" title={t("battleLongRiskHint")}>
          ▼ {fmtRisk(risk.below)} LONGS
        </span>
        <span className="is-up" title={t("battleShortRiskHint")}>
          ▲ {fmtRisk(risk.above)} SHORTS
        </span>
        <span
          className="wz-read-help"
          title={t("battleExplainer")}
          aria-label={t("battleExplainer")}
        >
          ?
        </span>
      </div>
    </div>
  );
}
