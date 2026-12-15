import { expect, test, type Page } from "@playwright/test";

/**
 * Página inicial = Warzone. Cada teste prova uma decisão (passos 1–8 da
 * afinação de Dezembro): gráfico visível no telemóvel, fonte e hora em cada
 * sinal vital, formato PT, dial a mandar na densidade, regra única de cores.
 * A página tem streams permanentes: nunca esperar por "networkidle".
 */

async function openHome(
  page: Page,
  opts: { level?: "citizen" | "operator" | "analyst"; path?: string } = {},
) {
  const level = opts.level ?? "operator";
  // API paga da liquidate.fun (chave partilhada com o bot): os testes nunca gastam orçamento
  await page.route("**/api/lq/hltriggers?**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ coin: "BTC", snapshotAt: new Date().toISOString(), refPrice: null, bandPct: 3, levels: [], totals: { sellUsd: 0, buyUsd: 0 }, late: false, error: null }),
    }),
  );
  await page.addInitScript((l) => {
    localStorage.clear();
    sessionStorage.clear();
    localStorage.setItem("clareza-expertise", l);
  }, level);
  await page.goto(opts.path ?? "/pt", { waitUntil: "domcontentloaded" });
  await page.getByTestId("frente-board").waitFor({ state: "visible", timeout: 60_000 });
  await page.locator(".cl-canvas-card canvas").first().waitFor({ state: "visible", timeout: 60_000 });
}

