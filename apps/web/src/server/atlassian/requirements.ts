/**
 * Requirements from a Confluence job page (docs/codegeist/forge-bridge-api.md, `POST /roles/sync`).
 *
 * Forge sends the page as plain text. This parser is deterministic on purpose: a person wrote
 * the requirements, so we copy them rather than have a model reword them. It reads the lines
 * under headings such as "Requirements", "Must have" or "Nice to have" (bulleted or not, since
 * the storage-format conversion can drop list markers) and one-line forms such as
 * "Must have: Go". When it finds nothing, the role keeps its description and the rubric drafter
 * works from that instead (the caller decides).
 */

export type ParsedRequirement = { text: string; priority: "must" | "nice" };

/** Same limits as ReplaceRequirementsInput (60 items, 300 characters each). */
export const MAX_REQUIREMENTS = 60;
const MAX_TEXT = 300;

type Section = "must" | "nice" | null;

const MUST_HEADING =
  /^(?:key\s+|minimum\s+|basic\s+|essential\s+|core\s+)?(?:requirements?|must[\s-]?haves?|essentials?|required(?:\s+(?:skills|experience|qualifications))?|qualifications|what\s+you(?:'|’)?ll\s+need|what\s+we(?:'|’)?re\s+looking\s+for|you\s+(?:have|bring)|skills(?:\s+and\s+experience)?)$/i;
const NICE_HEADING =
  /^(?:nice[\s-]?to[\s-]?haves?|good[\s-]?to[\s-]?haves?|bonus(?:\s+points)?|preferred(?:\s+(?:skills|qualifications|experience))?|desirable|desired|pluses|plus|extra\s+credit|optional)$/i;
/** Headings that end a requirements section (everything else on a job page). */
const OTHER_HEADING =
  /^(?:about(?:\s+(?:the\s+)?(?:role|team|us|company|job))?|the\s+role|role|overview|summary|description|responsibilities|key\s+responsibilities|what\s+you(?:'|’)?ll\s+do|your\s+(?:role|day|impact)|day\s+to\s+day|benefits|perks|what\s+we\s+offer|we\s+offer|compensation|salary|location|how\s+to\s+apply|interview\s+process|hiring\s+process|process|team|our\s+team|the\s+team|why\s+join(?:\s+us)?|contact|notes?)$/i;

const BULLET = /^\s*(?:[-*+•·◦▪‣–—]|\d{1,2}[.)]|[a-z][.)]|\[\s?[xX]?\s?\])\s+/;
const INLINE =
  /^(must[\s-]?haves?|required|requirements?|nice[\s-]?to[\s-]?haves?|bonus|preferred|optional)\s*[:\-–—]\s*(.+)$/i;
const NICE_MARKER =
  /\s*[([]\s*(?:nice[\s-]?to[\s-]?have|optional|bonus|preferred|a\s+plus)\s*[)\]]\s*$/i;
const NICE_SUFFIX = /[,;]?\s*(?:is\s+)?(?:a\s+plus|nice\s+to\s+have|a\s+bonus)\.?$/i;

/** A heading candidate: "## Requirements", "Requirements:", "MUST HAVE" (marks and colon removed). */
function headingText(line: string): string | null {
  const stripped = line
    .replace(/^#{1,6}\s*/, "")
    .replace(/^\*\*(.+)\*\*$/, "$1")
    .replace(/[:：]\s*$/, "")
    .trim();
  if (!stripped || stripped.length > 60) return null;
  return stripped;
}

function sectionOf(line: string): Section | "other" | undefined {
  const explicitHeading = /^#{1,6}(?:\s|$)/.test(line);
  const h = headingText(line);
  if (!h) return explicitHeading ? "other" : undefined;
  if (MUST_HEADING.test(h)) return "must";
  if (NICE_HEADING.test(h)) return "nice";
  if (explicitHeading || OTHER_HEADING.test(h)) return "other";
  // An unknown line ending with a colon ("What makes you stand out:") still ends the section.
  if (/[:：]\s*$/.test(line) && !BULLET.test(line)) return "other";
  return undefined;
}

function clean(text: string): string {
  let t = text.replace(/\s+/g, " ").trim();
  t = t.replace(/[;,]$/, "").trim();
  if (t.length > MAX_TEXT) {
    const cut = t.slice(0, MAX_TEXT - 1);
    const at = cut.lastIndexOf(" ");
    t = `${(at > MAX_TEXT / 2 ? cut.slice(0, at) : cut).trim()}…`;
  }
  return t;
}

function classify(text: string, section: "must" | "nice"): ParsedRequirement {
  if (NICE_MARKER.test(text))
    return { text: text.replace(NICE_MARKER, "").trim(), priority: "nice" };
  if (section === "must" && NICE_SUFFIX.test(text)) return { text, priority: "nice" };
  return { text, priority: section };
}

export function parseRequirements(bodyText: string): ParsedRequirement[] {
  const out: ParsedRequirement[] = [];
  const seen = new Set<string>();
  const push = (r: ParsedRequirement) => {
    const text = clean(r.text);
    // A one-word fragment or a sentence-long paragraph is rarely a requirement line.
    if (text.length < 2) return;
    const key = text.toLowerCase();
    if (seen.has(key) || out.length >= MAX_REQUIREMENTS) return;
    seen.add(key);
    out.push({ text, priority: r.priority });
  };

  let section: Section = null;
  for (const raw of bodyText.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trim();
    if (!line) continue;

    const inline = INLINE.exec(line.replace(BULLET, ""));
    if (inline) {
      const word = inline[1]!.toLowerCase();
      const priority = /nice|bonus|preferred|optional/.test(word) ? "nice" : "must";
      // "Must have: Go; PostgreSQL" lists several on one line, separated by semicolons.
      for (const part of inline[2]!.split(/\s*[;]\s*/)) push({ text: part, priority });
      continue;
    }

    const next = sectionOf(line);
    if (next !== undefined) {
      section = next === "other" ? null : next;
      continue;
    }
    if (!section) continue;
    const text = line.replace(BULLET, "");
    // Long prose inside a requirements section is an introduction, not a requirement.
    if (!BULLET.test(line) && text.length > MAX_TEXT) continue;
    push(classify(text, section));
  }
  return out;
}
