"use client";

import { useLocale, useTranslations } from "next-intl";
import { formatNumber, type FormatLocale } from "@/lib/format";
import type { FrenteCoin } from "@/lib/frente/coins";
import type { FrenteContextSeed, FrentePerpSeed } from "@/lib/frente/seeds";
import { CoinSwitcher } from "./CoinSwitcher";

export type WarzoneMode = "battle" | "flow" | "intel";

/**
 * CLAREZA WARZONE TOP BAR — Obsidiana Azul + Ciano Eléctrico.
 * Moedas live + Preço + Selector de 3 Modos (BATALHA | ORDER FLOW | INTEL) +
 * Métricas vitais (OI Global, Funding, F&G, BTC.D) + Modo Calmo.
 */
export function ContextStrip({
  coin,
  onCoinChange,
  mode,
  onModeChange,
  seed,
  livePrice,
  liveFundingAnnualized,
  liveOiUsd,
  context,
  calmMode,
  onToggleCalm,
}: {
  coin: FrenteCoin;
  onCoinChange: (c: FrenteCoin) => void;
  mode: WarzoneMode;
  onModeChange: (m: WarzoneMode) => void;
  seed: FrentePerpSeed;
  livePrice: number | null;
  liveFundingAnnualized: number | null;
  liveOiUsd: number | null;
  context: FrenteContextSeed;
  updatedAt: string | null;
  calmMode: boolean;
  onToggleCalm: () => void;
}) {
  const t = useTranslations("frente");
  const locale = useLocale();
  const fl: FormatLocale = locale === "pt" ? "pt" : "en";
  const funding = liveFundingAnnualized ?? seed.fundingAnnualized;
  const oi = liveOiUsd ?? seed.openInterestUsd;
  const chg = seed.change24h;

  return (
    <div className="wz-topbar">
      <CoinSwitcher coin={coin} onChange={onCoinChange} />

      <div className="wz-topbar-price">
        <strong data-testid="warzone-price">
          {livePrice != null
            ? formatNumber(livePrice, fl, {
                decimals: livePrice >= 1000 ? 1 : livePrice >= 10 ? 2 : 3,
                currency: "USD",
              })
            : "—"}
        </strong>
        {chg != null && (
          <span className={chg >= 0 ? "is-up" : "is-down"}>
            {chg >= 0 ? "▲" : "▼"}
            {formatNumber(Math.abs(chg), fl, { decimals: 2 })}%
          </span>
        )}
      </div>

      {/* 3 Modos instantâneos */}
      <div className="wz-mode-tabs" role="tablist" aria-label="Modos da Warzone">
        {(
          [
            ["battle", "BATALHA"],
            ["flow", "ORDER FLOW"],
            ["intel", "INTEL & MERCADO"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={mode === k}
            onClick={() => onModeChange(k)}
            className={`wz-mode-tab${mode === k ? " is-active" : ""}`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Telemetria compacta sempre visível */}
      <div className="wz-topbar-metrics">
        <span title={t("hintOi")}>
          OI{" "}
          <strong>
            {oi != null
              ? formatNumber(oi, fl, { compact: true, currency: "USD", decimals: 1 })
              : "—"}
          </strong>
        </span>
        <span title={t("hintFunding")}>
          FUND{" "}
          <strong className={funding != null && funding < 0 ? "is-down" : "is-up"}>
            {funding != null ? `${formatNumber(funding, fl, { decimals: 1 })}%` : "—"}
          </strong>
        </span>
        {context.fearGreedValue != null && (
          <span>
            F&amp;G <strong>{context.fearGreedValue}</strong>
          </span>
        )}
        {context.btcDominance != null && (
          <span className="hidden xl:inline">
            BTC.D <strong>{formatNumber(context.btcDominance, fl, { decimals: 1 })}%</strong>
          </span>
        )}
      </div>

      <div className="wz-topbar-right">
        <button
          type="button"
          aria-pressed={calmMode}
          onClick={onToggleCalm}
          className={`wz-btn${calmMode ? " is-active" : ""}`}
          title={t("calmModeHint")}
        >
          {calmMode ? t("calmModeOn") : t("calmModeOff")}
        </button>
      </div>
    </div>
  );
}
