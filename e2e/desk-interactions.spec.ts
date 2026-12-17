import { expect, test } from "@playwright/test";

test("índice filtra e navega pelo teclado", async ({ page }) => {
  await page.goto("/pt");
  await page.keyboard.press("Control+k");
  const index = page.locator("dialog[data-testid=site-index]");
  await expect(index).toBeVisible();
  const search = index.locator("input[type=search]");
  await expect(search).toBeFocused();
  await search.fill("metodologia");
  await expect(index.locator('a[href="/pt/metodologia"]')).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/pt\/metodologia(?:[?#]|$)/);
  await expect(index).not.toBeVisible();
});

test("índice móvel cabe no ecrã e repõe o foco", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/pt");
  const trigger = page.locator("button[data-testid=index-trigger]");
  await trigger.click();
  const index = page.locator("dialog[data-testid=site-index]");
  await expect(index).toBeVisible();
  const box = await index.boundingBox();
  expect(box).not.toBeNull();
  if (box) {
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(375);
    expect(box.y + box.height).toBeLessThanOrEqual(812);
  }
  await page.keyboard.press("Escape");
  await expect(index).not.toBeVisible();
  await expect(trigger).toBeFocused();
});

test("foco do palco pode ser alternado e encerrado", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("clareza-expertise", "operator"));
  await page.goto("/pt");
  const board = page.getByTestId("frente-board");
  const toggle = page.getByTestId("stage-focus");
  await toggle.click();
  await expect(board).toHaveAttribute("data-focus", "true");
  await expect(page.locator(".cl-area-rail")).toBeHidden();
  await toggle.click();
  await expect(board).toHaveAttribute("data-focus", "false");
  await expect(page.locator(".cl-area-rail")).toBeVisible();
  await toggle.click();
  await page.keyboard.press("Escape");
  await expect(board).toHaveAttribute("data-focus", "false");
  await expect(page.locator(".cl-area-rail")).toBeVisible();
});

test("mapa de mercado aceita navegação por teclado", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/pt/mercado");
  const canvas = page.getByTestId("market-bubbles").getByRole("group");
  await expect(canvas).toBeVisible();
  await canvas.focus();
  await expect(canvas).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("market-bubbles").getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(canvas).toBeFocused();
  expect(errors).toEqual([]);
});

test("índice encontra âncoras do próprio guia em PT e em EN", async ({page}) => {
  for (const locale of ["pt", "en"]) {
    await page.goto("/" + locale + "/aprender");
    await page.getByTestId("index-trigger").click();
    const menu = page.getByTestId("site-index");
    await menu.locator('a[href$="#tecnologias"]').click();
    await expect(page.getByTestId("aprender-tecnologias")).toBeVisible();
    await page.getByTestId("index-trigger").click();
    await menu.locator('a[href$="/aprender"]').click();
    await expect(page.getByTestId("aprender-autocustodia")).toBeVisible();
  }
});
