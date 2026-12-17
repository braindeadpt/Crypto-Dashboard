"use client";

import { useEffect, useRef, useState } from "react";
import { wss } from "@/lib/data/sources";
import { FRENTE_COINS, FRENTE_COIN_CONFIG, type FrenteCoin } from "@/lib/frente/coins";

export type FrentePriceTick = {
  price: number;
  /** Funding rate corrente do markPrice stream (por intervalo de 8h, decimal). */
  fundingRate: number | null;
  lastUpdate: number;
};

export type FrentePricesConnection =
  | "connecting"
  | "live"
  | "reconnecting"
  | "offline";

export type FrentePricesState = {
  connection: FrentePricesConnection;
  ticks: Partial<Record<FrenteCoin, FrentePriceTick>>;
};

/** Símbolos CEX — HYPE tem venue própria (Hyperliquid), não entra aqui. */
const CEX_STREAMS = FRENTE_COINS.filter(
  (c) => FRENTE_COIN_CONFIG[c].venue === "binance",
).map((c) => `${FRENTE_COIN_CONFIG[c].binanceSymbol.toLowerCase()}@markPrice@1s`);

/* Binance USD-M: os streams de mercado passaram para /market/... — o caminho antigo
   (/stream, /ws) abre a ligação mas não envia frames (verificado a 2026-12-08). */
const WS_URL = `${wss("binance_ws_futures")}/market/stream?streams=${CEX_STREAMS.join("/")}`;
const MAX_BACKOFF_MS = 30_000;
/** Silêncio total de frames que declara o pipe morto (markPrice é a 1s). */
const PIPE_DEAD_MS = 12_000;

const SYMBOL_TO_COIN = new Map<string, FrenteCoin>(
  FRENTE_COINS.filter((c) => FRENTE_COIN_CONFIG[c].venue === "binance").map(
    (c) => [FRENTE_COIN_CONFIG[c].binanceSymbol, c],
  ),
);

type RawMark = {
  stream?: string;
  data?: {
    s?: string;
    p?: string;
    r?: string;
    E?: number;
  };
};

/**
 * Mark price + funding ao vivo dos perps Binance USD-M (@markPrice@1s).
 * Uma ligação combinada para as 4 moedas CEX; HYPE não passa aqui
 * (venue Hyperliquid — ver useHyperliquidLive).
 * Padrão da casa: backoff 1s→30s, pausa com tab oculto, seed via SSR.
 */
export function useFrentePrices(
  seed: Partial<Record<FrenteCoin, { price: number; fundingRate: number | null }>>,
  enabled = true,
): FrentePricesState {
  const [state, setState] = useState<FrentePricesState>(() => {
    const ticks: FrentePricesState["ticks"] = {};
    for (const [coin, s] of Object.entries(seed) as [
      FrenteCoin,
      { price: number; fundingRate: number | null },
    ][]) {
      if (s) {
        ticks[coin] = {
          price: s.price,
          fundingRate: s.fundingRate,
          lastUpdate: 0, // valor do servidor: ainda não é um tique da bolsa
        };
      }
    }
    return { connection: "connecting", ticks };
  });

  const ticksRef = useRef(state.ticks);
  const wsRef = useRef<WebSocket | null>(null);
  const backoffRef = useRef(1000);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stoppedRef = useRef(false);
  const skipCloseReconnectRef = useRef(false);
  /** Epoch da última frame recebida (0 = ainda nenhuma neste socket). */
  const lastFrameAt = useRef(0);
  const connRef = useRef<FrentePricesConnection>("connecting");
  const watchdogTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (!enabled) return;
    stoppedRef.current = false;

    const publish = (connection: FrentePricesConnection) => {
      connRef.current = connection;
      setState({ connection, ticks: { ...ticksRef.current } });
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
        publish("offline");
        return;
      }

      clearReconnect();
      disposeSocket();
      publish(backoffRef.current > 1000 ? "reconnecting" : "connecting");

      const ws = new WebSocket(WS_URL);
      wsRef.current = ws;

      ws.onopen = () => {
        if (stoppedRef.current) {
          disposeSocket();
          return;
        }
        backoffRef.current = 1000;
        // «live» só com a primeira frame — handshake aberto sem dados
        // (firewall a filtrar WS) não é uma ligação viva.
        lastFrameAt.current = 0;
      };

      ws.onmessage = (ev) => {
        lastFrameAt.current = Date.now();
        try {
          const msg = JSON.parse(String(ev.data)) as RawMark;
          const d = msg.data;
          if (!d?.s || !d.p) return;
          const coin = SYMBOL_TO_COIN.get(d.s.toUpperCase());
          if (!coin) return;
          const price = Number(d.p);
          if (!Number.isFinite(price) || price <= 0) return;
          const funding = Number(d.r);
          ticksRef.current = {
            ...ticksRef.current,
            [coin]: {
              price,
              fundingRate: Number.isFinite(funding) ? funding : null,
              lastUpdate: Date.now(),
            },
          };
          publish("live");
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
        publish("reconnecting");
        const wait = backoffRef.current;
        backoffRef.current = Math.min(MAX_BACKOFF_MS, wait * 2);
        reconnectTimer.current = setTimeout(connect, wait);
      };
    };

    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        clearReconnect();
        disposeSocket();
        publish("offline");
      } else if (!stoppedRef.current && !wsRef.current) {
        backoffRef.current = 1000;
        connect();
      }
    };

    connect();
    document.addEventListener("visibilitychange", onVisibility);

    // Watchdog do pipe — markPrice@1s dispara a cada segundo; silêncio
    // total é pipe morto (rede a filtrar), não mercado calmo. Fechar,
    // admitir «reconnecting» e retentar em vez de mentir «em direto».
    watchdogTimerRef.current = setInterval(() => {
      if (stoppedRef.current || !wsRef.current) return;
      const silent =
        lastFrameAt.current === 0 ||
        Date.now() - lastFrameAt.current > PIPE_DEAD_MS;
      if (!silent) return;
      const ws = wsRef.current;
      wsRef.current = null;
      publish("reconnecting");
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
      if (watchdogTimerRef.current) clearInterval(watchdogTimerRef.current);
      document.removeEventListener("visibilitychange", onVisibility);
      disposeSocket();
    };
  }, [enabled]);

  return state;
}
