"use client";

import type { WalletAnalysis, WalletView } from "@/lib/data/etherscan";
import { useExpertise } from "@/components/expertise/ExpertiseProvider";
import { MonthBars, ShareBar, WeekHourHeat, monthLabel } from "@/components/carteira/WalletCharts";
import { WalletDonut } from "@/components/carteira/WalletViz";
import { DataAge } from "@/components/explain/DataAge";
import { cn, formatNumber, formatPct, type FormatLocale } from "@/lib/format";
import { useLocale, useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";

/**
 * RELATÓRIO DA CARTEIRA — a análise on-chain explicada em português corrente.
 *
 * Ordem de leitura: o retrato (quanto vale, desde quando, que tipo de conta),
 * a leitura em frases, o que tem, o que faz, com quem, quanto custou, que
 * riscos deixou abertos e quando se mexe. Cada número vem de uma fonte real;
 * o que não se conseguiu ler aparece como "—" com o motivo.
 *
 * Dial: Essencial vê retrato, leitura, posições, autorizações e actividade;
 * Operador junta os padrões; Analista junta horário, maiores movimentos e método.
 */

const ZERO = "0x0000000000000000000000000000000000000000";

export type DeepState = "idle" | "loading" | "ready" | "error";

type T = ReturnType<typeof useTranslations>;

function useFmt() {
  const locale = useLocale();
  const fl: FormatLocale = locale === "pt" ? "pt" : "en";
  const usd = (v: number) =>
    formatNumber(v, fl, {
      currency: "USD",
      decimals: v >= 1000 ? 0 : v >= 1 ? 2 : 4,
      compact: v >= 1e7,
    });
  const qty = (v: number) => {
    const a = Math.abs(v);
    if (a >= 1e6) return formatNumber(v, fl, { compact: true, decimals: 2 });
    if (a >= 1000) return formatNumber(v, fl, { decimals: 0 });
    if (a >= 1) return formatNumber(v, fl, { decimals: 4 });
    if (a === 0) return "0";
    if (a < 0.0001) return `< ${formatNumber(0.0001, fl, { decimals: 4 })}`;
    return formatNumber(v, fl, { decimals: 6 });
  };
  const date = (iso: string, style: "long" | "short" | "month" = "short") => {
    const d = new Date(iso);
    const opts: Intl.DateTimeFormatOptions =
      style === "month"
        ? { month: "long", year: "numeric" }
        : style === "long"
          ? { day: "numeric", month: "long", year: "numeric" }
          : { day: "numeric", month: "short", year: "numeric" };
    let s = new Intl.DateTimeFormat(fl === "pt" ? "pt-PT" : "en-GB", { ...opts, timeZone: "Europe/Lisbon" }).format(d);
    // ortografia tradicional deste projecto: meses com maiúscula ("Setembro")
    if (fl === "pt") s = s.replace(/(^|\s)([a-zç]{3,})(\.?)(?=\s|$)/g, (m, sp, w, dot) => (w === "de" ? m : `${sp}${w[0].toUpperCase()}${w.slice(1)}${dot}`));
    return s;
  };
  return { fl, usd, qty, date };
}

function useAge(t: T) {
  return (iso: string) => {
    const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
    if (s >= 365 * 86400) return t("an.ageY", { n: Math.floor(s / (365.25 * 86400)) });
    if (s >= 30 * 86400) return t("an.ageMo", { n: Math.floor(s / (30.44 * 86400)) });
    if (s >= 86400) return t("an.ageD", { n: Math.floor(s / 86400) });
    if (s >= 3600) return t("an.ageH", { n: Math.floor(s / 3600) });
    return t("an.ageMin", { n: Math.max(1, Math.floor(s / 60)) });
  };
}

/** Cabeçalho de secção: título grande, "i" com explicação, corpo, frase de leitura. */
function Panel({
  title,
  hint,
  reading,
  className,
  children,
  testId,
}: {
  title: string;
  hint?: string;
  reading?: ReactNode;
  className?: string;
  children: ReactNode;
  testId?: string;
}) {
  return (
    <section className={cn("min-w-0 border-t-2 border-ink pt-3", className)} data-testid={testId}>
      <header className="flex items-baseline justify-between gap-3">
        <h2 className="font-display text-title text-ink">{title}</h2>
      </header>
      {hint && <p className="mt-1 max-w-prose text-[0.875rem] leading-relaxed text-muted">{hint}</p>}
      <div className="mt-4">{children}</div>
      {reading && <p className="mt-3 text-[0.9375rem] leading-relaxed text-ink">{reading}</p>}
    </section>
  );
}

function Badge({ tone, children }: { tone: "up" | "down" | "warn" | "muted" | "accent"; children: ReactNode }) {
  const color =
    tone === "up" ? "var(--up)" : tone === "down" ? "var(--down)" : tone === "warn" ? "var(--warn)" : tone === "accent" ? "var(--accent)" : "var(--faint)";
  return (
    <span
      className="inline-flex items-center whitespace-nowrap rounded-sm border px-1.5 py-px font-mono text-[11px] leading-tight"
      style={{ color, borderColor: color }}
    >
      {children}
    </span>
  );
}

export function WalletReport({
  view,
  deep,
  deepError,
  explorer,
}: {
  view: WalletView;
  deep: DeepState;
  deepError: string;
  explorer: string;
}) {
  const t = useTranslations("carteira");
  const { show } = useExpertise();
  const { fl, usd, qty, date } = useFmt();
  const age = useAge(t);
  const a = view.analysis;
  const isBtc = view.chainId === "btc";
  const operator = show("walletDeep");
  const analyst = show("walletLab");

  return (
    <div className="mt-8 space-y-10" data-testid="wallet-report">
      <Hero view={view} a={a} t={t} usd={usd} qty={qty} date={date} age={age} />

      {deep === "loading" && (
        <p className="flex items-center gap-3 border-l-4 border-[var(--accent)] bg-[var(--accent-dim)] px-4 py-3 text-[0.9375rem] text-ink" role="status">
          <span className="inline-block h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-[var(--accent)]" aria-hidden="true" />
          {isBtc ? t("an.loadingDeepBtc") : t("an.loadingDeep")}
        </p>
      )}
      {deep === "error" && (
        <p className="border-l-4 border-[var(--warn)] px-4 py-3 text-[0.9375rem] text-ink" role="status">
          {t("an.deepFailed", { reason: deepError })}
        </p>
      )}

      {a && <Reading view={view} a={a} t={t} usd={usd} qty={qty} date={date} age={age} />}

      <div className="grid gap-x-10 gap-y-10 lg:grid-cols-12">
        <Positions view={view} t={t} usd={usd} qty={qty} fl={fl} className={isBtc ? "lg:col-span-12" : "lg:col-span-8"} />
        {!isBtc && (
          <Panel title={t("an.compTitle")} className="lg:col-span-4">
            <WalletDonut view={view} />
          </Panel>
        )}

        {a && !isBtc && (
          <Approvals a={a} t={t} date={date} qty={qty} explorer={explorer} className="lg:col-span-12" />
        )}
        {a && isBtc && <BtcPanel a={a} t={t} qty={qty} operator={operator} className="lg:col-span-12" />}

        {a && operator && (
          <>
            <SampleNote view={view} a={a} t={t} date={date} className="lg:col-span-12" />
            <Months view={view} a={a} t={t} fl={fl} className="lg:col-span-8" />
            <Fees view={view} a={a} t={t} usd={usd} qty={qty} className="lg:col-span-4" />
            {!isBtc && <Actions a={a} t={t} fl={fl} analyst={analyst} className="lg:col-span-6" />}
            <Counterparties a={a} t={t} isBtc={isBtc} className={isBtc ? "lg:col-span-12" : "lg:col-span-6"} />
          </>
        )}
        {a && analyst && (
          <>
            <WeekHour a={a} t={t} className="lg:col-span-7" />
            <Largest a={a} t={t} usd={usd} qty={qty} date={date} className="lg:col-span-5" />
            <Panel title={t("an.methodTitle")} className="lg:col-span-12">
              <p className="max-w-prose text-[0.875rem] leading-relaxed text-muted">
                {isBtc ? t("an.methodBtc") : t("an.methodEvm")}
              </p>
              <p className="mt-2 max-w-prose text-[0.875rem] leading-relaxed text-muted">{t("an.methodLimits")}</p>
            </Panel>
          </>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */

type Fmt = ReturnType<typeof useFmt>;

function Hero({
  view,
  a,
  t,
  usd,
  qty,
  date,
  age,
}: {
  view: WalletView;
  a: WalletAnalysis | undefined;
  t: T;
  usd: Fmt["usd"];
  qty: Fmt["qty"];
  date: Fmt["date"];
  age: (iso: string) => string;
}) {
  const { fl } = useFmt();
  const isBtc = view.chainId === "btc";
  const facts: { k: string; v: ReactNode; sub?: ReactNode; hint?: string }[] = [
    {
      k: a?.firstSeenExact === false ? t("an.factSinceSample") : t("an.factSince"),
      // com só uma amostra, uma data grande enganaria (o endereço Génese não nasceu ontem)
      v: a?.firstSeen && a.firstSeenExact ? date(a.firstSeen, "month") : "—",
      sub: a?.firstSeen
        ? a.firstSeenExact
          ? t("an.ago", { age: age(a.firstSeen) })
          : t("an.sinceSampleSub", { date: date(a.firstSeen) })
        : null,
    },
    {
      k: isBtc ? t("an.factTxBtc") : t("an.factTxEvm"),
      v: a?.totalTx != null ? formatNumber(a.totalTx, fl, { decimals: 0 }) : "—",
      hint: isBtc ? t("an.factTxBtcHint") : t("an.factTxEvmHint"),
    },
    {
      k: t("an.factLast"),
      v: a?.lastSeen ? t("an.ago", { age: age(a.lastSeen) }) : view.activity[0] ? t("an.ago", { age: age(view.activity[0].time) }) : "—",
      sub: a?.lastSeen ? date(a.lastSeen) : null,
    },
    {
      k: t("an.factKind"),
      v: a ? t(`an.kind.${a.kind}`) : "—",
      hint: a ? t(`an.kindHint.${a.kind}`) : undefined,
    },
  ];
  return (
    <section className="overflow-hidden rounded-sm" data-testid="wallet-hero">
      <div className="bg-[var(--accent)] px-5 pb-6 pt-5 text-[var(--bg)] sm:px-8">
        <p className="font-mono text-[0.8125rem] uppercase tracking-[0.1em] opacity-90">
          {t("an.heroLabel")} · {view.chainName}
        </p>
        <p className="mt-2 font-display text-[clamp(3rem,11vw,7.5rem)] font-semibold leading-[0.9] tracking-[-0.04em] tabular-nums">
          {view.estValueUsd != null ? usd(view.estValueUsd) : "—"}
        </p>
        <p className="mt-3 font-mono text-[0.9375rem] tabular-nums">
          {view.estValueUsd == null && <span className="mr-2">{t("an.heroNoValue")} ·</span>}
          {t("an.heroNative", { amount: qty(view.nativeBalance), symbol: view.nativeSymbol })}
        </p>
        <p className="mt-1 max-w-2xl text-[0.8125rem] opacity-90">{t("an.heroNote")}</p>
        <DataAge at={view.updatedAt} warnAfterMs={5 * 60_000} className="mt-2 block font-mono text-[0.75rem] opacity-90" />
      </div>
      <dl className="grid grid-cols-2 border-x border-b border-line bg-surface lg:grid-cols-4">
        {facts.map((f, i) => (
          <div
            key={f.k}
            className={cn("min-w-0 px-5 py-4 sm:px-6", i % 2 === 1 && "border-l border-line", i >= 2 && "border-t border-line lg:border-t-0", i === 2 && "lg:border-l")}
            title={f.hint}
          >
            <dt className="font-mono text-[0.75rem] uppercase tracking-[0.08em] text-faint">{f.k}</dt>
            <dd className="mt-1 font-display text-[clamp(1.25rem,2.6vw,1.75rem)] font-semibold leading-tight text-ink">{f.v}</dd>
            {f.sub && <dd className="mt-0.5 font-mono text-[0.8125rem] text-muted">{f.sub}</dd>}
            {f.hint && <dd className="mt-1 text-[0.8125rem] leading-snug text-muted">{f.hint}</dd>}
          </div>
        ))}
      </dl>
    </section>
  );
}

function Reading({
  view,
  a,
  t,
  usd,
  qty,
  date,
  age,
}: {
  view: WalletView;
  a: WalletAnalysis;
  t: T;
  usd: Fmt["usd"];
  qty: Fmt["qty"];
  date: Fmt["date"];
  age: (iso: string) => string;
}) {
  const { fl } = useFmt();
  const num = (v: number) => formatNumber(v, fl, { decimals: 0 });
  const isBtc = view.chainId === "btc";
  const out: string[] = [];
  if (a.firstSeen) {
    out.push(
      a.firstSeenExact
        ? t("an.readSince", { date: date(a.firstSeen, "long"), age: age(a.firstSeen) })
        : t("an.readSinceSample", { date: date(a.firstSeen, "long") }),
    );
  }
  if (isBtc && a.totalTx != null && a.lifetime) {
    out.push(t("an.readTxBtc", { n: a.totalTx, c: num(a.totalTx), rec: qty(a.lifetime.received), sent: qty(a.lifetime.sent) }));
  } else if (a.totalTx != null) {
    out.push(t("an.readTxEvm", { n: a.totalTx, c: num(a.totalTx) }));
  }
  // maior posição com preço
  const priced = [
    ...(view.nativeUsd ? [{ s: view.nativeSymbol, v: view.nativeUsd }] : []),
    ...view.tokens.filter((x) => x.usdValue != null && x.usdValue > 0).map((x) => ({ s: x.symbol, v: x.usdValue! })),
  ].sort((x, y) => y.v - x.v);
  if (view.estValueUsd != null && priced.length === 1) {
    out.push(t("an.readValueOne", { usd: usd(view.estValueUsd) }));
  } else if (view.estValueUsd != null && priced.length) {
    out.push(
      t("an.readValue", {
        usd: usd(view.estValueUsd),
        top: priced[0].s,
        pct: formatPct((priced[0].v / view.estValueUsd) * 100, 0, fl, false),
      }),
    );
  } else {
    out.push(t("an.readValueNone"));
  }
  if (a.lastSeen) {
    // se a amostra não chega aos 30 dias, a contagem é um mínimo — dizê-lo
    const partial = a.sample.coverFrom != null && new Date(a.sample.coverFrom).getTime() > new Date(view.updatedAt).getTime() - 30 * 86400_000;
    out.push(
      partial
        ? t("an.readRecentMin", { c: num(a.recent30), age: age(a.lastSeen) })
        : t("an.readRecent", { n: a.recent30, c: num(a.recent30), age: age(a.lastSeen) }),
    );
  }
  const sent = a.actions.reduce((s, x) => s + x.n, 0);
  if (sent > 0 && a.actions[0]) {
    out.push(
      t("an.readMain", {
        what: t(`an.act.${a.actions[0].kind}`).toLowerCase(),
        pct: formatPct((a.actions[0].n / sent) * 100, 0, fl, false),
      }),
    );
  }
  if (a.fees && a.fees.native > 0 && a.fees.usd != null) {
    out.push(t("an.readFees", { native: qty(a.fees.native), symbol: view.nativeSymbol, usd: usd(a.fees.usd) }));
  }
  if (a.approvals) {
    const unl = a.approvals.items.filter((x) => x.unlimited).length;
    out.push(unl > 0 ? t("an.readApprovals", { n: unl }) : t("an.readApprovalsNone"));
  }
  const spam = view.tokens.filter((x) => x.suspect).length;
  if (spam > 0) out.push(t("an.readSpam", { n: spam }));
  if (a.reused) out.push(t("an.readReuse"));

  return (
    <section className="border-l-4 border-ink pl-5" data-testid="wallet-reading">
      <h2 className="font-mono text-[0.8125rem] uppercase tracking-[0.1em] text-faint">{t("an.readTitle")}</h2>
      <p className="mt-2 max-w-4xl font-serif text-[clamp(1.125rem,1.9vw,1.4rem)] leading-[1.5] text-ink">
        {out.join(" ")}
      </p>
    </section>
  );
}

function Positions({
  view,
  t,
  usd,
  qty,
  fl,
  className,
}: {
  view: WalletView;
  t: T;
  usd: Fmt["usd"];
  qty: Fmt["qty"];
  fl: FormatLocale;
  className?: string;
}) {
  const { show } = useExpertise();
  const [all, setAll] = useState(false);
  const total = view.estValueUsd ?? 0;
  const rows = [
    {
      key: "native",
      symbol: view.nativeSymbol,
      name: t("an.nativeRow"),
      amount: view.nativeBalance,
      price: view.nativeUsd != null && view.nativeBalance > 0 ? view.nativeUsd / view.nativeBalance : null,
      value: view.nativeUsd,
      exact: true,
      suspect: false,
    },
    ...view.tokens.map((x) => ({
      key: x.contract,
      symbol: x.symbol,
      name: x.name,
      amount: x.balanceEst,
      price: x.usdPrice,
      value: x.usdValue,
      exact: !!x.balanceExact,
      suspect: !!x.suspect,
    })),
  ];
  // por defeito só o que tem preço (o resto é quase sempre pó ou spam); tudo à distância de um clique
  const limit = show("walletLab") ? 12 : 6;
  const pricedRows = rows.filter((r) => r.key === "native" || r.price != null);
  const visible = all ? rows : pricedRows.slice(0, limit);
  const hidden = rows.length - visible.length;
  const priceFmt = (p: number) => formatNumber(p, fl, { currency: "USD", decimals: p >= 1000 ? 0 : p >= 1 ? 2 : p >= 0.01 ? 4 : 8 });

  return (
    <Panel
      title={t("an.posTitle")}
      className={className}
      testId="wallet-positions"
      reading={view.chainId !== "btc" ? <span className="text-[0.8125rem] text-muted">{t("an.posHint", { n: view.tokenScan.rows })}</span> : undefined}
    >
      <div className="overflow-x-auto" data-scroll-x>
        <table className="w-full border-collapse text-left sm:min-w-[34rem]">
          <thead>
            <tr className="border-b border-line-strong font-mono text-[0.75rem] uppercase tracking-[0.08em] text-faint">
              <th className="py-2 pr-3 font-normal">{t("an.colAsset")}</th>
              <th className="py-2 pr-3 text-right font-normal">{t("an.colQty")}</th>
              <th className="hidden py-2 pr-3 text-right font-normal sm:table-cell">{t("an.colPrice")}</th>
              <th className="py-2 pr-3 text-right font-normal">{t("an.colValue")}</th>
              <th className="hidden w-[22%] py-2 font-normal sm:table-cell">{t("an.colShare")}</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((r) => {
              const share = total > 0 && r.value != null ? r.value / total : 0;
              return (
                <tr key={r.key} className="border-b border-line align-baseline">
                  <td className="py-2.5 pr-3">
                    <span className="font-display text-[1.0625rem] font-semibold text-ink">{r.symbol.slice(0, 14)}</span>
                    <span className="ml-2 inline-flex flex-wrap gap-1 align-middle">
                      {r.key !== "native" && (r.exact ? <Badge tone="up">{t("an.badgeExact")}</Badge> : <Badge tone="muted">{t("an.badgeEst")}</Badge>)}
                      {r.price == null && r.key !== "native" && (r.suspect ? <Badge tone="down">{t("an.badgeSpam")}</Badge> : <Badge tone="warn">{t("an.badgeNoPrice")}</Badge>)}
                    </span>
                    <span className="block max-w-[16rem] truncate text-[0.8125rem] text-muted" title={r.name}>
                      {r.suspect ? "—" : r.name}
                    </span>
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono text-[0.9375rem] tabular-nums text-ink">{qty(r.amount)}</td>
                  <td className="hidden py-2.5 pr-3 text-right font-mono text-[0.875rem] tabular-nums text-muted sm:table-cell">{r.price != null ? priceFmt(r.price) : "—"}</td>
                  <td className="py-2.5 pr-3 text-right font-mono text-[0.9375rem] tabular-nums text-ink">
                    {r.value != null && r.value >= 0.01 ? usd(r.value) : "—"}
                    {/* no telemóvel o peso vem por baixo do valor */}
                    {share > 0 && (
                      <span className="block text-[0.75rem] text-muted sm:hidden">{formatPct(share * 100, share < 0.1 ? 1 : 0, fl, false)}</span>
                    )}
                  </td>
                  <td className="hidden py-2.5 sm:table-cell">
                    {share > 0 ? (
                      <span className="flex items-center gap-2">
                        <ShareBar frac={share} className="flex-1" />
                        <span className="w-12 text-right font-mono text-[0.8125rem] tabular-nums text-muted">
                          {formatPct(share * 100, share < 0.1 ? 1 : 0, fl, false)}
                        </span>
                      </span>
                    ) : (
                      <span className="font-mono text-[0.8125rem] text-faint">—</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {(hidden > 0 || all) && rows.length > pricedRows.slice(0, limit).length && (
        <button type="button" onClick={() => setAll((v) => !v)} className="mt-3 font-mono text-[0.8125rem] text-accent hover:underline">
          {all ? t("an.posLess") : t("an.posMore", { n: rows.length })}
        </button>
      )}
      {view.chainId === "btc" && <p className="mt-3 text-[0.875rem] text-muted">{t("tokensBtc")}</p>}
    </Panel>
  );
}

function Approvals({
  a,
  t,
  date,
  qty,
  explorer,
  className,
}: {
  a: WalletAnalysis;
  t: T;
  date: Fmt["date"];
  qty: Fmt["qty"];
  explorer: string;
  className?: string;
}) {
  const ap = a.approvals;
  const unl = ap ? ap.items.filter((x) => x.unlimited).length : 0;
  const lim = ap ? ap.items.length - unl : 0;
  const tone = !ap ? "var(--warn)" : unl > 0 ? "var(--down)" : "var(--up)";
  return (
    <section className={cn("min-w-0", className)} data-testid="wallet-approvals">
      <div className="flex flex-wrap items-end justify-between gap-3 px-5 py-4 text-[var(--bg)] sm:px-6" style={{ background: tone }}>
        <div>
          <h2 className="font-display text-title">{t("an.apTitle")}</h2>
          <p className="mt-1 max-w-3xl text-[0.9375rem] leading-relaxed">{t("an.apExplain")}</p>
        </div>
        {ap && (
          <p className="font-display text-[clamp(2.25rem,5vw,3.5rem)] font-semibold leading-none tabular-nums">
            {unl}
            <span className="ml-2 align-middle font-mono text-[0.875rem] font-normal">{t("an.apCount", { n: unl, m: lim })}</span>
          </p>
        )}
      </div>
      <div className="border-x border-b border-line bg-surface px-5 py-4 sm:px-6">
        {!ap ? (
          <p className="text-[0.9375rem] text-ink">{t("an.apNotRead")}</p>
        ) : ap.items.length === 0 ? (
          <p className="text-[0.9375rem] text-ink">{t("an.apNone")}</p>
        ) : (
          <div className="overflow-x-auto" data-scroll-x>
            <table className="w-full border-collapse text-left sm:min-w-[36rem]">
              <thead>
                <tr className="border-b border-line-strong font-mono text-[0.75rem] uppercase tracking-[0.08em] text-faint">
                  <th className="py-2 pr-3 font-normal">{t("an.apToken")}</th>
                  <th className="py-2 pr-3 font-normal">{t("an.apSpender")}</th>
                  <th className="py-2 pr-3 font-normal">{t("an.apAmount")}</th>
                  <th className="hidden py-2 font-normal sm:table-cell">{t("an.apSince")}</th>
                </tr>
              </thead>
              <tbody>
                {ap.items.map((x) => (
                  <tr key={`${x.token}-${x.spender}`} className="border-b border-line align-baseline">
                    <td className="py-2.5 pr-3">
                      <span className="font-display text-[1rem] font-semibold text-ink">{x.tokenSymbol}</span>
                      <a href={x.url} target="_blank" rel="noopener noreferrer" className="block whitespace-nowrap font-mono text-[0.75rem] text-muted sm:hidden">
                        {date(x.setAt)} ↗
                      </a>
                    </td>
                    <td className="py-2.5 pr-3">
                      <a href={`${explorer}/address/${x.spender}`} target="_blank" rel="noopener noreferrer" className="whitespace-nowrap font-mono text-[0.875rem] text-accent hover:underline">
                        {x.spenderLabel ?? `${x.spender.slice(0, 6)}…${x.spender.slice(-4)}`} ↗
                      </a>
                    </td>
                    <td className="py-2.5 pr-3">
                      {x.unlimited ? (
                        <Badge tone="down">▼ {t("an.apUnlimited")}</Badge>
                      ) : (
                        <span className="font-mono text-[0.875rem] tabular-nums text-ink">
                          {x.allowance != null ? qty(x.allowance) : t("an.apLimited")}
                        </span>
                      )}
                    </td>
                    <td className="hidden py-2.5 sm:table-cell">
                      <a href={x.url} target="_blank" rel="noopener noreferrer" className="font-mono text-[0.8125rem] text-muted hover:text-ink hover:underline">
                        {date(x.setAt)} ↗
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {ap && <p className="mt-3 max-w-3xl text-[0.8125rem] leading-relaxed text-muted">{t("an.apChecked", { checked: ap.checked, total: ap.total })}{ap.capped ? ` ${t("an.apCapped")}` : ""}</p>}
        <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.875rem]">
          <a href={`${explorer}/tokenapprovalchecker`} target="_blank" rel="noopener noreferrer" className="font-semibold text-accent hover:underline">
            {t("an.apRevoke")} ↗
          </a>
          <span className="text-muted">{t("an.apSafety")}</span>
        </p>
      </div>
    </section>
  );
}

function BtcPanel({
  a,
  t,
  qty,
  operator,
  className,
}: {
  a: WalletAnalysis;
  t: T;
  qty: Fmt["qty"];
  operator: boolean;
  className?: string;
}) {
  const { fl } = useFmt();
  const life = a.lifetime;
  const maxLife = life ? Math.max(life.received, life.sent, 1e-12) : 1;
  const maxBucket = a.utxo ? Math.max(1e-12, ...a.utxo.buckets.map((b) => b.btc)) : 1;
  return (
    <Panel title={t("an.btcTitle")} hint={t(`an.kindHint.${a.kind}`)} className={className} testId="wallet-btc">
      <div className="grid gap-8 md:grid-cols-2">
        <div>
          {life && (
            <dl className="space-y-4">
              {(
                [
                  ["lifeReceived", life.received, "var(--up)", "▲"],
                  ["lifeSent", life.sent, "var(--down)", "▼"],
                ] as const
              ).map(([k, v, c, ar]) => (
                <div key={k}>
                  <dt className="font-mono text-[0.75rem] uppercase tracking-[0.08em] text-faint">{t(`an.${k}`)}</dt>
                  <dd className="mt-1 font-display text-[clamp(1.75rem,4vw,2.75rem)] font-semibold leading-none tabular-nums" style={{ color: c }}>
                    {ar} {qty(v)} <span className="text-[0.5em] text-muted">BTC</span>
                  </dd>
                  <ShareBar frac={v / maxLife} color={c} className="mt-2 h-3" />
                </div>
              ))}
            </dl>
          )}
          <p className="mt-3 text-[0.8125rem] text-muted">{t("an.lifeNote")}</p>
          {a.reused != null && (
            <div className="mt-5 border-l-4 pl-3" style={{ borderColor: a.reused ? "var(--warn)" : "var(--up)" }}>
              <p className="font-display text-[1.0625rem] font-semibold text-ink">{a.reused ? t("an.reuseYes") : t("an.reuseNo")}</p>
              <p className="mt-1 text-[0.875rem] leading-relaxed text-muted">{a.reused ? t("an.reuseYesHint") : t("an.reuseNoHint")}</p>
            </div>
          )}
        </div>
        {operator && (
          <div data-testid="wallet-utxo">
            <h3 className="font-display text-[1.0625rem] font-semibold text-ink">{t("an.utxoTitle")}</h3>
            <p className="mt-1 text-[0.875rem] leading-relaxed text-muted">{t("an.utxoHint")}</p>
            {a.utxo ? (
              <>
                <ul className="mt-4 space-y-2">
                  {a.utxo.buckets.map((b) => (
                    <li key={b.key} className="grid grid-cols-[6.5rem_1fr_auto] items-center gap-3">
                      <span className="font-mono text-[0.8125rem] text-muted">{t(`an.utxoB.${b.key}`)}</span>
                      <ShareBar frac={b.btc / maxBucket} color="var(--accent)" className="h-3" />
                      <span className="text-right font-mono text-[0.8125rem] tabular-nums text-ink">
                        {qty(b.btc)} · {formatNumber(b.n, fl, { decimals: 0 })}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="mt-3 font-mono text-[0.8125rem] text-ink">
                  {t("an.utxoCount", { n: a.utxo.count, c: formatNumber(a.utxo.count, fl, { decimals: 0 }), dust: a.utxo.dust, d: formatNumber(a.utxo.dust, fl, { decimals: 0 }) })}
                </p>
                <p className="mt-1 text-[0.8125rem] text-muted">{t("an.utxoDust")}</p>
              </>
            ) : (
              <p className="mt-4 text-[0.9375rem] text-ink">{t("an.utxoTooMany")}</p>
            )}
          </div>
        )}
      </div>
    </Panel>
  );
}

function SampleNote({ view, a, t, date, className }: { view: WalletView; a: WalletAnalysis; t: T; date: Fmt["date"]; className?: string }) {
  const { fl } = useFmt();
  if (!a.sample.from || !a.sample.to) return null;
  const n = (v: number) => formatNumber(v, fl, { decimals: 0 });
  const isBtc = view.chainId === "btc";
  const args = {
    txs: n(a.sample.txs),
    transfers: n(a.sample.transfers),
    total: n(a.totalTx ?? a.sample.txs),
    from: date(a.sample.from),
    to: date(a.sample.to),
  };
  const key = isBtc ? (a.sample.complete ? "an.sampleBtcFull" : "an.sampleBtc") : a.sample.complete ? "an.sampleEvmFull" : "an.sampleEvm";
  return (
    <p className={cn("border-y border-line py-2 font-mono text-[0.8125rem] leading-relaxed text-muted", className)} data-testid="wallet-sample">
      {t(key, args)}
    </p>
  );
}

function Months({ view, a, t, fl, className }: { view: WalletView; a: WalletAnalysis; t: T; fl: FormatLocale; className?: string }) {
  const [mode, setMode] = useState<"count" | "volume">("count");
  if (a.months.length < 2) return null; // um mês só não faz gráfico: a leitura e a amostra já o dizem
  // o mês onde a cobertura começa também é parcial
  const partialUpTo = a.sample.coverFrom ? a.sample.coverFrom.slice(0, 7) : null;
  // o "mais movimentado" só entre meses lidos por inteiro (um mês parcial pode enganar)
  const whole = a.months.filter((m) => partialUpTo == null || m.month > partialUpTo);
  const busiest = [...(whole.length ? whole : a.months)].sort((x, y) => y.txIn + y.txOut - (x.txIn + x.txOut))[0];
  return (
    <Panel
      title={t("an.monthsTitle")}
      hint={t("an.monthsHint")}
      className={className}
      testId="wallet-months"
      reading={
        <>
          {t("an.monthsReading", {
            month: monthLabel(busiest.month, fl, true),
            n: busiest.txIn + busiest.txOut,
            c: formatNumber(busiest.txIn + busiest.txOut, fl, { decimals: 0 }),
          })}
          {partialUpTo && <span className="ml-1 text-muted">{t("an.monthsPartial")}</span>}
        </>
      }
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1" role="radiogroup">
          {(["count", "volume"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={mode === m}
              onClick={() => setMode(m)}
              className={cn(
                "border px-2.5 py-1 font-mono text-[0.8125rem] transition",
                mode === m ? "border-ink bg-ink text-bg" : "border-line text-muted hover:text-ink",
              )}
            >
              {m === "count" ? t("an.monthsCount") : t("an.monthsVolume", { symbol: view.nativeSymbol })}
            </button>
          ))}
        </div>
        <span className="flex gap-3 font-mono text-[0.8125rem]">
          <span className="text-up">{t("an.legendIn")}</span>
          <span className="text-down">{t("an.legendOut")}</span>
        </span>
      </div>
      <MonthBars months={a.months} mode={mode} locale={fl} ariaLabel={t("an.monthsAria")} partialUpTo={partialUpTo} />
    </Panel>
  );
}

function Fees({ view, a, t, usd, qty, className }: { view: WalletView; a: WalletAnalysis; t: T; usd: Fmt["usd"]; qty: Fmt["qty"]; className?: string }) {
  const { fl } = useFmt();
  const f = a.fees;
  return (
    <Panel title={t("an.feesTitle")} hint={t("an.feesHint")} className={className} testId="wallet-fees">
      {f ? (
        <>
          <p className="font-display text-[clamp(2rem,4.5vw,3.25rem)] font-semibold leading-none tabular-nums text-ink">
            {qty(f.native)} <span className="text-[0.45em] text-muted">{view.nativeSymbol}</span>
          </p>
          {f.usd != null && <p className="mt-2 font-mono text-[0.875rem] text-muted">{t("an.feesUsd", { usd: usd(f.usd) })}</p>}
          <p className="mt-2 text-[0.9375rem] text-ink">{t("an.feesBody", { n: f.txs, c: formatNumber(f.txs, fl, { decimals: 0 }) })}</p>
          {f.failed > 0 && <p className="mt-2 text-[0.875rem] text-down">{t("an.feesFailed", { n: f.failed })}</p>}
          {view.chainId === "btc" && <p className="mt-2 text-[0.8125rem] text-muted">{t("an.feesBtcNote")}</p>}
        </>
      ) : (
        <p className="text-[0.9375rem] text-ink">{t("an.feesNone")}</p>
      )}
    </Panel>
  );
}

function Actions({ a, t, fl, analyst, className }: { a: WalletAnalysis; t: T; fl: FormatLocale; analyst: boolean; className?: string }) {
  const total = a.actions.reduce((s, x) => s + x.n, 0);
  return (
    <Panel title={t("an.actionsTitle")} hint={t("an.actionsHint")} className={className} testId="wallet-actions">
      {total === 0 ? (
        <p className="text-[0.9375rem] text-ink">{t("an.actionsEmpty")}</p>
      ) : (
        <ul className="space-y-3">
          {a.actions.map((x) => (
            <li key={x.kind}>
              <div className="flex items-baseline justify-between gap-3">
                <span className="font-display text-[1rem] font-semibold text-ink">{t(`an.act.${x.kind}`)}</span>
                <span className="font-mono text-[0.875rem] tabular-nums text-ink">
                  {formatNumber(x.n, fl, { decimals: 0 })} · {formatPct((x.n / total) * 100, x.n / total < 0.01 ? 1 : 0, fl, false)}
                </span>
              </div>
              <ShareBar frac={x.n / a.actions[0].n} className="mt-1.5 h-2.5" />
              <p className="mt-1 text-[0.8125rem] leading-snug text-muted">{t(`an.actHint.${x.kind}`)}</p>
              {analyst && x.examples.length > 0 && (
                <p className="mt-0.5 truncate font-mono text-[0.75rem] text-faint" title={x.examples.join(", ")}>
                  {t("an.actionsFns", { fns: x.examples.join(", ") })}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function Counterparties({ a, t, isBtc, className }: { a: WalletAnalysis; t: T; isBtc: boolean; className?: string }) {
  const { fl } = useFmt();
  const max = Math.max(1, ...a.counterparties.map((c) => c.n));
  return (
    <Panel title={t("an.cpTitle")} hint={t("an.cpHint")} className={className} testId="wallet-counterparties">
      {a.counterparties.length === 0 ? (
        <p className="text-[0.9375rem] text-ink">{t("an.cpEmpty")}</p>
      ) : (
        <ol className={cn("space-y-3", isBtc && "md:grid md:grid-cols-2 md:gap-x-8 md:space-y-0 md:gap-y-3")}>
          {a.counterparties.map((c, i) => {
            const name = c.address.toLowerCase() === ZERO ? t("an.zeroAddr") : c.label;
            return (
              <li key={c.address} className="grid grid-cols-[1.5rem_1fr] gap-x-2">
                <span className="font-mono text-[0.8125rem] text-faint">{i + 1}</span>
                <div className="min-w-0">
                  <div className="flex items-baseline justify-between gap-3">
                    <a href={c.url} target="_blank" rel="noopener noreferrer" className="min-w-0 truncate text-accent hover:underline" title={c.address}>
                      {name ? <span className="font-semibold">{name}</span> : <span className="font-mono text-[0.875rem]">{c.address.slice(0, 10)}…{c.address.slice(-6)}</span>} ↗
                    </a>
                    <span className="shrink-0 font-mono text-[0.875rem] tabular-nums text-ink">{formatNumber(c.n, fl, { decimals: 0 })}×</span>
                  </div>
                  <span className="mt-1 flex h-2 overflow-hidden rounded-sm bg-[var(--surface-2)]" aria-hidden="true" style={{ width: `${Math.max(6, (c.n / max) * 100)}%` }}>
                    <span style={{ width: `${(c.nIn / c.n) * 100}%`, background: "var(--up)" }} />
                    <span style={{ width: `${(c.nOut / c.n) * 100}%`, background: "var(--down)" }} />
                  </span>
                  <span className="mt-0.5 block font-mono text-[0.75rem] text-muted">
                    <span className="text-up">▲ {t("an.cpIn", { n: c.nIn })}</span> · <span className="text-down">▼ {t("an.cpOut", { n: c.nOut })}</span>
                  </span>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </Panel>
  );
}

function WeekHour({ a, t, className }: { a: WalletAnalysis; t: T; className?: string }) {
  const days = t("an.days").split(",");
  const daysLong = t("an.daysLong").split(",");
  const hours = new Array(24).fill(0);
  const dayTot = new Array(7).fill(0);
  a.weekHour.forEach((row, d) =>
    row.forEach((v, h) => {
      hours[h] += v;
      dayTot[d] += v;
    }),
  );
  const total = hours.reduce((s, v) => s + v, 0);
  if (total === 0) return null;
  const h = hours.indexOf(Math.max(...hours));
  const d = dayTot.indexOf(Math.max(...dayTot));
  const activeHours = hours.filter((v) => v > 0).length;
  const reading =
    total >= 200 && activeHours >= 22
      ? `${t("an.whReading", { h, h1: (h + 1) % 24, d: daysLong[d] })} ${t("an.whBot", { n: activeHours })}`
      : t("an.whReading", { h, h1: (h + 1) % 24, d: daysLong[d] });
  return (
    <Panel title={t("an.whTitle")} hint={t("an.whHint")} className={className} testId="wallet-weekhour" reading={reading}>
      <WeekHourHeat grid={a.weekHour} days={days} ariaLabel={t("an.whAria")} />
    </Panel>
  );
}

function Largest({ a, t, usd, qty, date, className }: { a: WalletAnalysis; t: T; usd: Fmt["usd"]; qty: Fmt["qty"]; date: Fmt["date"]; className?: string }) {
  if (!a.largest.length) return null;
  return (
    <Panel title={t("an.largestTitle")} hint={t("an.largestHint")} className={className} testId="wallet-largest">
      <ul className="divide-y divide-line">
        {a.largest.map((m) => (
          <li key={`${m.hash}-${m.symbol}-${m.amount}`} className="flex items-baseline justify-between gap-3 py-2">
            <span className="min-w-0">
              <span className={cn("font-mono text-[0.875rem]", m.direction === "in" ? "text-up" : m.direction === "out" ? "text-down" : "text-faint")}>
                {m.direction === "in" ? "▲" : m.direction === "out" ? "▼" : "⇄"} {qty(m.amount)} {m.symbol}
              </span>
              <a href={m.url} target="_blank" rel="noopener noreferrer" className="ml-2 font-mono text-[0.75rem] text-muted hover:underline">
                {date(m.time)} ↗
              </a>
            </span>
            <span className="shrink-0 font-mono text-[0.875rem] tabular-nums text-ink">{m.usd != null ? usd(m.usd) : "—"}</span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
