import { expect, test, type Page, type Request, type WebSocketRoute } from "@playwright/test";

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
  const board = page.locator("#main").locator('[data-testid="frente-board"]:visible').first();
  await board.waitFor({ state: "visible", timeout: 60_000 });
  await board.locator(".cl-canvas-card canvas").first().waitFor({ state: "visible", timeout: 60_000 });
}

function fulfillJson(body: unknown, headers: Record<string, string> = {}) {
  return {
    status: 200,
    contentType: "application/json",
    headers,
    body: JSON.stringify(body),
  };
}

/** As APIs locais auxiliares ficam vazias nestes testes: o comportamento em
 * análise é só o quadro liquidate.fun + a fita forceOrder, sem rede real. */
async function mockAuxiliaryApis(page: Page) {
  await page.route("**/api/frente/lqtrail?**", (route) =>
    route.fulfill(fulfillJson({ ticks: [], timeline: [] })),
  );
  await page.route("**/api/frente/orderflow?**", (route) =>
    route.fulfill(fulfillJson({ buckets: [] })),
  );
  await page.route("**/api/frente/candles?**", (route) =>
    route.fulfill(fulfillJson({ bars: [] })),
  );
  await page.route("**/api/frente/lqheat?**", (route) =>
    route.fulfill(fulfillJson({ heatmap: null })),
  );
  await page.route("**/api/frente/heatmap?**", (route) =>
    route.fulfill(fulfillJson({ heatmap: null })),
  );
}

/** Mantém os outros sockets de bolsa abertos mas mudos. O forceOrder tem uma
 * rota própria, registada depois, para ser esse mock a mandar nas liquidações. */
async function mockQuietExchangeSockets(page: Page) {
  await page.routeWebSocket(
    (url) =>
      url.protocol === "wss:" &&
      url.hostname === "fstream.binance.com" &&
      !url.search.includes("forceOrder"),
    () => undefined,
  );
  await page.routeWebSocket(
    (url) => url.protocol === "wss:" && url.hostname === "api.hyperliquid.xyz",
    () => undefined,
  );
}

function forceOrderFrame(ts: number, price: number, qty: number) {
  return JSON.stringify({
    stream: "!forceOrder@arr",
    data: {
      e: "forceOrder",
      o: { s: "BTCUSDT", S: "SELL", p: String(price), ap: String(price), q: String(qty), z: String(qty), T: ts },
    },
  });
}

/** Fotografia recente e determinística para testes de interacção: preço fixo,
 * sem liquidações, sem chamar a liquidate.fun. */
async function mockDeterministicSnapshots(page: Page) {
  await page.route("**/api/frente/lqsnap?**", (route) => {
    const coin = (new URL(route.request().url()).searchParams.get("coin") ?? "btc").toUpperCase();
    const served = Date.now();
    return route.fulfill(
      fulfillJson(
        {
          at: served,
          msgs: [
            {
              t: "snap",
              c: coin,
              price: 50_000,
              cas: { L24: 0, S24: 0, n24: 0 },
              liqs: [],
            },
          ],
        },
        { date: new Date(served).toUTCString() },
      ),
    );
  });
}

type ImpactWindow = Window & { __liqImpacts?: Array<string | null> };

async function installImpactRecorder(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as ImpactWindow;
    w.__liqImpacts = [];
    document.addEventListener(
      "animationstart",
      (event) => {
        if ((event as AnimationEvent).animationName !== "cl-impact") return;
        const li = event.target instanceof Element ? event.target.closest("li") : null;
        w.__liqImpacts?.push(li instanceof HTMLElement ? li.dataset.liqId ?? null : null);
      },
      true,
    );
  });
}

async function readImpactIds(page: Page) {
  return page.evaluate(() => [...((window as unknown as ImpactWindow).__liqImpacts ?? [])]);
}

async function mockSynchronizedSnapshot(page: Page) {
  let initialTs: number | undefined;
  await page.route("**/api/frente/lqsnap?**", (route) => {
    const served = Date.now();
    initialTs ??= served - 100;
    return route.fulfill(
      fulfillJson(
        {
          at: served,
          msgs: [
            {
              t: "snap",
              c: "BTC",
              price: 50_000,
              cas: { L24: 0, S24: 0, n24: 0 },
              liqs: [
                {
                  ts: initialTs,
                  venue: "Binance",
                  sym: "BTCUSDT",
                  side: "long",
                  p: 50_000,
                  usd: 150_000,
                },
              ],
            },
          ],
        },
        { date: new Date(served).toUTCString() },
      ),
    );
  });
}

async function mockForceOrderSocket(page: Page) {
  const forceSockets: WebSocketRoute[] = [];
  await page.routeWebSocket(/forceOrder/, (ws) => {
    forceSockets.push(ws);
    const mark = JSON.stringify({ stream: "btcusdt@markPrice@1s", data: { e: "markPriceUpdate" } });
    const timer = setInterval(() => {
      try {
        ws.send(mark);
      } catch {
        clearInterval(timer);
      }
    }, 200);
    ws.onClose(() => clearInterval(timer));
  });
  return forceSockets;
}

function injectForceOrder(forceSockets: WebSocketRoute[], ts: number, price: number, qty: number) {
  for (const ws of [...forceSockets].reverse()) {
    try {
      ws.send(forceOrderFrame(ts, price, qty));
      return true;
    } catch {
      /* socket fechado pelo Strict Mode — tenta o anterior */
    }
  }
  return false;
}

