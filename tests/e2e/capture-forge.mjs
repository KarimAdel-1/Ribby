/**
 * Ribby for Jira and Confluence (Forge Custom UI) screenshots, from the UI preview on the mock
 * bridge, at 1440 px and 390 px. Start the preview first, from forge/ui:
 *   npx vite --mode preview --port 5181 --host 127.0.0.1
 *   node e2e/capture-forge.mjs <outDir> [baseUrl]
 */
import { mkdir } from "node:fs/promises";
import { chromium } from "@playwright/test";

const [outDir = "./visual-out/forge", base = "http://127.0.0.1:5181/"] = process.argv.slice(2);
await mkdir(outDir, { recursive: true });

const browser = await chromium.launch({ channel: "msedge" });
async function shot(contextOptions, file, query, clip) {
  const context = await browser.newContext(contextOptions);
  const page = await context.newPage();
  await page.goto(`${base}?${new URLSearchParams(query)}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(2200);
  await page.screenshot({ path: `${outDir}/${file}.png`, clip });
  await context.close();
}

const desk = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 };
const phone = {
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
};
const app = { module: "jira:globalPage" };
await shot(desk, "jira-dashboard", { ...app, path: "/" });
await shot(desk, "jira-candidates", { ...app, path: "/candidates" });
await shot(desk, "jira-candidate", { ...app, path: "/candidates/HIRE-1" });
await shot(desk, "jira-interviews", { ...app, path: "/interviews" });
await shot(desk, "jira-roles", { ...app, path: "/roles" });
await shot(desk, "jira-reports", { ...app, path: "/reports" });
// The issue panel is short: keep only the panel, not the empty frame under it.
await shot(
  desk,
  "jira-issue-panel",
  { module: "jira:issuePanel" },
  {
    x: 0,
    y: 0,
    width: 1440,
    height: 232,
  },
);
await shot(desk, "confluence-role-card", { module: "macro" });
await shot(phone, "jira-phone-dashboard", { ...app, path: "/" });
await shot(phone, "jira-phone-candidate", { ...app, path: "/candidates/HIRE-1" });

await browser.close();
console.log("saved to", outDir);
