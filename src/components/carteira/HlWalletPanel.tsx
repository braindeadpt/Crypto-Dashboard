"use client";

import type { HlWalletView } from "@/lib/data/hlWalletTypes";
import { useExpertise } from "@/components/expertise/ExpertiseProvider";
import { cn, formatNumber, formatPct, priceDecimals, type FormatLocale } from "@/lib/format";
import { useLocale, useTranslations } from "next-intl";

/**
 * NA HYPERLIQUID — a conta de um endereço EVM na exchange de perpétuos
 * Hyperliquid (API pública da própria exchange). Só leitura, como o resto da
 * Carteira. O risco de cada posição é dito numa frase, não só num número.
 *
 * Essencial: retrato da conta + posições. Operador: + ordens, 24 h, funding.
 */

export type HlState = { status: "idle" | "loading" | "ready" | "error"; view: HlWalletView | null };

const NEAR_LIQ_PCT = 10;

export function HlWalletPanel({ state }: { state: HlState }) {
  const t = useTranslations("carteira.hl");
  const fl: FormatLocale = useLocale() === "pt" ? "pt" : "en";
  const { show } = useExpertise();
  const operator = show("walletDeep");
  const usd = (v: number) => formatNumber(v, fl, { currency: "USD", decimals: Math.abs(v) >= 1000 ? 0 : 2, compact: Math.abs(v) >= 1e7 });
  const price = (p: number) => formatNumber(p, fl, { decimals: priceDecimals(p) });
  // espaço que não quebra: a seta nunca fica sozinha numa linha
  const signed = (v: number) => `${v >= 0 ? "▲" : "▼"}\u00A0${usd(Math.abs(v))}`;

  if (state.status === "idle") return null;

  return (
    <section className="mt-10 border-t-2 border-ink pt-3" data-testid="wallet-hl">
      <header className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="font-display text-title text-ink">{t("title")}</h2>
        {state.view && (
          <span className="font-mono text-[0.75rem] text-faint" suppressHydrationWarning>
            {t("readAt", {
              time: new Date(state.view.updatedAt).toLocaleTimeString(fl === "pt" ? "pt-PT" : "en-GB", {
                hour: "2-digit",
                minute: "2-digit",
                timeZone: "Europe/Lisbon",
              }),
            })}
          </span>
        )}
      </header>
      <p className="mt-1 max-w-prose text-[0.875rem] leading-relaxed text-muted">{t("hint")}</p>

      {state.status === "loading" && <p className="mt-4 font-mono text-[0.875rem] text-muted">{t("loading")}</p>}
      {state.status === "error" && <p className="mt-4 text-[0.9375rem] text-ink">{t("error")}</p>}

      {state.view && !state.view.exists && <p className="mt-4 text-[0.9375rem] text-ink">{t("none")}</p>}

      {state.view?.exists && (
        <HlBody view={state.view} operator={operator} t={t} fl={fl} usd={usd} price={price} signed={signed} />
      )}

      <p className="mt-4 font-mono text-[0.75rem] text-faint">{t("source")}</p>
    </section>
  );
}

type T = ReturnType<typeof useTranslations>;

