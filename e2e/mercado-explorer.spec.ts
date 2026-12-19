import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/pt/mercado", { waitUntil: "domcontentloaded" });
  const canvas = page.getByTestId("market-bubbles").locator("canvas");
  await expect.poll(() => canvas.evaluate(el => el.style.width)).not.toBe("");
});

test("Mercado keeps filters and picks between the map and sortable list", async ({ page }) => {
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await button("Mapa").click();
  await page.getByTestId("map-equal").click();
  const tiles = page.getByTestId("market-tile");
  const bitcoin = tiles.filter({ hasText: /BTC/ }).first();
  await bitcoin.click();
  await expect(bitcoin).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("compare-asset").click();
  await expect(page.getByTestId("open-comparison")).toBeDisabled();

  const search = page.getByRole("searchbox");
  await search.fill("Ethereum");
  await button("Lista").click();
  await expect(search).toHaveValue("Ethereum");
  const picks = page.getByTestId("compare-asset");
  await picks.first().click();
  await page.getByTestId("open-comparison").click();
  const dialog = page.getByRole("dialog", { name: "Comparar activos" });
  await expect(dialog).toContainText("Bitcoin");
  await expect(dialog).toContainText("Ethereum");
  const plot = dialog.getByRole("slider");
  if (await plot.count()) {
    await plot.press("Home");
    await expect(plot).toHaveAttribute("aria-valuenow", "0");
    await plot.press("ArrowRight");
    await expect(plot).toHaveAttribute("aria-valuenow", "1");
  } else {
    await expect(dialog).toContainText("duas séries completas");
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await search.fill("");
  await button("Stablecoins").click();
  await expect(page.getByTestId("market-row").first()).toBeVisible();
  await expect(page.getByTestId("market-row").filter({hasText:"Bitcoin"})).toHaveCount(0);
  await picks.first().click();
  await expect(picks.nth(1)).toBeDisabled();
  await button("Limpar").click();
  const sort = page.getByTestId("sort-price");
  await sort.click();
  await expect(sort.locator("..")).toHaveAttribute("aria-sort","descending");
  await sort.click();
  await expect(sort.locator("..")).toHaveAttribute("aria-sort","ascending");
  await button("Mapa").click();
  await expect(page.getByTestId("map-equal")).toHaveAttribute("aria-pressed","true");
  await expect(button("Stablecoins")).toHaveAttribute("aria-pressed","true");
});

test("narrow list keeps details accessible and clears empty results", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.getByRole("button", { name: "Lista", exact: true }).click();
  const search = page.getByRole("searchbox");
  await search.fill("zz-unknown-asset");
  await page.getByRole("button", { name: "Repor filtros" }).click();
  await expect(search).toHaveValue("");
  await page.getByTestId("market-row").first().locator("[aria-expanded]").click();
  await expect(page.locator("table dl")).toContainText("Volume 24 h");
  await expect(page.locator("table dl")).toContainText("Capitalização");
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
});
