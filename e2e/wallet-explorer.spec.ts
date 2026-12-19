import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const wallet = JSON.parse(readFileSync(resolve("e2e/fixtures/wallet-eth-full.json"), "utf8"));
const hl = { address: wallet.address, updatedAt: "2026-12-10T19:00:00Z", exists: false,
  account: null, positions: [], openOrders: [], spotBalances: [] };

for (const { locale, width } of [{ locale: "pt", width: 390 }, { locale: "en", width: 1440 }]) {
  test(`wallet explorer · ${locale} · ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(() => localStorage.setItem("clareza-expertise", "operator"));
    await page.route("**/api/wallet?**", async (route) => {
      const deep = new URL(route.request().url()).searchParams.get("depth") === "full";
      await route.fulfill({ json: deep ? wallet : { ...wallet, analysis: undefined } });
    });
    await page.route("**/api/wallet/hyperliquid?**", (route) => route.fulfill({ json: hl }));
    await page.goto(`/${locale}/ferramentas`, { waitUntil: "load" });
    await page.getByRole("button", { name: "Vitalik (ETH)" }).click();
    await expect(page.getByTestId("wallet-reading")).toBeVisible();
    await expect(page.getByText(locale === "pt" ? /Actividade recente/i : /Recent activity/i)).toHaveCount(1);

    const picks = page.getByTestId("allocation-pick");
    const detail = page.getByTestId("position-detail");
    await expect(picks.first()).toContainText("ETH");
    await expect(picks.filter({ hasText: "SIF" })).toHaveCount(0);
    await picks.first().click();
    await expect(picks.first()).toHaveAttribute("aria-pressed", "true");
    await expect(detail).toContainText("ETH");
    await picks.first().click();
    await expect(picks.first()).toHaveAttribute("aria-pressed", "false");

    const search = page.getByTestId("position-search");
    const filter = page.getByTestId("position-filter");
    const rows = page.getByTestId("position-row");
    await filter.selectOption("unpriced");
    await search.fill("0xc354c1312e6c5ee0cbc0bd33c2645348ed4ec73c");
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText("SIF");
    const toggle = rows.first().getByTestId("position-toggle");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(detail).toContainText("SIF");
    await page.getByTestId("position-reset").click();
    await expect(search).toHaveValue("");
    await expect(filter).toHaveValue("all");
    await search.fill("WETH");
    await expect(rows.first()).toContainText("WETH");
    await expect(page.getByTestId("wallet-positions")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
}

test("a late wallet lookup cannot replace the latest network", async ({page}) => {
  const btc = JSON.parse(readFileSync(resolve("e2e/fixtures/wallet-btc-full.json"), "utf8"));
  let release!: () => void;
  const delayed = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/wallet?**", async route => {
    const chain = new URL(route.request().url()).searchParams.get("chain");
    if (chain === "1") await delayed;
    await route.fulfill({ json: chain === "btc" ? btc : wallet });
  });
  await page.route("**/api/wallet/hyperliquid?**", route => route.fulfill({ json: hl }));
  await page.goto("/pt/ferramentas", { waitUntil: "load" });
  const first = page.waitForRequest(/wallet\?.*chain=1/);
  await page.getByRole("button", { name: "Vitalik (ETH)" }).click();
  await first;
  await page.getByRole("button", { name: /Bitcoin \(BTC/ }).click();
  const hero = page.getByTestId("wallet-hero");
  await expect(hero).toContainText("Bitcoin");
  const pending = page.waitForResponse(/wallet\?.*chain=1/);
  release();
  await (await pending).finished();
  await page.getByTestId("position-toggle").first().click();
  await expect(page.getByTestId("position-detail")).toContainText("BTC");
  await expect(hero).toContainText("Bitcoin");
  await expect(page.getByTestId("wallet-hl")).toHaveCount(0);
});
