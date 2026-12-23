/**
 * "Últimas 12 h" — vista curada a partir da API paga da liquidate.fun.
 * Client-safe: só tipos e uma função pura que escolhe os campos que o
 * CLAREZA mostra. Nenhum texto inglês da API chega ao ecrã: os números
 * entram e as frases são escritas em PT-PT na interface.
 */

/* ------------------------- respostas brutas (o que usamos) ------------------------- */

type Meta = { now?: string; as_of?: string; alerts?: unknown[] };

export type RawRecap = {
  meta?: Meta;
  coins?: {
    price_then: number;
    price_now: number;
    high: number;
    low: number;
    liq_long_usd: number;
    liq_short_usd: number;
    liquidations: number;
    largest_liq_usd: number;
    oi_chg: number | null;
    funding_then_8h_pct: number | null;
    funding_now_8h_pct: number | null;
    long_then_pct: number | null;
    long_now_pct: number | null;
    chg: number | null;
    cascades: number;
    clusters_reached: number;
  }[];
  notable?: ({ t: string; kind: string } & Record<string, unknown>)[];
  hyperliquid?: {
    window_start?: string;
    window_end?: string;
    volume_usd?: number;
    takers_sold?: Record<string, number>;
    takers_bought?: Record<string, number>;
    fired?: Record<string, number>;
  };
};

export type RawLiquidations = {
  meta?: Meta;
  totals?: { long_usd: number; long_n: number; short_usd: number; short_n: number; largest_usd: number };
  by_venue?: { venue: string; long_usd: number; short_usd: number; n: number }[];
  series?: { t: string; long_usd: number; short_usd: number; n: number; close: number | null }[];
  bucket_min?: number;
};

export type RawCascades = {
  meta?: Meta;
  threshold_usd_per_min?: number;
  count?: number;
  cascades?: {
    start: string;
    minutes: number;
    long_usd: number;
    short_usd: number;
    side: string;
    peak_minute_usd: number;
    open: number;
    close: number;
  }[];
};

export type RawContext = {
  meta?: Meta;
  figures?: {
    figure: string;
    now: number | null;
    above_30d: number | null;
    low_30d: number | null;
    median_30d: number | null;
    high_30d: number | null;
  }[];
};

/* ----------------------------------- a vista ----------------------------------- */

export type LqPart = "recap" | "liquidations" | "cascades" | "context";
export type LqPartError = "no-key" | "budget" | "rate" | "upstream";

/** Os indicadores do `context` que sabemos explicar em português. */
export const CONTEXT_FIGURES = [
  "funding_8h_pct",
  "accounts_long_pct",
  "oi_24h_chg_pct",
  "price_24h_chg_pct",
  "liq_1h_long_usd",
  "liq_1h_short_usd",
] as const;
export type ContextFigure = (typeof CONTEXT_FIGURES)[number];

/** Acontecimentos que conseguimos descrever fielmente; os outros ficam de fora. */
export type LqNotable =
  | { t: string; kind: "funding_flip"; to: "positive" | "negative" }
  | { t: string; kind: "cascade"; side: "long" | "short"; usd: number; n: number }
  | { t: string; kind: "oi_flush" | "oi_surge"; usd: number; pct: number; venues: number }
  | { t: string; kind: "wall_held" | "wall_eaten"; side: "bid" | "ask"; usd: number; p: number }
  | { t: string; kind: "mine_result"; side: "long" | "short"; p: number; est: number; realized: number };

