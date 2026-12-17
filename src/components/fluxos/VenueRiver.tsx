"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { type FrenteCoin } from "@/lib/frente/coins";
import { LQ_SNAPSHOT_MS } from "@/lib/frente/lqMode";
import { snapshotAgeMs } from "@/lib/frente/lqStreamClient";
import type { LqSnapshot } from "@/lib/frente/lqSnapshot";
import { venueFlow, type VenueWindow } from "@/lib/frente/venueFlow";
import { formatNumber } from "@/lib/format";
import { useVisiblePoll } from "@/lib/hooks/useVisiblePoll";
import { useMotion } from "@/lib/motion/useMotion";

export const windows: VenueWindow[] = ["1", "5", "15", "30", "60"];

export function useVenueBoard(coin: FrenteCoin, win: VenueWindow) {
  const locale = useLocale() === "pt" ? "pt" : "en";
  const motion = useMotion();
  const [excluded, setExcluded] = useState<string[]>([]);
  const [snapshot, setSnapshot] = useState<{at: number; expires: number; raw: unknown} | null>(null);
  const [status, setStatus] = useState<"waiting" | "ready" | "expired" | "down">("waiting");
  const root = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(root.current!);
    return () => observer.disconnect();
  }, []);
  useVisiblePoll(async signal => {
    try {
      const res = await fetch(`/api/frente/lqsnap?coin=${coin.toLowerCase()}`, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]),
      });
      if (!res.ok) throw Error();
      const {at, msgs}: LqSnapshot = await res.json();
      if (signal.aborted) return;
      const server = Date.parse(res.headers.get("date") ?? "");
      const now = Date.now();
      if (!Number.isFinite(at) || at <= 0 || at > (Number.isFinite(server) ? server : now) + 5000) throw Error();
      const age = Number.isFinite(server) ? snapshotAgeMs(at, res.headers) : now - at;
      const expires = now + 90_000 - age;
      const raw = msgs.find(m => m.t === "intel" && (!m.c || m.c === coin) && (!m.coin || m.coin === coin))?.vflow;
      setSnapshot({at, expires, raw});
      setStatus(expires <= now ? "expired" : raw ? "ready" : "down");
    } catch {
      if (!signal.aborted) setStatus("down");
    }
  }, LQ_SNAPSHOT_MS, visible, true);
  useEffect(() => {
    if (!snapshot || status !== "ready") return;
    const timer = setTimeout(() => setStatus("expired"), Math.max(0, snapshot.expires - Date.now()));
    return () => clearTimeout(timer);
  }, [snapshot, status]);
  const data = venueFlow(status === "ready" ? snapshot?.raw : null, win, excluded);
  const money = (n: number) => formatNumber(n, locale, {currency:"USD", compact:true, decimals:1});
  const delta = (n: number) => `${n < 0 ? "▼" : n > 0 ? "▲" : ""} ${money(Math.abs(n))}`;
  const time = snapshot && new Date(snapshot.at).toLocaleTimeString(locale === "pt" ? "pt-PT" : "en-GB", {timeZone:"Europe/Lisbon"});
  return { data, status, time, root, visible, motion, money, delta, locale, excluded, setExcluded } as const;
}
