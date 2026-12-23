"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { formatNumber, formatPct, priceDecimals, type FormatLocale } from "@/lib/format";
import type { LqNotable, LqRecapView } from "@/lib/frente/lqRecap";
import { LqUpdateStatus } from "./LqUpdateStatus";

/**
 * ÚLTIMAS 12 H — "o que perdi?" a partir da API paga da liquidate.fun.
 * Cores pelo efeito no preço: longs liquidados empurram para baixo (▼ rosa),
 * shorts liquidados para cima (▲ verde). Só factos; nada de sinais.
 */

const REFRESH_MS = 10 * 60_000;

type State = { coin: string; view: LqRecapView | null; failed: boolean };

export function RecapStage({ coin, enabled = true, onReturn }: { coin: string; enabled?: boolean; onReturn: () => void }) {
  const t = useTranslations("frente.lq");
  const directory = useTranslations("directory");
  const locale = useLocale();
  const fl: FormatLocale = locale === "pt" ? "pt" : "en";
  const [state, setState] = useState<State>({ coin, view: null, failed: false });

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const controller = new AbortController();
    let lastLoad = 0;
    const load = () => {
      if (document.hidden) return;
      lastLoad = Date.now();
      void fetch(`/api/lq/recap?coin=${coin}`, { signal: controller.signal })
        .then((r) => (r.ok ? (r.json() as Promise<LqRecapView>) : Promise.reject(new Error(String(r.status)))))
        .then((view) => alive && setState({ coin, view, failed: false }))
        .catch(() => alive && setState((s) => ({ coin, view: s.coin === coin ? s.view : null, failed: true })));
    };
    const onVis = () => {
      if (!document.hidden && Date.now() - lastLoad >= REFRESH_MS) load();
    };
    load();
    const id = setInterval(load, REFRESH_MS);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      alive = false;
      controller.abort();
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [coin, enabled]);

  const view = state.coin === coin ? state.view : null;
  const usd = (v: number) => formatNumber(v, fl, { compact: true, currency: "USD", decimals: Math.abs(v) >= 1e9 ? 2 : 1 });
  const price = (p: number) => formatNumber(p, fl, { decimals: priceDecimals(p) });
  const time = (iso: string) =>
    new Date(iso).toLocaleTimeString(fl === "pt" ? "pt-PT" : "en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Lisbon" });

  function empty(reason: string, paused = false) {
    return (
      <div className="cl-recap-stage" data-testid="recap-stage">
        <div className="cl-recap-offline">
          <h3>{directory("history")}</h3>
          {paused ? <LqUpdateStatus hasData={false} /> : <p role="status">{reason}</p>}
          <button type="button" onClick={onReturn}>← {directory("map")}</button>
        </div>
      </div>
    );
  }
  if (!view) {
    if (state.failed && state.coin === coin) return empty(t("unavailable"));
    return (
      <div className="cl-recap-stage" data-testid="recap-stage">
        <p className="cl-recap-empty">{t("loading")}</p>
      </div>
    );
  }

  const failedAll = Object.keys(view.errors).length >= 4;
  if (view.paused && !view.period && !view.day && !view.hl) {
    return empty(t("unavailable"), true);
  }
  if (failedAll && !view.paused) {
    const code = Object.values(view.errors)[0];
    return empty(t(`err.${code ?? "upstream"}`));
  }

  const p = view.period;
  const liqTotal = p ? p.liqLongUsd + p.liqShortUsd : 0;

  return (
    <div className="cl-recap-stage" data-testid="recap-stage">
      {(view.paused || state.failed) && <LqUpdateStatus at={view.lastGoodAt ?? view.asOf} hasData={!!(view.period || view.day || view.hl)} />}
      {/* 1 · os números do período */}
      {p ? (
        <div className="cl-recap-hero">
          <div className="cl-recap-fig">
            <span className="cl-recap-k">{t("price12h")}</span>
            <b className={`cl-recap-big ${(p.chgPct ?? 0) >= 0 ? "is-up" : "is-down"}`}>
              {(p.chgPct ?? 0) >= 0 ? "▲" : "▼"} {p.chgPct != null ? formatPct(Math.abs(p.chgPct), 2, fl, false) : "—"}
            </b>
            <span className="cl-recap-sub">
              {price(p.priceThen)} → {price(p.priceNow)} · {t("range", { low: price(p.low), high: price(p.high) })}
            </span>
          </div>

          <div className="cl-recap-fig cl-recap-fig--wide">
            <span className="cl-recap-k">{t("liquidated12h")}</span>
            <div className="cl-recap-duel">
              <b className="cl-recap-big is-down">▼ {usd(p.liqLongUsd)}</b>
              <b className="cl-recap-big is-up">▲ {usd(p.liqShortUsd)}</b>
            </div>
            <span className="cl-recap-split" aria-hidden="true">
              <i className="is-down" style={{ width: `${liqTotal ? (p.liqLongUsd / liqTotal) * 100 : 50}%` }} />
              <i className="is-up" style={{ width: `${liqTotal ? (p.liqShortUsd / liqTotal) * 100 : 50}%` }} />
            </span>
            <span className="cl-recap-sub">
              {t("liqDetail", {
                n: formatNumber(p.liquidations, fl, { decimals: 0 }),
                largest: usd(p.largestLiqUsd),
                cascades: p.cascades,
                clusters: p.clustersReached,
              })}
            </span>
          </div>

          <div className="cl-recap-fig">
            <span className="cl-recap-k">{t("oi12h")}</span>
            <b className={`cl-recap-big ${(p.oiChgPct ?? 0) >= 0 ? "is-up" : "is-down"}`}>
              {p.oiChgPct == null ? "—" : `${p.oiChgPct >= 0 ? "▲" : "▼"} ${formatPct(Math.abs(p.oiChgPct), 1, fl, false)}`}
            </b>
            <span className="cl-recap-sub">{t("oiHint")}</span>
          </div>

          <div className="cl-recap-fig">
            <span className="cl-recap-k">{t("crowd")}</span>
            <b className="cl-recap-big">
              {p.longNow != null ? formatPct(p.longNow, 1, fl, false) : "—"}
            </b>
            <span className="cl-recap-sub">
              {p.longThen != null ? t("longFrom", { v: formatPct(p.longThen, 1, fl, false) }) : ""}
              {p.fundingNow != null && (
                <>
                  {" · "}
                  {t("funding", { v: formatPct(p.fundingNow, 4, fl) })}
                  {p.fundingThen != null && Math.sign(p.fundingThen) !== Math.sign(p.fundingNow) && (
                    <em> {p.fundingNow > 0 ? t("flipPos") : t("flipNeg")}</em>
                  )}
                </>
              )}
            </span>
          </div>
        </div>
      ) : (
        <p className="cl-recap-empty">{t(`err.${view.errors.recap ?? "upstream"}`)}</p>
      )}

      {/* 2 · 24 h por hora + preço + cascatas */}
      <div className="cl-recap-mid">
        <section className="cl-card cl-recap-chart-card">
          <div className="cl-card-bar">
            <h3>{t("dayTitle")}</h3>
            <span>
              {view.day
                ? t("dayTotals", { long: usd(view.day.longUsd), short: usd(view.day.shortUsd) })
                : t(`err.${view.errors.liquidations ?? "upstream"}`)}
            </span>
          </div>
          {view.day && view.day.series.length > 1 ? (
            <DayChart view={view} usd={usd} time={time} ariaLabel={t("dayAria")} />
          ) : (
            <p className="cl-recap-empty">—</p>
          )}
        </section>

        <section className="cl-card cl-recap-side">
          <div className="cl-card-bar">
            <h3>{t("unusualTitle")}</h3>
            <span>{t("unusualSub")}</span>
          </div>
          <ul className="cl-recap-unusual">
            {view.errors.context ? (
              <li className="cl-recap-muted">{t(`err.${view.errors.context}`)}</li>
            ) : view.unusual.length === 0 ? (
              <li className="cl-recap-muted">{t("unusualNone")}</li>
            ) : (
              view.unusual.map((u) => {
                const high = u.above30d >= 0.9;
                const pct = Math.round((high ? u.above30d : 1 - u.above30d) * 100);
                return (
                  <li key={u.figure}>
                    <b>{t(`fig.${u.figure}`)}</b>
                    <span className="cl-recap-num">{figValue(u.figure, u.now, fl, usd)}</span>
                    <span className="cl-recap-muted">
                      {high ? t("higherThan", { p: pct }) : t("lowerThan", { p: pct })}
                      {u.median30d != null && ` · ${t("median", { v: figValue(u.figure, u.median30d, fl, usd) })}`}
                    </span>
                  </li>
                );
              })
            )}
          </ul>
          {view.hl && <HlBlock hl={view.hl} usd={usd} t={t} />}
        </section>
      </div>

      {/* 3 · o que aconteceu e onde doeu */}
      <div className="cl-recap-bottom">
        <section className="cl-card">
          <div className="cl-card-bar">
            <h3>{t("notableTitle")}</h3>
            <span>{t("notableSub")}</span>
          </div>
          <ol className="cl-recap-events">
            {view.notable.length === 0 ? (
              <li className="cl-recap-muted">—</li>
            ) : (
              view.notable.map((n, i) => (
                <li key={`${n.t}-${i}`}>
                  <time>{time(n.t)}</time>
                  <NotableText n={n} usd={usd} price={price} fl={fl} t={t} />
                </li>
              ))
            )}
          </ol>
        </section>
        <section className="cl-card">
          <div className="cl-card-bar">
            <h3>{t("venuesTitle")}</h3>
            <span>{t("venuesSub")}</span>
          </div>
          <VenueBars view={view} usd={usd} />
        </section>
      </div>

      <p className="cl-recap-source">
        {t("source")} · {view.asOf ? t("asOf", { time: time(view.asOf) }) : "—"}
        {view.late && <em> · {t("late")}</em>}
      </p>
    </div>
  );
}

