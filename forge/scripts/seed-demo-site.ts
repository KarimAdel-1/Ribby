/**
 * Seeds an Atlassian developer site with the Ribby demo: a Confluence role page, the hiring team's
 * recent work (Jira work items and Confluence pages, the "team context"), and candidate work items
 * with their CVs attached and linked to the role. Everything is fictional (Northwind, example.com).
 *
 * Run once per demo site, with your own Atlassian API token in the environment (never commit it):
 *
 *   ATLASSIAN_SITE=https://your-site.atlassian.net \
 *   ATLASSIAN_EMAIL=you@example.com ATLASSIAN_API_TOKEN=... \
 *   HIRING_PROJECT=HIRE TEAM_PROJECT=WEB CONFLUENCE_SPACE=PEOPLE \
 *   node forge/scripts/seed-demo-site.ts
 *
 * The projects and the space must exist. Re-running skips what is already there.
 */
import {
  SEED_CANDIDATES,
  SEED_ROLES,
  type SeedCandidate,
} from "../../apps/web/scripts/seed-data/roles-candidates.ts";

const env = (k: string) => {
  const v = process.env[k];
  if (!v) throw new Error(`Set ${k} (see the comment at the top of this file).`);
  return v;
};
const SITE = env("ATLASSIAN_SITE").replace(/\/$/, "");
const AUTH =
  "Basic " +
  Buffer.from(`${env("ATLASSIAN_EMAIL")}:${env("ATLASSIAN_API_TOKEN")}`).toString("base64");
const HIRING = env("HIRING_PROJECT");
const TEAM = env("TEAM_PROJECT");
const SPACE = env("CONFLUENCE_SPACE");
const ROLE_KEY = process.env.ROLE_KEY ?? "frontend";

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(SITE + path, {
    ...init,
    headers: {
      authorization: AUTH,
      accept: "application/json",
      ...(init.body && !(init.body instanceof FormData)
        ? { "content-type": "application/json" }
        : {}),
      ...init.headers,
    },
  });
  const text = await res.text();
  if (!res.ok)
    throw new Error(`${init.method ?? "GET"} ${path} → ${res.status}: ${text.slice(0, 300)}`);
  return (text ? JSON.parse(text) : undefined) as T;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const para = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });

// ── The demo content ────────────────────────────────────────────────────────────────────────

const role = SEED_ROLES.find((r) => r.key === ROLE_KEY)!;
const candidates = SEED_CANDIDATES.filter((c) => c.roleKey === ROLE_KEY);

/** What the hiring team is really working on: this is what makes Ribby's questions specific. */
const TEAM_WORK: { type: "Epic" | "Task"; summary: string; description: string }[] = [
  {
    type: "Epic",
    summary: "Move appointment booking to the Next.js App Router",
    description:
      "Server components for the booking flow; keep the old pages router for account settings until Q2. Owner: Patient web.",
  },
  {
    type: "Task",
    summary: "Date picker: screen-reader focus order skips the month grid (WCAG 2.4.3)",
    description:
      "Reported by the accessibility audit. Focus jumps from the month heading to the confirm button. Needs a roving tabindex.",
  },
  {
    type: "Task",
    summary: "Cut LCP on the booking page below 2.5 s on mid-range Android",
    description:
      "Currently 4.1 s p75. Candidates: stream the provider list, defer the map bundle, preload the hero font.",
  },
  {
    type: "Task",
    summary: "Design system: tokenise colours for dark mode",
    description:
      "Replace hard-coded hex values in 140 components with semantic tokens; add a contrast check to CI.",
  },
  {
    type: "Task",
    summary: "Add Playwright visual regression tests for the booking flow",
    description: "Flaky screenshot diffs on fonts; pin the font loading and run on one CI image.",
  },
  {
    type: "Task",
    summary: "GraphQL: batch provider availability queries (N+1 on the search page)",
    description:
      "Search page sends one availability query per provider. Introduce a DataLoader on the BFF.",
  },
  {
    type: "Task",
    summary: "Mentoring: pair the two junior engineers on the booking migration",
    description: "Weekly pairing and review rotation; the new senior engineer will lead it.",
  },
];

