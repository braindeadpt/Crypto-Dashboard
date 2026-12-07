"use client";

import { useEffect, useRef, useState } from "react";
import type { FrenteCoin } from "@/lib/frente/coins";
import { LQFUN_COINS } from "@/lib/frente/lqfun";
import type { FlowBucket } from "@/lib/frente/orderflowAgg";

export type LqConnection = "connecting" | "live" | "reconnecting" | "offline" | "unsupported";

export type LqHeatGrid = {
  pTop: number;
  step: number;
  n: number;
  unit: number;
};

export type LqHeatLevel = {
  id: string;
  p: number;
  lo?: number;
  hi?: number;
  usd: number;
  tot?: number;
  tf?: Record<string, number>;
  tfUsed?: string;
  crossed?: number;
  side?: "long" | "short";
  mine?: boolean;
  swept?: boolean;
};

export type LqHeatProfile = {
  grid: LqHeatGrid;
  live: number[];
  age?: number[];
  levels: LqHeatLevel[];
  max?: number;
  mineMax?: number;
  reach?: number;
  scale?: number;
  swept?: { lo: number; hi: number } | null;
  ts?: number;
};

export type LqWall = {
  side: "bid" | "ask";
  p: number;
  usd: number;
  venues?: string[];
  since?: number;
  age?: number;
  tests?: number;
  held?: number;
  ice?: boolean;
  peak?: number;
  split?: [string, number][];
  moved?: { from: number; agoS: number } | null;
};

export type LqLiquidation = {
  id: string;
  ts: number;
  venue: string;
  sym: string;
  side: "long" | "short";
  p: number;
  usd: number;
  est?: boolean;
  via?: string;
};

export type LqBigTrade = {
  side: "buy" | "sell";
  usd: number;
  p: number;
  venue?: string;
};

export type LqFlowWindow = {
  b: number;
  s: number;
  sb?: number;
  ss?: number;
  cov?: number;
};

export type LqFlowFrame = {
  at: number;
  b: number;
  s: number;
  n: number;
  nb: number;
  ns: number;
  big: LqBigTrade[];
  sb?: number;
  ss?: number;
  sn?: number;
  prem?: number;
  w?: Record<string, LqFlowWindow>;
};

export type LqCasualties = {
  L24?: number;
  S24?: number;
  n24?: number;
  src?: string;
  countedAt?: number;
  session?: { L?: number; S?: number };
  big24?: { usd?: number; side?: "long" | "short"; venue?: string };
  mines24?: number;
};

export type LqBattleEvent = {
  ts?: number;
  kind: string;
  side?: "long" | "short" | "ask" | "bid" | "boss" | "gen" | "rush" | "info";
  usd?: number;
  p?: number;
  name?: string;
  est?: number;
  realized?: number;
  count?: number;
  stood?: number;
};

export type LqTroops = {
  oi?: number;
  oiAll?: number;
  oiAllVenues?: number;
  oi5m?: { usd?: number; pct?: number };
  oi1h?: { usd?: number; pct?: number };
  /** Pode chegar como número decimal (ex. 0.0171) ou objecto { usd, pct }. */
  oiAll1h?: number | { usd?: number; pct?: number };
  funding?: number;
  long?: number;
  long1h?: number;
  long24h?: number;
  lsBy?: Record<string, { long: number; w?: number; ageS?: number }>;
};

export type LqWhale = {
  addr: string;
  name: string;
  side: "long" | "short";
  size: number;
  entry: number;
  liq: number;
  lev: number;
};

export type LqRest = {
  at?: number;
  price?: number;
  /** band key ("0.01", "0.02", "0.03", "0.05", "0.1", "0.15") -> [bidsUsd, asksUsd] */
  b?: Record<string, [number, number]>;
};

export type LqVenueFlowEntry = {
  k?: "perp" | "spot";
  "1"?: [number, number];
  "5"?: [number, number];
  "15"?: [number, number];
  "30"?: [number, number];
  "60"?: [number, number];
};

