"use client";

import { useEffect, useRef, useState } from "react";
import { wss } from "@/lib/data/sources";
import { FRENTE_COIN_CONFIG, type FrenteCoin } from "@/lib/frente/coins";
import type { LqBigTrade, LqFlowFrame } from "@/lib/hooks/useLiquidateBattle";
import type { SessionTrade } from "@/lib/frente/session";
import {
  addTrade,
  mergeBuckets,
  type FlowBucket,
  type RawTrade,
} from "@/lib/frente/orderflowAgg";

export type OrderflowConnection = "connecting" | "live" | "reconnecting" | "offline";

export type OrderflowState = {
  coin: FrenteCoin;
  publishedAt: number;
  connection: OrderflowConnection;
  /** Seed histórico fundido com a sessão ao vivo, buckets de 1m asc. */
  buckets: FlowBucket[];
  /** Últimos ~10 min, um fotograma por segundo com negócios. */
  frames: LqFlowFrame[];
  /** Totais da sessão (desde que a página abriu). */
  sessionBuyUsd: number;
  sessionSellUsd: number;
  tradesPerMin: number;
};

const MAX_BACKOFF_MS = 30_000;
/** Silêncio total de frames que declara o pipe morto (fluxos densos). */
const PIPE_DEAD_MS = 12_000;
const SESSION_WINDOW_MS = 12 * 3600_000;
const PUBLISH_MS = 1000;
const MAX_FRAMES = 600;
/** Um negócio só conta como grande a partir daqui. */
const BIG_TRADE_USD = 100_000;

type BinanceAggTrade = {
  a?: number;
  e?: string;
  p?: string;
  q?: string;
  T?: number;
  m?: boolean;
};

type HlTradesMsg = {
  channel?: string;
  data?: {
    tid?: number;
    coin?: string;
    side?: string;
    px?: string;
    sz?: string;
    time?: number;
  }[];
};

/**
 * Orderflow taker ao vivo — uma ligação por moeda seleccionada.
 * CEX: aggTrade do perp Binance (`m` true = comprador é maker → taker sell).
 * HYPE: trades nativos Hyperliquid (side B = compra).
 *
 * Os trades acumulam em ref contínuo; o estado publica 1×/s — a frequência
 * dos trades nunca martela o React.
 */
