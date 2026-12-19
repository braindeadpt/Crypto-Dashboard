import type { WalletView } from "../data/etherscan";

export type Position = {
  key: string;
  symbol: string;
  name: string;
  amount: number;
  price: number | null;
  value: number | null;
  exact: boolean;
  suspect: boolean;
  share: number | null;
};

export type PositionFilter = "all" | "priced" | "unpriced" | "estimated";

function knownNumber(value: number | null): number | null {
  return value != null && Number.isFinite(value) && value >= 0 ? value : null;
}

export function positions(view: WalletView, nativeLabel: string): Position[] {
  const total = knownNumber(view.estValueUsd);
  const nativePrice = view.nativeBalance > 0 && Number.isFinite(view.nativeBalance)
    ? knownNumber(view.nativeUsd == null ? null : view.nativeUsd / view.nativeBalance)
    : null;
  const rows: Position[] = [
    {
      key: "native",
      symbol: view.nativeSymbol,
      name: nativeLabel,
      amount: view.nativeBalance,
      price: nativePrice,
      value: knownNumber(view.nativeUsd),
      exact: true,
      suspect: false,
      share: null,
    },
    ...view.tokens.map((token): Position => {
      const price = token.suspect ? null : knownNumber(token.usdPrice);
      return {
        key: token.contract,
        symbol: token.symbol,
        name: token.suspect ? "" : token.name,
        amount: token.balanceEst,
        price,
        value: price == null ? null : knownNumber(token.usdValue),
        exact: !!token.balanceExact,
        suspect: !!token.suspect,
        share: null,
      };
    }),
  ];
  for (const row of rows) {
    row.share = total != null && total > 0 && row.value != null ? knownNumber(row.value / total) : null;
  }
  return rows.sort((a, b) => {
    if (a.value == null) return b.value == null ? 0 : 1;
    if (b.value == null) return -1;
    return b.value - a.value;
  });
}

function searchable(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

export function filterPositions(rows: Position[], query: string, filter: PositionFilter): Position[] {
  const needle = searchable(query.trim());
  return rows.filter((row) => {
    if (filter === "priced" && row.value == null) return false;
    if (filter === "unpriced" && row.value != null) return false;
    if (filter === "estimated" && row.exact) return false;
    if (!needle) return true;
    return [row.symbol, row.suspect ? "" : row.name, row.key]
      .some((field) => searchable(field).includes(needle));
  });
}
