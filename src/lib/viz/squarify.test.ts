import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { equalGrid, squarify, treemapBinary } from "./squarify";

describe("squarify", () => {
  it("fills the canvas without inventing area", () => {
    const rects = squarify(
      [
        { id: "a", value: 60 },
        { id: "b", value: 40 },
      ],
      100,
      100,
    );
    assert.equal(rects.length, 2);
    const area = rects.reduce((s, r) => s + r.w * r.h, 0);
    assert.ok(Math.abs(area - 10_000) < 1);
  });

  it("returns empty for zero total", () => {
    assert.deepEqual(squarify([{ id: "x", value: 0 }], 100, 100), []);
  });
});

describe("treemapBinary — ordem por área = ordem por cap (F2b)", () => {
  const snap = JSON.parse(
    readFileSync(
      new URL("../../../data/snapshots/market.json", import.meta.url),
      "utf8",
    ),
  ) as { top: { id: string; marketCap: number }[] };

  const top = snap.top
    .filter((a) => a.marketCap > 0)
    .sort((a, b) => b.marketCap - a.marketCap)
    .slice(0, 40);

  it("posição e área seguem a capitalização no top-40 real", () => {
    const W = 800;
    const H = 500;
    const rects = treemapBinary(
      top.map((a) => ({ id: a.id, value: a.marketCap })),
      W,
      H,
    );
    assert.equal(rects.length, top.length);
    assert.deepEqual(
      rects.map((r) => r.id),
      top.map((a) => a.id),
      "a ordem dos rects tem de bater com a ordem por cap",
    );
    const totalCap = top.reduce((s, a) => s + a.marketCap, 0);
    const capById = new Map(top.map((a) => [a.id, a.marketCap]));
    for (const r of rects) {
      const expected = (capById.get(r.id)! / totalCap) * W * H;
      assert.ok(
        Math.abs(r.w * r.h - expected) < expected * 0.001 + 1e-6,
        `${r.id}: área ${r.w * r.h} ≠ cap-proporcional ${expected}`,
      );
    }
  });
});

describe("equal area market grid", () => {
  it("keeps reading order, area and bounds across narrow and wide layouts", () => {
    for (const [width, height] of [[292, 408], [1380, 495]]) {
      for (const count of [1, 2, 7, 37, 40, 93]) {
        const ids = Array.from({length: count}, (_, i) => String(i));
        const cells = equalGrid(ids, width, height);
        assert.deepEqual(cells.map(cell => cell.id), ids);
        for (const [index, cell] of cells.entries()) {
          const prev = cells[index - 1];
          assert.ok(!prev || cell.y > prev.y || cell.x > prev.x);
          assert.ok(Math.abs(cell.w * cell.h - width * height / count) < 1e-6);
          assert.ok(cell.x + cell.w <= width + 1e-6 && cell.y + cell.h <= height + 1e-6);
        }
        if (count === 40) assert.equal(new Set(cells.map(cell => cell.w)).size, 1);
      }
    }
  });
  it("waits for sizing and data", () => {
    assert.deepEqual(equalGrid(["a"], 0, 90), []);
    assert.deepEqual(equalGrid([], 250, 90), []);
  });
});