export function useOrderflow(
  coin: FrenteCoin,
  seed: readonly FlowBucket[],
  opts: { enabled?: boolean; onTrade?: (asset: FrenteCoin, trade: SessionTrade, now: number) => void } = {},
): OrderflowState {
  const { enabled = true, onTrade } = opts;
  const [state, setState] = useState<OrderflowState>({
    coin,
    publishedAt: 0,
    connection: "connecting",
    buckets: seed as FlowBucket[],
    frames: [],
    sessionBuyUsd: 0,
    sessionSellUsd: 0,
    tradesPerMin: 0,
  });

  /** Só os negócios desde a última publicação; o resto já está nos buckets. */
  const pendingRef = useRef<RawTrade[]>([]);
  const minutesRef = useRef<Map<number, FlowBucket>>(new Map());
  const framesRef = useRef<LqFlowFrame[]>([]);
  const seedRef = useRef(seed as FlowBucket[]);
  const wsRef = useRef<WebSocket | null>(null);
  const connRef = useRef<OrderflowConnection>("connecting");
  const backoffRef = useRef(1000);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const publishTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const stoppedRef = useRef(false);
  const skipCloseReconnectRef = useRef(false);
  const tradeCountRef = useRef<number[]>([]);
  /** Epoch da última frame recebida (0 = ainda nenhuma neste socket). */
  const lastFrameAtRef = useRef(0);
  const watchdogTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Reset à troca de moeda.
  useEffect(() => {
    seedRef.current = seed as FlowBucket[];
    pendingRef.current = [];
    minutesRef.current = new Map();
    framesRef.current = [];
    tradeCountRef.current = [];
    setState({
      coin,
      publishedAt: 0,
      connection: connRef.current,
      buckets: seed as FlowBucket[],
      frames: [],
      sessionBuyUsd: 0,
      sessionSellUsd: 0,
      tradesPerMin: 0,
    });
  }, [coin, seed]);

  useEffect(() => {
    if (!enabled) return;
    stoppedRef.current = false;
    const cfg = FRENTE_COIN_CONFIG[coin];

    const publish = () => {
      const pending = pendingRef.current;
      pendingRef.current = [];
      const minutes = minutesRef.current;
      const cutoffSec = (Date.now() - SESSION_WINDOW_MS) / 1000;
      for (const k of minutes.keys()) if (k < cutoffSec) minutes.delete(k);

      if (pending.length) {
        const f: LqFlowFrame = { at: Date.now(), b: 0, s: 0, n: 0, nb: 0, ns: 0, big: [] };
        const venue = cfg.venue === "hyperliquid" ? "Hyperliquid" : "Binance";
        for (const tr of pending) {
          const usd = tr.price * tr.qty;
          if (!(usd > 0)) continue;
          addTrade(minutes, tr, 60);
          f.n++;
          if (tr.takerBuy) {
            f.b += usd;
            f.nb++;
          } else {
            f.s += usd;
            f.ns++;
          }
          if (usd >= BIG_TRADE_USD) {
            const big: LqBigTrade = { side: tr.takerBuy ? "buy" : "sell", usd, p: tr.price, venue };
            f.big.push(big);
          }
        }
        framesRef.current = [...framesRef.current, f].slice(-MAX_FRAMES);
      }

      const minute = [...minutes.values()].sort((a, b) => a.time - b.time);
      const merged = mergeBuckets(seedRef.current, minute);
      let buy = 0;
      let sell = 0;
      for (const b of minute) {
        buy += b.buyUsd;
        sell += b.sellUsd;
      }
      const now = Date.now();
      tradeCountRef.current = tradeCountRef.current.filter((t) => now - t < 60_000);

      setState({
        coin,
        publishedAt: now,
        connection: connRef.current,
        buckets: merged,
        frames: framesRef.current,
        sessionBuyUsd: buy,
        sessionSellUsd: sell,
        tradesPerMin: tradeCountRef.current.length,
      });
    };

    const ingest = (tr: RawTrade) => {
      pendingRef.current.push(tr);
      tradeCountRef.current.push(Date.now());
    };

    const clearReconnect = () => {
      if (reconnectTimer.current) {
        clearTimeout(reconnectTimer.current);
        reconnectTimer.current = null;
      }
    };

    const disposeSocket = () => {
      const ws = wsRef.current;
      wsRef.current = null;
      if (!ws) return;
      skipCloseReconnectRef.current = true;
      ws.onopen = null;
      ws.onmessage = null;
      ws.onerror = null;
      ws.onclose = null;
      try {
        ws.close();
      } catch {
        /* ignore */
      }
      skipCloseReconnectRef.current = false;
    };

    const connect = () => {
      if (stoppedRef.current) return;
      if (
        typeof document !== "undefined" &&
        document.visibilityState === "hidden"
      ) {
        connRef.current = "offline";
        publish();
        return;
      }

      clearReconnect();
      disposeSocket();
      connRef.current = backoffRef.current > 1000 ? "reconnecting" : "connecting";
      publish();

      const url =
        cfg.venue === "hyperliquid"
          ? `${wss("hyperliquid_ws")}/ws`
          : // Binance USD-M: streams de mercado em /market/ws (o /ws antigo já não envia frames)
            `${wss("binance_ws_futures")}/market/ws/${cfg.binanceSymbol.toLowerCase()}@aggTrade`;

      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        if (stoppedRef.current) {
          disposeSocket();
          return;
        }
        backoffRef.current = 1000;
        if (cfg.venue === "hyperliquid" && cfg.hlCoin) {
          ws.send(
            JSON.stringify({
              method: "subscribe",
              subscription: { type: "trades", coin: cfg.hlCoin },
            }),
          );
        }
        // «live» só com a primeira frame — aggTrade dispara constantemente;
        // handshake aberto sem dados (firewall a filtrar WS) não é ligação.
        lastFrameAtRef.current = 0;
      };

      ws.onmessage = (ev) => {
        if (ws !== wsRef.current || document.hidden) return;
        lastFrameAtRef.current = Date.now();
        if (connRef.current !== "live") {
          connRef.current = "live";
          publish();
        }
        try {
          if (cfg.venue === "hyperliquid") {
            const msg = JSON.parse(String(ev.data)) as HlTradesMsg;
            if (msg.channel !== "trades" || !Array.isArray(msg.data)) return;
            for (const tr of msg.data) {
              const price = Number(tr.px);
              const qty = Number(tr.sz);
              if (!Number.isFinite(price) || !Number.isFinite(qty) || price <= 0 || qty <= 0) continue;
              if (tr.coin !== cfg.hlCoin || (tr.side !== "B" && tr.side !== "A")) continue;
              if (tr.tid != null && tr.time != null) {
                onTrade?.(coin, { id: tr.tid, time: tr.time, usd: price * qty, buy: tr.side === "B" }, lastFrameAtRef.current);
              }
              ingest({
                time: tr.time ?? Date.now(),
                price,
                qty,
                takerBuy: tr.side === "B",
              });
            }
          } else {
            const msg = JSON.parse(String(ev.data)) as BinanceAggTrade;
            const price = Number(msg.p);
            const qty = Number(msg.q);
            if (!Number.isFinite(price) || !Number.isFinite(qty) || price <= 0 || qty <= 0) return;
            if (msg.a != null && msg.T != null && typeof msg.m === "boolean") {
              onTrade?.(coin, { id: msg.a, time: msg.T, usd: price * qty, buy: !msg.m }, lastFrameAtRef.current);
            }
            ingest({
              time: msg.T ?? Date.now(),
              price,
              qty,
              // m=true → comprador é maker → o taker VENDEU.
              takerBuy: msg.m === false,
            });
          }
        } catch {
          /* ignore malformed frames */
        }
      };

      ws.onerror = () => {
        /* onclose handles reconnect */
      };

      ws.onclose = () => {
        if (skipCloseReconnectRef.current || stoppedRef.current) return;
        wsRef.current = null;
        connRef.current = "reconnecting";
        publish();
        const wait = backoffRef.current;
        backoffRef.current = Math.min(MAX_BACKOFF_MS, wait * 2);
        reconnectTimer.current = setTimeout(connect, wait);
      };
    };

    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        clearReconnect();
        disposeSocket();
        connRef.current = "offline";
        publish();
      } else if (!stoppedRef.current && !wsRef.current) {
        backoffRef.current = 1000;
        connect();
      }
    };

    connect();
    document.addEventListener("visibilitychange", onVisibility);
    publishTimer.current = setInterval(() => {
      if (!document.hidden) publish();
    }, PUBLISH_MS);

    // Watchdog do pipe — aggTrade/trades são fluxos densos; silêncio total
    // é pipe morto (rede a filtrar WS), não mercado parado. Admitir e
    // retentar com backoff em vez de exibir «em direto» sobre um tubo vazio.
    watchdogTimerRef.current = setInterval(() => {
      if (stoppedRef.current || !wsRef.current) return;
      const silent =
        lastFrameAtRef.current === 0 ||
        Date.now() - lastFrameAtRef.current > PIPE_DEAD_MS;
      if (!silent) return;
      const ws = wsRef.current;
      wsRef.current = null;
      connRef.current = "reconnecting";
      publish();
      try {
        ws.close();
      } catch {
        /* ignore */
      }
      const wait = backoffRef.current;
      backoffRef.current = Math.min(MAX_BACKOFF_MS, wait * 2);
      clearReconnect();
      reconnectTimer.current = setTimeout(connect, wait);
    }, 4_000);

    return () => {
      stoppedRef.current = true;
      clearReconnect();
      if (publishTimer.current) clearInterval(publishTimer.current);
      if (watchdogTimerRef.current) clearInterval(watchdogTimerRef.current);
      document.removeEventListener("visibilitychange", onVisibility);
      disposeSocket();
    };
  }, [coin, enabled, onTrade]);

  return state;
}
