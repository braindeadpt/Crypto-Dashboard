"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { FRENTE_COINS, type FrenteCoin } from "@/lib/frente/coins";
import type { VenueRow, VenueWindow } from "@/lib/frente/venueFlow";
import { formatPct } from "@/lib/format";
import { useVenueBoard, windows } from "./VenueRiver";
import s from "./RiverStudy.module.css";

const pair = ["Binance spot", "Coinbase"];
const position = (name: string) => pair.includes(name) ? pair.indexOf(name) : pair.length;
const kinds = ["spot", "perp"] as const;

export function RiverStudy({ embedded = false }: { embedded?: boolean }) {
  const t = useTranslations("exchanges");
  const tf = useTranslations("fluxos");
  const panel = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [fallback, setFallback] = useState(false);
  const [coin, setCoin] = useState<FrenteCoin>("BTC");
  const [win, setWin] = useState<VenueWindow>("5");
  const [tv, setTv] = useState(false);
  const leave = useCallback(() => {
    setTv(false);
    setFallback(false);
    if (document.fullscreenElement && document.fullscreenElement === panel.current) {
      void document.exitFullscreen().catch(() => undefined);
    }
    trigger.current?.focus({preventScroll:true});
  }, []);
  const enter = async () => {
    setTv(true);
    setFallback(false);
    try {
      if (panel.current?.requestFullscreen) await panel.current.requestFullscreen();
      else setFallback(true);
    } catch {
      setFallback(true);
    }
  };
  useEffect(() => {
    const escape = (e: KeyboardEvent) => { if (tv && e.key === "Escape") leave(); };
    const sync = () => { if (!document.fullscreenElement) leave(); };
    document.addEventListener("keydown", escape);
    document.addEventListener("fullscreenchange", sync);
    return () => {
      document.removeEventListener("keydown", escape);
      document.removeEventListener("fullscreenchange", sync);
    };
  }, [tv, leave]);
  return <div ref={panel} className={`${embedded && !tv ? "" : "obs-shell section-pad"} ${s.study}`} data-tv={tv} id="exchanges">
    <header>
      <h1>{embedded && !tv ? tf("title") : t("title")}</h1>
      <div role="group" aria-label={t("asset")}>
        {FRENTE_COINS.map(c => <button data-testid={`venue-coin-${c}`} key={c} onClick={() => setCoin(c)} aria-pressed={coin === c}>{c}</button>)}
      </div>
      <div role="group" aria-label={t("window")}>
        {windows.map(w => <button data-testid={`venue-window-${w}`} key={w} onClick={() => setWin(w)} aria-pressed={win === w}>{w === "60" ? "1 h" : `${w} min`}</button>)}
      </div>
      <button ref={trigger} data-testid="flow-tv" className={s.tv} aria-pressed={tv} onClick={tv ? leave : enter}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
          <rect x="2" y="4" width="20" height="14" rx="2"/><path d="M7 21h10"/>
        </svg>{t(tv ? "exit" : "tv")}
      </button>
    </header>
    {tv && fallback && <p role="status">{t("fallback")}</p>}
    {embedded && !tv && <nav aria-label={tf("title")}>
      <a href="#exchanges">{t("title")}</a>
      <a href="#caudal">{tf("dailyShort")}</a>
      <a href="#positions">{tf("positions")}</a>
      <a href="#reserves">{tf("reserves")}</a>
    </nav>}
    <Channels key={coin} coin={coin} win={win}/>
    {!embedded && !tv && <Link href="/fluxos#caudal">{t("history")} →</Link>}
  </div>;
}

