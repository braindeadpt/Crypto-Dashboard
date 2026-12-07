"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { formatNumber, type FormatLocale } from "@/lib/format";
import type { FrenteContextSeed, FrentePerpSeed } from "@/lib/frente/seeds";
import type { LqBattleState } from "@/lib/hooks/useLiquidateBattle";

const FLOW_WINDOWS = ["5", "15", "60", "240"] as const;
type FlowWin = (typeof FLOW_WINDOWS)[number];

function winLabel(k: FlowWin) {
  if (k === "240") return "4H";
  if (k === "60") return "1H";
  return `${k}M`;
}

function SemiGauge({
  ratio,
  needleColor = "#f2efe4",
  leftColor = "#f0485e",
  rightColor = "#1ee396",
}: {
  /** 0 (extremo esquerdo) a 1 (extremo direito) */
  ratio: number;
  needleColor?: string;
  leftColor?: string;
  rightColor?: string;
}) {
  const clamped = Math.max(0.03, Math.min(0.97, ratio));
  const deg = -90 + clamped * 180;
  return (
    <svg viewBox="0 0 110 62" className="wz-tach" aria-hidden="true">
      <path
        d="M 10 54 A 45 45 0 0 1 54 9.5"
        fill="none"
        stroke={leftColor}
        strokeWidth="7"
        opacity="0.82"
      />
      <path
        d="M 56 9.5 A 45 45 0 0 1 100 54"
        fill="none"
        stroke={rightColor}
        strokeWidth="7"
        opacity="0.82"
      />
      <g
        className="vital-needle"
        style={{ transform: `rotate(${deg}deg)`, transformOrigin: "55px 54px" }}
      >
        <line
          x1="55"
          y1="54"
          x2="55"
          y2="16"
          stroke={needleColor}
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <circle cx="55" cy="54" r="4" fill={needleColor} />
      </g>
    </svg>
  );
}

/**
 * TACTICAL TELEMETRY DECK — coluna direita superior ao estilo liquidate.fun:
 * 1. Open Interest + Funding anualizado + barra Longs/Shorts
 * 2. Order Flow (Perps & Spot) com velocímetros semicirculares animados
 * 3. Medo & Ganância (velocímetro) + Dominância BTC + Cap/Vol 24h + ETF
 */
