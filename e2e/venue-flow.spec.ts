import { expect, test } from "@playwright/test";

test("Fluxos separa bolsas, exclui mercados e recusa janelas em falta ou antigas", async ({ page }) => {
  await page.route("**/api/lq/flows", route => route.abort());
  await page.route("**/api/frente/lqsnap?**", route => {
    const coin = new URL(route.request().url()).searchParams.get("coin")?.toUpperCase();
    return route.fulfill({ json: {
      at: Date.now() - (coin === "ETH" ? 100_000 : 0),
      msgs: [{t:"intel", coin, vflow:{
        Coinbase: {k:"spot", "5":[80,20]},
        "Binance spot": {k:"spot", "5":[20,80]},
        Binance: {k:"perp", "5":[0,100]},
      }}],
    }});
  });
  await page.goto("/pt/fluxos", { waitUntil: "domcontentloaded" });
  const share = page.getByTestId("spot-share");
  await expect(share).toHaveText(/^50(?:,0)?\s*%$/);
  await expect(page.getByTestId("perp-share")).toHaveText(/^0(?:,0)?\s*%$/);
  const ribbons = page.getByTestId("venue-Coinbase").locator("svg path:first-child");
  await expect(ribbons).toHaveCount(2);
  const widths = await ribbons.evaluateAll(paths => paths.map(path => Number(path.getAttribute("stroke-width"))));
  expect(widths[1]).toBeCloseTo(4 * widths[0]);
  await page.getByTestId("venue-Coinbase").click();
  await page.getByTestId("venue-toggle").click();
  await expect(ribbons).toHaveCount(0);
  await expect(share).toHaveText(/^20(?:,0)?\s*%$/);
  await page.getByTestId("venue-window-60").click();
  await expect(share).toHaveText("—");
  await expect(page.locator("#exchanges")).toContainText(/Sem leitura válida.*Coinbase/);
  await page.getByTestId("venue-window-5").click();
  await page.getByTestId("venue-coin-ETH").click();
  await expect(page.getByTestId("venue-status")).toContainText("desactualizado");
  await expect(page.getByTestId("venue-Coinbase")).toHaveCount(0);
  await expect(share).toHaveText("—");
});

test("Modo TV usa o ecrã inteiro e acompanha a saída pelo navegador", async ({page}) => {
  await page.route("**/api/lq/flows", route => route.abort());
  await page.goto("/pt/fluxos", {waitUntil:"domcontentloaded"});
  const tv = page.getByTestId("flow-tv");
  await expect(tv).toBeInViewport();
  await tv.click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement?.id)).toBe("exchanges");
  await page.evaluate(() => document.exitFullscreen());
  await expect(tv).toHaveAttribute("aria-pressed","false");
  await tv.click();
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(true);
  await tv.click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement)).toBeNull();
});
