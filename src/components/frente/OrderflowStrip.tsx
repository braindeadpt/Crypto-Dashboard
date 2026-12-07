"use client";

import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { formatNumber, type FormatLocale } from "@/lib/format";
import type { OrderflowState } from "@/lib/hooks/useOrderflow";
import {
  cvdSeries,
  fillGaps,
  rescaleBuckets,
  type FlowBucket,
} from "@/lib/frente/orderflowAgg";
import type { FrenteCoin } from "@/lib/frente/coins";

/**
 * ORDERFLOW — fluxo taker compras vs vendas.
 * Cima: CVD (delta acumulado). Baixo: barras de delta por bucket.
 * O seed histórico (1h × 30d, Binance) funde-se com a sessão ao vivo (1m);
 * nos timeframes finos o que existe é a sessão — declarado, nunca inventado.
 */

const TIMEFRAMES = [
  { id: "5m", sec: 300, bars: 48 },
  { id: "15m", sec: 900, bars: 48 },
  { id: "1h", sec: 3600, bars: 48 },
  { id: "4h", sec: 14400, bars: 42 },
] as const;

type TfId = (typeof TIMEFRAMES)[number]["id"];

export function OrderflowStrip({
  coin,
  flow,
  coverage,
}: {
  coin: FrenteCoin;
  flow: OrderflowState;
  coverage: "binance" | "hyperliquid" | "none";
}) {
  const t = useTranslations("frente");
  const locale = useLocale();
  const fl: FormatLocale = locale === "pt" ? "pt" : "en";
  const [tf, setTf] = useState<TfId>("15m");

  const usd = (n: number) =>
    formatNumber(n, fl, { compact: true, currency: "USD", decimals: 1 });

  const tfCfg = TIMEFRAMES.find((x) => x.id === tf)!;

  const view = useMemo(() => {
    const scaled = fillGaps(rescaleBuckets(flow.buckets, tfCfg.sec), tfCfg.sec);
    const vis = scaled.slice(-tfCfg.bars);
    const cvd = cvdSeries(vis);
    return { vis, cvd };
  }, [flow.buckets, tfCfg]);

  const stats = useMemo(() => {
    let buy = 0;
    let sell = 0;
    for (const b of view.vis) {
      buy += b.buyUsd;
      sell += b.sellUsd;
    }
    return { buy, sell, net: buy - sell };
  }, [view]);

  const isSessionOnly = coverage !== "binance";

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-3 pt-2.5">
        <div className="flex items-baseline gap-2">
          <h2 className="font-display text-[0.8125rem] font-medium tracking-tight text-ink">
            {t("flowTitle")}
          </h2>
          <span className="font-mono text-[0.625rem] uppercase tracking-wider text-faint">
            {coverage === "binance"
              ? t("flowCoverageBinance")
              : coverage === "hyperliquid"
                ? t("flowCoverageHl")
                : t("flowCoverageNone")}
          </span>
          <span
            className={`font-mono text-[0.625rem] uppercase tracking-wider ${
              flow.connection === "live" ? "text-[var(--phosphor)]" : "text-[var(--stale)]"
            }`}
          >
            {t(`conn.${flow.connection}`)}
          </span>
        </div>
        <div className="flex items-center gap-1">
          {TIMEFRAMES.map((x) => (
            <button
              key={x.id}
              type="button"
              onClick={() => setTf(x.id)}
              aria-pressed={tf === x.id}
              className={`border px-1.5 py-0.5 font-mono text-[0.625rem] transition ${
                tf === x.id
                  ? "border-accent text-accent"
                  : "border-line text-faint hover:text-muted"
              }`}
            >
              {x.id}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-1 grid min-h-0 flex-1 grid-cols-[1fr_auto] gap-2 px-3 pb-2">
        {/* Gráficos — CVD em cima, barras de delta em baixo. */}
        <div className="flex min-h-0 flex-col">
          <CvdChart cvd={view.cvd} />
          <DeltaBars buckets={view.vis} />
        </div>

        {/* Totais da janela visível. */}
        <div className="flex w-28 flex-col justify-center gap-1 border-l border-line pl-2">
          <div>
            <div className="font-mono text-[0.5625rem] uppercase tracking-wider text-faint">
              {t("flowBuying")}
            </div>
            <div className="num text-[0.8125rem] font-medium text-up">{usd(stats.buy)}</div>
          </div>
          <div>
            <div className="font-mono text-[0.5625rem] uppercase tracking-wider text-faint">
              {t("flowSelling")}
            </div>
            <div className="num text-[0.8125rem] font-medium text-down">{usd(stats.sell)}</div>
          </div>
          <div>
            <div className="font-mono text-[0.5625rem] uppercase tracking-wider text-faint">
              {t("flowNet")}
            </div>
            <div className={`num text-[0.8125rem] font-medium ${stats.net >= 0 ? "text-up" : "text-down"}`}>
              {stats.net >= 0 ? "▲" : "▼"} {usd(Math.abs(stats.net))}
            </div>
          </div>
        </div>
      </div>

      {isSessionOnly && (
        <p className="border-t border-line px-3 py-1 font-mono text-[0.5625rem] leading-snug text-faint">
          {t("flowSessionOnly", { coin })}
        </p>
      )}
    </div>
  );
}

/** CVD — linha de delta acumulado, preenchimento subtil até ao zero. */
function CvdChart({ cvd }: { cvd: { time: number; value: number }[] }) {
  if (cvd.length < 2) {
    return <div className="h-8" aria-hidden="true" />;
  }
  const W = 600;
  const H = 34;
  const vals = cvd.map((c) => c.value);
  const min = Math.min(...vals, 0);
  const max = Math.max(...vals, 0);
  const span = max - min || 1;
  const x = (i: number) => (i / (cvd.length - 1)) * W;
  const y = (v: number) => H - ((v - min) / span) * H;

  const pts = cvd.map((c, i) => `${x(i).toFixed(1)},${y(c.value).toFixed(1)}`).join(" ");
  const zeroY = y(0);
  const last = cvd[cvd.length - 1].value;

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      className="h-8 w-full"
      aria-hidden="true"
    >
      <line x1="0" y1={zeroY} x2={W} y2={zeroY} stroke="var(--line)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
      <polyline
        points={pts}
        fill="none"
        stroke={last >= 0 ? "var(--up)" : "var(--down)"}
        strokeWidth="1.5"
        vectorEffect="non-scaling-stroke"
      />
      <circle
        cx={x(cvd.length - 1)}
        cy={y(last)}
        r="2.5"
        fill={last >= 0 ? "var(--up)" : "var(--down)"}
      />
    </svg>
  );
}

/** Barras de delta por bucket — acima/abaixo do zero, cor + direcção. */
function DeltaBars({ buckets }: { buckets: FlowBucket[] }) {
  if (buckets.length < 2) {
    return <div className="h-12" aria-hidden="true" />;
  }
  const W = 600;
  const H = 46;
  const deltas = buckets.map((b) => b.buyUsd - b.sellUsd);
  const maxAbs = Math.max(...deltas.map(Math.abs), 1);
  const bw = W / buckets.length;
  const zeroY = H / 2;

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      className="h-12 w-full"
      aria-hidden="true"
    >
      <line x1="0" y1={zeroY} x2={W} y2={zeroY} stroke="var(--line)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
      {deltas.map((d, i) => {
        const h = (Math.abs(d) / maxAbs) * (H / 2 - 2);
        return (
          <rect
            key={buckets[i].time}
            x={i * bw + bw * 0.15}
            y={d >= 0 ? zeroY - h : zeroY}
            width={Math.max(bw * 0.7, 0.8)}
            height={Math.max(h, d === 0 ? 0 : 0.8)}
            fill={d >= 0 ? "var(--up)" : "var(--down)"}
            opacity={d === 0 ? 0 : 0.85}
          />
        );
      })}
    </svg>
  );
}