test.describe("Warzone · página inicial", () => {
  for (const vp of [
    { width: 390, height: 844 },
    { width: 1024, height: 900 },
    { width: 1440, height: 900 },
  ]) {
    test(`gráfico visível a ${vp.width}px (abaixo de 1180 tinha 2px)`, async ({ page }) => {
      await page.setViewportSize(vp);
      await openHome(page);
      const h = await page.locator(".cl-canvas-card").evaluate((el) => el.getBoundingClientRect().height);
      expect(h, "altura do palco do gráfico").toBeGreaterThan(300);
    });
  }

  test("telemóvel 375: sem scroll horizontal e nada sai do ecrã", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await openHome(page);
    await page.waitForTimeout(1500);
    const res = await page.evaluate(() => {
      const offenders: string[] = [];
      for (const el of Array.from(document.querySelectorAll("#main *"))) {
        if (!(el instanceof HTMLElement)) continue;
        // scrollers horizontais declarados e o canvas do gráfico (desenha dentro do próprio cartão)
        if (el.closest(".scroll-x, [data-scroll-x], .cl-ribbon, .cl-mode-seg, .cl-rail-switch")) continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        if (r.right > 376) {
          offenders.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 50)} → ${Math.round(r.right)}`);
        }
      }
      return {
        overflowX: document.documentElement.scrollWidth - window.innerWidth,
        offenders: offenders.slice(0, 10),
      };
    });
    expect(res.overflowX, "scroll horizontal da página").toBeLessThanOrEqual(0);
    expect(res.offenders, "elementos para lá de 376px").toEqual([]);
  });

  test("cada sinal vital diz a fonte e a hora (Regra nº1)", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openHome(page);
    const items = page.locator("[data-testid=market-vitals-bar] .cl-vital-item");
    await expect(items).toHaveCount(5);
    const whens = await page
      .locator("[data-testid=market-vitals-bar] .cl-vital-item .cl-vital-when")
      .allInnerTexts();
    expect(whens.length, "uma linha de fonte/hora por sinal vital").toBe(5);
    for (const w of whens) expect(w.trim().length, `linha de fonte vazia: "${w}"`).toBeGreaterThan(3);
  });

  test("formato PT no quadro: sem $ antes do número, sem 1.2B, sem % colado", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openHome(page);
    await page.waitForTimeout(4000);
    // o painel de notícias traz títulos de terceiros em inglês: fica de fora
    const text = await page.evaluate(() => {
      const board = document.querySelector("[data-testid=frente-board]")!.cloneNode(true) as HTMLElement;
      board.querySelectorAll("[data-testid=live-wire]").forEach((n) => n.remove());
      document.body.appendChild(board);
      board.style.position = "absolute";
      board.style.left = "-99999px";
      const t = board.innerText;
      board.remove();
      return t;
    });
    expect(text.match(/\$\d/g), "'$' antes de dígito").toBeNull();
    expect(text.match(/\d\.\d+\s?[BMkT]\b/g), "compacto com ponto decimal").toBeNull();
    expect(text.match(/.{0,12}\d%/g), "'%' colado ao número (PT usa espaço fino)").toBeNull();
  });

  test("dial: Essencial mostra só o gráfico e 3 sinais vitais; fita a partir de 100 mil", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openHome(page, { level: "citizen" });
    await expect(page.locator(".cl-mode-seg")).toHaveCount(0);
    await expect(page.locator("[data-testid=market-vitals-bar] .cl-vital-item")).toHaveCount(3);
    await expect(page.locator(".liq-tape-filters .is-active")).toHaveText(/100/);
  });

  test("dial: Analista mostra todas as liquidações, os separadores e a barra de leitura", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openHome(page, { level: "analyst" });
    await expect(page.locator(".cl-mode-seg")).toHaveCount(1);
    await expect(page.locator(".liq-tape-filters .is-active")).toHaveText(/todas/i);
    const strip = page.getByTestId("analyst-strip");
    await expect(strip).toBeVisible();
    await expect(strip.locator(".cl-an-cell")).toHaveCount(8);
    // continua a caber no ecrã e o gráfico não fica esmagado
    const m = await page.evaluate(() => ({
      fits: document.documentElement.scrollHeight <= window.innerHeight + 1,
      chart: document.querySelector(".cl-canvas-card")!.getBoundingClientRect().height,
    }));
    expect(m.fits, "Analista cabe em 1440×900").toBeTruthy();
    expect(m.chart, "gráfico com altura útil no Analista").toBeGreaterThan(350);
  });

  test("dial: a barra de leitura é só do Analista", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openHome(page, { level: "operator" });
    await expect(page.getByTestId("analyst-strip")).toHaveCount(0);
  });

  test("dial no cabeçalho muda a densidade sem sair da página (Analista levava para /mesa)", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openHome(page);
    const dial = page.locator("header [role=radiogroup]");
    for (const name of ["Essencial", "Analista", "Operador"]) {
      await dial.getByRole("radio", { name }).click();
      await expect(page, `continua na Warzone depois de ${name}`).toHaveURL(/\/pt\/?$/);
      await expect(page.locator(".cl-canvas-card canvas")).toHaveCount(1);
    }
    await expect(page.locator("[data-testid=market-vitals-bar] .cl-vital-item")).toHaveCount(5);
  });

  test("cores: longs liquidados a rosa (▼), shorts a verde (▲) na fita", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openHome(page);
    const colours = await page.evaluate(() => {
      // os tokens --wz-* vivem no contentor da Warzone, não na raiz
      const css = getComputedStyle(document.querySelector(".cl-shell")!);
      const probe = (cls: string) => {
        const el = document.querySelector(`.liq-tape-totals .${cls} strong`);
        return el ? getComputedStyle(el).color : null;
      };
      const tok = (name: string) => {
        const d = document.createElement("span");
        d.style.color = css.getPropertyValue(name);
        document.body.appendChild(d);
        const c = getComputedStyle(d).color;
        d.remove();
        return c;
      };
      return { long: probe("is-long"), short: probe("is-short"), down: tok("--wz-down"), up: tok("--wz-up") };
    });
    expect(colours.long, "longs liquidados = cor de descida").toBe(colours.down);
    expect(colours.short, "shorts liquidados = cor de subida").toBe(colours.up);
  });

  test("manchete do dia existe e não é um sinal de trading", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openHome(page);
    const head = page.locator("[data-testid=battle-narrative] .cl-headline");
    await expect(head).toBeVisible();
    const all = await page.getByTestId("battle-narrative").innerText();
    expect(all).not.toMatch(/\b(compra|vende|comprar|vender|buy now|sell now)\b/i);
  });

  test("quadro parado: passa para a Binance e o livro antigo desaparece (Regra nº1)", async ({ page }) => {
    test.setTimeout(150_000);
    // Uma só fotografia, já com 70 s; as seguintes falham, como numa quebra real.
    let served = false;
    await page.route("**/api/frente/lqsnap?**", (route) => {
      if (served) return route.fulfill({ status: 502, body: "" });
      served = true;
      const at = Date.now() - 70_000;
      return route.fulfill({
        status: 200,
        headers: { "content-type": "application/json", date: new Date().toUTCString() },
        body: JSON.stringify({
          at,
          msgs: [{ t: "rest", at, price: 50_000, b: { "0.01": [77_700_000, 33_300_000] } }],
        }),
      });
    });
    await page.setViewportSize({ width: 1440, height: 900 });
    await openHome(page, { level: "analyst" });
    const book = page.getByTestId("analyst-strip").locator(".cl-an-cell").nth(1);
    await expect(book, "o livro chega da fotografia").toContainText("77,7", { timeout: 20_000 });
    await expect(page.locator(".cl-live-badge"), "a hora do quadro está à vista").toContainText("quadro das");
    await expect(page.getByText("reserva: Binance").first()).toBeVisible({ timeout: 60_000 });
    await expect(book, "valor com mais de 90 s não fica como actual").not.toContainText("77,7");
    await expect(book).toContainText("—");
  });
});
