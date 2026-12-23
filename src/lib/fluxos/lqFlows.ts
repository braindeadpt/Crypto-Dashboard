/**
 * Fluxos · dados da API paga da liquidate.fun: reservas nas corretoras
 * (BTC, ETH) e transferências on-chain de 10 M$ ou mais.
 * Client-safe: tipos e uma função pura que escolhe os campos que mostramos.
 * Os nomes das entidades ("Coinbase", "Tether Treasury"…) são etiquetas da
 * fonte; "unknown wallet" passa a null e a interface diz "carteira desconhecida".
 */

type Meta = { as_of?: string; alerts?: unknown[] };

export type RawReserves = {
  meta?: Meta;
  coin?: string;
  at?: string;
  price?: number;
  exchanges?: { exchange: string; balance: number; share: number; chg_1d: number | null; chg_7d: number | null; chg_30d: number | null }[];
  rows?: { day: string; balance: number; price: number | null; exchanges: number }[];
  total?: { balance: number; usd: number; chg_1d: number | null; chg_7d: number | null; chg_30d: number | null };
};

export type RawTransfers = {
  meta?: Meta;
  hours?: number;
  rows?: { t: string; chain: string; asset: string; usd: number; amount: number; from: string; to: string; hops: number }[];
  total?: { transfers: number; usd: number; from: string; to: string };
  sides?: { name: string; received_usd: number; sent_usd: number; net_usd: number; transfers: number }[];
  assets?: { asset: string; transfers: number; usd: number }[];
  record_begins?: string;
};

export type ReservesView = {
  coin: "BTC" | "ETH";
  at: string | null;
  balance: number;
  usd: number;
  chg: { d1: number | null; d7: number | null; d30: number | null };
  /** Série diária: conta algumas corretoras a mais do que o total horário. */
  daily: { day: string; balance: number }[];
  exchanges: { name: string; balance: number; share: number; d7: number | null }[];
};

export type TransfersView = {
  hours: number;
  count: number;
  usd: number;
  byAsset: { asset: string; usd: number; n: number }[];
  /** Entidades com nome, pelo saldo líquido (recebeu − enviou). */
  netSides: { name: string; netUsd: number; receivedUsd: number; sentUsd: number; n: number }[];
  largest: { t: string; chain: string; asset: string; usd: number; from: string | null; to: string | null }[];
};

export type LqFlowsView = {
  paused?: boolean;
  lastGoodAt?: string | null;
  asOf: string | null;
  late: boolean;
  reserves: { BTC: ReservesView | null; ETH: ReservesView | null };
  transfers: TransfersView | null;
  errors: Partial<Record<"reservesBTC" | "reservesETH" | "transfers", "no-key" | "budget" | "rate" | "upstream">>;
};

const named = (s: string | undefined | null) => (!s || /^unknown/i.test(s) ? null : s);

export function buildReserves(coin: "BTC" | "ETH", raw: RawReserves | null): ReservesView | null {
  if (!raw?.total || !Number.isFinite(raw.total.balance)) return null;
  return {
    coin,
    at: raw.at ?? raw.meta?.as_of ?? null,
    balance: raw.total.balance,
    usd: raw.total.usd,
    chg: { d1: raw.total.chg_1d, d7: raw.total.chg_7d, d30: raw.total.chg_30d },
    daily: (raw.rows ?? []).filter((r) => Number.isFinite(r.balance)).map((r) => ({ day: r.day, balance: r.balance })),
    exchanges: (raw.exchanges ?? [])
      .filter((e) => Number.isFinite(e.balance) && e.balance > 0)
      .sort((a, b) => b.balance - a.balance)
      .slice(0, 8)
      .map((e) => ({ name: e.exchange, balance: e.balance, share: e.share, d7: e.chg_7d })),
  };
}

export function buildTransfers(raw: RawTransfers | null): TransfersView | null {
  if (!raw?.total) return null;
  const sides = (raw.sides ?? []).filter((s) => named(s.name) != null && Number.isFinite(s.net_usd));
  const byNet = [...sides].sort((a, b) => Math.abs(b.net_usd) - Math.abs(a.net_usd)).slice(0, 8);
  // a mesma transacção pode aparecer em várias pernas (hops): uma linha por hash não existe,
  // por isso tiramos repetidos com o mesmo minuto, activo e montante
  const seen = new Set<string>();
  const unique = (raw.rows ?? []).filter((r) => {
    const k = `${r.t.slice(0, 16)}|${r.asset}|${Math.round(r.amount)}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  // carteira desconhecida → carteira desconhecida não diz quem mexeu: primeiro as que têm nome
  const withName = unique.filter((r) => named(r.from) != null || named(r.to) != null);
  // no máximo 2 por par (origem, destino, activo): uma tesouraria a mover o mesmo bloco várias
  // vezes não deve esconder o resto
  const perPair = new Map<string, number>();
  const largest = (withName.length ? withName : unique)
    .sort((a, b) => b.usd - a.usd)
    .filter((r) => {
      const k = `${named(r.from)}|${named(r.to)}|${r.asset}`;
      const n = perPair.get(k) ?? 0;
      perPair.set(k, n + 1);
      return n < 2;
    })
    .slice(0, 10)
    .map((r) => ({ t: r.t, chain: r.chain, asset: r.asset, usd: r.usd, from: named(r.from), to: named(r.to) }));
  return {
    hours: raw.hours ?? 24,
    count: raw.total.transfers,
    usd: raw.total.usd,
    byAsset: (raw.assets ?? []).slice(0, 6).map((a) => ({ asset: a.asset, usd: a.usd, n: a.transfers })),
    netSides: byNet.map((s) => ({ name: s.name, netUsd: s.net_usd, receivedUsd: s.received_usd, sentUsd: s.sent_usd, n: s.transfers })),
    largest,
  };
}
