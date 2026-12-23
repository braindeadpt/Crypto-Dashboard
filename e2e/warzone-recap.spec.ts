import { expect, test, type Page } from "@playwright/test";

/**
 * Warzone · separador "Últimas 12 h" (API paga da liquidate.fun).
 * A rota /api/lq/recap é substituída por uma vista sintética: o teste não
 * gasta o orçamento diário de pedidos e não depende da rede.
 */

const VIEW = {
  coin: "BTC",
  asOf: "2026-12-10T17:00:00Z",
  late: false,
  period: {
    hours: 12,
    priceThen: 48621,
    priceNow: 47618,
    high: 48862,
    low: 47170,
    chgPct: -2.06,
    liqLongUsd: 103.7e6,
    liqShortUsd: 35.5e6,
    liquidations: 9846,
    largestLiqUsd: 7.26e6,
    oiChgPct: -2.9,
    fundingThen: -0.0024,
    fundingNow: 0.003,
    longThen: 62.9,
    longNow: 66,
    cascades: 14,
    clustersReached: 10,
  },
  hl: {
    sold: { liquidated: 41.7e6, closing: 496e6, opening: 631e6, twap: 5e6, total: 1174e6 },
    bought: { liquidated: 2.7e6, closing: 573e6, opening: 424e6, twap: 9e6, total: 1009e6 },
    stopsFired: { sell: 195e6, buy: 69e6 },
  },
  notable: [
    { t: "2026-12-10T16:04:00Z", kind: "funding_flip", to: "positive" },
    { t: "2026-12-10T15:05:00Z", kind: "oi_flush", usd: -146.6e6, pct: -0.0071, venues: 11 },
  ],
  day: {
    longUsd: 224e6,
    shortUsd: 82.7e6,
    longN: 15874,
    shortN: 6248,
    largestUsd: 11.4e6,
    byVenue: [
      { venue: "Hyperliquid", longUsd: 97.8e6, shortUsd: 17e6 },
      { venue: "Binance", longUsd: 60e6, shortUsd: 27e6 },
    ],
    series: Array.from({ length: 25 }, (_, i) => ({
      t: new Date(Date.UTC(2026, 11, 9, 17 + i)).toISOString(),
      longUsd: (i % 5) * 2e6,
      shortUsd: (i % 3) * 1e6,
      close: 50000 - i * 100,
    })),
    bucketMin: 60,
  },
  cascades: {
    thresholdPerMin: 2e6,
    count: 1,
    items: [{ start: "2026-12-09T19:04:00Z", minutes: 3, side: "long", usd: 28.3e6, peakMinUsd: 14e6, open: 50572, close: 50011 }],
  },
  unusual: [{ figure: "accounts_long_pct", now: 66, above30d: 0.05, low30d: 58.8, median30d: 72.4, high30d: 79.6 }],
  errors: {},
};

async function openRecap(page: Page, body: unknown, status = 200) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.route("**/api/lq/recap?**", (route) =>
    route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) }),
  );
  await page.addInitScript(() => {
    localStorage.clear();
    localStorage.setItem("clareza-expertise", "operator");
  });
  await page.goto("/pt", { waitUntil: "domcontentloaded" });
  await page.locator(".cl-canvas-card canvas").first().waitFor({ state: "visible", timeout: 60_000 });
  await page.getByRole("tab", { name: "Últimas 12 h" }).click();
  await expect(page.getByRole("tab", { name: "Últimas 12 h" })).toHaveAttribute("aria-selected", "true");
  return page.getByTestId("recap-stage");
}

test.describe("Warzone · Últimas 12 h", () => {
  test("mostra o período, o que está fora do normal e os acontecimentos em PT-PT", async ({ page }) => {
    const stage = await openRecap(page, VIEW);
    await expect(stage.locator(".cl-recap-hero")).toBeVisible();
    await expect(stage).toContainText("Liquidados, 12 h");
    await expect(stage).toContainText("Fora do normal");
    await expect(stage).toContainText("mais baixo do que em 95 % dos últimos 30 dias");
    await expect(stage).toContainText("O funding virou positivo");
    await expect(stage).toContainText("O open interest caiu");
    await expect(stage).toContainText("Hyperliquid por dentro");
    await expect(stage.locator(".cl-recap-svg")).toBeVisible();
    // formato PT e cor pelo efeito no preço
    const text = await stage.innerText();
    expect(text.match(/\$\d/g), "'$' antes de dígito").toBeNull();
    expect(text.match(/\d\.\d+\s?[BMk]\b/g), "compacto inglês").toBeNull();
    const longsColour = await stage.locator(".cl-recap-duel .is-down").first().evaluate((el) => getComputedStyle(el).color);
    const shortsColour = await stage.locator(".cl-recap-duel .is-up").first().evaluate((el) => getComputedStyle(el).color);
    expect(longsColour).not.toBe(shortsColour);
  });

  test("os números do topo não colapsam dentro do palco", async ({ page }) => {
    const stage = await openRecap(page, VIEW);
    const h = await stage.locator(".cl-recap-hero").evaluate((el) => el.getBoundingClientRect().height);
    expect(h, "altura da faixa de números").toBeGreaterThan(80);
  });

  test("em pausa mantém os dados com a hora da última leitura", async ({ page }) => {
    const stage = await openRecap(page, { ...VIEW, paused: true, lastGoodAt: "2026-12-10T18:35:00Z" });
    await expect(stage.locator(".cl-recap-hero")).toBeVisible();
    await expect(stage).toContainText(/Últimos dados disponíveis.*18:35/);
  });

  test("orçamento esgotado sem histórico indica a pausa", async ({ page }) => {
    const stage = await openRecap(page, {
      ...VIEW,
      period: null,
      hl: null,
      notable: [],
      day: null,
      cascades: null,
      unusual: [],
      asOf: null,
      paused: true,
      lastGoodAt: null,
      errors: { recap: "budget", liquidations: "budget", cascades: "budget", context: "budget" },
    });
    await expect(stage).toContainText("Actualizações temporariamente em pausa");
    await expect(stage).not.toContainText("orçamento diário");
    await expect(stage).toContainText("Sem dados disponíveis.");
    await expect(stage.locator(".cl-recap-hero")).toHaveCount(0);
  });

  test("rota em baixo: mensagem de indisponível", async ({ page }) => {
    const stage = await openRecap(page, { error: "x" }, 502);
    await expect(stage).toContainText("indisponíveis agora");
  });
});
