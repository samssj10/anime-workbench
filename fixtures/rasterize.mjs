// Renders placeholder.svg to a 1024x1024 transparent PNG using Playwright's Chromium.
// Usage: pnpm --filter @workbench/fixtures rasterize
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const SIZE = 1024;
const svgPath = fileURLToPath(new URL("./placeholder.svg", import.meta.url));
const pngPath = fileURLToPath(new URL("./placeholder.png", import.meta.url));

const svg = await readFile(svgPath, "utf8");
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: SIZE, height: SIZE } });
  await page.setContent(
    `<!doctype html><style>html,body{margin:0;background:transparent}svg{display:block}</style>${svg}`,
  );
  const png = await page.screenshot({
    omitBackground: true,
    clip: { x: 0, y: 0, width: SIZE, height: SIZE },
  });
  await writeFile(pngPath, png);
  console.log(`Wrote ${pngPath}`);
} finally {
  await browser.close();
}
