import { expect, test } from "@playwright/test";

test.describe("pwa · manifest e metadata", () => {
  test("manifest is installable and serves all declared icons", async ({ request }) => {
    const response = await request.get("/manifest.webmanifest");
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toContain("application/manifest+json");

    const manifest = await response.json();
    expect(manifest.name).toContain("CLAREZA");
    expect(manifest.short_name).toBe("CLAREZA");
    expect(manifest.start_url).toBe("/");
    expect(manifest.scope).toBe("/");
    expect(manifest.display).toBe("standalone");
    expect(manifest.orientation).toBeUndefined();

    const icons = manifest.icons as Array<{ src: string; sizes: string; purpose?: string }>;
    expect(icons.some((icon) => icon.sizes === "192x192" && icon.purpose === "any")).toBe(true);
    expect(icons.some((icon) => icon.sizes === "512x512" && icon.purpose === "any")).toBe(true);
    expect(icons.some((icon) => icon.sizes === "512x512" && icon.purpose === "maskable")).toBe(true);

    for (const icon of icons) {
      const iconResponse = await request.get(icon.src);
      expect(iconResponse.status(), icon.src).toBe(200);
      expect(iconResponse.headers()["content-type"]).toContain("image/png");
    }
  });

  test("start_url keeps the device language instead of forcing Portuguese", async ({ request }) => {
    for (const [acceptLanguage, location] of [
      ["pt-PT,pt;q=0.9", "/pt"],
      ["en-US,en;q=0.9", "/en"],
    ] as const) {
      const response = await request.get("/", {
        headers: { "accept-language": acceptLanguage },
        maxRedirects: 0,
      });
      expect(response.status()).toBe(307);
      expect(response.headers().location).toBe(location);
    }
  });

  test("head exposes manifest, theme colour and iOS web app metadata", async ({ page }) => {
    await page.goto("/pt/instalar", { waitUntil: "domcontentloaded" });
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", "/manifest.webmanifest");
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#080a0d");
    await expect(page.locator('meta[name="apple-mobile-web-app-capable"]')).toHaveAttribute("content", "yes");
    await expect(page.locator('meta[name="mobile-web-app-capable"]')).toHaveAttribute("content", "yes");
    await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute("sizes", "180x180");
  });
});

test.describe("pwa · guia de instalação", () => {
  test("renders structured PT instructions and switches platform", async ({ page }) => {
    await page.goto("/pt/instalar", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { level: 1, name: "O observatório no ecrã principal." })).toBeVisible();
    await expect(page.getByRole("button", { name: "Android" })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("heading", { name: "Abre no Chrome" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Abre o menu" })).toBeVisible();

    await page.getByRole("button", { name: "iPhone" }).click();
    await expect(page.getByRole("button", { name: "iPhone" })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("heading", { name: "Abre no Safari" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Toca em Partilhar" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Adiciona ao ecrã principal" })).toBeVisible();
  });

  test("renders EN instructions", async ({ page }) => {
    await page.goto("/en/instalar", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { level: 1, name: "The observatory on your home screen." })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Open in Chrome" })).toBeVisible();
    await page.getByRole("button", { name: "iPhone" }).click();
    await expect(page.getByRole("heading", { name: "Add to Home Screen" })).toBeVisible();
  });

  test("keeps a beforeinstallprompt captured before reaching the guide", async ({ page }) => {
    await page.goto("/pt", { waitUntil: "load" });
    await page.evaluate(() => {
      const event = new Event("beforeinstallprompt", { cancelable: true });
      Object.defineProperties(event, {
        platforms: { value: ["web"] },
        prompt: { value: async () => undefined },
        userChoice: {
          value: Promise.resolve({ outcome: "dismissed", platform: "web" }),
        },
      });
      window.dispatchEvent(event);
    });

    await page.getByRole("link", { name: "Instalar" }).first().click();
    await expect(page).toHaveURL(/\/pt\/instalar$/);

    const install = page.getByRole("button", { name: "Instalar agora" });
    await expect(install).toBeVisible();
    await install.click();
    await expect(page.getByText(/Pedido fechado/)).toBeVisible();
    await expect(install).toBeHidden();
  });

  test("confirms an accepted installation without claiming the current tab is standalone", async ({ page }) => {
    await page.goto("/pt/instalar", { waitUntil: "load" });
    await page.evaluate(() => {
      const event = new Event("beforeinstallprompt", { cancelable: true });
      Object.defineProperties(event, {
        platforms: { value: ["web"] },
        prompt: { value: async () => undefined },
        userChoice: {
          value: Promise.resolve({ outcome: "accepted", platform: "web" }),
        },
      });
      window.dispatchEvent(event);
    });

    await page.getByRole("button", { name: "Instalar agora" }).click();
    await expect(page.getByText("Instalada neste dispositivo")).toBeVisible();
    await expect(page.getByText(/procura o ícone da CLAREZA/)).toBeVisible();
  });
});
