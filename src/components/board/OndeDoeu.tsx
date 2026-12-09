"use client";

import { useMemo } from "react";
import { useLocale, useTranslations } from "next-intl";
import { formatNumber, type FormatLocale } from "@/lib/format";
import type {
  ForceLiqConnection,
  ForceLiqEvent,
  ForceLiqWindow,
} from "@/lib/hooks/useForceLiquidations";
import { useMotion } from "@/lib/motion/useMotion";
import { cn } from "@/lib/format";

/**
 * ONDE DOEU — liquidações REAIS plotadas em preço × tempo.
 *
 * O Coinglass estima onde liquidações poderão ocorrer (modelo). Isto é o
 * contrário: cada golpe é um evento verdadeiro do stream forceOrder da
 * Binance, no seu preço, no momento em que chegou. Daí o rótulo obrigatório
 * "observado, não previsto" — é a distinção que justifica a peça.
 *
 * Janela: últimos 60 minutos (o hook poda); o que sai da janela desaparece
 * — não fabricamos história que não observámos.
 * Long = triângulo para baixo (venda forçada); short = para cima.
 * Forma E cor distinguem o lado — nunca só cor. Tamanho = nocional real.
 */

const LANES = ["BTCUSDT", "ETHUSDT", "SOLUSDT"] as const;
const WINDOW_MIN = 60;

function connLabel(
  t: ReturnType<typeof useTranslations>,
  c: ForceLiqConnection,
) {
  if (c === "live") return t("conn.live");
  if (c === "reconnecting") return t("conn.reconnecting");
  if (c === "offline") return t("conn.offline");
  return t("conn.connecting");
}

