"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { formatNumber, formatPct, type FormatLocale } from "@/lib/format";
import type { FrenteContextSeed, FrentePerpSeed } from "@/lib/frente/seeds";
import type { LqBattleState } from "@/lib/hooks/useLiquidateBattle";

function SemiDial({
  ratio,
  needleColor = "var(--wz-ink)",
}: {
  ratio: number;
  needleColor?: string;
}) {
  const deg = -90 + Math.max(0.03, Math.min(0.97, ratio)) * 180;
  return (
    <svg viewBox="0 0 120 68" className="wz-intel-dial" aria-hidden="true">
      <path d="M 10 58 A 50 50 0 0 1 44 12" fill="none" stroke="var(--wz-down)" strokeWidth="7.5" opacity="0.82" />
      <path d="M 46 11.5 A 50 50 0 0 1 74 11.5" fill="none" stroke="#64748b" strokeWidth="7.5" opacity="0.6" />
      <path d="M 76 12 A 50 50 0 0 1 110 58" fill="none" stroke="var(--wz-up)" strokeWidth="7.5" opacity="0.82" />
      <g
        className="vital-needle"
        style={{ transform: `rotate(${deg}deg)`, transformOrigin: "60px 58px" }}
      >
        <line x1="60" y1="58" x2="60" y2="16" stroke={needleColor} strokeWidth="2.4" strokeLinecap="round" />
        <circle cx="60" cy="58" r="4" fill={needleColor} />
      </g>
    </svg>
  );
}

function SubBar({ label, value, fl }: { label: string; value: number; fl: FormatLocale }) {
  const pct = Math.max(0, Math.min(100, ((value + 1) / 2) * 100));
  return (
    <div className="wz-subbar-row">
      <span>{label}</span>
      <div className="wz-subbar-track">
        <i className="wz-subbar-zero" />
        <em
          className={value >= 0 ? "is-up" : "is-down"}
          style={{
            left: value >= 0 ? "50%" : `${pct}%`,
            width: `${Math.abs(pct - 50)}%`,
          }}
        />
      </div>
      <strong className={value >= 0 ? "is-up" : "is-down"}>
        {formatPct(value * 100, 0, fl)}
      </strong>
    </div>
  );
}

/**
 * MODO 3 — PULSO MERCADO (INTEL) — Carbono Neutro + Platina (Noite & Papel).
 * Desbloqueia telemetria institucional completa: Order Flow multi-janela,
 * Pressão Composta (3 sub-barras + liquidações 5m + combustível),
 * Open Interest Global (22 exchanges + Δ5m/1h + L/S por 6 exchanges + Deribit Max Pain),
 * Medo & Ganância + Macro, Profundidade do Livro (±1%..±15%) e Escada de 10 Níveis.
 */
