import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  btcAccountKind,
  buildMonths,
  buildWeekHour,
  classifyAction,
  decodeAbiString,
  delegateOf,
  evmAccountKind,
  isSuspectToken,
  lisbonDowHour,
  parseUint256,
  topCounterparties,
  utxoBuckets,
} from "@/lib/wallet/analysis";

describe("tipo de conta", () => {
  it("EVM: sem código = conta normal; 0xef0100 = delegação 7702; resto = contrato", () => {
    assert.equal(evmAccountKind("0x"), "eoa");
    assert.equal(evmAccountKind(null), "eoa");
    const deleg = "0xef0100" + "5a7fc11397e9a8ad41bf10bf13f22b0a63f96f6d";
    assert.equal(evmAccountKind(deleg), "eoa7702");
    assert.equal(delegateOf(deleg), "0x5a7fc11397e9a8ad41bf10bf13f22b0a63f96f6d");
    assert.equal(evmAccountKind("0x6080604052"), "contract");
  });

  it("Bitcoin: o prefixo diz o formato", () => {
    assert.equal(btcAccountKind("1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa"), "btc-p2pkh");
    assert.equal(btcAccountKind("3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy"), "btc-p2sh");
    assert.equal(btcAccountKind("bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh"), "btc-p2wpkh");
    assert.equal(btcAccountKind("bc1qrp33g0q5c5txsp9arysrx4k6zdkfs4nce4xj0gdcccefvpysxf3qccfmv3"), "btc-p2wsh");
    assert.equal(btcAccountKind("bc1p5d7rjq7g6rdk2yhzks9smlaqtedr4dekq08ge8ztwac72sfr9rusxg3297"), "btc-p2tr");
  });
});

describe("classifyAction", () => {
  const uniV2 = "0x7a250d5630b4cf539739df2c5dacb4c659f2488d";
  it("envio simples, deploy, approve, swap", () => {
    assert.equal(classifyAction({ input: "0x", to: "0xabc" }, 1), "send");
    assert.equal(classifyAction({ input: "0x6080", to: "" }, 1), "deploy");
    assert.equal(classifyAction({ input: "0x095ea7b3", to: "0xtok", functionName: "approve(address,uint256)" }, 1), "approve");
    assert.equal(
      classifyAction({ input: "0x18cbafe5", to: uniV2, functionName: "swapExactTokensForETH(uint256,uint256,address[],address,uint256)" }, 1),
      "swap",
    );
  });
  it("multicall num router conhecido é swap; noutro sítio é smart", () => {
    assert.equal(
      classifyAction({ input: "0xac9650d8", to: "0xe592427a0aece92de3edee1f18e0157c05861564", functionName: "multicall(bytes[])" }, 1),
      "swap",
    );
    assert.equal(classifyAction({ input: "0xac9650d8", to: "0x1234", functionName: "multicall(bytes[])" }, 1), "smart");
  });
  it("ENS, DeFi, transferência de token e o resto", () => {
    assert.equal(classifyAction({ input: "0x10f13a8c", to: "0x1", functionName: "setText(bytes32,string,string)" }, 1), "names");
    assert.equal(classifyAction({ input: "0xd0e30db0", to: "0x1", functionName: "deposit()" }, 1), "defi");
    assert.equal(classifyAction({ input: "0xa9059cbb", to: "0x1", functionName: "transfer(address,uint256)" }, 1), "token");
    assert.equal(classifyAction({ input: "0x12345678", to: "0x1", functionName: "" }, 1), "other");
  });
});

describe("tempo", () => {
  it("hora de Lisboa respeita a hora de Verão", () => {
    // 2026-07-06 (segunda) 12:00 UTC = 13h em Lisboa
    assert.deepEqual(lisbonDowHour(Date.UTC(2026, 6, 6, 12) / 1000), [0, 13]);
    // 2026-01-04 (domingo) 23:30 UTC = 23h em Lisboa
    assert.deepEqual(lisbonDowHour(Date.UTC(2026, 0, 4, 23, 30) / 1000), [6, 23]);
  });

  it("grelha 7×24 soma todos os eventos", () => {
    const g = buildWeekHour([Date.UTC(2026, 6, 6, 12) / 1000, Date.UTC(2026, 6, 6, 12, 5) / 1000]);
    assert.equal(g.length, 7);
    assert.equal(g[0][13], 2);
    assert.equal(g.flat().reduce((s, v) => s + v, 0), 2);
  });

  it("meses contínuos: os meses sem movimento aparecem a zero", () => {
    const t = (y: number, m: number) => Date.UTC(y, m - 1, 15) / 1000;
    const months = buildMonths([
      { t: t(2026, 1), dir: "in", native: 1 },
      { t: t(2026, 4), dir: "out", native: 0.5 },
      { t: t(2026, 4), dir: "self", native: 9 },
    ]);
    assert.deepEqual(months.map((m) => m.month), ["2026-01", "2026-02", "2026-03", "2026-04"]);
    assert.equal(months[1].txIn + months[1].txOut, 0);
    assert.deepEqual(months[3], { month: "2026-04", txIn: 0, txOut: 1, volIn: 0, volOut: 0.5 });
  });

  it("vira o ano e respeita o máximo", () => {
    const t = (y: number, m: number) => Date.UTC(y, m - 1, 2) / 1000;
    const months = buildMonths([{ t: t(2025, 11), dir: "in", native: 0 }, { t: t(2026, 2), dir: "in", native: 0 }], 3);
    assert.deepEqual(months.map((m) => m.month), ["2025-12", "2026-01", "2026-02"]);
  });
});

