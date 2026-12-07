import { test } from "node:test";
import assert from "node:assert/strict";
import {
  estimateHeatmap,
  estimateHeatmapVolumeProxy,
  LEVERAGE_DIST,
  roundHeatValues,
  type HlKline,
  type OiPoint,
  type TakerPoint,
} from "@/lib/frente/liquidationModel";

const NOW = 1_700_000_000_000; // epoch ms fixo — testes determinísticos
const H = 3600;

function mkInputs(
  nHours: number,
  opts: { priceStart?: number; drift?: number; oiPath?: (i: number) => number } = {},
) {
  const {
    priceStart = 40_000,
    drift = 0.0005,
    oiPath = (i) => 1_000_000_000 + i * 5_000_000,
  } = opts;
  const oi: OiPoint[] = [];
  const klines: HlKline[] = [];
  const taker: TakerPoint[] = [];
  let price = priceStart;
  for (let i = 0; i < nHours; i++) {
    const time = Math.floor(NOW / 1000 / H) * H - (nHours - i) * H;
    price = price * (1 + drift);
    const open = price;
    const close = price * (1 + drift);
    const high = close * 1.002;
    const low = open * 0.998;
    klines.push({ time, open, high, low, close, volume: 1000 });
    oi.push({ time, oiUsd: oiPath(i) });
    taker.push({ time, buyVol: 60, sellVol: 40 });
  }
  return { oi, klines, taker };
}

test("oi-delta: produz heatmap com estrutura válida", () => {
  const { oi, klines, taker } = mkInputs(200);
  const hm = estimateHeatmap({ coin: "BTC", oi, klines, taker, now: NOW });
  assert.ok(hm);
  assert.equal(hm.binCount, 96);
  assert.ok(hm.strips.length > 40, `strips: ${hm.strips.length}`);
  assert.ok(hm.strips.length <= 73);
  assert.equal(hm.model, "oi-delta");
  for (const s of hm.strips) {
    assert.equal(s.longs.length, 96);
    assert.equal(s.shorts.length, 96);
  }
});

test("oi-delta: OI a subir com fluxo comprador cria mais calor long do que short", () => {
  const { oi, klines, taker } = mkInputs(200);
  const hm = estimateHeatmap({ coin: "BTC", oi, klines, taker, now: NOW });
  assert.ok(hm);
  assert.ok(hm.totalLongsUsd > 0);
  assert.ok(
    hm.totalLongsUsd > hm.totalShortsUsd,
    `longs ${hm.totalLongsUsd} devia superar shorts ${hm.totalShortsUsd}`,
  );
});

test("oi-delta: queda de preço mata coortes long", () => {
  const n = 200;
  const klines: HlKline[] = [];
  const oi: OiPoint[] = [];
  const taker: TakerPoint[] = [];
  let price = 40_000;
  for (let i = 0; i < n; i++) {
    const time = Math.floor(NOW / 1000 / H) * H - (n - i) * H;
    const crash = i > n - 10;
    const ret = crash ? -0.02 : 0.001;
    const open = price;
    price = price * (1 + ret);
    const close = price;
    klines.push({
      time,
      open,
      high: Math.max(open, close) * 1.001,
      low: Math.min(open, close) * (crash ? 0.99 : 0.999),
      close,
      volume: 1000,
    });
    oi.push({ time, oiUsd: 1e9 });
    taker.push({ time, buyVol: 55, sellVol: 45 });
  }
  const hm = estimateHeatmap({ coin: "BTC", oi, klines, taker, now: NOW });
  assert.ok(hm);
  // OI plano → sem nascimentos; o crash varreu os longs iniciais.
  assert.equal(hm.totalLongsUsd, 0);
});

test("oi-delta: devolve null com histórico insuficiente", () => {
  const { oi, klines, taker } = mkInputs(20);
  assert.equal(estimateHeatmap({ coin: "BTC", oi, klines, taker, now: NOW }), null);
});

test("roundHeatValues arredonda e zera migalhas", () => {
  assert.deepEqual(roundHeatValues([0.4, 1.4, 10.6]), [0, 1, 11]);
});

test("distribuição de alavancagem publicada soma 1", () => {
  const total = Object.values(LEVERAGE_DIST).reduce((s, v) => s + v, 0);
  assert.ok(Math.abs(total - 1) < 1e-6);
});

test("volume-proxy: produz heatmap rotulado", () => {
  const { klines } = mkInputs(200);
  const hm = estimateHeatmapVolumeProxy({
    coin: "HYPE",
    klines,
    currentOiUsd: 500_000_000,
    now: NOW,
  });
  assert.ok(hm);
  assert.equal(hm.model, "volume-proxy");
  assert.ok(hm.totalLongsUsd + hm.totalShortsUsd > 0);
});

test("volume-proxy: null sem OI actual", () => {
  const { klines } = mkInputs(200);
  assert.equal(
    estimateHeatmapVolumeProxy({ coin: "HYPE", klines, currentOiUsd: 0, now: NOW }),
    null,
  );
});
