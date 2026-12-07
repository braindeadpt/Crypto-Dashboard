import type { FrenteCoin } from "@/lib/frente/coins";
import { FRENTE_COIN_CONFIG } from "@/lib/frente/coins";
import type { HeatmapData, HeatStrip } from "@/lib/frente/heatmapTypes";

/**
 * MODELO DE CALOR DE LIQUIDAÇÕES — estimativa, nunca medição.
 *
 * Tese: nenhuma exchange publica onde as liquidações pendentes estão.
 * Estimamo-las a partir do que é público:
 *  - nascimentos: quando o open interest SOBE, posições novas entraram —
 *    o preço de entrada ≈ o preço típico dessa hora;
 *  - direcção: a fracção compradora do fluxo taker nessa hora aproxima
 *    o lado dominante das posições novas (proxy imperfeita, documentada);
 *  - alavancagem: sem dados por posição, assume-se uma distribuição fixa
 *    inspirada no que as exchanges publicam (LEVERAGE_DIST) — sensibilidade
 *    testada em /metodologia;
 *  - mortes: uma coorte morre quando o preço atravessa o seu nível de
 *    liquidação (entrada × (1 ∓ (1/L − mmr))); mortes também por queda de
 *    OI (redução pro-rata) e por decadência temporal.
 *
 * Limites conhecidos (publicados): o OI inicial da janela é tratado como
 * nascido no início (efeito de borda que decai); a distribuição de
 * alavancagem é fixa e média, não observada; a proxy taker confunde
 * fecho com abertura. O resultado é uma paisagem de probabilidade,
 * não um mapa de certezas — e é rotulado como tal em todo o UI.
 */

export type OiPoint = { time: number; oiUsd: number };
export type HlKline = { time: number; open: number; high: number; low: number; close: number; volume: number };
export type TakerPoint = { time: number; buyVol: number; sellVol: number };

/** Distribuição de alavancagem assumida — pesos somam 1. */
export const LEVERAGE_DIST: Record<string, number> = {
  "5x": 0.2,
  "10x": 0.3,
  "20x": 0.2,
  "25x": 0.1,
  "50x": 0.1,
  "100x": 0.1,
};

/** Maintenance margin rate assumido (0,5% — escala de majors na Binance). */
export const MMR = 0.005;

/** Decadência temporal — half-life de uma posição viva, em horas. */
export const HALF_LIFE_H = 96;

const RANGE_PCT = 0.15;
const BIN_COUNT = 96;
const OUTPUT_HOURS = 72;

type Cohort = {
  birthIdx: number;
  side: "long" | "short";
  leverage: number;
  sizeUsd: number;
  liqPrice: number;
};

function liqPriceFor(entry: number, side: "long" | "short", leverage: number, mmr: number): number {
  const dist = 1 / leverage - mmr;
  return side === "long" ? entry * (1 - dist) : entry * (1 + dist);
}

export function roundHeatValues(arr: number[]): number[] {
  return arr.map((v) => (v < 1 ? 0 : Math.round(v)));
}

/**
 * Corre o modelo birth/death sobre a história e devolve strips horários
 * para a janela de saída, numa grelha fixa ±15% em torno do último close.
 */
