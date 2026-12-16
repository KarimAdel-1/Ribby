/**
 * Mapping Ribby's internal states to the brief's vocabulary (docs/codegeist/forge-bridge-api.md
 * "Brief") and Jira statuses to pipeline stages. Pure functions, unit-tested.
 */

export type WorkStatus = "none" | "queued" | "running" | "ready" | "failed";
export type MatchLevel = "met" | "partial" | "missing" | "unclear";
export type ReportStatus = "none" | "draft" | "approved";

/** Prep and CV-analysis runs already use these five words (PREP_STATUSES); unknown → none. */
export function toWorkStatus(status: string | null | undefined): WorkStatus {
  switch (status) {
    case "queued":
    case "running":
    case "ready":
    case "failed":
      return status;
    default:
      return "none";
  }
}

/**
 * The CV analysis as the brief shows it. A CV that is still being read counts as queued or
 * running work even though no analysis run exists yet (the worker starts one after parsing);
 * a CV that couldn't be read is a failure the recruiter can act on.
 */
export function cvAnalysisStatus(input: {
  analysis: WorkStatus;
  hasCoverage: boolean;
  document: "uploaded" | "extracting" | "extracted" | "extraction_failed" | null;
}): WorkStatus {
  if (input.analysis !== "none") return input.analysis;
  if (input.hasCoverage) return "ready";
  switch (input.document) {
    case "uploaded":
      return "queued";
    case "extracting":
      return "running";
    case "extraction_failed":
      return "failed";
    default:
      return "none";
  }
}

/** Coverage levels (strong | partial | none) as requirement matches; no entry is "unclear". */
export function toMatchLevel(level: string | null | undefined): MatchLevel {
  switch (level) {
    case "strong":
      return "met";
    case "partial":
      return "partial";
    case "none":
      return "missing";
    default:
      return "unclear";
  }
}

/** Report states: anything a person hasn't approved yet is a draft. */
export function toReportStatus(
  latest: "draft" | "needs_review" | "approved" | null | undefined,
  anyApproved = false,
): ReportStatus {
  if (latest === "approved" || anyApproved) return "approved";
  if (latest === "draft" || latest === "needs_review") return "draft";
  return "none";
}

/* ------------------------------------------------------------------- Jira status → stage */

export type StageOption = { id: string; key: string; label: string };

const normalise = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/**
 * Common Jira workflow names for the default stages (DEFAULT_STAGES keys). Used only when no
 * stage has the same name, so a workspace's own stage names always win.
 */
const SYNONYMS: Record<string, readonly string[]> = {
  applied: ["to do", "todo", "backlog", "new", "open", "received", "application received"],
  screening: ["screen", "phone screen", "review", "in review", "shortlist"],
  interview: ["in progress", "interviewing", "interviews", "technical interview", "onsite"],
  assessment: ["evaluation", "evaluating", "decision", "debrief"],
  offer: ["offered", "offer extended", "offer sent", "negotiation"],
  hired: ["done", "accepted", "offer accepted", "closed won", "complete", "completed"],
  not_selected: ["rejected", "declined", "not hired", "unsuccessful", "closed lost", "no hire"],
  withdrawn: ["cancelled", "canceled", "withdrew", "candidate withdrew", "abandoned"],
};

function bigrams(s: string): Map<string, number> {
  const out = new Map<string, number>();
  const t = s.replace(/ /g, "");
  for (let i = 0; i < t.length - 1; i++) {
    const g = t.slice(i, i + 2);
    out.set(g, (out.get(g) ?? 0) + 1);
  }
  return out;
}

/** Dice coefficient on character bigrams: 1 for the same word, 0 for nothing in common. */
export function similarity(a: string, b: string): number {
  const x = bigrams(normalise(a));
  const y = bigrams(normalise(b));
  const total =
    [...x.values()].reduce((n, v) => n + v, 0) + [...y.values()].reduce((n, v) => n + v, 0);
  if (total === 0) return normalise(a) === normalise(b) ? 1 : 0;
  let shared = 0;
  for (const [g, n] of x) shared += Math.min(n, y.get(g) ?? 0);
  return (2 * shared) / total;
}

/** Below this, a Jira status is too unlike every stage name to pick one. */
export const STAGE_MATCH_THRESHOLD = 0.5;

/**
 * The pipeline stage for a Jira status: the same name (label or key), else a known synonym of a
 * default stage, else the most similar name above the threshold. Null when nothing is close:
 * the caller reports it rather than guessing, since a person's move must land where they meant.
 */
export function matchStage(statusName: string, stages: StageOption[]): StageOption | null {
  const wanted = normalise(statusName);
  if (!wanted) return null;
  const exact = stages.find(
    (s) => normalise(s.label) === wanted || normalise(s.key.replace(/_/g, " ")) === wanted,
  );
  if (exact) return exact;
  for (const [key, names] of Object.entries(SYNONYMS)) {
    if (!names.includes(wanted)) continue;
    const stage = stages.find((s) => s.key === key);
    if (stage) return stage;
  }
  let best: { stage: StageOption; score: number } | null = null;
  for (const stage of stages) {
    const score = Math.max(similarity(statusName, stage.label), similarity(statusName, stage.key));
    if (!best || score > best.score) best = { stage, score };
  }
  return best && best.score >= STAGE_MATCH_THRESHOLD ? best.stage : null;
}
