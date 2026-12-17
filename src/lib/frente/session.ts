import type { FrenteCoin } from "./coins";
import type { LqBattleEvent, LqLiquidation } from "@/lib/hooks/useLiquidateBattle";
import { LQ_STALE_MS } from "./lqMode";
import { createRecorder } from "./replay";
import type { WireItem } from "@/lib/data/wire";

type Quote = { value: number; at: number; source: string };
type Sample = {
  quote: Quote | null;
  boardAt: number | null;
  direct: boolean;
  flow: boolean;
  board: readonly LqLiquidation[];
  live: readonly LqLiquidation[];
  walls: readonly LqBattleEvent[];
};

export type SessionTrade = {
  id: number;
  time: number;
  usd: number;
  buy: boolean;
};

function start(at: number) {
  return {
    at, until: at, elapsed: 0, interruptions: 0,
    entry: null as Quote | null, current: null as Quote | null,
    buys: 0, sells: 0, tradedAt: 0, pressure: [] as { at: number; buys: number; sells: number }[],
    longs: 0, shorts: 0, count: 0, largest: null as LqLiquidation | null,
    pulled: 0, pulledAt: 0, boardAt: null as number | null,
    direct: false, flow: false, sawLiqFeed: false, sawBoard: false,
  };
}

export type SessionReading = ReturnType<typeof start>;

/** One open observation interval. Only totals survive a switch or a hidden tab. */
export function createSessionBook() {
  const records = new Map<FrenteCoin, SessionReading>();
  const recordings = new Map<FrenteCoin, ReturnType<typeof createRecorder>>();
  let active: FrenteCoin | null = null;
  let since = 0;
  let baseline: number | null = null;
  let lastTradeId = -1;
  const seen = new Map<string, number>();
  const tradeIds = new Map<number, number>();
  let pruneAt = 0;

  function pause(now: number) {
    if (active == null) return;
    const r = records.get(active)!;
    r.elapsed += Math.max(0, now - since);
    r.until = now;
    r.current = null;
    r.flow = r.direct = false;
    r.boardAt = null;
    active = null;
    seen.clear();
    tradeIds.clear();
  }

  function resume(coin: FrenteCoin, now: number) {
    if (active === coin) return;
    pause(now);
    const existing = records.get(coin);
    if (existing && existing.elapsed > 0) existing.interruptions++;
    else records.set(coin, start(now));
    active = coin;
    if (!recordings.has(coin)) recordings.set(coin, createRecorder());
    recordings.get(coin)!.resume(now);
    since = now;
    baseline = null;
    lastTradeId = -1;
    pruneAt = now;
  }

  function trade(coin: FrenteCoin, e: SessionTrade, now: number) {
    if (coin !== active || e.time < since || e.time > now || now - e.time > 12_000 ||
      !Number.isFinite(e.time) || !Number.isSafeInteger(e.id) || !Number.isFinite(e.usd) || e.usd <= 0) return;
    // Binance aggregate IDs are sequential. Hyperliquid trade IDs are not.
    if (coin === "HYPE") {
      if (tradeIds.has(e.id)) return;
      tradeIds.set(e.id, e.time);
    } else {
      if (e.id <= lastTradeId) return;
      lastTradeId = e.id;
    }
    const r = records.get(coin)!;
    recordings.get(coin)!.trade(e.time, e.buy, e.usd);
    if (e.buy) r.buys += e.usd;
    else r.sells += e.usd;
    r.tradedAt = Math.max(r.tradedAt, e.time);
    const at = Math.floor(e.time / 15_000) * 15_000;
    let bucket = r.pressure.find((item) => item.at === at);
    if (!bucket) {
      bucket = { at, buys: 0, sells: 0 };
      r.pressure.push(bucket);
      if (r.pressure.length > 12) r.pressure.shift();
    }
    if (e.buy) bucket.buys += e.usd;
    else bucket.sells += e.usd;
  }

  function update(coin: FrenteCoin, s: Sample, now: number) {
    if (coin !== active) return;
    const r = records.get(coin)!;
    if (now >= pruneAt) {
      for (const [id, at] of seen) if (now - at > LQ_STALE_MS) seen.delete(id);
      for (const [id, at] of tradeIds) if (now - at > 12_000) tradeIds.delete(id);
      pruneAt = now + 5_000;
    }
    const lost = (r.direct && !s.direct) || (r.flow && !s.flow) || (r.boardAt != null && s.boardAt == null);
    if (lost) {
      r.interruptions++;
    }
    r.direct = s.direct;
    r.flow = s.flow;
    r.boardAt = s.boardAt;
    r.sawBoard ||= baseline != null && s.boardAt != null && s.boardAt > baseline && s.boardAt >= since;
    r.sawLiqFeed ||= s.direct || r.sawBoard;
    r.current = s.quote && s.quote.at >= since && s.quote.at <= now && s.quote.value > 0 &&
      Number.isFinite(s.quote.value) ? s.quote : null;
    r.entry ??= r.current;
    const recorder = recordings.get(coin)!;
    if (r.current && now - r.current.at <= 15_000) recorder.quote(r.current.at, r.current.value);

    function accept(id: string, at: number, baseline: boolean) {
      if (!Number.isFinite(at) || at < since || at > now || now - at > LQ_STALE_MS || seen.has(id)) return false;
      seen.set(id, at);
      return !baseline;
    }
    function add(e: LqLiquidation, baseline: boolean) {
      if (e.est || !(e.usd > 0) || !Number.isFinite(e.usd) || !accept(e.id, e.ts, baseline)) return;
      r.count++;
      recorder.liquidation(e.ts, e.side, e.usd, e.venue);
      if (e.side === "long") r.longs += e.usd;
      else r.shorts += e.usd;
      if (!r.largest || e.usd > r.largest.usd) r.largest = e;
    }
    if (s.direct) for (const e of s.live) add(e, false);
    if (s.boardAt != null) {
      for (const e of s.board) add(e, baseline == null);
      for (const e of s.walls) {
        if (e.kind !== "wall_pulled" || e.est || e.ts == null) continue;
        if (!accept(`wall:${e.ts}:${e.side}:${e.p}:${e.usd}`, e.ts, baseline == null)) continue;
        r.pulled++;
        r.pulledAt = Math.max(r.pulledAt, e.ts);
      }
    }
    baseline = s.boardAt;
  }

  function read(coin: FrenteCoin, now: number) {
    const r = records.get(coin);
    if (!r) return null;
    const current = r.current && now - r.current.at <= 15_000
      ? r.current : null;
    return { ...r, current, elapsed: r.elapsed + (active === coin ? Math.max(0, now - since) : 0),
      until: active === coin ? now : r.until, pressure: r.pressure.map((item) => ({ ...item })) };
  }
  function headlines(items: WireItem[]) {
    if (active) recordings.get(active)!.headlines(active, items, Date.now());
  }
  function replay(coin: FrenteCoin, now: number) {
    return recordings.get(coin)?.snapshot(now) ?? null;
  }
  return { resume, pause, update, trade, read, headlines, replay };
}