export function OndeDoeu({
  data,
  compact = false,
  plain = false,
}: {
  data: ForceLiqWindow;
  /** F2b — versão da Sala: sem moldura nem cabeçalho, só ticks × tempo. */
  compact?: boolean;
  /** F3 — versão completa sem moldura própria (o Instrumento enquadra). */
  plain?: boolean;
}) {
  const t = useTranslations("ondeDoeu");
  const locale = useLocale();
  const fl = (locale === "pt" ? "pt" : "en") as FormatLocale;
  const usd = (n: number) =>
    formatNumber(n, fl, { compact: true, currency: "USD", decimals: 1 });
  const usdFull = (n: number) =>
    formatNumber(n, fl, { currency: "USD", decimals: 0 });
  const motion = useMotion();

  /** Eventos por lane com escala de preço própria. A janela ancora no
      último evento recebido — pure render, determinista. */
  const t1 = data.lastEventAt ?? 0;
  const t0 = t1 - WINDOW_MIN * 60_000;
  const lanes = useMemo(() => {
    return LANES.map((sym) => {
      const evs = data.events
        .filter((e) => e.symbol === sym && e.time >= t0)
        .sort((a, b) => a.time - b.time);
      const prices = evs.map((e) => e.price);
      return {
        sym,
        evs,
        min: prices.length ? Math.min(...prices) : null,
        max: prices.length ? Math.max(...prices) : null,
      };
    });
  }, [data.events, t0]);

  const W = 720;
  const LANE_H = compact ? 34 : 56;
  const PAD = compact ? { l: 30, r: 34, t: 4, b: 14 } : { l: 44, r: 58, t: 8, b: 22 };
  const H = PAD.t + LANES.length * LANE_H + PAD.b;
  const x = (time: number) =>
    PAD.l + ((time - t0) / (t1 - t0)) * (W - PAD.l - PAD.r);

  function eventMark(e: ForceLiqEvent, lane: (typeof lanes)[number]) {
    if (lane.min == null || lane.max == null) return null;
    const span = Math.max(lane.max - lane.min, lane.min * 0.0005);
    const yMid = PAD.t + LANES.indexOf(lane.sym as (typeof LANES)[number]) * LANE_H + LANE_H / 2;
    const y =
      yMid - ((e.price - lane.min) / span - 0.5) * (LANE_H - 18);
    const size = Math.max(
      3,
      Math.min(11, Math.sqrt(e.notional / 40_000) * 3),
    );
    const isNewest = data.lastEventAt != null && e.time === data.lastEventAt;
    const dur = 0.6 * motion.cadence;
    return (
      <g key={e.id}>
        {isNewest && !motion.subdued && (
          <circle
            cx={x(e.time)}
            cy={y}
            r={size + 4}
            className="liq-hit"
            style={{ animationDuration: `${dur}s` }}
          />
        )}
        <polygon
          points={
            e.side === "long"
              ? `${x(e.time)},${y + size} ${x(e.time) - size},${y - size} ${x(e.time) + size},${y - size}`
              : `${x(e.time)},${y - size} ${x(e.time) - size},${y + size} ${x(e.time) + size},${y + size}`
          }
          className={e.side === "long" ? "liq-long" : "liq-short"}
        >
          <title>
            {`${e.symbol.replace("USDT", "")} ${e.side === "long" ? t("longs") : t("shorts")} — ${usd(e.notional)} @ ${usdFull(e.price)}`}
          </title>
        </polygon>
      </g>
    );
  }

  const total = data.longNotional + data.shortNotional;

  /* F2d — compacto da Sala: linha de base a toda a largura + ticks de
     tempo (−60…−15 min). Sem ligação → "—" ao centro; ligado sem eventos
     → frase honesta em vez de um traço de 40px. */
  if (compact) {
    /* Sem eventos o eixo é só referência — ancora em 0, puro e estável. */
    const tEnd = data.lastEventAt ?? 0;
    const tStart = tEnd - WINDOW_MIN * 60_000;
    const xC = (time: number) =>
      ((time - tStart) / (tEnd - tStart)) * 100;
    const marks = [-60, -45, -30, -15];
    const liveNow = data.connection === "live";
    return (
      <section className="flex h-full flex-col" aria-label={t("title")}>
        <div className="relative min-h-0 flex-1">
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-0 h-full w-full"
            aria-hidden
          >
            <line
              x1={0}
              x2={100}
              y1={50}
              y2={50}
              className="stroke-current text-line"
              strokeWidth="0.5"
              vectorEffect="non-scaling-stroke"
            />
            {liveNow &&
              data.events
                .filter((e) => e.time >= tStart)
                .map((e) => (
                  <line
                    key={e.id}
                    x1={xC(e.time)}
                    x2={xC(e.time)}
                    y1={e.side === "long" ? 50 : 28}
                    y2={e.side === "long" ? 72 : 50}
                    className={e.side === "long" ? "stroke-[var(--down)]" : "stroke-[var(--up)]"}
                    strokeWidth="1.5"
                    vectorEffect="non-scaling-stroke"
                  >
                    <title>
                      {`${e.symbol.replace("USDT", "")} ${e.side === "long" ? t("longs") : t("shorts")} — ${usd(e.notional)} @ ${usdFull(e.price)}`}
                    </title>
                  </line>
                ))}
          </svg>
          {!liveNow ? (
            <p className="absolute inset-0 flex items-center justify-center text-display leading-none text-faint">
              —
            </p>
          ) : total === 0 ? (
            <p className="absolute inset-0 flex items-center justify-center text-[0.8125rem] text-muted">
              {t("quiet")}
            </p>
          ) : null}
        </div>
        <div className="mt-1 flex justify-between font-mono text-[0.6875rem] tabular-nums text-faint">
          {marks.map((m) => (
            <span key={m}>{m} min</span>
          ))}
          <span>{t("now")}</span>
        </div>
      </section>
    );
  }

  return (
    <section
      className={cn(
        compact || plain
          ? "h-full"
          : cn(
              "border bg-surface p-5",
              data.connection === "live" ? "border-line" : "border-warn/35",
            ),
      )}
      aria-label={t("title")}
    >
      {!compact && !plain && (
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-title text-ink">{t("title")}</h2>
          <span
            className={cn(
              "font-mono text-[0.62rem] uppercase tracking-wider",
              data.connection === "live"
                ? "text-accent"
                : data.connection === "offline"
                  ? "text-faint"
                  : "text-warn",
            )}
          >
            {connLabel(t, data.connection)}
          </span>
          <span className="border border-line px-1.5 py-0.5 font-mono text-[0.58rem] uppercase tracking-wider text-faint">
            {t("observed")}
          </span>
        </div>
        <span className="font-mono text-[0.58rem] uppercase tracking-wider text-faint">
          {t("window", { min: WINDOW_MIN })}
        </span>
      </div>
      )}

      <div className={cn(
        "flex flex-wrap gap-x-6 gap-y-1 font-mono tabular-nums",
        compact ? "text-[0.6875rem]" : "mt-3 text-[0.75rem]",
      )}>
        {/* sem liquidações ainda: "—", nunca um 0 $ inventado (Regra nº1) */}
        <span className="text-down">
          {t("longs")} {total === 0 ? "—" : usd(data.longNotional)}
        </span>
        <span className="text-up">
          {t("shorts")} {total === 0 ? "—" : usd(data.shortNotional)}
        </span>
        <span className="text-faint">
          {t("total")} {total === 0 ? "—" : usd(total)}
        </span>
      </div>

      {total === 0 ? (
        <p className={cn("font-mono text-muted", compact ? "mt-1 text-[0.6875rem]" : "mt-4 text-[0.75rem]")}>
          {t("waiting")}
        </p>
      ) : (
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className={cn("w-full", compact ? "mt-1" : "mt-3")}
          role="img"
          aria-label={t("aria")}
        >
          {lanes.map((lane, li) => {
            const y0 = PAD.t + li * LANE_H;
            const yMid = y0 + LANE_H / 2;
            return (
              <g key={lane.sym}>
                <text
                  x={4}
                  y={yMid + 3}
                  className="fill-current font-mono text-[9px] text-faint"
                >
                  {lane.sym.replace("USDT", "")}
                </text>
                <line
                  x1={PAD.l}
                  x2={W - PAD.r}
                  y1={y0}
                  y2={y0}
                  className="stroke-current text-line"
                  strokeWidth="0.5"
                />
                <line
                  x1={PAD.l}
                  x2={W - PAD.r}
                  y1={yMid}
                  y2={yMid}
                  className="stroke-current text-line"
                  strokeWidth="0.5"
                  strokeDasharray="2 3"
                />
                {lane.min != null && (
                  <>
                    <text
                      x={W - PAD.r + 2}
                      y={y0 + 8}
                      className="fill-current font-mono text-[8px] text-faint"
                    >
                      {usd(lane.max!)}
                    </text>
                    <text
                      x={W - PAD.r + 2}
                      y={y0 + LANE_H - 4}
                      className="fill-current font-mono text-[8px] text-faint"
                    >
                      {usd(lane.min)}
                    </text>
                  </>
                )}
                {lane.evs.map((e) => eventMark(e, lane))}
              </g>
            );
          })}
          <text
            x={PAD.l}
            y={H - 6}
            className="fill-current font-mono text-[8px] text-faint"
          >
            −{WINDOW_MIN}m
          </text>
          <text
            x={W - PAD.r}
            y={H - 6}
            textAnchor="end"
            className="fill-current font-mono text-[8px] text-faint"
          >
            {t("now")}
          </text>
        </svg>
      )}
    </section>
  );
}
