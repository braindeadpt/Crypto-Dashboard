import { cachedFetch } from "@/lib/cache";
import { http } from "@/lib/data/sources";
import type {
  WalletActivityItem,
  WalletMove,
  WalletView,
} from "@/lib/data/etherscan";
import {
  btcAccountKind,
  buildMonths,
  buildWeekHour,
  topCounterparties,
  utxoBuckets,
  type CounterEvent,
  type FlowEvent,
} from "@/lib/wallet/analysis";

export type MempoolFees = {
  fastestFee: number;
  halfHourFee: number;
  hourFee: number;
  economyFee: number;
  minimumFee: number;
  /** Congestion — pending txs / virtual size (from /api/mempool). */
  pendingCount: number | null;
  pendingVsizeMb: number | null;
  updatedAt: string;
};

export async function fetchMempoolFees(): Promise<MempoolFees | null> {
  return cachedFetch("btc:mempool-fees", 120_000, async () => {
    try {
      const [feesRes, mempoolRes] = await Promise.all([
        fetch(`${MP}/v1/fees/recommended`, {
          next: { revalidate: 120 },
          headers: { Accept: "application/json" },
        }),
        fetch(`${MP}/mempool`, {
          next: { revalidate: 120 },
          headers: { Accept: "application/json" },
        }),
      ]);
      if (!feesRes.ok) return null;
      const fees = (await feesRes.json()) as Omit<
        MempoolFees,
        "updatedAt" | "pendingCount" | "pendingVsizeMb"
      >;
      let pendingCount: number | null = null;
      let pendingVsizeMb: number | null = null;
      if (mempoolRes.ok) {
        const mp = (await mempoolRes.json()) as {
          count?: number;
          vsize?: number;
        };
        pendingCount = typeof mp.count === "number" ? mp.count : null;
        pendingVsizeMb =
          typeof mp.vsize === "number" ? mp.vsize / 1e6 : null;
      }
      return {
        ...fees,
        pendingCount,
        pendingVsizeMb,
        updatedAt: new Date().toISOString(),
      };
    } catch {
      return null;
    }
  });
}

/* ------------------------------------------------------------------ */
/* Bitcoin address view — Carteira lane (free, no API key)             */
/* ------------------------------------------------------------------ */

export const BTC_ADDRESS_RE =
  /^(bc1[a-z0-9]{11,71}|tb1[a-z0-9]{11,71}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})$/i;

interface MempoolTx {
  txid: string;
  fee?: number;
  vin: { prevout?: { scriptpubkey_address?: string; value?: number } }[];
  vout: { scriptpubkey_address?: string; value?: number }[];
  status: { confirmed: boolean; block_time?: number };
}

interface MempoolAddressStats {
  funded_txo_count: number;
  funded_txo_sum: number;
  spent_txo_count: number;
  spent_txo_sum: number;
  tx_count: number;
}

interface MempoolUtxo {
  value: number;
  status: { confirmed: boolean; block_time?: number };
}

const MP = `${http("mempool")}/api`;
/** Uma nova tentativa em falhas de rede (a mempool.space às vezes corta a ligação). */
async function mpFetch(url: string): Promise<Response> {
  // 8 s por tentativa: melhor falhar depressa e explicar do que deixar a página pendurada
  try {
    return await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(8000) });
  } catch {
    await new Promise((r) => setTimeout(r, 600));
    return fetch(url, { cache: "no-store", signal: AbortSignal.timeout(8000) });
  }
}
const sats = (s: number) => s / 1e8;
/** 50 na primeira página + 25 por página seguinte → até ~125 transacções. */
const BTC_EXTRA_PAGES = 3;

/**
 * Read-only Bitcoin address view mapped to the same WalletView shape as EVM.
 * mempool.space needs no key; nothing is persisted. Sums chain_stats +
 * mempool_stats so unconfirmed movement is included but flagged.
 * Com depth "full" junta a análise: totais de sempre (exactos), idade das
 * UTXO, taxas pagas, contrapartes e padrão temporal da amostra.
 */
