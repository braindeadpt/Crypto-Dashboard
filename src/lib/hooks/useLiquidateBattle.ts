"use client";

import { useVisiblePoll } from "./useVisiblePoll";
import { appendLiveHeat, type LiveHeatFrame } from "@/lib/frente/liveHeat";
import { liqKey } from "@/lib/frente/lqMerge";
import { openLqStream, type LqStream } from "@/lib/frente/lqStreamClient";
import { isBoardExpired, LQ_STALE_MS } from "@/lib/frente/lqMode";
import { useEffect, useRef, useState } from "react";
import { LQFUN_COINS, type FrenteCoin } from "@/lib/frente/coins";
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
  coin: FrenteCoin;
  fallback: boolean;
  connection: LqConnection;
  price: number | null;
  heat: LqHeatProfile | null;
  heatFrames: LiveHeatFrame[];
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
  venueAt: number | null;
  pressure: LqPressure | null;
  options: LqOptions | null;
  whales: LqWhale[];
  gens: LqWhale[];
  priceTrail: { t: number; p: number }[];
  timeline24h: LqTimelineBucket[];
  priceAt: number | null;
  heatAt: number | null;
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

const EMPTY = (supported: boolean, coin: FrenteCoin): LqBattleState => ({
  supported,
  coin,
  fallback: !supported,
  connection: supported ? "connecting" : "unsupported",
  price: null,
  heat: null,
  heatFrames: [],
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
  venueAt: null,
  pressure: null,
  options: null,
  whales: [],
  gens: [],
  priceTrail: [],
  timeline24h: [],
  priceAt: null,
  heatAt: null,
  lastMessageAt: null,
});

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
    const e: LqLiquidation = { ...raw, id: liqKey(raw) };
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

