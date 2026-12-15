"use client";

import { useLocale, useTranslations } from "next-intl";
import { deltaClass, formatNumber, formatPct } from "@/lib/format";
import type { StockPerp } from "@/lib/data/stockPerps";

/**
 * Acções em contratos perpétuos (MSTR, NVDA): o contrato, a referência que a
 * Binance publica e a distância entre os dois — sem o fazer passar pela acção.
 */
export function StockPerpsStrip({ items }: { items: StockPerp[] }) {
  const t = useTranslations("market.stockPerps");
  const locale = useLocale();
  const fl = locale === "pt" ? ("pt" as const) : ("en" as const);
  const time = (ms: number) =>
    new Date(ms).toLocaleTimeString(fl === "pt" ? "pt-PT" : "en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Europe/Lisbon",
    });
  const usd = (v: number, decimals = 1) => formatNumber(v, fl, { compact: true, currency: "USD", decimals });
  const arrow = (v: number) => (v > 0 ? "▲" : v < 0 ? "▼" : "■");

  return (
    <section className="rounded-xl border border-line bg-surface p-4 md:p-6" data-testid="stock-perps" aria-labelledby="stock-perps-title">
      <header className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 id="stock-perps-title" className="font-display text-[1.5rem] font-bold leading-tight text-ink md:text-[2rem]">
          {t("title")}
        </h2>
        <p className="max-w-xl text-[0.8125rem] text-muted">{t("lede")}</p>
      </header>

      {items.length === 0 ? (
        <p className="mt-4 font-mono text-[0.8125rem] text-faint">{t("unavailable")}</p>
      ) : (
        <div className="mt-5 grid grid-cols-1 gap-6 md:grid-cols-2 md:gap-8">
          {items.map((s) => {
            const b = s.board;
            // Abaixo de 0,005 % a diferença arredonda para 0,00 %: nem ▲ nem ▼.
            const even = Math.abs(s.basisPct) < 0.005;
            const liqTotal = (b?.longsLiq24 ?? 0) + (b?.shortsLiq24 ?? 0);
            const longShare = liqTotal > 0 ? ((b?.longsLiq24 ?? 0) / liqTotal) * 100 : 50;
            return (
              <article key={s.ticker} className="min-w-0 border-t-4 border-ink pt-3" data-testid={`stock-perp-${s.ticker}`}>
                <div className="flex items-baseline justify-between gap-3">
                  <h3 className="font-display text-[2rem] font-extrabold leading-none tracking-tight text-ink md:text-[2.75rem]">
                    {s.ticker}
                  </h3>
                  <span className="truncate text-[0.8125rem] text-muted">{s.name}</span>
                </div>

                <div className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1">
                  <strong className="font-mono text-[clamp(2.75rem,7vw,4.5rem)] font-bold leading-none tabular-nums text-ink">
                    {formatNumber(s.mark, fl, { currency: "USD", decimals: 2 })}
                  </strong>
                  <span className={`font-mono text-[1.25rem] font-semibold tabular-nums ${deltaClass(s.change24hPct)}`}>
                    {arrow(s.change24hPct)} {formatPct(s.change24hPct, 2, fl)}
                    <span className="ml-1 text-[0.75rem] font-normal text-muted">24 h</span>
                  </span>
                </div>

                <p className="mt-2 font-mono text-[0.8125rem] text-muted">
                  {t("index", {
                    index: formatNumber(s.index, fl, { currency: "USD", decimals: 2 }),
                  })}
                  {" · "}
                  <span className={even ? "text-muted" : deltaClass(s.basisPct)}>
                    {even ? "■" : arrow(s.basisPct)}{" "}
                    {even
                      ? t("basisEven")
                      : t(s.basisPct > 0 ? "basisAbove" : "basisBelow", {
                          pct: formatPct(Math.abs(s.basisPct), 2, fl, false),
                        })}
                  </span>
                </p>

                <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-[0.8125rem]">
                  <div>
                    <dt className="text-faint">{t("volume")}</dt>
                    <dd className="font-mono text-[1.125rem] font-semibold tabular-nums text-ink">{usd(s.volume24hUsd)}</dd>
                  </div>
                  <div>
                    <dt className="text-faint">{t("openInterest")}</dt>
                    <dd className="font-mono text-[1.125rem] font-semibold tabular-nums text-ink">{usd(s.openInterestUsd)}</dd>
                  </div>
                  <div>
                    <dt className="text-faint">{t("funding")}</dt>
                    <dd className={`font-mono text-[1.125rem] font-semibold tabular-nums ${deltaClass(s.fundingAnnualPct)}`}>
                      {t("fundingValue", { value: formatPct(s.fundingAnnualPct, 1, fl) })}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-faint">{t("longAccounts")}</dt>
                    <dd className="font-mono text-[1.125rem] font-semibold tabular-nums text-ink">
                      {b?.longPct != null ? formatPct(b.longPct, 0, fl, false) : "—"}
                      {b?.longPct != null && b.longVenues > 0 && (
                        <span className="ml-1 text-[0.75rem] font-normal text-muted">
                          {t("venues", { n: b.longVenues })}
                        </span>
                      )}
                    </dd>
                  </div>
                </dl>

                <div className="mt-4">
                  <div className="flex items-baseline justify-between font-mono text-[0.8125rem] tabular-nums">
                    <span className="text-down">
                      ▼ {b?.longsLiq24 != null ? usd(b.longsLiq24) : "—"}{" "}
                      <span className="text-muted">{t("longsLiq")}</span>
                    </span>
                    <span className="text-up">
                      ▲ {b?.shortsLiq24 != null ? usd(b.shortsLiq24) : "—"}{" "}
                      <span className="text-muted">{t("shortsLiq")}</span>
                    </span>
                  </div>
                  <div className="mt-1.5 flex h-3 overflow-hidden rounded-sm bg-line" aria-hidden="true">
                    {liqTotal > 0 && (
                      <>
                        <div className="bg-down" style={{ width: `${longShare}%` }} />
                        <div className="bg-up" style={{ width: `${100 - longShare}%` }} />
                      </>
                    )}
                  </div>
                </div>

                <p className="mt-3 font-mono text-[0.6875rem] text-faint" suppressHydrationWarning>
                  {t("srcBinance", { time: time(s.at) })}
                  {" · "}
                  {b ? t("srcBoard", { time: time(b.at) }) : t("boardDown")}
                </p>
              </article>
            );
          })}
        </div>
      )}

      <p className="mt-5 border-t border-line pt-3 text-[0.8125rem] text-muted">{t("caveat")}</p>
    </section>
  );
}
