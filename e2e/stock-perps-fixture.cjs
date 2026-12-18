// Test-server only. Keep upstream availability out of the stock card assertions.
const originalFetch = globalThis.fetch;
globalThis.fetch = function (input, ...args) {
  const raw = typeof input === "string" || input instanceof URL ? input : input?.url;
  if (!URL.canParse(raw)) return originalFetch.call(this, input, ...args);
  const url = new URL(raw);
  const symbol = url.searchParams.get("symbol");
  if (url.hostname === "fapi.binance.com" && (symbol === "MSTRUSDT" || symbol === "NVDAUSDT")) {
    const above = symbol === "MSTRUSDT";
    const payload = {
      "/fapi/v1/premiumIndex": { markPrice: above ? "101" : "99", indexPrice: "100", lastFundingRate: "0.0001", time: Date.now() },
      "/fapi/v1/ticker/24hr": { priceChangePercent: above ? "1.25" : "-0.75", quoteVolume: "1000000" },
      "/fapi/v1/openInterest": { openInterest: "1000" },
    }[url.pathname];
    if (payload) return Promise.resolve(Response.json(payload));
  }
  return originalFetch.call(this, input, ...args);
};