function isObj(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

function isNum(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

function asObj<T extends object>(v: T | undefined): T | null {
  return isObj(v) ? v : null;
}

function cleanCas(cas: LqCasualties | undefined): LqCasualties | null {
  if (!isObj(cas)) return null;
  const total = (n: unknown) => (isNum(n) && n >= 0 ? n : undefined);
  return { ...cas, L24: total(cas.L24), S24: total(cas.S24) };
}

function validHeat(heat: LqHeatProfile | undefined): heat is LqHeatProfile {
  return !!heat?.grid && Array.isArray(heat.live) && Array.isArray(heat.levels);
}

function validFlowPayload(raw: {
  b?: unknown;
  s?: unknown;
  n?: unknown;
  nb?: unknown;
  ns?: unknown;
  sb?: unknown;
  ss?: unknown;
  sn?: unknown;
  prem?: unknown;
  big?: unknown;
  w?: unknown;
}): boolean {
  return (
    isNum(raw.b) ||
    isNum(raw.s) ||
    isNum(raw.n) ||
    isNum(raw.nb) ||
    isNum(raw.ns) ||
    isNum(raw.sb) ||
    isNum(raw.ss) ||
    isNum(raw.sn) ||
    isNum(raw.prem) ||
    Array.isArray(raw.big) ||
    isObj(raw.w)
  );
}

function validKnownPayload(d: RawMsg): boolean {
  switch (d.t) {
    case "snap":
      return !!(
        (isNum(d.price) && d.price > 0) ||
        validHeat(d.heat) ||
        Array.isArray(d.walls) ||
        Array.isArray(d.liqs) ||
        isObj(d.cas) ||
        (d.flow && validFlowPayload(d.flow)) ||
        isObj(d.troops) ||
        isObj(d.rest) ||
        isObj(d.opt) ||
        Array.isArray(d.whales) ||
        Array.isArray(d.gens) ||
        Array.isArray(d.events)
      );
    case "gens":
      return Array.isArray(d.whales) || Array.isArray(d.gens);
    case "options":
      return isObj(d.o);
    case "intel":
      return isObj(d.vflow) || isObj(d.pressure);
    case "vflow":
      return isObj(d.v);
    case "pressure":
      return isObj(d.p) && isNum((d.p as LqPressure).score);
    case "rest":
      return isObj(d.b);
    case "troops":
      return isObj(d.troops);
    case "px":
      return isNum(d.p) && d.p > 0;
    case "heat":
      return validHeat(d.heat);
    case "walls":
      return Array.isArray(d.walls);
    case "liq":
      return validLiq(d.e);
    case "flow":
      return validFlowPayload(d);
    case "cas":
      return isObj(d.cas);
    case "ev":
      return typeof d.ev?.kind === "string" && d.ev.kind.length > 0;
    default:
      return false;
  }
}

export function useLiquidateBattle(coin: FrenteCoin, enabled = true): LqBattleState {
  const supported = LQFUN_COINS.includes(coin);
  const [state, setState] = useState<LqBattleState>(() => EMPTY(supported, coin));

  const stateRef = useRef(state);
  const dirtyRef = useRef(false);
  const wsRef = useRef<LqStream | null>(null);
  const connRef = useRef<LqConnection>(state.connection);
  const backoffRef = useRef(1000);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const publishTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const watchdogTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const stoppedRef = useRef(false);
  const lastFrameAtRef = useRef(0);
  const generationRef = useRef(0);

  useEffect(() => {
    const initial = EMPTY(supported, coin);
    stateRef.current = initial;
    connRef.current = initial.connection;
    lastFrameAtRef.current = 0;
    backoffRef.current = 1000;
    dirtyRef.current = true;
    const reset = setTimeout(() => setState({ ...initial }), 0);
    return () => clearTimeout(reset);
  }, [coin, supported]);

  // Refill missing seconds after tab suspension and during a quiet stream.
  useVisiblePoll(async (signal) => {
    await fetch(`/api/frente/lqtrail?coin=${coin}`, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { ticks?: { t: number; p: number }[]; timeline?: LqTimelineBucket[] } | null) => {
        if (signal.aborted || !d || stateRef.current.coin !== coin) return;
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
  }, 60_000, supported && enabled, true, coin);

  useEffect(() => {
    if (!supported || !enabled) return;
    stoppedRef.current = false;
    const startedAt = Date.now();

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

    const expireBoard = (now: number) => {
      const conn = connRef.current;
      const down = conn === "offline" || conn === "unsupported";
      if (!down && !isBoardExpired(now, startedAt, stateRef.current.lastMessageAt)) return;
      const cur = stateRef.current;
      if (cur.fallback) return;
      if (conn === "live") connRef.current = "reconnecting";
      const clean = EMPTY(supported, coin);
      clean.connection = connRef.current;
      clean.fallback = true;
      clean.priceTrail = cur.priceTrail;
      // Preserve dated observations for this asset, never the current heat.
      clean.heatFrames = cur.heatFrames;
      clean.timeline24h = cur.timeline24h;
      stateRef.current = clean;
      markDirty();
    };

    const setConnection = (connection: LqConnection) => {
      connRef.current = connection;
      if (connection === "offline") expireBoard(Date.now());
      markDirty();
    };

    const clearReconnect = () => {
      if (reconnectTimer.current) {
        clearTimeout(reconnectTimer.current);
        reconnectTimer.current = null;
      }
    };

    const disposeSocket = () => {
      generationRef.current += 1;
      const ws = wsRef.current;
      wsRef.current = null;
      if (!ws) return;
      try {
        ws.close();
      } catch {
        /* ignore */
      }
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

    const handleMsg = (d: RawMsg, at: number): boolean => {
      if (!d || (d.c && d.c !== coin) || (d.coin && d.coin !== coin)) return false;
      const now = Date.now();
      expireBoard(now);
      if (!validKnownPayload(d) || now - at > LQ_STALE_MS) return false;

      lastFrameAtRef.current = at;
      connRef.current = "live";
      const cur = stateRef.current;
      cur.lastMessageAt = at;
      cur.fallback = false;
      markDirty();

      switch (d.t) {
        case "snap": {
          // O "snap" é o quadro inteiro: omissões são ausência, não valores a conservar.
          cur.price = isNum(d.price) && d.price > 0 ? d.price : null;
          cur.priceAt = cur.price == null ? null : at;
          if (cur.price != null && !cur.priceTrail.length) cur.priceTrail = [{ t: at, p: cur.price }];
          cur.heat = validHeat(d.heat) ? d.heat : null;
          cur.heatAt = cur.heat ? at : null;
          if (cur.heat) cur.heatFrames = appendLiveHeat(cur.heatFrames, at, cur.heat, now);
          cur.walls = Array.isArray(d.walls) ? d.walls : [];
          if (Array.isArray(d.liqs)) cur.liquidations = mergeLiqs(cur.liquidations, d.liqs);
          cur.flowFrames = [];
          cur.flowBuckets = [];
          cur.flowWindows = {};
          cur.premium = null;
          if (d.flow && validFlowPayload(d.flow)) ingestFlow(d.flow);
          cur.casualties = cleanCas(d.cas);
          cur.troops = asObj(d.troops);
          cur.rest = asObj(d.rest);
          const opt = asObj(d.opt);
          cur.options = opt
            ? {
                ts: opt.ts,
                pain: typeof opt.pain === "number" ? opt.pain : null,
                exp: opt.exp ?? null,
                flip: typeof opt.flip === "number" ? opt.flip : null,
                strikes: Array.isArray(opt.k) ? opt.k : [],
              }
            : null;
          cur.whales = Array.isArray(d.whales) ? d.whales : [];
          cur.gens = Array.isArray(d.gens) ? d.gens : [];
          cur.battleEvents = Array.isArray(d.events) ? d.events.slice(0, MAX_BATTLE_EVENTS) : [];
          cur.vflow = {};
          cur.venueAt = null;
          cur.pressure = null;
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
          cur.vflow = asObj(d.vflow) ?? cur.vflow;
          if (isObj(d.vflow)) cur.venueAt = at;
          cur.pressure = asObj(d.pressure) ?? cur.pressure;
          markDirty();
          break;
        }
        case "vflow": {
          if (d.v) {
            cur.vflow = d.v;
            cur.venueAt = at;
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
          if (isObj(d.b)) {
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
            const t = isNum(d.ts) && d.ts > 0 && d.ts <= now ? d.ts : at;
            if (cur.priceAt != null && t < cur.priceAt) break;
            cur.price = d.p;
            cur.priceAt = t;
            const last = cur.priceTrail[cur.priceTrail.length - 1];
            if (!last || t > last.t) {
              cur.priceTrail = [...cur.priceTrail, { t, p: d.p }].slice(-3_600);
            }
            markDirty();
          }
          break;
        case "heat":
          if (validHeat(d.heat)) {
            cur.heat = d.heat;
            cur.heatAt = at;
            cur.heatFrames = appendLiveHeat(cur.heatFrames, at, d.heat, now);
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
        case "cas": {
          const cas = cleanCas(d.cas);
          if (cas) {
            cur.casualties = cas;
            markDirty();
          }
          break;
        }
        case "ev":
          if (d.ev?.kind) {
            cur.battleEvents = [d.ev, ...cur.battleEvents].slice(0, MAX_BATTLE_EVENTS);
            markDirty();
          }
          break;
        default:
          break;
      }
      return true;
    };

    const connect = () => {
      if (stoppedRef.current) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") {
        setConnection("offline");
        return;
      }

      clearReconnect();
      disposeSocket();
      const generation = ++generationRef.current;
      setConnection(backoffRef.current > 1000 ? "reconnecting" : "connecting");

      let gotData = false;
      wsRef.current = openLqStream(coin, {
        onOpen: () => {
          if (generation !== generationRef.current) return;
          if (stoppedRef.current) {
            disposeSocket();
            return;
          }
          lastFrameAtRef.current = 0;
        },
        onMessage: (m, at) => {
          if (generation !== generationRef.current || stoppedRef.current) return;
          let accepted = false;
          try {
            accepted = handleMsg(m as RawMsg, at);
          } catch {
            /* mensagem malformada — ignorar */
          }
          // A espera só volta ao mínimo com dados aceites: ligar e cair logo não conta.
          if (accepted && !gotData) {
            gotData = true;
            backoffRef.current = 1000;
          }
        },
        onInterrupted: () => {
          if (generation === generationRef.current && !stoppedRef.current) setConnection("reconnecting");
        },
      });
    };

    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        clearReconnect();
        disposeSocket();
        setConnection("offline");
      } else if (!stoppedRef.current && !wsRef.current) {
        backoffRef.current = 1000;
        connect();
      }
    };

    connect();
    document.addEventListener("visibilitychange", onVisibility);

    publishTimer.current = setInterval(() => {
      expireBoard(Date.now());
      const current = stateRef.current;
      if (current.venueAt && Date.now() - current.venueAt > LQ_STALE_MS) {
        current.venueAt = null;
        current.vflow = {};
        markDirty();
      }
      if (dirtyRef.current) publishNow();
    }, PUBLISH_MS);

    watchdogTimer.current = setInterval(() => {
      // Com fotografias, passar 30 s sem mensagens é o normal.
      if (stoppedRef.current || !wsRef.current || wsRef.current.bursty) return;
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
  }, [coin, supported, enabled]);

  return state.coin === coin ? state : EMPTY(supported, coin);
}
