/** CoinGecko identity, with exact symbol/name pairs for other providers. */
export type BubbleIdentity = { id?: string; symbol: string; name: string; assetClass?: string };
export type StablecoinIdentity = { symbol: string; name: string };

// Identity is independent of price, so depegs and yield-bearing units remain excluded.
const stableIds = new Set([
  "tether", "usd-coin", "dai", "usds", "ethena-usde", "paypal-usd",
  "true-usd", "first-digital-usd", "usdd", "frax", "ripple-usd",
  "global-dollar", "usd1-wlfi", "paxos-standard", "gemini-dollar",
  "savings-dai", "ethena-staked-usde", "susds", "usual-usd",
  "usual-usd0", "crvusd", "gho", "liquity-usd", "liquity-bold",
  "binance-usd", "usdai", "usdt0", "ausd", "usd0",
  "magic-internet-money", "usdb", "usde",
  "euro-coin", "stasis-eurs", "ageur", "monerium-eur-money",
  "euro-stablecoin", "japanese-yen", "gyen",
]);

// Exact pairs also cover assets whose provider IDs differ. No ticker substring matching.
const stablePairs: [string, string][] = [
  ["USDT", "Tether"], ["USDT", "Tether USDt"], ["USDC", "USDC"], ["USDC", "USD Coin"], ["DAI", "Dai"],
  ["USDS", "USDS"], ["USD1", "USD1"], ["USDS", "Sky Dollar"], ["USDe", "Ethena USDe"], ["USDe", "USDe"],
  ["USD1", "World Liberty Financial USD"], ["PYUSD", "PayPal USD"],
  ["TUSD", "TrueUSD"], ["FDUSD", "First Digital USD"], ["USDD", "USDD"],
  ["FRAX", "Frax"], ["RLUSD", "Ripple USD"], ["USDG", "Global Dollar"],
  ["USDf", "Falcon USD"], ["USDP", "Pax Dollar"], ["GUSD", "Gemini Dollar"],
  ["sDAI", "Savings Dai"], ["sUSDe", "Ethena Staked USDe"],
  ["sUSDS", "Savings USDS"], ["USD0", "Usual USD"],
  ["EURC", "Euro Coin"], ["EURS", "STASIS EURO"], ["agEUR", "agEUR"],
  ["EURe", "EURe"], ["GYEN", "GYEN"], ["JPYC", "JPY Coin"],
];
const normal = (s: string) => s.trim().toLowerCase();
const pairKey = (a: StablecoinIdentity) => JSON.stringify([normal(a.symbol), normal(a.name)]);
const stablePairKeys = new Set(stablePairs.map(([symbol, name]) => pairKey({ symbol, name })));

/** Optional provider metadata must identify both symbol and name, never a price. */
export function isStablecoin(asset: BubbleIdentity, known: readonly StablecoinIdentity[] = []): boolean {
  if (asset.assetClass === "stock") return false;
  if (asset.id && stableIds.has(normal(asset.id))) return true;
  const key = pairKey(asset);
  return stablePairKeys.has(key) || known.some((entry) => pairKey(entry) === key);
}

export function excludeStablecoins<T extends BubbleIdentity>(
  assets: readonly T[], known: readonly StablecoinIdentity[] = [],
): T[] {
  return assets.filter((asset) => !isStablecoin(asset, known));
}
