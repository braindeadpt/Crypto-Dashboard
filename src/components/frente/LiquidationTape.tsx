"use client";

import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { formatNumber, type FormatLocale } from "@/lib/format";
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

type Filter = "all" | "10k" | "100k" | "1m";

/**
 * Coluna Esquerda — BAIXAS 24H (com total de liquidações, maior liquidação 24h,
 * clusters rompidos) + KILL FEED ao vivo + ALERTAS (Dispatches de muralhas/cascatas).
 */
export function LiquidationTape({
  events,
  casualties,
  dispatches = [],
  aggregate,
  connectionLabel,
  defaultFilter = "10k",
}: {
  events: TapeEvent[];
  casualties: LqCasualties | null;
  dispatches?: LqBattleEvent[];
  aggregate: boolean;
  connectionLabel: string;
  /** Filtro inicial (o dial escolhe: Essencial ≥100 mil, Analista todas). */
  defaultFilter?: "all" | "10k" | "100k" | "1m";
}) {
  const t = useTranslations("frente");
  const locale = useLocale();
  const fl: FormatLocale = locale === "pt" ? "pt" : "en";
  const [filter, setFilter] = useState<Filter>(defaultFilter);

  const filtered = useMemo(() => {
    const min =
      filter === "1m"
        ? 1_000_000
        : filter === "100k"
          ? 100_000
          : filter === "10k"
            ? 10_000
            : 0;
    return events.filter((e) => e.usd >= min).slice(0, 60);
  }, [events, filter]);

  const totals = useMemo(() => {
    let longs = 0;
    let shorts = 0;
    for (const e of events) {
      if (e.side === "long") longs += e.usd;
      else shorts += e.usd;
    }
    return { longs, shorts };
  }, [events]);

  const longVal = casualties?.L24 ?? totals.longs;
  const shortVal = casualties?.S24 ?? totals.shorts;
  const sum = longVal + shortVal;
  const longPct = sum > 0 ? (longVal / sum) * 100 : 50;

  const recentDispatches = useMemo(
    () =>
      dispatches
        .filter((d) => d.kind === "wall_pulled" || d.kind === "skirmish" || d.kind === "cascade")
        .slice(0, 4),
    [dispatches],
  );

  return (
    <section className="liq-tape" aria-label={t("feedTitle")} data-testid="liquidation-tape">
      <header className="liq-tape-head">
        <div>
          <h2>{t("feedTitle")}</h2>
          <p>{aggregate ? t("tapeSourceAggregate") : t("tapeSourceFallback")}</p>
        </div>
        <span className="liq-tape-conn">{connectionLabel}</span>
      </header>

      <div className="liq-tape-totals">
        <div className="is-long">
          <span>{casualties?.L24 != null ? t("tapeLongs24") : t("tapeLongsSession")}</span>
          <strong>
            {formatNumber(longVal, fl, { compact: true, currency: "USD", decimals: 1 })}
          </strong>
        </div>
        <div className="is-short">
          <span>{casualties?.S24 != null ? t("tapeShorts24") : t("tapeShortsSession")}</span>
          <strong>
            {formatNumber(shortVal, fl, { compact: true, currency: "USD", decimals: 1 })}
          </strong>
        </div>
      </div>

      <div className="liq-tape-balance" aria-hidden="true">
        <div className="liq-tape-balance-long" style={{ width: `${longPct}%` }} />
        <div className="liq-tape-balance-short" style={{ width: `${100 - longPct}%` }} />
      </div>

      {/* Estatísticas 24h (como Casualties da referência) */}
      {(casualties?.n24 != null || casualties?.big24?.usd != null || casualties?.mines24 != null) && (
        <div className="liq-stats-grid">
          {casualties?.n24 != null && (
            <div className="liq-stat-row">
              <span>Liquidações 24h</span>
              <strong>{formatNumber(casualties.n24, fl, { decimals: 0 })}</strong>
            </div>
          )}
          {casualties?.big24?.usd != null && (
            <div className="liq-stat-row">
              <span>Maior 24h</span>
              <strong className={casualties.big24.side === "short" ? "is-up" : "is-down"}>
                {formatNumber(casualties.big24.usd, fl, {
                  compact: true,
                  currency: "USD",
                  decimals: 1,
                })}
                {casualties.big24.venue ? ` · ${casualties.big24.venue}` : ""}
              </strong>
            </div>
          )}
          {casualties?.mines24 != null && (
            <div className="liq-stat-row">
              <span>Clusters rompidos</span>
              <strong>{casualties.mines24}</strong>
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
            onClick={() => setFilter(f)}
            className={filter === f ? "is-active" : ""}
          >
            {t(`filter.${f}`)}
          </button>
        ))}
      </div>

      <ol className="liq-tape-list">
        {filtered.map((e) => (
          <li
            key={e.id}
            className={`${e.side === "long" ? "is-long" : "is-short"}${e.est ? " is-est" : ""}${e.usd >= 500_000 ? " is-mega" : ""}`}
          >
            <span className="liq-tape-side">{e.side === "long" ? "LONG" : "SHORT"}</span>
            <strong className="liq-tape-amt">
              {e.est ? "~" : ""}
              {formatNumber(e.usd, fl, {
                compact: true,
                currency: "USD",
                decimals: e.usd >= 1_000_000 ? 2 : 1,
              })}
            </strong>
            <time dateTime={new Date(e.ts).toISOString()} suppressHydrationWarning>
              {new Date(e.ts).toLocaleTimeString(locale, {
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit",
                hour12: false,
                timeZone: "Europe/Lisbon",
              })}
            </time>
            <span className="liq-tape-meta">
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
            <span>{t("feedWaiting")}</span>
          </li>
        )}
      </ol>

      {/* Alertas tácticos / Dispatches */}
      {recentDispatches.length > 0 && (
        <div className="liq-dispatches">
          <div className="liq-dispatches-head">ALERTAS DE MERCADO</div>
          {recentDispatches.map((ev, i) => (
            <div key={`${ev.ts ?? i}-${ev.kind}-${i}`} className="liq-dispatch-row">
              <span className="liq-dispatch-kind">
                {ev.kind === "wall_pulled"
                  ? "MURALHA RETIRADA"
                  : ev.kind === "cascade"
                    ? "CASCATA"
                    : "ESCARAMUÇA"}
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
