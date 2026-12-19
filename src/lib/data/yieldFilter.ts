type StableYieldCandidate = {
  stablecoin?: boolean | null;
  symbol: string;
};

// Legacy snapshots without a flag can identify a single known stable asset.
// Compound symbols are deliberately excluded because they may contain volatile assets.
const STABLE_SYMBOLS = new Set([
  "USDC", "USDT", "DAI", "USDS", "USDE", "SUSDE", "SDAI", "PYUSD",
  "USDP", "TUSD", "FDUSD", "GUSD", "LUSD", "FRAX", "CRVUSD",
  "GHO", "USDD", "EURC", "EURT", "EURS",
]);

export function isStableYield(pool: StableYieldCandidate): boolean {
  if (typeof pool.stablecoin === "boolean") return pool.stablecoin;
  return STABLE_SYMBOLS.has(pool.symbol.trim().toUpperCase());
}