export type LqRecapView = {
  paused?: boolean;
  lastGoodAt?: string | null;
  coin: string;
  /** A hora mais antiga dos dados usados (Regra nº1: a idade honesta). */
  asOf: string | null;
  /** A liquidate.fun avisa que algum feed está atrasado. */
  late: boolean;
  period: {
    hours: number;
    priceThen: number;
    priceNow: number;
    high: number;
    low: number;
    chgPct: number | null;
    liqLongUsd: number;
    liqShortUsd: number;
    liquidations: number;
    largestLiqUsd: number;
    oiChgPct: number | null;
    fundingThen: number | null;
    fundingNow: number | null;
    longThen: number | null;
    longNow: number | null;
    cascades: number;
    clustersReached: number;
  } | null;
  /** Hyperliquid, de cada execução na própria cadeia: o que os tomadores venderam e compraram. */
  hl: {
    sold: { liquidated: number; closing: number; opening: number; twap: number; total: number };
    bought: { liquidated: number; closing: number; opening: number; twap: number; total: number };
    stopsFired: { sell: number; buy: number };
  } | null;
  notable: LqNotable[];
  day: {
    longUsd: number;
    shortUsd: number;
    longN: number;
    shortN: number;
    largestUsd: number;
    byVenue: { venue: string; longUsd: number; shortUsd: number }[];
    series: { t: string; longUsd: number; shortUsd: number; close: number | null }[];
    bucketMin: number;
  } | null;
  cascades: {
    thresholdPerMin: number;
    count: number;
    items: { start: string; minutes: number; side: "long" | "short"; usd: number; peakMinUsd: number; open: number; close: number }[];
  } | null;
  /** Só o que está fora do normal (≥ 90 % ou ≤ 10 % dos últimos 30 dias). */
  unusual: { figure: ContextFigure; now: number; above30d: number; low30d: number | null; median30d: number | null; high30d: number | null }[];
  errors: Partial<Record<LqPart, LqPartError>>;
};

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

function notableOf(n: { t: string; kind: string } & Record<string, unknown>): LqNotable | null {
  const side = n.side;
  switch (n.kind) {
    case "funding_flip":
      return n.to === "positive" || n.to === "negative" ? { t: n.t, kind: "funding_flip", to: n.to } : null;
    case "cascade":
      return (side === "long" || side === "short") && num(n.usd) != null
        ? { t: n.t, kind: "cascade", side, usd: num(n.usd)!, n: num(n.n) ?? 0 }
        : null;
    case "oi_flush":
    case "oi_surge":
      return num(n.usd) != null && num(n.pct) != null
        ? { t: n.t, kind: n.kind, usd: num(n.usd)!, pct: num(n.pct)!, venues: num(n.venues) ?? 0 }
        : null;
    case "wall_held":
    case "wall_eaten":
      return (side === "bid" || side === "ask") && num(n.usd) != null && num(n.p) != null
        ? { t: n.t, kind: n.kind, side, usd: num(n.usd)!, p: num(n.p)! }
        : null;
    case "mine_result":
      return (side === "long" || side === "short") && num(n.p) != null && num(n.est) != null && num(n.realized) != null
        ? { t: n.t, kind: "mine_result", side, p: num(n.p)!, est: num(n.est)!, realized: num(n.realized)! }
        : null;
    default:
      return null;
  }
}

