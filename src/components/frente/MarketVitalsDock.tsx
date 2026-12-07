"use client";

import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { formatNumber, type FormatLocale } from "@/lib/format";
import type { FrenteContextSeed, FrentePerpSeed } from "@/lib/frente/seeds";

function fngColor(val: number): string {
  if (val <= 25) return "var(--down)";
  if (val <= 45) return "var(--warn)";
  if (val <= 55) return "var(--muted)";
  return "var(--up)";
}

/**
 * MARKET VITALS DOCK — 4 instrumentos físicos animados (SVG) no fundo da Warzone.
 * Dão a qualquer utilizador — trader ou iniciante — o pulso completo do mercado
 * sem muros de texto: Medo & Ganância, Dominância, Cap & Volume 24h, Alavancagem & ETFs.
 */
export function MarketVitalsDock({
  context,
  seed,
  liveFunding,
  liveOi,
}: {
  context: FrenteContextSeed;
  seed: FrentePerpSeed;
  liveFunding: number | null;
  liveOi: number | null;
}) {
  const t = useTranslations("vitals");
  const tf = useTranslations("frente");
  const locale = useLocale();
  const fl: FormatLocale = locale === "pt" ? "pt" : "en";

  const fng = context.fearGreedValue;
  const fngAngle = fng != null ? -90 + (Math.max(0, Math.min(100, fng)) / 100) * 180 : 0;

  const fngLabel = (raw: string | null): string => {
    const key = (raw ?? "").toLowerCase().replace(/\s+/g, "");
    if (key === "extremefear") return tf("fngExtremeFear");
    if (key === "fear") return tf("fngFear");
    if (key === "neutral") return tf("fngNeutral");
    if (key === "greed") return tf("fngGreed");
    if (key === "extremegreed") return tf("fngExtremeGreed");
    return "—";
  };

  const btcDom = context.btcDominance;
  const ethDom = context.ethDominance ?? 0;
  const altsDom = btcDom != null ? Math.max(0, 100 - btcDom - ethDom) : null;

  const funding = liveFunding ?? seed.fundingAnnualized;
  const oi = liveOi ?? seed.openInterestUsd;
  // Normaliza funding anualizado (-50% a +50%) para 0..100 no barómetro
  const fundingPos =
    funding != null ? Math.max(4, Math.min(96, 50 + (funding / 50) * 46)) : 50;

  return (
    <section
      className="vitals-dock"
      aria-label={t("aria")}
      data-testid="market-vitals-dock"
    >
      {/* 1. Medo & Ganância — mostrador radial com agulha */}
      <Link
        href="/fluxos"
        className="vital-gauge"
        title={t("fngTooltip")}
      >
        <div className="vital-head">
          <span className="vital-label">{t("fngTitle")}</span>
          {context.fearGreedDelta != null && (
            <span className={`vital-delta ${context.fearGreedDelta >= 0 ? "is-up" : "is-down"}`}>
              {context.fearGreedDelta >= 0 ? "▲" : "▼"}
              {Math.abs(context.fearGreedDelta)}
            </span>
          )}
        </div>
        <div className="vital-dial-wrap">
          <svg viewBox="0 0 100 56" className="vital-dial" aria-hidden="true">
            <path
              d="M 10 50 A 40 40 0 0 1 90 50"
              fill="none"
              stroke="color-mix(in srgb, var(--line) 85%, transparent)"
              strokeWidth="7"
              strokeLinecap="butt"
            />
            <path
              d="M 10 50 A 40 40 0 0 1 32 15"
              fill="none"
              stroke="var(--down)"
              strokeWidth="7"
              opacity="0.72"
            />
            <path
              d="M 33 14.5 A 40 40 0 0 1 67 14.5"
              fill="none"
              stroke="var(--warn)"
              strokeWidth="7"
              opacity="0.58"
            />
            <path
              d="M 68 15 A 40 40 0 0 1 90 50"
              fill="none"
              stroke="var(--up)"
              strokeWidth="7"
              opacity="0.72"
            />
            {fng != null && (
              <g
                className="vital-needle"
                style={{
                  transform: `rotate(${fngAngle}deg)`,
                  transformOrigin: "50px 50px",
                }}
              >
                <line
                  x1="50"
                  y1="50"
                  x2="50"
                  y2="16"
                  stroke={fngColor(fng)}
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
                <circle cx="50" cy="50" r="3.6" fill={fngColor(fng)} />
              </g>
            )}
          </svg>
          <div className="vital-dial-val">
            <strong style={{ color: fng != null ? fngColor(fng) : undefined }}>
              {fng ?? "—"}
            </strong>
            <span>{fngLabel(context.fearGreedClassification)}</span>
          </div>
        </div>
      </Link>

      {/* 2. Dominância BTC / ETH / Alts */}
      <Link
        href="/mercado"
        className="vital-gauge"
        title={t("domTooltip")}
      >
        <div className="vital-head">
          <span className="vital-label">{t("domTitle")}</span>
          <span className="vital-sub">
            {btcDom != null && btcDom >= 55 ? t("domBtcSeason") : t("domBalanced")}
          </span>
        </div>
        <div className="vital-big">
          <strong>
            {btcDom != null ? `${formatNumber(btcDom, fl, { decimals: 1 })}%` : "—"}
          </strong>
          <span className="vital-unit">BTC.D</span>
        </div>
        <div className="vital-seg-bar" aria-hidden="true">
          <div
            className="vital-seg-btc"
            style={{ width: `${btcDom ?? 50}%` }}
          />
          <div
            className="vital-seg-eth"
            style={{ width: `${ethDom}%` }}
          />
          <div
            className="vital-seg-alts"
            style={{ width: `${altsDom ?? 0}%` }}
          />
        </div>
        <div className="vital-foot-row">
          <span>ETH {ethDom > 0 ? `${formatNumber(ethDom, fl, { decimals: 1 })}%` : "—"}</span>
          <span>ALTS {altsDom != null ? `${formatNumber(altsDom, fl, { decimals: 1 })}%` : "—"}</span>
        </div>
      </Link>

      {/* 3. Cap. Total & Volume 24h */}
      <Link
        href="/mercado"
        className="vital-gauge"
        title={t("capTooltip")}
      >
        <div className="vital-head">
          <span className="vital-label">{t("capTitle")}</span>
          {context.marketCapChange24h != null && (
            <span className={`vital-delta ${context.marketCapChange24h >= 0 ? "is-up" : "is-down"}`}>
              {context.marketCapChange24h >= 0 ? "▲" : "▼"}
              {formatNumber(Math.abs(context.marketCapChange24h), fl, { decimals: 1 })}%
            </span>
          )}
        </div>
        <div className="vital-big">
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
        <div className="vital-foot-row">
          <span>{t("vol24h")}</span>
          <strong className="num text-ink">
            {context.totalVolume24h != null
              ? formatNumber(context.totalVolume24h, fl, {
                  compact: true,
                  currency: "USD",
                  decimals: 1,
                })
              : "—"}
          </strong>
        </div>
      </Link>

      {/* 4. Alavancagem (Funding / OI) & Fluxo ETF */}
      <Link
        href="/fluxos"
        className="vital-gauge"
        title={t("levTooltip")}
      >
        <div className="vital-head">
          <span className="vital-label">{t("levTitle")}</span>
          <span className="vital-sub">
            OI{" "}
            {oi != null
              ? formatNumber(oi, fl, { compact: true, currency: "USD", decimals: 1 })
              : "—"}
          </span>
        </div>
        <div className="vital-big">
          <strong className={funding != null && funding < 0 ? "text-down" : "text-up"}>
            {funding != null
              ? `${funding >= 0 ? "+" : ""}${formatNumber(funding, fl, { decimals: 1 })}%`
              : "—"}
          </strong>
          <span className="vital-unit">{t("fundingYr")}</span>
        </div>
        <div className="vital-baro" aria-hidden="true">
          <span className="vital-baro-zero" />
          <span
            className={`vital-baro-dot ${funding != null && funding < 0 ? "is-down" : "is-up"}`}
            style={{ left: `${fundingPos}%` }}
          />
        </div>
        <div className="vital-foot-row">
          <span>ETF</span>
          <strong
            className={`num ${
              context.etfNetFlowUsdM == null
                ? "text-faint"
                : context.etfNetFlowUsdM >= 0
                  ? "text-up"
                  : "text-down"
            }`}
          >
            {context.etfNetFlowUsdM != null
              ? `${context.etfNetFlowUsdM >= 0 ? "▲ +" : "▼ "}${formatNumber(
                  Math.abs(context.etfNetFlowUsdM),
                  fl,
                  { decimals: 0 },
                )}M$`
              : "—"}
            {context.etfStale ? " · 36h+" : ""}
          </strong>
        </div>
      </Link>
    </section>
  );
}
