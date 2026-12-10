import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const fixture = (name: string) => JSON.parse(readFileSync(resolve("e2e/fixtures", name), "utf8")) as Record<string, unknown>;
const ethFull = fixture("wallet-eth-full.json");
const btcFull = fixture("wallet-btc-full.json");

/**
 * Relatório da Carteira — a interface com respostas REAIS gravadas
 * (endereços públicos: Vitalik e o endereço Génese). Os testes de
 * `carteira.spec.ts` continuam a bater nas APIs vivas; aqui prova-se que a
 * leitura, o dial e o formato PT funcionam sem depender da rede.
 */

type Level = "citizen" | "operator" | "analyst";

/** Conta Hyperliquid sintética: uma posição perto da liquidação, outra sem preço de liquidação. */
const HL_VIEW = {
  address: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045",
  updatedAt: "2026-12-10T19:00:00Z",
  exists: true,
  account: { valueUsd: 10000, notionalUsd: 30000, marginUsedUsd: 1500, withdrawableUsd: 8000 },
  positions: [
    { coin: "BTC", side: "long", size: 0.5, valueUsd: 24000, entryPx: 49000, markPx: 48000, upnlUsd: -500, roePct: -12.5, liqPx: 45000, liqDistPct: -6.25, leverage: 10, leverageType: "cross", marginUsd: 2400 },
    { coin: "ETH", side: "short", size: 4, valueUsd: 6000, entryPx: 1550, markPx: 1500, upnlUsd: 200, roePct: 20, liqPx: null, liqDistPct: null, leverage: 5, leverageType: "isolated", marginUsd: 1200 },
  ],
  openOrders: [{ coin: "BTC", side: "sell", px: 45500, sizeUsd: 22750, trigger: true, type: "Stop Market", reduceOnly: true, time: "2026-12-10T18:00:00Z" }],
  activity24h: { fills: 12, volumeUsd: 85000, realizedUsd: -120, feesUsd: 30, liquidations: 0, capped: false },
  funding7d: { netUsd: -14.5, payments: 168, capped: false },
  spotBalances: [{ coin: "USDC", amount: 250 }],
};

