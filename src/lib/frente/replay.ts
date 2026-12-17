import type { WireItem } from "@/lib/data/wire";
import type { FrenteCoin } from "./coins";

const LIMIT = 900;
export type ReplayEvent = {
  at: number;
  source: string;
} & ({ kind: "long" | "short"; usd: number } | { kind: "news"; title: string });

export type Frame = {
  second: number;
  segment: number;
  price?: number;
  tick?: number;
  buy: number;
  sell: number;
  count: number;
  largest?: ReplayEvent & { usd: number };
  news?: ReplayEvent & { title: string };
};

export type Recording = { start: number; frames: (Frame | null)[] };

export function createRecorder() {
  const ring: Frame[] = [];
  let segment = 0;
  let first = Infinity;
  let since = Infinity;
  const second = (ms: number) => Math.floor(ms / 1000);

  function frame(at: number) {
    const s = second(at);
    const old = ring[s % LIMIT];
    if (old?.second === s) return old;
    const next: Frame = { second: s, segment, buy: 0, sell: 0, count: 0 };
    ring[s % LIMIT] = next;
    return next;
  }

  return {
    resume(now: number) {
      first = Math.min(first, second(now));
      since = now;
      segment++;
    },
    quote(at: number, price: number) {
      const f = frame(at);
      if (at >= (f.tick ?? 0)) {
        f.tick = at;
        f.price = price;
      }
    },
    trade(at: number, buy: boolean, usd: number) {
      const f = frame(at);
      if (buy) f.buy += usd;
      else f.sell += usd;
    },
    liquidation(at: number, kind: "long" | "short", usd: number, source: string) {
      const f = frame(at);
      f.count++;
      if (!f.largest || usd > f.largest.usd) f.largest = { at, kind, usd, source };
    },
    headlines(coin: FrenteCoin, items: WireItem[], now: number) {
      for (const item of items) {
        const at = Date.parse(item.publishedAt);
        if (item.kind !== "news" || !item.tags.includes(coin) || !Number.isFinite(at) ||
          at < since || at > now || second(now) - second(at) >= LIMIT) continue;
        const f = frame(at);
        if (!f.news || at < f.news.at) {
          f.news = { kind: "news", title: item.title.slice(0, 240), source: item.source, at };
        }
      }
    },
    snapshot(now: number): Recording | null {
      // Freeze completed seconds only. Later trades must not change an open replay.
      const end = second(now);
      const start = Math.max(first, end - LIMIT + 1);
      if (end - start < 2) return null;
      const frames = Array.from({ length: end - start }, (_, i) => {
        const f = ring[(start + i) % LIMIT];
        return f?.second === start + i ? { ...f } : null;
      });
      return frames.some(Boolean) ? { start, frames } : null;
    },
  };
}