describe("contrapartes", () => {
  it("agrupa, conta entradas/saídas, ignora 'self' e etiqueta contratos conhecidos", () => {
    const uni = "0x7A250D5630B4CF539739DF2C5DACB4C659F2488D";
    const list = topCounterparties(
      [
        { other: uni, dir: "out", native: 1, t: 100 },
        { other: uni.toLowerCase(), dir: "out", native: 2, t: 200 },
        { other: "0xabc", dir: "in", native: 0, t: 50 },
        { other: "0xme", dir: "self", native: 0, t: 60 },
      ],
      1,
      (a) => `https://etherscan.io/address/${a}`,
    );
    assert.equal(list.length, 2);
    assert.equal(list[0].n, 2);
    assert.equal(list[0].nOut, 2);
    assert.equal(list[0].native, 3);
    assert.equal(list[0].label, "Uniswap V2 Router");
    assert.equal(list[0].last, new Date(200_000).toISOString());
    assert.equal(list[1].label, null);
  });

  it("etiquetas verificadas na Etherscan (Dez 2026), não de memória", () => {
    const label = (a: string) => topCounterparties([{ other: a, dir: "out", native: 0, t: 1 }], 1, (x) => x)[0].label;
    assert.equal(label("0x503828976d22510aad0201ac7ec88293211d23da"), "Coinbase 12");
    assert.equal(label("0x2910543af39aba0cd09dbb2d50200b3e800a63d2"), "Kraken 1");
    assert.equal(label("0x3fc91a3afd70395cd496c647d5a6cc9d4b2b7fad"), "Uniswap Universal Router v1.2");
    assert.equal(label("0xef1c6e67703c7bd7107eed8303fbe6ec2554bf6b"), "Uniswap Universal Router v1");
  });

  it("etiquetas só valem na Ethereum (excepto Permit2)", () => {
    const arb = topCounterparties([{ other: "0x7a250d5630b4cf539739df2c5dacb4c659f2488d", dir: "out", native: 0, t: 1 }], 42161, (a) => a);
    assert.equal(arb[0].label, null);
    const permit = topCounterparties([{ other: "0x000000000022d473030f116ddee9f6b43ac78ba3", dir: "out", native: 0, t: 1 }], 42161, (a) => a);
    assert.equal(permit[0].label, "Uniswap Permit2");
  });
});

describe("tokens", () => {
  it("uint256: zero, limitado e ilimitado (mesmo depois de gasto um pouco)", () => {
    assert.equal(parseUint256("0x0", 18).zero, true);
    assert.equal(parseUint256("0x", 18).zero, true);
    const five = parseUint256("0x" + (BigInt(10) ** BigInt(18) * BigInt(5)).toString(16), 18);
    assert.equal(five.value, 5);
    assert.equal(five.unlimited, false);
    assert.equal(parseUint256("0x" + "f".repeat(64), 18).unlimited, true);
    assert.equal(parseUint256("0xffffffffffffffffffffffffffffffffffffffffffffffffc87d2531626fffff", 6).unlimited, true);
  });

  it("spam: links, domínios e promessas no nome", () => {
    assert.equal(isSuspectToken("Visit claim-rewards.com", "CLAIM"), true);
    assert.equal(isSuspectToken("$ USDC Airdrop", "USDC"), true);
    assert.equal(isSuspectToken("Wrapped Ether", "WETH"), false);
    assert.equal(isSuspectToken("Uniswap", "UNI"), false);
  });

  it("descodifica symbol() em string dinâmica e bytes32", () => {
    const dyn =
      "0x" + "20".padStart(64, "0") + "3".padStart(64, "0") + Buffer.from("DAI").toString("hex").padEnd(64, "0");
    assert.equal(decodeAbiString(dyn), "DAI");
    assert.equal(decodeAbiString("0x" + Buffer.from("MKR").toString("hex").padEnd(64, "0")), "MKR");
    assert.equal(decodeAbiString("0x"), null);
  });
});

describe("UTXO", () => {
  it("separa por idade e conta o pó", () => {
    const now = 1_800_000_000;
    const day = 86400;
    const r = utxoBuckets(
      [
        { value: 500, t: now - 2 * day }, // pó, recente
        { value: 1e8, t: now - 60 * day },
        { value: 2e8, t: now - 6 * 365 * day },
        { value: 3000, t: null }, // por confirmar = idade 0
      ],
      now,
    );
    assert.equal(r.count, 4);
    assert.equal(r.dust, 1);
    assert.equal(r.buckets.find((b) => b.key === "d30")!.n, 2);
    assert.equal(r.buckets.find((b) => b.key === "d90")!.btc, 1);
    assert.equal(r.buckets.find((b) => b.key === "older")!.btc, 2);
  });
});
