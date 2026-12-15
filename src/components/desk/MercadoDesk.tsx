"use client";

import {
  MarketBubbles,
  type BubbleAsset,
  type BubbleSizeBy,
  type BubbleWindow,
} from "@/components/board/MarketBubbles";
import {
  MarketMap,
  type MapColorLayer,
  type MapWindow,
} from "@/components/board/MarketMap";
import { Sparkline } from "@/components/board/Sparkline";
import { computeBreadthPct } from "@/lib/regime/engine";
import { deltaClass, formatNumber, formatPct, priceDecimals } from "@/lib/format";
import type { MapLayers } from "@/lib/data/mapLayers";
import type { TokenizedSnapshot } from "@/lib/data/tokenized";
import type { StockPerp } from "@/lib/data/stockPerps";
import { StockPerpsStrip } from "./StockPerpsStrip";
import type { ReadingSet } from "@/lib/reading";
import type { AssetQuote, MarketSnapshot } from "@/lib/types";
import type { SeriesPoint } from "@/lib/stats";
import { useLiveTicker } from "@/lib/hooks/useLiveTicker";
import { MotionProvider } from "@/lib/motion/useMotion";
import { Link } from "@/i18n/navigation";
import { isFrenteCoin } from "@/lib/frente/coins";
import { useLocale, useTranslations } from "next-intl";
import { useMemo, useState } from "react";

type Universe = "crypto" | "tokenized" | "all";
type ViewType = "bubbles" | "treemap" | "list";

/**
 * MERCADO — Universo Vivo de Bolhas (Cripto + Acções Tokenizadas & RWA).
 * Acaba com a tabela Top-40 gigante a desperdiçar ecrã: o centro absoluto é
 * o universo interactivo de bolhas a 60fps, com alternância para Acções Tokenizadas
 * (NVIDIA, Tesla, SpaceX, Alphabet, MicroStrategy, Circle, Ouro, BlackRock BUIDL),
 * Mapa (Treemap) ou Lista compacta sob pedido.
 */