type T = ReturnType<typeof useTranslations>;

function figValue(figure: string, v: number, fl: FormatLocale, usd: (v: number) => string): string {
  switch (figure) {
    case "funding_8h_pct":
      return formatPct(v, 4, fl);
    case "accounts_long_pct":
      return formatPct(v, 1, fl, false);
    case "oi_24h_chg_pct":
    case "price_24h_chg_pct":
      return formatPct(v, 1, fl);
    default:
      return usd(v);
  }
}

function NotableText({
  n,
  usd,
  price,
  fl,
  t,
}: {
  n: LqNotable;
  usd: (v: number) => string;
  price: (p: number) => string;
  fl: FormatLocale;
  t: T;
}) {
  switch (n.kind) {
    case "funding_flip":
      return <span>{n.to === "positive" ? t("ev.fundingPos") : t("ev.fundingNeg")}</span>;
    case "cascade":
      return (
        <span className={n.side === "long" ? "is-down" : "is-up"}>
          {t(n.side === "long" ? "ev.cascadeLong" : "ev.cascadeShort", { usd: usd(n.usd) })}
        </span>
      );
    case "oi_flush":
    case "oi_surge":
      return (
        <span>
          {t(n.kind === "oi_flush" ? "ev.oiFlush" : "ev.oiSurge", {
            usd: usd(Math.abs(n.usd)),
            pct: formatPct(Math.abs(n.pct * 100), 2, fl, false),
            venues: n.venues,
          })}
        </span>
      );
    case "wall_held":
    case "wall_eaten":
      return (
        <span>
          {t(n.kind === "wall_held" ? "ev.wallHeld" : "ev.wallEaten", {
            side: n.side === "ask" ? t("ev.sell") : t("ev.buy"),
            usd: usd(n.usd),
            p: price(n.p),
          })}
        </span>
      );
    case "mine_result":
      return (
        <span>
          {t(n.side === "long" ? "ev.mineLong" : "ev.mineShort", { p: price(n.p), est: usd(n.est), realized: usd(n.realized) })}
        </span>
      );
  }
}

