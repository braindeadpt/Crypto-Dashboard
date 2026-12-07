"use client";

import { useEffect, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { formatNumber, type FormatLocale } from "@/lib/format";
import type { ForceLiqWindow, ForceLiqEvent } from "@/lib/hooks/useForceLiquidations";
import { FRENTE_COIN_CONFIG, type FrenteCoin } from "@/lib/frente/coins";

/**
 * KILL FEED — liquidações reais reportadas pelo stream da Binance,
 * em tempo real, das cinco moedas da frente.
 *
 * Honestidade permanente: o stream publica no máximo UMA liquidação por
 * símbolo por segundo (a maior) — os totais são limite inferior, e é isso
 * que a nota no rodapé diz. Cascata = nocional de um lado acima do limiar
 * da moeda dentro de 60 segundos.
 */

type FilterId = "all" | "100k" | "1m";
const FILTER_MIN: Record<FilterId, number> = { all: 0, "100k": 100_000, "1m": 1_000_000 };

function symbolToCoin(symbol: string): FrenteCoin | null {
  const hit = symbol.replace("USDT", "");
  return hit in FRENTE_COIN_CONFIG ? (hit as FrenteCoin) : null;
}

export function KillFeedPanel({
  data,
  selectedCoin,
}: {
  data: ForceLiqWindow;
  selectedCoin: FrenteCoin;
}) {
  const t = useTranslations("frente");
  const locale = useLocale();
  const fl: FormatLocale = locale === "pt" ? "pt" : "en";
  const [filter, setFilter] = useState<FilterId>("all");

  // Relógio de 1s — as idades e a janela de cascata precisam de "agora"
  // a avançar; sem tick o painel congelava. Inicial null → referência é
  // o evento mais recente (exacto quando o stream está vivo).
  const [nowMs, setNowMs] = useState<number | null>(null);
  useEffect(() => {
    const iv = setInterval(() => setNowMs(Date.now()), 1000);
    const raf = requestAnimationFrame(() => setNowMs(Date.now()));
    return () => {
      clearInterval(iv);
      cancelAnimationFrame(raf);
    };
  }, []);

  const usd = (n: number) =>
    formatNumber(n, fl, { compact: true, currency: "USD", decimals: 1 });

  // Cascata activa — algum lado acima do limiar da moeda nos últimos 60s.
  const cascades = useMemo(() => {
    const newest = data.events.reduce((m, e) => Math.max(m, e.time), 0);
    const now = nowMs ?? newest;
    const perCoin = new Map<FrenteCoin, { long: number; short: number }>();
    for (const e of data.events) {
      if (now - e.time > 60_000) continue;
      const c = symbolToCoin(e.symbol);
      if (!c) continue;
      const acc = perCoin.get(c) ?? { long: 0, short: 0 };
      acc[e.side] += e.notional;
      perCoin.set(c, acc);
    }
    const hits: { coin: FrenteCoin; side: "long" | "short"; total: number }[] = [];
    for (const [c, acc] of perCoin) {
      const th = FRENTE_COIN_CONFIG[c].cascadeUsd;
      if (acc.long >= th) hits.push({ coin: c, side: "long", total: acc.long });
      if (acc.short >= th) hits.push({ coin: c, side: "short", total: acc.short });
    }
    return hits;
  }, [data.events, nowMs]);

  const feed = useMemo(() => {
    return [...data.events]
      .filter((e) => e.notional >= FILTER_MIN[filter])
      .sort((a, b) => b.time - a.time)
      .slice(0, 40);
  }, [data.events, filter]);

  // O tick re-renderiza 1×/s — as idades andam com o relógio.
  const fmtAge = (time: number) => {
    const ref = nowMs ?? time;
    const sec = Math.max(0, Math.floor((ref - time) / 1000));
    if (sec < 60) return `${sec}s`;
    const min = Math.floor(sec / 60);
    return `${min}m`;
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Cabeçalho — título + ligação + filtro. */}
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-3 pt-2.5">
        <h2 className="font-display text-[0.8125rem] font-medium tracking-tight text-ink">
          {t("feedTitle")}
        </h2>
        <span
          className={`font-mono text-[0.625rem] uppercase tracking-wider ${
            data.connection === "live" ? "text-[var(--phosphor)]" : "text-[var(--stale)]"
          }`}
        >
          {t(`conn.${data.connection}`)}
        </span>
      </div>

      {/* Contadores da janela — medidos, com o aviso de amostra em baixo. */}
      <div className="grid grid-cols-2 gap-2 px-3 pt-2">
        <div>
          <div className="font-mono text-[0.625rem] uppercase tracking-wider text-faint">
            ▼ {t("longsWiped")}
          </div>
          <div className="num text-lead font-semibold text-down">
            {usd(data.longNotional)}
          </div>
        </div>
        <div>
          <div className="font-mono text-[0.625rem] uppercase tracking-wider text-faint">
            ▲ {t("shortsWiped")}
          </div>
          <div className="num text-lead font-semibold text-up">
            {usd(data.shortNotional)}
          </div>
        </div>
      </div>

      {/* Cascatas activas — destaque storm. */}
      {cascades.length > 0 && (
        <div className="mx-3 mt-2 border border-[var(--storm)]/40 bg-[var(--surface-2)] px-2 py-1">
          {cascades.map((c) => (
            <div key={`${c.coin}-${c.side}`} className="flex items-baseline justify-between">
              <span className="font-mono text-[0.625rem] uppercase tracking-wider text-[var(--storm)]">
                {t("cascade")} · {c.coin}
              </span>
              <span className="num text-[0.6875rem] text-ink">{usd(c.total)}</span>
            </div>
          ))}
        </div>
      )}

      {/* Filtro de tamanho. */}
      <div className="flex items-center gap-1 px-3 pt-2">
        {(["all", "100k", "1m"] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            aria-pressed={filter === f}
            className={`border px-1.5 py-0.5 font-mono text-[0.625rem] transition ${
              filter === f
                ? "border-accent text-accent"
                : "border-line text-faint hover:text-muted"
            }`}
          >
            {t(`filter.${f}`)}
          </button>
        ))}
      </div>

      {/* A fita — eventos novos entram com física curta. */}
      <div className="mt-2 min-h-0 flex-1 overflow-y-auto px-3 pb-2">
        {feed.length === 0 ? (
          <p className="pt-4 text-center font-mono text-[0.6875rem] text-faint">
            {/* «À escuta» só quando o pipe está provado vivo — em reconexão
                a mensagem honesta é a da ligação, nunca fingir vigia. */}
            {data.connection === "live" ? t("feedWaiting") : t(`conn.${data.connection}`)}
          </p>
        ) : (
          <ul className="space-y-1">
            {feed.map((e) => (
              <FeedRow key={e.id} e={e} usd={usd} fmtAge={fmtAge} sideLabel={t(e.side === "long" ? "liqLong" : "liqShort")} selected={symbolToCoin(e.symbol) === selectedCoin} />
            ))}
          </ul>
        )}
      </div>

      {/* Nota de amostragem — permanente, nunca escondida. */}
      <p className="border-t border-line px-3 py-1.5 font-mono text-[0.5625rem] leading-snug text-faint">
        {t("feedSampleNote")}
      </p>
    </div>
  );
}

function FeedRow({
  e,
  usd,
  fmtAge,
  sideLabel,
  selected,
}: {
  e: ForceLiqEvent;
  usd: (n: number) => string;
  fmtAge: (t: number) => string;
  sideLabel: string;
  selected: boolean;
}) {
  const coin = symbolToCoin(e.symbol);
  return (
    <li
      className={`feed-row-in flex items-baseline gap-2 border-l-2 py-1 pl-2 pr-1 ${
        e.side === "long" ? "border-l-[var(--down)]" : "border-l-[var(--up)]"
      } ${selected ? "bg-[var(--surface-2)]" : ""}`}
    >
      <span className={`num text-[0.75rem] ${e.side === "long" ? "text-down" : "text-up"}`}>
        {e.side === "long" ? "▼" : "▲"}
      </span>
      <span className="num flex-1 text-[0.8125rem] font-medium text-ink">
        {usd(e.notional)}
      </span>
      <span className="font-mono text-[0.625rem] uppercase tracking-wide text-muted">
        {coin ?? e.symbol}
      </span>
      <span className="sr-only">{sideLabel}</span>
      <span className="num font-mono text-[0.625rem] text-faint">{fmtAge(e.time)}</span>
    </li>
  );
}
