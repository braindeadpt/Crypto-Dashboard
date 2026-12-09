/**
 * Etherscan API V2 — server-side read-only wallet view (VISION §10, Fase 1).
 *
 * Privacy discipline: address data is fetched on demand and NEVER persisted —
 * no cachedFetch, no disk. The key is `ETHERSCAN_API_KEY` (env) or the user's
 * own key passed per-request via BYOK header (stored only in their browser).
 * Server-only: pulls CoinGecko pricing (cached) — do not import from client
 * components; shared types live in `etherscan.ts`.
 *
 * Dois níveis:
 * - "basic": saldo + últimas 25 transacções + tokens estimados (o "Ver nas 3 redes").
 * - "full": a análise completa — até 1000 transacções e 1000 transferências,
 *   primeira transacção de sempre, tipo de conta, saldos reais por token,
 *   taxas pagas, contrapartes, padrão horário e autorizações de gasto activas
 *   (lidas no contrato, não adivinhadas).
 */

import { createHash } from "node:crypto";
import {
  fetchTokenPricesUsd,
  fetchUsdPrices,
} from "@/lib/data/coingecko";
import { http } from "@/lib/data/sources";
import {
  WALLET_CHAINS,
  type EvmChainId,
  type WalletActivityItem,
  type WalletAnalysis,
  type WalletApproval,
  type WalletMove,
  type WalletTokenBalance,
  type WalletView,
} from "@/lib/data/etherscan";
import {
  buildMonths,
  buildWeekHour,
  classifyAction,
  evmAccountKind,
  functionBase,
  isSuspectToken,
  knownLabel,
  parseUint256,
  topCounterparties,
  type CounterEvent,
  type FlowEvent,
} from "@/lib/wallet/analysis";

const API = `${http("etherscan")}/v2/api`;
const ACTIVITY_LIMIT = 25;
const BASIC_TOKEN_SCAN = 500;
const FULL_SCAN = 1000;
const MAX_EXACT_BALANCES = 5;
const MAX_ALLOWANCE_CHECKS = 8;
const APPROVAL_TOPIC = "0x8c5be1e5ebec7d5bd14f71427d1e84f3dd0314c0f7b2291e5b200ac8c7c3b925";

interface EtherscanRow {
  [k: string]: string;
}

interface EtherscanResponse {
  status?: string;
  message?: string;
  result: string | EtherscanRow[] | null;
  error?: { message?: string };
}

/* ------------------------------------------------------------------ */
/* Limitador: a chave gratuita aguenta ~3 chamadas/s (medido: 4/s falha) */
/* ------------------------------------------------------------------ */

const GAP_MS = 360;
/**
 * Uma fila por chave: o limite é da chave, não do servidor. Quem traz a sua
 * própria chave (BYOK) não espera atrás dos pedidos feitos com a chave
 * partilhada. A chave nunca fica guardada: a fila usa só um resumo SHA-256.
 */
const nextSlot = new Map<string, number>();
function laneOf(apiKey: string): string {
  return createHash("sha256").update(apiKey).digest("hex").slice(0, 16);
}
async function slot(apiKey: string): Promise<void> {
  const lane = laneOf(apiKey);
  const now = Date.now();
  const at = Math.max(now, nextSlot.get(lane) ?? 0);
  nextSlot.set(lane, at + GAP_MS);
  // limpeza: filas paradas há mais de um minuto saem do mapa
  if (nextSlot.size > 200) {
    for (const [k, v] of nextSlot) if (v < now - 60_000) nextSlot.delete(k);
  }
  if (at > now) await new Promise((r) => setTimeout(r, at - now));
}

/** Erro com código estável para a interface traduzir. */
export class WalletSourceError extends Error {
  constructor(
    public code: "chain-paid" | "rate" | "upstream",
    message: string,
  ) {
    super(message);
  }
}

