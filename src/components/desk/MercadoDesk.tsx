"use client";

import {
  MarketBubbles,
  bubbleChange,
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
import { deltaClass, formatNumber, formatPct, priceDecimals } from "@/lib/format";
import type { MapLayers } from "@/lib/data/mapLayers";
import type { TokenizedSnapshot } from "@/lib/data/tokenized";
import type { StockPerp } from "@/lib/data/stockPerps";
import type { TradfiSnapshot } from "@/lib/data/tradfi";
import { StockPerpsStrip } from "./StockPerpsStrip";
import type { ReadingSet } from "@/lib/reading";
import { excludeStablecoins, type StablecoinIdentity } from "@/lib/data/bubbleAssets";
import type { AssetQuote, MarketSnapshot } from "@/lib/types";
import type { SeriesPoint } from "@/lib/stats";
import { useLiveTicker } from "@/lib/hooks/useLiveTicker";
import { MotionProvider } from "@/lib/motion/useMotion";
import { Link } from "@/i18n/navigation";
import { isFrenteCoin } from "@/lib/frente/coins";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";

type Universe = "crypto" | "tokenized" | "all";
type ViewType = "bubbles" | "treemap" | "list";

export function MercadoDesk({
  tradfi,
  market,
  tokenized = null,
  stablecoins,
  stockPerps = null,
  layers,
  readings = null,
  volRealizedPct = null,
}: {
  market: MarketSnapshot;
  stablecoins?: StablecoinIdentity[];
  tradfi: TradfiSnapshot | null;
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
  const [immersive, setImmersive] = useState(false);
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    if (!tradfi) return;
    const id = setTimeout(() => setExpired(true), Math.max(0, tradfi.at + 300_000 - Date.now()));
    return () => clearTimeout(id);
  }, [tradfi]);
  useEffect(() => {
    if (!immersive) return;
    const exit = (e: KeyboardEvent) => { if (e.key === "Escape") setImmersive(false); };
    document.addEventListener("keydown", exit);
    return () => document.removeEventListener("keydown", exit);
  }, [immersive]);
  const [win, setWin] = useState<BubbleWindow>("24h");
  const [sizeBy, setSizeBy] = useState<BubbleSizeBy>("change");
  const [layer, setLayer] = useState<MapColorLayer>("price");
  const [query, setQuery] = useState("");

  const stamp = (iso?: string | null) => iso && Number.isFinite(Date.parse(iso))
    ? new Intl.DateTimeFormat(isPt ? "pt-PT" : "en-GB", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Lisbon" }).format(Date.parse(iso))
    : "—";
  const pct = (n: number, d = 1) => formatPct(n, d, fl);
  const usd = (n: number, dec = 1) =>
    formatNumber(n, fl, { compact: true, currency: "USD", decimals: dec });

  const crypto = useMemo(() => market.top.map((a) => ({
    ...a, assetClass: /^(xaut|paxg|buidl|usdy|usyc|figr_heloc)$/i.test(a.symbol) ? "rwa" as const : "crypto" as const,
  })), [market.top]);
  const activeAssets = useMemo<BubbleAsset[]>(() => {
    if (universe === "crypto") return crypto;
    const tokens = (tokenized?.items ?? []).map((a) => ({ ...a, preIpo: a.privateCo }));
    const base = universe === "all" ? crypto : crypto.filter((a) => a.assetClass === "rwa");
    return [...new Map([...base, ...tokens].map((a) => [a.id, a])).values()]
      .sort((a, b) => b.marketCap - a.marketCap);
  }, [universe, crypto, tokenized]);

  // O mapa e a lista continuam a representar o universo completo.
  const bubbleAssets = useMemo(() => {
    const eligible = excludeStablecoins(activeAssets, stablecoins);
    if (!live.lastUpdate) return eligible;
    return eligible.map((asset) => {
      const pair = `${asset.symbol.toUpperCase()}USDT`;
      if (asset.assetClass !== "crypto" || !(pair === "BTCUSDT" || pair === "ETHUSDT" || pair === "SOLUSDT")) return asset;
      const tick = live.quotes[pair];
      return tick ? { ...asset, price: tick.price, change24h: tick.change24h, missingChange24h: false } : asset;
    });
  }, [activeAssets, stablecoins, live.quotes, live.lastUpdate]);

  const changes = (view === "bubbles" ? bubbleAssets : market.top)
    .map((asset) => bubbleChange(asset, view === "bubbles" ? win : "24h"))
    .filter(Number.isFinite);
  const up = changes.filter((value) => value > 0).length;
  const down = changes.filter((value) => value < 0).length;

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
      <div className="obs-shell section-pad desk-market pb-12 pt-4" data-immersive={immersive}>
        <header className="desk-mast">
          <div><h1>{t("title")}</h1><small>CoinGecko · {stamp(market.updatedAt)} {market.stale && t("late")}</small></div>
          <div><span>{t("globalCap")}</span><b>{usd(g.totalMarketCap, 2)}</b>
            <small className={deltaClass(g.marketCapChange24h)}>{pct(g.marketCapChange24h, 2)} · 24 h</small></div>
          <div><span>{t("domTitle")}</span><b>{formatPct(g.btcDominance, 1, fl, false)}</b>
            <small>ETH {g.ethDominance == null ? "—" : formatPct(g.ethDominance, 1, fl, false)}</small></div>
          <div><span>{t("volumeDay")}</span><b>{usd(g.totalVolume)}</b>
            <small>{t("notFlow")}</small></div>
        </header>
        <div className="desk-breadth">
          <span>{view === "bubbles"
            ? t("bubbleBreadth", { n: changes.length, period: win })
            : t("breadthLabel", { n: changes.length })}</span>
          <b className="text-up">▲ {up}</b>
          <div aria-hidden="true"><i style={{flex:up}}/><i style={{flex:changes.length-up-down}}/><i style={{flex:down}}/></div>
          <b className="text-down">▼ {down}</b>
        </div>

        <section className="tradfi" aria-label={t("tradTitle")} data-testid="tradfi">
          <div><h2>{t("tradTitle")}</h2><small>Hyperliquid · xyz<br/>{stamp(tradfi ? new Date(tradfi.at).toISOString() : null)} {expired && t("late")}</small></div>
          {(["SP500", "GOLD", "XYZ100", "SILVER", "BRENTOIL"] as const).map((key) => {
            const q = tradfi?.quotes[key];
            const change = q?.change;
            return <div key={key}>
              <span>{t(`reference.${key}`)}</span>
              <b>{q ? formatNumber(q.price, fl, { currency: "USD", decimals: 2 }) : "—"}</b>
              <small className={change == null ? "" : deltaClass(change)}>
                {change == null ? "—" : `${change > 0 ? "▲" : change < 0 ? "▼" : ""} ${pct(change, 2)}`}
              </small>
            </div>;
          })}
          <p>{tradfi ? t("tradNote") : t("tradMissing")}</p>
        </section>
        <div className="desk-tools">
          {/* Universo: Cripto · Acções Tokenizadas · Tudo */}
          <div role="group" aria-label={t("universe")}>
            {(
              [
                ["crypto", t("top")],
                ["tokenized", t("tokens")],
                ["all", t("combined")],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                aria-pressed={universe === k}
                onClick={() => { setUniverse(k); setQuery(""); setLayer("price"); }}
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
            {(view === "bubbles" || (view === "treemap" && layer === "price")) && <div role="group" aria-label={tm("windowAria")}>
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
            </div>}

            {/* Tamanho das bolhas */}
            {view === "bubbles" && (
              <div role="group" aria-label={t("size")}>
                {(
                  [
                    ["change", t("move")],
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
            {view === "treemap" && (
              <div role="group" aria-label={tm("layerAria")}>
                {(["price", "funding", "volume", "sector"] as const).filter((l) =>
                  l === "price" || l === "volume" || (universe === "crypto" && layers)
                ).map((l) => (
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

            <div role="group" aria-label={t("view")}>
              {(
                [
                  ["treemap", t("mapView")],
                  ["bubbles", t("bubbleView")],
                  ["list", t("listView")],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={view === k}
                  onClick={() => { setView(k); setQuery(""); }}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                    view === k ? "bg-surface-2 font-semibold text-ink" : "text-faint hover:text-ink"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <button aria-pressed={immersive} data-testid="market-tv" onClick={() => setImmersive(!immersive)}>
              {t(immersive ? "leaveTv" : "enterTv")}
            </button>
          </div>
        </div>

        <div className="desk-legend">
          {view === "bubbles" && (
            <span data-testid="bubble-count">
              {t("bubbleCount", { n: bubbleAssets.length })}
            </span>
          )}
          {view === "treemap" && t("area", { n: activeAssets.filter((a) => a.marketCap > 0).length, total: activeAssets.length })}
          {view === "treemap" && layer === "funding" && ` · Binance ${stamp(layers?.fundingAt)}`}
          {view === "treemap" && layer === "sector" && ` · CoinGecko ${stamp(layers?.sectorAt)}`}
          {universe !== "crypto" && ` · ${t("tokens")} · CoinGecko ${stamp(tokenized?.updatedAt)} ${tokenized?.stale ? t("late") : ""}`}
          {view === "bubbles" && live.lastUpdate && ` · Binance BTC/ETH/SOL ${stamp(new Date(live.lastUpdate).toISOString())}`}
        </div>
        <div key={universe} className="desk-stage" data-view={view}>
          {view === "treemap" && !activeAssets.some((a) => a.marketCap > 0) && <p>{t("empty")}</p>}
          {view === "bubbles" && (bubbleAssets.length
            ? <MarketBubbles assets={bubbleAssets} win={win} sizeBy={sizeBy} />
            : <p>{t(activeAssets.length ? "bubbleEmpty" : "empty")}</p>)}

          {view === "treemap" && activeAssets.some((a) => a.marketCap > 0) && (
            <div className="h-full">
              <MarketMap
                assets={activeAssets}
                limit={activeAssets.length}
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
                  {t("assetCount", { n: listRows.length })}
                </span>
                <input
                  type="search"
                  aria-label={t("filterAsset")}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t("filterAsset")}
                  className="w-60 min-w-0 border border-line bg-bg px-3 py-1.5 text-meta text-ink placeholder:text-faint"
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
                            {a.missingChange24h ? "—" : pct(a.change24h, 2)}
                          </td>
                          <td className={`px-3 py-2 text-right font-mono tabular-nums ${a.change7d == null ? "text-faint" : deltaClass(a.change7d)}`}>
                            {a.change7d == null ? "—" : pct(a.change7d, 2)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-muted">
                            {a.marketCap > 0 ? usd(a.marketCap) : "—"}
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

        {!immersive && stockPerps && <StockPerpsStrip items={stockPerps} />}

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
