/**
 * E8 — structural audit: measure, don't claim.
 * F2: a Sala é a entrada — oito instrumentos que cabem num ecrã.
 * Writes data/audit/e8-latest.json with real counts.
 */
import { expect, test, type Page } from "@playwright/test";
import * as fs from "node:fs";
import * as path from "node:path";

type PageMetrics = {
  path: string;
  chars: number;
  percentSigns: number;
  instruments: number;
  svgs: number;
  tables: number;
  btcPriceHits: number;
  stressHits: number;
  headline: string;
  posture: string;
  watch: string;
};

async function gotoExpertise(
  page: Page,
  route: string,
  level: "citizen" | "operator" | "analyst",
) {
  await page.addInitScript((lv) => {
    localStorage.setItem("clareza-expertise", lv);
  }, level);
  await page.goto(route, { waitUntil: "domcontentloaded" });
  await page.locator("#main").waitFor({ state: "visible", timeout: 45_000 });
  await page.locator("#main h1, #main h2, #main h3").first().waitFor({
    state: "visible",
    timeout: 30_000,
  });
}

async function measureVisible(page: Page): Promise<PageMetrics> {
  return page.evaluate(() => {
    const main = document.querySelector("#main") ?? document.body;
    const text = (main.textContent ?? "").replace(/\s+/g, " ").trim();
    const percentSigns = (text.match(/%/g) ?? []).length;
    const instruments = main.querySelectorAll(".instrumento").length;
    const svgs = main.querySelectorAll("svg").length;
    const tables = main.querySelectorAll("table").length;
    // O preço do BTC em EUR no formato canónico. Regex apertado:
    // "BTC: +455M" (delta de fluxo ETF) não é preço e não conta.
    const btcLoose = (
      text.match(/BTC[\s ]{0,8}[€$]\s?\d{1,3}([., ]\d{3})*/g) ?? []
    ).length;
    const stressHits = (
      text.match(/Stress\s*\d+|Stress\s*\{?score\}?/gi) ?? []
    ).length;
    const stressLoose =
      stressHits || (text.match(/\bStress\b/gi) ?? []).length;
    const h1 = document.querySelector("#main h1")?.textContent?.trim() ?? "";
    const postureEl = Array.from(
      document.querySelectorAll("#main p, #main span, #main h2, #main h3"),
    ).find((el) =>
      /Calmo|Instável|Tempestade|Misto|Calm|Unsettled|Storm|Weird/i.test(
        el.textContent ?? "",
      ),
    );
    const posture = (postureEl?.textContent ?? "").trim().slice(0, 80);
    const watch =
      Array.from(document.querySelectorAll("#main p, #main footer"))
        .map((el) => el.textContent ?? "")
        .find((t) => /A vigiar|Watching|vigiar/i.test(t))
        ?.trim()
        .slice(0, 160) ?? "";

    return {
      path: location.pathname,
      chars: text.length,
      percentSigns,
      instruments,
      svgs,
      tables,
      btcPriceHits: btcLoose,
      stressHits: stressLoose,
      headline: h1.slice(0, 240),
      posture,
      watch,
    };
  });
}

async function navTiming(page: Page, route: string): Promise<number> {
  const t0 = Date.now();
  await page.goto(route, { waitUntil: "domcontentloaded" });
  await page.locator("#main").waitFor({ state: "visible", timeout: 45_000 });
  const client = await page.evaluate(() => {
    const nav = performance.getEntriesByType(
      "navigation",
    )[0] as PerformanceNavigationTiming | undefined;
    return nav ? nav.domContentLoadedEventEnd : null;
  });
  return client ?? Date.now() - t0;
}

