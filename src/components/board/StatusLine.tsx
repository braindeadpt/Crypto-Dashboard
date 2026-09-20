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
     browser visível na régua (futures fica na célula de alavancagem).
     As três entradas DefiLlama agrupam-se numa só, com a hora mais antiga. */
  const DEFI_IDS: SourceId[] = [
    "defillama",
    "defillama_stables",
    "defillama_yields",
  ];
  const items: { key: string; ids: SourceId[] }[] = [];
  for (const id of Object.keys(SOURCES) as SourceId[]) {
    if (SOURCES[id].kind === "browser" && id !== "binance_ws") continue;
    if (DEFI_IDS.includes(id)) {
      if (id === "defillama") items.push({ key: "defillama", ids: DEFI_IDS });
      continue;
    }
    items.push({ key: id, ids: [id] });
  }

  const fmt = new Intl.DateTimeFormat("pt-PT", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Lisbon",
  });

  return (
    <div className="no-scrollbar flex h-full min-w-0 flex-wrap content-center items-center gap-x-3 gap-y-0.5 font-mono text-[0.6875rem] tabular-nums text-faint min-[900px]:flex-nowrap min-[900px]:overflow-x-auto">
      {items.map(({ key, ids }) => {
        const id = ids[0]!;
        /* Grupo: a hora mais antiga dos membros com registo. */
        const oks = ids
          .map((s) => health?.sources?.[s]?.lastOk ?? null)
          .filter((x): x is string => x != null);
        const lastOk = oks.length ? oks.reduce((a, b) => (a < b ? a : b)) : null;
        const worstFail = Math.max(
          ...ids.map((s) => health?.sources?.[s]?.consecutiveFailures ?? 0),
        );
        let glyph: GlyphName = "na";
        if (lastOk != null) {
          const stale = now - Date.parse(lastOk) > SIX_H_MS || worstFail > 0;
          glyph = stale ? "stale" : "live";
        }
        const liveWs = wsLive && id === "binance_ws";
        return (
          <span key={key} className="flex shrink-0 items-center gap-1">
            <Glyph
              name={liveWs ? "live" : glyph}
              size={12}
              className={
                liveWs
                  ? "text-[var(--phosphor)]"
                  : ids.some((s) => changed.has(s))
                    ? "status-changed text-[var(--phosphor)]"
                    : glyph === "stale"
                      ? "text-[var(--stale)]"
                      : glyph === "na"
                        ? "text-faint"
                        : "text-[var(--phosphor)]"
              }
            />
            <span className="text-muted">
              {SOURCES[id].shortName}
            </span>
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