export function MercadoDesk({
  market,
  tokenized = null,
  stockPerps = null,
  layers,
  readings = null,
  volRealizedPct = null,
}: {
  market: MarketSnapshot;
  tokenized?: TokenizedSnapshot | null;
  /** null = não pedido; [] = pedido e a Binance falhou. */
  stockPerps?: StockPerp[] | null;
  layers?: MapLayers | null;
  readings?: ReadingSet | null;
  volRealizedPct?: number | null;
  domPoints?: SeriesPoint[];
}) {
  const t = useTranslations("market");
  const tm = useTranslations("marketMap");
  const locale = useLocale();
  const fl = locale === "pt" ? ("pt" as const) : ("en" as const);
  const isPt = fl === "pt";
  const { global: g } = market;

  const sol = market.top.find((a) => a.id === "solana");
  const live = useLiveTicker({
    BTCUSDT: { price: market.btc.price, change24h: market.btc.change24h },
    ETHUSDT: { price: market.eth.price, change24h: market.eth.change24h },
    ...(sol ? { SOLUSDT: { price: sol.price, change24h: sol.change24h } } : {}),
  });

  const [universe, setUniverse] = useState<Universe>("crypto");
  const [view, setView] = useState<ViewType>("bubbles");
  const [win, setWin] = useState<BubbleWindow>("24h");
  const [sizeBy, setSizeBy] = useState<BubbleSizeBy>("change");
  const [layer, setLayer] = useState<MapColorLayer>("price");
  const [query, setQuery] = useState("");

  const breadth = computeBreadthPct(market.top);
  const pct = (n: number, d = 1) => formatPct(n, d, fl);
  const usd = (n: number, dec = 1) =>
    formatNumber(n, fl, { compact: true, currency: "USD", decimals: dec });

  const cryptoBubbles = useMemo<BubbleAsset[]>(
    () =>
      market.top
        .filter(
          (a) =>
            !/^(usdt|usdc|usds|usdg|usd1|dai|pyusd|rlusd|usde|usdy|usyc|eursafo|buidl|xaut|paxg)$/i.test(
              a.symbol,
            ),
        )
        .slice(0, 32)
        .map((a) => ({ ...a, assetClass: "crypto" as const })),
    [market.top],
  );

  // Combina acções tokenizadas + âncoras RWA (Ouro XAUT, BlackRock BUIDL, Ondo USDY) já no snapshot
  const rwaFromTop = useMemo<BubbleAsset[]>(
    () =>
      market.top
        .filter((a) => /^(xaut|paxg|buidl|usdy|usyc|figr_heloc)$/i.test(a.symbol))
        .map((a) => ({
          ...a,
          assetClass: "rwa" as const,
          issuer: /xaut/i.test(a.symbol)
            ? "Tether Gold"
            : /buidl/i.test(a.symbol)
              ? "BlackRock"
              : /usdy/i.test(a.symbol)
                ? "Ondo"
                : "RWA",
        })),
    [market.top],
  );

  const tokenizedBubbles = useMemo<BubbleAsset[]>(
    () => [
      ...(tokenized?.items ?? []).map((a) => ({
        ...a,
        assetClass: a.assetClass,
        issuer: a.issuer,
        preIpo: a.privateCo,
      })),
      ...rwaFromTop,
    ],
    [tokenized, rwaFromTop],
  );

  const activeAssets = useMemo<BubbleAsset[]>(() => {
    if (universe === "tokenized") return tokenizedBubbles;
    if (universe === "all") return [...cryptoBubbles.slice(0, 22), ...tokenizedBubbles.slice(0, 14)];
    return cryptoBubbles;
  }, [universe, cryptoBubbles, tokenizedBubbles]);

  const listRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q
      ? activeAssets.filter(
          (a) => a.symbol.toLowerCase().includes(q) || a.name.toLowerCase().includes(q),
        )
      : activeAssets;
  }, [activeAssets, query]);

  const stocksOnly = useMemo(
    () => (tokenized?.items ?? []).filter((x) => x.assetClass === "stock").slice(0, 6),
    [tokenized],
  );

  return (
    <MotionProvider readings={readings} realizedVolPct={volRealizedPct}>
      <div className="obs-shell section-pad space-y-4 pb-12 pt-4">
        {/* Topo: 4 KPIs compactos (inclui Acções Tokenizadas / RWA) */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-line bg-surface px-4 py-3">
            <span className="text-[0.7rem] text-muted">
              {isPt ? "Capitalização Cripto" : "Crypto Market Cap"}
            </span>
            <div className="mt-0.5 flex items-baseline gap-2">
              <strong className="font-display text-xl font-bold tabular-nums text-ink">
                {usd(g.totalMarketCap, 2)}
              </strong>
              <span className={`font-mono text-xs font-semibold ${deltaClass(g.marketCapChange24h)}`}>
                {g.marketCapChange24h >= 0 ? "▲" : "▼"} {pct(g.marketCapChange24h, 2)}
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-line bg-surface px-4 py-3">
            <span className="text-[0.7rem] text-muted">{t("domTitle")}</span>
            <div className="mt-0.5 flex items-baseline justify-between">
              <strong className="font-display text-xl font-bold tabular-nums text-ink">
                {formatPct(g.btcDominance, 1, fl, false)}
              </strong>
              <span className="font-mono text-xs text-muted">
                ETH {formatPct(g.ethDominance ?? 0, 1, fl, false)}
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-line bg-surface px-4 py-3">
            <span className="text-[0.7rem] text-muted">
              {isPt ? "Amplitude Top-40" : "Top-40 Breadth"}
            </span>
            <div className="mt-0.5 flex items-baseline justify-between">
              <strong
                className={`font-display text-xl font-bold tabular-nums ${
                  breadth != null && breadth >= 50 ? "text-up" : "text-down"
                }`}
              >
                {breadth != null ? formatPct(breadth, 0, fl, false) : "—"}
              </strong>
              <span className="font-mono text-xs text-muted">
                Vol {usd(g.totalVolume, 0)}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setUniverse("tokenized")}
            className="rounded-xl border border-line bg-surface px-4 py-3 text-left transition hover:border-line-strong"
          >
            <span className="flex items-center justify-between text-[0.7rem] text-muted">
              <span>{isPt ? "Acções Tokenizadas & RWA" : "Tokenized Stocks & RWA"}</span>
              <span className="font-mono text-[0.62rem] text-warn">24/7 On-chain</span>
            </span>
            <div className="mt-0.5 flex items-baseline justify-between">
              <strong className="font-display text-xl font-bold tabular-nums text-ink">
                {tokenized ? usd(tokenized.totalMarketCap, 2) : "—"}
              </strong>
              <span className="font-mono text-xs text-muted">
                {tokenized ? `${tokenized.items.length} ${isPt ? "activos" : "assets"}` : "—"}
              </span>
            </div>
          </button>
        </div>

        {/* Barra de Comando Unificada do Palco */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-2.5">
          {/* Universo: Cripto · Acções Tokenizadas · Tudo */}
          <div className="inline-flex rounded-lg border border-line bg-bg p-0.5" role="tablist" aria-label="Universo">
            {(
              [
                ["crypto", isPt ? "Cripto" : "Crypto"],
                ["tokenized", isPt ? "Acções Tokenizadas & RWA" : "Tokenized Stocks & RWA"],
                ["all", isPt ? "Tudo Junto" : "Combined"],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={universe === k}
                onClick={() => setUniverse(k)}
                className={`rounded-md px-3 py-1 text-xs font-medium transition ${
                  universe === k ? "bg-ink text-bg" : "text-muted hover:text-ink"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Janela temporal */}
            <div className="inline-flex rounded-lg border border-line bg-bg p-0.5" role="group" aria-label={tm("windowAria")}>
              {(["1h", "24h", "7d"] as const).map((w) => (
                <button
                  key={w}
                  type="button"
                  aria-pressed={win === w}
                  onClick={() => setWin(w)}
                  className={`rounded-md px-2 py-1 font-mono text-[0.68rem] transition ${
                    win === w ? "bg-surface-2 font-semibold text-ink" : "text-faint hover:text-ink"
                  }`}
                >
                  {w}
                </button>
              ))}
            </div>

            {/* Tamanho das bolhas */}
            {view === "bubbles" && (
              <div className="inline-flex rounded-lg border border-line bg-bg p-0.5" role="group" aria-label="Tamanho">
                {(
                  [
                    ["change", isPt ? "Variação" : "Move"],
                    ["mcap", "Cap."],
                    ["volume", "Vol."],
                  ] as const
                ).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={sizeBy === k}
                    onClick={() => setSizeBy(k)}
                    className={`rounded-md px-2 py-1 text-[0.68rem] transition ${
                      sizeBy === k ? "bg-surface-2 font-semibold text-ink" : "text-faint hover:text-ink"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            {/* Camadas do Treemap */}
            {view === "treemap" && layers && (
              <div className="inline-flex rounded-lg border border-line bg-bg p-0.5" role="group" aria-label={tm("layerAria")}>
                {(["price", "funding", "volume", "sector"] as const).map((l) => (
                  <button
                    key={l}
                    type="button"
                    aria-pressed={layer === l}
                    onClick={() => setLayer(l)}
                    className={`rounded-md px-2 py-1 font-mono text-[0.68rem] transition ${
                      layer === l ? "bg-surface-2 font-semibold text-ink" : "text-faint hover:text-ink"
                    }`}
                  >
                    {tm(`layer.${l}`)}
                  </button>
                ))}
              </div>
            )}

            {/* Vista: Bolhas (padrão) · Mapa · Lista */}
            <div className="inline-flex rounded-lg border border-line bg-bg p-0.5" role="group" aria-label="Vista">
              {(
                [
                  ["bubbles", isPt ? "Bolhas" : "Bubbles"],
                  ["treemap", isPt ? "Mapa" : "Treemap"],
                  ["list", isPt ? "Lista" : "List"],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={view === k}
                  onClick={() => setView(k)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                    view === k ? "bg-surface-2 font-semibold text-ink" : "text-faint hover:text-ink"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Palco Principal Cinematográfico (Bolhas 60fps por defeito!) */}
        <div className="overflow-hidden rounded-xl border border-line bg-surface" style={{ height: view === "list" ? "auto" : "min(66vh, 600px)", minHeight: "420px" }}>
          {view === "bubbles" && (
            <MarketBubbles
              assets={activeAssets}
              win={win}
              sizeBy={sizeBy}
              liveTicks={live.quotes}
            />
          )}

          {view === "treemap" && (
            <div className="h-full p-2">
              <MarketMap
                assets={universe === "crypto" ? market.top : activeAssets}
                layers={layers}
                liveTicks={live.quotes}
                fill
                hideControls
                showTitle={false}
                layer={layer}
                win={win as MapWindow}
                onLayerChange={setLayer}
                onWinChange={(w) => setWin(w)}
              />
            </div>
          )}

          {view === "list" && (
            <div className="p-4">
              <div className="mb-3 flex items-center justify-between gap-3">
                <span className="text-xs text-muted">
                  {listRows.length} {isPt ? "ativos" : "assets"}
                </span>
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={isPt ? "Filtrar (ex. BTC, NVDA, TSLA…)" : "Filter (e.g. BTC, NVDA, TSLA…)"}
                  className="w-60 rounded-lg border border-line bg-bg px-3 py-1.5 text-meta text-ink placeholder:text-faint"
                />
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] border-collapse border-y border-line text-meta">
                  <thead>
                    <tr className="border-b border-line text-left text-faint">
                      <th className="px-3 py-2 font-medium">{t("rank")}</th>
                      <th className="px-3 py-2 text-right font-medium">{t("price")}</th>
                      <th className="px-3 py-2 text-right font-medium">24h</th>
                      <th className="px-3 py-2 text-right font-medium">7d</th>
                      <th className="px-3 py-2 text-right font-medium">{t("marketCap")}</th>
                      <th className="px-3 py-2 text-right font-medium">{t("spark")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {listRows.map((a, idx) => {
                      const sym = a.symbol.toUpperCase();
                      return (
                        <tr key={a.id} className="border-b border-line last:border-0 hover:bg-surface-2">
                          <td className="px-3 py-2">
                            <span className="mr-2 font-mono text-faint">{idx + 1}</span>
                            <span className="font-mono font-semibold text-ink">{sym}</span>{" "}
                            <span className="text-muted">{a.name}</span>
                            {a.issuer && (
                              <span className="ml-2 rounded border border-warn/40 bg-warn/10 px-1.5 py-0.5 font-mono text-[0.6875rem] text-warn">
                                {a.issuer}
                              </span>
                            )}
                            {a.preIpo && (
                              <span
                                className="ml-1 rounded border border-line px-1.5 py-0.5 font-mono text-[0.6875rem] text-muted"
                                title={isPt ? "Empresa não cotada: preço de token pré-IPO on-chain" : "Unlisted company: on-chain pre-IPO token price"}
                              >
                                {isPt ? "pré-IPO" : "pre-IPO"}
                              </span>
                            )}
                            {isFrenteCoin(sym) && (
                              <Link
                                href={`/?moeda=${sym}`}
                                className="ml-2 inline-block rounded border border-line bg-bg px-1.5 py-0.5 font-mono text-[0.625rem] text-muted hover:text-ink"
                              >
                                Warzone ↗
                              </Link>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-ink">
                            {formatNumber(a.price, fl, { currency: "USD", decimals: priceDecimals(a.price) })}
                          </td>
                          <td className={`px-3 py-2 text-right font-mono tabular-nums ${deltaClass(a.change24h)}`}>
                            {pct(a.change24h, 2)}
                          </td>
                          <td className={`px-3 py-2 text-right font-mono tabular-nums ${a.change7d == null ? "text-faint" : deltaClass(a.change7d)}`}>
                            {a.change7d == null ? "—" : pct(a.change7d, 2)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-muted">
                            {usd(a.marketCap)}
                          </td>
                          <td className="px-3 py-2 text-right">
                            {a.sparkline7d && a.sparkline7d.length > 2 ? (
                              <Sparkline points={a.sparkline7d} up={(a.change7d ?? a.change24h) >= 0} className="ml-auto inline-block" />
                            ) : (
                              <span className="text-faint">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {stockPerps && <StockPerpsStrip items={stockPerps} />}

        {/* Rodapé compacto de 3 destaques reais: Subidas · Quedas · Acções Tokenizadas S&P / Tech */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="rounded-xl border border-line bg-surface p-4">
            <div className="flex items-center justify-between border-b border-line pb-2">
              <h2 className="text-[0.8125rem] font-semibold text-ink">
                {isPt ? "Maiores Subidas (24h)" : "Top Gainers (24h)"}
              </h2>
              <span className="font-mono text-[0.68rem] text-up">▲ Top 5</span>
            </div>
            <CompactList items={market.movers.gainers.slice(0, 5)} fl={fl} />
          </div>

          <div className="rounded-xl border border-line bg-surface p-4">
            <div className="flex items-center justify-between border-b border-line pb-2">
              <h2 className="text-[0.8125rem] font-semibold text-ink">
                {isPt ? "Maiores Quedas (24h)" : "Top Losers (24h)"}
              </h2>
              <span className="font-mono text-[0.68rem] text-down">▼ Top 5</span>
            </div>
            <CompactList items={market.movers.losers.slice(0, 5)} fl={fl} />
          </div>

          <div className="rounded-xl border border-line bg-surface p-4">
            <div className="flex items-center justify-between border-b border-line pb-2">
              <h2 className="text-[0.8125rem] font-semibold text-ink">
                {isPt ? "Acções Tokenizadas (24/7)" : "Tokenized Stocks (24/7)"}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setUniverse("tokenized");
                  setView("bubbles");
                }}
                className="font-mono text-[0.68rem] text-warn hover:underline"
              >
                {isPt ? "Ver bolhas ↗" : "View bubbles ↗"}
              </button>
            </div>
            {stocksOnly.length > 0 ? (
              <CompactList items={stocksOnly.slice(0, 5)} fl={fl} />
            ) : (
              <p className="mt-3 text-xs text-faint">
                {isPt ? "Feed de acções tokenizadas temporariamente indisponível." : "Tokenized stocks feed temporarily unavailable."}
              </p>
            )}
          </div>
        </div>
      </div>
    </MotionProvider>
  );
}

function CompactList({ items, fl }: { items: AssetQuote[]; fl: "pt" | "en" }) {
  return (
    <ul className="mt-2 divide-y divide-line/60">
      {items.map((m) => (
        <li key={m.id} className="flex items-baseline justify-between gap-2 py-1.5 text-meta">
          <span className="min-w-0 truncate">
            <strong className="font-mono text-ink">{m.symbol.toUpperCase()}</strong>
            <span className="ml-2 text-xs text-faint">{m.name}</span>
          </span>
          <span className="flex shrink-0 items-baseline gap-2.5 font-mono tabular-nums">
            <span className="text-xs text-muted">
              {formatNumber(m.price, fl, { currency: "USD", decimals: priceDecimals(m.price) })}
            </span>
            <span className={`font-semibold ${deltaClass(m.change24h)}`}>
              {formatPct(m.change24h, 2, fl)}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}