async function open(page: Page, which: "eth" | "btc", level: Level, width = 1440, hl: unknown = HL_VIEW) {
  const full = which === "eth" ? ethFull : btcFull;
  await page.setViewportSize({ width, height: 900 });
  await page.route("**/api/wallet?**", async (route) => {
    const url = new URL(route.request().url());
    const deep = url.searchParams.get("depth") === "full";
    // a consulta rápida não traz análise; a completa chega depois
    const body = deep ? full : { ...full, analysis: undefined };
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  });
  // a conta Hyperliquid tem rota própria (registada depois: tem prioridade sobre a de cima)
  await page.route("**/api/wallet/hyperliquid?**", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(hl) }),
  );
  await page.addInitScript((l) => {
    localStorage.clear();
    localStorage.setItem("clareza-expertise", l);
  }, level);
  await page.goto("/pt/ferramentas", { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("load");
  await page.getByRole("button", { name: which === "eth" ? "Vitalik (ETH)" : /Bitcoin \(BTC/ }).click();
  await page.getByTestId("wallet-reading").waitFor({ timeout: 30_000 });
}

test.describe("Carteira · relatório on-chain", () => {
  test("Ethereum: retrato, leitura em frases, posições e autorizações", async ({ page }) => {
    await open(page, "eth", "operator");
    const hero = page.getByTestId("wallet-hero");
    await expect(hero).toContainText("Setembro de 2015");
    await expect(hero).toContainText("Conta normal + smart account");
    await expect(hero).toContainText("5979");

    const reading = await page.getByTestId("wallet-reading").innerText();
    expect(reading).toMatch(/activa desde 28 de Setembro de 2015/);
    expect(reading).toMatch(/autorizações ilimitadas ainda activas/);
    // sem fragmentos de template nem formato brasileiro/inglês
    expect(reading).not.toMatch(/\{|\}|undefined|NaN/);
    expect(reading).not.toMatch(/\d\.\d{3}\b/);

    await expect(page.getByTestId("wallet-approvals")).toContainText("Ilimitada");
    await expect(page.getByTestId("wallet-approvals").getByRole("link", { name: /Rever e revogar/ })).toHaveAttribute(
      "href",
      "https://etherscan.io/tokenapprovalchecker",
    );
    // a tabela de posições começa pelo que tem preço; o resto fica à distância de um clique
    await expect(page.getByTestId("wallet-positions").getByText("saldo real").first()).toBeVisible();
    await expect(page.getByTestId("wallet-positions").getByRole("button", { name: /Mostrar todas/ })).toBeVisible();
  });

  test("dial: Essencial esconde os padrões, Operador mostra-os, Analista junta horário e método", async ({ page }) => {
    await open(page, "eth", "citizen");
    await expect(page.getByTestId("wallet-approvals")).toBeVisible();
    await expect(page.getByTestId("wallet-months")).toHaveCount(0);
    await expect(page.getByTestId("wallet-actions")).toHaveCount(0);

    await open(page, "eth", "operator");
    await expect(page.getByTestId("wallet-months")).toBeVisible();
    await expect(page.getByTestId("wallet-actions")).toBeVisible();
    await expect(page.getByTestId("wallet-counterparties")).toBeVisible();
    await expect(page.getByTestId("wallet-weekhour")).toHaveCount(0);

    await open(page, "eth", "analyst");
    await expect(page.getByTestId("wallet-weekhour")).toBeVisible();
    await expect(page.getByTestId("wallet-largest")).toBeVisible();
  });

  test("amostra declarada e meses parciais assinalados (Regra nº1)", async ({ page }) => {
    await open(page, "eth", "operator");
    await expect(page.getByTestId("wallet-sample")).toContainText(/Amostra: 1000 transacções/);
    await expect(page.getByTestId("wallet-months")).toContainText("Meses esbatidos");
  });

  test("Bitcoin: totais de sempre exactos, amostra honesta e reutilização", async ({ page }) => {
    await open(page, "btc", "operator");
    const hero = page.getByTestId("wallet-hero");
    await expect(hero).toContainText("Legacy (P2PKH)");
    // com só uma amostra, o herói não inventa uma data de nascimento
    await expect(hero).toContainText("a amostra só chega a");

    const reading = await page.getByTestId("wallet-reading").innerText();
    expect(reading).toMatch(/Participou em 67\s799 transacções/);
    expect(reading).toMatch(/pelo menos \d+ movimentos/);
    expect(reading).not.toMatch(/100 %/);

    const btc = page.getByTestId("wallet-btc");
    await expect(btc).toContainText("Recebido desde sempre");
    await expect(btc).toContainText("Endereço reutilizado");
    await expect(page.getByTestId("wallet-utxo")).toContainText(/Mais de 500 moedas/);
  });

  test("formato PT em todo o relatório: sem '$' antes do número nem '%' colado", async ({ page }) => {
    await open(page, "eth", "analyst");
    const text = await page.getByTestId("wallet-report").innerText();
    expect(text.match(/\$\d/g), "'$' antes de dígito").toBeNull();
    expect(text.match(/.{0,12}\d%/g), "'%' colado ao número").toBeNull();
    expect(text.match(/\d\.\d+\s?[BMkK]\b/g), "compacto inglês").toBeNull();
  });

  test("telemóvel 390: sem scroll horizontal e o valor de cada posição visível", async ({ page }) => {
    await open(page, "eth", "citizen", 390);
    const res = await page.evaluate(() => ({
      overflowX: document.documentElement.scrollWidth - window.innerWidth,
      valueCol: (() => {
        const th = [...document.querySelectorAll("[data-testid=wallet-positions] th")].find((e) => /Valor/.test(e.textContent ?? ""));
        if (!th) return null;
        const r = th.getBoundingClientRect();
        return r.right <= window.innerWidth && r.width > 0;
      })(),
    }));
    expect(res.overflowX).toBeLessThanOrEqual(0);
    expect(res.valueCol, "coluna Valor dentro do ecrã").toBe(true);
  });

  test("erros explicados em português: rede paga na chave gratuita", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.route("**/api/wallet?**", (route) =>
      route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "chain-paid" }) }),
    );
    await page.goto("/pt/ferramentas", { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("load");
    await page.getByPlaceholder("0x…").fill("0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045");
    await page.getByRole("radio", { name: "Base" }).click();
    await page.getByRole("button", { name: /^Ver$/ }).click();
    await expect(page.locator("p[role=alert]")).toContainText("A Base não está incluída na chave gratuita da Etherscan");
  });
  test("limite da chave partilhada: sugere a chave própria, com os passos e o botão de guardar", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.route("**/api/wallet?**", (route) =>
      route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "rate" }) }),
    );
    await page.addInitScript(() => localStorage.clear());
    await page.goto("/pt/ferramentas", { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("load");
    await page.getByRole("button", { name: "Vitalik (ETH)" }).click();
    const suggest = page.getByTestId("byok-suggest");
    await expect(suggest).toContainText("Usa a tua própria chave");
    await suggest.getByRole("button", { name: "Usar a minha chave" }).click();
    const panel = page.getByTestId("carteira-key");
    await expect(panel).toBeVisible();
    await expect(panel.locator("ol li")).toHaveCount(3);
    await expect(panel.getByRole("link", { name: /etherscan.io\/myapikey/ })).toHaveAttribute("href", "https://etherscan.io/myapikey");
    await expect(panel.getByRole("button", { name: "Guardar e consultar de novo" })).toBeDisabled();
  });
  test("Hyperliquid: conta do mesmo endereço, com o risco de liquidação dito numa frase", async ({ page }) => {
    await open(page, "eth", "operator");
    const hl = page.getByTestId("wallet-hl");
    await expect(hl).toContainText("Na Hyperliquid");
    await expect(hl).toContainText("alavancagem efectiva 3×");
    await expect(hl).toContainText("Se o BTC cair 6,3 % até 45 000, esta posição é liquidada.".replace(/ /g, " "));
    await expect(hl.getByTestId("hl-near-liq")).toContainText("Uma posição está a menos de 10 % do preço de liquidação");
    await expect(hl).toContainText("Sem preço de liquidação próximo");
    await expect(hl).toContainText("1 ordem aberta, 1 condicionada (stop/TP)");
    await expect(hl).toContainText("Pago em funding");
    const text = await hl.innerText();
    expect(text.match(/\$\d/g), "'$' antes de dígito").toBeNull();
  });

  test("Hyperliquid: Essencial vê a conta e as posições, não as ordens nem o funding", async ({ page }) => {
    await open(page, "eth", "citizen");
    const hl = page.getByTestId("wallet-hl");
    await expect(hl).toContainText("Valor da conta");
    await expect(hl).not.toContainText("Ordens abertas");
    await expect(hl).not.toContainText("Funding, 7 dias");
  });

  test("Hyperliquid: endereço sem conta diz-o, e Bitcoin não mostra o painel", async ({ page }) => {
    await open(page, "eth", "operator", 1440, { ...HL_VIEW, exists: false, positions: [], openOrders: [], spotBalances: [] });
    await expect(page.getByTestId("wallet-hl")).toContainText("Este endereço não tem conta na Hyperliquid.");
    await open(page, "btc", "operator");
    await expect(page.getByTestId("wallet-hl")).toHaveCount(0);
  });
});
