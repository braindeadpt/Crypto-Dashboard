"use client";

import { PegWatch } from "@/components/defi/PegWatch";
import { ProtocolRing } from "@/components/defi/ProtocolRing";
import { TvlHistory } from "@/components/defi/TvlHistory";
import { NetworkMap } from "@/components/defi/NetworkMap";
import { isStableYield } from "@/lib/data/yieldFilter";
import styles from "./DefiDesk.module.css";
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

export function DefiDesk({
  data,
  yields = [],
  yieldsAt,
  yieldsStale,
  tvlPoints = [],
  tvlAt = null,
}: {
  data: DefiSnapshot;
  yields?: YieldPool[];
  yieldsAt?: string | null;
  yieldsStale?: boolean;
  tvlPoints?: SeriesPoint[];
  tvlAt?: string | null;
}) {
  const t = useTranslations("defi");
  const labels = useTranslations("directory");
  const locale = useLocale();
  const fl = locale === "pt" ? ("pt" as const) : ("en" as const);
  const isPt = fl === "pt";
  const [view, setView] = useState<"map" | "ring">("map");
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
      ),
    [onChainProtocols],
  );

  const ordered = useMemo(() => [...onChainProtocols].sort((a,b) => {
    if (sort === "tvl") return b.tvl - a.tvl;
    const movement = (v: number | null) => v == null ? -1 : Math.abs(v);
    return movement(b.change1d) - movement(a.change1d) || b.tvl - a.tvl;
  }), [onChainProtocols,sort]);

  const protocols = useMemo(() => {
    const q = protoQuery.trim().toLowerCase();
    return ordered
      .filter((p) => catFilter === "all" || p.category === catFilter)
      .filter((p) => !q || p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q));
  }, [ordered, catFilter, protoQuery]);

  const topChains = data.chains.slice(0, 7);
  const totalChainTvl = topChains.reduce((s, c) => s + c.tvl, 0);

  const filteredYields = useMemo(() => {
    if (!stableYieldsOnly) return yields;
    return yields.filter(isStableYield);
  }, [yields, stableYieldsOnly]);

  const stableSupply = useMemo(
    () => data.stablecoins.reduce((s, st) => s + (st.circulating ?? 0), 0),
    [data.stablecoins],
  );

  const usd = (n: number, dec = 1) =>
    formatNumber(n, fl, { compact: true, currency: "USD", decimals: dec });
  const pct = (n: number, d = 2) => formatPct(n, d, fl);

  const timestamp = new Intl.DateTimeFormat(isPt ? "pt-PT" : "en-GB", {
    day:"2-digit", month:"short", hour:"2-digit", minute:"2-digit", timeZone:"Europe/Lisbon",
  });
  const stamp = (value: string) => timestamp.format(new Date(value));
  const top = ordered.slice(0, 10);

  return (
    <div className={`obs-shell section-pad pb-16 ${styles.desk}`}>
      <header className={styles.mast}>
        <h1>{t("title")}</h1>
        <span>DefiLlama · {stamp(data.updatedAt)} {t("clock")}</span>
        {data.stale && <small>{t("late")}</small>}
        <Link href="/cadeias" transitionTypes={["nav-forward"]}>{labels("compare")} →</Link>
      </header>
      <section className={styles.overview} aria-label={t("tvl")}>
        <div className={styles.figures}>
          <div className={styles.primary}>
            <span>{t("tvlLabel")}</span>
            <strong>{data.totalTvl >= 1e9 && data.totalTvl < 1e12 ? <>
              {formatNumber(data.totalTvl/1e9,fl,{decimals:2})} <span>{t("billions")}</span>
            </> : usd(data.totalTvl,2)}</strong>
          </div>
          <div>
            <span>{t("fees24h")}</span>
            <strong>{data.fees24h == null ? "—" : usd(data.fees24h)}</strong>
            <small>{data.feesChange1d == null ? labels("fees") : <span className={deltaClass(data.feesChange1d)}>{pct(data.feesChange1d)} · 24 h</span>}</small>
          </div>
          <div>
            <span>{t("summaryStable")}</span>
            <strong>{stableSupply > 0 ? usd(stableSupply) : "—"}</strong>
            <small>{t("sample", {n: data.stablecoins.length})}</small>
          </div>
        </div>
        <TvlHistory points={tvlPoints} updatedAt={tvlAt} />
      </section>

      <section id="defi" className={styles.explorer} style={{viewTransitionName:"sala-defi"}}>
        <div className={styles.tools}>
          <h2>{view === "map" ? t("mapTitle") : t("ringHeroTitle")}</h2>
          <div role="group" aria-label={t("viz")}>
            {(["map","ring"] as const).map(v => <button key={v} type="button" onClick={() => setView(v)}
              data-testid={`defi-view-${v}`} aria-pressed={view === v}>{t(v === "map" ? "mapName" : "ringName")}</button>)}
          </div>
          <div role="group" aria-label={t("sortLabel")}>
            {(["tvl","move"] as const).map(key => <button key={key} type="button" onClick={() => setSort(key)}
              data-testid={`defi-sort-${key}`} aria-pressed={sort === key}>{t(key === "tvl" ? "sortTvl" : "sortMove")}</button>)}
          </div>
        </div>
        {view === "map" ? <>
          <NetworkMap chains={topChains} protocols={top} />
          <small className={styles.scope}>{t("mapHelp")}</small>
        </> : <div className={styles.rings}>
          {top.length ? <ProtocolRing protocols={top} sort={sort} /> : <p>{t("mapEmpty")}</p>}
          <div>
            <h3>{t("networksLabel", {n:topChains.length})}</h3>
            {topChains.map(c => <div key={c.name} className={styles.chain}>
              <b>{c.name}</b>
              <span>{usd(c.tvl)}</span>
              <span>{totalChainTvl ? formatPct(c.tvl / totalChainTvl * 100,1,fl,false) : "—"}</span>
            </div>)}
          </div>
        </div>}
      </section>
      <div className={styles.secondary}>
        <Instrumento
          title={t("pegTitle")}
          asOf={data.updatedAt}
          hint={t("pegHint")}
          source="defillama"
          state={data.stale ? "stale" : "ok"}
          className={styles.column}
        >
          <PegWatch stables={data.stablecoins} />
        </Instrumento>

        <Instrumento
          title={t("yieldTitle")}
          asOf={yieldsAt || undefined}
          hint={t("yieldHint")}
          source="defillama"
          state={!yields.length ? "short" : yieldsStale ? "stale" : "ok"}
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
              {t("onlyStable")}
            </button>
          }
          className={styles.column}
        >
          <p className={styles.foot}>{t("yieldSample", {n:filteredYields.length})}
            {yieldsStale && yieldsAt && <span> · {stamp(yieldsAt)} · {t("late")}</span>}
          </p>
          {filteredYields.length ? (
            <YieldBars pools={filteredYields} />
          ) : (
            <p className="text-meta text-faint">{t("noYield")}</p>
          )}
        </Instrumento>
      </div>

      {/* Tabela completa de protocolos on-chain */}
      {/* tabela densa só a partir de Operador (o redesenho tinha tirado o gate) */}
      <ExpertiseGate section="derivsTable">
      <section className={styles.directory}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-title text-ink">{t("protoTable")}</h2>
            <p className="text-[0.75rem] text-muted">
              {t("onChain")}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={protoQuery}
              onChange={(e) => setProtoQuery(e.target.value)}
              type="search" aria-label={t("protoSearch")} placeholder={t("protoSearch")}
              className="w-48 rounded-lg border border-line bg-bg px-3 py-1.5 text-meta text-ink placeholder:text-faint"
            />
            <div className="flex flex-wrap gap-1" role="group" aria-label={t("colCat")}>
              <button
                type="button"
                aria-pressed={catFilter === "all"}
                onClick={() => setCatFilter("all")}
                className={`rounded-md border px-2.5 py-1 text-[0.72rem] transition ${
                  catFilter === "all"
                    ? "border-line-strong bg-surface-2 font-medium text-ink"
                    : "border-line text-faint hover:text-ink"
                }`}
              >
                {t("allCategories")}
              </button>
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  aria-pressed={catFilter === cat}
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
              {!protocols.length && <tr><td colSpan={4} className="py-5 text-center">{t("noProtocol")}</td></tr>}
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
