import { expect, test, type Page } from "@playwright/test";

const DESTINATIONS = [
  "/pt",
  "/pt/mercado",
  "/pt/fluxos",
  "/pt/defi",
  "/pt/cadeias",
  "/pt/casos",
  "/pt/aprender",
  "/pt/ferramentas",
  "/pt/mesa",
  "/pt/brief",
  "/pt/estilo",
  "/pt/metodologia",
  "/pt/instalar",
] as const;

const LEGACY_REDIRECTS = [
  // Frente promovida à frontpage
  { from: "/pt/frente", to: /\/pt\/?$/ },
  // IA v2 renames
  { from: "/pt/mundo", to: /\/pt\/casos/ },
  { from: "/pt/contexto", to: /\/pt\/aprender/ },
  { from: "/pt/instrumento", to: /\/pt\/mesa/ },
  { from: "/pt/carteira", to: /\/pt\/ferramentas/ },
  // Historical aliases
  { from: "/pt/sectores", to: /\/pt\/casos/ },
  { from: "/pt/memes", to: /\/pt\/casos/ },
  { from: "/pt/caso", to: /\/pt\/casos/ },
  { from: "/pt/liquidez", to: /\/pt\/fluxos/ },
  { from: "/pt/sentimento", to: /\/pt\/fluxos/ },
  { from: "/pt/yields", to: /\/pt\/fluxos/ },
  { from: "/pt/etf", to: /\/pt\/fluxos/ },
  { from: "/pt/lab", to: /\/pt\/aprender/ },
  { from: "/pt/atlas", to: /\/pt\/aprender/ },
  { from: "/pt/ciclo", to: /\/pt\/aprender/ },
  { from: "/pt/portugal", to: /\/pt\/ferramentas/ },
  { from: "/pt/seguranca", to: /\/pt\/aprender/ },
  { from: "/pt/graficos", to: /\/pt\/mesa/ },
] as const;

async function assertShell(page: Page) {
  await expect(page.getByRole("banner")).toBeVisible();
  // Brand may wrap; wordmark + nav prove chrome mounted
  await expect(
    page.getByRole("banner").getByText(/CLAREZA/i).first(),
  ).toBeVisible();
  await expect(
    page.getByRole("navigation", { name: /Navegação|Primary/i }),
  ).toBeVisible();
}

test.describe("smoke · destinations", () => {
  for (const path of DESTINATIONS) {
    test(`loads ${path}`, async ({ page }) => {
      const response = await page.goto(path, {
        waitUntil: "domcontentloaded",
      });
      expect(response, `no response for ${path}`).toBeTruthy();
      expect(response!.status()).toBeLessThan(500);
      await assertShell(page);
    });
  }
});

test.describe("smoke · legacy redirects", () => {
  for (const { from, to } of LEGACY_REDIRECTS) {
    test(`${from} → consolidated (308)`, async ({ page, request }) => {
      const head = await request.fetch(from, {
        method: "GET",
        maxRedirects: 0,
      });
      expect(
        head.status(),
        `${from} should permanent-redirect`,
      ).toBe(308);

      await page.goto(from, { waitUntil: "domcontentloaded" });
      await expect(page).toHaveURL(to);
      await assertShell(page);
    });
  }

  test("/pt/atlas/bitcoin stays (unique article)", async ({ page }) => {
    const response = await page.goto("/pt/atlas/bitcoin", {
      waitUntil: "domcontentloaded",
    });
    expect(response?.status() ?? 500).toBeLessThan(500);
    await expect(page).toHaveURL(/\/pt\/atlas\/bitcoin/);
    await assertShell(page);
  });
});

