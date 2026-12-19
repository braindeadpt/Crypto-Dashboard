"use client";

import s from "./Carteira.module.css";
import { Edition } from "@/components/brand/Edition";

import {
  WALLET_CHAINS,
  type WalletView,
  type WalletChainId,
} from "@/lib/data/etherscan";
import {
  addSavedAddress,
  addressesStore,
  getEtherscanKey,
  listSavedAddresses,
  removeSavedAddress,
  setEtherscanKey,
} from "@/lib/local/addresses";
import { TxTimeline } from "@/components/carteira/WalletViz";
import { WalletReport, type DeepState } from "@/components/carteira/WalletReport";
import { PortugalDesk } from "@/components/desk/PortugalDesk";
import { HlWalletPanel, type HlState } from "@/components/carteira/HlWalletPanel";
import type { HlWalletView } from "@/lib/data/hlWalletTypes";
import { useHashTab } from "@/lib/hooks/useHashTab";
import { downloadBlob } from "@/lib/local/store";
import { cn, formatNumber } from "@/lib/format";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

const ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/;
const BTC_RE =
  /^(bc1[a-z0-9]{11,71}|tb1[a-z0-9]{11,71}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})$/i;
const NETWORKS: { chainId: WalletChainId; name: string }[] = [
  ...WALLET_CHAINS,
  { chainId: "btc", name: "Bitcoin" },
];
const CARTEIRA_TABS = ["analisar", "impostos"] as const;
// a antiga página /portugal (e #portugal) cai em «Impostos e lei»
const CARTEIRA_ALIASES = { portugal: "impostos" } as const;
const EXPLORER_BY_CHAIN: Record<WalletChainId, string> = {
  1: "https://etherscan.io",
  8453: "https://basescan.org",
  42161: "https://arbiscan.io",
  btc: "https://mempool.space",
};

/**
 * CARTEIRA — read-only address view (VISION Fase 1).
 * Paste a public address → native balance + token estimate + activity.
 * Nothing is stored server-side; saved addresses/keys live in localStorage.
 */
