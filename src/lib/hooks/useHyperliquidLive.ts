"use client";

import { useEffect, useRef, useState } from "react";
import { wss } from "@/lib/data/sources";

export type HlLiveCtx = {
  price: number;
  fundingRate: number;
  /** Funding anualizado em % (rate 1h × 24 × 365 × 100). */
  fundingAnnualized: number;
  openInterestUnits: number;
  openInterestUsd: number;
  oraclePrice: number;
  prevDayPrice: number;
  dayNotionalVolume: number;
  lastUpdate: number;
};

export type HlLiveConnection = "connecting" | "live" | "reconnecting" | "offline";

export type HlLiveState = {
  connection: HlLiveConnection;
  ctx: HlLiveCtx | null;
};

const WS_URL = `${wss("hyperliquid_ws")}/ws`;
const MAX_BACKOFF_MS = 30_000;
/** Silêncio total de frames que declara o pipe morto (ctx é a ~1s). */
const PIPE_DEAD_MS = 12_000;

type RawCtxMsg = {
  channel?: string;
  data?: {
    coin?: string;
    ctx?: {
      funding?: string;
      openInterest?: string;
      prevDayPx?: string;
      dayNtlVlm?: string;
      oraclePx?: string;
      markPx?: string;
      midPx?: string;
    };
  };
};

function parseCtx(msg: RawCtxMsg, coin: string): HlLiveCtx | null {
  if (msg.channel !== "activeAssetCtx") return null;
  const d = msg.data;
  if (!d?.ctx || d.coin !== coin) return null;
  const mark = Number(d.ctx.markPx);
  const oiUnits = Number(d.ctx.openInterest);
  const funding = Number(d.ctx.funding);
  if (!Number.isFinite(mark) || mark <= 0) return null;
  return {
    price: mark,
    fundingRate: funding,
    fundingAnnualized: funding * 24 * 365 * 100,
    openInterestUnits: oiUnits,
    openInterestUsd: oiUnits * mark,
    oraclePrice: Number(d.ctx.oraclePx),
    prevDayPrice: Number(d.ctx.prevDayPx),
    dayNotionalVolume: Number(d.ctx.dayNtlVlm),
    lastUpdate: Date.now(),
  };
}

/**
 * activeAssetCtx ao vivo da Hyperliquid para uma moeda (HYPE em v1) —
 * mark price, funding, OI real da venue onde o posicionamento vive.
 * Padrão da casa: backoff, pausa com tab oculto, seed via SSR.
 */
export function useHyperliquidLive(
  coin: string,
  seed: HlLiveCtx | null,
  opts: { enabled?: boolean } = {},
): HlLiveState {
  const { enabled = true } = opts;
  const [state, setState] = useState<HlLiveState>({
    connection: enabled ? "connecting" : "offline",
    ctx: seed,
  });
  const ctxRef = useRef<HlLiveCtx | null>(seed);
  const wsRef = useRef<WebSocket | null>(null);
  const backoffRef = useRef(1000);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stoppedRef = useRef(false);
  const skipCloseReconnectRef = useRef(false);
  /** Epoch da última frame recebida (0 = ainda nenhuma neste socket). */
  const lastFrameAtRef = useRef(0);
  const watchdogTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (!enabled) return;
    stoppedRef.current = false;

    const publish = (connection: HlLiveConnection) => {
      setState({ connection, ctx: ctxRef.current });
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
        ws.send(
          JSON.stringify({
            method: "subscribe",
            subscription: { type: "activeAssetCtx", coin },
          }),
        );
        // «live» só com a primeira frame real — consistente com os hooks
        // Binance: handshake aberto sem dados não é ligação viva.
        lastFrameAtRef.current = 0;
      };

      ws.onmessage = (ev) => {
        lastFrameAtRef.current = Date.now();
        try {
          const ctx = parseCtx(JSON.parse(String(ev.data)) as RawCtxMsg, coin);
          if (!ctx) return;
          ctxRef.current = ctx;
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

    // Watchdog do pipe — activeAssetCtx empurra a cada segundo; silêncio
    // total é pipe morto. Admitir e retentar em vez de mentir «em direto».
    watchdogTimerRef.current = setInterval(() => {
      if (stoppedRef.current || !wsRef.current) return;
      const silent =
        lastFrameAtRef.current === 0 ||
        Date.now() - lastFrameAtRef.current > PIPE_DEAD_MS;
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
  }, [coin, enabled]);

  return state;
}