async function mockAggTradeSocket(page: Page) {
  const aggSockets: WebSocketRoute[] = [];
  await page.routeWebSocket(/aggTrade/, (ws) => {
    aggSockets.push(ws);
  });
  return aggSockets;
}

function injectAggTrade(aggSockets: WebSocketRoute[], payload: Record<string, unknown>) {
  const msg = JSON.stringify(payload);
  for (const ws of [...aggSockets].reverse()) {
    try {
      ws.send(msg);
      return true;
    } catch {
      /* socket fechado pelo Strict Mode — tenta o anterior */
    }
  }
  return false;
}

function emptyBoardSeed(coin: "BTC" | "ETH" | "HYPE" | "SOL" | "XMR", venue: "binance" | "hyperliquid") {
  return {
    coin,
    venue,
    price: null,
    change24h: null,
    fundingAnnualized: null,
    openInterestUsd: null,
    oiChange24hPct: null,
    longShortRatio: null,
    volume24hUsd: null,
  };
}

function emptyBoardContext() {
  const iso = new Date().toISOString();
  return {
    seeds: {
      BTC: emptyBoardSeed("BTC", "binance"),
      ETH: emptyBoardSeed("ETH", "binance"),
      HYPE: emptyBoardSeed("HYPE", "hyperliquid"),
      SOL: emptyBoardSeed("SOL", "binance"),
      XMR: emptyBoardSeed("XMR", "binance"),
    },
    context: {
      fearGreedValue: null,
      fearGreedClassification: null,
      fearGreedDelta: null,
      btcDominance: null,
      ethDominance: null,
      totalMarketCap: null,
      marketCapChange24h: null,
      totalVolume24h: null,
      etfNetFlowUsdM: null,
      etfLastDay: null,
      etfSessions: [],
      etfStale: false,
      sentimentUpdatedAt: iso,
      sentimentStale: false,
      marketUpdatedAt: iso,
      marketStale: false,
    },
    readings: null,
    volRealizedPct: null,
  };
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
    test.setTimeout(90_000);
    await page.clock.install();
    await mockAuxiliaryApis(page);
    await mockQuietExchangeSockets(page);

    const liqTs = Date.now() - 5_000;
    const price = 46_747.7;
    const qty = 0.002;
    const usd = price * qty;
    const boardLiq = { ts: liqTs, venue: "Binance", sym: "BTCUSDT", side: "long", p: price, usd };
    let phase: "initial" | "fail" | "recover" | "partial" = "initial";
    let servedCursor = Date.now();
    const nextServed = () => {
      servedCursor = Math.max(Date.now(), servedCursor + 1);
      return servedCursor;
    };

    await page.route("**/api/frente/lqsnap?**", async (route) => {
      const coin = new URL(route.request().url()).searchParams.get("coin");
      if (coin !== "btc" || phase === "fail") {
        return route.fulfill({ status: 502, body: "" });
      }
      const served = nextServed();
      const initial = phase === "initial";
      const partial = phase === "partial";
      const at = initial ? served - 70_000 : served;
      return route.fulfill(
        fulfillJson(
          {
            at,
            msgs: [
              {
                t: "snap",
                c: "BTC",
                price: 50_000,
                cas: partial
                  ? undefined
                  : initial
                    ? { L24: 111_000_000, S24: 22_000_000, n24: 1_234, big24: { usd: 5_000_000, side: "long", venue: "OKX" }, mines24: 7 }
                    : { L24: 51_000_000, S24: 67_000_000, n24: 321 },
                liqs: [boardLiq],
                ...(initial
                  ? { rest: { at, price: 50_000, b: { "0.01": [77_700_000, 33_300_000] } } }
                  : {}),
              },
            ],
          },
          { date: new Date(served).toUTCString() },
        ),
      );
    });

    const forceSockets: WebSocketRoute[] = [];
    await page.routeWebSocket(/forceOrder/, (ws) => {
      forceSockets.push(ws);
      // markPrice é o canário real do stream combinado: mantém a ligação honestamente viva.
      const mark = JSON.stringify({ stream: "btcusdt@markPrice@1s", data: { e: "markPriceUpdate" } });
      const timer = setInterval(() => {
        try {
          ws.send(mark);
        } catch {
          clearInterval(timer);
        }
      }, 200);
      ws.onClose(() => clearInterval(timer));
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await openHome(page, { level: "analyst" });

    await expect.poll(() => forceSockets.length).toBeGreaterThan(0);
    let sent = false;
    for (const ws of [...forceSockets].reverse()) {
      try {
        ws.send(forceOrderFrame(liqTs, price, qty));
        sent = true;
        break;
      } catch {
        /* socket fechado pelo Strict Mode — tenta o anterior */
      }
    }
    expect(sent, "evento injectado no socket forceOrder activo").toBe(true);

    const tape = page.getByTestId("liquidation-tape");
    const book = page.getByTestId("analyst-strip").locator(".cl-an-cell").nth(1);
    const total = tape.getByTestId("liquidation-total-24h");
    await expect(total).toHaveText(/133\s*M\s*\$/);
    await expect(page.getByTestId("battle-narrative")).toContainText(/83,5\s*%/);
    await expect(tape, "o quadro agregado inicial está identificado").toContainText("cross-exchange · liquidate.fun");
    await expect(book, "o livro chega da fotografia").toContainText("77,7", { timeout: 20_000 });
    await expect(page.locator(".cl-live-badge").first(), "a primeira fotografia mostra a sua hora").toContainText(
      /quadro das \d{2}:\d{2}:\d{2}/,
    );
    await expect(page.locator(".liq-tape-list li:not(.liq-tape-empty)"), "o mesmo evento Binance não duplica").toHaveCount(1);

    phase = "fail";
    const failed = page.waitForResponse((r) => r.url().includes("/api/frente/lqsnap?") && r.status() === 502);
    await page.clock.fastForward(31_000);
    await failed;
    await expect(page.locator(".cl-headline"), "sem manchete contraditória com totais velhos").toHaveText(
      "Quadro da liquidate.fun indisponível.",
    );
    await expect(page.locator(".liq-tape-totals strong"), "totais 24h velhos são retirados").toHaveText(["—", "—"]);
    await expect(total).toHaveText("—");
    await expect(page.locator(".liq-stats-grid"), "estatísticas 24h velhas são retiradas").toHaveCount(0);
    await expect(book, "livro com mais de 90 s não fica como actual").not.toContainText("77,7");
    await expect(book).toContainText("—");
    await expect(tape).toContainText("fonte reduzida · Binance apenas");
    await expect(page.getByText("reserva: Binance").first(), "a reserva só diz Binance em directo quando está viva").toBeVisible();
    await expect(page.locator(".liq-tape-list li:not(.liq-tape-empty)"), "o evento Binance ao segundo continua na fita").toHaveCount(1);

    phase = "recover";
    await page.clock.fastForward(16_000);
    await expect(page.locator(".liq-tape-totals strong").first(), "totais novos substituem a falha").toContainText("51");
    await expect(page.locator(".liq-tape-totals strong").nth(1)).toContainText("67");
    await expect(total).toHaveText(/118\s*M\s*\$/);
    await expect(book, "a fotografia sem livro limpa o marcador antigo").not.toContainText("77,7");
    await expect(book).toContainText("—");
    await expect(page.locator(".liq-tape-list li:not(.liq-tape-empty)"), "recuperação continua sem duplicar o evento").toHaveCount(1);

    phase = "partial";
    await page.clock.fastForward(31_000);
    await expect(page.locator(".cl-headline"), "fotografia fresca sem totais é parcial").toHaveText(
      "Totais de 24 h indisponíveis.",
    );
    await expect(total).toHaveText("—");
    await expect(page.locator(".liq-tape-totals strong"), "totais ausentes ficam por preencher").toHaveText(["—", "—"]);
    const liqVital = page.locator("[data-testid=market-vitals-bar] .cl-vital-item").first();
    await expect(liqVital.locator(".cl-vital-when"), "quadro parcial não finge estar a ligar").toHaveText("indisponível");
    await expect(page.locator(".liq-tape-list li:not(.liq-tape-empty)"), "fotografia parcial continua sem duplicar o evento").toHaveCount(1);
  });

  test("arranque frio: graça de 20 s por moeda, zeros ETH explícitos e fita vazia válida", async ({ page }) => {
    test.setTimeout(90_000);
    await page.clock.install();
    await mockAuxiliaryApis(page);
    await mockQuietExchangeSockets(page);

    let ethZero = false;
    let releaseEth: () => void = () => undefined;
    const ethGate = new Promise<void>((resolve) => {
      releaseEth = resolve;
    });

    await page.route("**/api/frente/lqsnap?**", async (route) => {
      const coin = new URL(route.request().url()).searchParams.get("coin");
      if (!ethZero || coin !== "eth") return route.fulfill({ status: 502, body: "" });
      await ethGate;
      const served = Date.now();
      return route.fulfill(
        fulfillJson(
          {
            at: served,
            msgs: [
              {
                t: "snap",
                c: "ETH",
                price: 3_000,
                cas: { L24: 0, S24: 0, n24: 0 },
                liqs: [],
              },
            ],
          },
          { date: new Date(served).toUTCString() },
        ),
      );
    });
    await page.routeWebSocket(/forceOrder/, () => undefined);

    await page.setViewportSize({ width: 1440, height: 900 });
    await openHome(page, { level: "analyst" });
    await page.clock.fastForward(21_000);
    await expect(page.locator(".cl-headline")).toHaveText("Quadro da liquidate.fun indisponível.");
    await expect(page.getByTestId("liquidation-tape")).toContainText("Sem dados de liquidações.");

    ethZero = true;
    await page.getByRole("tab", { name: /^ETH/ }).click();
    await expect(page.locator(".cl-headline"), "a nova moeda tem graça própria").toHaveText("A ligar à liquidate.fun…");
    await expect(page.locator(".cl-stage-summary")).toHaveText("A aguardar o quadro de liquidações de ETH.");
    await expect(page.locator(".liq-tape-totals strong"), "nada do BTC atravessa a troca de moeda").toHaveText(["—", "—"]);

    releaseEth();
    await expect(page.locator(".cl-headline"), "zeros explícitos são dados, não ausência").toHaveText(
      "Sem liquidações registadas nas últimas 24 h.",
    );
    await expect(page.getByTestId("liquidation-total-24h")).toHaveText(/0\s*\$/);
    await expect(page.locator(".liq-tape-totals strong")).toHaveText([/0\s*\$/, /0\s*\$/]);
    await expect(page.getByTestId("liquidation-tape")).toContainText("Sem liquidações observadas na fita.");
    await expect(page.getByTestId("liquidation-tape")).not.toContainText("Nenhuma liquidação corresponde ao filtro.");
  });

  test("separador escondido: zero sondas; ao voltar corre só uma vez cada uma", async ({ page }) => {
    test.setTimeout(90_000);
    await page.clock.install();
    await mockAuxiliaryApis(page);
    await mockQuietExchangeSockets(page);
    await page.routeWebSocket(/forceOrder/, () => undefined);

    const counts = { context: 0, heat: 0, wire: 0, lqsnap: 0 };
    let rscAfterStartup = 0;
    let navigationsAfterStartup = 0;
    let currentPath = "";
    const requestListener = (req: Request) => {
      const url = new URL(req.url());
      const headers = req.headers();
      if (
        url.pathname === currentPath &&
        (headers.rsc === "1" || url.searchParams.has("_rsc")) &&
        !headers["next-router-prefetch"]
      ) {
        rscAfterStartup++;
      }
    };
    page.on("request", requestListener);
    page.on("framenavigated", (frame) => {
      if (frame === page.mainFrame()) navigationsAfterStartup++;
    });

    await page.route("**/api/frente/lqsnap?**", (route) => {
      counts.lqsnap++;
      const served = Date.now();
      return route.fulfill(
        fulfillJson(
          {
            at: served,
            msgs: [
              {
                t: "snap",
                c: "BTC",
                price: 50_000,
                cas: { L24: 0, S24: 0, n24: 0 },
                liqs: [],
              },
            ],
          },
          { date: new Date(served).toUTCString() },
        ),
      );
    });
    await page.route("**/api/frente/lqheat?**", (route) => {
      counts.heat++;
      return route.fulfill(fulfillJson({ heatmap: null }));
    });
    await page.route("**/api/wire**", (route) => {
      counts.wire++;
      return route.fulfill(
        fulfillJson({
          items: [],
          meta: { sourcesOk: 1, sourcesTotal: 1, updatedAt: new Date().toISOString() },
        }),
      );
    });

    const recoveredBoard = emptyBoardContext();
    let contextFails = true;
    await page.route("**/api/frente/context**", (route) => {
      counts.context++;
      if (contextFails) return route.fulfill({ status: 503, body: "" });
      return route.fulfill(fulfillJson(recoveredBoard));
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    const firstSnap = page.waitForResponse((r) => r.url().includes("/api/frente/lqsnap?") && r.status() === 200);
    await openHome(page, { level: "operator" });
    await firstSnap;
    const initialUrl = page.url();
    currentPath = new URL(initialUrl).pathname;
    rscAfterStartup = 0;
    navigationsAfterStartup = 0;
    const beforeHidden = { ...counts };

    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await page.clock.fastForward(301_000);
    expect(counts, "nenhuma sonda nova nasce com o separador escondido").toEqual(beforeHidden);

    const nextContext = page.waitForResponse((r) => r.url().includes("/api/frente/context"));
    const nextHeat = page.waitForResponse((r) => r.url().includes("/api/frente/lqheat?"));
    const nextWire = page.waitForResponse((r) => r.url().includes("/api/wire"));
    const nextSnap = page.waitForResponse((r) => r.url().includes("/api/frente/lqsnap?") && r.status() === 200);
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
      for (let i = 0; i < 3; i++) document.dispatchEvent(new Event("visibilitychange"));
    });
    await Promise.all([nextContext, nextHeat, nextWire, nextSnap]);

    expect(counts.context).toBe(beforeHidden.context + 1);
    expect(counts.heat).toBe(beforeHidden.heat + 1);
    expect(counts.wire).toBe(beforeHidden.wire + 1);
    expect(counts.lqsnap).toBe(beforeHidden.lqsnap + 1);
    expect(page.url(), "sem navegação de documento").toBe(initialUrl);
    expect(navigationsAfterStartup, "sem navegação de documento").toBe(0);
    expect(rscAfterStartup, "sem router.refresh/RSC por minuto").toBe(0);

    const staleMarks = page.locator("[data-testid=market-vitals-bar] .cl-vital-when.is-stale");
    await expect(staleMarks, "falha do contexto marca os três vitais como atrasados").toHaveCount(3);

    contextFails = false;
    const rscBeforeRecovery = rscAfterStartup;
    const recovered = page.waitForResponse((r) => r.url().includes("/api/frente/context") && r.status() === 200);
    await page.clock.fastForward(60_000);
    await recovered;
    await expect(staleMarks, "sucesso seguinte limpa o aviso de dados atrasados").toHaveCount(0);
    expect(rscAfterStartup, "também não nasce RSC durante o minuto seguinte").toBe(rscBeforeRecovery);
  });

  test("impactos sincronizados: só liquidações novas e visíveis animam a fita", async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await installImpactRecorder(page);
    await mockAuxiliaryApis(page);
    await mockQuietExchangeSockets(page);
    await mockSynchronizedSnapshot(page);
    const forceSockets = await mockForceOrderSocket(page);
    await openHome(page, { level: "operator" });

    const rows = page.locator(".liq-tape-list li:not(.liq-tape-empty)");
    await expect(rows).toHaveCount(1);
    await page.waitForTimeout(300);
    expect(await readImpactIds(page), "a linha inicial já conhecida não anima").toEqual([]);

    await expect.poll(() => forceSockets.length).toBeGreaterThan(0);
    const liveTs = Date.now() - 50;
    expect(injectForceOrder(forceSockets, liveTs, 50_000, 4), "evento injectado no socket activo").toBe(true);
    await expect(rows).toHaveCount(2);
    const firstId = await rows.first().getAttribute("data-liq-id");
    await expect.poll(() => readImpactIds(page), "só a nova linha recebe o impacto").toEqual([firstId]);

    expect(injectForceOrder(forceSockets, liveTs, 50_000, 4), "duplicado injectado").toBe(true);
    await page.waitForTimeout(300);
    await expect(rows, "o duplicado não cria outra linha").toHaveCount(2);
    expect(await readImpactIds(page), "o duplicado não repete impacto").toEqual([firstId]);

    const filters = page.locator(".liq-tape-filters button");
    await filters.nth(3).click();
    await expect(rows, "200 mil fica fora do filtro de 1M").toHaveCount(0);
    expect(injectForceOrder(forceSockets, Date.now() - 25, 50_000, 4), "evento filtrado injectado").toBe(true);
    await page.waitForTimeout(200);
    await filters.first().click();
    await expect(rows, "a linha filtrada aparece ao repor Todas").toHaveCount(3);
    await page.waitForTimeout(300);
    expect(await readImpactIds(page), "revelar por filtro não é impacto novo").toEqual([firstId]);

    const calm = page.locator(".cl-calm-btn[aria-pressed]");
    await calm.click();
    await expect(calm).toHaveAttribute("aria-pressed", "true");
    expect(injectForceOrder(forceSockets, Date.now() - 25, 50_000, 40), "evento em calma injectado").toBe(true);
    await expect(rows, "a liquidação de 2M actualiza a fita em calma").toHaveCount(4);
    await page.waitForTimeout(300);
    expect(await readImpactIds(page), "calma consome sem animar").toEqual([firstId]);
    await calm.click();
    await expect(calm).toHaveAttribute("aria-pressed", "false");
    await page.waitForTimeout(300);
    expect(await readImpactIds(page), "voltar ao directo não reproduz a pausa").toEqual([firstId]);
  });

  test("sessão: liquidações grandes deduplicam e a troca de activo é explícita", async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await mockAuxiliaryApis(page);
    await mockQuietExchangeSockets(page);
    await mockSynchronizedSnapshot(page);
    const forceSockets = await mockForceOrderSocket(page);
    await openHome(page, { level: "operator" });

    const rows = page.locator(".liq-tape-list li:not(.liq-tape-empty)");
    await expect(rows).toHaveCount(1);
    await expect.poll(() => forceSockets.length).toBeGreaterThan(0);

    const liveTs = Date.now() - 5;
    expect(injectForceOrder(forceSockets, liveTs, 50_000, 4), "liquidação de 200 mil injectada antes de abrir a sessão").toBe(true);
    await expect(rows).toHaveCount(2);

    await page.getByRole("tab", { name: "Sessão", exact: true }).click();
    const panel = page.getByTestId("session-panel");
    const count = page.getByTestId("session-count");
    await expect(panel).toBeVisible();
    await expect(count).toHaveText("1");
    await expect(page.getByTestId("session-largest")).toContainText(/200\s*mil/);
    await expect(panel).toContainText("BTC");

    expect(injectForceOrder(forceSockets, liveTs, 50_000, 4), "duplicado com o mesmo timestamp injectado").toBe(true);
    await page.waitForTimeout(300);
    await expect(count, "o duplicado não entra duas vezes na sessão").toHaveText("1");

    await page.locator(".cl-asset-pill").filter({ hasText: "ETH" }).first().click();
    await expect(panel).toContainText("ETH");
    await expect(count, "a contagem BTC não é reutilizada como sessão ETH").not.toHaveText("1");

    await page.locator(".cl-asset-pill").filter({ hasText: "BTC" }).first().click();
    await expect(count).toHaveText("1");
    await expect(panel).toContainText("1 interrupção");
  });

  test("sessão: negócios ao vivo deduplicam IDs e ignoram atrasados", async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await mockAuxiliaryApis(page);
    await mockQuietExchangeSockets(page);
    const aggSockets = await mockAggTradeSocket(page);
    await mockSynchronizedSnapshot(page);
    await mockForceOrderSocket(page);
    await openHome(page, { level: "operator" });

    const rows = page.locator(".liq-tape-list li:not(.liq-tape-empty)");
    await expect(rows).toHaveCount(1);
    await expect.poll(() => aggSockets.length).toBeGreaterThan(0);

    const firstTrade = { e: "aggTrade", a: 1, p: "50000", q: "2", T: Date.now(), m: false };
    expect(injectAggTrade(aggSockets, firstTrade), "compra de 100 mil injectada").toBe(true);
    expect(injectAggTrade(aggSockets, firstTrade), "mesmo aggregate ID repetido").toBe(true);
    expect(
      injectAggTrade(aggSockets, { e: "aggTrade", a: 2, p: "50000", q: "2", T: Date.now() - 90_000, m: false }),
      "negócio atrasado injectado",
    ).toBe(true);
    expect(
      injectAggTrade(aggSockets, { e: "aggTrade", a: 3, p: "50000", q: "1", T: Date.now(), m: true }),
      "venda de 50 mil injectada",
    ).toBe(true);

    await page.getByRole("tab", { name: "Sessão", exact: true }).click();
    await expect(page.getByTestId("session-buy")).toContainText(/100\s*mil/);
    await expect(page.getByTestId("session-sell")).toContainText(/50\s*mil/);
  });

  test("sessão: replay revê a liquidação e regressa ao directo", async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await mockAuxiliaryApis(page);
    await mockQuietExchangeSockets(page);
    const aggSockets = await mockAggTradeSocket(page);
    await mockSynchronizedSnapshot(page);
    const forceSockets = await mockForceOrderSocket(page);
    await openHome(page, { level: "operator" });

    const rows = page.locator(".liq-tape-list li:not(.liq-tape-empty)");
    await expect(rows).toHaveCount(1);
    await expect.poll(() => aggSockets.length).toBeGreaterThan(0);
    await expect.poll(() => forceSockets.length).toBeGreaterThan(0);

    expect(
      injectAggTrade(aggSockets, { e: "aggTrade", a: 1, p: "50000", q: "2", T: Date.now(), m: false }),
      "compra de 100 mil injectada",
    ).toBe(true);
    await page.getByRole("tab", { name: "Sessão", exact: true }).click();
    await expect(page.getByTestId("session-buy")).toContainText(/100\s*mil/);

    expect(injectForceOrder(forceSockets, Date.now() - 5, 50_000, 4), "liquidação de 200 mil injectada").toBe(true);
    const count = page.getByTestId("session-count");
    await expect(count).toHaveText("1");
    await page.waitForTimeout(2200);

    await page.getByTestId("open-replay").click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("BTC");
    await expect(dialog).toContainText("200");

    const speed = page.getByRole("button", { name: "4×" });
    await speed.click();
    await expect(speed).toHaveAttribute("aria-pressed", "true");
    await page.getByTestId("replay-play").click();
    const range = page.getByTestId("replay-range");
    const firstValue = Number(await range.inputValue());
    await expect.poll(async () => Number(await range.inputValue()), { timeout: 3000 }).toBeGreaterThan(firstValue);

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(page.getByTestId("open-replay")).toBeFocused();
    await expect(count).toHaveText("1");

    await page.getByTestId("open-replay").click();
    await page.getByTestId("replay-live").click();
    await expect(dialog).toBeHidden();
  });

  test("movimento reduzido: liquidação ao vivo entra na contagem sem efeito", async ({ page }) => {
    test.setTimeout(90_000);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 1440, height: 900 });
    await installImpactRecorder(page);
    await mockAuxiliaryApis(page);
    await mockQuietExchangeSockets(page);
    await mockSynchronizedSnapshot(page);
    const forceSockets = await mockForceOrderSocket(page);
    await openHome(page, { level: "operator" });

    const rows = page.locator(".liq-tape-list li:not(.liq-tape-empty)");
    await expect(rows).toHaveCount(1);
    await expect.poll(() => forceSockets.length).toBeGreaterThan(0);
    expect(injectForceOrder(forceSockets, Date.now() - 50, 50_000, 4), "evento injectado").toBe(true);
    await expect(rows, "a mesma mensagem ao vivo aumenta a contagem").toHaveCount(2);
    await page.waitForTimeout(300);
    expect(await readImpactIds(page), "movimento reduzido não cria cl-impact").toEqual([]);
  });

  test("vitais sem dados: instrumentos ficam ocultos, sem valores inventados", async ({ page }) => {
    await page.clock.install();
    await page.setViewportSize({ width: 1440, height: 900 });
    await mockAuxiliaryApis(page);
    await mockQuietExchangeSockets(page);
    await mockDeterministicSnapshots(page);
    await page.routeWebSocket(/forceOrder/, () => undefined);
    const emptyBoard = emptyBoardContext();
    await page.route("**/api/frente/context", (route) => route.fulfill(fulfillJson(emptyBoard)));
    const hydrated = page.waitForResponse((r) => r.url().includes("/api/frente/lqsnap?"));
    await openHome(page, { level: "operator" });
    await hydrated;

    const refreshed = page.waitForResponse((r) => r.url().includes("/api/frente/context") && r.status() === 200);
    await page.clock.fastForward(60_000);
    await refreshed;

    await expect(page.locator(".cl-fear-dial")).toBeHidden();
    await expect(page.locator(".cl-etf-history")).toBeHidden();
    await expect(page.locator(".cl-dominance")).toBeHidden();
    const vitals = await page.getByTestId("market-vitals-bar").innerText();
    expect(vitals.match(/indisponível/g)?.length ?? 0, "ausência declarada nos vitais sem dados").toBeGreaterThanOrEqual(3);
  });

  test("modo TV: entra, sai com Escape e tolera fullscreen recusado", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await mockAuxiliaryApis(page);
    await mockQuietExchangeSockets(page);
    await mockDeterministicSnapshots(page);
    await page.routeWebSocket(/forceOrder/, () => undefined);
    await openHome(page, { level: "operator" });

    const toggle = page.locator("[data-testid=tv-toggle]");
    const header = page.locator("header.cl-site-header");
    const canvas = page.locator(".cl-canvas-card canvas").first();
    const vitals = page.getByTestId("market-vitals-bar");

    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await expect(header).toBeHidden();
    await expect(canvas).toBeVisible();
    await expect(vitals).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await expect(header).toBeVisible();
    await expect(toggle).toBeFocused();

    await page.evaluate(() => {
      Element.prototype.requestFullscreen = () => Promise.reject(new Error("denied"));
    });
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await expect(header).toBeHidden();
    await expect(canvas).toBeVisible();
    await expect(vitals).toBeVisible();
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await expect(header).toBeVisible();
  });

  test("sessão de 10 min sai da TV e suspende consultas até retoma manual", async ({ page }) => {
    await mockAuxiliaryApis(page);
    const sockets = new Set<WebSocketRoute>();
    await page.routeWebSocket(/fstream\.binance\.com|api\.hyperliquid\.xyz/, (socket) => {
      sockets.add(socket);
      socket.onClose(() => { sockets.delete(socket); });
    });
    await mockDeterministicSnapshots(page);
    await page.clock.install();
    await openHome(page, { level: "operator" });
    await expect.poll(() => sockets.size).toBeGreaterThan(0);

    const toggle = page.getByTestId("tv-toggle");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    const clockText = await page.getByTestId("warzone-session-clock").textContent();
    const clockMatch = clockText?.match(/(\d+):(\d{2})/);
    expect(clockMatch, "contagem decrescente visível antes de avançar o relógio").not.toBeNull();
    const secondsLeft = Number(clockMatch![1]) * 60 + Number(clockMatch![2]);
    expect(secondsLeft).toBeGreaterThan(0);
    expect(secondsLeft).toBeLessThanOrEqual(600);
    await page.clock.fastForward((secondsLeft + 1) * 1000);
    await expect(page.getByTestId("warzone-session-paused")).toBeVisible();
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await expect(toggle).toBeDisabled();
    await expect.poll(() => sockets.size).toBe(0);

    const requests: string[] = [];
    const track = (request: { url(): string }) => {
      if (/\/api\/(?:frente\/|wire\b|lq\/)/.test(request.url())) requests.push(request.url());
    };
    page.on("request", track);
    await page.clock.fastForward(11 * 60_000);
    expect(requests).toEqual([]);
    expect(sockets.size).toBe(0);

    const poll = page.waitForRequest("**/api/frente/context");
    await page.getByRole("button", { name: "Retomar actualizações" }).click();
    await poll;
    await expect(toggle).toBeEnabled();
    await expect.poll(() => sockets.size).toBeGreaterThan(0);
    await expect(page.getByTestId("warzone-session-paused")).toBeHidden();
    await page.clock.fastForward(10 * 60_000 + 1000);
    await expect(page.getByTestId("warzone-session-paused")).toBeVisible();
  });

  test("teclado: activos, vistas e leitura acessível do gráfico", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await mockAuxiliaryApis(page);
    await mockQuietExchangeSockets(page);
    await mockDeterministicSnapshots(page);
    await page.routeWebSocket(/forceOrder/, () => undefined);
    await openHome(page, { level: "operator" });

    const mainHeadings = page.locator("main h1");
    await expect(mainHeadings).toHaveCount(1);
    await expect(mainHeadings.first()).toContainText("BTC");

    await page.locator(".cl-asset-pill.is-active").focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.locator(".cl-asset-pill.is-active .cl-asset-sym")).toHaveText(/^ETH$/);
    await page.keyboard.press("Home");
    await expect(page.locator(".cl-asset-pill.is-active .cl-asset-sym")).toHaveText(/^BTC$/);

    const modes = page.locator(".cl-mode-seg button");
    await page.locator(".cl-mode-seg button.is-active").focus();
    await page.keyboard.press("End");
    await expect(modes.nth(4)).toHaveClass(/is-active/);
    await page.keyboard.press("Home");
    await expect(modes.first()).toHaveClass(/is-active/);

    const chart = page.locator(".frontline-wrap [role=img]");
    await chart.focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByTestId("chart-detail")).toHaveText(/\d/);
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("chart-detail")).toHaveText("");
  });


  test("Curva e Perfil mantêm o período e usam só as amostras dessa janela", async ({page}) => {
    await page.setViewportSize({width:1440, height:900});
    await mockAuxiliaryApis(page);
    await mockQuietExchangeSockets(page);
    await mockDeterministicSnapshots(page);
    await page.routeWebSocket(/forceOrder/, () => undefined);
    await page.route("**/api/frente/lqheat?**", route => {
      const now = Math.floor(Date.now()/1000);
      const strips = [1500, 360, 120, 45, 12, 7, 2].map(age => ({
        time: now - age*60, longs: [age,0,0], shorts: [0,0,2*age],
      }));
      return route.fulfill(fulfillJson({heatmap:{
        coin:"ETH", model:"oi-delta", source:"liquidate-fun",
        priceMin:49900, binSize:100, binCount:3, strips,
      }}));
    });
    await openHome(page, {level:"operator"});
    await page.getByRole("tab", {name:/^ETH/}).click();
    const card = page.locator(".frontline-wrap:visible");
    const button = (name:string) => card.getByRole("button", {name, exact:true});
    await button("24H").click();
    await button("Perfil").click();
    await expect(card).toHaveAttribute("data-mode", "profile");
    await expect(button("24H")).toHaveAttribute("aria-pressed", "true");
    for (const [period,count] of [["24H",6],["4H",5],["1H",4],["15M",3],["LIVE",1]] as const) {
      if (period === "1H") {
        await page.setViewportSize({width:390,height:844});
        const zoom = card.getByRole("combobox", { name: "Zoom de preço" });
        await expect(zoom).toBeVisible();
        await zoom.selectOption({label: "±5%"});
        await expect(zoom).toHaveValue("2");
      }
      await button(period).click();
      await expect(card).toHaveAttribute("data-window", period);
      await expect(card.locator("canvas")).toHaveAttribute("data-profile",
        count === 1 ? /^Amostra das / : "Média de " + count + " amostras");
      await button("Curva").click();
      await expect(card).toHaveAttribute("data-mode", "curve");
      await expect(button(period)).toHaveAttribute("aria-pressed", "true");
      if (period === "1H") {
        const zoom = card.getByRole("combobox", { name: "Zoom de preço" });
        await expect(zoom).toHaveValue("2");
        await zoom.selectOption({label: "Auto"});
        await expect(zoom).toHaveValue("0");
      }
      await button("Perfil").click();
    }
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  });

  test("curva LIVE só guarda grelhas novas do activo seleccionado", async ({ page }) => {
    await page.clock.install();
    await page.setViewportSize({ width: 1440, height: 900 });
    await mockAuxiliaryApis(page);
    await mockQuietExchangeSockets(page);
    await page.routeWebSocket(/forceOrder/, () => undefined);
    let btcAt: number | undefined;
    await page.route("**/api/frente/lqsnap?**", (route) => {
      const coin = (new URL(route.request().url()).searchParams.get("coin") ?? "btc").toUpperCase();
      const now = Date.now();
      if (coin === "BTC") btcAt ??= now;
      return route.fulfill(fulfillJson({
        at: coin === "BTC" ? btcAt : now,
        msgs: [{
          t: "snap", c: coin, price: 50_000, cas: { L24: 0, S24: 0, n24: 0 }, liqs: [],
          ...(coin === "BTC" ? { heat: {
            grid: { pTop: 50_100, step: 100, n: 3, unit: 100 },
            live: [20, 40, 30], levels: [],
          } } : {}),
        }],
      }, { date: new Date(now).toUTCString() }));
    });
    await openHome(page, { level: "operator" });
    const card = page.locator(".frontline-wrap:visible");
    const canvas = card.locator("canvas");
    const button = (name: string) => card.getByRole("button", { name, exact: true });
    await button("Curva").click();
    await button("LIVE").click();
    await expect(canvas).toHaveAttribute("data-live-frames", "1");

    const repeated = page.waitForResponse((response) =>
      response.url().includes("/api/frente/lqsnap?coin=btc"));
    await page.clock.fastForward(30_000);
    await repeated;
    await expect(canvas).toHaveAttribute("data-live-frames", "1");
    btcAt = Date.now() + 1;
    await page.clock.fastForward(31_000);
    await expect(canvas).toHaveAttribute("data-live-frames", "2");

    await page.locator(".cl-asset-pill").filter({ hasText: "ETH" }).first().click();
    await expect(page.locator(".cl-asset-pill.is-active")).toContainText("ETH");
    await expect(canvas).toHaveAttribute("data-live-frames", "0");

    await page.locator(".cl-asset-pill").filter({ hasText: "BTC" }).first().click();
    await expect(canvas).toHaveAttribute("data-live-frames", "1");
    await button("15M").click();
    await expect(canvas).toHaveAttribute("data-live-frames", "0");
    await button("LIVE").click();
    await expect(canvas).toHaveAttribute("data-live-frames", "1");
  });

  test("gráfico redimensionado: canvas acompanha DPR e calma não bloqueia leitura", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await mockAuxiliaryApis(page);
    await mockQuietExchangeSockets(page);
    await mockDeterministicSnapshots(page);
    await page.routeWebSocket(/forceOrder/, () => undefined);
    await openHome(page, { level: "operator" });

    const chart = page.locator(".frontline-wrap [role=img]");
    const detail = page.getByTestId("chart-detail");
    await chart.focus();
    await page.keyboard.press("ArrowRight");
    await expect(detail).toHaveText(/\d/);
    const horizontalText = await detail.innerText();
    await page.keyboard.press("ArrowDown");
    await expect(detail).not.toHaveText(horizontalText);
    await expect(detail).toHaveText(/\d/);

    await page.locator(".cl-calm-btn[aria-pressed]").click();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect.poll(
      () => page.evaluate(() => {
        const wrap = document.querySelector(".frontline-wrap [role=img]");
        const canvas = wrap?.querySelector("canvas");
        if (!(wrap instanceof HTMLElement) || !(canvas instanceof HTMLCanvasElement)) return false;
        const wrapWidth = wrap.getBoundingClientRect().width;
        const cssWidth = canvas.getBoundingClientRect().width;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const physicalCssWidth = canvas.width / dpr;
        return Math.abs(cssWidth - wrapWidth) <= 1 && Math.abs(physicalCssWidth - wrapWidth) <= 1;
      }),
      "canvas CSS e físico acompanham o wrapper depois do resize",
    ).toBe(true);

    await chart.focus();
    await page.keyboard.press("Escape");
    await expect(detail).toHaveText("");
    await page.keyboard.press("ArrowRight");
    await expect(detail).toHaveText(/\d/);
    await page.keyboard.press("Escape");
    await expect(detail).toHaveText("");
  });

});


test.describe("Warzone · toque no gráfico", () => {
  test.use({
    hasTouch: true,
    viewport: { width: 390, height: 844 },
  });

  test("telemóvel citizen: um toque lê o gráfico e o mesmo toque fecha", async ({ page }) => {
    await mockAuxiliaryApis(page);
    await mockQuietExchangeSockets(page);
    await mockDeterministicSnapshots(page);
    await page.routeWebSocket(/forceOrder/, () => undefined);
    await openHome(page, { level: "citizen" });

    const wrap = page.locator(".frontline-wrap:visible");
    const chart = wrap.locator(":scope > [role=img]");
    const detail = wrap.getByTestId("chart-detail");
    await expect(chart).toHaveCount(1);
    await chart.tap({ position: { x: 130, y: 210 } });
    await expect(detail).toHaveText(/\d/);
    await chart.tap({ position: { x: 130, y: 210 } });
    await expect(detail).toHaveText("");
  });
});