export function CarteiraDesk() {
  const t = useTranslations("carteira");
  const locale = useLocale();
  const [tab, setTab] = useHashTab(CARTEIRA_TABS, "analisar", CARTEIRA_ALIASES);
  const numLocale = locale === "pt" ? ("pt" as const) : ("en" as const);
  const request = useRef(0);
  const analysisRequest = useRef(0);
  const [input, setInput] = useState("");
  const [chain, setChain] = useState<WalletChainId>(1);
  const [view, setView] = useState<WalletView | null>(null);
  const result = useRef<HTMLDivElement>(null);
  const loadedAddress = view?.address;
  useEffect(() => {
    if (!loadedAddress || !window.matchMedia("(max-width: 900px)").matches) return;
    result.current?.scrollIntoView({ block: "start" });
  }, [loadedAddress]);
  const [allViews, setAllViews] = useState<WalletView[] | null>(null);
  const [agg, setAgg] = useState<{
    n: number;
    native: number;
    symbol: string;
    usd: number | null;
    errors: number;
    missingUsd: number;
    network: WalletChainId;
  } | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  const [errorMsg, setErrorMsg] = useState("");
  // análise aprofundada: chega depois do saldo (a chave gratuita só dá ~3 pedidos/s)
  const [deep, setDeep] = useState<DeepState>("idle");
  // a conta na Hyperliquid do mesmo endereço EVM (API pública da exchange)
  const [hl, setHl] = useState<HlState>({ status: "idle", view: null });
  const [deepError, setDeepError] = useState("");
  const [showKey, setShowKey] = useState(false);
  // a chave partilhada esgotou: sugerir a chave própria (grátis) em vez de só pedir paciência
  const [rateHit, setRateHit] = useState(false);
  const [keyDraft, setKeyDraft] = useState<string | null>(null);
  const [lastQuery, setLastQuery] = useState<{ address: string; chainId: WalletChainId } | null>(null);
  const env = useSyncExternalStore(
    addressesStore.subscribe,
    addressesStore.get,
    addressesStore.getServerSnapshot,
  );
  const saved = listSavedAddresses(env);
  const byok = getEtherscanKey(env);
  const trimmed = input.trim();
  const isBtc = BTC_RE.test(trimmed);
  // Auto-detect: a pasted BTC address switches the network for you.
  const effectiveChain: WalletChainId =
    isBtc ? "btc" : chain === "btc" && ADDRESS_RE.test(trimmed) ? 1 : chain;
  const valid =
    effectiveChain === "btc" ? isBtc : ADDRESS_RE.test(trimmed);
  const usd = (v: number) =>
    formatNumber(v, numLocale, { currency: "USD", decimals: v >= 1000 ? 0 : 2 });
  const chainName = (id: WalletChainId) => NETWORKS.find((n) => n.chainId === id)?.name ?? String(id);
  /** Erros com código estável → frase em português; o resto passa como veio. */
  const explain = (code: string, chainId: WalletChainId) => {
    if (code === "rate") setRateHit(true);
    return code === "no api key"
      ? t("noKey")
      : code === "chain-paid"
        ? t("an.chainPaid", { chain: chainName(chainId) })
        : code === "rate"
          ? t("an.rate")
          : code === "upstream"
            ? t("an.upstream", { source: chainId === "btc" ? "mempool.space" : "Etherscan" })
            : code;
  };
  function openKeyPanel() {
    setShowKey(true);
    requestAnimationFrame(() =>
      document.getElementById("carteira-key")?.scrollIntoView({ behavior: "smooth", block: "center" }),
    );
  }
  function saveKeyAndRetry() {
    const k = (keyDraft ?? byok).trim();
    setEtherscanKey(k);
    setKeyDraft(null);
    setRateHit(false);
    // a nova chave só entra nos pedidos depois do re-render; o fetch lê-a do armazenamento
    if (lastQuery && lastQuery.chainId !== "btc") setTimeout(() => void lookup(lastQuery.address, lastQuery.chainId), 0);
  }

  async function fetchOne(
    address: string,
    chainId: WalletChainId,
    depth: "basic" | "full" = "basic",
  ): Promise<WalletView> {
    const res = await fetch(
      `/api/wallet?address=${encodeURIComponent(address)}&chain=${chainId}${depth === "full" ? "&depth=full" : ""}`,
      {
        // lida no momento do pedido: uma chave acabada de guardar já vale
        headers: (() => {
          const k = getEtherscanKey(addressesStore.get());
          return k ? { "x-etherscan-key": k } : undefined;
        })(),
        cache: "no-store",
      },
    );
    const json = await res.json();
    if (!res.ok) throw new Error(json.error ?? "error");
    return json as WalletView;
  }

  /** Pede a análise completa de uma vista já carregada e substitui-a quando chega. */
  async function deepen(address: string, chainId: WalletChainId) {
    const id = ++analysisRequest.current;
    setDeep("loading");
    setDeepError("");
    try {
      const full = await fetchOne(address, chainId, "full");
      if (id !== analysisRequest.current) return;
      setAllViews(prev => prev?.map(item => item.chainId === chainId ? full : item) ?? null);
      // só substitui se o utilizador ainda estiver a ver o mesmo endereço/rede
      setView((cur) =>
        cur && cur.address === full.address && cur.chainId === full.chainId ? full : cur,
      );
      setDeep("ready");
    } catch (e) {
      if (id !== analysisRequest.current) return;
      setDeep("error");
      setDeepError(explain(e instanceof Error ? e.message : "error", chainId));
    }
  }

  async function loadHl(address: string, id: number) {
    setHl({ status: "loading", view: null });
    try {
      const res = await fetch(`/api/wallet/hyperliquid?address=${encodeURIComponent(address)}`, { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      const view = (await res.json()) as HlWalletView;
      if (id !== request.current) return;
      setHl((cur) => (cur.status === "loading" ? { status: "ready", view } : cur));
    } catch {
      if (id !== request.current) return;
      setHl({ status: "error", view: null });
    }
  }

  async function lookup(address: string, chainId: WalletChainId) {
    setLastQuery({ address, chainId });
    setRateHit(false);
    setStatus("loading");
    setErrorMsg("");
    const id = ++request.current;
    ++analysisRequest.current;
    setAgg(null);
    setView(null);
    setAllViews(null);
    setDeep("idle");
    setHl({ status: "idle", view: null });
    try {
      const result = await fetchOne(address, chainId);
      if (id !== request.current) return;
      setView(result);
      setStatus("idle");
      void deepen(address, chainId);
      if (chainId !== "btc") void loadHl(address, id);
      else setHl({ status: "idle", view: null });
    } catch (e) {
      if (id !== request.current) return;
      setStatus("error");
      setErrorMsg(explain(e instanceof Error ? e.message : "error", chainId));
    }
  }

  async function scanAll(address: string) {
    setRateHit(false);
    setLastQuery({address, chainId: 1});
    setStatus("loading");
    setErrorMsg("");
    const id = ++request.current;
    ++analysisRequest.current;
    setAgg(null);
    setView(null);
    setAllViews(null);
    setDeep("idle");
    setHl({ status: "idle", view: null });
    const results = await Promise.allSettled(
      WALLET_CHAINS.map((c) => fetchOne(address, c.chainId)),
    );
    if (id !== request.current) return;
    const ok = results
      .filter((r): r is PromiseFulfilledResult<WalletView> => r.status === "fulfilled")
      .map((r) => r.value);
    if (!ok.length) {
      const first = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
      setStatus("error");
      setErrorMsg(explain(first?.reason instanceof Error ? first.reason.message : "error", WALLET_CHAINS[0].chainId));
      return;
    }
    // a rede com mais valor abre primeiro, e é essa que analisamos a fundo
    ok.sort((x, y) => (y.estValueUsd ?? 0) - (x.estValueUsd ?? 0));
    setAllViews(ok);
    setView(ok[0]);
    setChain(ok[0].chainId);
    setStatus("idle");
    void deepen(address, ok[0].chainId);
    void loadHl(address, id);
  }

  /** Sum every saved address that matches the selected network's format. */
  async function sumSaved() {
    const id = request.current;
    const matches = saved.filter((s) =>
      effectiveChain === "btc"
        ? BTC_RE.test(s.address)
        : ADDRESS_RE.test(s.address),
    );
    if (matches.length < 2) return;
    setStatus("loading");
    setAgg(null);
    const results = await Promise.allSettled(
      matches.map((s) => fetchOne(s.address, effectiveChain)),
    );
    if (id !== request.current) return;
    let native = 0;
    let usd = 0;
    let anyUsd = false;
    let missingUsd = 0;
    let errors = 0;
    let symbol = "";
    let n = 0;
    for (const r of results) {
      if (r.status !== "fulfilled") {
        errors++;
        continue;
      }
      n++;
      native += r.value.nativeBalance;
      symbol = r.value.nativeSymbol;
      if (r.value.estValueUsd != null) {
        usd += r.value.estValueUsd;
        anyUsd = true;
      } else missingUsd++;
    }
    setAgg({ n, native, symbol, usd: anyUsd ? usd : null, errors, missingUsd, network:effectiveChain });
    setStatus("idle");
  }

  function saveCurrent() {
    if (!view) return;
    addSavedAddress(view.address);
  }

  /** CSV of the loaded activity + tokens — the seed of the tax export. */
  function exportCsv() {
    if (!view) return;
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const rows = [
      ["chain", "date", "hash", "direction", "amount", "symbol", "counterparty", "failed", "url"].join(","),
      ...view.activity.map((a) =>
        [
          view.chainName,
          a.time,
          a.hash,
          a.direction,
          a.amount,
          a.symbol,
          a.counterparty,
          a.failed ? "1" : "0",
          a.url,
        ].map(esc).join(","),
      ),
    ];
    const blob = new Blob([rows.join("\n")], { type: "text/csv" });
    downloadBlob(
      blob,
      `clareza-carteira-${view.chainName.toLowerCase()}-${view.address.slice(0, 8)}-${view.updatedAt.slice(0, 10)}.csv`,
    );
  }

  const DEMO_ADDRESSES: readonly { label: string; address: string; chainId: WalletChainId }[] = [
    {
      label: "Vitalik (ETH)",
      address: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045",
      chainId: 1,
    },
    {
      label: t("hold.btcDemo"),
      address: "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa",
      chainId: "btc",
    },
  ];
  const isPt = locale === "pt";

  return (
    <div className="obs-shell section-pad pb-16 pt-6 enter">
      <Edition motif="vault">
        <h1 className="font-display text-display text-ink">{t("title")}</h1>
        <p className="mt-2 text-body text-muted">{t("subtitle")}</p>
      </Edition>

      <div className="edition-tabs" role="tablist" aria-label={t("title")}>
        {CARTEIRA_TABS.map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={cn(
              "rounded-lg px-3.5 py-1.5 text-[0.875rem] font-medium transition",
              tab === id ? "bg-ink text-bg" : "text-muted hover:text-ink",
            )}
          >
            {id === "analisar" ? t("tabAnalyse") : t("tabTax")}
          </button>
        ))}
      </div>

      {tab === "impostos" ? (
        <div className="-mx-4 md:-mx-6" data-testid="carteira-impostos">
          <PortugalDesk />
        </div>
      ) : (
      <>

      <div className={s.desk}>
        <div className={s.query}>
          <label htmlFor="wallet-address">{t("addressLabel")}</label>
          <div className={s.entry}>
            <input
              id="wallet-address"
              onKeyDown={e=>{if(e.key==="Enter" && !e.nativeEvent.isComposing && valid && status!=="loading") void lookup(trimmed,effectiveChain);}}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="0x… / bc1…"
              spellCheck={false}
              autoComplete="off"
              className="w-full rounded-lg border border-line bg-bg px-3.5 py-2.5 font-mono text-sm text-ink placeholder:text-faint"
            />
            <button
              type="button"
              disabled={!valid || status === "loading"}
              onClick={() => lookup(trimmed, effectiveChain)}
              className="shrink-0 rounded-lg bg-ink px-4 py-2.5 text-label font-semibold text-bg transition hover:opacity-90 disabled:opacity-40"
            >
              {status === "loading" ? t("loading") : t("view")}
            </button>
            {!isBtc && (
              <button
                type="button"
                disabled={!valid || status === "loading"}
                onClick={() => scanAll(trimmed)}
                className="shrink-0 rounded-lg border border-line bg-bg px-3.5 py-2.5 text-label text-muted transition hover:border-line-strong hover:text-ink disabled:opacity-40"
              >
                {t("scanAll")}
              </button>
            )}
          </div>
          {input && !valid && (
            <p className="mt-1.5 text-xs text-down">{t("invalidAddress")}</p>
          )}

          <div className={s.networks} role="radiogroup" aria-label={t("hold.network")}>
            {NETWORKS.map((c) => (
              <button
                key={c.chainId}
                type="button"
                role="radio"
                aria-checked={effectiveChain === c.chainId}
                onClick={() => setChain(c.chainId)}
                className={cn(
                  "rounded-lg border px-3 py-1 text-label transition",
                  effectiveChain === c.chainId
                    ? "border-line-strong bg-surface-2 font-medium text-ink"
                    : "border-line text-faint hover:text-muted",
                )}
              >
                {c.name}
              </button>
            ))}
          </div>

          <p className={s.privacy}>
            {t("privacy")}
          </p>

        {saved.length > 0 && (
          <div className="mt-4">
            <p className="text-label text-faint">
              {t("saved")}
            </p>
            <ul className="mt-2 flex flex-wrap gap-1">
              {saved.map((a) => (
                <li key={a.address} className="flex items-center gap-0">
                  <button
                    type="button"
                    onClick={() => {
                      setInput(a.address);
                      void lookup(
                        a.address,
                        BTC_RE.test(a.address) ? "btc" : chain === "btc" ? 1 : chain,
                      );
                    }}
                    className="chip hover:border-accent"
                    title={a.address}
                  >
                    {a.label ||
                      `${a.address.slice(0, 6)}…${a.address.slice(-4)}`}
                  </button>
                  <button
                    type="button"
                    aria-label={t("remove")}
                    onClick={() => removeSavedAddress(a.address)}
                    className="px-1 text-faint hover:text-down"
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {saved.filter((s) =>
          effectiveChain === "btc"
            ? BTC_RE.test(s.address)
            : ADDRESS_RE.test(s.address),
        ).length > 1 && (
          <div className="mt-3">
            <button
              type="button"
              disabled={status === "loading"}
              onClick={sumSaved}
              className="border border-line px-3 py-1.5 text-label text-faint transition hover:text-muted disabled:opacity-40"
            >
              {t("sumSaved")}
            </button>
            {agg && agg.network === effectiveChain && (
              <div className="mt-2 border border-line bg-surface p-3">
                <p className="text-label text-faint">
                  {t("sumSavedTitle", { n: agg.n })}
                </p>
                <p className="mt-1 font-mono text-sm text-ink">
                  {agg.n ? formatNumber(agg.native, numLocale, { decimals: 6 }) : "—"}{" "}
                  {agg.symbol}
                  {agg.usd != null && (
                    <span className="ml-2 text-muted">
                      ≈ {usd(agg.usd)}
                    </span>
                  )}
                </p>
                {agg.missingUsd > 0 && <p className="text-sm text-muted">{t("hold.partialUsd", {n:agg.missingUsd})}</p>}
                {agg.errors > 0 && (
                  <p className="mt-1 text-meta text-faint">
                    {t("sumSavedErrors", { n: agg.errors })}
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={() => setShowKey((s) => !s)}
          aria-expanded={showKey}
          className={cn(
            "mt-4 text-xs underline-offset-2 hover:underline",
            byok ? "font-medium text-up" : "text-faint hover:text-muted",
          )}
        >
          {byok ? t("byokActive") : t("yourKey")}
        </button>
        {showKey && (
          <div id="carteira-key" className="mt-2 rounded-lg border border-line bg-bg p-3" data-testid="carteira-key">
            <p className="text-xs text-muted">{t("keyHint")}</p>
            <ol className="mt-2 list-decimal space-y-0.5 pl-5 text-xs text-ink">
              {t("byokSteps").split("|").map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            <a
              href="https://etherscan.io/myapikey"
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-block text-xs font-medium text-accent hover:underline"
            >
              {t("byokGet")}
            </a>
            <input
              value={keyDraft ?? byok}
              onChange={(e) => setKeyDraft(e.target.value)}
              onBlur={(e) => setEtherscanKey(e.target.value.trim())}
              placeholder={t("keyPlaceholder")}
              spellCheck={false}
              autoComplete="off"
              aria-label={t("keyPlaceholder")}
              className="mt-2 w-full rounded-lg border border-line bg-surface px-3 py-2 font-mono text-xs text-ink placeholder:text-faint"
            />
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={saveKeyAndRetry}
                disabled={!(keyDraft ?? byok).trim()}
                className="rounded-md bg-ink px-3 py-1.5 text-xs font-semibold text-bg disabled:opacity-40"
              >
                {lastQuery && lastQuery.chainId !== "btc" ? t("byokSave") : t("byokSaveOnly")}
              </button>
              {byok && (
                <button
                  type="button"
                  onClick={() => {
                    setEtherscanKey("");
                    setKeyDraft(null);
                  }}
                  className="rounded-md border border-line px-3 py-1.5 text-xs text-muted hover:text-down"
                >
                  {t("byokRemove")}
                </button>
              )}
            </div>
          </div>
        )}
      </div>

        <aside className={s.examples}>
          <h2>{t("hold.try")}</h2>
          {DEMO_ADDRESSES.map(d=><button key={d.address} type="button" aria-label={d.label}
            onClick={()=>{setInput(d.address); setChain(d.chainId); void lookup(d.address,d.chainId);}}>
            <svg width="32" height="32" viewBox="0 0 32 32" fill="none" aria-hidden="true">
              {d.chainId === "btc" ? <>
                <circle cx="16" cy="16" r="15" fill="#ec9320" />
                <path d="M12 9h6a3.5 3.5 0 0 1 0 7h-5m0-7v14m-1 0h7a3.5 3.5 0 0 0 0-7h-2M15 7v2m3-2v2m-3 14v2m3-2v2" stroke="white" strokeWidth="2" strokeLinecap="round" transform="rotate(13 16 16)" />
              </> : <>
                <path d="M16 1 6 17l10 5 10-5z" fill="var(--accent)"/>
                <path d="m6 19 10 5 10-5-10 12z" fill="var(--accent)"/>
                <path d="M16 1v21l10-5zm0 23v7l10-12z" fill="#061233" opacity=".42"/>
              </>}
            </svg>
            <span>{d.label}<small>{d.address.slice(0,8)}…{d.address.slice(-6)}</small></span>
            <span aria-hidden="true"><svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M3 10h14m-6-6 6 6-6 6"/></svg></span>
          </button>)}
          <small>{t("hold.demoNote")}</small>
        </aside>
      </div>

      {status === "error" && (
        <p className="mt-4 max-w-3xl rounded-xl border border-line bg-surface p-4 text-sm text-down" role="alert">
          {errorMsg}
        </p>
      )}

      {rateHit && !byok && (
        <section
          className="mt-4 flex max-w-3xl flex-wrap items-center justify-between gap-3 border-l-4 border-[var(--accent)] bg-[var(--accent-dim)] px-4 py-3"
          data-testid="byok-suggest"
        >
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-[1rem] font-semibold text-ink">{t("byokTitle")}</h2>
            <p className="mt-1 text-[0.875rem] leading-relaxed text-ink">{t("byokWhy")}</p>
          </div>
          <button
            type="button"
            onClick={openKeyPanel}
            className="shrink-0 rounded-md bg-[var(--accent)] px-3.5 py-2 text-[0.875rem] font-semibold text-[var(--bg)]"
          >
            {t("byokCta")}
          </button>
        </section>
      )}

      {!view && status === "idle" && <div className={s.guide}>
        {(["balances","activity","export","pro"] as const).map(key=>
          <details key={key}>
            <summary>{t(`hold.${key}Title`)}</summary>
            <p>{t(`hold.${key}Copy`)}</p>
          </details>
        )}
      </div>}
      <div ref={result} className={s.result}>
      {allViews && allViews.length < WALLET_CHAINS.length && <p role="status" className={s.privacy}>
        {t("hold.missingChains",{names:WALLET_CHAINS.filter(c=>!allViews.some(v=>v.chainId===c.chainId)).map(c=>c.name).join(", ")})}
      </p>}

      {allViews && allViews.length > 1 && (
        <div className="mt-6 grid gap-2 sm:grid-cols-3">
          {allViews.map((v) => (
            <button
              key={v.chainId}
              aria-pressed={view?.chainId === v.chainId}
              type="button"
              onClick={() => {
                setView(v);
                setChain(v.chainId);
                void deepen(v.address, v.chainId);
              }}
              className={cn(
                "border p-3 text-left transition",
                view?.chainId === v.chainId
                  ? "border-accent bg-accent-dim"
                  : "border-line bg-surface hover:border-accent/50",
              )}
            >
              <p className="text-label text-faint">{v.chainName}</p>
              <p className="mt-1 font-mono text-sm text-ink">
                {formatNumber(v.nativeBalance, numLocale, { decimals: 4 })}{" "}
                {v.nativeSymbol}
              </p>
              {v.estValueUsd != null && (
                <p className="font-mono text-xs text-muted">
                  ≈ {usd(v.estValueUsd)}
                </p>
              )}
            </button>
          ))}
        </div>
      )}

      {view && (
        <>
          <WalletReport
            view={view}
            deep={deep}
            deepError={deepError}
            explorer={EXPLORER_BY_CHAIN[view.chainId]}
          />

          {view.chainId !== "btc" && <HlWalletPanel state={hl} />}

          {/* ponte para a parte fiscal: a pergunta que surge depois de ver o que se tem */}
          <section className="mt-10 grid gap-4 bg-ink px-5 py-5 text-bg sm:grid-cols-[1fr_auto] sm:items-center sm:px-6" data-testid="tax-bridge">
            <div>
              <h2 className="font-display text-title">{t("taxBridgeTitle")}</h2>
              <p className="mt-1 max-w-2xl text-[0.9375rem] leading-relaxed opacity-90">{t("taxBridgeBody")}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setTab("impostos");
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
              className="justify-self-start rounded-md bg-bg px-4 py-2.5 text-[0.9375rem] font-semibold text-ink sm:justify-self-end"
            >
              {t("taxBridgeCta")}
            </button>
          </section>

          <section className="mt-10 scroll-mt-36 border-t-2 border-ink pt-3" id="wallet-activity" data-testid="wallet-activity">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <h2 className="font-display text-title text-ink">{t("activity")}</h2>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={`${EXPLORER_BY_CHAIN[view.chainId]}/address/${view.address}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-mono text-[0.8125rem] text-accent hover:underline"
                >
                  {view.address.slice(0, 8)}…{view.address.slice(-6)} ↗
                </a>
                <button
                  type="button"
                  onClick={saveCurrent}
                  className="border border-line px-2.5 py-1 font-mono text-[0.8125rem] text-muted hover:text-ink"
                >
                  {t("save")}
                </button>
                <button
                  type="button"
                  onClick={exportCsv}
                  className="border border-line px-2.5 py-1 font-mono text-[0.8125rem] text-muted hover:text-ink"
                >
                  {t("exportCsv")}
                </button>
              </div>
            </div>
            {/* Fluxo de transacções — a timeline real antes da lista. */}
            {view.activity.length >= 2 && (
              <div className="mt-4">
                <TxTimeline view={view} />
              </div>
            )}
            {view.activity.length === 0 ? (
              <p className="mt-3 text-sm text-muted">{t("noActivity")}</p>
            ) : (
              <ul className="mt-3 divide-y divide-line">
                {view.activity.map((a, i) => (
                  <li
                    key={`${a.hash}-${a.kind}-${i}`}
                    className="grid grid-cols-[auto_1fr_auto] items-baseline gap-x-3 py-2.5"
                  >
                    {/* ▲ entra (o saldo sobe) · ▼ sai (o saldo desce) */}
                    <span
                      className={cn(
                        "font-mono text-[0.8125rem]",
                        a.direction === "in"
                          ? "text-up"
                          : a.direction === "out"
                            ? "text-down"
                            : "text-faint",
                      )}
                    >
                      {a.direction === "in" ? "▲" : a.direction === "out" ? "▼" : "⇄"}{" "}
                      {a.direction === "in"
                        ? t("an.dirIn")
                        : a.direction === "out"
                          ? t("an.dirOut")
                          : t("an.dirSelf")}
                    </span>
                    <span className="min-w-0 truncate">
                      <a
                        href={a.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-mono text-[0.875rem] text-accent hover:underline"
                      >
                        {a.counterparty}
                      </a>
                      <span className="ml-2 font-mono text-[0.75rem] text-faint" suppressHydrationWarning>
                        {new Date(a.time).toLocaleString(isPt ? "pt-PT" : "en-GB", {
                          day: "2-digit",
                          month: "2-digit",
                          year: "2-digit",
                          hour: "2-digit",
                          minute: "2-digit",
                          timeZone: "Europe/Lisbon",
                        })}
                      </span>
                      {a.failed && <span className="ml-2 text-[0.8125rem] text-down">· {t("failed")}</span>}
                      {a.pending && <span className="ml-2 text-[0.8125rem] text-[var(--stale)]">· {t("pending")}</span>}
                    </span>
                    <span className="shrink-0 text-right font-mono text-[0.875rem] tabular-nums text-ink">
                      {formatNumber(a.amount, numLocale, { decimals: a.amount >= 1000 ? 0 : 6 })}{" "}
                      <span className="text-muted">{a.symbol.slice(0, 12)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <p className="mt-6 text-xs text-faint">
            {t("poweredBy")}{" "}
            <a
              href={view.chainId === "btc" ? "https://mempool.space" : "https://etherscan.io"}
              target="_blank"
              rel="noopener noreferrer"
              className="text-accent hover:underline"
            >
              {view.chainId === "btc" ? "mempool.space" : "Etherscan"}
            </a>
            {" · CoinGecko · "}
            {t("disclaimer")}
          </p>
        </>
      )}
      </div>
      </>
      )}
    </div>
  );
}
