import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { WalletView, WalletTokenBalance } from "../data/etherscan";
import { filterPositions, positions } from "./positions";

function token(contract: string, overrides: Partial<WalletTokenBalance> = {}): WalletTokenBalance {
  return {
    contract, symbol: contract, name: contract, balanceEst: 2, txCount: 1,
    usdPrice: 10, usdValue: 20, ...overrides,
  };
}

function wallet(overrides: Partial<WalletView> = {}): WalletView {
  return {
    address: "address", chainId: 1, chainName: "Ethereum", nativeSymbol: "ETH",
    nativeBalance: 2, nativeUsd: 40, estValueUsd: 100, tokens: [], activity: [],
    tokenScan: { rows: 0, capped: false }, updatedAt: "", ...overrides,
  };
}

describe("positions", () => {
  it("ordena sem alterar a carteira e usa o total da fonte para os pesos", () => {
    const view = wallet({ tokens: [token("small"), token("large", { usdValue: 50 })] });
    const rows = positions(view, "Nativo");
    assert.deepEqual(rows.map((r) => r.key), ["large", "native", "small"]);
    assert.deepEqual(rows.map((r) => r.share), [0.5, 0.4, 0.2]);
    assert.deepEqual(view.tokens.map((r) => r.contract), ["small", "large"]);
    assert.equal(rows[1].price, 20);
    const partial = positions(wallet({ tokens: [token("small")] }), "Nativo");
    assert.ok(partial.reduce((sum, r) => sum + (r.share ?? 0), 0) < 1);
  });

  it("exclui spam, preços desconhecidos e valores não finitos", () => {
    const rows = positions(wallet({
      nativeUsd: null, estValueUsd: null,
      tokens: [
        token("spam", { suspect: true, name: "Prémio" }),
        token("unknown", { usdPrice: null }),
        token("invalid", { usdValue: Infinity }),
        token("badprice", { usdPrice: NaN }),
      ],
    }), "Nativo");
    assert.ok(rows.every((r) => r.value === null && r.share === null));
    assert.equal(rows.find((r) => r.key === "spam")?.name, "");
    assert.equal(rows.find((r) => r.key === "badprice")?.price, null);
  });

  it("mantém pesos desconhecidos quando o total é zero ou inválido", () => {
    for (const estValueUsd of [0, NaN, Infinity, null]) {
      assert.ok(positions(wallet({ estValueUsd }), "Nativo").every((r) => r.share === null));
    }
  });
});

describe("filterPositions", () => {
  it("pesquisa símbolo, nome e contrato sem distinguir acentos ou maiúsculas", () => {
    const rows = positions(wallet({ tokens: [
      token("0xAbC", { symbol: "ABC", name: "Crédito" }),
      token("spam", { name: "Prémio", suspect: true }),
    ] }), "Nativo");
    assert.equal(filterPositions(rows, "  CREDITO ", "all")[0]?.key, "0xAbC");
    assert.equal(filterPositions(rows, "0xabc", "all")[0]?.key, "0xAbC");
    assert.equal(filterPositions(rows, "abc", "all")[0]?.key, "0xAbC");
    assert.equal(filterPositions(rows, "premio", "all").length, 0);
    assert.equal(filterPositions(rows, " ", "all").length, 3);
    assert.equal(filterPositions(rows, "", "priced").length, 2);
    assert.equal(filterPositions(rows, "", "unpriced").length, 1);
    assert.equal(filterPositions(rows, "", "estimated").length, 2);
  });
});