test.describe("smoke · market map layers (R4)", () => {
  test("mercado opens bubbles, exits TV and switches map layers", async ({ page }) => {
    await page.goto("/pt/mercado", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("market-bubbles")).toBeVisible();
    await expect(page.getByTestId("tradfi")).toContainText("S&P 500");
    await expect(page.getByTestId("tradfi")).toContainText("Ouro");
    await expect.poll(() => page.locator('[data-testid="market-bubbles"] canvas').evaluate(el => el.style.width)).not.toBe("");
    const tv = page.getByTestId("market-tv");
    await tv.click();
    await expect(tv).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("Escape");
    await expect(tv).toHaveAttribute("aria-pressed", "false");
    await page.getByRole("button", { name: "Mapa", exact: true }).click();
    await expect(page.getByRole("button", { name: "Mapa", exact: true })).toHaveAttribute("aria-pressed", "true", {
      timeout: 45_000,
    });
    const group = page.getByRole("group", { name: /Camada de cor|colour layer/i });
    await expect(group, "map layer toggle must exist").toBeVisible({
      timeout: 45_000,
    });
    const funding = group.getByRole("button", { name: /^Funding$/i });
    // SSR-visible button: the first click can land before hydration — retry
    // until the press registers (setLayer is idempotent, not a toggle).
    await expect(async () => {
      await funding.click();
      await expect(funding).toHaveAttribute("aria-pressed", "true", {
        timeout: 2_000,
      });
    }).toPass({ timeout: 20_000 });
    await expect(page.getByRole("group", { name: "Janela temporal da cor" })).toBeHidden();
    const sector = group.getByRole("button", { name: /Sector/i });
    await sector.click();
    await expect(sector).toHaveAttribute("aria-pressed", "true");

    await page.getByRole("button", { name: "Bolhas", exact: true }).click();
    await expect(page.getByTestId("market-bubbles")).toBeVisible();
    await page.getByRole("button", { name: "Lista", exact: true }).click();
    await page.getByRole("searchbox").fill("Bitcoin");
    await expect(page.locator("table tbody")).toContainText("Bitcoin");
  });

  test("fluxos: o cursor diário navega o histórico e regressa ao mais recente", async ({ page }) => {
    await page.goto("/pt/fluxos", { waitUntil: "domcontentloaded" });
    const range = page.getByTestId("flow-day");
    const latest = page.getByTestId("flow-latest");
    const date = page.getByTestId("flow-date");
    await expect(range).toBeVisible({ timeout: 45_000 });

    await expect(async () => {
      await range.press("Home");
      await expect(range).toHaveValue("0", { timeout: 1_000 });
    }).toPass({ timeout: 20_000 });
    await expect(latest).toHaveAttribute("aria-pressed", "false");
    const firstDate = (await date.textContent())?.trim() ?? "";

    await range.press("End");
    await expect(range).toHaveValue("29");
    await expect(date).not.toHaveText(firstDate);

    await latest.click();
    await expect(latest).toHaveAttribute("aria-pressed", "true");
  });
});

test.describe("smoke · warzone frontpage", () => {
  test("renders Warzone board with 5 coins, 3 modes, kill feed, and full-height live wire", async ({
    page,
  }) => {
    await page.goto("/pt", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("frente-board")).toBeVisible({
      timeout: 45_000,
    });
    const coinTabs = page.getByRole("tablist").first();
    for (const coin of ["BTC", "ETH", "HYPE", "SOL", "XMR"]) {
      await expect(coinTabs.getByRole("tab", { name: new RegExp(coin) })).toBeVisible();
    }
    await expect(page.getByTestId("liquidation-tape")).toBeVisible();
    await expect(page.getByTestId("live-wire")).toBeVisible();

    // Switch through all 4 original CLAREZA views
    await page.getByRole("tab", { name: "Fluxo & Pressão" }).click();
    await expect(page.getByTestId("orderflow-stage")).toBeVisible();
    await page.getByRole("tab", { name: "Pulso do mercado" }).click();
    await expect(page.getByTestId("intel-stage")).toBeVisible();
    await page.getByRole("tab", { name: "Baleias & Opções" }).click();
    await expect(page.getByTestId("whales-stage")).toBeVisible();
    await page.getByRole("tab", { name: "Topologia" }).click();

    // Switch to HYPE and verify tab state updates
    const hypeTab = coinTabs.getByRole("tab", { name: /HYPE/i });
    await expect(async () => {
      await hypeTab.click();
      await expect(hypeTab).toHaveAttribute("aria-selected", "true", {
        timeout: 2_000,
      });
    }).toPass({ timeout: 15_000 });
  });
});

test.describe("smoke · i18n + nav", () => {
  test("EN locale loads board chrome", async ({ page }) => {
    const response = await page.goto("/en", { waitUntil: "domcontentloaded" });
    expect(response?.status() ?? 500).toBeLessThan(500);
    await assertShell(page);
    await expect(
      page.getByRole("navigation", { name: "Primary navigation" }).first(),
    ).toBeVisible();
  });

  test("primary nav reaches DeFi", async ({ page }) => {
    await page.goto("/pt", { waitUntil: "domcontentloaded" });
    await assertShell(page);
    await page
      .getByRole("navigation", { name: /Navegação/i })
      .getByRole("link", { name: /DeFi/i })
      .click();
    await expect(page).toHaveURL(/\/pt\/defi/);
    await assertShell(page);
  });
});

test.describe("polish · mobile 375", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("no body horizontal scroll; warzone stacks cleanly", async ({
    page,
  }) => {
    await page.goto("/pt", { waitUntil: "domcontentloaded" });
    await assertShell(page);

    await expect(page.getByTestId("frente-board")).toBeVisible({
      timeout: 45_000,
    });

    const overflow = await page.evaluate(() => {
      const el = document.documentElement;
      return {
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
      };
    });
    expect(
      overflow.scrollWidth,
      `horizontal overflow: scrollWidth ${overflow.scrollWidth} > client ${overflow.clientWidth}`,
    ).toBeLessThanOrEqual(overflow.clientWidth + 1);

    await page.goto("/pt/brief", { waitUntil: "domcontentloaded" });
    await expect(page.locator("#ritual")).toBeVisible({ timeout: 45_000 });

    await page.goto("/pt/mesa", { waitUntil: "domcontentloaded" });
    await expect(
      page.getByRole("region", { name: /Pulso|Pulse/i }).or(page.locator(".pulso")),
    ).toBeVisible({ timeout: 45_000 });
  });
});

