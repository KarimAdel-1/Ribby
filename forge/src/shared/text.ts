/**
 * Pure text helpers (unit-tested in test/text.test.ts): Confluence storage format to plain text
 * that keeps headings and bullets (Ribby's requirement parser reads them), Markdown to storage
 * format for published reports, and Jira's document format to text.
 */

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  rsquo: "’",
  lsquo: "‘",
  rdquo: "”",
  ldquo: "“",
  hellip: "…",
};

export function decodeEntities(s: string): string {
  return s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code =
        e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

export function escapeXml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Confluence storage format (XHTML) to text: "# Heading", "- bullet", blank lines between blocks. */
export function storageToText(storage: string): string {
  let s = storage;
  // Macros (including this app's own) carry no role text.
  s = s.replace(/<ac:structured-macro[\s\S]*?<\/ac:structured-macro>/gi, "\n");
  s = s.replace(/<ac:adf-extension[\s\S]*?<\/ac:adf-extension>/gi, "\n");
  s = s.replace(
    /<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi,
    (_, n: string, t: string) => `\n\n${"#".repeat(Number(n))} ${t}\n\n`,
  );
  s = s.replace(/<li[^>]*>/gi, "\n- ");
  s = s.replace(/<\/li>/gi, "");
  s = s.replace(/<br\s*\/?>/gi, "\n");
  s = s.replace(/<\/(p|div|tr|ul|ol|table|blockquote)>/gi, "\n\n");
  s = s.replace(/<\/t[dh]>/gi, " | ");
  s = s.replace(/<[^>]+>/g, "");
  s = decodeEntities(s);
  return (
    s
      .split("\n")
      .map((l) => l.replace(/[ \t]+/g, " ").trim())
      .join("\n")
      // A list item whose text sat in its own paragraph: "- \n\ntext" → "- text".
      .replace(/^- *\n+(?=\S)/gm, "- ")
      // Confluence wraps list items in paragraphs; keep a list's items on consecutive lines.
      .replace(/^(- .*)\n{2,}(?=- )/gm, "$1\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim()
  );
}

function inline(md: string): string {
  let s = escapeXml(md);
  s = s.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/(^|[^*])\*(?!\s)(.+?)\*(?!\*)/g, "$1<em>$2</em>");
  s = s.replace(/`([^`]+)`/g, "<code>$1</code>");
  s = s.replace(
    /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
    (_, t: string, u: string) => `<a href="${u}">${t}</a>`,
  );
  return s;
}

/** The small Markdown subset Ribby's reports use (headings, lists, quotes, tables, paragraphs). */
export function markdownToStorage(md: string): string {
  const lines = md.replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];
  let list: "ul" | "ol" | null = null;
  let para: string[] = [];
  let table: string[][] | null = null;

  const flushPara = () => {
    if (para.length) out.push(`<p>${inline(para.join(" "))}</p>`);
    para = [];
  };
  const flushList = () => {
    if (list) out.push(`</${list}>`);
    list = null;
  };
  const flushTable = () => {
    if (!table) return;
    const [head, ...rows] = table;
    const cells = (r: string[], tag: "th" | "td") =>
      r.map((c) => `<${tag}>${inline(c)}</${tag}>`).join("");
    out.push(
      `<table><tbody><tr>${cells(head!, "th")}</tr>${rows.map((r) => `<tr>${cells(r, "td")}</tr>`).join("")}</tbody></table>`,
    );
    table = null;
  };
  const flushAll = () => {
    flushPara();
    flushList();
    flushTable();
  };

  for (const raw of lines) {
    const line = raw.trimEnd();
    const h = /^(#{1,6})\s+(.*)$/.exec(line);
    const ul = /^\s*[-*]\s+(.*)$/.exec(line);
    const ol = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    const quote = /^>\s?(.*)$/.exec(line);
    const row = /^\|(.+)\|$/.exec(line.trim());

    if (row) {
      flushPara();
      flushList();
      const cells = row[1]!.split("|").map((c) => c.trim());
      if (cells.every((c) => /^:?-{2,}:?$/.test(c))) continue; // the header separator
      (table ??= []).push(cells);
      continue;
    }
    flushTable();
    if (h) {
      flushAll();
      out.push(`<h${h[1]!.length}>${inline(h[2]!)}</h${h[1]!.length}>`);
    } else if (ul || ol) {
      flushPara();
      const kind = ul ? "ul" : "ol";
      if (list !== kind) {
        flushList();
        out.push(`<${kind}>`);
        list = kind;
      }
      out.push(`<li>${inline((ul ?? ol)![1]!)}</li>`);
    } else if (quote) {
      flushAll();
      out.push(`<blockquote><p>${inline(quote[1]!)}</p></blockquote>`);
    } else if (line.trim() === "") {
      flushPara();
      flushList();
    } else {
      flushList();
      para.push(line.trim());
    }
  }
  flushAll();
  return out.join("");
}

type AdfNode = {
  type?: string;
  text?: string;
  content?: AdfNode[];
  attrs?: Record<string, unknown>;
};

/** Jira's Atlassian Document Format to plain text. */
export function adfToText(node: unknown): string {
  const walk = (n: AdfNode): string => {
    if (!n || typeof n !== "object") return "";
    if (n.type === "text") return n.text ?? "";
    if (n.type === "hardBreak") return "\n";
    if (n.type === "mention") return String(n.attrs?.text ?? "");
    const inner = (n.content ?? []).map(walk).join("");
    switch (n.type) {
      case "paragraph":
      case "heading":
      case "blockquote":
      case "codeBlock":
        return inner + "\n\n";
      case "listItem":
        return "- " + inner.trim() + "\n";
      case "bulletList":
      case "orderedList":
        return inner + "\n";
      default:
        return inner;
    }
  };
  return walk(node as AdfNode)
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function clip(s: string, max: number): string {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length <= max ? t : t.slice(0, max - 1).trimEnd() + "…";
}

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
export function findEmail(text: string): string | undefined {
  return EMAIL.exec(text)?.[0];
}

/** "HIRE-12, hire-15  HIRE-15" → ["HIRE-12", "HIRE-15"]. */
export function parseIssueKeys(input: string): string[] {
  const keys = (input.match(/[A-Za-z][A-Za-z0-9_]*-\d+/g) ?? []).map((k) => k.toUpperCase());
  return [...new Set(keys)];
}

/** The CV among a work item's attachments: the newest PDF or Word file, preferring names with "cv"/"resume". */
export function pickCv<
  T extends { filename: string; mimeType: string; created: string; size: number },
>(attachments: T[], maxBytes = 10_000_000): T | undefined {
  const ok = attachments.filter(
    (a) =>
      a.size <= maxBytes &&
      (/pdf|msword|officedocument\.wordprocessingml/.test(a.mimeType) ||
        /\.(pdf|docx?)$/i.test(a.filename)),
  );
  const named = ok.filter((a) => /(cv|resume|résumé|curriculum)/i.test(a.filename));
  const pool = named.length ? named : ok;
  return pool.sort((a, b) => b.created.localeCompare(a.created))[0];
}

/**
 * The Confluence title of a published interview report: who, which work item and when, in words a
 * hiring team reads. Confluence titles are unique per space, so a later report for the same
 * candidate on the same day gets " (2)", " (3)"…
 */
export function reportTitle(name: string, key: string, date: Date, attempt = 1): string {
  const day = date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
  const base = `Interview report · ${name.replace(/\s+/g, " ").trim()} · ${key} · ${day}`;
  return attempt > 1 ? `${base} (${attempt})` : base;
}
