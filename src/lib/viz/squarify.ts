/**
 * Squarified treemap layout (Bruls / Huizing / van Wijk style).
 * Pure geometry â€” no chart library.
 */

export type TreemapItem = {
  id: string;
  value: number;
};

export type TreemapRect = TreemapItem & {
  x: number;
  y: number;
  w: number;
  h: number;
};

function worst(
  row: { value: number }[],
  w: number,
): number {
  if (!row.length) return Infinity;
  const s = row.reduce((a, b) => a + b.value, 0);
  const s2 = s * s;
  const rMax = Math.max(...row.map((r) => r.value));
  const rMin = Math.min(...row.map((r) => r.value));
  const w2 = w * w;
  return Math.max((w2 * rMax) / s2, s2 / (w2 * rMin));
}

function layoutRow(
  row: TreemapItem[],
  x: number,
  y: number,
  w: number,
  h: number,
  horizontal: boolean,
): TreemapRect[] {
  const sum = row.reduce((a, b) => a + b.value, 0);
  const out: TreemapRect[] = [];
  let offset = 0;
  for (const item of row) {
    const frac = item.value / sum;
    if (horizontal) {
      const rw = w * frac;
      out.push({ ...item, x: x + offset, y, w: rw, h });
      offset += rw;
    } else {
      const rh = h * frac;
      out.push({ ...item, x, y: y + offset, w, h: rh });
      offset += rh;
    }
  }
  return out;
}

/**
 * Layout `items` into `width`Ã—`height` starting at (0,0).
 * Values must be > 0.
 */
export function squarify(
  items: TreemapItem[],
  width: number,
  height: number,
): TreemapRect[] {
  const total = items.reduce((s, i) => s + i.value, 0);
  if (total <= 0 || width <= 0 || height <= 0) return [];

  const scaled = items
    .filter((i) => i.value > 0)
    .map((i) => ({ ...i, value: i.value }))
    .sort((a, b) => b.value - a.value);

  const result: TreemapRect[] = [];
  let x = 0;
  let y = 0;
  let w = width;
  let h = height;
  let remaining = [...scaled];
  let row: TreemapItem[] = [];

  const scale = (width * height) / total;
  remaining = remaining.map((i) => ({ ...i, value: i.value * scale }));

  while (remaining.length) {
    const horizontal = w >= h;
    const side = horizontal ? h : w;
    const next = remaining[0];
    const trial = [...row, next];
    if (
      row.length === 0 ||
      worst(trial, side) <= worst(row, side)
    ) {
      row = trial;
      remaining.shift();
    } else {
      // flush row
      const rowSum = row.reduce((a, b) => a + b.value, 0);
      if (horizontal) {
        const rowH = rowSum / w;
        result.push(...layoutRow(row, x, y, w, rowH, true));
        y += rowH;
        h -= rowH;
      } else {
        const rowW = rowSum / h;
        result.push(...layoutRow(row, x, y, rowW, h, false));
        x += rowW;
        w -= rowW;
      }
      row = [];
    }
  }

  if (row.length) {
    const horizontal = w >= h;
    const rowSum = row.reduce((a, b) => a + b.value, 0);
    if (horizontal) {
      const rowH = h > 0 ? rowSum / w : 0;
      result.push(...layoutRow(row, x, y, w, Math.min(rowH, h) || h, true));
    } else {
      const rowW = w > 0 ? rowSum / h : 0;
      result.push(...layoutRow(row, x, y, Math.min(rowW, w) || w, h, false));
    }
  }

  return result;
}

/**
 * Binary-split treemap - the iconic coin-map look: the largest asset gets a
 * dominant block and the remainder subdivides beside it. Better than
 * squarified rows when one value dominates (BTC = ~half the market).
 * Order is preserved: the first item always claims the biggest side first.
 */
export function treemapBinary(
  items: TreemapItem[],
  width: number,
  height: number,
): TreemapRect[] {
  const total = items.reduce((s, i) => s + i.value, 0);
  if (total <= 0 || width <= 0 || height <= 0) return [];
  const clean = items.filter((i) => i.value > 0);
  return splitRect(clean, 0, 0, width, height);
}

function splitRect(
  items: TreemapItem[],
  x: number,
  y: number,
  w: number,
  h: number,
): TreemapRect[] {
  if (!items.length) return [];
  if (items.length === 1) return [{ ...items[0], x, y, w, h }];

  const total = items.reduce((s, i) => s + i.value, 0);
  let acc = 0;
  let cut = 1;
  while (cut < items.length && acc + items[cut - 1].value <= total / 2) {
    acc += items[cut - 1].value;
    cut += 1;
  }
  const first = items.slice(0, Math.max(1, cut - 1));
  const rest = items.slice(Math.max(1, cut - 1));
  const firstSum = first.reduce((s, i) => s + i.value, 0);
  const ratio = total > 0 ? firstSum / total : 0.5;

  if (w >= h) {
    const wf = w * ratio;
    return [
      ...splitRect(first, x, y, wf, h),
      ...splitRect(rest, x + wf, y, w - wf, h),
    ];
  }
  const hf = h * ratio;
  return [
    ...splitRect(first, x, y, w, hf),
    ...splitRect(rest, x, y + hf, w, h - hf),
  ];
}

/** In reading order. Weight each row by its cell count so even an
 * incomplete final row gives each asset exactly the same area. */
export function equalGrid(ids: string[], width: number, height: number): TreemapRect[] {
  const count = ids.length;
  if (!count || width <= 0 || height <= 0) return [];
  const target = Math.sqrt(count * height / width * 1.25);
  let rows = Math.max(1, Math.min(count, Math.round(target)));
  for (const candidate of [rows - 1, rows + 1]) {
    if (candidate > 0 && count % rows && count % candidate === 0 && Math.abs(candidate - target) < 1)
      rows = candidate;
  }
  const rects: TreemapRect[] = [];
  for (let row = 0; row < rows; row++) {
    const start = rects.length;
    const columns = Math.ceil((count - start) / (rows - row));
    const w = width / columns;
    const h = height * columns / count;
    for (let col = 0; col < columns; col++) {
      rects.push({ id: ids[start + col], value: 1, x: w * col, y: height * start / count, w, h });
    }
  }
  return rects;
}