function HlBlock({ hl, usd, t }: { hl: NonNullable<LqRecapView["hl"]>; usd: (v: number) => string; t: T }) {
  const max = Math.max(hl.sold.total, hl.bought.total, 1);
  const parts = (s: typeof hl.sold, opening: string, closing: string) => [
    { k: closing, v: s.closing },
    { k: opening, v: s.opening },
    { k: t("hl.liq"), v: s.liquidated },
    { k: "TWAP", v: s.twap },
  ];
  return (
    <div className="cl-recap-hl">
      <h4>{t("hl.title")}</h4>
      {(
        [
          ["sold", hl.sold, t("hl.sold"), t("hl.openShorts"), t("hl.closeLongs"), "is-down"],
          ["bought", hl.bought, t("hl.bought"), t("hl.openLongs"), t("hl.closeShorts"), "is-up"],
        ] as const
      ).map(([k, s, label, opening, closing, cls]) => (
        <div key={k} className="cl-recap-hl-row">
          <span className={`cl-recap-hl-label ${cls}`}>
            {k === "sold" ? "▼" : "▲"} {label} {usd(s.total)}
          </span>
          <span className="cl-recap-hl-bar" style={{ width: `${(s.total / max) * 100}%` }}>
            {parts(s, opening, closing).map((p, i) => (
              <i key={p.k} className={`seg-${i}`} style={{ width: `${s.total ? (p.v / s.total) * 100 : 0}%` }} title={`${p.k}: ${usd(p.v)}`} />
            ))}
          </span>
          <span className="cl-recap-hl-legend">
            {parts(s, opening, closing)
              .filter((p) => p.v > 0)
              .map((p) => `${p.k} ${usd(p.v)}`)
              .join(" · ")}
          </span>
        </div>
      ))}
      <p className="cl-recap-muted">
        {t("hl.stops", { sell: usd(hl.stopsFired.sell), buy: usd(hl.stopsFired.buy) })}
      </p>
    </div>
  );
}

