import { expect, test } from "@playwright/test";

test("teclado no selector de detalhe e activo preservado ao mudar de idioma", async ({ page }) => {
  await page.goto("/pt?moeda=ETH", { waitUntil: "domcontentloaded" });
  const nav = page.getByRole("navigation", { name: "Navegação principal" });
  await expect(nav.locator('a[aria-current="page"]')).toHaveText("Warzone");
  await expect(page.locator(".cl-asset-pill.is-active .cl-asset-sym")).toHaveText("ETH");
  // The server-rendered dial is visible before its keyboard handlers are
  // attached. Wait for the first chart paint in the current route.
  const board = page.locator("#main").getByTestId("frente-board");
  await expect(board.locator(".frontline-wrap canvas")).toHaveAttribute("data-live-frames", /^\d+$/);
  const dial = page.getByRole("radiogroup");
  await dial.getByRole("radio", { checked: true }).press("ArrowRight");
  await expect(dial.getByRole("radio", { name: "Analista" })).toBeFocused();
  await expect(board).toHaveAttribute("data-level", "analyst");
  await page.keyboard.press("Home");
  await expect(dial.getByRole("radio", { name: "Essencial" })).toHaveAttribute("aria-checked", "true");
  await page.getByRole("button", { name: "English" }).click();
  await expect(page).toHaveURL(/\/en\?moeda=ETH/);
  await expect(page.locator(".cl-asset-pill.is-active .cl-asset-sym")).toHaveText("ETH");
  await expect(board).toHaveAttribute("data-level", "citizen");
});

test("os cinco activos e as cinco vistas cabem no telemóvel", async ({ page }) => {
  await page.goto("/pt", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".cl-mode-seg button")).toHaveCount(5);
  for (const width of [320, 375, 430]) {
    await page.setViewportSize({ width, height: 812 });
    for (const selector of [".site-bar", "#main .cl-ribbon[role=tablist]", "#main .cl-mode-seg"]) {
      const overflow = await page.locator(selector).evaluate(el => el.scrollWidth - el.clientWidth);
      expect(overflow, `${selector} a ${width}px`).toBeLessThanOrEqual(1);
    }
    await expect(page.locator(".cl-canvas-card")).toBeInViewport({ ratio: 0.75 });
  }
});