async function raw(chainId: number, params: Record<string, string>, apiKey: string): Promise<EtherscanResponse> {
  const qs = new URLSearchParams({ chainid: String(chainId), apikey: apiKey, ...params });
  for (let attempt = 0; attempt < 3; attempt++) {
    await slot(apiKey);
    const res = await fetch(`${API}?${qs}`, { cache: "no-store" });
    if (!res.ok) throw new WalletSourceError("upstream", `Etherscan HTTP ${res.status}`);
    const json = (await res.json()) as EtherscanResponse;
    const text = typeof json.result === "string" ? json.result : (json.message ?? "");
    if (/free api access is not supported/i.test(text)) {
      throw new WalletSourceError("chain-paid", text);
    }
    if (/rate limit/i.test(text)) {
      // nunca devolver o erro como lista vazia: tenta outra vez e, se persistir, falha às claras
      await new Promise((r) => setTimeout(r, 1100 * (attempt + 1)));
      continue;
    }
    return json;
  }
  throw new WalletSourceError("rate", "Etherscan rate limit");
}

/** module=account — lista ou valor; "No transactions found" é vazio, não erro. */
async function call(
  chainId: number,
  action: string,
  address: string,
  apiKey: string,
  extra: Record<string, string> = {},
): Promise<string | EtherscanRow[]> {
  const json = await raw(chainId, { module: "account", action, address, sort: "desc", ...extra }, apiKey);
  if (json.status !== "1") {
    if (typeof json.result === "string" && !/no transactions found|no records found/i.test(json.result) && json.message === "NOTOK") {
      throw new WalletSourceError("upstream", `Etherscan: ${json.result}`);
    }
    return [];
  }
  return json.result ?? [];
}

/** module=proxy — JSON-RPC; devolve o hex ou null. */
async function rpc(chainId: number, action: string, apiKey: string, extra: Record<string, string>): Promise<string | null> {
  try {
    const json = await raw(chainId, { module: "proxy", action, tag: "latest", ...extra }, apiKey);
    return typeof json.result === "string" && json.result.startsWith("0x") ? json.result : null;
  } catch (e) {
    if (e instanceof WalletSourceError && e.code === "chain-paid") throw e;
    return null;
  }
}

/** module=logs — Approval(owner = endereço) em páginas de 1000. */
async function approvalLogs(chainId: number, address: string, apiKey: string, pages: number) {
  const topic1 = `0x${address.toLowerCase().slice(2).padStart(64, "0")}`;
  const rows: EtherscanRow[] = [];
  let capped = false;
  for (let page = 1; page <= pages; page++) {
    const json = await raw(
      chainId,
      {
        module: "logs",
        action: "getLogs",
        fromBlock: "0",
        toBlock: "latest",
        topic0: APPROVAL_TOPIC,
        topic1,
        topic0_1_opr: "and",
        page: String(page),
        offset: "1000",
      },
      apiKey,
    );
    if (!Array.isArray(json.result)) {
      if (/no records found/i.test(String(json.result ?? json.message))) break;
      throw new WalletSourceError("upstream", String(json.result ?? json.message));
    }
    const list = json.result;
    rows.push(...list);
    if (list.length < 1000) {
      capped = false;
      break;
    }
    capped = true;
  }
  return { rows, capped };
}

function fmtUnits(raw: string, decimals: number): number {
  return Number(raw) / 10 ** decimals;
}

function shortAddr(a: string): string {
  return a && a.length > 12 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a;
}

const pad32 = (a: string) => a.toLowerCase().replace(/^0x/, "").padStart(64, "0");

