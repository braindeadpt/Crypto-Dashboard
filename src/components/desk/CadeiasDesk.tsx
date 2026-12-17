"use client";

import { Link } from "@/i18n/navigation";
import { ChainComparator } from "@/components/cadeias/ChainComparator";
import { ExpertiseGate } from "@/components/expertise/ExpertiseGate";
import { Instrumento } from "@/components/instrument/Instrumento";
import { deltaClass, formatNumber, formatPct } from "@/lib/format";
import { useMotion } from "@/lib/motion/useMotion";
import type { DefiSnapshot } from "@/lib/types";
import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";

/**
 * CADEIAS — sala anexa (F3, DESENHO-V5 §4). Herói = comparador lado a lado
 * (selectores nos actions); secundários: quotas com GrowBar e Δ1d
 * ponderado; tabela completa atrás do dial Operador+. Sem cards.
 */
export function CadeiasDesk({ defi }: { defi: DefiSnapshot }) {
  const t = useTranslations("cadeias");
  const nav = useTranslations("nav");
  const locale = useLocale();
  const fl = locale === "pt" ? ("pt" as const) : ("en" as const);
  const total = defi.chains.reduce((s, c) => s + c.tvl, 0);
  const [selA, setSelA] = useState(defi.chains[0]?.name ?? "");
  const [selB, setSelB] = useState(defi.chains[1]?.name ?? "");

  // Δ1d ponderado por cadeia: soma dos protocolos que a incluem.
  const chainDelta = new Map<string, { num: number; den: number }>();
  for (const p of defi.protocols) {
    if (p.change1d == null) continue;
    for (const c of p.chains) {
      const cur = chainDelta.get(c) ?? { num: 0, den: 0 };
      cur.num += p.change1d * p.tvl;
      cur.den += p.tvl;
      chainDelta.set(c, cur);
    }
  }
  const d1Of = (name: string) => {
    const d = chainDelta.get(name);
    return d && d.den > 0 ? d.num / d.den : null;
  };

  // TVL total "ontem": cada cadeia recua pelo seu próprio Δ; sem Δ fica
  // no valor de hoje — não se inventa variação.
  const prevTotal = defi.chains.reduce((s, c) => {
    const d1 = d1Of(c.name);
    return s + (d1 != null ? c.tvl / (1 + d1 / 100) : c.tvl);
  }, 0);

  const usd = (n: number) =>
    formatNumber(n, fl, { compact: true, currency: "USD", decimals: 1 });
  const shareOf = (tvl: number) => (total > 0 ? (tvl / total) * 100 : 0);
  const shareStr = (n: number) =>
    `${formatNumber(n, fl, { decimals: 1 })}${fl === "pt" ? " %" : "%"}`;

  const chainSelect = (side: "a" | "b") => (
    <label className="flex items-center gap-1 font-mono text-[10px] text-faint">
      <span>{side === "a" ? "A" : "B"}</span>
      <select
        value={side === "a" ? selA : selB}
        onChange={(e) =>
          side === "a" ? setSelA(e.target.value) : setSelB(e.target.value)
        }
        aria-label={t("comparePick", { side: side === "a" ? "A" : "B" })}
        className="border border-line bg-bg px-1.5 py-0.5 text-meta text-ink"
      >
        {defi.chains.map((c) => (
          <option key={c.name} value={c.name}>
            {c.name}
          </option>
        ))}
      </select>
    </label>
  );

  const topBars = defi.chains.slice(0, 8);

  return (
    <div className="obs-shell section-pad pb-16 pt-5">
      <header className="section-lead">
        <h1>{t("title")}</h1>
        <Link href="/defi" transitionTypes={["nav-back"]}>← {nav("defi")}</Link>
      </header>
      <Instrumento
        id="cadeias"
        title={t("compHeroTitle")}
        asOf={defi.updatedAt}
        source="defillama"
        state={defi.stale ? "stale" : "ok"}
        hint={t("compHeroHint")}
        actions={
          <span className="flex items-center gap-2">
            {chainSelect("a")}
            {chainSelect("b")}
          </span>
        }
        className="sala-hero chain-hero"
        bodyClassName="flex flex-col justify-center"
        style={{ viewTransitionName: "sala-cadeias" } as React.CSSProperties}
      >
        <ChainComparator
          defi={defi}
          plain
          selA={selA}
          selB={selB}
          onSelA={setSelA}
          onSelB={setSelB}
        />
      </Instrumento>

      {/* Frase de leitura */}
      <p className="px-4 py-4 text-[1.125rem] leading-snug text-ink">
        {t("reading", {
          n: defi.chains.length,
          tvl: usd(defi.totalTvl),
          share: shareStr(shareOf(defi.chains[0]?.tvl ?? 0)),
        })}
      </p>

      {/* Secundários */}
      <div className="sala sala--anexa">
        <Instrumento
          title={t("shareTitle")}
          hint={t("shareHint")}
          source="defillama"
          state={defi.stale ? "stale" : "ok"}
          className="anexa-6 p-4"
        >
          <ul className="space-y-2.5">
            {topBars.map((c) => {
              const share = shareOf(c.tvl);
              const d1 = d1Of(c.name);
              const prevShare =
                d1 != null && prevTotal > 0
                  ? ((c.tvl / (1 + d1 / 100)) / prevTotal) * 100
                  : share;
              return (
                <li key={c.name}>
                  <div className="flex items-baseline justify-between gap-2 text-meta">
                    <span className="min-w-0 truncate text-ink">{c.name}</span>
                    <span className="font-mono text-meta tabular-nums text-muted">
                      {shareStr(share)}
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 w-full bg-surface-3">
                    <GrowBar share={share} prevShare={prevShare} />
                  </div>
                </li>
              );
            })}
          </ul>
        </Instrumento>

        <Instrumento
          title={t("d1Title")}
          hint={t("d1Hint")}
          source="defillama"
          state={defi.stale ? "stale" : "ok"}
          className="anexa-6 p-4"
        >
          <ul className="space-y-1.5">
            {topBars.map((c) => {
              const d1 = d1Of(c.name);
              return (
                <li
                  key={c.name}
                  className="flex items-baseline justify-between gap-2 text-meta"
                >
                  <span className="min-w-0 truncate text-ink">{c.name}</span>
                  <span
                    className={`font-mono tabular-nums ${
                      d1 == null ? "text-faint" : deltaClass(d1)
                    }`}
                  >
                    {d1 == null ? (
                      "—"
                    ) : (
                      <>
                        {d1 >= 0 ? "▲" : "▼"} {formatPct(d1, 2, fl)}
                      </>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </Instrumento>
      </div>

      {/* Tabela completa — Operador+ */}
      <ExpertiseGate section="derivsTable">
        <section className="mt-6 px-4">
          <h2 className="font-display text-title text-ink">{t("compTable")}</h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[560px] border-collapse border-y border-line text-meta">
              <thead>
                <tr className="border-b border-line text-left text-meta text-faint">
                  <th className="px-3 py-2 font-medium">#</th>
                  <th className="px-3 py-2 font-medium">{t("chain")}</th>
                  <th
                    className="hidden px-3 py-2 font-medium sm:table-cell"
                    title={t("shareHint")}
                  >
                    {t("share")}
                  </th>
                  <th
                    className="px-3 py-2 text-right font-medium"
                    title={t("totalTvl")}
                  >
                    TVL
                  </th>
                  <th
                    className="px-3 py-2 text-right font-medium"
                    title={t("d1Hint")}
                  >
                    {t("d1")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {defi.chains.map((c, i) => {
                  const share = shareOf(c.tvl);
                  const d1 = d1Of(c.name);
                  const prevShare =
                    d1 != null && prevTotal > 0
                      ? ((c.tvl / (1 + d1 / 100)) / prevTotal) * 100
                      : share;
                  return (
                    <tr
                      key={c.name}
                      className="border-b border-line last:border-0 hover:bg-surface-2"
                    >
                      <td className="px-3 py-2 font-mono text-faint tabular-nums">
                        {i + 1}
                      </td>
                      <td className="px-3 py-2 font-medium text-ink">
                        {c.name}
                      </td>
                      <td className="hidden px-3 py-2 sm:table-cell">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 w-full max-w-40 bg-surface-3">
                            <GrowBar share={share} prevShare={prevShare} />
                          </div>
                          <span className="font-mono text-meta text-faint tabular-nums">
                            {shareStr(share)}
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-ink">
                        {usd(c.tvl)}
                      </td>
                      <td
                        className={`px-3 py-2 text-right font-mono tabular-nums ${d1 == null ? "text-faint" : deltaClass(d1)}`}
                      >
                        {d1 == null ? "—" : formatPct(d1, 2, fl)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </ExpertiseGate>
    </div>
  );
}

/**
 * Barra de quota que cresce a partir do estado anterior — a animação
 * codifica o Δ1d ponderado (se o mercado mudasse, a barra mudava).
 * Duração do Maestro; reduced-motion mostra o estado final directo.
 */
function GrowBar({ share, prevShare }: { share: number; prevShare: number }) {
  const motion = useMotion();
  const [w, setW] = useState(prevShare);
  useEffect(() => {
    const raf = requestAnimationFrame(() =>
      requestAnimationFrame(() => setW(share)),
    );
    return () => cancelAnimationFrame(raf);
  }, [share]);
  return (
    <div
      className="h-full bg-accent"
      style={{
        width: `${Math.min(100, Math.max(0, w))}%`,
        transition: motion.subdued
          ? "none"
          : `width ${0.9 * motion.cadence}s var(--ease-out)`,
      }}
    />
  );
}
