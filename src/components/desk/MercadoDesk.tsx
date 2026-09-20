"use client";

import { Instrumento } from "@/components/instrument/Instrumento";
import {
  MarketMap,
  type MapColorLayer,
  type MapWindow,
} from "@/components/board/MarketMap";
import { Sparkline } from "@/components/board/Sparkline";
import { ExpertiseGate } from "@/components/expertise/ExpertiseGate";
import { computeBreadthPct } from "@/lib/regime/engine";
import { deltaClass, formatNumber, formatPct } from "@/lib/format";
import {
  medianTurnover,
  turnoverRatio,
  type MapLayers,
} from "@/lib/data/mapLayers";
import type { ReadingSet } from "@/lib/reading";
import type { AssetQuote, MarketSnapshot } from "@/lib/types";
import type { SeriesPoint } from "@/lib/stats";
import { useLiveTicker } from "@/lib/hooks/useLiveTicker";
import { MotionProvider } from "@/lib/motion/useMotion";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

/**
 * MERCADO — sala anexa do mapa (F3, DESENHO-V5 §4).
 * Herói = MarketMap full-bleed em Instrumento; frase de leitura; grelha
 * .sala com dominância, movers e volume; tabela top-40 atrás do dial.
 * Sem cards nem vitals duplicados — o que a Sala já mostra fica lá.
 */
