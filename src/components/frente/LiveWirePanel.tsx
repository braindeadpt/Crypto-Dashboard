"use client";

import { ControlIcon } from "@/components/brand/ControlIcon";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { WireFeed, WireItem } from "@/lib/data/wire";
import type { FrenteCoin } from "@/lib/frente/coins";
import { useVisiblePoll } from "@/lib/hooks/useVisiblePoll";

type WireFilter = "all" | "news" | "social" | "breaking";

function formatRelative(iso: string, nowMs: number, isPt: boolean): string {
  const diffSec = Math.max(0, Math.floor((nowMs - Date.parse(iso)) / 1000));
  if (diffSec < 60) return isPt ? "agora" : "now";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return isPt ? `há ${mins}m` : `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return isPt ? `há ${hrs}h` : `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return isPt ? `há ${days}d` : `${days}d ago`;
}

/**
 * LIVE WIRE — coluna direita de notícias e tweets/posts em tempo real.
 * Semedeado via SSR, actualiza a cada 45s via /api/wire (pausa quando
 * o utilizador passa o rato ou oculta o separador).
 */
export function LiveWirePanel({
  initialFeed,
  activeCoin,
  onFeed,
  enabled = true,
}: {
  initialFeed: WireFeed | null;
  activeCoin: FrenteCoin;
  onFeed?: (items: WireItem[]) => void;
  enabled?: boolean;
}) {
  const t = useTranslations("wire");
  const locale = useLocale();
  const isPt = locale === "pt";

  const [feed, setFeed] = useState<WireFeed | null>(initialFeed);
  const [filter, setFilter] = useState<WireFilter>("all");
  const [coinOnly, setCoinOnly] = useState(false);
  const [paused, setPaused] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [freshIds, setFreshIds] = useState<Set<string>>(() => new Set());

  const seenRef = useRef<Set<string>>(
    new Set((initialFeed?.items ?? []).map((i) => i.id)),
  );
  const pausedRef = useRef(paused);
  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  const activeRef = useRef(true);
  useEffect(() => {
    activeRef.current = true;
    return () => {
      activeRef.current = false;
    };
  }, []);

  // Relógio relativo a cada 30s — parar o React em separador escondido.
  useEffect(() => {
    const id = setInterval(() => {
      if (!document.hidden) setNowMs(Date.now());
    }, 30_000);
    return () => clearInterval(id);
  }, []);

  useVisiblePoll(async (signal) => {
    if (pausedRef.current) return;
    try {
      const r = await fetch("/api/wire", {
        cache: "no-store",
        signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
      });
      if (!r.ok) throw new Error(String(r.status));
      const next: WireFeed = await r.json();
      if (signal.aborted || !activeRef.current || !next?.items) return;
      if (seenRef.current.size > 240) seenRef.current = new Set(next.items.map((item) => item.id));
      const newly: string[] = [];
      for (const item of next.items) {
        if (!seenRef.current.has(item.id)) {
          seenRef.current.add(item.id);
          newly.push(item.id);
        }
      }
      if (newly.length) {
        setFreshIds((prev) => new Set([...prev, ...newly]));
        setTimeout(() => {
          if (!activeRef.current) return;
          setFreshIds((prev) => {
            const copy = new Set(prev);
            for (const id of newly) copy.delete(id);
            return copy;
          });
        }, 6_000);
      }
      setFeed(next);
      onFeed?.(next.items);
      setNowMs(Date.now());
    } catch {
      /* fonte indisponível — conserva os itens anteriores */
    }
  }, 45_000, enabled, !(initialFeed?.items.length));

  const visibleItems = useMemo<WireItem[]>(() => {
    const base = feed?.items ?? [];
    return base
      .filter((item) => {
        if (filter === "news" && item.kind !== "news") return false;
        if (filter === "social" && item.kind !== "social") return false;
        if (filter === "breaking" && !item.breaking) return false;
        if (coinOnly && !item.tags.includes(activeCoin)) return false;
        return true;
      })
      .slice(0, 40);
  }, [feed, filter, coinOnly, activeCoin]);

  const sourcesOk = feed?.meta.sourcesOk ?? 0;

  return (
    <section
      className="live-wire"
      aria-label={t("title")}
      data-testid="live-wire"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <header className="live-wire-head">
        <div>
          <h2><ControlIcon name="news" />{t("title")}</h2>
          <p>
            {sourcesOk > 0
              ? t("sourcesActive", { count: sourcesOk })
              : t("sourcesUnavailable")}
          </p>
        </div>
        <span className={`live-wire-status${paused || !sourcesOk ? " is-paused" : ""}`}>
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
          {paused || !sourcesOk ? t("paused") : t("live")}
        </span>
      </header>

      <div className="live-wire-controls">
        <div className="live-wire-tabs" role="group" aria-label={t("filterAria")}>
          {(["all", "news", "social", "breaking"] as const).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={filter === k}
              onClick={() => setFilter(k)}
              className={filter === k ? "is-active" : ""}
            >
              {t(`tab.${k}`)}
            </button>
          ))}
        </div>
        <button
          type="button"
          aria-pressed={coinOnly}
          onClick={() => setCoinOnly((v) => !v)}
          className={`live-wire-coin${coinOnly ? " is-active" : ""}`}
          title={t("coinFilterHint", { coin: activeCoin })}
        >
          {activeCoin}
        </button>
      </div>

      <ol className="live-wire-list">
        {visibleItems.map((item) => {
          const isNew = freshIds.has(item.id);
          return (
            <li
              key={item.id}
              className={`live-wire-item${item.breaking ? " is-breaking" : ""}${isNew ? " is-fresh" : ""}`}
            >
              <a
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className="live-wire-link"
              >
                <div className="live-wire-meta">
                  <span className={`live-wire-kind is-${item.kind}`}>
                    {item.kind === "social" ? "X/SOC" : "NEWS"}
                  </span>
                  <span className="live-wire-source">
                    {item.handle ?? item.source}
                  </span>
                  {item.breaking && (
                    <span className="live-wire-badge">{t("breakingBadge")}</span>
                  )}
                  {isNew && (
                    <span className="live-wire-badge is-new">{t("newBadge")}</span>
                  )}
                  <time
                    dateTime={item.publishedAt}
                    className="live-wire-time"
                    suppressHydrationWarning
                  >
                    {formatRelative(item.publishedAt, nowMs, isPt)}
                  </time>
                </div>
                <p className="live-wire-title">{item.title}</p>
                {item.tags.length > 0 && (
                  <div className="live-wire-tags">
                    {item.tags.map((tag) => (
                      <span key={tag} className={tag === activeCoin ? "is-hit" : ""}>
                        #{tag}
                      </span>
                    ))}
                  </div>
                )}
              </a>
            </li>
          );
        })}

        {!visibleItems.length && (
          <li className="live-wire-empty">
            <span>{coinOnly ? t("emptyCoin", { coin: activeCoin }) : t("empty")}</span>
          </li>
        )}
      </ol>

      <footer className="live-wire-foot">
        <span>{t("footNote")}</span>
      </footer>
    </section>
  );
}
