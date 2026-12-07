"use client";

import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { formatNumber, type FormatLocale } from "@/lib/format";
import type { LqBattleState } from "@/lib/hooks/useLiquidateBattle";
import type { FrenteCoin } from "@/lib/frente/coins";

/**
 * Instrumento principal de orderflow/volume. Ao contrário do painel antigo
 * (sessão Binance/HL), usa as janelas agregadas cross-exchange que a
 * liquidate.fun publica no próprio stream — compras/vendas taker por 5m,
 * 15m, 1h, 4h e 24h, com cobertura explícita em segundos.
 */

const WINDOWS = ["5", "15", "60", "240", "1440"] as const;
type WindowKey = (typeof WINDOWS)[number];

function labelFor(key: WindowKey) {
  if (key === "1440") return "24h";
  if (key === "240") return "4h";
  if (key === "60") return "1h";
  return `${key}m`;
}

export function PressurePanel({ coin, battle }: { coin: FrenteCoin; battle: LqBattleState }) {
  const t = useTranslations("frente");
  const locale = useLocale();
  const fl: FormatLocale = locale === "pt" ? "pt" : "en";
  const [win, setWin] = useState<WindowKey>("15");

  const frame = battle.flowWindows[win];
  const buy = frame?.b ?? 0;
  const sell = frame?.s ?? 0;
  const total = buy + sell;
  const net = buy - sell;
  const buyPct = total > 0 ? (buy / total) * 100 : 50;
  const coveragePct = frame?.cov ? Math.min(100, (frame.cov / (Number(win) * 60)) * 100) : null;

  const cvd = useMemo(() => {
    const rows = battle.flowBuckets.slice(-120);
    return rows.reduce<{ time: number; value: number; buy: number; sell: number }[]>(
      (acc, b) => {
        const previous = acc.length ? acc[acc.length - 1].value : 0;
        return [
          ...acc,
          {
            time: b.time,
            value: previous + b.buyUsd - b.sellUsd,
            buy: b.buyUsd,
            sell: b.sellUsd,
          },
        ];
      },
      [],
    );
  }, [battle.flowBuckets]);

  const chart = useMemo(() => {
    if (cvd.length < 2) return null;
    const w = 240;
    const h = 52;
    const values = cvd.map((d) => d.value);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = Math.max(1, max - min);
    const pts = cvd.map((d, i) => {
      const x = (i / (cvd.length - 1)) * w;
      const y = h - ((d.value - min) / span) * (h - 8) - 4;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });
    const maxBar = Math.max(...cvd.map((d) => Math.max(d.buy, d.sell)), 1);
    return { w, h, pts: pts.join(" "), maxBar };
  }, [cvd]);

  const big = useMemo(
    () =>
      battle.flowFrames
        .flatMap((f) => f.big.map((b) => ({ ...b, at: f.at })))
        .sort((a, b) => b.at - a.at)
        .slice(0, 4),
    [battle.flowFrames],
  );

  if (!battle.supported) {
    return (
      <div className="pressure-panel pressure-panel--empty">
        <p className="font-mono text-[0.6875rem] text-faint">{t("pressureUnsupported", { coin })}</p>
      </div>
    );
  }

  return (
    <section className="pressure-panel" aria-label={t("pressureTitle")} data-testid="pressure-panel">
      <div className="pressure-head">
        <div>
          <h2 className="pressure-title">{t("pressureTitle")}</h2>
          <p className="pressure-source">{t("pressureSource")}</p>
        </div>
        <div className="pressure-windows" role="group" aria-label={t("pressureWindowsAria")}>
          {WINDOWS.map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={win === key}
              onClick={() => setWin(key)}
              className={win === key ? "is-active" : ""}
            >
              {labelFor(key)}
            </button>
          ))}
        </div>
      </div>

      <div className="pressure-body">
        <div className="pressure-numbers">
          <div className={`pressure-net ${net >= 0 ? "is-buy" : "is-sell"}`}>
            <span className="pressure-net-label">{t(net >= 0 ? "pressureNetBuy" : "pressureNetSell")}</span>
            <strong>{formatNumber(Math.abs(net), fl, { compact: true, currency: "USD", decimals: 1 })}</strong>
          </div>

        </div>

        <div className="pressure-main">
          <div className="pressure-bar" role="img" aria-label={t("pressureBalanceAria", { buy: buyPct.toFixed(0), sell: (100 - buyPct).toFixed(0) })}>
            <div className="pressure-bar-buy" style={{ width: `${buyPct}%` }} />
            <div className="pressure-bar-sell" style={{ width: `${100 - buyPct}%` }} />
          </div>
          <div className="pressure-sides">
            <span className="is-buy">▲ {t("flowBuying")} {formatNumber(buy, fl, { compact: true, currency: "USD", decimals: 1 })}</span>
            <span className="pressure-volume-mid">{t("pressureVolume")} {formatNumber(total, fl, { compact: true, currency: "USD", decimals: 1 })}</span>
            <span className="is-sell">▼ {t("flowSelling")} {formatNumber(sell, fl, { compact: true, currency: "USD", decimals: 1 })}</span>
          </div>
          {coveragePct != null && coveragePct < 96 && (
            <p className="pressure-coverage">{t("pressureCoverage", { pct: coveragePct.toFixed(0) })}</p>
          )}
        </div>

        <div className="pressure-tape">
          {chart ? (
            <>
              <svg viewBox={`0 0 ${chart.w} ${chart.h}`} preserveAspectRatio="none" className="pressure-cvd" aria-hidden="true">
                <polyline points={chart.pts} fill="none" stroke="var(--phosphor)" strokeWidth="1.6" />
                {cvd.slice(-36).map((d, i) => {
                  const bw = chart.w / 40;
                  const x = chart.w - (36 - i) * bw;
                  const buyH = (d.buy / chart.maxBar) * 18;
                  const sellH = (d.sell / chart.maxBar) * 18;
                  return (
                    <g key={d.time}>
                      <rect x={x} y={chart.h - buyH} width={Math.max(1, bw - 1)} height={buyH} fill="var(--up)" opacity="0.42" />
                      <rect x={x} y={chart.h - buyH - sellH} width={Math.max(1, bw - 1)} height={sellH} fill="var(--down)" opacity="0.42" />
                    </g>
                  );
                })}
              </svg>
              <span className="pressure-tape-label">{t("pressureTapeLabel")}</span>
            </>
          ) : (
            <span className="pressure-tape-label">{t("pressureTapeWaiting")}</span>
          )}
        </div>

        <div className="pressure-bigtrades" aria-label={t("pressureBigTrades")}>
          {big.length ? (
            big.map((tr, i) => (
              <span key={`${tr.at}-${tr.usd}-${i}`} className={tr.side === "sell" ? "is-sell" : "is-buy"}>
                {tr.side === "sell" ? "▼" : "▲"} {formatNumber(tr.usd, fl, { compact: true, currency: "USD", decimals: 1 })}
                {tr.venue ? ` · ${tr.venue}` : ""}
              </span>
            ))
          ) : (
            <span>{t("pressureNoBig")}</span>
          )}
        </div>
      </div>


    </section>
  );
}