const TEAM_PAGES = [
  {
    title: "ADR-014: Booking moves to the App Router",
    body: "<h2>Decision</h2><p>Booking moves to the Next.js App Router with React Server Components. Client components only for the date picker and the payment step.</p><h2>Why</h2><ul><li>LCP on the booking page is 4.1 s at p75; streaming the provider list should cut it below 2.5 s.</li><li>Server-side data fetching removes the N+1 availability calls.</li></ul><h2>Risks</h2><ul><li>Two routers in one app until Q2.</li><li>Accessibility regressions in the date picker during the move.</li></ul>",
  },
  {
    title: "Patient web: accessibility playbook",
    body: "<p>We target WCAG 2.2 AA. Every component in the design system ships with keyboard support, visible focus and screen-reader labels.</p><h2>Open issues</h2><ul><li>Date picker focus order (2.4.3).</li><li>Colour contrast in dark mode (1.4.3) once tokens land.</li></ul>",
  },
];

function rolePageBody() {
  const must = role.requirements.slice(0, role.must);
  const nice = role.requirements.slice(role.must);
  return (
    `<p>${esc(role.description)}</p>` +
    `<p><strong>Team:</strong> Patient web (${esc(TEAM)}) · <strong>Seniority:</strong> ${esc(role.seniority)} · <strong>Location:</strong> ${esc(role.locationType)} · <strong>Salary:</strong> ${esc(role.salaryRange)}</p>` +
    `<h2>Requirements</h2><h3>Must have</h3><ul>${must.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>` +
    `<h3>Nice to have</h3><ul>${nice.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>` +
    `<h2>What we assess</h2><ul>${role.competencies.map(([n, w]) => `<li>${esc(n)} (weight ${w})</li>`).join("")}</ul>` +
    `<h2>What you'll work on</h2><p>The booking migration to the App Router, the design system's accessibility, and performance on mid-range phones. See ADR-014.</p>`
  );
}

// ── A tiny PDF writer, so CVs are real attachments without extra dependencies ───────────────

