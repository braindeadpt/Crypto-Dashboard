"use client";

import { Glyph, type GlyphName } from "@/components/brand/Glyph";
import { Link } from "@/i18n/navigation";
import { SOURCES, type SourceId } from "@/lib/data/sources";
import type { HealthFile } from "@/lib/data/health";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

const SIX_H_MS = 6 * 60 * 60_000;
const POLL_MS = 5 * 60_000;

/**
 * StatusLine (F2) — a régua de fontes no fundo da Sala.
 * Mono 11: um item por fonte live|snapshot com glifo + nome + hora do último
 * ok. O seed vem do disco (SSR); o cliente revalida /api/health a cada 5 min
 * e o glifo pulsa só na fonte cujo lastOk mudou desde o poll anterior.
 */
export function StatusLine({
  seed,
  seededAt,
  wsLive = false,
}: {
  seed: HealthFile | null;
  /** Hora do render SSR — referência estável para a classificação do seed. */
  seededAt: string;
  /** Binance WS ligado — a fonte browser aparece "ao vivo". */
  wsLive?: boolean;
}) {
  const t = useTranslations("sala.status");
  const [health, setHealth] = useState<HealthFile | null>(seed);
  /* "Agora" medido nos callbacks (fetch/interval) — nunca em render. */
  const [now, setNow] = useState<number>(() => Date.parse(seededAt));
  const prevOk = useRef<Record<string, string | null>>({});
  const [changed, setChanged] = useState<Set<SourceId>>(new Set());

  useEffect(() => {
    let cancelled = false;
    const poll = async () => {
      try {
        const res = await fetch("/api/health", { cache: "no-store" });
        if (!res.ok) return;
        const next = (await res.json()) as HealthFile;
        if (cancelled) return;
        const diff = new Set<SourceId>();
        for (const id of Object.keys(next.sources ?? {}) as SourceId[]) {
          const ok = next.sources[id]?.lastOk ?? null;
          if (prevOk.current[id] !== undefined && prevOk.current[id] !== ok) {
            diff.add(id);
          }
          prevOk.current[id] = ok;
        }
        setHealth(next);
        setNow(Date.now());
        if (diff.size) {
          setChanged(diff);
          setTimeout(() => setChanged(new Set()), 4_000);
        }
      } catch {
        /* a régua fica com o seed — falha de poll não é falha de fonte */
      }
    };
    poll();
    const iv = setInterval(poll, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(iv);
    };
  }, []);

  /* Fontes live|snapshot do registo + o WS spot do browser — a única fonte
     browser visível na régua (futures fica na célula de alavancagem). */
  const ids = (Object.keys(SOURCES) as SourceId[]).filter(
    (id) =>
      SOURCES[id].kind !== "browser" || id === "binance_ws",
  );

  const fmt = new Intl.DateTimeFormat("pt-PT", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Lisbon",
  });

  return (
    <div className="scroll-x flex h-full min-w-0 items-center gap-x-3 overflow-x-auto font-mono text-[0.6875rem] tabular-nums text-faint">
      {ids.map((id) => {
        const h = health?.sources?.[id];
        const lastOk = h?.lastOk ?? null;
        let glyph: GlyphName = "na";
        if (lastOk != null) {
          const stale =
            now - Date.parse(lastOk) > SIX_H_MS ||
            (h?.consecutiveFailures ?? 0) > 0;
          glyph = stale ? "stale" : "live";
        }
        const liveWs = wsLive && id === "binance_ws";
        return (
          <span key={id} className="flex shrink-0 items-center gap-1">
            <Glyph
              name={liveWs ? "live" : glyph}
              size={12}
              className={
                liveWs
                  ? "text-[var(--phosphor)]"
                  : changed.has(id)
                    ? "status-changed text-[var(--phosphor)]"
                    : glyph === "stale"
                      ? "text-[var(--stale)]"
                      : glyph === "na"
                        ? "text-faint"
                        : "text-[var(--phosphor)]"
              }
            />
            <span className="text-muted">{SOURCES[id].name}</span>
            {liveWs ? (
              <span className="text-[var(--phosphor)]">{t("live")}</span>
            ) : (
              lastOk != null && (
                <span>{fmt.format(new Date(lastOk))}</span>
              )
            )}
          </span>
        );
      })}
      <span className="ml-auto shrink-0">
        <Link href="/metodologia" className="text-faint transition hover:text-accent">
          {t("methodology")}
        </Link>
      </span>
    </div>
  );
}
