"use client";

import { useEffect, useRef, useState } from "react";
import { wss } from "@/lib/data/sources";

export type ForceLiqSymbol =
  | "BTCUSDT"
  | "ETHUSDT"
  | "SOLUSDT"
  | "HYPEUSDT"
  | "XMRUSDT"
  | "AVAXUSDT";

export type ForceLiqEvent = {
  id: string;
  symbol: ForceLiqSymbol;
  /** Liquidated side: long = SELL force order, short = BUY force order */
  side: "long" | "short";
  price: number;
  qty: number;
  notional: number;
  time: number;
};

export type ForceLiqConnection =
  | "connecting"
  | "live"
  | "reconnecting"
  | "offline";

export type ForceLiqWindow = {
  connection: ForceLiqConnection;
  events: ForceLiqEvent[];
  longNotional: number;
  shortNotional: number;
  bias: "long" | "short" | "neutral";
  lastEventAt: number | null;
};

/** All-market liquidations — denser than per-symbol; we filter to majors.
 * O stream viaja combinado com um canário `markPrice@1s`: liquidações podem
 * estar legitimamente em silêncio (mercado calmo), mas o markPrice dispara
 * a cada segundo. Se nem o canário chega, o pipe está morto (firewall a
 * filtrar WS) e o UI tem de o admitir — nunca dizer «em direto» às cegas. */
/* Binance USD-M: os streams de mercado passaram para /market/... — o caminho antigo
   (/stream, /ws) abre a ligação mas não envia frames (verificado a 2026-12-08). */
const WS_URL = `${wss("binance_ws_futures")}/market/stream?streams=!forceOrder@arr/btcusdt@markPrice@1s`;
const DEFAULT_SYMBOLS: readonly ForceLiqSymbol[] = [
  "BTCUSDT",
  "ETHUSDT",
  "SOLUSDT",
];
const WINDOW_MS = 60 * 60 * 1000;
const MAX_EVENTS = 200;
const MAX_BACKOFF_MS = 30_000;
/** Silêncio total (nem canário) que declara o pipe morto. */
const PIPE_DEAD_MS = 12_000;

type RawForce = {
  e?: string;
  o?: {
    s?: string;
    S?: string;
    p?: string;
    q?: string;
    ap?: string;
    z?: string;
    T?: number;
  };
};

type RawMsg = RawForce & {
  stream?: string;
  data?: RawForce;
};

function parseEvent(raw: RawMsg, allowed: ReadonlySet<string>): ForceLiqEvent | null {
  const payload = raw.data?.o ? raw.data : raw;
  const o = payload.o;
  if (!o?.s || !o.S) return null;
  const symbol = o.s.toUpperCase();
  if (!allowed.has(symbol)) return null;
  const price = Number(o.ap || o.p);
  const qty = Number(o.z || o.q);
  if (!Number.isFinite(price) || !Number.isFinite(qty) || qty <= 0) return null;
  const time = o.T ?? Date.now();
  return {
    id: `${symbol}-${time}-${price}-${qty}`,
    symbol: symbol as ForceLiqEvent["symbol"],
    side: o.S === "SELL" ? "long" : "short",
    price,
    qty,
    notional: price * qty,
    time,
  };
}

function prune(events: ForceLiqEvent[]): ForceLiqEvent[] {
  const cutoff = Date.now() - WINDOW_MS;
  return events.filter((e) => e.time >= cutoff).slice(-MAX_EVENTS);
}

function summarize(
  events: ForceLiqEvent[],
  connection: ForceLiqConnection,
): ForceLiqWindow {
  const fresh = prune(events);
  let longNotional = 0;
  let shortNotional = 0;
  for (const e of fresh) {
    if (e.side === "long") longNotional += e.notional;
    else shortNotional += e.notional;
  }
  const bias: ForceLiqWindow["bias"] =
    longNotional > shortNotional * 1.25
      ? "long"
      : shortNotional > longNotional * 1.25
        ? "short"
        : "neutral";
  return {
    connection,
    events: [...fresh].sort((a, b) => b.notional - a.notional),
    longNotional,
    shortNotional,
    bias,
    lastEventAt: fresh.length ? Math.max(...fresh.map((e) => e.time)) : null,
  };
}

const EMPTY: ForceLiqWindow = {
  connection: "connecting",
  events: [],
  longNotional: 0,
  shortNotional: 0,
  bias: "neutral",
  lastEventAt: null,
};

/**
 * Live Binance USD-M forceOrder stream (public, no API key).
 * Sliding 60-minute window of real liquidations for BTC/ETH/SOL.
 */
export function useForceLiquidations(
  opts: { enabled?: boolean; symbols?: readonly ForceLiqSymbol[] } = {},
): ForceLiqWindow {
  const { enabled = true, symbols = DEFAULT_SYMBOLS } = opts;
  const scope = symbols.join(",");
  const [state, setState] = useState({ scope, window: EMPTY });
  const eventsRef = useRef<ForceLiqEvent[]>([]);
  const wsRef = useRef<WebSocket | null>(null);
  const connRef = useRef<ForceLiqConnection>("connecting");
  const backoffRef = useRef(1000);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pruneTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const stoppedRef = useRef(false);
  /** Prevents intentional close()/Strict Mode cleanup from scheduling reconnect. */
  const skipCloseReconnectRef = useRef(false);
  /** Epoch da última frame recebida (0 = ainda nenhuma neste socket). */
  const lastFrameAt = useRef(0);
  const watchdogTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (!enabled) return;
    stoppedRef.current = false;
    const allowed = new Set<string>(symbols);

    const publish = (connection: ForceLiqConnection) => {
      connRef.current = connection;
      eventsRef.current = prune(eventsRef.current);
      setState({ scope, window: summarize(eventsRef.current, connection) });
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
        // «live» só se declara quando chega a PRIMEIRA frame — um handshake
        // aberto sem dados (firewall a filtrar) não é uma ligação viva.
        lastFrameAt.current = 0;
      };

      ws.onmessage = (ev) => {
        // Qualquer frame — canário ou liquidação — prova o pipe vivo.
        lastFrameAt.current = Date.now();
        if (connRef.current !== "live") publish("live");
        try {
          const parsed = parseEvent(JSON.parse(String(ev.data)) as RawMsg, allowed);
          if (!parsed) return;
          eventsRef.current = [...eventsRef.current, parsed];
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
    pruneTimer.current = setInterval(() => {
      if (!document.hidden) publish(connRef.current);
    }, 30_000);

    // Watchdog do pipe — se o socket está aberto mas nem o canário de 1s
    // chega, a rede está a filtrar frames: fechar, admitir e retentar com
    // backoff em vez de mentir «em direto» sobre um tubo vazio.
    watchdogTimer.current = setInterval(() => {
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
      if (pruneTimer.current) clearInterval(pruneTimer.current);
      if (watchdogTimer.current) clearInterval(watchdogTimer.current);
      document.removeEventListener("visibilitychange", onVisibility);
      disposeSocket();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- symbols é identidade estável por serialize
  }, [enabled, scope]);

  return state.scope === scope ? state.window : EMPTY;
}