export type LqPressure = {
  ts?: number;
  score: number;
  fuel: number;
  comp?: { depth?: number; liq?: number; flow?: number };
  r?: {
    depth25?: number;
    depth100?: number;
    liqUsd5?: number;
    liqN5?: number;
    lev1Up?: number;
    lev1Dn?: number;
  };
};

export type LqTimelineBucket = {
  t: number;
  l: number;
  s: number;
  p: number;
};

export type LqOptions = {
  ts?: number;
  pain?: number | null;
  exp?: string | number | null;
  flip?: number | null;
  /** [strike, callsUsd, putsUsd][] */
  strikes: [number, number, number][];
};

export type LqBattleState = {
  supported: boolean;
  connection: LqConnection;
  price: number | null;
  heat: LqHeatProfile | null;
  walls: LqWall[];
  liquidations: LqLiquidation[];
  flowFrames: LqFlowFrame[];
  flowBuckets: FlowBucket[];
  flowWindows: Record<string, LqFlowWindow>;
  premium: number | null;
  casualties: LqCasualties | null;
  battleEvents: LqBattleEvent[];
  troops: LqTroops | null;
  rest: LqRest | null;
  vflow: Record<string, LqVenueFlowEntry>;
  pressure: LqPressure | null;
  options: LqOptions | null;
  whales: LqWhale[];
  gens: LqWhale[];
  priceTrail: { t: number; p: number }[];
  timeline24h: LqTimelineBucket[];
  lastMessageAt: number | null;
};

const MAX_BACKOFF_MS = 15_000;
const PIPE_DEAD_MS = 15_000;
const MAX_LIQS = 320;
const MAX_FLOW_FRAMES = 600;
const MAX_BATTLE_EVENTS = 60;
const PUBLISH_MS = 350;

type RawMsg = {
  t?: string;
  c?: string;
  coin?: string;
  price?: number;
  p?: number | LqPressure;
  ts?: number;
  heat?: LqHeatProfile;
  walls?: LqWall[];
  liqs?: Omit<LqLiquidation, "id">[];
  e?: Omit<LqLiquidation, "id">;
  flow?: Partial<LqFlowFrame> & { w?: Record<string, LqFlowWindow> };
  b?: number | Record<string, [number, number]>;
  s?: number;
  n?: number;
  nb?: number;
  ns?: number;
  big?: LqBigTrade[];
  sb?: number;
  ss?: number;
  sn?: number;
  prem?: number;
  w?: Record<string, LqFlowWindow>;
  cas?: LqCasualties;
  ev?: LqBattleEvent;
  events?: LqBattleEvent[];
  troops?: LqTroops;
  rest?: LqRest;
  vflow?: Record<string, LqVenueFlowEntry>;
  v?: Record<string, LqVenueFlowEntry>;
  pressure?: LqPressure;
  opt?: { ts?: number; pain?: number; exp?: string | number; flip?: number; k?: [number, number, number][] };
  o?: { ts?: number; pain?: number; exp?: string | number; flip?: number; oiK?: [number, number, number][] };
  whales?: LqWhale[];
  gens?: LqWhale[];
  at?: number;
};

const EMPTY = (supported: boolean): LqBattleState => ({
  supported,
  connection: supported ? "connecting" : "unsupported",
  price: null,
  heat: null,
  walls: [],
  liquidations: [],
  flowFrames: [],
  flowBuckets: [],
  flowWindows: {},
  premium: null,
  casualties: null,
  battleEvents: [],
  troops: null,
  rest: null,
  vflow: {},
  pressure: null,
  options: null,
  whales: [],
  gens: [],
  priceTrail: [],
  timeline24h: [],
  lastMessageAt: null,
});

function liqId(e: Omit<LqLiquidation, "id">): string {
  return `${e.ts}-${e.venue}-${e.sym}-${e.side}-${e.p}-${e.usd}`;
}

function validLiq(e: Omit<LqLiquidation, "id"> | undefined): e is Omit<LqLiquidation, "id"> {
  return !!(
    e &&
    Number.isFinite(e.ts) &&
    Number.isFinite(e.p) &&
    Number.isFinite(e.usd) &&
    e.usd > 0 &&
    (e.side === "long" || e.side === "short")
  );
}

