"use client";

import styles from "./TapeV3.module.css";
import { ControlIcon } from "@/components/brand/ControlIcon";
import { useMemo, type Ref } from "react";
import { useLocale, useTranslations } from "next-intl";
import { formatNumber, formatPct, type FormatLocale } from "@/lib/format";
import type { LqBattleEvent, LqCasualties } from "@/lib/hooks/useLiquidateBattle";

export type TapeEvent = {
  id: string;
  ts: number;
  side: "long" | "short";
  price: number;
  usd: number;
  venue?: string;
  symbol?: string;
  est?: boolean;
};

export const tapeLimits = { all: 0, "10k": 10_000, "100k": 100_000, "1m": 1_000_000 };
export type TapeFilter = keyof typeof tapeLimits;

/**
 * Coluna Esquerda — BAIXAS 24H (com total de liquidações, maior liquidação 24h,
 * clusters rompidos) + KILL FEED ao vivo + ALERTAS (Dispatches de muralhas/cascatas).
 */
export function LiquidationTape({
  events,
  casualties,
  dispatches = [],
  aggregate,
  venueLive,
  connectionLabel,
  filter,
  onFilter,
  listRef,
}: {
  events: TapeEvent[];
  casualties: LqCasualties | null;
  dispatches?: LqBattleEvent[];
  aggregate: boolean;
  /** A fita pública da Binance está mesmo viva (não só ligada como reserva). */
  venueLive: boolean;
  connectionLabel: string;
  filter: TapeFilter;
  onFilter: (filter: TapeFilter) => void;
  listRef: Ref<HTMLOListElement>;
}) {
  const t = useTranslations("frente");
  const locale = useLocale();
  const clock = useMemo(
    () => new Intl.DateTimeFormat(locale, {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
      timeZone: "Europe/Lisbon",
    }),
    [locale],
  );
  const fl: FormatLocale = locale === "pt" ? "pt" : "en";
  const filtered = useMemo(() => events.filter((e) => e.usd >= tapeLimits[filter]).slice(0, 60), [events, filter]);

  const totals24 = aggregate ? casualties : null;
  const longVal = totals24?.L24 ?? null;
  const shortVal = totals24?.S24 ?? null;
  const sum = (longVal ?? 0) + (shortVal ?? 0);
  const showBalance = longVal != null && shortVal != null && sum > 0;
  const longPct = showBalance ? (longVal / sum) * 100 : 0;
  const total = longVal != null && shortVal != null ? sum : null;
  const sourceLabel = aggregate
    ? t("tapeSourceAggregate")
    : venueLive
      ? t("tapeSourceFallback")
      : t("tapeSourceWaiting");

  const recentDispatches = useMemo(
    () =>
      dispatches
        .filter((d) => d.kind === "wall_pulled" || d.kind === "skirmish" || d.kind === "cascade")
        .slice(0, 4),
    [dispatches],
  );

  return (
    <section className={`liq-tape ${styles.root}`} aria-label={t("feedTitle")} data-testid="liquidation-tape">
      <header className="liq-tape-head">
        <div>
          <h2><ControlIcon name="tape" />{t("feedTitle")}</h2>
          <p title={aggregate ? t("tapeMethodNote") : undefined}>{sourceLabel}</p>
        </div>
        <span className="liq-tape-conn">{connectionLabel}</span>
      </header>

      <div className={styles.summary}>
        <div className={styles.caption}>{t("tapeTotal24")}</div>
        <strong className={styles.total} data-testid="liquidation-total-24h">{total != null ? formatNumber(total, fl, { compact: true, currency: "USD", decimals: 1 }) : "—"}</strong>
        <div className="liq-tape-totals">
          <div className="is-long">
            <span>{t("tapeLongs24")}{showBalance ? ` · ${formatPct(longPct, 1, fl, false)}` : ""}</span>
            <strong>
              {longVal != null
                ? formatNumber(longVal, fl, { compact: true, currency: "USD", decimals: 1 })
                : "—"}
            </strong>
          </div>
          <div className="is-short">
            <span>{t("tapeShorts24")}{showBalance ? ` · ${formatPct(100 - longPct, 1, fl, false)}` : ""}</span>
            <strong>
              {shortVal != null
                ? formatNumber(shortVal, fl, { compact: true, currency: "USD", decimals: 1 })
                : "—"}
            </strong>
          </div>
        </div>

        {showBalance && (
          <div className="liq-tape-balance" aria-hidden="true">
            <div className="liq-tape-balance-long" style={{ width: `${longPct}%` }} />
            <div className="liq-tape-balance-short" style={{ width: `${100 - longPct}%` }} />
          </div>
        )}

      </div>

      {/* Estatísticas 24h (como Casualties da referência) */}
      {(totals24?.n24 != null || totals24?.big24?.usd != null || totals24?.mines24 != null) && (
        <div className="liq-stats-grid">
          {totals24?.n24 != null && (
            <div className="liq-stat-row">
              <span>{t("tapeStatCount24")}</span>
              <strong>{formatNumber(totals24.n24, fl, { decimals: 0 })}</strong>
            </div>
          )}
          {totals24?.big24?.usd != null && (
            <div className="liq-stat-row">
              <span>{t("tapeStatLargest24")}</span>
              <strong className={totals24.big24.side === "short" ? "is-up" : "is-down"}>
                {formatNumber(totals24.big24.usd, fl, {
                  compact: true,
                  currency: "USD",
                  decimals: 1,
                })}
                {totals24.big24.venue ? ` · ${totals24.big24.venue}` : ""}
              </strong>
            </div>
          )}
          {totals24?.mines24 != null && (
            <div className="liq-stat-row">
              <span>{t("tapeStatClusters")}</span>
              <strong>{totals24.mines24}</strong>
            </div>
          )}
        </div>
      )}

      <div className="liq-tape-filters" role="group" aria-label={t("filter.all")}>
        {(["all", "10k", "100k", "1m"] as const).map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={filter === f}
            onClick={() => onFilter(f)}
            className={filter === f ? "is-active" : ""}
          >
            {t(`filter.${f}`)}
          </button>
        ))}
      </div>

      <ol className="liq-tape-list" ref={listRef}>
        {filtered.map((e) => (
          <li
            key={e.id}
            data-liq-id={e.id}
            onAnimationEnd={(event) => {
              if (event.animationName === "cl-impact") event.currentTarget.removeAttribute("data-impact");
            }}
            className={`${e.side === "long" ? "is-long" : "is-short"}${e.est ? " is-est" : ""}${e.usd >= 500_000 ? " is-mega" : ""}`}
          >
            <span className="liq-tape-side" aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d={e.side === "long" ? "M5 5l13 13M6 18h12V6" : "M5 19 18 6M6 6h12v12"} />
              </svg>
            </span>
            <strong className="liq-tape-amt">
              {e.est ? "~" : ""}
              {formatNumber(e.usd, fl, {
                compact: true,
                currency: "USD",
                decimals: e.usd >= 1_000_000 ? 2 : 1,
              })}
            </strong>
            <time dateTime={new Date(e.ts).toISOString()} suppressHydrationWarning>
              {clock.format(e.ts)}
            </time>
            <span className="liq-tape-meta">
              <span className={styles.direction}>{t(e.side === "long" ? "tapeLongs24" : "tapeShorts24")}</span>
              {e.est
                ? t("tapeEstimated")
                : `${e.venue ?? "—"} · @ ${formatNumber(e.price, fl, {
                    decimals: e.price >= 1000 ? 0 : e.price >= 10 ? 1 : 3,
                  })}`}
            </span>
          </li>
        ))}
        {!filtered.length && (
          <li className="liq-tape-empty">
            <span>
              {events.length
                ? t("tapeEmptyFilter")
                : aggregate || venueLive
                  ? t("tapeEmptyValid")
                  : t("tapeEmptyUnavailable")}
            </span>
          </li>
        )}
      </ol>

      {/* Alertas tácticos / Dispatches */}
      {recentDispatches.length > 0 && (
        <div className="liq-dispatches">
          <div className="liq-dispatches-head">{t("desk.alerts")}</div>
          {recentDispatches.map((ev, i) => (
            <div key={`${ev.ts ?? i}-${ev.kind}-${i}`} className="liq-dispatch-row">
              <span className="liq-dispatch-kind">
                {ev.kind === "wall_pulled"
                  ? t("desk.pulled")
                  : ev.kind === "cascade"
                    ? t("desk.cascade")
                    : t("desk.clash")}
              </span>
              <strong>
                {ev.usd
                  ? formatNumber(ev.usd, fl, { compact: true, currency: "USD", decimals: 1 })
                  : ""}
                {ev.p != null ? ` @ ${formatNumber(ev.p, fl, { decimals: 0 })}` : ""}
              </strong>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
