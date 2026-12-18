import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { excludeStablecoins, isStablecoin } from "./bubbleAssets";

describe("bubble stablecoin identities", () => {
  test("major, depegged, yield and non-USD stablecoins do not depend on price", () => {
    const assets = [
      ["tether", "USDT", "Tether"], ["usd-coin", "USDC", "USD Coin"],
      ["dai", "DAI", "Dai"], ["usds", "USDS", "Sky Dollar"],
      ["ethena-usde", "USDe", "Ethena USDe"], ["usd1-wlfi", "USD1", "World Liberty Financial USD"],
      ["ripple-usd", "RLUSD", "Ripple USD"], ["global-dollar", "USDG", "Global Dollar"],
      ["paypal-usd", "PYUSD", "PayPal USD"], ["usdd", "USDD", "USDD"],
      ["ethena-staked-usde", "sUSDe", "Ethena Staked USDe"],
      ["savings-dai", "sDAI", "Savings Dai"], ["euro-coin", "EURC", "Euro Coin"],
      ["gyen", "GYEN", "GYEN"],
    ].map(([id, symbol, name]) => ({ id, symbol, name, price: 0.63 }));
    assert.deepEqual(excludeStablecoins(assets), []);
  });
  test("exact pairs accommodate alternate provider IDs and case", () => {
    assert.equal(isStablecoin({ id: "other", symbol: " usdc ", name: " USD Coin " }), true);
  });
  test("unrelated tickers, near-dollar assets, stocks and metal RWA remain", () => {
    const assets = [
      { id: "ripple", symbol: "XRP", name: "XRP", price: 1 },
      { id: "ondo-us-dollar-yield", symbol: "USDY", name: "Ondo US Dollar Yield" },
      { id: "stock", symbol: "USDC", name: "Unrelated company", price: 1 },
      { id: "pax-gold", symbol: "PAXG", name: "PAX Gold" },
      { id: "tether-gold", symbol: "XAUT", name: "Tether Gold" },
      { id: "stock-nvda", symbol: "NVDA", name: "NVIDIA" },
      { id: "usd-coin-stock", symbol: "USDCO", name: "USD Coin Holdings" },
    ];
    assert.deepEqual(excludeStablecoins(assets), assets);
  });
  test("provider metadata requires an exact name and symbol match", () => {
    const known = [{ symbol: "TEST", name: "Test Euro" }];
    assert.equal(isStablecoin({ symbol: "test", name: "test euro" }, known), true);
    assert.equal(isStablecoin({ symbol: "TEST", name: "Other" }, known), false);
  });
});
