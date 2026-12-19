import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { isStableYield } from "./yieldFilter";

describe("isStableYield", () => {
  test("uses the provider flag when present", () => {
    assert.equal(isStableYield({ symbol: "USDC", stablecoin: false }), false);
    assert.equal(isStableYield({ symbol: "OTHER", stablecoin: true }), true);
  });
  test("recognizes known single stable assets in legacy snapshots", () => {
    assert.equal(isStableYield({ symbol: " dai " }), true);
    assert.equal(isStableYield({ symbol: "USDC", stablecoin: null }), true);
  });
  test("rejects mixed pools and unknown symbols without a flag", () => {
    assert.equal(isStableYield({ symbol: "USDC-ETH" }), false);
    assert.equal(isStableYield({ symbol: "USDY-XYZ" }), false);
    assert.equal(isStableYield({ symbol: "ETH" }), false);
  });
});
