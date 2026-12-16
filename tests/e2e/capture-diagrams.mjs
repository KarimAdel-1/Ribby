/**
 * Renders the diagrams in docs/media/diagrams (HTML in Ribby's design) to PNGs in docs/media.
 *   node e2e/capture-diagrams.mjs [outDir] [names...]
 * Needs `pnpm install` (the diagrams use the web app's Geist font).
 */
import { readdir } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";

const src = fileURLToPath(new URL("../../docs/media/diagrams/", import.meta.url));
const [outDir = fileURLToPath(new URL("../../docs/media/", import.meta.url)), ...only] =
  process.argv.slice(2);
const names = only.length
  ? only
  : (await readdir(src)).filter((f) => f.endsWith(".html")).map((f) => f.slice(0, -5));

const browser = await chromium.launch({ channel: "msedge" });
const page = await browser.newPage({
  viewport: { width: 1800, height: 1200 },
  deviceScaleFactor: 2,
});
for (const name of names) {
  await page.goto(pathToFileURL(`${src}${name}.html`).href, { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(() => window.wiresDone === true || !window.drawWires);
  await page.waitForTimeout(300);
  await page.locator(".frame").screenshot({ path: `${outDir}/${name}.png` });
  console.log("saved", `${name}.png`);
}
await browser.close();
