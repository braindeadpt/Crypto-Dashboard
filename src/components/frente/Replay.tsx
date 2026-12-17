"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { formatNumber } from "@/lib/format";
import type { FrenteCoin } from "@/lib/frente/coins";
import type { Recording, ReplayEvent } from "@/lib/frente/replay";

// The path and event tracks stay fixed. Only the playhead moves.
const Tracks = memo(function Tracks({ frames }: Recording) {
  const prices = frames.flatMap((f) => f?.price == null ? [] : [f.price]);
  const low = Math.min(...prices);
  const span = Math.max(...prices) - low;
  const peak = Math.max(...frames.map((f) => Math.max(f?.buy ?? 0, f?.sell ?? 0))) || 1;
  const step = 1000 / frames.length;
  const lines: string[] = [];
  const buys: string[] = [];
  const sells: string[] = [];
  const points: string[] = [];
  const events: string[] = [];
  const news: string[] = [];
  frames.forEach((f, i) => {
    if (!f) return;
    const x = (i + .5) * step;
    if (f.price != null) {
      const y = span ? 123 - 96 * (f.price - low) / span : 75;
      const prev = frames[i - 1];
      lines.push(`${prev?.price != null && prev.segment === f.segment ? "L" : "M"}${x} ${y}`);
      points.push(`M${x} ${y}h.01`);
    }
    if (f.buy) buys.push(`M${x} 184v-${33 * f.buy / peak}`);
    if (f.sell) sells.push(`M${x} 184v${33 * f.sell / peak}`);
    if (f.largest) events.push(`M${x} 4v${f.count > 1 ? 19 : 10}`);
    if (f.news) news.push(`M${x} 134v10`);
  });
  return (
    <svg aria-hidden="true" viewBox="0 0 1000 222" preserveAspectRatio="none" fill="none">
      <path d="M0 27H1000M0 75H1000M0 123H1000M0 184H1000" stroke="var(--wz-border-hi)" />
      <g stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <path vectorEffect="non-scaling-stroke" d={lines.join("")} />
        <path vectorEffect="non-scaling-stroke" d={points.join("")} />
      </g>
      <g strokeWidth={Math.min(32, step * .82)}>
        <path d={buys.join("")} stroke="var(--wz-up)" />
        <path d={sells.join("")} stroke="var(--wz-down)" />
      </g>
      <path vectorEffect="non-scaling-stroke" d={events.join("")} stroke="var(--wz-amber)" strokeWidth="4" />
      <path vectorEffect="non-scaling-stroke" d={news.join("")} stroke="var(--wz-muted)" strokeWidth="5" />
    </svg>
  );
});

export function Replay({ recording, venue, coin, close }: {
  recording: Recording; venue: string; coin: FrenteCoin; close: () => void;
}) {
  const t = useTranslations("frente");
  const fl = useLocale() === "pt" ? "pt" : "en";
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [playing, setPlaying] = useState(false);
  const { frames, start } = recording;
  const end = frames.length - 1;
  const frame = frames[index];
  const clock = useMemo(() => new Intl.DateTimeFormat(fl === "pt" ? "pt-PT" : "en-GB", {
    timeZone: "Europe/Lisbon", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }), [fl]);
  const events = useMemo(() => {
    const items: { event: ReplayEvent; i: number; count: number }[] = [];
    frames.forEach((f, i) => {
      if (f?.largest) items.push({ event: f.largest, i, count: f.count });
      if (f?.news) items.push({ event: f.news, i, count: 1 });
    });
    return items.sort((a, b) => a.event.at - b.event.at);
  }, [frames]);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    const hide = () => { if (document.hidden) setPlaying(false); };
    document.addEventListener("visibilitychange", hide);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      el.close();
    };
  }, []);
  const running = playing && index < end;
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setIndex((i) => Math.min(end, i + 1)), 1000 / speed);
    return () => clearInterval(id);
  }, [running, speed, end]);
  function seek(i: number) {
    setPlaying(false);
    setIndex(i);
  }
  const time = (i: number) => clock.format((start + i) * 1000);
  const usd = (v: number) => formatNumber(v, fl, { compact: true, currency: "USD", decimals: 2 });
  const hasTrades = frame && frame.buy + frame.sell > 0;
  return (
    <dialog className="cl-replay" ref={dialog} aria-labelledby="replay-title"
      onClose={(e) => { if (!e.currentTarget.open) close(); }}>
      <header>
        <h2 id="replay-title"><span>{t("replay.title")}</span> {coin}</h2>
        <button data-testid="replay-live" onClick={() => dialog.current?.close()}>{t("replay.live")} ↗</button>
      </header>
      <div className="cl-replay-layout">
        <section>
          <div className="cl-replay-stamp">
            <div><small>{t("session.city")} · {venue}</small><b>{time(index)}</b></div>
            <div><small>{t("replay.price")}</small><b>{frame?.price != null ? formatNumber(frame.price, fl, { currency: "USD", decimals: 4 }) : "—"}</b></div>
          </div>
          <div className="cl-replay-track">
            <Tracks {...recording} />
            <i style={{ transform: `translateX(${100 * (index + .5) / frames.length}%)` }} />
          </div>
          <div className="cl-replay-volume">
            <span>{frame ? t("replay.flow") : t("replay.gap")}</span>
            <b className="is-up">▲ {hasTrades ? usd(frame.buy) : "—"}</b>
            <b className="is-down">▼ {hasTrades ? usd(frame.sell) : "—"}</b>
          </div>
          <input type="range" min={0} max={end} value={index} data-testid="replay-range"
            aria-label={t("replay.seek")} aria-valuetext={time(index)} onChange={(e) => seek(e.currentTarget.valueAsNumber)} />
          <div className="cl-replay-times"><span>{time(0)}</span><span>{time(end)}</span></div>
          <div className="cl-replay-controls">
            <button data-testid="replay-play" onClick={() => {
              if (index === end) setIndex(0);
              setPlaying(!running);
            }}>{running ? `Ⅱ ${t("replay.pause")}` : `▶ ${t("replay.play")}`}</button>
            {[1, 2, 4].map((v) => <button key={v} aria-pressed={speed === v} onClick={() => setSpeed(v)}>{v}×</button>)}
          </div>
          <p>{t("replay.hint")}</p>
        </section>
        <aside>
          <h3>{t("replay.events")}</h3>
          {!events.length && <p>{t("replay.empty")}</p>}
          {events.map(({ event, count, i }) => (
            <button key={`${i}:${event.kind}`} aria-current={index === i ? "time" : undefined} onClick={() => seek(i)}>
              <small>{time(i)} · {event.source}</small>
              {event.kind === "news" ? `${t("replay.news")} · ${event.title}` :
                `${count > 1 ? `${t("replay.burst", { count })} · ` : ""}${event.kind === "long" ? "▼ LONG" : "▲ SHORT"} · ${usd(event.usd)}`}
            </button>
          ))}
        </aside>
      </div>
    </dialog>
  );
}
