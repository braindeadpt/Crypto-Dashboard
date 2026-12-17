import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import path from "node:path";

const outDir = path.join(process.cwd(), "public", "pwa");
const appDir = path.join(process.cwd(), "src", "app");

const BG = "#0a0e14";
const EDGE = "#273244";
const INK = "#f4f6fb";
const ACCENT = "#88acff";

function symbol() {
  return `
    <path d="M26.55 7.45a13.25 13.25 0 1 0 0 17.1" stroke="${ACCENT}" stroke-width="5"/>
    <path d="M21.2 11.96a6.25 6.25 0 1 0 0 8.08" stroke="${INK}" stroke-width="5"/>
    <path d="M24 16h7" stroke="${INK}" stroke-width="5"/>
  `;
}

function iconSvg({ mode }) {
  if (mode === "any") {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
      <rect width="32" height="32" rx="8" fill="${BG}"/>
      <rect x="1.25" y="1.25" width="29.5" height="29.5" rx="7" stroke="${EDGE}" stroke-width="1.2"/>
      <g transform="translate(4.8 4.8) scale(0.7)">${symbol()}</g>
    </svg>`;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
    <rect width="32" height="32" fill="${BG}"/>
    <g transform="translate(6.72 6.72) scale(0.58)">${symbol()}</g>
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
