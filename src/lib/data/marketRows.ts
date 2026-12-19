import type { AssetQuote } from "../types";
import { isStablecoin, type StablecoinIdentity } from "./bubbleAssets";

export type SortKey = "marketCap" | "volume24h" | "price" | "change1h" | "change24h" | "change7d" | "name";
export type MarketFilter = "all" | "up" | "down" | "stable" | "nonstable";

const normalize = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

export function marketRows<T extends AssetQuote>(
  assets: T[], query: string, filter: MarketFilter, sort: SortKey, asc: boolean,
  stablecoins: StablecoinIdentity[] = [],
): T[] {
  const q = normalize(query);
  const number = (a: T, key: Exclude<SortKey, "name">): number | null => {
    const n = a[key];
    if (typeof n !== "number" || !Number.isFinite(n)) return null;
    if ((key === "marketCap" || key === "volume24h") && n <= 0) return null;
    if (key === "change24h" && a.missingChange24h) return null;
    return n;
  };
  return assets.filter(a => {
    if (q && !normalize(a.name).includes(q) && !normalize(a.symbol).includes(q)) return false;
    if (filter === "stable" || filter === "nonstable")
      return isStablecoin(a, stablecoins) === (filter === "stable");
    if (filter === "up" || filter === "down") {
      const n = number(a, "change24h");
      return n !== null && (filter === "up" ? n > 0 : n < 0);
    }
    return true;
  }).sort((a, b) => {
    if (sort === "name") return (asc ? 1 : -1) * a.name.localeCompare(b.name, "pt");
    const x = number(a, sort), y = number(b, sort);
    if (x === null) return y === null ? 0 : 1;
    if (y === null) return -1;
    return (asc ? 1 : -1) * (x - y);
  });
}
