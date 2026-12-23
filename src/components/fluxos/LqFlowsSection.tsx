"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Instrumento } from "@/components/instrument/Instrumento";
import { LqUpdateStatus } from "@/components/frente/LqUpdateStatus";
import { useExpertise } from "@/components/expertise/ExpertiseProvider";
import { cn, formatNumber, formatPct, type FormatLocale } from "@/lib/format";
import type { LqFlowsView, ReservesView, TransfersView } from "@/lib/fluxos/lqFlows";

/**
 * FLUXOS · reservas nas corretoras e transferências grandes (API paga da
 * liquidate.fun). Factos e direcção; a leitura usa "consistente com", nunca
 * "causado por", e não há cor de "bom" ou "mau" — só ▲▼.
 */

const REFRESH_MS = 15 * 60_000;

export function LqFlowsSection() {
  const t = useTranslations("fluxos.lq");
  const fl: FormatLocale = useLocale() === "pt" ? "pt" : "en";
  const time = (iso: string | null) => iso && Number.isFinite(Date.parse(iso))
    ? new Date(iso).toLocaleString(fl === "pt" ? "pt-PT" : "en-GB", {day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit",timeZone:"Europe/Lisbon"})
    : "—";
  const { show } = useExpertise();
  const [view, setView] = useState<LqFlowsView | null>(null);
  const [failed, setFailed] = useState(false);
  const [coin, setCoin] = useState<"BTC" | "ETH">("BTC");

  useEffect(() => {
    let alive = true;
    let lastLoad = 0;
    const load = () => {
      if (document.hidden) return;
      lastLoad = Date.now();
      void fetch("/api/lq/flows")
        .then((r) => (r.ok ? (r.json() as Promise<LqFlowsView>) : Promise.reject(new Error(String(r.status)))))
        .then((v) => {
          if (!alive) return;
          setView(v);
          setFailed(false);
        })
        .catch(() => alive && setFailed(true));
    };
    const onVis = () => {
      if (!document.hidden && Date.now() - lastLoad >= REFRESH_MS) load();
    };
    load();
    const id = setInterval(load, REFRESH_MS);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      alive = false;
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  const usd = (v: number) => formatNumber(v, fl, { currency: "USD", compact: true, decimals: Math.abs(v) >= 1e9 ? 2 : 1 });
  const qty = (v: number) => formatNumber(v, fl, { decimals: 0 });
  const res = view?.reserves[coin] ?? null;
  const resErr = view?.errors[coin === "BTC" ? "reservesBTC" : "reservesETH"];
  const loading = view == null && !failed;
  // em "down" o Instrumento mostra só "—": o motivo concreto vai na leitura por baixo
  const why = (code: string | undefined) => (failed ? t("unavailable") : code ? t(`err.${code}`) : t("unavailable"));

  return (
    <div className="sala sala--anexa mt-2" data-testid="lq-flows">
      {(view?.paused || failed) && (
        <LqUpdateStatus at={view?.lastGoodAt ?? view?.asOf} hasData={!!(res || view?.transfers)} />
      )}
      <Instrumento
        title={t("resTitle")}
        hint={t("resHint")}
        asOf={res?.at ?? null}
        state={res ? (view?.late || failed ? "stale" : "ok") : loading ? "ok" : "down"}
        reading={!res && !loading ? why(resErr) : undefined}
        className="anexa-6 p-4"
        actions={
          <span className="inline-flex gap-1" role="radiogroup" aria-label={t("resTitle")}>
            {(["BTC", "ETH"] as const).map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={coin === c}
                onClick={() => setCoin(c)}
                className={cn(
                  "rounded px-1.5 py-0.5 font-mono text-[0.75rem]",
                  coin === c ? "bg-ink text-bg" : "text-muted hover:text-ink",
                )}
              >
                {c}
              </button>
            ))}
          </span>
        }
      >
        {res && <p className="flow-source">liquidate.fun · {time(res.at)} {(failed || view?.late) && t("late")}</p>}
        {res ? <Reserves r={res} t={t} fl={fl} qty={qty} usd={usd} /> : <p className="py-6 text-meta text-faint">{loading ? t("loading") : t("unavailable")}</p>}
      </Instrumento>

      <Instrumento
        title={t("trTitle")}
        hint={t("trHint")}
        asOf={view?.asOf ?? null}
        state={view?.transfers ? (view.late || failed ? "stale" : "ok") : loading ? "ok" : "down"}
        reading={!view?.transfers && !loading ? why(view?.errors.transfers) : undefined}
        className="anexa-6 p-4"
      >
        {view?.transfers && <p className="flow-source">liquidate.fun · {time(view.asOf)} {(failed || view.late) && t("late")}</p>}
        {view?.transfers ? (
          <Transfers tr={view.transfers} t={t} fl={fl} usd={usd} detailed={show("walletDeep")} />
        ) : (
          <p className="py-6 text-meta text-faint">{loading ? t("loading") : t("unavailable")}</p>
        )}
      </Instrumento>
    </div>
  );
}

type T = ReturnType<typeof useTranslations>;

function Reserves({ r, t, fl, qty, usd }: { r: ReservesView; t: T; fl: FormatLocale; qty: (v: number) => string; usd: (v: number) => string }) {
  const arrow = (v: number | null) => (v == null ? "—" : `${v >= 0 ? "▲" : "▼"} ${qty(Math.abs(v))}`);
  const maxEx = Math.max(1, ...r.exchanges.map((e) => e.balance));
  const d7 = r.chg.d7;
  return (
    <div className="flex flex-col gap-4">
      <div>
        <p className="font-display text-[clamp(2.25rem,4.5vw,3.5rem)] font-semibold leading-none tracking-[-0.03em] tabular-nums text-ink">
          {qty(r.balance)} <span className="text-[0.4em] text-muted">{r.coin}</span>
        </p>
        <p className="mt-1 font-mono text-[0.8125rem] text-muted">≈ {usd(r.usd)}</p>
      </div>
      <dl className="grid grid-cols-3 gap-px overflow-hidden border border-line bg-[var(--line)]">
        {(
          [
            ["1d", r.chg.d1],
            ["7d", r.chg.d7],
            ["30d", r.chg.d30],
          ] as const
        ).map(([k, v]) => (
          <div key={k} className="bg-surface px-3 py-2">
            <dt className="font-mono text-[0.75rem] text-faint">{t(`win.${k}`)}</dt>
            <dd className="mt-0.5 font-mono text-[0.9375rem] font-semibold tabular-nums text-ink">{arrow(v)}</dd>
          </div>
        ))}
      </dl>
      {r.daily.length > 7 && <DailyLine points={r.daily} label={t("dailyAria", { coin: r.coin })} />}
      <ul className="space-y-1.5">
        {r.exchanges.map((e) => (
          <li key={e.name} className="grid grid-cols-[6.5rem_1fr_auto] items-center gap-2">
            <span className="truncate font-mono text-[0.8125rem] text-ink">{e.name}</span>
            <span className="h-2 overflow-hidden rounded-sm bg-[var(--surface-2)]">
              <span className="block h-full bg-[var(--accent)]" style={{ width: `${(e.balance / maxEx) * 100}%` }} />
            </span>
            <span className="font-mono text-[0.75rem] tabular-nums text-muted">{formatPct(e.share * 100, 1, fl, false)}</span>
          </li>
        ))}
      </ul>
      <p className="text-[0.9375rem] leading-relaxed text-ink">
        {d7 == null
          ? t("readingNone")
          : t(d7 < 0 ? "readingOut" : "readingIn", { qty: qty(Math.abs(d7)), coin: r.coin })}
      </p>
      <p className="text-[0.75rem] leading-snug text-faint">{t("resNote")}</p>
    </div>
  );
}

function DailyLine({ points, label }: { points: { day: string; balance: number }[]; label: string }) {
  const W = 600;
  const H = 90;
  const vals = points.map((p) => p.balance);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const x = (i: number) => (i / (points.length - 1)) * W;
  const y = (v: number) => 6 + (1 - (v - min) / Math.max(1e-9, max - min)) * (H - 12);
  const d = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.balance).toFixed(1)}`).join(" ");
  return (
    <figure className="m-0">
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-[90px] w-full" preserveAspectRatio="none" role="img" aria-label={label}>
        <path d={`${d} L${W},${H} L0,${H} Z`} fill="var(--accent)" opacity={0.12} />
        <path d={d} fill="none" stroke="var(--accent)" strokeWidth={2} vectorEffect="non-scaling-stroke" />
      </svg>
      <figcaption className="mt-1 flex justify-between font-mono text-[0.75rem] text-faint">
        <span>{points[0].day}</span>
        <span>{points[points.length - 1].day}</span>
      </figcaption>
    </figure>
  );
}

function Transfers({ tr, t, fl, usd, detailed }: { tr: TransfersView; t: T; fl: FormatLocale; usd: (v: number) => string; detailed: boolean }) {
  const maxAsset = Math.max(1, ...tr.byAsset.map((a) => a.usd));
  const maxNet = Math.max(1, ...tr.netSides.map((s) => Math.abs(s.netUsd)));
  const time = (iso: string) =>
    new Date(iso).toLocaleString(fl === "pt" ? "pt-PT" : "en-GB", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", timeZone: "Europe/Lisbon" });
  return (
    <div className="flex flex-col gap-4">
      <div>
        <p className="font-display text-[clamp(2.25rem,4.5vw,3.5rem)] font-semibold leading-none tracking-[-0.03em] tabular-nums text-ink">
          {usd(tr.usd)}
        </p>
        <p className="mt-1 font-mono text-[0.8125rem] text-muted">
          {t("trCount", { n: tr.count, c: formatNumber(tr.count, fl, { decimals: 0 }), h: tr.hours })}
        </p>
      </div>

      <ul className="space-y-1.5" aria-label={t("byAsset")}>
        {tr.byAsset.map((a) => (
          <li key={a.asset} className="grid grid-cols-[4.5rem_1fr_auto] items-center gap-2">
            <span className="font-mono text-[0.8125rem] text-ink">{a.asset}</span>
            <span className="h-2 overflow-hidden rounded-sm bg-[var(--surface-2)]">
              <span className="block h-full bg-[var(--accent-2)]" style={{ width: `${(a.usd / maxAsset) * 100}%` }} />
            </span>
            <span className="font-mono text-[0.75rem] tabular-nums text-muted">{usd(a.usd)}</span>
          </li>
        ))}
      </ul>

      <div>
        <h4 className="font-mono text-[0.75rem] text-faint">{t("netTitle")}</h4>
        <ul className="mt-2 space-y-1.5">
          {tr.netSides.map((s) => (
            <li key={s.name} className="grid grid-cols-[minmax(0,8rem)_1fr_auto] items-center gap-2">
              <span className="truncate text-[0.8125rem] text-ink" title={s.name}>
                {s.name}
              </span>
              {/* barra divergente: à direita recebeu mais do que enviou, à esquerda o contrário */}
              <span className="relative h-2 rounded-sm bg-[var(--surface-2)]">
                <span
                  className="absolute top-0 h-full rounded-sm bg-[var(--ink)] opacity-70"
                  style={
                    s.netUsd >= 0
                      ? { left: "50%", width: `${(s.netUsd / maxNet) * 50}%` }
                      : { right: "50%", width: `${(-s.netUsd / maxNet) * 50}%` }
                  }
                />
                <span className="absolute left-1/2 top-[-2px] h-3 w-px bg-[var(--line-strong)]" />
              </span>
              <span className="font-mono text-[0.75rem] tabular-nums text-ink">
                {s.netUsd >= 0 ? "▲" : "▼"} {usd(Math.abs(s.netUsd))}
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-1 text-[0.75rem] text-faint">{t("netNote")}</p>
      </div>

      {detailed && tr.largest.length > 0 && (
        <details className="flow-table">
          <summary>{t("largestTitle")}</summary>
          <ol className="mt-2 divide-y divide-line">
            {tr.largest.map((r, i) => (
              <li key={`${r.t}-${i}`} className="grid grid-cols-[auto_1fr_auto] items-baseline gap-x-3 py-1.5 text-[0.8125rem]">
                <time className="font-mono text-[0.75rem] text-faint">{time(r.t)}</time>
                <span className="min-w-0 text-ink [overflow-wrap:anywhere] sm:truncate">
                  {r.from ?? t("unknown")} → {r.to ?? t("unknown")}
                  <span className="ml-1 font-mono text-[0.75rem] text-faint">· {r.chain}</span>
                </span>
                <span className="font-mono tabular-nums text-ink">
                  {usd(r.usd)} <span className="text-muted">{r.asset}</span>
                </span>
              </li>
            ))}
          </ol>
        </details>
      )}
      <p className="text-[0.75rem] leading-snug text-faint">{t("trNote")}</p>
    </div>
  );
}
