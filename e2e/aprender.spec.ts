import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Aprender = literacia de autocustódia e tecnologia; impostos e lei em
 * Portugal vivem na Carteira, ao lado do que a pessoa tem.
 */

async function go(page: Page, path: string, level = "operator", width = 1440) {
  await page.setViewportSize({ width, height: 900 });
  await page.addInitScript((l) => {
    localStorage.clear();
    localStorage.setItem("clareza-expertise", l);
  }, level);
  await page.goto(path, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("load");
}

test.describe("Aprender · autocustódia e tecnologias", () => {
  test("abre na Autocustódia: percurso de 7 passos, com entropia e quiz no sítio certo", async ({ page }) => {
    await go(page, "/pt/aprender");
    await expect(page.getByRole("tab", { name: "Autocustódia" })).toHaveAttribute("aria-selected", "true");
    const path = page.getByTestId("aprender-autocustodia");
    await expect(path.locator("[data-testid^=passo-]")).toHaveCount(7);
    // nada de lei/impostos aqui
    await expect(page.getByRole("tab", { name: /Legal|Fiscal/ })).toHaveCount(0);
    await expect(page.getByTestId("passo-escolher").getByTestId("guide-catalog").locator("li")).toHaveCount(6);
    await expect(page.getByTestId("passo-partilhar")).toContainText("2 de 3");
    await expect(page.getByTestId("passo-usar")).toContainText("Envenenamento de endereços");
    await expect(page.getByTestId("passo-usar").getByRole("link", { name: /autorizações de gasto/ })).toHaveAttribute("href", "/pt/ferramentas");
  });

  test("o separador vive no endereço: #tecnologias abre as Tecnologias e #seguranca cai na Autocustódia", async ({ page }) => {
    await go(page, "/pt/aprender#tecnologias");
    await expect(page.getByRole("tab", { name: "Tecnologias" })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("aprender-tecnologias").locator("[data-testid^=passo-]")).toHaveCount(5);
    await page.getByRole("tab", { name: "Ciclo BTC" }).click();
    await expect(page).toHaveURL(/#ciclo$/);

    await go(page, "/pt/aprender#seguranca");
    await expect(page.getByRole("tab", { name: "Autocustódia" })).toHaveAttribute("aria-selected", "true");
  });

  test("Analista abre exemplos e fontes; Operador deixa-os fechados", async ({ page }) => {
    await go(page, "/pt/aprender", "operator");
    await expect(page.getByTestId("passo-perceber").locator("details").first()).not.toHaveAttribute("open", "");
    await go(page, "/pt/aprender", "analyst");
    await expect(page.getByTestId("passo-perceber").locator("details").first()).toHaveAttribute("open", "");
  });

  test("telemóvel 390: o percurso cabe no ecrã", async ({ page }) => {
    await go(page, "/pt/aprender", "citizen", 390);
    const res = await page.evaluate(() => {
      const body = document.querySelector("[data-testid=passo-perceber] article p:nth-of-type(2)");
      return {
        overflowX: document.documentElement.scrollWidth - window.innerWidth,
        textRight: body ? body.getBoundingClientRect().right : 0,
      };
    });
    expect(res.overflowX).toBeLessThanOrEqual(0);
    expect(res.textRight, "texto do passo dentro do ecrã").toBeLessThanOrEqual(390);
  });
});

test.describe("Carteira · impostos e lei em Portugal", () => {
  test("#impostos abre o separador fiscal com o aviso do contabilista certificado", async ({ page }) => {
    await go(page, "/pt/ferramentas#impostos");
    await expect(page.getByRole("tab", { name: "Impostos e lei em Portugal" })).toHaveAttribute("aria-selected", "true");
    const tax = page.getByTestId("carteira-impostos");
    await expect(tax).toContainText("contabilista certificado (TOC)");
    await expect(tax).toContainText("MiCA");
    // ortografia do projecto: meses com maiúscula
    expect(await tax.innerText()).not.toMatch(/\b\d{1,2} de (janeiro|junho|dezembro)\b/);
  });

  test("depois do relatório, «E isto paga imposto?» leva ao separador fiscal", async ({ page }) => {
    const eth = JSON.parse(readFileSync(resolve("e2e/fixtures/wallet-eth-full.json"), "utf8"));
    await page.route("**/api/wallet?**", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(eth) }),
    );
    await go(page, "/pt/ferramentas");
    await page.getByRole("button", { name: "Vitalik (ETH)" }).click();
    const bridge = page.getByTestId("tax-bridge");
    await expect(bridge).toContainText("E isto paga imposto?");
    await bridge.getByRole("button", { name: /Ver impostos e lei/ }).click();
    await expect(page).toHaveURL(/#impostos$/);
    await expect(page.getByTestId("carteira-impostos")).toBeVisible();
  });
});