function pdf(lines: string[]): Buffer {
  const text = (s: string) =>
    s
      .normalize("NFKD")
      .replace(/[^\x20-\x7e]/g, "")
      .replace(/([()\\])/g, "\\$1");
  const wrapped = lines.flatMap((l) => {
    const out: string[] = [];
    let cur = "";
    for (const w of l.split(" ")) {
      if ((cur + " " + w).trim().length > 90) {
        out.push(cur);
        cur = w;
      } else cur = (cur + " " + w).trim();
    }
    out.push(cur);
    return out;
  });
  const content = `BT /F1 10 Tf 50 800 Td 14 TL ${wrapped
    .slice(0, 54)
    .map((l) => `(${text(l)}) '`)
    .join(" ")} ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((o, i) => {
    offsets.push(Buffer.byteLength(out));
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

function cvLines(c: SeedCandidate): string[] {
  return [
    c.fullName,
    `${c.headline} · ${c.location} · ${c.email}`,
    "(Fictional candidate, generated for the Ribby demo.)",
    "",
    "Summary",
    c.summary,
    "",
    "Experience",
    ...c.experience.flatMap((e) => [
      `${e.title}, ${e.company} (${e.start} to ${e.end})`,
      ...e.points.map((p) => `- ${p}`),
      "",
    ]),
    "Skills",
    c.skills.join(", "),
  ];
}

// ── Steps ───────────────────────────────────────────────────────────────────────────────────

async function confluencePage(spaceId: string, title: string, body: string, parentId?: string) {
  const found = await api<{ results: { id: string }[] }>(
    `/wiki/api/v2/pages?title=${encodeURIComponent(title)}&space-id=${spaceId}`,
  );
  if (found.results[0]) return found.results[0].id;
  const page = await api<{ id: string }>("/wiki/api/v2/pages", {
    method: "POST",
    body: JSON.stringify({
      spaceId,
      status: "current",
      title,
      ...(parentId ? { parentId } : {}),
      body: { representation: "storage", value: body },
    }),
  });
  return page.id;
}

async function issueTypes(project: string) {
  const res = await api<{
    issueTypes?: { id: string; name: string; subtask: boolean }[];
    values?: { id: string; name: string; subtask: boolean }[];
  }>(`/rest/api/3/issue/createmeta/${project}/issuetypes`);
  return (res.issueTypes ?? res.values ?? []).filter((t) => !t.subtask);
}

async function existing(project: string, summary: string) {
  const res = await api<{ issues: { id: string; key: string }[] }>("/rest/api/3/search/jql", {
    method: "POST",
    body: JSON.stringify({
      jql: `project = "${project}" AND summary ~ "\\"${summary.replace(/["\\]/g, " ")}\\""`,
      fields: ["summary"],
      maxResults: 1,
    }),
  });
  return res.issues[0];
}

async function createIssue(
  project: string,
  typeId: string,
  summary: string,
  description: string[],
) {
  const found = await existing(project, summary);
  if (found) return { ...found, created: false };
  const res = await api<{ id: string; key: string }>("/rest/api/3/issue", {
    method: "POST",
    body: JSON.stringify({
      fields: {
        project: { key: project },
        issuetype: { id: typeId },
        summary,
        description: { type: "doc", version: 1, content: description.map(para) },
      },
    }),
  });
  return { ...res, created: true };
}

async function main() {
  console.log(
    `Seeding ${SITE}: role "${role.title}", ${candidates.length} candidates, ${TEAM_WORK.length} team work items.`,
  );

  const space = await api<{ results: { id: string }[] }>(
    `/wiki/api/v2/spaces?keys=${encodeURIComponent(SPACE)}`,
  );
  const spaceId = space.results[0]?.id;
  if (!spaceId) throw new Error(`Confluence space ${SPACE} not found.`);
  const rolePageId = await confluencePage(spaceId, `${role.title}, Patient web`, rolePageBody());
  for (const p of TEAM_PAGES) await confluencePage(spaceId, p.title, p.body);
  console.log(
    `Confluence: role page ${rolePageId} and ${TEAM_PAGES.length} team pages in ${SPACE}.`,
  );

  const teamTypes = await issueTypes(TEAM);
  const pick = (name: string) =>
    (teamTypes.find((t) => t.name === name) ??
      teamTypes.find((t) => t.name === "Task") ??
      teamTypes[0])!.id;
  for (const w of TEAM_WORK) await createIssue(TEAM, pick(w.type), w.summary, [w.description]);
  console.log(`Jira: team work in ${TEAM}.`);

  const hiringTypes = await issueTypes(HIRING);
  const candidateType = (hiringTypes.find((t) => /candidate/i.test(t.name)) ??
    hiringTypes.find((t) => t.name === "Task") ??
    hiringTypes[0])!.id;
  for (const c of candidates) {
    const issue = await createIssue(HIRING, candidateType, c.fullName, [
      `${c.headline} · ${c.location}`,
      `Email: ${c.email} · Source: ${c.source} · ${c.availability}`,
      c.summary,
      "Fictional candidate for the Ribby demo.",
    ]);
    if (issue.created) {
      const form = new FormData();
      form.append(
        "file",
        new Blob([new Uint8Array(pdf(cvLines(c)))], { type: "application/pdf" }),
        `${c.fullName.replace(/\s+/g, "_")}_CV.pdf`,
      );
      await api(`/rest/api/3/issue/${issue.key}/attachments`, {
        method: "POST",
        body: form,
        headers: { "X-Atlassian-Token": "no-check" },
      });
    }
    await api(`/rest/api/3/issue/${issue.key}/properties/ribby-role`, {
      method: "PUT",
      body: JSON.stringify({ pageId: rolePageId }),
    });
    console.log(
      `  ${issue.key} ${c.fullName}${issue.created ? " (new, CV attached)" : " (already there)"}`,
    );
  }

  console.log(
    `\nNext: in Confluence open "${role.title}, Patient web" → ••• → Use as Ribby role, choose ${TEAM} and ${SPACE}.` +
      `\nThen open a candidate in ${HIRING} and the Ribby panel fills in.`,
  );
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