function mergeLiqs(
  current: LqLiquidation[],
  incoming: Omit<LqLiquidation, "id">[],
): LqLiquidation[] {
  const seen = new Set(current.map((e) => e.id));
  const out = [...current];
  for (const raw of incoming) {
    if (!validLiq(raw)) continue;
    const e: LqLiquidation = { ...raw, id: liqId(raw) };
    if (seen.has(e.id)) continue;
    seen.add(e.id);
    out.push(e);
  }
  return out.sort((a, b) => b.ts - a.ts).slice(0, MAX_LIQS);
}

function addFlowBucket(buckets: FlowBucket[], frame: LqFlowFrame): FlowBucket[] {
  if (!(frame.b > 0 || frame.s > 0)) return buckets;
  const minute = Math.floor(frame.at / 60_000) * 60;
  const next = buckets.slice(-720);
  const last = next[next.length - 1];
  if (last && last.time === minute) {
    last.buyUsd += frame.b;
    last.sellUsd += frame.s;
    return [...next];
  }
  return [...next, { time: minute, buyUsd: frame.b, sellUsd: frame.s }];
}

export function useLiquidateBattle(coin: FrenteCoin): LqBattleState {
  const supported = LQFUN_COINS.includes(coin);
  const [state, setState] = useState<LqBattleState>(() => EMPTY(supported));

  const stateRef = useRef(state);
  const dirtyRef = useRef(false);
  const wsRef = useRef<EventSource | null>(null);
  const connRef = useRef<LqConnection>(state.connection);
  const backoffRef = useRef(1000);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const publishTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const watchdogTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const stoppedRef = useRef(false);
  const skipCloseReconnectRef = useRef(false);
  const lastFrameAtRef = useRef(0);

  useEffect(() => {
    const initial = EMPTY(supported);
    stateRef.current = initial;
    connRef.current = initial.connection;
    dirtyRef.current = true;
    const reset = setTimeout(() => setState(initial), 0);
    return () => clearTimeout(reset);
  }, [coin, supported]);

  // Seed 1-second live price trail (885 ticks) + 24h liquidation timeline buckets
  useEffect(() => {
    if (!supported) return;
    let alive = true;
    fetch(`/api/frente/lqtrail?coin=${coin}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { ticks?: { t: number; p: number }[]; timeline?: LqTimelineBucket[] } | null) => {
        if (!alive || !d) return;
        const cur = stateRef.current;
        if (Array.isArray(d.ticks) && d.ticks.length) {
          const merged = [...d.ticks, ...cur.priceTrail];
          const byT = new Map<number, number>();
          for (const pt of merged) byT.set(pt.t, pt.p);
          cur.priceTrail = [...byT.entries()]
            .sort((a, b) => a[0] - b[0])
            .map(([t, p]) => ({ t, p }))
            .slice(-3_600);
        }
        if (Array.isArray(d.timeline) && d.timeline.length) {
          cur.timeline24h = d.timeline;
        }
        dirtyRef.current = true;
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [coin, supported]);

  useEffect(() => {
    if (!supported) return;
    stoppedRef.current = false;

    const markDirty = () => {
      dirtyRef.current = true;
    };

    const publishNow = () => {
      dirtyRef.current = false;
      setState({
        ...stateRef.current,
        connection: connRef.current,
        liquidations: [...stateRef.current.liquidations],
        flowFrames: [...stateRef.current.flowFrames],
        flowBuckets: [...stateRef.current.flowBuckets],
        walls: [...stateRef.current.walls],
        battleEvents: [...stateRef.current.battleEvents],
        priceTrail: [...stateRef.current.priceTrail],
        timeline24h: [...stateRef.current.timeline24h],
        flowWindows: { ...stateRef.current.flowWindows },
        vflow: { ...stateRef.current.vflow },
        whales: [...stateRef.current.whales],
        gens: [...stateRef.current.gens],
      });
    };

    const setConnection = (connection: LqConnection) => {
      connRef.current = connection;
      markDirty();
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
      try {
        ws.close();
      } catch {
        /* ignore */
      }
      skipCloseReconnectRef.current = false;
    };

    const ingestFlow = (
      raw: RawMsg | (Partial<LqFlowFrame> & { w?: Record<string, LqFlowWindow> }),
    ) => {
      const frame: LqFlowFrame = {
        at: Date.now(),
        b: Number(raw.b) || 0,
        s: Number(raw.s) || 0,
        n: Number(raw.n) || 0,
        nb: Number(raw.nb) || 0,
        ns: Number(raw.ns) || 0,
        big: Array.isArray(raw.big) ? raw.big : [],
        sb: Number(raw.sb) || 0,
        ss: Number(raw.ss) || 0,
        sn: Number(raw.sn) || 0,
        prem: typeof raw.prem === "number" ? raw.prem : undefined,
        w: raw.w,
      };
      const cur = stateRef.current;
      cur.flowFrames = [...cur.flowFrames, frame].slice(-MAX_FLOW_FRAMES);
      cur.flowBuckets = addFlowBucket(cur.flowBuckets, frame);
      if (frame.w) cur.flowWindows = frame.w;
      if (typeof frame.prem === "number") cur.premium = frame.prem;
      markDirty();
    };

    const handleMsg = (d: RawMsg) => {
      if (!d || (d.c && d.c !== coin) || (d.coin && d.coin !== coin)) return;
      lastFrameAtRef.current = Date.now();
      if (connRef.current !== "live") connRef.current = "live";
      const cur = stateRef.current;
      cur.lastMessageAt = lastFrameAtRef.current;

      switch (d.t) {
        case "snap": {
          if (typeof d.price === "number") {
            cur.price = d.price;
            if (!cur.priceTrail.length) cur.priceTrail = [{ t: Date.now(), p: d.price }];
          }
          if (d.heat?.grid && Array.isArray(d.heat.live)) cur.heat = d.heat;
          cur.walls = Array.isArray(d.walls) ? d.walls : [];
          if (Array.isArray(d.liqs)) cur.liquidations = mergeLiqs([], d.liqs);
          if (d.cas) cur.casualties = d.cas;
          if (d.flow) ingestFlow(d.flow);
          if (d.troops) cur.troops = d.troops;
          if (d.rest) cur.rest = d.rest;
          if (d.opt) {
            cur.options = {
              ts: d.opt.ts,
              pain: typeof d.opt.pain === "number" ? d.opt.pain : null,
              exp: d.opt.exp ?? null,
              flip: typeof d.opt.flip === "number" ? d.opt.flip : null,
              strikes: Array.isArray(d.opt.k) ? d.opt.k : [],
            };
          }
          if (Array.isArray(d.whales)) cur.whales = d.whales;
          if (Array.isArray(d.gens)) cur.gens = d.gens;
          if (Array.isArray(d.events)) cur.battleEvents = d.events.slice(0, MAX_BATTLE_EVENTS);
          markDirty();
          break;
        }
        case "gens": {
          if (Array.isArray(d.whales)) cur.whales = d.whales;
          if (Array.isArray(d.gens)) cur.gens = d.gens;
          markDirty();
          break;
        }
        case "options": {
          if (d.o) {
            cur.options = {
              ts: d.o.ts,
              pain: typeof d.o.pain === "number" ? d.o.pain : cur.options?.pain ?? null,
              exp: d.o.exp ?? cur.options?.exp ?? null,
              flip: typeof d.o.flip === "number" ? d.o.flip : cur.options?.flip ?? null,
              strikes: Array.isArray(d.o.oiK) ? d.o.oiK : cur.options?.strikes ?? [],
            };
            markDirty();
          }
          break;
        }
        case "intel": {
          if (d.vflow) cur.vflow = d.vflow;
          if (d.pressure) cur.pressure = d.pressure;
          markDirty();
          break;
        }
        case "vflow": {
          if (d.v) {
            cur.vflow = d.v;
            markDirty();
          }
          break;
        }
        case "pressure": {
          if (d.p && typeof d.p === "object" && "score" in d.p) {
            cur.pressure = d.p as LqPressure;
            markDirty();
          }
          break;
        }
        case "rest": {
          if (d.b && typeof d.b === "object") {
            cur.rest = { at: d.at, price: d.price, b: d.b as Record<string, [number, number]> };
            markDirty();
          }
          break;
        }
        case "troops": {
          if (d.troops) {
            cur.troops = d.troops;
            markDirty();
          }
          break;
        }
        case "px":
          if (typeof d.p === "number" && d.p > 0) {
            cur.price = d.p;
            const t = typeof d.ts === "number" ? d.ts : Date.now();
            const last = cur.priceTrail[cur.priceTrail.length - 1];
            if (!last || t > last.t) {
              cur.priceTrail = [...cur.priceTrail, { t, p: d.p }].slice(-3_600);
            }
            markDirty();
          }
          break;
        case "heat":
          if (d.heat?.grid && Array.isArray(d.heat.live)) {
            cur.heat = d.heat;
            markDirty();
          }
          break;
        case "walls":
          cur.walls = Array.isArray(d.walls) ? d.walls : [];
          markDirty();
          break;
        case "liq":
          if (validLiq(d.e)) {
            cur.liquidations = mergeLiqs(cur.liquidations, [d.e]);
            markDirty();
          }
          break;
        case "flow":
          ingestFlow(d);
          break;
        case "cas":
          if (d.cas) {
            cur.casualties = d.cas;
            markDirty();
          }
          break;
        case "ev":
          if (d.ev?.kind) {
            cur.battleEvents = [d.ev, ...cur.battleEvents].slice(0, MAX_BATTLE_EVENTS);
            markDirty();
          }
          break;
        default:
          break;
      }
    };

    const connect = () => {
      if (stoppedRef.current) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") {
        setConnection("offline");
        return;
      }

      clearReconnect();
      disposeSocket();
      setConnection(backoffRef.current > 1000 ? "reconnecting" : "connecting");

      const ws = new EventSource(`/api/frente/lqstream?coin=${coin.toLowerCase()}`);
      wsRef.current = ws;

      ws.onopen = () => {
        if (stoppedRef.current) {
          disposeSocket();
          return;
        }
        backoffRef.current = 1000;
        lastFrameAtRef.current = 0;
      };

      ws.onmessage = (ev) => {
        try {
          const envelope = JSON.parse(String(ev.data)) as
            | { t: "frame"; data: RawMsg | RawMsg[] }
            | { t: "proxy"; state?: string };
          if (envelope.t === "proxy") {
            if (envelope.state === "closed" || envelope.state === "error") {
              connRef.current = "reconnecting";
              dirtyRef.current = true;
            }
            return;
          }
          const parsed = envelope.data;
          if (Array.isArray(parsed)) {
            for (const d of parsed) handleMsg(d);
          } else {
            handleMsg(parsed);
          }
        } catch {
          /* ignore */
        }
      };

      ws.onerror = () => {
        if (skipCloseReconnectRef.current || stoppedRef.current) return;
        setConnection("reconnecting");
      };
    };

    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        clearReconnect();
        disposeSocket();
        setConnection("offline");
      } else if (!stoppedRef.current) {
        backoffRef.current = 1000;
        connect();
      }
    };

    connect();
    document.addEventListener("visibilitychange", onVisibility);

    publishTimer.current = setInterval(() => {
      if (dirtyRef.current) publishNow();
    }, PUBLISH_MS);

    watchdogTimer.current = setInterval(() => {
      if (stoppedRef.current || !wsRef.current) return;
      const silent =
        lastFrameAtRef.current > 0 && Date.now() - lastFrameAtRef.current > PIPE_DEAD_MS;
      if (silent) {
        const wait = backoffRef.current;
        backoffRef.current = Math.min(MAX_BACKOFF_MS, backoffRef.current * 2);
        setConnection("reconnecting");
        clearReconnect();
        reconnectTimer.current = setTimeout(connect, wait);
      }
    }, 5_000);

    return () => {
      stoppedRef.current = true;
      document.removeEventListener("visibilitychange", onVisibility);
      clearReconnect();
      if (publishTimer.current) clearInterval(publishTimer.current);
      if (watchdogTimer.current) clearInterval(watchdogTimer.current);
      disposeSocket();
    };
  }, [coin, supported]);

  return state;
}