function VenueBars({ view, usd }: { view: LqRecapView; usd: (v: number) => string }) {
  const rows = view.day?.byVenue ?? [];
  const max = Math.max(1, ...rows.map((r) => r.longUsd + r.shortUsd));
  if (!rows.length) return <p className="cl-recap-empty">—</p>;
  return (
    <ul className="cl-recap-venues">
      {rows.map((r) => (
        <li key={r.venue}>
          <span className="cl-recap-venue">{r.venue}</span>
          <span className="cl-recap-vbar" style={{ width: `${((r.longUsd + r.shortUsd) / max) * 100}%` }}>
            <i className="is-down" style={{ flex: r.longUsd }} />
            <i className="is-up" style={{ flex: r.shortUsd }} />
          </span>
          <span className="cl-recap-num">{usd(r.longUsd + r.shortUsd)}</span>
        </li>
      ))}
    </ul>
  );
}

/** Barras espelhadas por hora (longs ▼ para baixo, shorts ▲ para cima), preço por cima, cascatas marcadas. */
function DayChart({
  view,
  usd,
  time,
  ariaLabel,
}: {
  view: LqRecapView;
  usd: (v: number) => string;
  time: (iso: string) => string;
  ariaLabel: string;
}) {
  const day = view.day!;
  const s = day.series;
  const W = 720;
  const H = 230;
  const top = 16;
  const bottom = 20;
  const mid = top + (H - top - bottom) / 2;
  const half = (H - top - bottom) / 2 - 2;
  const max = Math.max(1, ...s.map((x) => Math.max(x.longUsd, x.shortUsd)));
  const slot = W / s.length;
  const bw = Math.max(3, slot * 0.66);
  const closes = s.map((x) => x.close).filter((v): v is number => v != null);
  const pMin = Math.min(...closes);
  const pMax = Math.max(...closes);
  const py = (v: number) => top + (1 - (v - pMin) / Math.max(1e-9, pMax - pMin)) * (H - top - bottom);
  const line = s
    .map((x, i) => (x.close == null ? null : `${i * slot + slot / 2},${py(x.close).toFixed(1)}`))
    .filter(Boolean)
    .join(" ");
  const t0 = new Date(s[0].t).getTime();
  const span = new Date(s[s.length - 1].t).getTime() + day.bucketMin * 60_000 - t0;
  const cx = (iso: string) => ((new Date(iso).getTime() - t0) / span) * W;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="cl-recap-svg" role="img" aria-label={ariaLabel} preserveAspectRatio="none">
      <line x1={0} x2={W} y1={mid} y2={mid} stroke="var(--wz-border)" />
      {s.map((x, i) => {
        const hu = (x.shortUsd / max) * half;
        const hd = (x.longUsd / max) * half;
        const xx = i * slot + (slot - bw) / 2;
        return (
          <g key={x.t}>
            <title>{`${time(x.t)} · ▼ ${usd(x.longUsd)} · ▲ ${usd(x.shortUsd)}`}</title>
            {hu > 0 && <rect x={xx} y={mid - hu} width={bw} height={hu} fill="var(--wz-up)" opacity={0.85} />}
            {hd > 0 && <rect x={xx} y={mid} width={bw} height={hd} fill="var(--wz-down)" opacity={0.85} />}
            {i % 4 === 0 && (
              <text x={i * slot + slot / 2} y={H - 5} textAnchor="middle" fontSize={11} fill="var(--wz-faint)" style={{ fontFamily: "var(--font-mono)" }}>
                {time(x.t)}
              </text>
            )}
          </g>
        );
      })}
      {line && <polyline points={line} fill="none" stroke="var(--wz-ink)" strokeWidth={1.6} opacity={0.75} />}
      {view.cascades?.items.map((c, idx) => {
        const x = cx(c.start);
        if (x < 0 || x > W) return null;
        return (
          <g key={c.start}>
            <title>{`${time(c.start)} · ${usd(c.usd)} · ${c.minutes} min`}</title>
            <line x1={x} x2={x} y1={top} y2={H - bottom} stroke={c.side === "long" ? "var(--wz-down)" : "var(--wz-up)"} strokeDasharray="3 3" />
            {idx < 3 && <text x={x + 3} y={top + 12 + idx * 13} fontSize={11} fill={c.side === "long" ? "var(--wz-down)" : "var(--wz-up)"} style={{ fontFamily: "var(--font-mono)" }}>
              {c.side === "long" ? "▼" : "▲"} {usd(c.usd)}
            </text>}
          </g>
        );
      })}
      <text x={W - 4} y={top + 2} textAnchor="end" fontSize={11} fill="var(--wz-up)" style={{ fontFamily: "var(--font-mono)" }} dy={9}>
        ▲ {usd(max)}
      </text>
    </svg>
  );
}