export async function fetchBtcAddressView(
  address: string,
  depth: "basic" | "full" = "basic",
): Promise<WalletView> {
  const full = depth === "full";
  const [addrRes, txsRes, utxoRes] = await Promise.all([
    mpFetch(`${MP}/address/${address}`),
    mpFetch(`${MP}/address/${address}/txs`),
    full ? mpFetch(`${MP}/address/${address}/utxo`) : Promise.resolve(null),
  ]);
  if (!addrRes.ok) throw new Error(`mempool.space HTTP ${addrRes.status}`);
  const stats = (await addrRes.json()) as {
    chain_stats: MempoolAddressStats;
    mempool_stats: MempoolAddressStats;
  };
  const txs = txsRes.ok ? ((await txsRes.json()) as MempoolTx[]) : [];
  const sum = (k: keyof MempoolAddressStats) =>
    (stats.chain_stats?.[k] ?? 0) + (stats.mempool_stats?.[k] ?? 0);
  const funded = sum("funded_txo_sum");
  const spent = sum("spent_txo_sum");
  const nativeBalance = sats(funded - spent);
  const lower = address.toLowerCase();

  // Páginas seguintes (só confirmadas): /txs/chain/:último_txid
  if (full) {
    for (let p = 0; p < BTC_EXTRA_PAGES; p++) {
      const last = [...txs].reverse().find((t) => t.status.confirmed);
      if (!last || txs.length >= sum("tx_count")) break;
      const r = await mpFetch(`${MP}/address/${address}/txs/chain/${last.txid}`);
      if (!r.ok) break;
      const more = (await r.json()) as MempoolTx[];
      if (!more.length) break;
      txs.push(...more);
    }
  }

  const mine = (a?: string) => a?.toLowerCase() === lower;
  const legs = txs.map((tx) => {
    const inSum = (tx.vout ?? []).filter((o) => mine(o.scriptpubkey_address)).reduce((s, o) => s + (o.value ?? 0), 0);
    const outSum = (tx.vin ?? []).filter((i) => mine(i.prevout?.scriptpubkey_address)).reduce((s, i) => s + (i.prevout?.value ?? 0), 0);
    const t = tx.status.block_time ?? Math.floor(Date.now() / 1000);
    return { tx, inSum, outSum, net: inSum - outSum, t };
  });

  const activity: WalletActivityItem[] = legs.slice(0, 25).map(({ tx, inSum, outSum, t }) => ({
    hash: tx.txid,
    time: new Date(t * 1000).toISOString(),
    kind: "native" as const,
    direction: outSum > 0 && inSum > 0 ? (inSum >= outSum ? "self" : "out") : outSum > 0 ? "out" : "in",
    amount: sats(Math.abs(inSum - outSum)),
    symbol: "BTC",
    counterparty: tx.txid.slice(0, 10) + "…",
    failed: false,
    pending: !tx.status.confirmed,
    url: `${http("mempool")}/tx/${tx.txid}`,
  }));

  const view: WalletView = {
    address,
    chainId: "btc",
    chainName: "Bitcoin",
    nativeSymbol: "BTC",
    nativeBalance,
    nativeUsd: null,
    estValueUsd: null,
    tokens: [],
    activity,
    tokenScan: { rows: 0, capped: false },
    updatedAt: new Date().toISOString(),
  };
  if (!full) return view;

  /* ---------------------------- análise ---------------------------- */
  const flow: FlowEvent[] = [];
  const counter: CounterEvent[] = [];
  const moves: WalletMove[] = [];
  let feeSats = 0;
  let feeTxs = 0;
  for (const { tx, outSum, net, t } of legs) {
    // envio com troco para o próprio endereço = saída líquida
    const dir: "in" | "out" | "self" = net > 0 ? "in" : net < 0 ? "out" : "self";
    flow.push({ t, dir, native: sats(Math.abs(net)) });
    if (outSum > 0) {
      feeTxs += 1;
      feeSats += tx.fee ?? 0;
    }
    const others =
      dir === "in"
        ? (tx.vin ?? []).map((i) => i.prevout?.scriptpubkey_address)
        : (tx.vout ?? []).map((o) => o.scriptpubkey_address);
    for (const o of new Set(others.filter((a): a is string => !!a && !mine(a)))) {
      counter.push({ other: o, dir, native: 0, t });
    }
    if (net !== 0) {
      moves.push({
        hash: tx.txid,
        time: new Date(t * 1000).toISOString(),
        direction: dir,
        amount: sats(Math.abs(net)),
        symbol: "BTC",
        usd: null, // a rota converte com o preço actual
        counterparty: tx.txid.slice(0, 10) + "…",
        url: `${http("mempool")}/tx/${tx.txid}`,
      });
    }
  }

  let utxo: NonNullable<WalletView["analysis"]>["utxo"] = null;
  if (utxoRes && utxoRes.ok) {
    const list = (await utxoRes.json()) as MempoolUtxo[];
    utxo = utxoBuckets(
      list.map((u) => ({ value: u.value, t: u.status.block_time ?? null })),
      Math.floor(Date.now() / 1000),
    );
  }

  const totalTx = sum("tx_count");
  const times = legs.map((l) => l.t);
  const complete = legs.length >= totalTx;
  const minT = times.length ? Math.min(...times) : null;
  const maxT = times.length ? Math.max(...times) : null;

  view.analysis = {
    kind: btcAccountKind(address),
    sample: {
      txs: legs.length,
      transfers: 0,
      from: minT != null ? new Date(minT * 1000).toISOString() : null,
      to: maxT != null ? new Date(maxT * 1000).toISOString() : null,
      complete,
      coverFrom: complete || minT == null ? null : new Date(minT * 1000).toISOString(),
    },
    firstSeen: minT != null ? new Date(minT * 1000).toISOString() : null,
    firstSeenExact: complete,
    lastSeen: maxT != null ? new Date(maxT * 1000).toISOString() : null,
    recent30: times.filter((t) => t >= Date.now() / 1000 - 30 * 86400).length,
    totalTx,
    lifetime: { received: sats(funded), sent: sats(spent) },
    months: buildMonths(flow, 24),
    weekHour: buildWeekHour(times),
    actions: [],
    counterparties: topCounterparties(counter, "btc", (a) => `${http("mempool")}/address/${a}`),
    fees: feeTxs ? { native: sats(feeSats), usd: null, txs: feeTxs, failed: 0 } : null,
    largest: moves.sort((a, b) => b.amount - a.amount).slice(0, 6),
    approvals: null,
    utxo,
    reused: sum("funded_txo_count") > 1,
    nativeUsdPrice: null,
  };
  return view;
}