export function MercadoDesk({
  market,
  layers,
  readings = null,
  volRealizedPct = null,
  domPoints = [],
}: {
  market: MarketSnapshot;
  layers?: MapLayers | null;
  readings?: ReadingSet | null;
  volRealizedPct?: number | null;
  /** Série diária btc_dominance (history.json) — fita de contexto. */
  domPoints?: SeriesPoint[];
}) {
  const t = useTranslations("market");
  const tm = useTranslations("marketMap");
  const locale = useLocale();
  const fl = locale === "pt" ? ("pt" as const) : ("en" as const);
  const { global: g } = market;
  const sol = market.top.find((a) => a.id === "solana");
  const live = useLiveTicker({
    BTCUSDT: { price: market.btc.price, change24h: market.btc.change24h },
    ETHUSDT: { price: market.eth.price, change24h: market.eth.change24h },
    ...(sol
      ? { SOLUSDT: { price: sol.price, change24h: sol.change24h } }
      : {}),
  });

  const [layer, setLayer] = useState<MapColorLayer>("price");
  const [win, setWin] = useState<MapWindow>("24h");

  const breadth = computeBreadthPct(market.top);

  const med = medianTurnover(market.top);
  const aboveMed =
    med != null
      ? market.top.filter((a) => {
          const r = turnoverRatio(a, med);
          return r != null && r > 1;
        }).length
      : null;

  const domUp =
    domPoints.length >= 2 &&
    domPoints[domPoints.length - 1]!.v >= domPoints[0]!.v;

  const pct = (n: number, d = 1) => formatPct(n, d, fl);
  const usd = (n: number) =>
    formatNumber(n, fl, { compact: true, currency: "USD" });

  const mapActions = (
    <span className="flex items-center gap-1">
      {layers && (
        <span
          className="flex overflow-hidden rounded-[2px] border border-line"
          role="group"
          aria-label={tm("layerAria")}
          title={tm("hint")}
        >
          {(["price", "funding", "volume", "sector"] as const).map((l) => (
            <button
              key={l}
              type="button"
              onClick={() => setLayer(l)}
              aria-pressed={layer === l}
              className={`px-1.5 py-0.5 font-mono text-[10px] transition ${
                layer === l
                  ? "ctl-sel"
                  : "bg-surface text-faint hover:text-ink"
              }`}
            >
              {tm(`layer.${l}`)}
            </button>
          ))}
        </span>
      )}
      {layer === "price" && (
        <span
          className="flex overflow-hidden rounded-[2px] border border-line"
          role="group"
          aria-label={tm("windowAria")}
        >
          {(["1h", "24h", "7d"] as const).map((w) => (
            <button
              key={w}
              type="button"
              onClick={() => setWin(w)}
              aria-pressed={win === w}
              className={`px-1.5 py-0.5 font-mono text-[10px] transition ${
                win === w ? "ctl-sel" : "bg-surface text-faint hover:text-ink"
              }`}
            >
              {w}
            </button>
          ))}
        </span>
      )}
    </span>
  );

  return (
    <MotionProvider readings={readings} realizedVolPct={volRealizedPct}>
      <div className="obs-shell pb-16">
        {/* Herói — o mapa é a sala */}
        <Instrumento
          id="mapa"
          title={tm("title")}
          asOf={market.updatedAt}
          source="coingecko"
          state={market.stale ? "stale" : "ok"}
          hint={t("heroHint")}
          actions={mapActions}
          className="sala-hero"
          bodyClassName="flex flex-col"
          style={{ viewTransitionName: "sala-mapa" } as React.CSSProperties}
        >
          <MarketMap
            assets={market.top}
            layers={layers}
            liveTicks={live.quotes}
            fill
            hideControls
            showTitle={false}
            layer={layer}
            win={win}
            onLayerChange={setLayer}
            onWinChange={setWin}
          />
        </Instrumento>

        {/* Barra de amplitude — bicolor, com sinal e percentagem. */}
        {breadth != null && (
          <div
            className="flex h-7 items-stretch text-[0.6875rem] font-mono tabular-nums"
            title={t("breadthHint")}
            role="img"
            aria-label={`${t("breadthUp", { pct: formatNumber(breadth, fl, { decimals: 0 }) })} — ${t("breadthDown", { pct: formatNumber(100 - breadth, fl, { decimals: 0 }) })}`}
          >
            <div
              className="flex items-center justify-start bg-up/25 px-2 text-up"
              style={{ width: `${breadth}%` }}
            >
              ▲ {t("breadthUp", { pct: formatNumber(breadth, fl, { decimals: 0 }) })}
            </div>
            <div
              className="flex flex-1 items-center justify-end bg-down/25 px-2 text-down"
            >
              {t("breadthDown", { pct: formatNumber(100 - breadth, fl, { decimals: 0 }) })} ▼
            </div>
          </div>
        )}

        {/* Frase de leitura */}
        <p className="px-4 py-4 text-[1.125rem] leading-snug text-ink">
          {breadth != null
            ? t("reading", {
                breadth: pct(breadth, 0),
                dom: pct(g.btcDominance),
              })
            : t("domTitle") +
              `: ${pct(g.btcDominance)}`}
        </p>

        {/* Secundários */}
        <div className="sala sala--anexa">
          <Instrumento
            title={t("domTitle")}
            hint={t("domHint")}
            source="coingecko"
            state={market.stale ? "stale" : "ok"}
            className="anexa-4 p-4"
          >
            <p className="font-mono text-[2.5rem] leading-none tabular-nums text-ink">
              {pct(g.btcDominance)}
            </p>
            <div className="mt-3">
              {domPoints.length >= 7 ? (
                <Sparkline
                  points={domPoints.map((p) => p.v)}
                  up={domUp}
                  height={44}
                  className="block w-full"
                />
              ) : (
                <p className="text-meta text-faint">{t("domShort")}</p>
              )}
            </div>
          </Instrumento>

          <Instrumento
            title={t("moversTitle")}
            hint={t("moversHint")}
            source="coingecko"
            state={market.stale ? "stale" : "ok"}
            className="anexa-4 p-4"
          >
            <div className="grid grid-cols-2 gap-4">
              <MoverCol items={market.movers.gainers.slice(0, 5)} fl={fl} />
              <MoverCol items={market.movers.losers.slice(0, 5)} fl={fl} />
            </div>
          </Instrumento>

          <Instrumento
            title={t("volTitle")}
            hint={t("volHint")}
            source="coingecko"
            state={market.stale ? "stale" : "ok"}
            className="anexa-4 p-4"
          >
            <p className="font-mono text-[2.5rem] leading-none tabular-nums text-ink">
              {usd(g.totalVolume)}
            </p>
            <p className="mt-3 text-meta text-muted">
              {aboveMed != null
                ? t("volAbove", { n: aboveMed, t: market.top.length })
                : "—"}
            </p>
          </Instrumento>
        </div>

        {/* Tabela — Operador+ */}
        <ExpertiseGate section="derivsTable">
          <section className="mt-6 px-4">
            <h2 className="font-display text-title text-ink">
              {t("tableTitle")}
            </h2>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[760px] border-collapse border-y border-line text-meta">
                <thead>
                  <tr className="border-b border-line text-left text-meta text-faint">
                    <th className="px-3 py-2 font-medium" title={t("colRank")}>
                      {t("rank")}
                    </th>
                    <th
                      className="px-3 py-2 text-right font-medium"
                      title={t("colPrice")}
                    >
                      {t("price")}
                    </th>
                    {(["1h", "24h", "7d"] as const).map((c) => (
                      <th
                        key={c}
                        className="px-3 py-2 text-right font-medium"
                        title={t("colDelta")}
                      >
                        {c}
                      </th>
                    ))}
                    <th
                      className="px-3 py-2 text-right font-medium"
                      title={t("colCap")}
                    >
                      {t("marketCap")}
                    </th>
                    <th
                      className="px-3 py-2 text-right font-medium"
                      title={t("colSpark")}
                    >
                      {t("spark")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {market.top.map((a, i) => (
                    <AssetRow key={a.id} asset={a} rank={i + 1} fl={fl} />
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </ExpertiseGate>
      </div>
    </MotionProvider>
  );
}

function MoverCol({
  items,
  fl,
}: {
  items: AssetQuote[];
  fl: "pt" | "en";
}) {
  return (
    <ul>
      {items.map((m) => (
        <li
          key={m.id}
          className="flex items-baseline justify-between gap-3 border-b border-line/60 py-1.5 last:border-0"
        >
          <span className="min-w-0 truncate text-meta text-ink">
            <span className="font-mono font-semibold">
              {m.symbol.toUpperCase()}
            </span>
          </span>
          <span
            className={`font-mono text-meta tabular-nums ${deltaClass(m.change24h)}`}
          >
            {m.change24h >= 0 ? "▲" : "▼"} {formatPct(m.change24h, 2, fl)}
          </span>
        </li>
      ))}
    </ul>
  );
}

function AssetRow({
  asset,
  rank,
  fl,
}: {
  asset: AssetQuote;
  rank: number;
  fl: "pt" | "en";
}) {
  const cells: Array<number | null | undefined> = [
    asset.change1h,
    asset.change24h,
    asset.change7d,
  ];
  return (
    <tr className="border-b border-line last:border-0 hover:bg-surface-2">
      <td className="px-3 py-2">
        <span className="mr-2 font-mono text-faint tabular-nums">{rank}</span>
        <span className="font-mono font-semibold text-ink">
          {asset.symbol.toUpperCase()}
        </span>{" "}
        <span className="text-muted">{asset.name}</span>
      </td>
      <td className="px-3 py-2 text-right font-mono tabular-nums text-ink">
        {formatNumber(asset.price, fl, { currency: "USD" })}
      </td>
      {cells.map((v, i) => (
        <td
          key={i}
          className={`px-3 py-2 text-right font-mono tabular-nums ${v == null ? "text-faint" : deltaClass(v)}`}
        >
          {v == null ? "—" : formatPct(v, 2, fl)}
        </td>
      ))}
      <td className="px-3 py-2 text-right font-mono tabular-nums text-muted">
        {formatNumber(asset.marketCap, fl, { compact: true, currency: "USD" })}
      </td>
      <td className="px-3 py-2">
        {asset.sparkline7d && asset.sparkline7d.length > 1 ? (
          <Sparkline
            points={asset.sparkline7d}
            up={(asset.change7d ?? asset.change24h) >= 0}
            height={22}
            className="ml-auto block w-20"
          />
        ) : (
          <span className="block text-right text-faint">—</span>
        )}
      </td>
    </tr>
  );
}