/** Native + tokens + actividade; com depth "full" junta a análise completa. Nunca persiste. */
export async function fetchWalletView(
  address: string,
  chainId: EvmChainId,
  apiKey: string,
  depth: "basic" | "full" = "basic",
): Promise<WalletView> {
  const chain = WALLET_CHAINS.find((c) => c.chainId === chainId);
  if (!chain) throw new Error("unsupported chain");
  const lower = address.toLowerCase();
  const full = depth === "full";
  const scan = full ? FULL_SCAN : BASIC_TOKEN_SCAN;

  const [balanceResult, normalTxs, tokenTxs, firstTx, nonceHex, code, approvals] = await Promise.all([
    call(chainId, "balance", address, apiKey, { tag: "latest" }),
    call(chainId, "txlist", address, apiKey, { page: "1", offset: String(full ? FULL_SCAN : ACTIVITY_LIMIT) }),
    call(chainId, "tokentx", address, apiKey, { page: "1", offset: String(scan) }),
    full ? call(chainId, "txlist", address, apiKey, { page: "1", offset: "1", sort: "asc" }) : Promise.resolve([]),
    full ? rpc(chainId, "eth_getTransactionCount", apiKey, { address }) : Promise.resolve(null),
    full ? rpc(chainId, "eth_getCode", apiKey, { address }) : Promise.resolve(null),
    full
      ? approvalLogs(chainId, address, apiKey, 2).catch((e) => {
          if (e instanceof WalletSourceError && e.code === "chain-paid") throw e;
          return null;
        })
      : Promise.resolve(null),
  ]);

  const nativeBalance = typeof balanceResult === "string" ? fmtUnits(balanceResult, 18) : 0;
  const normalRows = Array.isArray(normalTxs) ? normalTxs : [];
  const tokenRows = Array.isArray(tokenTxs) ? tokenTxs : [];

  // Tokens: estimativa a partir das transferências lidas.
  const tokenMap = new Map<string, WalletTokenBalance & { decimals: number }>();
  for (const row of tokenRows) {
    const contract = row.contractAddress?.toLowerCase() ?? "";
    if (!contract) continue;
    const decimals = Number(row.tokenDecimal) || 18;
    const amount = fmtUnits(row.value ?? "0", decimals);
    const dir = row.to?.toLowerCase() === lower ? (row.from?.toLowerCase() === lower ? 0 : 1) : -1;
    const cur = tokenMap.get(contract) ?? {
      contract,
      symbol: row.tokenSymbol || "?",
      name: row.tokenName || contract,
      balanceEst: 0,
      txCount: 0,
      usdPrice: null,
      usdValue: null,
      decimals,
    };
    cur.balanceEst += amount * dir;
    cur.txCount += 1;
    tokenMap.set(contract, cur);
  }
  const touched = [...tokenMap.values()].sort((a, b) => b.txCount - a.txCount);
  const candidates = (full ? touched.filter((t) => t.balanceEst > 0 || t.txCount >= 2) : touched.filter((t) => t.balanceEst > 0)).slice(0, full ? 40 : 15);

  // USD — CoinGecko por contrato. Sem preço fica sem preço, nunca zero.
  const [nativePrices, tokenPrices] = await Promise.all([
    fetchUsdPrices([chain.cgNativeId]),
    fetchTokenPricesUsd(chain.cgPlatform, candidates.map((t) => t.contract)),
  ]);
  const nativeUsdPrice = nativePrices[chain.cgNativeId] ?? null;
  const nativeUsd = nativeUsdPrice != null ? nativeBalance * nativeUsdPrice : null;

  // Modo full: saldo real (tokenbalance) para os tokens com preço — os que contam para o valor.
  if (full) {
    const priced = candidates.filter((t) => tokenPrices[t.contract] != null).slice(0, MAX_EXACT_BALANCES);
    const exact = await Promise.all(
      priced.map((t) =>
        call(chainId, "tokenbalance", address, apiKey, { contractaddress: t.contract, tag: "latest" })
          .then((r) => (typeof r === "string" ? fmtUnits(r, t.decimals) : null))
          .catch(() => null),
      ),
    );
    priced.forEach((t, i) => {
      if (exact[i] != null) {
        t.balanceEst = exact[i]!;
        t.balanceExact = true;
      }
    });
  }

  let tokenUsdSum = 0;
  for (const t of candidates) {
    const p = tokenPrices[t.contract];
    if (p != null && t.balanceEst > 0) {
      t.usdPrice = p;
      t.usdValue = t.balanceEst * p;
      tokenUsdSum += t.usdValue;
    } else if (p == null) {
      t.suspect = isSuspectToken(t.name, t.symbol);
    }
  }
  const tokens: WalletTokenBalance[] = candidates
    .filter((t) => t.balanceEst > 0)
    .sort((a, b) => (b.usdValue ?? -1) - (a.usdValue ?? -1) || Number(!!a.suspect) - Number(!!b.suspect) || b.txCount - a.txCount)
    .slice(0, full ? 25 : 15)
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    .map(({ decimals, ...rest }) => rest);
  const estValueUsd = nativeUsd != null || tokenUsdSum > 0 ? (nativeUsd ?? 0) + tokenUsdSum : null;

  // Actividade (lista curta, igual nos dois níveis)
  const activity: WalletActivityItem[] = [];
  for (const row of normalRows.slice(0, ACTIVITY_LIMIT)) {
    const from = row.from?.toLowerCase() ?? "";
    const to = row.to?.toLowerCase() ?? "";
    activity.push({
      hash: row.hash,
      time: new Date(Number(row.timeStamp) * 1000).toISOString(),
      kind: "native",
      direction: from === lower && to === lower ? "self" : to === lower ? "in" : "out",
      amount: fmtUnits(row.value ?? "0", 18),
      symbol: chain.native,
      counterparty: shortAddr(to === lower ? row.from : row.to || "—"),
      failed: row.isError === "1",
      url: `${chain.explorer}/tx/${row.hash}`,
    });
  }
  for (const row of tokenRows.slice(0, ACTIVITY_LIMIT * 2)) {
    const from = row.from?.toLowerCase() ?? "";
    const to = row.to?.toLowerCase() ?? "";
    activity.push({
      hash: row.hash,
      time: new Date(Number(row.timeStamp) * 1000).toISOString(),
      kind: "token",
      direction: from === lower && to === lower ? "self" : to === lower ? "in" : "out",
      amount: fmtUnits(row.value ?? "0", Number(row.tokenDecimal) || 18),
      symbol: row.tokenSymbol || "?",
      counterparty: shortAddr(to === lower ? row.from : row.to),
      failed: false,
      url: `${chain.explorer}/tx/${row.hash}`,
    });
  }
  activity.sort((a, b) => b.time.localeCompare(a.time));

  const view: WalletView = {
    address,
    chainId,
    chainName: chain.name,
    nativeSymbol: chain.native,
    nativeBalance,
    nativeUsd,
    estValueUsd,
    tokens,
    activity: activity.slice(0, ACTIVITY_LIMIT),
    tokenScan: { rows: tokenRows.length, capped: tokenRows.length >= scan },
    updatedAt: new Date().toISOString(),
  };
  if (!full) return view;

  /* ---------------------------- análise ---------------------------- */

  const dirOf = (from: string, to: string): "in" | "out" | "self" =>
    from === lower && to === lower ? "self" : to === lower ? "in" : "out";
  const tokenPriceOf = (contract: string) => tokenPrices[contract.toLowerCase()] ?? null;

  const flow: FlowEvent[] = [];
  const counter: CounterEvent[] = [];
  const times: number[] = [];
  const seenHash = new Set<string>();
  const actionCount = new Map<string, { n: number; names: Map<string, number> }>();
  let feeWei = 0;
  let feeTxs = 0;
  let failed = 0;
  const moves: WalletMove[] = [];

  for (const row of normalRows) {
    const t = Number(row.timeStamp);
    const from = row.from?.toLowerCase() ?? "";
    const to = row.to?.toLowerCase() ?? "";
    const dir = dirOf(from, to);
    const value = fmtUnits(row.value ?? "0", 18);
    flow.push({ t, dir, native: value });
    counter.push({ other: dir === "in" ? row.from : row.to || row.contractAddress, dir, native: value, t });
    if (!seenHash.has(row.hash)) {
      seenHash.add(row.hash);
      times.push(t);
    }
    if (from === lower) {
      feeTxs += 1;
      feeWei += Number(row.gasUsed || 0) * Number(row.gasPrice || 0);
      if (row.isError === "1") failed += 1;
      const kind = classifyAction(row, chainId);
      const cur = actionCount.get(kind) ?? { n: 0, names: new Map() };
      cur.n += 1;
      const fn = functionBase(row.functionName) || (kind === "send" ? "" : row.methodId);
      if (fn) cur.names.set(fn, (cur.names.get(fn) ?? 0) + 1);
      actionCount.set(kind, cur);
    }
    if (value > 0 && row.isError !== "1") {
      moves.push({
        hash: row.hash,
        time: new Date(t * 1000).toISOString(),
        direction: dir,
        amount: value,
        symbol: chain.native,
        usd: nativeUsdPrice != null ? value * nativeUsdPrice : null,
        counterparty: shortAddr(dir === "in" ? row.from : row.to),
        url: `${chain.explorer}/tx/${row.hash}`,
      });
    }
  }
  for (const row of tokenRows) {
    const t = Number(row.timeStamp);
    const dir = dirOf(row.from?.toLowerCase() ?? "", row.to?.toLowerCase() ?? "");
    counter.push({ other: dir === "in" ? row.from : row.to, dir, native: 0, t });
    if (!seenHash.has(row.hash)) {
      seenHash.add(row.hash);
      times.push(t);
      // transferências recebidas sem transacção própria contam como entrada no mês
      flow.push({ t, dir, native: 0 });
    }
    const p = tokenPriceOf(row.contractAddress ?? "");
    if (p != null) {
      const amount = fmtUnits(row.value ?? "0", Number(row.tokenDecimal) || 18);
      moves.push({
        hash: row.hash,
        time: new Date(t * 1000).toISOString(),
        direction: dir,
        amount,
        symbol: row.tokenSymbol || "?",
        usd: amount * p,
        counterparty: shortAddr(dir === "in" ? row.from : row.to),
        url: `${chain.explorer}/tx/${row.hash}`,
      });
    }
  }

  // Autorizações: último evento por (token, gastador); confirmação no contrato com allowance().
  let approvalsOut: WalletAnalysis["approvals"] = null;
  if (approvals) {
    const latest = new Map<string, EtherscanRow>();
    for (const log of approvals.rows) {
      const topics = log.topics as unknown as string[];
      if (!Array.isArray(topics) || topics.length !== 3) continue; // 4 tópicos = NFT (ERC-721)
      const spender = `0x${topics[2].slice(26)}`.toLowerCase();
      latest.set(`${log.address.toLowerCase()}:${spender}`, log);
    }
    // primeiro as autorizações sobre tokens com valor (o risco real), depois as mais recentes
    const open = [...latest.values()].filter((l) => !parseUint256(l.data, 0).zero);
    const valued = (l: EtherscanRow) => (tokenPrices[l.address.toLowerCase()] != null ? 1 : 0);
    const live = open
      .sort((a, b) => valued(b) - valued(a) || Number(b.timeStamp) - Number(a.timeStamp))
      .slice(0, MAX_ALLOWANCE_CHECKS);
    const items = await Promise.all(
      live.map(async (log): Promise<WalletApproval | null> => {
        const token = log.address.toLowerCase();
        const spender = `0x${(log.topics as unknown as string[])[2].slice(26)}`.toLowerCase();
        const known = tokenMap.get(token);
        // uma chamada por autorização: allowance(dono, gastador) — o estado de hoje, não o do evento
        const allowHex = await rpc(chainId, "eth_call", apiKey, {
          to: token,
          data: `0xdd62ed3e${pad32(lower)}${pad32(spender)}`,
        });
        const decimals = known?.decimals ?? null;
        const now = allowHex ? parseUint256(allowHex, decimals ?? 18) : null;
        if (now?.zero) return null; // já foi revogada ou gasta
        const v = now ?? parseUint256(log.data, decimals ?? 18);
        const t = Number(log.timeStamp);
        return {
          token,
          tokenSymbol: known?.symbol ?? shortAddr(token),
          spender,
          spenderLabel: knownLabel(spender, chainId)?.name ?? null,
          // sem casas decimais conhecidas não há número honesto para mostrar
          allowance: now == null || v.unlimited || decimals == null ? null : v.value,
          unlimited: v.unlimited,
          setAt: new Date(t * 1000).toISOString(),
          hash: log.transactionHash,
          url: `${chain.explorer}/tx/${log.transactionHash}`,
        };
      }),
    );
    approvalsOut = {
      items: items.filter((x): x is WalletApproval => x != null),
      checked: live.length,
      total: open.length,
      capped: approvals.capped,
    };
  }

  // cada lista (transacções, transferências) cortada nas 1000 cobre uma janela diferente:
  // a cobertura completa começa na mais recente das duas pontas cortadas
  const oldestOf = (rows: EtherscanRow[]) => (rows.length ? Number(rows[rows.length - 1].timeStamp) : null);
  const cuts = [
    normalRows.length >= FULL_SCAN ? oldestOf(normalRows) : null,
    tokenRows.length >= FULL_SCAN ? oldestOf(tokenRows) : null,
  ].filter((x): x is number => x != null);
  const coverFrom = cuts.length ? Math.max(...cuts) : null;
  const firstRow = Array.isArray(firstTx) ? firstTx[0] : undefined;
  const sampleTimes = times.length ? times : [];
  const minT = sampleTimes.length ? Math.min(...sampleTimes) : null;
  const maxT = sampleTimes.length ? Math.max(...sampleTimes) : null;
  const firstExact = firstRow ? Number(firstRow.timeStamp) : null;
  const firstSeen =
    firstExact != null && minT != null ? Math.min(firstExact, minT) : (firstExact ?? minT);

  const largest = moves
    .filter((m) => m.usd != null && m.usd > 0)
    .sort((a, b) => (b.usd ?? 0) - (a.usd ?? 0))
    .slice(0, 6);

  view.analysis = {
    kind: evmAccountKind(code),
    sample: {
      txs: normalRows.length,
      transfers: tokenRows.length,
      from: minT != null ? new Date(minT * 1000).toISOString() : null,
      to: maxT != null ? new Date(maxT * 1000).toISOString() : null,
      complete: normalRows.length < FULL_SCAN && tokenRows.length < FULL_SCAN,
      coverFrom: coverFrom != null ? new Date(coverFrom * 1000).toISOString() : null,
    },
    firstSeen: firstSeen != null ? new Date(firstSeen * 1000).toISOString() : null,
    firstSeenExact: firstExact != null,
    lastSeen: maxT != null ? new Date(maxT * 1000).toISOString() : null,
    recent30: sampleTimes.filter((t) => t >= Date.now() / 1000 - 30 * 86400).length,
    totalTx: nonceHex ? parseInt(nonceHex, 16) : null,
    lifetime: null,
    months: buildMonths(flow, 24),
    weekHour: buildWeekHour(sampleTimes),
    actions: [...actionCount.entries()]
      .map(([kind, v]) => ({
        kind: kind as WalletAnalysis["actions"][number]["kind"],
        n: v.n,
        examples: [...v.names.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k]) => k),
      }))
      .sort((a, b) => b.n - a.n),
    counterparties: topCounterparties(counter, chainId, (a) => `${chain.explorer}/address/${a}`),
    fees: feeTxs
      ? {
          native: feeWei / 1e18,
          usd: nativeUsdPrice != null ? (feeWei / 1e18) * nativeUsdPrice : null,
          txs: feeTxs,
          failed,
        }
      : null,
    largest,
    approvals: approvalsOut,
    utxo: null,
    reused: null,
    nativeUsdPrice,
  };
  return view;
}
