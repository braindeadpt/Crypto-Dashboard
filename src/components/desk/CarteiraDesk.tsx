"use client";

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
import { TxTimeline, WalletDonut } from "@/components/carteira/WalletViz";
import { DataAge } from "@/components/explain/DataAge";
import { downloadBlob } from "@/lib/local/store";
import { cn, formatNumber, formatUsd } from "@/lib/format";
import { useLocale, useTranslations } from "next-intl";
import { useState, useSyncExternalStore } from "react";

const ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/;
const BTC_RE =
  /^(bc1[a-z0-9]{11,71}|tb1[a-z0-9]{11,71}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})$/i;
const NETWORKS: { chainId: WalletChainId; name: string }[] = [
  ...WALLET_CHAINS,
  { chainId: "btc", name: "Bitcoin" },
];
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
  const numLocale = locale === "pt" ? ("pt" as const) : ("en" as const);
  const [input, setInput] = useState("");
  const [chain, setChain] = useState<WalletChainId>(1);
  const [view, setView] = useState<WalletView | null>(null);
  const [allViews, setAllViews] = useState<WalletView[] | null>(null);
  const [agg, setAgg] = useState<{
    n: number;
    native: number;
    symbol: string;
    usd: number | null;
    errors: number;
  } | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  const [errorMsg, setErrorMsg] = useState("");
  const [showKey, setShowKey] = useState(false);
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
    isBtc && chain !== "btc" ? "btc" : chain;
  const valid =
    effectiveChain === "btc" ? isBtc : ADDRESS_RE.test(trimmed);

  async function fetchOne(
    address: string,
    chainId: WalletChainId,
  ): Promise<WalletView> {
    const res = await fetch(
      `/api/wallet?address=${encodeURIComponent(address)}&chain=${chainId}`,
      {
        headers: byok ? { "x-etherscan-key": byok } : undefined,
        cache: "no-store",
      },
    );
    const json = await res.json();
    if (!res.ok) throw new Error(json.error ?? "error");
    return json as WalletView;
  }

  async function lookup(address: string, chainId: WalletChainId) {
    setStatus("loading");
    setErrorMsg("");
    setView(null);
    try {
      setView(await fetchOne(address, chainId));
      setStatus("idle");
    } catch (e) {
      setStatus("error");
      setErrorMsg(e instanceof Error ? e.message : "error");
    }
  }

  async function scanAll(address: string) {
    setStatus("loading");
    setErrorMsg("");
    setView(null);
    setAllViews(null);
    const results = await Promise.allSettled(
      WALLET_CHAINS.map((c) => fetchOne(address, c.chainId)),
    );
    const ok = results
      .filter((r): r is PromiseFulfilledResult<WalletView> => r.status === "fulfilled")
      .map((r) => r.value);
    if (!ok.length) {
      setStatus("error");
      setErrorMsg("Etherscan unavailable");
      return;
    }
    setAllViews(ok);
    setView(ok[0]);
    setChain(ok[0].chainId);
    setStatus("idle");
  }

  /** Sum every saved address that matches the selected network's format. */
  async function sumSaved() {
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
    let native = 0;
    let usd = 0;
    let anyUsd = false;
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
      }
    }
    setAgg({ n, native, symbol, usd: anyUsd ? usd : null, errors });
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
      label: "Bitcoin (BTC público)",
      address: "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa",
      chainId: "btc",
    },
  ];
  const isPt = locale === "pt";

  return (
    <div className="obs-shell section-pad pb-16 pt-6 enter">
      <header className="max-w-3xl">
        <h1 className="font-display text-display text-ink">{t("title")}</h1>
        <p className="mt-2 text-body text-muted">{t("subtitle")}</p>
      </header>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="rounded-xl border border-line bg-surface p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-label text-muted">
              {t("addressLabel")}{" "}
              {/* .text-label força maiúsculas: "0x" não pode virar "0X" */}
              <span style={{ textTransform: "none" }}>(0x… / bc1…)</span>
            </label>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[0.6875rem] text-faint">
                {isPt ? "Experimentar:" : "Try:"}
              </span>
              {DEMO_ADDRESSES.map((d) => (
                <button
                  key={d.address}
                  type="button"
                  onClick={() => {
                    setInput(d.address);
                    setChain(d.chainId);
                    void lookup(d.address, d.chainId);
                  }}
                  className="rounded-md border border-line bg-bg px-2 py-0.5 font-mono text-[0.6875rem] text-muted transition hover:border-line-strong hover:text-ink"
                >
                  {d.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
            <input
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

          <div className="mt-3.5 flex flex-wrap gap-1.5" role="radiogroup">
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

          <p className="mt-4 rounded-lg border border-line bg-bg px-3 py-2.5 text-[0.75rem] text-muted">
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
                        BTC_RE.test(a.address) ? "btc" : chain,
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
            {agg && (
              <div className="mt-2 border border-line bg-surface p-3">
                <p className="text-label text-faint">
                  {t("sumSavedTitle", { n: agg.n })}
                </p>
                <p className="mt-1 font-mono text-sm text-ink">
                  {formatNumber(agg.native, numLocale, { decimals: 6 })}{" "}
                  {agg.symbol}
                  {agg.usd != null && (
                    <span className="ml-2 text-muted">
                      ≈ {formatUsd(agg.usd)}
                    </span>
                  )}
                </p>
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
          className="mt-4 text-xs text-faint underline-offset-2 hover:text-muted hover:underline"
        >
          {t("yourKey")}
        </button>
        {showKey && (
          <div className="mt-2 rounded-lg border border-line bg-bg p-3">
            <p className="text-xs text-muted">{t("keyHint")}</p>
            <input
              defaultValue={byok}
              onBlur={(e) => setEtherscanKey(e.target.value.trim())}
              placeholder={t("keyPlaceholder")}
              spellCheck={false}
              autoComplete="off"
              className="mt-2 w-full rounded-lg border border-line bg-surface px-3 py-2 font-mono text-xs text-ink placeholder:text-faint"
            />
          </div>
        )}
      </div>

      {/* Painel lateral CLAREZA Pro (em desenvolvimento) */}
      <aside className="flex flex-col justify-between rounded-xl border border-line bg-surface p-5">
        <div>
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-[1rem] font-semibold text-ink">
              CLAREZA Pro
            </h2>
            <span className="rounded-full border border-line bg-bg px-2.5 py-0.5 font-mono text-[0.625rem] text-muted">
              {isPt ? "Em desenvolvimento" : "In development"}
            </span>
          </div>
          <p className="mt-2 text-[0.8125rem] leading-relaxed text-muted">
            {isPt
              ? "Análise avançada de portefólio read-only sem nunca pedir chaves privadas, preparada para investidores e contabilistas em Portugal."
              : "Advanced read-only portfolio analytics without ever requesting private keys, tailored for investors and accountants."}
          </p>
          <ul className="mt-4 space-y-2 text-[0.78rem] text-muted">
            <li className="flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-up" aria-hidden="true" />
              {isPt ? "Multi-carteira unificada (40+ redes via Bitquery)" : "Unified multi-wallet (40+ chains via Bitquery)"}
            </li>
            <li className="flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-up" aria-hidden="true" />
              {isPt ? "PnL histórico, custo médio e exposição por protocolo DeFi" : "Historical PnL, cost basis and DeFi exposure"}
            </li>
            <li className="flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-up" aria-hidden="true" />
              {isPt ? "Alertas de aprovações de risco e movimentos de carteira" : "Risky approval and wallet movement alerts"}
            </li>
            <li className="flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-up" aria-hidden="true" />
              {isPt ? "Exportação CSV estruturada de apoio ao TOC (IRS)" : "Structured CSV export for Portuguese tax prep"}
            </li>
          </ul>
        </div>
        <p className="mt-5 border-t border-line pt-3 font-mono text-[0.6875rem] text-faint">
          {isPt
            ? "100 % só de leitura · verificação gratuita já activa à esquerda"
            : "100% read-only · free lookup active on the left"}
        </p>
      </aside>
      </div>

      {status === "error" && (
        <p className="mt-4 max-w-3xl rounded-xl border border-line bg-surface p-4 text-sm text-down">
          {errorMsg === "no api key" ? t("noKey") : errorMsg}
        </p>
      )}

      {/* Estado inicial rico: explica exactamente o que o utilizador vai obter (sem vazio preto) */}
      {!view && status !== "loading" && (
        <section className="mt-6 grid gap-4 md:grid-cols-3">
          <div className="rounded-xl border border-line bg-surface p-5">
            <span className="font-mono text-[0.68rem] text-up">01 · SALDOS &amp; REDES</span>
            <h2 className="mt-1.5 font-display text-[1rem] font-semibold text-ink">
              {isPt ? "Visão multi-rede em segundos" : "Multi-chain overview in seconds"}
            </h2>
            <p className="mt-1.5 text-[0.8rem] leading-relaxed text-muted">
              {isPt
                ? "Cola um endereço público (0x… ou bc1…) e consulta saldo nativo, estimativa em USD e tokens ERC-20 em Ethereum, Base, Arbitrum e Bitcoin — sem nunca ligar carteira nem assinar nada."
                : "Paste any public address (0x… or bc1…) to inspect native balance, USD value and ERC-20 tokens across Ethereum, Base, Arbitrum and Bitcoin — zero wallet connect required."}
            </p>
          </div>
          <div className="rounded-xl border border-line bg-surface p-5">
            <span className="font-mono text-[0.68rem] text-up">02 · ACTIVIDADE ON-CHAIN</span>
            <h2 className="mt-1.5 font-display text-[1rem] font-semibold text-ink">
              {isPt ? "Histórico e fluxos verificáveis" : "Verifiable activity & flows"}
            </h2>
            <p className="mt-1.5 text-[0.8rem] leading-relaxed text-muted">
              {isPt
                ? "Vê as transacções recentes com direcção (entrada/saída), contraparte, gráfico temporal de movimentos e ligação directa ao Etherscan ou mempool.space."
                : "Inspect recent transactions with inflow/outflow direction, counterparties, activity timeline and direct links to Etherscan or mempool.space."}
            </p>
          </div>
          <div className="rounded-xl border border-line bg-surface p-5">
            <span className="font-mono text-[0.68rem] text-up">03 · EXPORTAÇÃO FISCAL</span>
            <h2 className="mt-1.5 font-display text-[1rem] font-semibold text-ink">
              {isPt ? "CSV pronto para o teu TOC" : "CSV ready for your accountant"}
            </h2>
            <p className="mt-1.5 text-[0.8rem] leading-relaxed text-muted">
              {isPt
                ? "Guarda endereços localmente no navegador para somar saldos de várias carteiras e descarrega um CSV limpo com datas, montantes e hashes para preparar o IRS em Portugal."
                : "Save addresses locally in your browser to aggregate multiple wallets and export a clean CSV with dates, amounts and hashes."}
            </p>
          </div>
        </section>
      )}

      {allViews && allViews.length > 1 && (
        <div className="mt-6 grid max-w-5xl gap-2 sm:grid-cols-3">
          {allViews.map((v) => (
            <button
              key={v.chainId}
              type="button"
              onClick={() => {
                setView(v);
                setChain(v.chainId);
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
                  ≈ {formatUsd(v.estValueUsd)}
                </p>
              )}
            </button>
          ))}
        </div>
      )}

      {view && (
        <div className="mt-6 grid max-w-5xl gap-4 md:grid-cols-2">
          <section className="border border-line bg-surface p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-label text-faint">
                {t("balance")} · {view.chainName}
              </h2>
              <a
                href={`${EXPLORER_BY_CHAIN[view.chainId]}/address/${view.address}`}
                target="_blank"
                rel="noopener noreferrer"
                className="font-mono text-xs text-accent hover:underline"
              >
                {view.address.slice(0, 8)}…{view.address.slice(-6)} ↗
              </a>
            </div>
            <p className="mt-2 font-mono text-2xl text-ink">
              {formatNumber(view.nativeBalance, numLocale, { decimals: 6 })}{" "}
              <span className="text-muted">{view.nativeSymbol}</span>
            </p>
            {view.nativeUsd != null && (
              <p className="mt-1 font-mono text-sm text-muted">
                ≈ {formatUsd(view.nativeUsd)}
              </p>
            )}
            <DataAge
              at={view.updatedAt}
              warnAfterMs={5 * 60_000}
              className="mt-1 block font-mono text-[0.62rem]"
            />
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={saveCurrent}
                className="border border-line px-2.5 py-1 text-label text-faint hover:text-muted"
              >
                {t("save")}
              </button>
              <button
                type="button"
                onClick={exportCsv}
                className="border border-line px-2.5 py-1 text-label text-faint hover:text-muted"
              >
                {t("exportCsv")}
              </button>
            </div>
          </section>

          {/* Composição — donut animado das posições com preço real. */}
          <section className="border border-line bg-surface p-5 md:col-span-2">
            <h2 className="text-label text-faint">{t("composition")}</h2>
            <div className="mt-3">
              <WalletDonut view={view} />
            </div>
          </section>

          <section className="border border-line bg-surface p-5">
            <h2 className="text-label text-faint">
              {t("tokens")}
            </h2>
            {view.tokens.length === 0 ? (
              <p className="mt-3 text-sm text-muted">
                {view.chainId === "btc" ? t("tokensBtc") : t("noTokens")}
              </p>
            ) : (
              <ul className="mt-3 space-y-1.5">
                {view.tokens.map((tok) => (
                  <li
                    key={tok.contract}
                    className="flex items-baseline justify-between gap-2 text-sm"
                  >
                    <span className="font-medium text-ink">{tok.symbol}</span>
                    <span className="font-mono text-muted">
                      {tok.balanceEst > 0 && tok.balanceEst < 0.0001
                        ? `<${formatNumber(0.0001, numLocale, { decimals: 4 })}`
                        : formatNumber(tok.balanceEst, numLocale, {
                            decimals: 4,
                          })}
                      {tok.usdValue != null && tok.usdValue >= 0.01 && (
                        <span className="ml-2 text-faint">
                          ≈ {formatUsd(tok.usdValue)}
                        </span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {view.estValueUsd != null && (
              <p className="mt-3 border-t border-line pt-2 font-mono text-sm text-ink">
                {t("estValue")} ≈ {formatUsd(view.estValueUsd)}
              </p>
            )}
            <p className="mt-3 font-mono text-xs text-faint">
              {t("tokensHint", { n: view.tokenScan.rows })}
            </p>
          </section>

          <section className="border border-line bg-surface p-5 md:col-span-2">
            <h2 className="text-label text-faint">
              {t("activity")}
            </h2>
            {/* Fluxo de transacções — a timeline real antes da lista. */}
            {view.activity.length >= 2 && (
              <div className="mt-3">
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
                    className="flex items-baseline justify-between gap-3 py-2 text-sm"
                  >
                    <span className="min-w-0">
                      <span
                        className={cn(
                          "font-mono text-xs",
                          a.direction === "in"
                            ? "text-up"
                            : a.direction === "out"
                              ? "text-down"
                              : "text-faint",
                        )}
                      >
                        {a.direction === "in"
                          ? "▼"
                          : a.direction === "out"
                            ? "▲"
                            : "⇄"}
                      </span>{" "}
                      <a
                        href={a.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-accent hover:underline"
                      >
                        {a.counterparty}
                      </a>{" "}
                      <span className="text-faint">
                        {a.failed ? `· ${t("failed")}` : ""}
                        {a.pending ? `· ${t("pending")}` : ""}
                      </span>
                    </span>
                    <span className="shrink-0 font-mono text-muted">
                      {formatNumber(a.amount, numLocale, { decimals: 6 })}{" "}
                      {a.symbol}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <p className="text-xs text-faint md:col-span-2">
            {t("poweredBy")}{" "}
            <a
              href="https://etherscan.io"
              target="_blank"
              rel="noopener noreferrer"
              className="text-accent hover:underline"
            >
              Etherscan
            </a>
            {" · "}
            {t("disclaimer")}
          </p>
        </div>
      )}
    </div>
  );
}