function HlBody({
  view,
  operator,
  t,
  fl,
  usd,
  price,
  signed,
}: {
  view: HlWalletView;
  operator: boolean;
  t: T;
  fl: FormatLocale;
  usd: (v: number) => string;
  price: (p: number) => string;
  signed: (v: number) => string;
}) {
  const a = view.account;
  // sem exposição, «alavancagem 0×» não diz nada: não se mostra
  const lev = a.valueUsd > 0 && a.notionalUsd > 0 ? a.notionalUsd / a.valueUsd : null;
  const near = view.positions.filter((p) => p.liqDistPct != null && Math.abs(p.liqDistPct) < NEAR_LIQ_PCT);

  return (
    <>
      <dl className="mt-5 grid grid-cols-2 gap-px overflow-hidden border border-line bg-[var(--line)] lg:grid-cols-4">
        {(
          [
            [t("value"), usd(a.valueUsd), null],
            [t("exposure"), usd(a.notionalUsd), lev != null ? t("effLev", { x: formatNumber(lev, fl, { decimals: lev < 10 ? 2 : 1 }) }) : null],
            [t("margin"), a.marginUsedUsd != null ? usd(a.marginUsedUsd) : "—", null],
            [t("withdrawable"), a.withdrawableUsd != null ? usd(a.withdrawableUsd) : "—", null],
          ] as const
        ).map(([k, v, sub]) => (
          <div key={k} className="bg-surface px-4 py-3.5">
            <dt className="font-mono text-[0.75rem] uppercase tracking-[0.08em] text-faint">{k}</dt>
            <dd className="mt-1 font-display text-[clamp(1.375rem,2.6vw,2rem)] font-semibold leading-tight tabular-nums text-ink">{v}</dd>
            {sub && <dd className="mt-0.5 font-mono text-[0.8125rem] text-muted">{sub}</dd>}
          </div>
        ))}
      </dl>

      {near.length > 0 && (
        <p className="mt-4 border-l-4 border-[var(--down)] bg-[color-mix(in_srgb,var(--down)_8%,transparent)] px-4 py-3 text-[0.9375rem] text-ink" data-testid="hl-near-liq">
          {t("nearLiq", { n: near.length, pct: NEAR_LIQ_PCT })}
        </p>
      )}

      {view.positions.length === 0 ? (
        <p className="mt-4 text-[0.9375rem] text-ink">{t("noPositions")}</p>
      ) : (
        <div className="mt-5 overflow-x-auto" data-scroll-x>
          <table className="w-full border-collapse text-left sm:min-w-[44rem]">
            <thead>
              <tr className="border-b border-line-strong font-mono text-[0.75rem] uppercase tracking-[0.08em] text-faint">
                <th className="py-2 pr-3 font-normal">{t("colMarket")}</th>
                <th className="py-2 pr-3 text-right font-normal">{t("colSize")}</th>
                <th className="hidden py-2 pr-3 text-right font-normal sm:table-cell">{t("colEntry")}</th>
                <th className="py-2 pr-3 text-right font-normal">{t("colPnl")}</th>
                <th className="py-2 text-right font-normal">{t("colLiq")}</th>
              </tr>
            </thead>
            <tbody>
              {view.positions.map((p) => {
                const isNear = p.liqDistPct != null && Math.abs(p.liqDistPct) < NEAR_LIQ_PCT;
                return (
                  <tr key={p.coin} className={cn("border-b border-line align-top", isNear && "bg-[color-mix(in_srgb,var(--down)_6%,transparent)]")}>
                    <td className="py-2.5 pr-3">
                      <span className="font-display text-[1.0625rem] font-semibold text-ink">{p.coin}</span>{" "}
                      <span className={cn("font-mono text-[0.8125rem]", p.side === "long" ? "text-up" : "text-down")}>
                        {p.side === "long" ? "▲ Long" : "▼ Short"}
                      </span>
                      <span className="block font-mono text-[0.75rem] text-muted">
                        {p.leverage != null ? `${p.leverage}× ` : ""}
                        {p.leverageType === "cross" ? t("cross") : t("isolated")}
                      </span>
                      {/* a frase que um número sozinho não diz */}
                      <span className="mt-1 block max-w-[22rem] text-[0.8125rem] leading-snug text-muted">
                        {p.liqPx == null || p.liqDistPct == null
                          ? t("noLiq")
                          : t(p.side === "long" ? "liqSentenceLong" : "liqSentenceShort", {
                              coin: p.coin,
                              pct: formatPct(Math.abs(p.liqDistPct), 1, fl, false),
                              px: price(p.liqPx),
                            })}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-[0.9375rem] tabular-nums text-ink">{usd(p.valueUsd)}</td>
                    <td className="hidden py-2.5 pr-3 text-right font-mono text-[0.875rem] tabular-nums text-muted sm:table-cell">
                      {p.entryPx != null ? price(p.entryPx) : "—"}
                      {p.markPx != null && <span className="block text-[0.75rem] text-faint">{t("now", { px: price(p.markPx) })}</span>}
                    </td>
                    <td className={cn("py-2.5 pr-3 text-right font-mono text-[0.9375rem] tabular-nums", (p.upnlUsd ?? 0) >= 0 ? "text-up" : "text-down")}>
                      {p.upnlUsd != null ? signed(p.upnlUsd) : "—"}
                      {p.roePct != null && <span className="block text-[0.75rem]">{formatPct(p.roePct, 1, fl)}</span>}
                    </td>
                    <td className={cn("py-2.5 text-right font-mono text-[0.875rem] tabular-nums", isNear ? "text-down" : "text-ink")}>
                      {p.liqPx != null ? price(p.liqPx) : "—"}
                      {p.liqDistPct != null && (
                        <span className="block text-[0.75rem]">
                          {p.liqDistPct >= 0 ? "▲" : "▼"} {formatPct(Math.abs(p.liqDistPct), 1, fl, false)}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {operator && (
        <div className="mt-6 grid gap-6 md:grid-cols-3">
          <div>
            <h3 className="font-mono text-[0.75rem] uppercase tracking-[0.1em] text-faint">{t("ordersTitle")}</h3>
            {view.openOrders == null ? (
              <p className="mt-2 text-[0.875rem] text-muted">—</p>
            ) : view.openOrders.length === 0 ? (
              <p className="mt-2 text-[0.875rem] text-ink">{t("noOrders")}</p>
            ) : (
              <>
                <p className="mt-2 text-[0.9375rem] text-ink">
                  {t("ordersCount", { n: view.openOrders.length, triggers: view.openOrders.filter((o) => o.trigger).length })}
                </p>
                <ul className="mt-2 space-y-1">
                  {[...view.openOrders]
                    .sort((x, y) => y.sizeUsd - x.sizeUsd)
                    .slice(0, 5)
                    .map((o, i) => (
                      <li key={`${o.coin}-${o.px}-${i}`} className="flex items-baseline justify-between gap-2 font-mono text-[0.8125rem]">
                        <span className={o.side === "buy" ? "text-up" : "text-down"}>
                          {o.side === "buy" ? "▲" : "▼"} {o.coin} {o.trigger ? t("trigger") : ""}
                        </span>
                        <span className="tabular-nums text-ink">
                          {usd(o.sizeUsd)} @ {price(o.px)}
                        </span>
                      </li>
                    ))}
                </ul>
              </>
            )}
          </div>

          <div>
            <h3 className="font-mono text-[0.75rem] uppercase tracking-[0.1em] text-faint">{t("dayTitle")}</h3>
            {view.activity24h == null ? (
              <p className="mt-2 text-[0.875rem] text-muted">—</p>
            ) : view.activity24h.fills === 0 ? (
              <p className="mt-2 text-[0.875rem] text-ink">{t("noFills")}</p>
            ) : (
              <dl className="mt-2 space-y-1 text-[0.875rem]">
                <div className="flex justify-between gap-2">
                  <dt className="text-muted">{t("fills")}</dt>
                  <dd className="font-mono tabular-nums text-ink">
                    {view.activity24h.capped ? "≥ " : ""}
                    {formatNumber(view.activity24h.fills, fl, { decimals: 0 })}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted">{t("volume")}</dt>
                  <dd className="font-mono tabular-nums text-ink">{usd(view.activity24h.volumeUsd)}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted">{t("realized")}</dt>
                  <dd className={cn("font-mono tabular-nums", view.activity24h.realizedUsd >= 0 ? "text-up" : "text-down")}>
                    {signed(view.activity24h.realizedUsd)}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted">{view.activity24h.feesUsd >= 0 ? t("feesPaid") : t("rebates")}</dt>
                  <dd className="font-mono tabular-nums text-ink">{usd(Math.abs(view.activity24h.feesUsd))}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted">{t("ownLiqs")}</dt>
                  <dd className={cn("font-mono tabular-nums", view.activity24h.liquidations > 0 ? "text-down" : "text-ink")}>
                    {view.activity24h.liquidations}
                  </dd>
                </div>
                {view.activity24h.capped && <p className="text-[0.75rem] text-faint">{t("fillsCapped")}</p>}
              </dl>
            )}
          </div>

          <div>
            <h3 className="font-mono text-[0.75rem] uppercase tracking-[0.1em] text-faint">{t("fundingTitle")}</h3>
            {view.funding7d == null ? (
              <p className="mt-2 text-[0.875rem] text-muted">—</p>
            ) : view.funding7d.payments === 0 ? (
              <p className="mt-2 text-[0.875rem] text-ink">{t("noFunding")}</p>
            ) : (
              <>
                <p className={cn("mt-2 font-display text-[1.5rem] font-semibold tabular-nums", view.funding7d.netUsd >= 0 ? "text-up" : "text-down")}>
                  {signed(view.funding7d.netUsd)}
                </p>
                <p className="mt-1 text-[0.8125rem] leading-snug text-muted">
                  {view.funding7d.netUsd >= 0 ? t("fundingReceived") : t("fundingPaid")}
                  {view.funding7d.capped ? ` ${t("fundingCapped")}` : ""}
                </p>
              </>
            )}
            {view.spotBalances && view.spotBalances.length > 0 && (
              <>
                <h3 className="mt-5 font-mono text-[0.75rem] uppercase tracking-[0.1em] text-faint">{t("spotTitle")}</h3>
                <ul className="mt-2 space-y-1">
                  {view.spotBalances.slice(0, 8).map((b) => (
                    <li key={b.coin} className="flex justify-between gap-2 font-mono text-[0.8125rem]">
                      <span className="text-ink">{b.coin}</span>
                      <span className="tabular-nums text-muted">{formatNumber(b.amount, fl, { decimals: b.amount >= 1000 ? 0 : 4 })}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-1 text-[0.75rem] text-faint">{t("spotNote")}</p>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
