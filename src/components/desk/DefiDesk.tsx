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
import { useState } from "react";

type ProtoSort = "tvl" | "move";

/**
 * DeFi — sala anexa (F3, DESENHO-V5 §4). Herói = anel de protocolos sobre
 * a série de TVL a 90d; secundários: paridade, yields, cadeias top-5;
 * tabela de protocolos atrás do dial Operador+. Sem cards.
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
  const [sort, setSort] = useState<ProtoSort>("tvl");

  const protocols = [...data.protocols].sort((a, b) =>
    sort === "move"
      ? (b.change1d ?? -Infinity) - (a.change1d ?? -Infinity)
      : b.tvl - a.tvl,
  );

  const usd = (n: number) =>
    formatNumber(n, fl, { compact: true, currency: "USD", decimals: 1 });
  const pct = (n: number, d = 2) => formatPct(n, d, fl);

  const sortActions = (
    <span
      className="flex overflow-hidden rounded-[2px] border border-line"
      role="group"
      aria-label={t("sortLabel")}
    >
      {(["tvl", "move"] as const).map((s) => (
        <button
          key={s}
          type="button"
          aria-pressed={sort === s}
          onClick={() => setSort(s)}
          className={`px-1.5 py-0.5 font-mono text-[10px] transition ${
            sort === s ? "ctl-sel" : "bg-surface text-faint hover:text-ink"
          }`}
        >
          {s === "tvl" ? t("sortTvl") : t("sortMove")}
        </button>
      ))}
    </span>
  );

  return (
    <div className="obs-shell pb-16">
      {/* Herói — o anel sobre a série de TVL */}
      <Instrumento
        id="defi"
        title={t("ringHeroTitle")}
        asOf={data.updatedAt}
        source="defillama"
        state={data.stale ? "stale" : "ok"}
        hint={t("ringHeroHint")}
        actions={sortActions}
        className="sala-hero relative overflow-hidden"
        bodyClassName="relative flex flex-col"
        style={{ viewTransitionName: "sala-defi" } as React.CSSProperties}
      >
        {tvlPoints.length > 1 && (
          <div className="pointer-events-none absolute inset-0 opacity-30">
            <TvlChart points={tvlPoints} updatedAt={tvlAt} compact />
          </div>
        )}
        <div className="relative flex min-h-0 flex-1 items-center">
          <ProtocolRing protocols={protocols} sort={sort} />
        </div>
      </Instrumento>

      {/* Frase de leitura */}
      <p className="px-4 py-4 text-[1.125rem] leading-snug text-ink">
        TVL {usd(data.totalTvl)}
        {data.fees24h != null && (
          <>
            {"; "}
            {t("fees24h")} {usd(data.fees24h)}
          </>
        )}
        {" — "}
        {t("tvlFeesWhy")}
      </p>

      {/* Secundários */}
      <div className="sala sala--anexa">
        <Instrumento
          title={t("pegTitle")}
          hint={t("pegHint")}
          source="defillama"
          state={data.stale ? "stale" : "ok"}
          className="anexa-4 p-4"
        >
          <PegWatch stables={data.stablecoins} />
        </Instrumento>

        <Instrumento
          title={t("yieldTitle")}
          hint={t("yieldHint")}
          source="defillama"
          state={yields.length ? "ok" : "short"}
          className="anexa-4 p-4"
        >
          {yields.length ? (
            <YieldBars pools={yields} />
          ) : (
            <p className="text-display leading-none text-faint">—</p>
          )}
        </Instrumento>

        <Instrumento
          title={t("chainsTitle")}
          hint={t("chainsHint")}
          source="defillama"
          state={data.stale ? "stale" : "ok"}
          className="anexa-4 p-4"
        >
          <ul>
            {data.chains.slice(0, 5).map((c) => (
              <li
                key={c.name}
                className="flex items-baseline justify-between gap-3 border-b border-line/60 py-1.5 last:border-0"
              >
                <Link
                  href="/cadeias"
                  className="min-w-0 truncate text-meta text-ink transition-colors hover:text-accent"
                >
                  {c.name}
                </Link>
                <span className="font-mono text-meta tabular-nums text-muted">
                  {usd(c.tvl)}
                </span>
              </li>
            ))}
          </ul>
        </Instrumento>
      </div>

      {/* Tabela de protocolos — Operador+ */}
      <ExpertiseGate section="derivsTable">
        <section className="mt-6 px-4">
          <h2 className="font-display text-title text-ink">
            {t("protoTable")}
          </h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[560px] border-collapse border-y border-line text-meta">
              <thead>
                <tr className="border-b border-line text-left text-meta text-faint">
                  <th className="px-3 py-2 font-medium" title={t("colProto")}>
                    {t("protocols")}
                  </th>
                  <th className="px-3 py-2 font-medium" title={t("colProto")}>
                    {t("colCat")}
                  </th>
                  <th
                    className="px-3 py-2 text-right font-medium"
                    title={t("colTvl")}
                  >
                    TVL
                  </th>
                  <th
                    className="px-3 py-2 text-right font-medium"
                    title={t("colD1")}
                  >
                    {t("change1d")}
                  </th>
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