/** Junta as quatro respostas (qualquer uma pode faltar) numa vista honesta. */
export function buildRecapView(
  coin: string,
  parts: {
    recap: RawRecap | null;
    liquidations: RawLiquidations | null;
    cascades: RawCascades | null;
    context: RawContext | null;
  },
  errors: LqRecapView["errors"] = {},
): LqRecapView {
  const { recap, liquidations, cascades, context } = parts;
  const metas = [recap?.meta, liquidations?.meta, cascades?.meta, context?.meta].filter(Boolean) as Meta[];
  const asOfs = metas.map((m) => m.as_of).filter((x): x is string => typeof x === "string").sort();
  const late = metas.some((m) => Array.isArray(m.alerts) && m.alerts.length > 0);

  const c = recap?.coins?.[0];
  const period: LqRecapView["period"] = c
    ? {
        hours: 12,
        priceThen: c.price_then,
        priceNow: c.price_now,
        high: c.high,
        low: c.low,
        chgPct: num(c.chg) != null ? c.chg! * 100 : null,
        liqLongUsd: c.liq_long_usd,
        liqShortUsd: c.liq_short_usd,
        liquidations: c.liquidations,
        largestLiqUsd: c.largest_liq_usd,
        oiChgPct: num(c.oi_chg) != null ? c.oi_chg! * 100 : null,
        fundingThen: num(c.funding_then_8h_pct),
        fundingNow: num(c.funding_now_8h_pct),
        longThen: num(c.long_then_pct),
        longNow: num(c.long_now_pct),
        cascades: c.cascades,
        clustersReached: c.clusters_reached,
      }
    : null;

  const h = recap?.hyperliquid;
  const side = (o: Record<string, number> | undefined, liq: string, closing: string, opening: string) => ({
    liquidated: o?.[liq] ?? 0,
    closing: o?.[closing] ?? 0,
    opening: o?.[opening] ?? 0,
    twap: o?.twap_usd ?? 0,
    total: o?.total_usd ?? 0,
  });
  const hl: LqRecapView["hl"] =
    h?.takers_sold && h?.takers_bought
      ? {
          sold: side(h.takers_sold, "longs_liquidated_usd", "closing_longs_usd", "opening_shorts_usd"),
          bought: side(h.takers_bought, "shorts_liquidated_usd", "closing_shorts_usd", "opening_longs_usd"),
          stopsFired: { sell: h.fired?.sell_stops_usd ?? 0, buy: h.fired?.buy_stops_usd ?? 0 },
        }
      : null;

  const notable = (recap?.notable ?? [])
    .map(notableOf)
    .filter((x): x is LqNotable => x != null)
    .slice(0, 12);

  const t = liquidations?.totals;
  const day: LqRecapView["day"] = t
    ? {
        longUsd: t.long_usd,
        shortUsd: t.short_usd,
        longN: t.long_n,
        shortN: t.short_n,
        largestUsd: t.largest_usd,
        byVenue: (liquidations?.by_venue ?? [])
          .map((v) => ({ venue: v.venue, longUsd: v.long_usd, shortUsd: v.short_usd }))
          .sort((a, b) => b.longUsd + b.shortUsd - (a.longUsd + a.shortUsd))
          .slice(0, 8),
        series: (liquidations?.series ?? []).map((s) => ({ t: s.t, longUsd: s.long_usd, shortUsd: s.short_usd, close: num(s.close) })),
        bucketMin: liquidations?.bucket_min ?? 60,
      }
    : null;

  const cas: LqRecapView["cascades"] = cascades?.cascades
    ? {
        thresholdPerMin: cascades.threshold_usd_per_min ?? 0,
        count: cascades.count ?? cascades.cascades.length,
        items: cascades.cascades
          .map((x) => ({
            start: x.start,
            minutes: x.minutes,
            side: (x.long_usd >= x.short_usd ? "long" : "short") as "long" | "short",
            usd: x.long_usd + x.short_usd,
            peakMinUsd: x.peak_minute_usd,
            open: x.open,
            close: x.close,
          }))
          .sort((a, b) => b.usd - a.usd)
          .slice(0, 6),
      }
    : null;

  const unusual: LqRecapView["unusual"] = (context?.figures ?? [])
    .filter((f): f is typeof f & { figure: ContextFigure } => (CONTEXT_FIGURES as readonly string[]).includes(f.figure))
    .filter((f) => num(f.now) != null && num(f.above_30d) != null && (f.above_30d! >= 0.9 || f.above_30d! <= 0.1))
    .map((f) => ({
      figure: f.figure,
      now: f.now!,
      above30d: f.above_30d!,
      low30d: num(f.low_30d),
      median30d: num(f.median_30d),
      high30d: num(f.high_30d),
    }));

  return {
    coin,
    asOf: asOfs[0] ?? null,
    late,
    period,
    hl,
    notable,
    day,
    cascades: cas,
    unusual,
    errors,
  };
}
