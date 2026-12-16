/**
 * Renders real files from the repository as an image for docs/media, in Ribby's design: Markdown
 * as formatted text (headings, paragraphs, tables), anything else as code.
 *   node e2e/capture-evidence.mjs <out.png> <title> <files...>
 * Paths are relative to the repository root.
 */
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const [out, title, ...files] = process.argv.slice(2);
if (!out || !title || !files.length) {
  console.error("usage: node e2e/capture-evidence.mjs <out.png> <title> <files...>");
  process.exit(1);
}
const root = fileURLToPath(new URL("../../", import.meta.url));
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const inline = (s) =>
  esc(s)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>");

function markdown(md) {
  const html = [];
  const lines = md.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (/^\|/.test(l)) {
      const rows = [];
      while (i < lines.length && /^\|/.test(lines[i])) rows.push(lines[i++]);
      i--;
      const cells = (r) =>
        r
          .split("|")
          .slice(1, -1)
          .map((c) => c.trim());
      const [head, , ...body] = rows;
      html.push(
        `<table><tr>${cells(head)
          .map((c) => `<th>${inline(c)}</th>`)
          .join("")}</tr>${body
          .map(
            (r) =>
              `<tr>${cells(r)
                .map((c) => `<td>${inline(c)}</td>`)
                .join("")}</tr>`,
          )
          .join("")}</table>`,
      );
    } else if (/^#{1,3} /.test(l)) {
      const n = l.match(/^#+/)[0].length;
      html.push(`<h${n + 1}>${inline(l.slice(n + 1))}</h${n + 1}>`);
    } else if (l.trim()) html.push(`<p>${inline(l)}</p>`);
  }
  return html.join("\n");
}

// The page is built in memory, so the stylesheet and the mark are inlined rather than linked.
const css = await readFile(root + "docs/media/diagrams/diagram.css", "utf8");
const mark = (await readFile(root + "apps/web/src/assets/ribby-mark-128.png")).toString("base64");
const sections = [];
for (const f of files) {
  const text = await readFile(root + f, "utf8");
  sections.push(
    `<section><div class="path">${esc(f)}</div>${
      f.endsWith(".md") ? `<div class="md">${markdown(text)}</div>` : `<pre>${esc(text)}</pre>`
    }</section>`,
  );
}
const page = `<!doctype html><html><head><meta charset="utf-8"><style>${css.replace(/@font-face\s*\{[^}]*\}/, "")}

  .frame{width:1280px;padding:36px 44px}
  h1{font-size:30px;margin:22px 0 4px}
  .lede{font-size:14px;margin:0 0 22px}
  section{position:relative;border:1px solid var(--line);background:#fff;border-radius:22px;padding:18px 22px;margin-bottom:16px}
  .path{font:12.5px ui-monospace,Consolas,monospace;color:var(--accent-strong);margin-bottom:10px}
  pre{margin:0;font:12.5px/1.55 ui-monospace,Consolas,monospace;color:var(--ink);white-space:pre-wrap}
  .md h2{font-size:22px;margin:4px 0 6px}.md h3{font-size:16px;margin:18px 0 4px}
  .md p{margin:4px 0;font-size:13.5px;color:var(--muted)}
  .md code{font:12px ui-monospace,Consolas,monospace;background:var(--accent-soft);color:var(--accent-strong);padding:1px 5px;border-radius:6px}
  table{border-collapse:collapse;margin:8px 0 4px;font-size:13px}
  th,td{border-bottom:1px solid var(--line);padding:6px 14px 6px 0;text-align:left}
  th{color:var(--subtle);font-weight:500}
</style></head><body><div class="frame"><div class="glow"></div>
<div class="top"><div class="brand"><img src="data:image/png;base64,${mark}" alt="">Ribby</div><div class="tag">Evidence</div></div>
<h1>${esc(title)}</h1><p class="lede">Rendered from the repository files below on ${new Date().toISOString().slice(0, 10)}.</p>
${sections.join("\n")}</div></body></html>`;

const browser = await chromium.launch({ channel: "msedge" });
const p = await browser.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
await p.setContent(page, { waitUntil: "load" });
await p.evaluate(() => document.fonts.ready);
await p.locator(".frame").screenshot({ path: out });
await browser.close();
console.log("saved", out);
