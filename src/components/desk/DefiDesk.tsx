"use client";

import { PegWatch } from "@/components/defi/PegWatch";
import { ProtocolRing } from "@/components/defi/ProtocolRing";
import { TvlChart } from "@/components/defi/TvlChart";
import { YieldBars } from "@/components/defi/YieldBars";
import { ExpertiseGate } from "@/components/expertise/ExpertiseGate";
import { Instrumento } from "@/components/instrument/Instrumento";
import { Link } from "@/i18n/navigation";
import { deltaClass, formatNumber, formatPct } from "@/lib/format";
import type { YieldPool } from "@/lib/data/yields";
import type { SeriesPoint } from "@/lib/stats";
import type { DefiSnapshot } from "@/lib/types";
import { useLocale, useTranslations } from "next-intl";
import { useMemo, useState } from "react";

type ProtoSort = "tvl" | "move";

/**
 * DEFI — Observatório on-chain completo (sem CEXs no ranking DeFi).
 * 4 KPIs no topo + Anel/TVL 90d & Quota de Cadeias + Paridade/Yields/Movimentos
 * + Tabela pesquisável e filtrável de protocolos on-chain.
 */
export function DefiDesk({
  data,
  yields = [],
  tvlPoints = [],
  tvlAt = null,
}: {
  data: DefiSnapshot;
  yields?: YieldPool[];
  yieldsAt?: string | null;
  tvlPoints?: SeriesPoint[];
  tvlAt?: string | null;
}) {
  const t = useTranslations("defi");
  const locale = useLocale();
  const fl = locale === "pt" ? ("pt" as const) : ("en" as const);
  const isPt = fl === "pt";
  const [sort, setSort] = useState<ProtoSort>("tvl");
  const [catFilter, setCatFilter] = useState<string>("all");
  const [protoQuery, setProtoQuery] = useState("");
  const [stableYieldsOnly, setStableYieldsOnly] = useState(false);

  // Excluir exchanges centralizadas (CEX) do ranking DeFi on-chain
  const onChainProtocols = useMemo(
    () => data.protocols.filter((p) => !/^cex$/i.test(p.category.trim())),
    [data.protocols],
  );

  const categories = useMemo(
    () =>
      Array.from(
        new Set(onChainProtocols.map((p) => p.category).filter(Boolean)),
      ).slice(0, 6),
    [onChainProtocols],
  );

  const protocols = useMemo(() => {
    const q = protoQuery.trim().toLowerCase();
    return [...onChainProtocols]
      .filter((p) => catFilter === "all" || p.category === catFilter)
      .filter((p) => !q || p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q))
      .sort((a, b) =>
        sort === "move"
          ? (b.change1d ?? -Infinity) - (a.change1d ?? -Infinity)
          : b.tvl - a.tvl,
      );
  }, [onChainProtocols, catFilter, protoQuery, sort]);

  const topChains = data.chains.slice(0, 7);
  const totalChainTvl = topChains.reduce((s, c) => s + c.tvl, 0) || 1;
  const topChain = topChains[0];

  const filteredYields = useMemo(() => {
    if (!stableYieldsOnly) return yields;
    return yields.filter((y) => /usd|dai|eur/i.test(y.symbol));
  }, [yields, stableYieldsOnly]);

  const stableSupply = useMemo(
    () => data.stablecoins.reduce((s, st) => s + (st.circulating ?? 0), 0),
    [data.stablecoins],
  );

  const usd = (n: number, dec = 1) =>
    formatNumber(n, fl, { compact: true, currency: "USD", decimals: dec });
  const pct = (n: number, d = 2) => formatPct(n, d, fl);

  const sortActions = (
    <span
      className="inline-flex rounded-lg border border-line bg-bg p-0.5"
      role="group"
      aria-label={t("sortLabel")}
    >
      {(["tvl", "move"] as const).map((s) => (
        <button
          key={s}
          type="button"
          aria-pressed={sort === s}
          onClick={() => setSort(s)}
          className={`rounded-md px-2 py-0.5 font-mono text-[10px] transition ${
            sort === s
              ? "bg-surface-2 font-semibold text-ink"
              : "text-faint hover:text-ink"
          }`}
        >
          {s === "tvl" ? t("sortTvl") : t("sortMove")}
        </button>
      ))}
    </span>
  );

  return (
    <div className="obs-shell section-pad space-y-5 pb-16 pt-5">
      {/* 4 KPIs DeFi de topo */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-line bg-surface p-4">
          <span className="text-[0.72rem] text-muted">TVL Global DeFi</span>
          <strong className="mt-1 block font-display text-2xl font-bold tabular-nums text-ink">
            {usd(data.totalTvl, 1)}
          </strong>
          <p className="mt-1 font-mono text-[0.65rem] text-faint">
            {isPt ? "Capital depositado on-chain" : "Capital locked on-chain"}
          </p>
        </div>

        <div className="rounded-xl border border-line bg-surface p-4">
          <span className="text-[0.72rem] text-muted">{t("fees24h")}</span>
          <strong className="mt-1 block font-display text-2xl font-bold tabular-nums text-ink">
            {data.fees24h != null ? usd(data.fees24h, 1) : "—"}
          </strong>
          <p className="mt-1 font-mono text-[0.65rem] text-faint">
            {isPt ? "Actividade económica real 24h" : "Real 24h protocol activity"}
          </p>
        </div>

        <div className="rounded-xl border border-line bg-surface p-4">
          <span className="text-[0.72rem] text-muted">
            {isPt ? "Stablecoins Vigiadas" : "Watched Stablecoins"}
          </span>
          <strong className="mt-1 block font-display text-2xl font-bold tabular-nums text-ink">
            {stableSupply > 0 ? usd(stableSupply, 1) : `${data.stablecoins.length}`}
          </strong>
          <p className="mt-1 font-mono text-[0.65rem] text-up">
            {data.stablecoins.length} {isPt ? "activos em paridade" : "pegged assets"}
          </p>
        </div>

        <div className="rounded-xl border border-line bg-surface p-4">
          <span className="text-[0.72rem] text-muted">
            {isPt ? "Rede Líder" : "Leading Chain"}
          </span>
          <div className="mt-1 flex items-baseline gap-2">
            <strong className="font-display text-2xl font-bold text-ink">
              {topChain?.name ?? "—"}
            </strong>
            {topChain && (
              <span className="font-mono text-xs text-muted">{usd(topChain.tvl, 1)}</span>
            )}
          </div>
          <p className="mt-1 font-mono text-[0.65rem] text-faint">
            {topChain ? `${formatPct((topChain.tvl / totalChainTvl) * 100, 0, fl, false)} do top-7` : "—"}
          </p>
        </div>
      </div>

      {/* Herói em 2 colunas: Anel de Protocolos + TVL 90d | Quota de Cadeias */}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Instrumento
          id="defi"
          title={t("ringHeroTitle")}
          asOf={data.updatedAt}
          source="defillama"
          state={data.stale ? "stale" : "ok"}
          hint={t("ringHeroHint")}
          actions={sortActions}
          className="sala-hero relative overflow-hidden rounded-xl border border-line bg-surface px-4 py-3"
          bodyClassName="relative flex flex-col"
          style={{ viewTransitionName: "sala-defi" } as React.CSSProperties}
        >
          {tvlPoints.length > 1 && (
            <div className="pointer-events-none absolute inset-0 opacity-25">
              <TvlChart points={tvlPoints} updatedAt={tvlAt} compact />
            </div>
          )}
          <div className="relative flex min-h-0 flex-1 items-center">
            <ProtocolRing protocols={onChainProtocols} sort={sort} />
          </div>
        </Instrumento>

        <div className="flex flex-col justify-between rounded-xl border border-line bg-surface p-4">
          <div>
            <div className="flex items-center justify-between border-b border-line pb-2.5">
              <h2 className="text-[0.8125rem] font-semibold text-ink">
                {isPt ? "Cadeias por TVL" : "Chains by TVL"}
              </h2>
              <Link href="/cadeias" className="font-mono text-[0.68rem] text-muted hover:text-ink">
                {isPt ? "Ver todas ↗" : "View all ↗"}
              </Link>
            </div>
            <ul className="mt-3 space-y-3">
              {topChains.map((c) => {
                const share = (c.tvl / totalChainTvl) * 100;
                return (
                  <li key={c.name} className="space-y-1">
                    <div className="flex items-baseline justify-between text-meta">
                      <span className="font-medium text-ink">{c.name}</span>
                      <span className="font-mono tabular-nums text-muted">
                        {usd(c.tvl, 1)} · {formatPct(share, 0, fl, false)}
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-bg">
                      <div className="h-full bg-ink/80" style={{ width: `${Math.max(4, share)}%` }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
          <p className="mt-4 border-t border-line pt-2.5 text-[0.72rem] text-faint">
            {t("tvlFeesWhy")}
          </p>
        </div>
      </div>

      {/* Secundários: Paridade de Stablecoins + Yields com filtro Stablecoins */}
      <div className="grid gap-4 md:grid-cols-2">
        <Instrumento
          title={t("pegTitle")}
          hint={t("pegHint")}
          source="defillama"
          state={data.stale ? "stale" : "ok"}
          className="rounded-xl border border-line bg-surface p-4"
        >
          <PegWatch stables={data.stablecoins} />
        </Instrumento>

        <Instrumento
          title={t("yieldTitle")}
          hint={t("yieldHint")}
          source="defillama"
          state={filteredYields.length ? "ok" : "short"}
          actions={
            <button
              type="button"
              aria-pressed={stableYieldsOnly}
              onClick={() => setStableYieldsOnly((v) => !v)}
              className={`rounded-md border px-2 py-0.5 font-mono text-[10px] transition ${
                stableYieldsOnly
                  ? "border-line-strong bg-surface-2 text-ink"
                  : "border-line text-faint hover:text-ink"
              }`}
            >
              {isPt ? "Só Stablecoins" : "Stablecoins only"}
            </button>
          }
          className="rounded-xl border border-line bg-surface p-4"
        >
          {filteredYields.length ? (
            <YieldBars pools={filteredYields} />
          ) : (
            <p className="text-meta text-faint">—</p>
          )}
        </Instrumento>
      </div>

      {/* Tabela completa de protocolos on-chain */}
      {/* tabela densa só a partir de Operador (o redesenho tinha tirado o gate) */}
      <ExpertiseGate section="derivsTable">
      <section className="rounded-xl border border-line bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-title text-ink">{t("protoTable")}</h2>
            <p className="text-[0.75rem] text-muted">
              {isPt
                ? "Apenas protocolos DeFi on-chain (corretoras centralizadas excluídas)."
                : "On-chain DeFi protocols only (centralized exchanges excluded)."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={protoQuery}
              onChange={(e) => setProtoQuery(e.target.value)}
              placeholder={isPt ? "Pesquisar protocolo…" : "Search protocol…"}
              className="w-48 rounded-lg border border-line bg-bg px-3 py-1.5 text-meta text-ink placeholder:text-faint"
            />
            <div className="flex flex-wrap gap-1" role="group" aria-label={t("colCat")}>
              <button
                type="button"
                onClick={() => setCatFilter("all")}
                className={`rounded-md border px-2.5 py-1 text-[0.72rem] transition ${
                  catFilter === "all"
                    ? "border-line-strong bg-surface-2 font-medium text-ink"
                    : "border-line text-faint hover:text-ink"
                }`}
              >
                {isPt ? "Todos" : "All"}
              </button>
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCatFilter(cat)}
                  className={`rounded-md border px-2.5 py-1 text-[0.72rem] transition ${
                    catFilter === cat
                      ? "border-line-strong bg-surface-2 font-medium text-ink"
                      : "border-line text-faint hover:text-ink"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[560px] border-collapse border-y border-line text-meta">
            <thead>
              <tr className="border-b border-line text-left text-meta text-faint">
                <th className="px-3 py-2 font-medium">{t("protocols")}</th>
                <th className="px-3 py-2 font-medium">{t("colCat")}</th>
                <th className="px-3 py-2 text-right font-medium">TVL</th>
                <th className="px-3 py-2 text-right font-medium">{t("change1d")}</th>
              </tr>
            </thead>
            <tbody>
              {protocols.map((p) => (
                <tr
                  key={p.slug}
                  className="border-b border-line last:border-0 hover:bg-surface-2"
                >
                  <td className="px-3 py-2 font-medium text-ink">{p.name}</td>
                  <td className="px-3 py-2 text-faint">{p.category}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums text-ink">
                    {usd(p.tvl)}
                  </td>
                  <td
                    className={`px-3 py-2 text-right font-mono tabular-nums ${p.change1d == null ? "text-faint" : deltaClass(p.change1d)}`}
                  >
                    {p.change1d == null ? "—" : pct(p.change1d)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      </ExpertiseGate>
    </div>
  );
}