test.describe("polish · a11y keyboard + reduced motion", () => {
  test("skip link reaches main", async ({ page }) => {
    await page.goto("/pt", { waitUntil: "domcontentloaded" });
    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: /Saltar para o conteúdo|Skip to content/i });
    await expect(skip).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("#main")).toBeFocused();
  });

  test("expertise dial is keyboard operable", async ({ page }) => {
    await page.goto("/pt/mercado", { waitUntil: "domcontentloaded" });
    const dial = page.getByRole("radiogroup", { name: /Densidade|Density/i });
    await expect(dial).toBeVisible();
    const radios = dial.getByRole("radio");
    // Wait for hydration before interacting: the markup is visible from SSR, but
    // a key press dispatched before React attaches its listeners is dropped, and
    // no amount of assertion retrying brings it back. This raced, not the dial.
    await page.waitForLoadState("networkidle");
    // Default is Operador (index 1); Space selects focused radio (ARIA pattern)
    await radios.nth(0).focus();
    await page.keyboard.press("Space");
    await expect(radios.nth(0)).toHaveAttribute("aria-checked", "true");
  });

  test("prefers-reduced-motion disables enter animation", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/pt", { waitUntil: "domcontentloaded" });
    const anim = await page.evaluate(() => {
      const el =
        document.querySelector(".enter") ??
        document.querySelector(".enter-sequence > *");
      if (!el) return "none";
      return getComputedStyle(el).animationName;
    });
    expect(anim === "none" || anim === "").toBeTruthy();
  });
});

test.describe("polish · theme toggle", () => {
  test("PAPEL switch actually changes computed colors", async ({ page }) => {
    await page.goto("/pt/mercado", { waitUntil: "domcontentloaded" });
    const bgOf = () =>
      page.evaluate(() =>
        getComputedStyle(document.documentElement)
          .getPropertyValue("--bg")
          .trim(),
      );
    // Force a known starting point regardless of OS preference.
    await page.evaluate(() => {
      localStorage.setItem("clareza-theme", "dark");
      document.documentElement.setAttribute("data-theme", "dark");
    });
    const darkBg = await bgOf();
    await page.getByRole("button", { name: /papel|light/i }).click();
    await expect
      .poll(bgOf, { timeout: 5_000 })
      .not.toBe(darkBg);
    const lightBg = await bgOf();
    await page.getByRole("button", { name: /noite|dark/i }).click();
    await expect.poll(bgOf, { timeout: 5_000 }).toBe(darkBg);
    expect(lightBg).not.toBe(darkBg);
  });
});

test.describe("polish · contrast tokens", () => {
  test("light and dark theme ink/bg meet AA-ish ratio", async ({ page }) => {
    await page.goto("/pt", { waitUntil: "domcontentloaded" });

    async function contrastFor(theme: "light" | "dark") {
      return page.evaluate((th) => {
        document.documentElement.setAttribute("data-theme", th);
        const cs = getComputedStyle(document.documentElement);
        const parse = (v: string) => {
          const hex = v.trim();
          if (hex.startsWith("#") && hex.length === 7) {
            return [
              parseInt(hex.slice(1, 3), 16),
              parseInt(hex.slice(3, 5), 16),
              parseInt(hex.slice(5, 7), 16),
            ] as const;
          }
          const m = hex.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
          if (m) return [+m[1], +m[2], +m[3]] as const;
          return [0, 0, 0] as const;
        };
        const lum = ([r, g, b]: readonly [number, number, number]) => {
          const f = (c: number) => {
            const s = c / 255;
            return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
          };
          return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
        };
        const ratio = (a: string, b: string) => {
          const L1 = lum(parse(a));
          const L2 = lum(parse(b));
          const hi = Math.max(L1, L2);
          const lo = Math.min(L1, L2);
          return (hi + 0.05) / (lo + 0.05);
        };
        const ink = cs.getPropertyValue("--ink");
        const bg = cs.getPropertyValue("--bg");
        const muted = cs.getPropertyValue("--muted");
        const up = cs.getPropertyValue("--up");
        const down = cs.getPropertyValue("--down");
        return {
          inkBg: ratio(ink, bg),
          mutedBg: ratio(muted, bg),
          upBg: ratio(up, bg),
          downBg: ratio(down, bg),
        };
      }, theme);
    }

    const light = await contrastFor("light");
    const dark = await contrastFor("dark");

    // WCAG AA normal text ≥ 4.5; muted may be large/meta → ≥ 3 ok for secondary
    expect(light.inkBg).toBeGreaterThanOrEqual(7);
    expect(light.mutedBg).toBeGreaterThanOrEqual(4.5);
    expect(light.upBg).toBeGreaterThanOrEqual(4.5);
    expect(light.downBg).toBeGreaterThanOrEqual(4.5);

    expect(dark.inkBg).toBeGreaterThanOrEqual(7);
    expect(dark.mutedBg).toBeGreaterThanOrEqual(4.5);
    expect(dark.upBg).toBeGreaterThanOrEqual(4.5);
    expect(dark.downBg).toBeGreaterThanOrEqual(4.5);
  });
});
