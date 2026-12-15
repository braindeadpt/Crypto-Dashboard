import { expect, test } from "@playwright/test";

// Dados reais da Binance e da liquidate.fun: o teste verifica a forma e a honestidade, não valores.
test.describe("Mercado · acções em perpétuos", () => {
  test("MSTR e NVDA com fonte, hora, direcção e o aviso de que não é a acção na bolsa", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/pt/mercado", { waitUntil: "domcontentloaded" });
    const sec = page.getByTestId("stock-perps");
    await expect(sec).toBeVisible({ timeout: 45_000 });
    await expect(sec.getByRole("heading", { name: "Acções em perpétuos" })).toBeVisible();

    for (const tk of ["MSTR", "NVDA"]) {
      const card = sec.getByTestId(`stock-perp-${tk}`);
      await expect(card).toBeVisible();
      const text = await card.innerText();
      expect(text, `${tk}: direcção sempre com ▲▼`).toMatch(/[▲▼■]/);
      expect(text, `${tk}: hora da Binance`).toMatch(/Binance às \d{2}:\d{2}/);
      expect(text, `${tk}: liquidações com fonte ou falha assumida`).toMatch(
        /liquidate\.fun às \d{2}:\d{2}|liquidações indisponíveis/,
      );
      expect(text, `${tk}: frase do índice completa`).toMatch(/contrato .*(acima|abaixo)|igual ao índice/);
      expect(text, "formato PT: sem '$' antes do número").not.toMatch(/\$\d/);
    }
    await expect(sec).toContainText("não é a cotação da acção na bolsa");
    const all = await sec.innerText();
    expect(all, "sem sinais de compra/venda").not.toMatch(/\b(compra já|vende já|buy now|sell now)\b/i);
  });

  test("em inglês, o mesmo aviso", async ({ page }) => {
    await page.goto("/en/mercado", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("stock-perps")).toContainText("not the stock's exchange quote", { timeout: 45_000 });
  });
});