export function estimateHeatmap(opts: {
  coin: FrenteCoin;
  oi: OiPoint[];
  klines: HlKline[];
  taker: TakerPoint[];
  outputHours?: number;
  leverageDist?: Record<string, number>;
  mmr?: number;
  halfLifeH?: number;
  now?: number;
}): HeatmapData | null {
  const {
    coin,
    leverageDist = LEVERAGE_DIST,
    mmr = MMR,
    halfLifeH = HALF_LIFE_H,
    outputHours = OUTPUT_HOURS,
  } = opts;
  const now = opts.now ?? Date.now();

  // Alinhar séries por hora (epoch segundos normalizado à hora).
  const hourOf = (t: number) => Math.floor(t / 3600) * 3600;
  const kMap = new Map(opts.klines.map((k) => [hourOf(k.time), k]));
  const tMap = new Map(opts.taker.map((t) => [hourOf(t.time), t]));

  const hours: { time: number; oiUsd: number; k: HlKline | undefined; tk: TakerPoint | undefined }[] = [];
  for (const p of opts.oi) {
    const h = hourOf(p.time);
    hours.push({ time: h, oiUsd: p.oiUsd, k: kMap.get(h), tk: tMap.get(h) });
  }
  hours.sort((a, b) => a.time - b.time);
  if (hours.length < 48) return null;

  const tiers = Object.entries(leverageDist)
    .map(([k, w]) => ({ leverage: parseInt(k, 10), weight: w }))
    .filter((x) => Number.isFinite(x.leverage) && x.leverage > 0 && x.weight > 0);
  const totalW = tiers.reduce((s, x) => s + x.weight, 0);
  if (!(totalW > 0) || tiers.length === 0) return null;

  let cohorts: Cohort[] = [];
  const stripsRaw: { time: number; cohorts: Cohort[] }[] = [];
  const decayPerHour = Math.pow(0.5, 1 / halfLifeH);

  for (let i = 0; i < hours.length; i++) {
    const cur = hours[i];
    const prev = i > 0 ? hours[i - 1] : null;

    // 1) mortes por travessia de preço na hora corrente
    //    (coortes nascidas antes desta hora).
    if (cur.k) {
      const { low, high } = cur.k;
      cohorts = cohorts.filter((c) => {
        if (c.birthIdx >= i) return true;
        return c.side === "long" ? low > c.liqPrice : high < c.liqPrice;
      });
    }

    // 2) decadência temporal — posições fecham por outros motivos.
    for (const c of cohorts) c.sizeUsd *= decayPerHour;

    // 3) variação de OI — nascimentos ou redução pro-rata.
    if (prev && Number.isFinite(cur.oiUsd) && Number.isFinite(prev.oiUsd) && prev.oiUsd > 0) {
      const delta = cur.oiUsd - prev.oiUsd;
      if (delta > 0 && cur.k) {
        const entry = (cur.k.high + cur.k.low + cur.k.close) / 3;
        let buyFrac = 0.5;
        if (cur.tk && cur.tk.buyVol + cur.tk.sellVol > 0) {
          buyFrac = cur.tk.buyVol / (cur.tk.buyVol + cur.tk.sellVol);
        }
        for (const tier of tiers) {
          const w = tier.weight / totalW;
          for (const side of ["long", "short"] as const) {
            const frac = side === "long" ? buyFrac : 1 - buyFrac;
            const size = delta * w * frac;
            if (size < 1) continue;
            cohorts.push({
              birthIdx: i,
              side,
              leverage: tier.leverage,
              sizeUsd: size,
              liqPrice: liqPriceFor(entry, side, tier.leverage, mmr),
            });
          }
        }
      } else if (delta < 0) {
        const standing = cohorts.reduce((s, c) => s + c.sizeUsd, 0);
        if (standing > 0) {
          const factor = Math.max(0, 1 + delta / standing);
          for (const c of cohorts) c.sizeUsd *= factor;
          cohorts = cohorts.filter((c) => c.sizeUsd >= 1);
        }
      }
    }

    // snapshot leve — só as horas dentro da janela de saída interessam,
    // mas guardamos referência (coortes são objectos mutáveis: copiar tamanhos).
    stripsRaw.push({ time: cur.time, cohorts: cohorts.map((c) => ({ ...c })) });
  }

  const lastK = [...kMap.values()].sort((a, b) => a.time - b.time).pop();
  const lastClose = lastK?.close ?? hours[hours.length - 1]?.k?.close;
  if (!lastClose || !(lastClose > 0)) return null;

  const priceMin = lastClose * (1 - RANGE_PCT);
  const priceMax = lastClose * (1 + RANGE_PCT);
  const binSize = (priceMax - priceMin) / BIN_COUNT;

  const cutoff = hourOf(now / 1000) - outputHours * 3600;
  const strips: HeatStrip[] = [];

  for (const snap of stripsRaw) {
    if (snap.time < cutoff) continue;
    const longs = new Array(BIN_COUNT).fill(0) as number[];
    const shorts = new Array(BIN_COUNT).fill(0) as number[];
    for (const c of snap.cohorts) {
      const idx = Math.floor((c.liqPrice - priceMin) / binSize);
      if (idx < 0 || idx >= BIN_COUNT) continue;
      if (c.side === "long") longs[idx] += c.sizeUsd;
      else shorts[idx] += c.sizeUsd;
    }
    strips.push({ time: snap.time, longs: roundHeatValues(longs), shorts: roundHeatValues(shorts) });
  }

  const lastStrip = strips[strips.length - 1];
  const sum = (a: number[]) => a.reduce((s, v) => s + v, 0);

  return {
    coin,
    model: "oi-delta",
    source: FRENTE_COIN_CONFIG[coin].venue === "hyperliquid" ? "hyperliquid" : "binance",
    priceMin,
    binSize,
    binCount: BIN_COUNT,
    strips,
    totalLongsUsd: lastStrip ? sum(lastStrip.longs) : 0,
    totalShortsUsd: lastStrip ? sum(lastStrip.shorts) : 0,
    leverageDist,
    mmr,
    generatedAt: new Date().toISOString(),
  };
}

