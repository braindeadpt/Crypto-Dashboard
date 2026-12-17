import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import path from "node:path";

const outDir = path.join(process.cwd(), "public", "pwa");
const appDir = path.join(process.cwd(), "src", "app");

const BG = "#080a0d";
const EDGE = "#2d3544";
const CROSS = "#556072";
const INK = "#f1f5f9";
const LIVE = "#10d98e";

function symbol() {
  return `
    <path d="M16 4.2V6.6M16 25.4V27.8M4.2 16H6.6M25.4 16H27.8" stroke="${CROSS}" stroke-width="1.2" stroke-linecap="round"/>
    <path d="M22.2 10.6A8.2 8.2 0 1 0 22.2 21.4" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/>
    <circle cx="16.4" cy="16" r="2.75" fill="${LIVE}"/>
    <path d="M20.2 16H23.6" stroke="${LIVE}" stroke-width="1.6" stroke-linecap="round" opacity="0.8"/>
  `;
}

function iconSvg({ mode }) {
  if (mode === "any") {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
      <rect width="32" height="32" rx="8" fill="${BG}"/>
      <rect x="1.25" y="1.25" width="29.5" height="29.5" rx="7" stroke="${EDGE}" stroke-width="1.2"/>
      ${symbol()}
    </svg>`;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
    <rect width="32" height="32" fill="${BG}"/>
    <g transform="translate(3.2 3.2) scale(0.8)">${symbol()}</g>
  </svg>`;
}

async function render(browser, { file, size, mode, transparent = false }) {
  const page = await browser.newPage({
    viewport: { width: size, height: size },
    deviceScaleFactor: 1,
  });
  await page.setContent(`<!doctype html><html><head><style>
    html,body{margin:0;width:${size}px;height:${size}px;background:${transparent ? "transparent" : BG};overflow:hidden}
    svg{display:block;width:${size}px;height:${size}px}
  </style></head><body>${iconSvg({ mode })}</body></html>`);
  await page.locator("svg").screenshot({ path: file, omitBackground: transparent });
  await page.close();
  console.log(`${path.relative(process.cwd(), file)} ${size}x${size}`);
}

await mkdir(outDir, { recursive: true });
const browser = await chromium.launch();
try {
  await render(browser, {
    file: path.join(outDir, "icon-192.png"),
    size: 192,
    mode: "any",
    transparent: true,
  });
  await render(browser, {
    file: path.join(outDir, "icon-512.png"),
    size: 512,
    mode: "any",
    transparent: true,
  });
  await render(browser, {
    file: path.join(outDir, "icon-maskable-192.png"),
    size: 192,
    mode: "maskable",
  });
  await render(browser, {
    file: path.join(outDir, "icon-maskable-512.png"),
    size: 512,
    mode: "maskable",
  });
  await render(browser, {
    file: path.join(appDir, "apple-icon.png"),
    size: 180,
    mode: "maskable",
  });
} finally {
  await browser.close();
}
