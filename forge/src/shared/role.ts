import type { RoleView } from "./types";
import { escapeXml } from "./text";

/**
 * Reads a role page (Confluence text from `storageToText`) into requirements and a first rubric.
 * Deterministic: the Forge LLM only refines this draft, it never decides what the role requires.
 */
type Requirement = RoleView["role"]["requirements"][number];
type Competency = { name: string; weight: number; description: string };

const NICE = /nice|prefer|bonus|plus|desirable|optional/i;
const MUST =
  /requir|must|qualif|you (will )?(have|bring)|what (we|you)|skills|experience|looking for/i;

export function parseRequirements(bodyText: string): Requirement[] {
  const out: Requirement[] = [];
  let heading = "";
  for (const raw of bodyText.split("\n")) {
    const line = raw.trim();
    const h = /^#{1,6}\s+(.*)$/.exec(line);
    if (h) {
      heading = h[1] ?? "";
      continue;
    }
    const b = /^[-*]\s+(.*)$/.exec(line);
    if (!b?.[1]) continue;
    const text = b[1].replace(/\s+/g, " ").trim();
    if (text.length < 3) continue;
    if (NICE.test(heading)) out.push({ text, priority: "nice" });
    else if (MUST.test(heading) || !heading) out.push({ text, priority: "must" });
  }
  // A page with bullets only under unrelated headings (about us, benefits) has no requirements.
  return out.slice(0, 12);
}

export function draftCompetencies(requirements: readonly Requirement[]): Competency[] {
  return requirements.slice(0, 8).map((r) => ({
    name: r.text.length > 80 ? `${r.text.slice(0, 77).trimEnd()}...` : r.text,
    weight: r.priority === "nice" ? 1 : 3,
    description: describeCompetency(r.text),
  }));
}

/**
 * "What good looks like", in the same terms the level proposal uses (example, action, result,
 * limits), so the rubric a person publishes explains exactly how Ribby reads the evidence.
 */
const VERB =
  /^(explain|design|build|lead|own|write|communicate|mentor|run|drive|deliver|debug|operate|collaborate|work|ship|manage|define|review|plan|make|keep|use|apply|create|improve|support|coach|handle)\b/i;

export function describeCompetency(requirement: string): string {
  const topic = requirement.replace(/[.;:\s]+$/, "").trim();
  // Only a leading verb is lower-cased ("Explain how…"); a first word may be a name (Kafka, PostgreSQL).
  const example = VERB.test(topic)
    ? `a specific time they had to ${topic[0]!.toLowerCase()}${topic.slice(1)}`
    : `a specific example of their work on ${topic}`;
  return [
    `Meets: ${example}, with the situation, what they did themselves and the result.`,
    `Exceeds: more than one such example, plus the trade-offs or limits they weighed.`,
    `Partly meets: general statements, no specific example.`,
  ].join("\n");
}

/** Older rubrics stored the requirement itself as the description; show a real descriptor instead. */
export function descriptorFor(name: string, description: string): string {
  const plain = (s: string) =>
    s
      .replace(/\.\.\.$/, "")
      .trim()
      .toLowerCase();
  const legacy =
    !description.trim() ||
    plain(description).startsWith(plain(name)) ||
    plain(name).startsWith(plain(description));
  return legacy ? describeCompetency(description.trim() || name) : description;
}

/** A job written in Ribby. Ribby keeps it as a Confluence page, so the team can read and edit it. */
export type JobDraft = {
  title: string;
  description: string;
  requirements: { text: string; priority: "must" | "nice" }[];
  details?: { seniority?: string; location?: string; employment?: string; salary?: string };
};

/** The job page's body (Confluence storage), under the headings `parseRequirements` reads. */
export function jobPageStorage(job: JobDraft): string {
  const d = job.details ?? {};
  const facts = [
    ["Seniority", d.seniority],
    ["Work location", d.location],
    ["Employment type", d.employment],
    ["Salary range", d.salary],
  ].filter(([, v]) => v?.trim()) as [string, string][];
  const list = (items: string[]) =>
    `<ul>${items.map((t) => `<li><p>${escapeXml(t.trim())}</p></li>`).join("")}</ul>`;
  const must = job.requirements.filter((r) => r.priority === "must" && r.text.trim());
  const nice = job.requirements.filter((r) => r.priority === "nice" && r.text.trim());
  return [
    facts.length
      ? `<p>${facts.map(([k, v]) => `<strong>${k}:</strong> ${escapeXml(v.trim())}`).join(" · ")}</p>`
      : "",
    job.description.trim()
      ? `<h2>About the role</h2>${job.description
          .trim()
          .split(/\n{2,}/)
          .map((p) => `<p>${escapeXml(p.trim()).replace(/\n/g, "<br/>")}</p>`)
          .join("")}`
      : "",
    must.length ? `<h2>Requirements</h2>${list(must.map((r) => r.text))}` : "",
    nice.length ? `<h2>Nice to have</h2>${list(nice.map((r) => r.text))}` : "",
  ].join("");
}

const reqList = (items: string[]) =>
  `<ul>${items.map((t) => `<li><p>${escapeXml(t.trim())}</p></li>`).join("")}</ul>`;

/** The Requirements and Nice to have sections, as Ribby writes them. */
export function requirementSections(requirements: JobDraft["requirements"]): string {
  const must = requirements.filter((r) => r.priority === "must" && r.text.trim());
  const nice = requirements.filter((r) => r.priority === "nice" && r.text.trim());
  return (
    (must.length ? `<h2>Requirements</h2>${reqList(must.map((r) => r.text))}` : "") +
    (nice.length ? `<h2>Nice to have</h2>${reqList(nice.map((r) => r.text))}` : "")
  );
}

/**
 * The page with its requirement sections replaced (the sections `parseRequirements` reads from),
 * leaving everything else (about the role, benefits, the team's own text) as it was.
 */
export function replaceRequirements(storage: string, requirements: JobDraft["requirements"]) {
  const heading = /<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi;
  const marks: { start: number; text: string }[] = [];
  for (let m = heading.exec(storage); m; m = heading.exec(storage))
    marks.push({ start: m.index, text: m[2]!.replace(/<[^>]+>/g, "").trim() });
  const isReq = (t: string) => /requir|must|qualif|nice|prefer|bonus|desirable/i.test(t);
  const keep: string[] = [];
  let insertAt = -1;
  let cursor = 0;
  for (const [i, h] of marks.entries()) {
    const end = marks[i + 1]?.start ?? storage.length;
    if (!isReq(h.text)) continue;
    keep.push(storage.slice(cursor, h.start));
    if (insertAt < 0) insertAt = keep.join("").length;
    cursor = end;
  }
  keep.push(storage.slice(cursor));
  const rest = keep.join("");
  const sections = requirementSections(requirements);
  return insertAt < 0 ? rest + sections : rest.slice(0, insertAt) + sections + rest.slice(insertAt);
}