function Channels({ coin, win }: {coin: FrenteCoin; win: VenueWindow}) {
  const t = useTranslations("exchanges");
  const {root, data, status, time, visible, motion, locale, money, delta, excluded, setExcluded} = useVenueBoard(coin, win);
  const [kind, setKind] = useState<VenueRow["kind"]>("spot");
  const [inspect, setInspect] = useState("");
  const [paused, setPaused] = useState(false);
  const rows = data.rows.filter(r => r.kind === kind).sort((a,b) =>
    position(a.name) - position(b.name) || a.name.localeCompare(b.name));
  const current = rows.find(r => r.name === inspect);
  const largest = Math.max(1,...rows.flatMap(r => [r.sell, r.buy]));
  const total = data[kind];
  const pct = (v: number | null) => v == null ? "—" : formatPct(v,1,locale,false);
  const tone = (v: number) => v > 0 ? "delta-up" : v < 0 ? "delta-down" : "";
  const opposite = data.spot.net * data.perp.net < 0;
  const available = status === "ready" && data.rows.length;
  const source = status === "ready" && !available ? "down" : status;
  return <div ref={root} data-still={paused || motion.subdued || !visible}>
    <div className={s.meta}>
      <span role="status" data-testid="venue-status">liquidate.fun · {time && `${t("capture")} ${time} · `}{t(source)}</span>
      <span>{t("included",{n:data.all.count,total:data.rows.length + data.missing.length})}</span>
      {excluded.length > 0 && <button onClick={() => setExcluded([])}>{t("reset")}</button>}
      {!motion.subdued && <button onClick={() => setPaused(!paused)}>{t(paused ? "resume" : "pause")}</button>}
    </div>
    <div className={s.summary}>
      {kinds.map(k => <button key={k} aria-pressed={kind === k} onClick={() => {setKind(k);setInspect("");}}>
        <span>{t(k)} · {coin} <small>{t("share")} <b data-testid={`${k}-share`}>{pct(data[k].buyPct)}</b></small></span>
        <strong className={tone(data[k].net)}>{data[k].count ? delta(data[k].net) : "—"}</strong>
      </button>)}
    </div>
    <div className={s.note}>
      <b>{opposite ? t("opposite") : t("net")}</b>
      <span>{t("legend")}</span>
    </div>
    <div className={s.labels}><span>▼ {t("sell")} {total.count && money(total.sell) || "—"}</span>
      <b>{t(kind)}</b><span>{total.count && money(total.buy) || "—"} {t("buy")} ▲</span>
    </div>
    <div className={s.river} data-dense={rows.length > 8} style={{"--rows":Math.max(1,rows.length)} as CSSProperties}>
      {!rows.length && <p>{t(status === "waiting" ? status : source === "expired" ? source : "down")}</p>}
      {rows.map((r,i) => {
        const active = !excluded.includes(r.name);
        const side = (dir:"sell"|"buy") => {
          const value = r[dir];
          const bend = ((rows.length - 1) / 2 - i) * 29;
          const path = `M0 20 C 190 20 180 ${20+bend} 320 ${20+bend}`;
          return <span className={s[dir]}>
            <span>{money(value)}</span>
            {value > 0 && active && <svg aria-hidden="true" viewBox="0 0 320 40" preserveAspectRatio="none">
              <path d={path} strokeWidth={Math.max(0.5, 26*value/largest)} opacity=".38"/>
              <path d={path} strokeWidth={Math.min(2.5,26*value/largest)} strokeDasharray="2 26" strokeLinecap="round"/>
            </svg>}
          </span>;
        };
        return <button key={r.name} data-testid={`venue-${r.name}`} aria-expanded={current === r} data-selected={current === r}
          onClick={() => setInspect(current === r ? "" : r.name)}>
          {side("sell")}
          <span className={s.name}>{r.name.replace(/ spot$/i,"")}<small className={tone(r.net)}>{active ? delta(r.net) : t("excluded")}</small></span>
          {side("buy")}
        </button>;
      })}
    </div>
    {current && <div className={s.detail}>
      <b>{current.name} · {t(kind)}</b>
      <span>{t("share")} {pct(current.total ? current.buy/current.total*100 : null)}</span>
      <span>{t("volume")} {money(current.total)}</span>
      <button data-testid="venue-toggle" onClick={() => setExcluded(prev => prev.includes(current.name) ? prev.filter(n => n !== current.name) : [...prev,current.name])}>
        {t(excluded.includes(current.name) ? "include" : "exclude")}
      </button>
      <button onClick={() => setInspect("")}>{t("close")}</button>
    </div>}
    {data.missing.length > 0 && <p>{t("missing")} {data.missing.join(", ")}</p>}
    <details><summary>{t("method")}</summary><p>{t("explain")}</p></details>
  </div>;
}