/**
 * Variante volume-proxy (HYPE): sem OI histórico na Hyperliquid, os
 * nascimentos ponderam-se pelo VOLUME horário distribuído em [low, high],
 * escalado ao OI actual. Mortes só por travessia de preço e decadência —
 * confiança reduzida, rotulada no UI.
 */
export function estimateHeatmapVolumeProxy(opts: {
  coin: FrenteCoin;
  klines: HlKline[];
  currentOiUsd: number;
  leverageDist?: Record<string, number>;
  mmr?: number;
  halfLifeH?: number;
  outputHours?: number;
  now?: number;
}): HeatmapData | null {
  const {
    coin,
    leverageDist = LEVERAGE_DIST,
    mmr = MMR,
    halfLifeH = HALF_LIFE_H / 2, // decadência mais rápida — proxy mais fraca
    outputHours = OUTPUT_HOURS,
  } = opts;
  const now = opts.now ?? Date.now();

  const kl = [...opts.klines].sort((a, b) => a.time - b.time);
  if (kl.length < 48 || !(opts.currentOiUsd > 0)) return null;

  const tiers = Object.entries(leverageDist)
    .map(([k, w]) => ({ leverage: parseInt(k, 10), weight: w }))
    .filter((x) => Number.isFinite(x.leverage) && x.weight > 0);
  const totalW = tiers.reduce((s, x) => s + x.weight, 0);
  if (!(totalW > 0)) return null;

  let cohorts: Cohort[] = [];
  const stripsRaw: { time: number; cohorts: Cohort[] }[] = [];
  const decayPerHour = Math.pow(0.5, 1 / halfLifeH);

  // Volume total da janela para escalar ao OI actual — a proxy assume que
  // uma fracção fixa do volume transaccionado fica em aberto.
  const totalVol = kl.reduce((s, k) => s + k.volume * ((k.high + k.low + k.close) / 3), 0);
  const oiScale = totalVol > 0 ? opts.currentOiUsd / totalVol : 0;

  for (let i = 0; i < kl.length; i++) {
    const k = kl[i];

    cohorts = cohorts.filter((c) => {
      if (c.birthIdx >= i) return true;
      return c.side === "long" ? k.low > c.liqPrice : k.high < c.liqPrice;
    });
    for (const c of cohorts) c.sizeUsd *= decayPerHour;

    const typical = (k.high + k.low + k.close) / 3;
    const volUsd = k.volume * typical * oiScale;
    if (volUsd > 0) {
      const buyFrac = k.close >= k.open ? 0.55 : 0.45; // proxy fraca: direcção da vela
      for (const tier of tiers) {
        const w = tier.weight / totalW;
        for (const side of ["long", "short"] as const) {
          const frac = side === "long" ? buyFrac : 1 - buyFrac;
          const size = volUsd * w * frac;
          if (size < 1) continue;
          cohorts.push({
            birthIdx: i,
            side,
            leverage: tier.leverage,
            sizeUsd: size,
            liqPrice: liqPriceFor(typical, side, tier.leverage, mmr),
          });
        }
      }
    }

    stripsRaw.push({ time: k.time, cohorts: cohorts.map((c) => ({ ...c })) });
  }

  const lastClose = kl[kl.length - 1].close;
  const priceMin = lastClose * (1 - RANGE_PCT);
  const binSize = (lastClose * 2 * RANGE_PCT) / BIN_COUNT;
  const cutoff = Math.floor(now / 1000 / 3600) * 3600 - outputHours * 3600;

  const strips: HeatStrip[] = [];
  for (const snap of stripsRaw) {
    if (snap.time < cutoff) continue;
    const longs = new Array(BIN_COUNT).fill(0) as number[];
    const shorts = new Array(BIN_COUNT).fill(0) as number[];
    for (const c of snap.cohorts) {
      const idx = Math.floor((c.liqPrice - priceMin) / binSize);
      if (idx < 0 || idx >= BIN_COUNT) continue;
      if (c.side === "long") longs[idx] += c.sizeUsd;
      else shorts[idx] += c.sizeUsd;
    }
    strips.push({ time: snap.time, longs: roundHeatValues(longs), shorts: roundHeatValues(shorts) });
  }

  const lastStrip = strips[strips.length - 1];
  const sum = (a: number[]) => a.reduce((s, v) => s + v, 0);

  return {
    coin,
    model: "volume-proxy",
    source: "hyperliquid",
    priceMin,
    binSize,
    binCount: BIN_COUNT,
    strips,
    totalLongsUsd: lastStrip ? sum(lastStrip.longs) : 0,
    totalShortsUsd: lastStrip ? sum(lastStrip.shorts) : 0,
    leverageDist,
    mmr,
    generatedAt: new Date().toISOString(),
  };
}
