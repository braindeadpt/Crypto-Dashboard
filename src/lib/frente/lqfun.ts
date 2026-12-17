import { LQFUN_COINS, type FrenteCoin } from "@/lib/frente/coins";
import type { LqHistory, PackedHeat } from "@/lib/frente/heatTransport";

/**
 * Adaptador liquidate.fun — a API pública deles serve o heatmap de
 * liquidações agregado multi-exchange, calculado no servidor deles.
 * Uso com atribuição visível na UI (regra de proveniência da casa).
 *
 * Formato deles (decifrado 2026-12-02):
 *   cols colunas de 5min (t0→t1, ms), rows linhas de preço desde pTop
 *   descendo em step USD; data = base64 row-major [row*cols+col],
 *   1 byte/célula — intensidade = byte/255 × vmax USD.
 *   Campo único: longs/shorts distinguem-se posicionalmente —
 *   calor abaixo do path = longs em risco, acima = shorts.
 */

const BASE = "https://liquidate.fun";
const PACK_TTL_MS = 30_000;

const packedCache = new Map<FrenteCoin, { at: number; packed: PackedHeat }>();
const packedInflight = new Map<FrenteCoin, Promise<PackedHeat | null>>();

function pickGrid(raw: LqHistory): LqHistory {
  return {
    cols: raw.cols,
    rows: raw.rows,
    pTop: raw.pTop,
    step: raw.step,
    t0: raw.t0,
    t1: raw.t1,
    vmax: raw.vmax,
    path: raw.path,
    data: raw.data,
    ts: Number.isFinite(raw.ts) && raw.ts > 0 ? raw.ts : Date.now(),
  };
}

function validGrid(h: LqHistory): boolean {
  return (
    Number.isInteger(h.cols) &&
    h.cols > 0 &&
    Number.isInteger(h.rows) &&
    h.rows > 0 &&
    Number.isFinite(h.pTop) &&
    Number.isFinite(h.step) &&
    h.step > 0 &&
    Number.isFinite(h.t0) &&
    Number.isFinite(h.t1) &&
    Number.isFinite(h.vmax) &&
    h.t1 >= h.t0 &&
    Number.isFinite(new Date(h.ts).getTime()) &&
    Array.isArray(h.path) &&
    h.path.length === h.cols &&
    h.path.every(Number.isFinite) &&
    typeof h.data === "string" &&
    atob(h.data).length === h.rows * h.cols
  );
}

async function loadPackedHeat(coin: FrenteCoin): Promise<PackedHeat | null> {
  const res = await fetch(`${BASE}/api/history?c=${coin.toLowerCase()}`, {
    cache: "no-store",
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) throw new Error(`liquidate.fun ${res.status}`);
  const raw = (await res.json()) as LqHistory;
  const grid = pickGrid(raw);
  if (!validGrid(grid)) throw new Error("liquidate.fun: payload inválido");
  const packed = { coin, grid };
  packedCache.set(coin, { at: Date.now(), packed });
  return packed;
}

export async function fetchPackedHeat(coin: FrenteCoin): Promise<PackedHeat | null> {
  if (!LQFUN_COINS.includes(coin)) return null;
  const hit = packedCache.get(coin);
  if (hit && Date.now() - hit.at < PACK_TTL_MS) return hit.packed;
  let p = packedInflight.get(coin);
  if (!p) {
    p = loadPackedHeat(coin).finally(() => packedInflight.delete(coin));
    packedInflight.set(coin, p);
  }
  return p;
}
