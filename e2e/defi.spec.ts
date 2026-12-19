import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import type { DefiSnapshot } from "../src/lib/types";

const data: DefiSnapshot = JSON.parse(readFileSync("data/snapshots/defi.json","utf8"));
const protocols = data.protocols.filter(p => p.category.trim().toLowerCase() !== "cex");

test("DeFi · as ligações seguem a amostra e a ordenação aplica-se às duas vistas", async ({ page }) => {
  await page.goto("/pt/defi", { waitUntil: "domcontentloaded" });
  const map = page.getByTestId("defi-map");
  const chain = page.getByTestId("defi-chain").first();
  const top = [...protocols].sort((a,b) => b.tvl - a.tvl).slice(0,10);
  const related = top.filter(p => p.chains.includes(data.chains[0].name));
  await expect(map).toBeVisible();
  await expect(page.getByTestId("defi-protocol")).toHaveCount(top.length);
  await chain.focus();
  await page.keyboard.press("Enter");
  await expect(chain).toHaveAttribute("aria-pressed","true");
  await expect(map.locator('svg g[data-mode="active"]')).toHaveCount(related.length);
  await page.keyboard.press("Escape");
  await expect(chain).toHaveAttribute("aria-pressed","false");
  await page.getByTestId("defi-sort-move").click();
  const movement = (v: number | null) => v == null ? -1 : Math.abs(v);
  const leader = [...protocols].sort((a,b) =>
    movement(b.change1d) - movement(a.change1d) || b.tvl - a.tvl)[0];
  await expect(page.getByTestId("defi-protocol").first()).toContainText(leader.name);
  await page.getByTestId("defi-view-ring").click();
  await expect(page.locator("#defi ol li").first()).toContainText(leader.name);
  await page.getByTestId("defi-view-map").click();
  await expect(page.getByTestId("defi-sort-move")).toHaveAttribute("aria-pressed","true");
});

test("DeFi · mobile chart and protocol selection work with reduced motion", async ({ page }) => {
  await page.setViewportSize({width: 390, height: 844});
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.goto("/en/defi", {waitUntil:"domcontentloaded"});
  const period = page.getByRole("button",{name:"90d",exact:true});
  await period.click();
  await expect(period).toHaveAttribute("aria-pressed","true");
  const chart = page.getByRole("slider",{name:/arrow keys/i});
  await chart.focus();
  await page.keyboard.press("Home");
  await expect(chart).toHaveAttribute("aria-valuenow","0");
  await page.keyboard.press("End");
  await expect(chart).toHaveAttribute("aria-valuenow", (await chart.getAttribute("aria-valuemax"))!);
  await page.getByTestId("defi-protocol").first().click();
  await page.getByTestId("defi-reset").click();
  await expect(page.getByTestId("defi-reset")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
});