export function IntelStage({
  battle,
  seed,
  context,
  livePrice,
}: {
  battle: LqBattleState;
  seed: FrentePerpSeed;
  context: FrenteContextSeed;
  livePrice: number | null;
}) {
  const t = useTranslations("vitals");
  const tf = useTranslations("frente");
  const locale = useLocale();
  const fl: FormatLocale = locale === "pt" ? "pt" : "en";
  const [wideDepth, setWideDepth] = useState(false);

  const fng = context.fearGreedValue;
  const fngText = (() => {
    const k = (context.fearGreedClassification ?? "").toLowerCase().replace(/\s+/g, "");
    if (k === "extremefear") return tf("fngExtremeFear");
    if (k === "fear") return tf("fngFear");
    if (k === "neutral") return tf("fngNeutral");
    if (k === "greed") return tf("fngGreed");
    if (k === "extremegreed") return tf("fngExtremeGreed");
    return "—";
  })();

  const etfM = context.etfNetFlowUsdM;
  const fmtEtfDay = (day: string | null) => {
    if (!day) return "—";
    const ms = Date.parse(day);
    return Number.isFinite(ms)
      ? new Date(ms).toLocaleDateString(locale === "pt" ? "pt-PT" : "en-GB", {
          day: "2-digit",
          month: "2-digit",
          timeZone: "UTC",
        })
      : day;
  };

  const pressure = battle.pressure;
  const pRatio = pressure ? (pressure.score + 1) / 2 : 0.5;
  const pLabel = !pressure
    ? "A calcular"
    : pressure.score > 0.25
      ? "Compradores no comando"
      : pressure.score < -0.25
        ? "Vendedores no comando"
        : "Equilibrado";

  const troops = battle.troops;
  const oiAll = troops?.oiAll ?? troops?.oi ?? seed.openInterestUsd;
  const rawOi1h = troops?.oiAll1h;
  const oi1hPct =
    typeof rawOi1h === "number"
      ? rawOi1h
      : rawOi1h?.pct ?? troops?.oi1h?.pct ?? null;
  const oi5mUsd = troops?.oi5m?.usd ?? null;
  const rawFund = troops?.funding;
  const funding =
    rawFund != null
      ? Math.abs(rawFund) < 0.05
        ? rawFund * 1095 * 100
        : rawFund
      : seed.fundingAnnualized;
  const rawLong = troops?.long;
  const longPct =
    rawLong != null
      ? Math.max(0, Math.min(100, Math.round(rawLong > 1 ? rawLong : rawLong * 100)))
      : seed.longShortRatio != null
        ? Math.round((seed.longShortRatio / (1 + seed.longShortRatio)) * 100)
        : 50;

  const lsVenues = Object.entries(troops?.lsBy ?? {})
    .sort((a, b) => (b[1].w ?? 0) - (a[1].w ?? 0))
    .slice(0, 6);

  const depthBands = wideDepth
    ? ([
        ["±5%", battle.rest?.b?.["0.05"] ?? null],
        ["±10%", battle.rest?.b?.["0.1"] ?? null],
        ["±15%", battle.rest?.b?.["0.15"] ?? null],
      ] as const)
    : ([
        ["±1%", battle.rest?.b?.["0.01"] ?? null],
        ["±2%", battle.rest?.b?.["0.02"] ?? null],
        ["±3%", battle.rest?.b?.["0.03"] ?? null],
      ] as const);

  const btcDom = context.btcDominance;
  const ethDom = context.ethDominance ?? 0;
  const altsDom = btcDom != null ? Math.max(0, 100 - btcDom - ethDom) : null;

  const flowBars = (["5", "15", "60"] as const).map((k) => {
    const w = battle.flowWindows[k];
    // sem janela ainda (a ligar): null → "—", nunca um 0 $ inventado
    const b = w?.b ?? null;
    const s = w?.s ?? null;
    const tot = (b ?? 0) + (s ?? 0);
    return {
      label: k === "60" ? "1H" : `${k}M`,
      b,
      s,
      buyPct: b != null && tot > 0 ? (b / tot) * 100 : 50,
    };
  });

  const ladder = (() => {
    const levels = battle.heat?.levels ?? [];
    if (!levels.length || !livePrice) return [];
    const active = levels.filter((l) => !l.swept && l.usd > 0);
    const above = active
      .filter((l) => l.p > livePrice)
      .sort((a, b) => a.p - b.p)
      .slice(0, 5)
      .reverse();
    const below = active
      .filter((l) => l.p < livePrice)
      .sort((a, b) => b.p - a.p)
      .slice(0, 5);
    const maxUsd = Math.max(...above.map((x) => x.usd), ...below.map((x) => x.usd), 1);
    return [...above, ...below].map((l) => ({
      ...l,
      side: l.p > livePrice ? ("short" as const) : ("long" as const),
      pct: (l.usd / maxUsd) * 100,
    }));
  })();

  return (
    <div className="wz-intel-grid" data-testid="intel-stage">
      {/* 1. Order Flow Multi-Janela */}
      <article className="wz-card wz-intel-card">
        <header className="wz-card-head">
          <span className="wz-card-title">Order Flow Multi-Janela</span>
          <span className="wz-card-sub">Perps agregado</span>
        </header>
        <div className="wz-sr-list">
          {flowBars.map((fb) => (
            <div key={fb.label} className="wz-sr-row">
              <div className="wz-kv-row">
                <span className="is-up">
                  ▲ {fb.b != null ? formatNumber(fb.b, fl, { compact: true, currency: "USD", decimals: 1 }) : "—"}
                </span>
                <strong>{fb.label}</strong>
                <span className="is-down">
                  ▼ {fb.s != null ? formatNumber(fb.s, fl, { compact: true, currency: "USD", decimals: 1 }) : "—"}
                </span>
              </div>
              <div className="wz-split-bar">
                <div className="is-up" style={{ width: `${fb.buyPct}%` }} />
                <div className="is-down" style={{ width: `${100 - fb.buyPct}%` }} />
              </div>
            </div>
          ))}
        </div>
      </article>

      {/* 2. Pressão Composta & Combustível */}
      <article className="wz-card wz-intel-card">
        <header className="wz-card-head">
          <span className="wz-card-title">Pressão &amp; Combustível</span>
          <span className="wz-card-sub">
            {pressure ? `${pressure.score >= 0 ? "+" : ""}${pressure.score.toFixed(2)}` : "—"}
          </span>
        </header>
        <div className="wz-intel-dial-box">
          <SemiDial ratio={pRatio} />
          <strong className="wz-intel-status">{pLabel}</strong>
        </div>
        {pressure?.comp && (
          <div className="wz-subbars">
            <SubBar label="Livro" value={pressure.comp.depth ?? 0} fl={fl} />
            <SubBar label="Liquidações" value={pressure.comp.liq ?? 0} fl={fl} />
            <SubBar label="Order Flow" value={pressure.comp.flow ?? 0} fl={fl} />
          </div>
        )}
        <div className="wz-fuel-wrap">
          <div className="wz-kv-row">
            <span>
              Combustível ±1%
              {pressure?.r?.liqN5 != null ? ` · ${pressure.r.liqN5} liqs/5m` : ""}
            </span>
            <strong>{pressure ? formatPct(Math.round(pressure.fuel * 100), 0, fl, false) : "—"}</strong>
          </div>
          <div className="wz-fuel-bar">
            <div style={{ width: `${pressure ? Math.round(pressure.fuel * 100) : 0}%` }} />
          </div>
        </div>
      </article>

      {/* 3. Open Interest Global + Breakdown L/S por 6 Exchanges */}
      <article className="wz-card wz-intel-card">
        <header className="wz-card-head">
          <span className="wz-card-title">Open Interest Global</span>
          <span className="wz-card-sub">
            {troops?.oiAllVenues ? `${troops.oiAllVenues} exchanges` : "Todas as exchanges"}
          </span>
        </header>
        <div className="wz-oi-row">
          <strong className="wz-intel-big">
            {oiAll != null
              ? formatNumber(oiAll, fl, { compact: true, currency: "USD", decimals: 2 })
              : "—"}
          </strong>
          {oi1hPct != null && (
            <span className={`wz-tag ${oi1hPct >= 0 ? "is-up" : "is-down"}`}>
              {oi1hPct >= 0 ? "▲" : "▼"}
              {formatPct(Math.abs(oi1hPct * 100), 2, fl, false)} 1H
            </span>
          )}
        </div>
        <div className="wz-kv-row">
          <span>
            Funding anual.
            {oi5mUsd != null
              ? ` · 5m ${oi5mUsd >= 0 ? "+" : "-"}${formatNumber(Math.abs(oi5mUsd), fl, { compact: true, currency: "USD", decimals: 0 })}`
              : ""}
          </span>
          <strong className={funding != null && funding < 0 ? "is-down" : "is-up"}>
            {funding != null ? formatPct(funding, 2, fl) : "—"}
          </strong>
        </div>
        <div className="wz-split-bar" style={{ marginTop: "0.45rem" }}>
          <div className="is-ls-long" style={{ width: `${longPct}%` }} />
          <div className="is-ls-short" style={{ width: `${100 - longPct}%` }} />
        </div>
        <div className="wz-split-labels">
          <span>{formatPct(longPct, 0, fl, false)} long</span>
          <span>{formatPct(100 - longPct, 0, fl, false)} short</span>
        </div>
        {lsVenues.length > 0 && (
          <div className="wz-lsby-grid">
            {lsVenues.map(([vName, entry]) => (
              <span key={vName}>
                {vName.slice(0, 6)} <b>{formatPct(Math.round(entry.long), 0, fl, false)}</b>
              </span>
            ))}
          </div>
        )}
      </article>

      {/* 4. Medo & Ganância + Macro & Dominância */}
      <article className="wz-card wz-intel-card">
        <header className="wz-card-head">
          <span className="wz-card-title">{t("fngTitle")} &amp; Macro</span>
          <span className="wz-card-sub">BTC.D {btcDom != null ? formatPct(btcDom, 1, fl, false) : "—"}</span>
        </header>
        <div className="wz-intel-dial-box" style={{ paddingBottom: "0.1rem" }}>
          <SemiDial ratio={fng != null ? fng / 100 : 0.5} />
          <strong className="wz-intel-big">{fng ?? "—"}</strong>
          <span className="wz-intel-sub">{fngText}</span>
        </div>
        <div className="wz-kv-row">
          <span>Cap. Total</span>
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
          <span>Vol. 24h · ETF</span>
          <strong>
            {context.totalVolume24h != null
              ? formatNumber(context.totalVolume24h, fl, {
                  compact: true,
                  currency: "USD",
                  decimals: 0,
                })
              : "—"}
            {" · "}
            <span className={etfM == null || etfM === 0 ? "" : etfM > 0 ? "is-up" : "is-down"}>
              {etfM != null
                ? formatNumber(etfM * 1e6, fl, {
                    compact: true,
                    currency: "USD",
                    decimals: 1,
                    sign: true,
                  })
                : "—"}
            </span>
          </strong>
        </div>
        <div className="wz-intel-sub">
          {etfM != null || context.etfLastDay
            ? tf("vitalWhenDay", { src: "Farside", day: fmtEtfDay(context.etfLastDay) })
            : tf("vitalNoData")}
          {etfM == null && context.etfLastDay ? ` · ${tf("vitalEtfPartial")}` : ""}
          {context.etfStale ? ` · ${tf("vitalStale")}` : ""}
        </div>
        <div className="wz-dom-bar">
          <div className="wz-dom-btc" style={{ width: `${btcDom ?? 50}%` }} />
          <div className="wz-dom-eth" style={{ width: `${ethDom}%` }} />
          <div className="wz-dom-alts" style={{ width: `${altsDom ?? 0}%` }} />
        </div>
      </article>

      {/* 5. Profundidade do Livro (±1%..±3% ou ±5%..±15%) */}
      <article className="wz-card wz-intel-card">
        <header className="wz-card-head">
          <span className="wz-card-title">Profundidade do Livro</span>
          <button
            type="button"
            onClick={() => setWideDepth((v) => !v)}
            className="wz-depth-toggle"
          >
            {wideDepth ? "±5%–15%" : "±1%–3%"}
          </button>
        </header>
        <div className="wz-sr-list">
          {depthBands.map(([band, pair]) => {
            const bids = pair?.[0] ?? 0;
            const asks = pair?.[1] ?? 0;
            const tot = bids + asks;
            const bidPct = tot > 0 ? (bids / tot) * 100 : 50;
            return (
              <div key={band} className="wz-sr-row">
                <div className="wz-kv-row">
                  <span className="is-up">
                    {formatNumber(bids, fl, { compact: true, currency: "USD", decimals: 1 })}
                  </span>
                  <strong>{band}</strong>
                  <span className="is-down">
                    {formatNumber(asks, fl, { compact: true, currency: "USD", decimals: 1 })}
                  </span>
                </div>
                <div className="wz-split-bar">
                  <div className="is-up" style={{ width: `${bidPct}%` }} />
                  <div className="is-down" style={{ width: `${100 - bidPct}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </article>

      {/* 6. Escada de Níveis de Liquidação */}
      <article className="wz-card wz-intel-card">
        <header className="wz-card-head">
          <span className="wz-card-title">Níveis de Liquidação</span>
          <span className="wz-card-sub">Clusters activos</span>
        </header>
        <div className="wz-ladder">
          {ladder.map((lv) => (
            <div key={lv.id} className="wz-ladder-row">
              <span className="wz-ladder-px">{formatNumber(lv.p, fl, { decimals: 0 })}</span>
              <div className="wz-ladder-track">
                <div
                  className={lv.side === "short" ? "is-up" : "is-down"}
                  style={{ width: `${Math.max(4, lv.pct)}%` }}
                />
              </div>
              <strong className={lv.side === "short" ? "is-up" : "is-down"}>
                {formatNumber(lv.usd, fl, { compact: true, currency: "USD", decimals: 1 })}
              </strong>
            </div>
          ))}
          {!ladder.length && (
            <p className="cl-empty-note">A sincronizar clusters de alavancagem…</p>
          )}
        </div>
      </article>
    </div>
  );
}
