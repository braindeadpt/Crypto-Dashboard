import { expect, test } from "@playwright/test";

/**
 * Fluxos · reservas nas corretoras e transferências grandes (API paga da
 * liquidate.fun). A rota é substituída por dados sintéticos: o teste não
 * gasta o orçamento da chave partilhada com o bot.
 */
const VIEW = {
  asOf: "2026-12-10T19:00:00Z",
  late: false,
  reserves: {
    BTC: {
      coin: "BTC",
      at: "2026-12-10T19:00:00Z",
      balance: 2611569,
      usd: 124.5e9,
      chg: { d1: -1434, d7: -7844, d30: 12238 },
      daily: Array.from({ length: 30 }, (_, i) => ({ day: `2026-11-${String(i + 1).padStart(2, "0")}`, balance: 2.6e6 + i * 1000 })),
      exchanges: [
        { name: "Coinbase", balance: 796992, share: 0.305, d7: -54272 },
        { name: "Binance", balance: 670676, share: 0.257, d7: -4286 },
      ],
    },
    ETH: null,
  },
  transfers: {
    hours: 24,
    count: 1140,
    usd: 60e9,
    byAsset: [{ asset: "DAI", usd: 18.9e9, n: 37 }],
    netSides: [
      { name: "Sky", netUsd: -8e9, receivedUsd: 7e7, sentUsd: 8.07e9, n: 20 },
      { name: "Coinbase", netUsd: 1.29e9, receivedUsd: 1.8e9, sentUsd: 5.4e8, n: 86 },
    ],
    largest: [{ t: "2026-12-10T03:58:00Z", chain: "ethereum", asset: "ETH", usd: 148e6, from: "Base", to: "Kraken" }],
  },
  paused: true,
  lastGoodAt: "2026-12-10T18:35:00Z",
  errors: { reservesETH: "budget" },
};

test.describe("Fluxos · reservas e transferências grandes", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.route("**/api/lq/flows", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(VIEW) }),
    );
  });

  test("reservas: total, variações com ▲▼ e leitura em PT-PT sem causalidade", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("clareza-expertise", "operator"));
    await page.goto("/pt/fluxos", { waitUntil: "domcontentloaded" });
    const sec = page.locator("#main").getByTestId("lq-flows");
    await expect(sec).toContainText("Reservas nas corretoras");
    await expect(sec).toContainText("▼ 7844");
    await expect(sec).toContainText("saíram 7844 BTC das corretoras acompanhadas — consistente com");
    await expect(sec).toContainText(/Últimos dados disponíveis.*18:35/);
    await sec.getByRole("radio", { name: "ETH" }).click();
    await expect(sec).toContainText("Actualizações temporariamente em pausa");
    await expect(sec).not.toContainText("orçamento diário");
  });

  test("transferências: total, quem recebeu/enviou, e as maiores com nome só no Operador", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("clareza-expertise", "operator"));
    await page.goto("/pt/fluxos", { waitUntil: "domcontentloaded" });
    const sec = page.locator("#main").getByTestId("lq-flows");
    await expect(sec).toContainText("1140 transferências nas últimas 24 h");
    await expect(sec).toContainText("Quem recebeu e enviou mais");
    await sec.locator("details summary").click();
    await expect(sec.locator("details ol")).toBeVisible();
    await expect(sec).toContainText("Base → Kraken");
    await expect(sec).toContainText("volume grande não é, por si, compra nem venda");
    const text = await sec.innerText();
    expect(text.match(/\$\d/g), "'$' antes de dígito").toBeNull();
  });

  test("Essencial: sem a lista das maiores", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("clareza-expertise", "citizen"));
    await page.goto("/pt/fluxos", { waitUntil: "domcontentloaded" });
    const sec = page.locator("#main").getByTestId("lq-flows");
    await expect(sec).toContainText("Quem recebeu e enviou mais");
    await expect(sec).not.toContainText("Base → Kraken");
  });
});
