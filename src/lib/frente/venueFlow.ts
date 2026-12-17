export type VenueWindow = "1" | "5" | "15" | "30" | "60";

export type VenueRow = {
  name: string;
  kind: "spot" | "perp";
  buy: number;
  sell: number;
  total: number;
  net: number;
};

export type Totals = {
  buy: number;
  sell: number;
  total: number;
  net: number;
  count: number;
  buyPct: number | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isVolume(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function parseRow(name: string, value: unknown, win: VenueWindow): VenueRow | null {
  if (!isRecord(value) || !Object.hasOwn(value, "k") || !Object.hasOwn(value, win)) return null;
  const kind = value.k;
  const pair = value[win];
  if (kind !== "spot" && kind !== "perp") return null;
  if (!Array.isArray(pair) || pair.length !== 2) return null;
  const [buy, sell] = pair;
  if (!isVolume(buy) || !isVolume(sell)) return null;
  return { name, kind, buy, sell, total: buy + sell, net: buy - sell };
}

function totals(rows: VenueRow[]): Totals {
  let buy = 0;
  let sell = 0;
  for (const row of rows) {
    buy += row.buy;
    sell += row.sell;
  }
  const total = buy + sell;
  const buyPct = total > 0 ? (buy / total) * 100 : null;
  return { buy, sell, total, net: buy - sell, count: rows.length, buyPct };
}

/** As exclusões afectam apenas os totais, não a lista de mercados. */
export function venueFlow(
  raw: unknown,
  win: VenueWindow,
  excluded: readonly string[] = [],
): { rows: VenueRow[]; missing: string[]; all: Totals; spot: Totals; perp: Totals } {
  const rows: VenueRow[] = [];
  const missing: string[] = [];
  if (isRecord(raw)) {
    for (const [name, value] of Object.entries(raw)) {
      const row = parseRow(name, value, win);
      if (row) rows.push(row);
      else missing.push(name);
    }
  }
  rows.sort((a, b) => b.total - a.total);
  const ignored = new Set(excluded);
  const included = rows.filter((row) => !ignored.has(row.name));
  return {
    rows,
    missing,
    all: totals(included),
    spot: totals(included.filter((row) => row.kind === "spot")),
    perp: totals(included.filter((row) => row.kind === "perp")),
  };
}