test.describe("E8 · structural audit", () => {
  test("measure home / casos / aprender and write report", async ({
    page,
    browser,
  }) => {
    test.setTimeout(240_000);

    await gotoExpertise(page, "/pt", "operator");
    const home = await measureVisible(page);

    await gotoExpertise(page, "/pt/casos", "operator");
    const casos = await measureVisible(page);

    await gotoExpertise(page, "/pt/aprender", "operator");
    const aprender = await measureVisible(page);

    await gotoExpertise(page, "/pt/ferramentas", "operator");
    const ferramentas = await measureVisible(page);

    await gotoExpertise(page, "/pt", "citizen");
    const homeCitizen = await measureVisible(page);
    await gotoExpertise(page, "/pt", "operator");
    const homeOperator = await measureVisible(page);
    await gotoExpertise(page, "/pt", "analyst");
    // Stay on home even if dial prefers instrumento
    await page.goto("/pt", { waitUntil: "domcontentloaded" });
    await page.locator("#main").waitFor({ state: "visible", timeout: 45_000 });
    const homeAnalyst = await measureVisible(page);

    await gotoExpertise(page, "/pt/casos", "citizen");
    const casosCitizen = await measureVisible(page);
    await gotoExpertise(page, "/pt/casos", "analyst");
    const casosAnalyst = await measureVisible(page);

    const coldCtx = await browser.newContext();
    const coldPage = await coldCtx.newPage();
    const coldMs = await navTiming(coldPage, "/pt");
    const warmMs = await navTiming(coldPage, "/pt");
    await coldCtx.close();

    await page.setViewportSize({ width: 375, height: 812 });
    await gotoExpertise(page, "/pt", "citizen");
    const mobile = await page.evaluate(() => {
      const el = document.documentElement;
      const h1 = document.querySelector("#main h1")?.textContent?.trim() ?? "";
      return {
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
        overflow: el.scrollWidth > el.clientWidth + 1,
        h1: h1.slice(0, 200),
      };
    });

    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/pt", { waitUntil: "domcontentloaded" });
    const motion = await page.evaluate(() => {
      const el = document.querySelector(".instrumento");
      if (!el) return { animationName: "none" };
      return { animationName: getComputedStyle(el).animationName };
    });

    const contrast = await page.evaluate(() => {
      const ratio = (a: string, b: string) => {
        const parse = (v: string) => {
          const hex = v.trim();
          if (hex.startsWith("#") && hex.length === 7) {
            return [
              parseInt(hex.slice(1, 3), 16),
              parseInt(hex.slice(3, 5), 16),
              parseInt(hex.slice(5, 7), 16),
            ] as const;
          }
          return [0, 0, 0] as const;
        };
        const lum = ([r, g, b]: readonly [number, number, number]) => {
          const f = (c: number) => {
            const s = c / 255;
            return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
          };
          return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
        };
        const L1 = lum(parse(a));
        const L2 = lum(parse(b));
        return (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
      };
      const measure = (theme: string) => {
        document.documentElement.setAttribute("data-theme", theme);
        const cs = getComputedStyle(document.documentElement);
        return {
          inkBg: ratio(
            cs.getPropertyValue("--ink").trim(),
            cs.getPropertyValue("--bg").trim(),
          ),
          mutedBg: ratio(
            cs.getPropertyValue("--muted").trim(),
            cs.getPropertyValue("--bg").trim(),
          ),
        };
      };
      return { light: measure("light"), dark: measure("dark") };
    });

    const readingBlob = `${home.headline} ${home.posture} ${home.watch}`;
    const readingOk =
      home.headline.length >= 12 &&
      /calmo|tenso|instáv|tempestade|risco|alavanc|entrar|sair|lado|stress|misto|mercado|calm|storm|unsettled|tense|risk|lever|money|sideways/i.test(
        readingBlob,
      );

    const before = {
      homePercentSigns: 105,
      homeChars: 6820,
      homeSvgs: 21,
      casosChars: 1445,
      aprenderSvgs: 0,
      coldMsApprox: 5000,
      warmMsApprox: 300,
    };

    const report = {
      at: new Date().toISOString(),
      before,
      after: {
        home,
        casos,
        aprender,
        ferramentas,
        dial: {
          homeCitizen: {
            chars: homeCitizen.chars,
            instruments: homeCitizen.instruments,
          },
          homeOperator: {
            chars: homeOperator.chars,
            instruments: homeOperator.instruments,
          },
          homeAnalyst: {
            chars: homeAnalyst.chars,
            instruments: homeAnalyst.instruments,
            path: homeAnalyst.path,
          },
          casosCitizen: {
            chars: casosCitizen.chars,
          },
          casosAnalyst: {
            chars: casosAnalyst.chars,
          },
        },
        perf: { coldMs, warmMs },
        mobile,
        motion,
        contrast,
        readingTest: {
          pass: readingOk,
          headline: home.headline,
          posture: home.posture,
          watch: home.watch,
          note: readingOk
            ? "Nível 1 exposes a natural-language posture/headline a newcomer can skim."
            : "Nível 1 failed the 5s reading test — headline/posture not clear enough.",
        },
        targets: {
          homePercentSigns: {
            target: "< 45",
            value: home.percentSigns,
            pass: home.percentSigns < 45,
          },
          homeInstruments: {
            target: "= 8 (a Sala)",
            value: home.instruments,
            pass: home.instruments === 8,
          },
          casosCharsGrew: {
            target: `> ${before.casosChars} ×1.5`,
            value: casos.chars,
            pass: casos.chars >= before.casosChars * 1.5,
          },
          aprenderSvgs: {
            target: "> 0",
            value: aprender.svgs,
            pass: aprender.svgs > 0,
          },
          ferramentasLoads: {
            target: "chars > 200",
            value: ferramentas.chars,
            pass: ferramentas.chars > 200,
          },
          btcPriceHits: {
            target: "1×",
            value: home.btcPriceHits,
            pass: home.btcPriceHits <= 1,
          },
          stressHits: {
            target: "1×",
            value: home.stressHits,
            pass: home.stressHits <= 1,
          },
          coldPerf: {
            target: "< 12s DOMContentLoaded (base ~5s)",
            value: coldMs,
            pass: coldMs < 12_000,
          },
          warmPerf: {
            target: "< 5s (base ~0.3s class)",
            value: warmMs,
            pass: warmMs < 5_000,
          },
        },
      },
    };

    const outDir = path.join(process.cwd(), "data", "audit");
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(
      path.join(outDir, "e8-latest.json"),
      JSON.stringify(report, null, 2),
    );

    expect(home.percentSigns, "home % count").toBeLessThan(45);
    expect(aprender.svgs, "aprender SVGs").toBeGreaterThan(0);
    expect(ferramentas.chars, "ferramentas renders content").toBeGreaterThan(200);
    expect(casos.chars, "casos chars grew").toBeGreaterThanOrEqual(
      before.casosChars * 1.5,
    );
    expect(mobile.overflow, "no horizontal overflow at 375").toBe(false);
    expect(contrast.light.inkBg).toBeGreaterThanOrEqual(4.5);
    expect(contrast.dark.inkBg).toBeGreaterThanOrEqual(4.5);
    expect(
      motion.animationName === "none" || motion.animationName === "",
    ).toBeTruthy();
    // F2 — os 8 instrumentos estão sempre presentes em todos os níveis.
    expect(home.instruments, "home instruments = 8").toBe(8);
    expect(homeCitizen.instruments, "citizen instruments = 8").toBe(8);
    expect(homeAnalyst.instruments, "analyst instruments = 8").toBe(8);
    expect(home.btcPriceHits, "BTC price not tripled").toBeLessThanOrEqual(1);
    expect(home.stressHits, "Stress once on entrance").toBeLessThanOrEqual(1);
    expect(readingOk, report.after.readingTest.note).toBeTruthy();
  });

  /* F2 — a Sala cabe num ecrã: sem scroll vertical em desktop. */
  for (const vp of [
    { width: 1280, height: 720 },
    { width: 1440, height: 900 },
  ]) {
    test(`home fits ${vp.width}×${vp.height} without vertical scroll`, async ({
      page,
    }) => {
      await page.setViewportSize(vp);
      /* F2c — mede o pior caso: primeira visita, storage limpo (a faixa de
         onboarding saiu da home; antes o teste passava só porque a flag
         de sessão a escondia). */
      await page.addInitScript(() => {
        localStorage.clear();
        sessionStorage.clear();
        localStorage.setItem("clareza-expertise", "operator");
      });
      await page.goto("/pt", { waitUntil: "domcontentloaded" });
      await page.locator("#main .instrumento").first().waitFor({
        state: "visible",
        timeout: 45_000,
      });
      await page.waitForTimeout(900); // coreografia de entrada + medida do header
      const fits = await page.evaluate(
        () =>
          document.documentElement.scrollHeight <= window.innerHeight + 1,
      );
      expect(
        fits,
        `scrollHeight must fit ${vp.width}×${vp.height}`,
      ).toBeTruthy();

      const instruments = await page.locator(".instrumento").count();
      expect(instruments, "exactly 8 instruments").toBe(8);

      const eurHits = await page.evaluate(
        () =>
          // PT formata "113 452,30 €"; EN "€113,452.30" — aceita ambas.
          (document.body.innerText.match(/€\s?\d|\d\s?€/g) ?? []).length,
      );
      expect(eurHits, "BTC EUR price exactly once").toBe(1);
    });
  }

  /* F2c — asserções que provam os fixes da revisão (falhavam antes). */
  test("F2c: canvas da corrente enche a célula btc", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.addInitScript(() => {
      localStorage.clear();
      sessionStorage.clear();
      localStorage.setItem("clareza-expertise", "operator");
    });
    await page.goto("/pt", { waitUntil: "domcontentloaded" });
    await page.locator("#btc canvas").waitFor({ state: "visible", timeout: 45_000 });
    await page.waitForTimeout(900);
    const m = await page.evaluate(() => {
      const cell = document.querySelector("#btc")!;
      const canvas = cell.querySelector("canvas")!;
      const c = cell.getBoundingClientRect();
      const r = canvas.getBoundingClientRect();
      return { cw: c.width, ch: c.height, w: r.width, h: r.height, aw: canvas.width, ah: canvas.height };
    });
    expect(m.w, "canvas CSS width ≥ 95% da célula").toBeGreaterThanOrEqual(m.cw * 0.95);
    expect(m.h, "canvas CSS height ≥ 90% da célula").toBeGreaterThanOrEqual(m.ch * 0.9);
    expect(m.aw, "canvas bitmap width ≥ 95% da célula").toBeGreaterThanOrEqual(m.cw * 0.95);
    expect(m.ah, "canvas bitmap height ≥ 90% da célula").toBeGreaterThanOrEqual(m.ch * 0.9);
  });

  test("F2c: manchete alinhada à esquerda", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/pt", { waitUntil: "domcontentloaded" });
    await page.locator("#btc h1").waitFor({ state: "visible", timeout: 45_000 });
    const align = await page.evaluate(
      () => getComputedStyle(document.querySelector("#btc h1")!).textAlign,
    );
    expect(align).toBe("left");
  });

  test("F2c: números de alavancagem sem colisão", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/pt", { waitUntil: "domcontentloaded" });
    await page.locator("#alav").waitFor({ state: "visible", timeout: 45_000 });
    const boxes = await page.evaluate(() =>
      [...document.querySelectorAll("#alav [data-lev-num]")].map((el) => {
        const r = el.getBoundingClientRect();
        return { l: r.left, r: r.right };
      }),
    );
    expect(boxes.length).toBe(3);
    for (let i = 1; i < boxes.length; i++) {
      expect(
        boxes[i]!.l,
        `número ${i} não pode começar antes de acabar o anterior`,
      ).toBeGreaterThanOrEqual(boxes[i - 1]!.r - 1);
    }
  });

  test("F2c: DeFi não está down quando o snapshot existe", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/pt", { waitUntil: "domcontentloaded" });
    await page.locator("#defi").waitFor({ state: "visible", timeout: 45_000 });
    const state = await page.locator("#defi").getAttribute("data-state");
    expect(state, "#defi data-state não pode ser down").not.toBe("down");
  });

  test("F2c: /pt não imprime formato EN ($123 / 1.2B) em PT", async ({ page }) => {
    await page.goto("/pt", { waitUntil: "domcontentloaded" });
    await page.locator("#main .instrumento").first().waitFor({
      state: "visible",
      timeout: 45_000,
    });
    const text = await page.evaluate(() => document.body.innerText);
    expect(text.match(/\$\d/), "sem '$' antes de dígito em PT").toBeNull();
    expect(
      text.match(/\d\.\d+[BMk]\b/),
      "sem compactos com ponto decimal (1.2B) em PT",
    ).toBeNull();
    expect(
      text.match(/\d%/),
      "F2d — nenhum '%' colado ao número em PT (usa espaço fino)",
    ).toBeNull();
  });

  /* F2d — restos da Sala: cada fix tem prova. */
  test("F2d: btc sem overlay offline — estado vive no Instrumento", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/pt", { waitUntil: "domcontentloaded" });
    await page.locator("#btc canvas").waitFor({ state: "visible", timeout: 45_000 });
    const body = await page.evaluate(
      () => document.querySelector("#btc")!.textContent ?? "",
    );
    expect(
      body.match(/corrente está parada|stream is frozen/i),
      "sem texto de overlay dentro da célula btc",
    ).toBeNull();
    const state = await page.locator("#btc").getAttribute("data-state");
    expect(["live", "stale"]).toContain(state);
    if (state === "stale") {
      const hint = await page.evaluate(() =>
        [...document.querySelectorAll("#btc header [title]")]
          .map((el) => el.getAttribute("title") ?? "")
          .join(" | "),
      );
      expect(
        hint,
        "glifo stale carrega a explicação offline",
      ).toMatch(/liga|live|connect|offline/i);
    }
  });

  test("F2d: cada claim da manchete começa à esquerda", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/pt", { waitUntil: "domcontentloaded" });
    await page
      .locator("#btc h1 .claim-mark")
      .first()
      .waitFor({ state: "visible", timeout: 45_000 });
    const deltas = await page.evaluate(() => {
      const h1 = document.querySelector("#btc h1")!;
      const h1Left = h1.getBoundingClientRect().left;
      return [...h1.querySelectorAll(".claim-mark")].map((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const first = range.getClientRects()[0];
        return first ? first.left - h1Left : 9999;
      });
    });
    expect(deltas.length).toBeGreaterThan(0);
    for (const d of deltas) {
      expect(d, "primeiro range de cada claim ≤ 4px da margem").toBeLessThanOrEqual(4);
    }
  });

  test("F2d: RegimeDial é um semicírculo 2:1 ancorado na base", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/pt", { waitUntil: "domcontentloaded" });
    await page.locator("#regime [data-regime-dial]").waitFor({ state: "visible", timeout: 45_000 });
    const m = await page.evaluate(() => {
      const svg = document.querySelector("#regime [data-regime-dial]")!;
      const [w, h] = (svg.getAttribute("viewBox") ?? "0 0 0 0")
        .split(/\s+/)
        .slice(2)
        .map(Number);
      return {
        ratio: w / h,
        par: svg.getAttribute("preserveAspectRatio") ?? "",
      };
    });
    expect(m.ratio, "viewBox 2:1").toBeCloseTo(2, 1);
    expect(m.par).toContain("xMidYMax");
  });

  test("F2d: tiles do mapa — cor e número vêm do mesmo sinal", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/pt", { waitUntil: "domcontentloaded" });
    await page.locator("#mapa [data-dir]").first().waitFor({
      state: "visible",
      timeout: 45_000,
    });
    const bad = await page.evaluate(() => {
      const out: string[] = [];
      for (const el of document.querySelectorAll("#mapa [data-dir]")) {
        const dir = el.getAttribute("data-dir");
        if (dir === "flat") continue;
        const label = el.getAttribute("aria-label") ?? "";
        // O token tem de ser a percentagem — dígitos no nome do activo
        // (USD1, 1INCH) não podem ser confundidos com o sinal do número.
        const num = label.match(/[−+\-]?\s?\d+(?:[,.]\d+)?\s?%/);
        if (!num) continue;
        const neg = /[−\-]/.test(num[0]);
        if ((dir === "down") !== neg) out.push(`${label} → ${dir}`);
      }
      return out;
    });
    expect(bad, "sinal do número = data-dir do tile").toEqual([]);

    const sel = await page.evaluate(() => {
      const probe = document.createElement("span");
      probe.style.background = "var(--accent-dim)";
      probe.style.color = "var(--ink)";
      probe.style.display = "none";
      document.body.appendChild(probe);
      const wantBg = getComputedStyle(probe).backgroundColor;
      const wantFg = getComputedStyle(probe).color;
      probe.remove();
      const btn = document.querySelector('#mapa [aria-pressed="true"]');
      if (!btn) return null;
      const cs = getComputedStyle(btn);
      return { bg: cs.backgroundColor, fg: cs.color, wantBg, wantFg };
    });
    expect(sel, "camada/janela activa visivelmente seleccionada").not.toBeNull();
    expect(sel!.bg).toBe(sel!.wantBg);
    expect(sel!.fg).toBe(sel!.wantFg);
  });

  test("F2d: OndeDoeu compacto — base + 4 ticks de tempo", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/pt", { waitUntil: "domcontentloaded" });
    await page.locator("#alav").waitFor({ state: "visible", timeout: 45_000 });
    const txt = await page.evaluate(
      () => (document.querySelector("#alav") as HTMLElement).innerText,
    );
    for (const m of ["60", "45", "30", "15"]) {
      expect(txt, `tick −${m} min presente`).toMatch(
        new RegExp(`${m}\\s?min`),
      );
    }
    const hasState = /—|liquida/i.test(txt);
    expect(hasState, "— offline OU 'Sem liquidações…' OU eventos").toBeTruthy();
    const svg = await page.evaluate(
      () => document.querySelectorAll("#alav svg line").length,
    );
    expect(svg, "linha de base desenhada").toBeGreaterThan(0);
  });

  test("F2d: status cabe no ecrã (28px, sem título)", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.addInitScript(() => {
      localStorage.clear();
      sessionStorage.clear();
    });
    await page.goto("/pt", { waitUntil: "domcontentloaded" });
    await page.locator("#status").waitFor({ state: "visible", timeout: 45_000 });
    const m = await page.evaluate(() => {
      const el = document.querySelector("#status")!;
      const r = el.getBoundingClientRect();
      return {
        bottom: r.bottom,
        h: r.height,
        vh: window.innerHeight,
        title: el.querySelector("h3")?.textContent ?? null,
      };
    });
    expect(m.bottom, "status bottom ≤ viewport").toBeLessThanOrEqual(m.vh + 1);
    expect(Math.round(m.h), "altura fixa 28px").toBe(28);
    expect(m.title, "sem título 'Fontes'").toBeNull();
  });

  test("F2d: amplitude aparece uma só vez na Sala", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/pt", { waitUntil: "domcontentloaded" });
    await page.locator("#mapa").waitFor({ state: "visible", timeout: 45_000 });
    const count = await page.evaluate(
      () =>
        (document.body.innerText.match(/activos em alta|assets rising|em alta/gi) ?? [])
          .length,
    );
    expect(count, "breadth declarado uma só vez").toBeLessThanOrEqual(1);
  });

  test("F2c: header sem uppercase nos controlos", async ({ page }) => {
    await page.goto("/pt", { waitUntil: "domcontentloaded" });
    await page.locator("header").first().waitFor({ state: "visible", timeout: 45_000 });
    const offenders = await page.evaluate(() =>
      [...document.querySelectorAll("header *")]
        .filter(
          (el) =>
            el instanceof HTMLElement &&
            getComputedStyle(el).textTransform === "uppercase",
        )
        .map((el) => `${el.tagName}.${String(el.className).slice(0, 40)}`),
    );
    expect(offenders, "nenhum uppercase no header").toEqual([]);
  });

  test("mobile 375: no horizontal scroll, no element bleeds past 376px", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.addInitScript(() => {
      localStorage.clear();
      sessionStorage.clear();
      localStorage.setItem("clareza-expertise", "operator");
    });
    await page.goto("/pt", { waitUntil: "domcontentloaded" });
    await page.locator("#main .instrumento").first().waitFor({
      state: "visible",
      timeout: 45_000,
    });
    const res = await page.evaluate(() => {
      const offenders: string[] = [];
      for (const el of Array.from(document.querySelectorAll("*"))) {
        if (!(el instanceof HTMLElement)) continue;
        // Ignora o que vive dentro de scrollers horizontais declarados.
        if (el.closest(".scroll-x, [data-scroll-x]")) continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        if (r.right > 376) {
          offenders.push(
            `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""}.${String(el.className).slice(0, 40)} → ${Math.round(r.right)}`,
          );
        }
      }
      return { scrollX: window.scrollX, offenders: offenders.slice(0, 10) };
    });
    expect(res.scrollX, "window.scrollX === 0").toBe(0);
    expect(res.offenders, "no element past 376px").toEqual([]);
  });

  test("ritual lives in /brief; watchlist lives in /mesa", async ({ page }) => {
    await page.goto("/pt/brief", { waitUntil: "domcontentloaded" });
    await expect(page.locator("#ritual")).toBeVisible({ timeout: 45_000 });

    await page.goto("/pt/mesa", { waitUntil: "domcontentloaded" });
    await expect(
      page.getByPlaceholder(/ARB, TIA|e\.g\.|Search asset|Pesquisar/i).first(),
      "watchlist search input on /mesa",
    ).toBeVisible({ timeout: 45_000 });
  });

  /* ── F3 — salas anexas: /mercado, /fluxos, /defi, /cadeias ─────────
   * Padrão comum: herói em .instrumento (min 60vh, view-transition-name
   * da Sala), frase de leitura 18px, .sala--anexa de secundários e
   * tabela atrás do dial Operador+. Sem cards nem uppercase. */
  const F3_ROUTES = [
    { path: "/pt/mercado", hero: "mapa", vt: "sala-mapa" },
    { path: "/pt/fluxos", hero: "caudal", vt: "sala-caudal" },
    { path: "/pt/defi", hero: "defi", vt: "sala-defi" },
    { path: "/pt/cadeias", hero: "cadeias", vt: "sala-cadeias" },
  ] as const;

  for (const r of F3_ROUTES) {
    test(`F3 ${r.path}: herói em Instrumento + ordem + formatos PT`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.addInitScript(() => {
        localStorage.clear();
        sessionStorage.clear();
        localStorage.setItem("clareza-expertise", "operator");
      });
      await page.goto(r.path, { waitUntil: "domcontentloaded" });
      await page
        .locator(`#${r.hero}`)
        .first()
        .waitFor({ state: "visible", timeout: 45_000 });
      await page.waitForTimeout(600);

      const m = await page.evaluate((heroId) => {
        const hero = document.querySelector(`#${heroId}`) as HTMLElement;
        const main = document.querySelector("#main") ?? document.body;
        const heroRect = hero.getBoundingClientRect();
        const heroInstrumento = hero.classList.contains("instrumento");
        // Ordem vertical: herói → frase de leitura → .sala → tabela.
        const sala = main.querySelector(".sala--anexa");
        const table = main.querySelector("table");
        const order = [
          hero,
          sala as Element | null,
          table as Element | null,
        ].map((el) => el?.getBoundingClientRect().top ?? -1);
        const uppercase: string[] = [];
        for (const el of main.querySelectorAll("*")) {
          if (
            el instanceof HTMLElement &&
            getComputedStyle(el).textTransform === "uppercase"
          ) {
            uppercase.push(
              `${el.tagName}.${String(el.className).slice(0, 40)}`,
            );
          }
        }
        return {
          heroInstrumento,
          vtName: getComputedStyle(hero).viewTransitionName,
          heroH: heroRect.height,
          vh: window.innerHeight,
          order,
          hasSala: !!sala,
          hasTable: !!table,
          uppercase: uppercase.slice(0, 8),
        };
      }, r.hero);

      expect(m.heroInstrumento, "herói é um .instrumento").toBeTruthy();
      expect(m.vtName, `view-transition-name = ${r.vt}`).toBe(r.vt);
      expect(m.heroH, "herói ≥ 60vh").toBeGreaterThanOrEqual(m.vh * 0.6 - 1);
      expect(m.hasSala, "grelha .sala--anexa presente").toBeTruthy();
      expect(m.hasTable, "tabela visível para Operador").toBeTruthy();
      expect(m.order[1], ".sala depois do herói").toBeGreaterThan(m.order[0]);
      expect(m.order[2], "tabela depois da .sala").toBeGreaterThan(m.order[1]);
      expect(m.uppercase, "sem text-transform: uppercase na página").toEqual([]);

      const text = await page.evaluate(() => document.body.innerText);
      expect(text.match(/\$\d/), "sem '$' antes de dígito em PT").toBeNull();
      expect(
        text.match(/\d\.\d+[BMk]\b/),
        "sem compactos EN (1.2B) em PT",
      ).toBeNull();
      expect(text.match(/\d%/), "sem '%' colado ao número em PT").toBeNull();
    });

    test(`F3 ${r.path}: Essencial esconde a tabela`, async ({ page }) => {
      await page.addInitScript(() => {
        localStorage.clear();
        sessionStorage.clear();
        localStorage.setItem("clareza-expertise", "citizen");
      });
      await page.goto(r.path, { waitUntil: "domcontentloaded" });
      await page
        .locator(`#${r.hero}`)
        .first()
        .waitFor({ state: "visible", timeout: 45_000 });
      /* A hidratação citizen vs SSR-operator passa por uma ViewTransition
         que mantém a árvore antiga ~300ms — mede o estado assentado. */
      await page.waitForFunction(
        (heroId) => document.querySelectorAll(`#${heroId}`).length === 1,
        r.hero,
        { timeout: 10_000 },
      );
      const tables = await page.locator("main table").count();
      expect(tables, "tabela densa só para Operador+").toBe(0);
    });

    test(`F3 ${r.path}: mobile 375 — herói ≥70vw, sem overflow`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 375, height: 812 });
      await page.addInitScript(() => {
        localStorage.clear();
        sessionStorage.clear();
        localStorage.setItem("clareza-expertise", "operator");
      });
      await page.goto(r.path, { waitUntil: "domcontentloaded" });
      await page
        .locator(`#${r.hero}`)
        .first()
        .waitFor({ state: "visible", timeout: 45_000 });
      const res = await page.evaluate((heroId) => {
        const hero = document.querySelector(`#${heroId}`)!;
        const offenders: string[] = [];
        for (const el of Array.from(document.querySelectorAll("*"))) {
          if (!(el instanceof HTMLElement)) continue;
          /* Conteúdo truncado pelo pai (rect do filho estica sob o clip)
             não é bleed visível. */
          if (
            el.closest(
              ".scroll-x, [data-scroll-x], .overflow-x-auto, .truncate, .overflow-hidden",
            )
          )
            continue;
          const r2 = el.getBoundingClientRect();
          if (r2.width === 0 || r2.height === 0) continue;
          if (r2.right > 376) {
            offenders.push(
              `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""}.${String(el.className).slice(0, 40)}`,
            );
          }
        }
        return {
          heroH: hero.getBoundingClientRect().height,
          scrollX: window.scrollX,
          offenders: offenders.slice(0, 10),
        };
      }, r.hero);
      expect(res.scrollX, "window.scrollX === 0").toBe(0);
      expect(res.offenders, "nenhum elemento além de 376px").toEqual([]);
      expect(res.heroH, "herói ≥ 70vw").toBeGreaterThanOrEqual(375 * 0.7 - 1);
    });
  }
});
