/**
 * Carteira · Hyperliquid — a conta de um endereço EVM na Hyperliquid, lida da
 * API pública da própria exchange (sem chave, sem gastar o orçamento da
 * liquidate.fun partilhado com o bot).
 *
 * Privacidade, igual ao resto da Carteira: o endereço é consultado e
 * esquecido — sem cachedFetch, sem disco, sem logs. Só a Hyperliquid o vê.
 * Server-only; os tipos para o cliente estão em `hlWalletTypes.ts`.
 */

import { http } from "@/lib/data/sources";
import type { HlWalletView } from "@/lib/data/hlWalletTypes";

const HL = http("hyperliquid");
const DAY = 86_400_000;

async function info<T>(body: object): Promise<T> {
  const res = await fetch(`${HL}/info`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Hyperliquid ${res.status}`);
  return res.json() as Promise<T>;
}

type RawPosition = {
  position: {
    coin: string;
    szi: string;
    entryPx: string | null;
    positionValue: string;
    unrealizedPnl: string;
    returnOnEquity: string;
    liquidationPx: string | null;
    marginUsed: string;
    leverage: { type: string; value: number };
  };
};
type RawClearing = {
  marginSummary?: { accountValue: string; totalNtlPos: string; totalMarginUsed: string };
  withdrawable?: string;
  assetPositions?: RawPosition[];
};
type RawOrder = {
  coin: string;
  side: "A" | "B";
  limitPx: string;
  sz: string;
  isTrigger: boolean;
  triggerPx: string;
  orderType: string;
  reduceOnly: boolean;
  timestamp: number;
};
type RawFill = {
  coin: string;
  px: string;
  sz: string;
  time: number;
  closedPnl: string;
  fee: string;
  dir: string;
  /** Presente em qualquer execução de uma liquidação — também quando este endereço é a contraparte. */
  liquidation?: { liquidatedUser?: string | null };
};
type RawFunding = { time: number; delta: { type: string; usdc: string } };
type RawSpot = { balances?: { coin: string; total: string }[] };

const n = (s: string | null | undefined) => {
  const v = Number(s);
  return Number.isFinite(v) ? v : null;
};

/** A conta Hyperliquid de um endereço. `null` em cada parte que a exchange não devolveu. */
export async function fetchHlWallet(address: string): Promise<HlWalletView> {
  const user = address.toLowerCase();
  const now = Date.now();
  const [clear, spot, orders, fills, funding] = await Promise.allSettled([
    info<RawClearing>({ type: "clearinghouseState", user }),
    info<RawSpot>({ type: "spotClearinghouseState", user }),
    info<RawOrder[]>({ type: "frontendOpenOrders", user }),
    info<RawFill[]>({ type: "userFills", user }),
    info<RawFunding[]>({ type: "userFunding", user, startTime: now - 7 * DAY }),
  ]);
  if (clear.status === "rejected") throw new Error("hyperliquid-unavailable");

  const c = clear.value;
  const positions = (c.assetPositions ?? [])
    .map(({ position: p }) => {
      const szi = n(p.szi) ?? 0;
      const value = n(p.positionValue) ?? 0;
      const mark = szi !== 0 ? value / Math.abs(szi) : null;
      const liq = n(p.liquidationPx);
      return {
        coin: p.coin,
        side: (szi >= 0 ? "long" : "short") as "long" | "short",
        size: Math.abs(szi),
        valueUsd: value,
        entryPx: n(p.entryPx),
        markPx: mark,
        upnlUsd: n(p.unrealizedPnl),
        roePct: n(p.returnOnEquity) != null ? n(p.returnOnEquity)! * 100 : null,
        liqPx: liq != null && liq > 0 ? liq : null,
        // distância do preço actual até à liquidação, em %, com sinal (o preço tem de ir para lá)
        liqDistPct: liq != null && liq > 0 && mark ? ((liq - mark) / mark) * 100 : null,
        leverage: p.leverage?.value ?? null,
        leverageType: (p.leverage?.type === "isolated" ? "isolated" : "cross") as "cross" | "isolated",
        marginUsd: n(p.marginUsed),
      };
    })
    .filter((p) => p.size > 0)
    .sort((a, b) => b.valueUsd - a.valueUsd);

  const ms = c.marginSummary;
  const accountValue = n(ms?.accountValue) ?? 0;
  const notional = n(ms?.totalNtlPos) ?? 0;

  const openOrders =
    orders.status === "fulfilled"
      ? orders.value.map((o) => {
          const px = o.isTrigger ? (n(o.triggerPx) ?? n(o.limitPx) ?? 0) : (n(o.limitPx) ?? 0);
          return {
            coin: o.coin,
            side: (o.side === "B" ? "buy" : "sell") as "buy" | "sell",
            px,
            sizeUsd: px * (n(o.sz) ?? 0),
            trigger: o.isTrigger,
            type: o.orderType,
            reduceOnly: o.reduceOnly,
            time: new Date(o.timestamp).toISOString(),
          };
        })
      : null;

  let activity: HlWalletView["activity24h"] = null;
  if (fills.status === "fulfilled") {
    const recent = fills.value.filter((f) => f.time >= now - DAY);
    activity = {
      fills: recent.length,
      volumeUsd: recent.reduce((s, f) => s + (n(f.px) ?? 0) * (n(f.sz) ?? 0), 0),
      realizedUsd: recent.reduce((s, f) => s + (n(f.closedPnl) ?? 0), 0),
      feesUsd: recent.reduce((s, f) => s + (n(f.fee) ?? 0), 0),
      // só as liquidações DESTE endereço (não as que ele absorveu como contraparte)
      liquidations: recent.filter((f) => f.liquidation?.liquidatedUser?.toLowerCase() === user).length,
      // a exchange devolve no máximo as 2000 execuções mais recentes
      capped: fills.value.length >= 2000 && fills.value[fills.value.length - 1].time >= now - DAY,
    };
  }

  let funding7d: HlWalletView["funding7d"] = null;
  if (funding.status === "fulfilled") {
    const rows = funding.value.filter((r) => r.delta?.type === "funding");
    // a exchange devolve no máximo 500 linhas: nesse caso a janela não chega aos 7 dias
    funding7d = {
      netUsd: rows.reduce((s, r) => s + (n(r.delta.usdc) ?? 0), 0),
      payments: rows.length,
      capped: funding.value.length >= 500,
    };
  }

  const spotBalances =
    spot.status === "fulfilled"
      ? (spot.value.balances ?? [])
          .map((b) => ({ coin: b.coin, amount: n(b.total) ?? 0 }))
          .filter((b) => b.amount > 0)
      : null;

  const exists = accountValue > 0 || positions.length > 0 || (spotBalances?.length ?? 0) > 0 || (openOrders?.length ?? 0) > 0;

  return {
    address,
    updatedAt: new Date().toISOString(),
    exists,
    account: { valueUsd: accountValue, notionalUsd: notional, marginUsedUsd: n(ms?.totalMarginUsed), withdrawableUsd: n(c.withdrawable) },
    positions,
    openOrders,
    activity24h: activity,
    funding7d,
    spotBalances,
  };
}
