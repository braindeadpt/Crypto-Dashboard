"use client";

import { useEffect, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { formatNumber, formatPct } from "@/lib/format";
import { FRENTE_COIN_CONFIG, type FrenteCoin } from "@/lib/frente/coins";
import type { createSessionBook, SessionReading } from "@/lib/frente/session";
import type { Recording } from "@/lib/frente/replay";

function duration(ms: number) {
  const s = Math.floor(ms / 1000);
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60]
    .map((v) => String(v).padStart(2, "0")).join(":");
}

export function SessionPanel({ book, coin, venue, onReplay }: {
  onReplay: (clip: Recording) => void;
  book: ReturnType<typeof createSessionBook>;
  coin: FrenteCoin;
  venue: string;
}) {
  const t = useTranslations("frente");
  const fl = useLocale() === "pt" ? "pt" : "en";
  const [r, setReading] = useState<SessionReading | null>(null);
  const [waiting, setWaiting] = useState(false);
  const clock = useMemo(() => new Intl.DateTimeFormat(fl === "pt" ? "pt-PT" : "en-GB", {
    hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "Europe/Lisbon", hourCycle: "h23",
  }), [fl]);
  useEffect(() => {
    const refresh = () => {
      if (!document.hidden) setReading(book.read(coin, Date.now()));
    };
    const id = setInterval(refresh, 1000);
    const first = requestAnimationFrame(refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      cancelAnimationFrame(first);
      clearInterval(id);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [book, coin]);
  if (!r) return null;

  const money = (v: number | null) => v == null ? "—" : formatNumber(v, fl, { currency: "USD", compact: true, decimals: 2 });
  const price = (v: number) => formatNumber(v, fl, { currency: "USD", decimals: FRENTE_COIN_CONFIG[coin].priceDecimals });
  const change = r.current && r.entry ? (r.current.value / r.entry.value - 1) * 100 : null;
  const at = Math.floor(r.until / 15_000) * 15_000;
  const coverage = r.boardAt != null && r.direct && r.flow;
  return (
    <section className="cl-session" data-testid="session-panel" tabIndex={0} aria-label={t("session.title")}>
      <header>
        <small>{coin} · {clock.format(r.at)} — {clock.format(r.until)} · {t("session.city")}</small>
        <h2>{t("session.title")}</h2>
        <div><span>{t("session.visible")}</span><b>{duration(r.elapsed)}</b></div>
        <small className={r.interruptions || !coverage ? "cl-session-warning" : ""}>
          {t("session.gaps", { n: r.interruptions })}{!coverage && ` · ${t("session.partial")}`}
        </small>
        <button type="button" className="cl-open-replay" data-testid="open-replay" aria-haspopup="dialog"
          onClick={() => {
            const clip = book.replay(coin, Date.now());
            setWaiting(!clip);
            if (clip) onReplay(clip);
          }}>{t("replay.open")} <span aria-hidden="true">↶</span></button>
        {waiting && <small role="status">{t("replay.wait")}</small>}
      </header>
      <section>
        <div><h3>{t("session.change")}</h3>
          <strong className={change == null || change === 0 ? "" : change > 0 ? "is-up" : "is-down"}>
            {change == null ? "—" : `${change > 0 ? "▲ " : change < 0 ? "▼ " : ""}${formatPct(change, 2, fl)}`}
          </strong>
        </div>
        <div className="cl-session-prices">
          {[r.entry, r.current].map((quote, i) => (
            <span key={i}>
              <small>{t(i ? "session.now" : "session.start")}</small>
              <b>{quote ? price(quote.value) : "—"}</b>
              <small>{quote ? `${quote.source} · ${clock.format(quote.at)}` : t("session.waiting")}</small>
            </span>
          ))}
        </div>
      </section>
      <section>
        <div><h3>{t("session.flow")}</h3><small>{venue} · {r.tradedAt ? clock.format(r.tradedAt) : t("session.waiting")}</small></div>
        <div><span>▲ {t("desk.buys")}</span><b data-testid="session-buy" className="is-up">{money(r.tradedAt ? r.buys : null)}</b></div>
        <div><span>▼ {t("desk.sells")}</span><b data-testid="session-sell" className="is-down">{money(r.tradedAt ? r.sells : null)}</b></div>
        <div><span>{t("session.delta")}</span><b>{money(r.tradedAt ? r.buys - r.sells : null)}</b></div>
        {r.tradedAt > 0 && <>
          <div className="cl-session-bars">
            {Array.from({ length: 12 }, (_, i) => {
              const time = at - (11 - i) * 15_000;
              const bin = r.pressure.find((b) => b.at === time);
              if (!bin) return <i key={time} aria-hidden="true" />;
              const share = bin.buys / (bin.buys + bin.sells);
              const label = `${clock.format(time)} · ${t("desk.buys")} ${formatPct(share * 100, 1, fl, false)}`;
              return <i key={time} role="img" aria-label={label} title={label}>
                <i style={{ height: `${share * 100}%` }} />
              </i>;
            })}
          </div>
          <small>{t("session.history")}</small>
        </>}
      </section>
      <section>
        <div><h3>{t("session.liqs")}</h3><b data-testid="session-count">{r.sawLiqFeed ? r.count : "—"}</b></div>
        <div><span>▼ {t("vitalLongs")}</span><b className="is-down">{money(r.sawLiqFeed ? r.longs : null)}</b></div>
        <div><span>▲ {t("vitalShorts")}</span><b className="is-up">{money(r.sawLiqFeed ? r.shorts : null)}</b></div>
        <div><span>{t("session.largest")}</span><b data-testid="session-largest">{money(r.largest?.usd ?? null)}</b></div>
        {r.largest && <small>{r.largest.side.toUpperCase()} · {r.largest.venue} · {clock.format(r.largest.ts)}</small>}
        <div title={t("session.wallNote")}><span>{t("session.walls")}</span><b>{r.sawBoard ? r.pulled : "—"}</b></div>
        {r.pulledAt > 0 && <small>liquidate.fun · {clock.format(r.pulledAt)}</small>}
      </section>
      <footer>
        <h3>{t("session.coverage")}</h3>
        <div><span>liquidate.fun</span><small>{r.boardAt ? clock.format(r.boardAt) : t("session.none")}</small></div>
        <div><span>Binance · {t("desk.liqs")}</span><small>{t(r.direct ? "session.direct" : "session.none")}</small></div>
        <div><span>{venue} · {t("desk.trades")}</span><small>{t(r.flow ? "session.direct" : "session.none")}</small></div>
        <p>{t("session.note")}</p>
      </footer>
    </section>
  );
}