export function TacticalTelemetryRail({
  battle,
  seed,
  context,
  liveFunding,
  liveOi,
}: {
  battle: LqBattleState;
  seed: FrentePerpSeed;
  context: FrenteContextSeed;
  liveFunding: number | null;
  liveOi: number | null;
}) {
  const t = useTranslations("vitals");
  const tf = useTranslations("frente");
  const locale = useLocale();
  const fl: FormatLocale = locale === "pt" ? "pt" : "en";
  const [flowWin, setFlowWin] = useState<FlowWin>("15");

  const funding = liveFunding ?? seed.fundingAnnualized;
  const oi = liveOi ?? seed.openInterestUsd;

  const w = battle.flowWindows[flowWin];
  const perpBuy = w?.b ?? 0;
  const perpSell = w?.s ?? 0;
  const perpTot = perpBuy + perpSell;
  const perpRatio = perpTot > 0 ? perpBuy / perpTot : 0.5;
  const perpNet = perpBuy - perpSell;

  const spotBuy = w?.sb ?? 0;
  const spotSell = w?.ss ?? 0;
  const spotTot = spotBuy + spotSell;
  const spotRatio = spotTot > 0 ? spotBuy / spotTot : 0.5;

  const fng = context.fearGreedValue;
  const fngRatio = fng != null ? fng / 100 : 0.5;
  const fngText = (() => {
    const k = (context.fearGreedClassification ?? "").toLowerCase().replace(/\s+/g, "");
    if (k === "extremefear") return tf("fngExtremeFear");
    if (k === "fear") return tf("fngFear");
    if (k === "neutral") return tf("fngNeutral");
    if (k === "greed") return tf("fngGreed");
    if (k === "extremegreed") return tf("fngExtremeGreed");
    return "—";
  })();

  const lsRatio = seed.longShortRatio;
  const longAccPct = lsRatio != null ? Math.round((lsRatio / (1 + lsRatio)) * 100) : 50;

  return (
    <div className="wz-telemetry" data-testid="market-vitals-dock">
      {/* Bloco 1: Open Interest & Funding */}
      <section className="wz-card wz-tele-block" title={t("levTooltip")}>
        <header className="wz-card-head">
          <span className="wz-card-title">OPEN INTEREST</span>
          <span className="wz-card-sub">
            {funding != null
              ? `${funding >= 0 ? "+" : ""}${formatNumber(funding, fl, { decimals: 1 })}%/a`
              : "—"}
          </span>
        </header>
        <div className="wz-oi-row">
          <strong className="wz-big-num">
            {oi != null
              ? formatNumber(oi, fl, { compact: true, currency: "USD", decimals: 1 })
              : "—"}
          </strong>
          {seed.oiChange24hPct != null && (
            <span className={`wz-tag ${seed.oiChange24hPct >= 0 ? "is-up" : "is-down"}`}>
              {seed.oiChange24hPct >= 0 ? "▲" : "▼"}
              {formatNumber(Math.abs(seed.oiChange24hPct), fl, { decimals: 1 })}% 24H
            </span>
          )}
        </div>
        <div className="wz-split-bar" aria-hidden="true">
          <div className="is-up" style={{ width: `${longAccPct}%` }} />
          <div className="is-down" style={{ width: `${100 - longAccPct}%` }} />
        </div>
        <div className="wz-split-labels">
          <span className="is-up">{longAccPct}% LONGS</span>
          <span className="is-down">{100 - longAccPct}% SHORTS</span>
        </div>
      </section>

      {/* Bloco 2: Order Flow (Perps + Spot) com velocímetros semicirculares */}
      <section className="wz-card wz-tele-block" data-testid="pressure-panel">
        <header className="wz-card-head">
          <span className="wz-card-title">ORDER FLOW</span>
          <div className="wz-mini-tabs" role="group" aria-label={tf("pressureWindowsAria")}>
            {FLOW_WINDOWS.map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={flowWin === k}
                onClick={() => setFlowWin(k)}
                className={flowWin === k ? "is-active" : ""}
              >
                {winLabel(k)}
              </button>
            ))}
          </div>
        </header>

        <div className="wz-dual-tach">
          <div className="wz-tach-col">
            <span className="wz-tach-label">PERPS</span>
            <SemiGauge ratio={perpRatio} />
            <div className="wz-tach-nums">
              <span className="is-up">
                ▲ {formatNumber(perpBuy, fl, { compact: true, currency: "USD", decimals: 1 })}
              </span>
              <span className="is-down">
                ▼ {formatNumber(perpSell, fl, { compact: true, currency: "USD", decimals: 1 })}
              </span>
            </div>
          </div>

          <div className="wz-tach-col">
            <span className="wz-tach-label">SPOT</span>
            <SemiGauge ratio={spotRatio} />
            <div className="wz-tach-nums">
              <span className="is-up">
                ▲ {formatNumber(spotBuy, fl, { compact: true, currency: "USD", decimals: 1 })}
              </span>
              <span className="is-down">
                ▼ {formatNumber(spotSell, fl, { compact: true, currency: "USD", decimals: 1 })}
              </span>
            </div>
          </div>
        </div>

        <div className="wz-kv-row">
          <span>Saldo perps ({winLabel(flowWin)})</span>
          <strong className={perpNet >= 0 ? "is-up" : "is-down"}>
            {perpNet >= 0 ? "+" : "-"}
            {formatNumber(Math.abs(perpNet), fl, { compact: true, currency: "USD", decimals: 1 })}
          </strong>
        </div>
      </section>

      {/* Bloco 3: Medo & Ganância + Dominância + Cap & Volume 24h */}
      <section className="wz-card wz-tele-block">
        <header className="wz-card-head">
          <span className="wz-card-title">{t("fngTitle")}</span>
          <Link href="/mercado" className="wz-card-link">
            BTC.D{" "}
            {context.btcDominance != null
              ? `${formatNumber(context.btcDominance, fl, { decimals: 1 })}%`
              : "—"}
          </Link>
        </header>

        <div className="wz-fng-grid">
          <Link href="/fluxos" className="wz-fng-dial" title={t("fngTooltip")}>
            <SemiGauge
              ratio={fngRatio}
              leftColor="#f0485e"
              rightColor="#1ee396"
              needleColor="#e5be5c"
            />
            <div className="wz-fng-score">
              <strong>{fng ?? "—"}</strong>
              <span>{fngText}</span>
            </div>
          </Link>

          <div className="wz-macro-stats">
            <div className="wz-kv-row" title={t("capTooltip")}>
              <span>{t("capTitle")}</span>
              <strong>
                {context.totalMarketCap != null
                  ? formatNumber(context.totalMarketCap, fl, {
                      compact: true,
                      currency: "USD",
                      decimals: 2,
                    })
                  : "—"}
              </strong>
            </div>
            <div className="wz-kv-row">
              <span>{t("vol24h")}</span>
              <strong>
                {context.totalVolume24h != null
                  ? formatNumber(context.totalVolume24h, fl, {
                      compact: true,
                      currency: "USD",
                      decimals: 1,
                    })
                  : "—"}
              </strong>
            </div>
            <div className="wz-kv-row">
              <span>ETF Spot</span>
              <strong
                className={
                  context.etfNetFlowUsdM == null
                    ? ""
                    : context.etfNetFlowUsdM >= 0
                      ? "is-up"
                      : "is-down"
                }
              >
                {context.etfNetFlowUsdM != null
                  ? `${context.etfNetFlowUsdM >= 0 ? "+" : "-"}${formatNumber(
                      Math.abs(context.etfNetFlowUsdM),
                      fl,
                      { decimals: 0 },
                    )}M$`
                  : "—"}
              </strong>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
