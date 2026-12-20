import { randomUUID } from "node:crypto";
import { db, json, now, upsert, type Db } from "./db";
import { schedule } from "./jobs";
import {
  computeScore,
  DEFAULT_COVERAGE_THRESHOLD,
  LEVEL_POINTS,
  type RatingLevel,
} from "../shared/scoring";
import {
  describeCompetency,
  descriptorFor,
  draftCompetencies,
  parseRequirements,
} from "../shared/role";
import type {
  Assessment,
  BankQuestion,
  Brief,
  Comparison,
  Pipeline,
  PipelineRow,
  Report,
  RoleView,
  RubricStatus,
  Status,
  TeamContextItem,
  WorkspaceData,
} from "../shared/types";

/**
 * Ribby's engine, running inside Forge on Forge SQL. It has the same methods the old remote client
 * had, so the resolvers, Rovo actions and Jira trigger keep working unchanged. People decide: this
 * file only stores evidence, computes the deterministic score and records human confirmations.
 */

export class EngineError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
const notFound = (what: string) => new EngineError(404, `${what} not found.`);

type RoleRow = {
  page_id: string;
  title: string;
  url: string;
  body_text: string | null;
  rubric_status: string;
  team_context_at: string | null;
};
type CandidateRow = {
  issue_id: string;
  issue_key: string;
  role_page_id: string;
  name: string;
  url: string;
  stage: string;
  cv_name: string | null;
  cv_text: string | null;
  cv_status: string;
  cv_analysis: string | null;
  plan: string | null;
  plan_status: string;
  plan_context_hash: string | null;
};
type RatingRow = {
  id: string;
  assessment_id: string;
  pos: number;
  competency: string;
  weight: number;
  proposed_level: string | null;
  level: string | null;
  confirmed: number;
  reason: string;
  evidence: string | null;
};
type AssessmentRow = {
  id: string;
  issue_id: string;
  status: string;
  answers: string | null;
  report_status: string;
  report_summary: string;
  report_markdown: string | null;
  report_id: string | null;
};

const POINTS_TO_LEVEL: Record<number, RatingLevel> = {
  25: "below",
  50: "partially_meets",
  75: "meets",
  100: "exceeds",
};
const toLevel = (v: string | null): RatingLevel | null =>
  v && (v in LEVEL_POINTS || v === "not_assessed") ? (v as RatingLevel) : null;
const points = (level: RatingLevel | null) =>
  level && level !== "not_assessed" ? LEVEL_POINTS[level] : null;

// ── Reads ───────────────────────────────────────────────────────────────────────────────────

async function role(pageId: string, d: Db = db()) {
  const [row] = await d.query<RoleRow>("SELECT * FROM roles WHERE page_id = ?", [pageId]);
  if (!row) throw notFound("Role");
  return row;
}
async function candidate(issueId: string, d: Db = db()) {
  const [row] = await d.query<CandidateRow>("SELECT * FROM candidates WHERE issue_id = ?", [
    issueId,
  ]);
  if (!row) throw notFound("Candidate");
  return row;
}
async function latestAssessment(issueId: string, d: Db = db()) {
  const rows = await d.query<AssessmentRow & { created_at: string }>(
    "SELECT * FROM assessments WHERE issue_id = ?",
    [issueId],
  );
  return rows.sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
}
async function ratingsOf(assessmentId: string, d: Db = db()) {
  const rows = await d.query<RatingRow>("SELECT * FROM ratings WHERE assessment_id = ?", [
    assessmentId,
  ]);
  return rows.sort((a, b) => a.pos - b.pos);
}

/** The score from the ratings as they stand. Confirmed means every assessed rating was confirmed. */
export function scoreOf(ratings: readonly RatingRow[]) {
  const result = computeScore({
    ratings: ratings.map((r) => ({ id: r.id, level: toLevel(r.level), weight: r.weight })),
    coverageThreshold: DEFAULT_COVERAGE_THRESHOLD,
  });
  const draft = ratings.some((r) => !r.confirmed && toLevel(r.level) !== null);
  return { ...result, draft };
}

// ── Roles ───────────────────────────────────────────────────────────────────────────────────

async function roleView(pageId: string): Promise<RoleView> {
  const r = await role(pageId);
  const d = db();
  const [reqs, comps, ctx] = await Promise.all([
    d.query<{ body: string; priority: string; pos: number }>(
      "SELECT * FROM requirements WHERE role_page_id = ?",
      [pageId],
    ),
    d.query<{ name: string; weight: number; description: string; pos: number }>(
      "SELECT * FROM competencies WHERE role_page_id = ?",
      [pageId],
    ),
    d.query<{ id: string }>("SELECT id FROM team_context WHERE role_page_id = ?", [pageId]),
  ]);
  const competencies = comps.sort((a, b) => a.pos - b.pos);
  return {
    role: {
      title: r.title,
      url: r.url,
      requirements: reqs
        .sort((a, b) => a.pos - b.pos)
        .map((q) => ({ text: q.body, priority: q.priority })),
      competencies: competencies.map((c) => ({ name: c.name, weight: c.weight })),
    },
    teamContext: { count: ctx.length, updatedAt: r.team_context_at },
    rubric: {
      status: r.rubric_status as RubricStatus,
      competencies: competencies.map((c) => ({
        name: c.name,
        weight: c.weight,
        description: descriptorFor(c.name, c.description),
      })),
    },
  };
}

async function replaceRubric(
  pageId: string,
  requirements: { text: string; priority: string }[],
  competencies: { name: string; weight: number; description: string }[],
) {
  const d = db();
  await d.exec("DELETE FROM requirements WHERE role_page_id = ?", [pageId]);
  await d.exec("DELETE FROM competencies WHERE role_page_id = ?", [pageId]);
  for (const [pos, q] of requirements.entries())
    await d.exec(
      "INSERT INTO requirements (id, role_page_id, pos, body, priority) VALUES (?, ?, ?, ?, ?)",
      [randomUUID(), pageId, pos, q.text.slice(0, 1000), q.priority],
    );
  for (const [pos, c] of competencies.entries())
    await d.exec(
      "INSERT INTO competencies (id, role_page_id, pos, name, weight, description) VALUES (?, ?, ?, ?, ?, ?)",
      [randomUUID(), pageId, pos, c.name.slice(0, 255), c.weight, c.description.slice(0, 2000)],
    );
}

export const engine = {
  install: async (siteUrl: string) => ({ workspaceId: siteUrl, ribbyUrl: "" }),

  async syncRole(input: { pageId: string; title: string; url: string; bodyText: string }) {
    const requirements = parseRequirements(input.bodyText);
    const [existing] = await db().query<RoleRow>("SELECT * FROM roles WHERE page_id = ?", [
      input.pageId,
    ]);
    const unchanged = existing?.body_text === input.bodyText;
    await upsert(
      "roles",
      { page_id: input.pageId },
      {
        title: input.title.slice(0, 255),
        url: input.url.slice(0, 1024),
        body_text: input.bodyText,
        // A rubric a person already published stays published unless the page text changed.
        rubric_status: unchanged && existing ? existing.rubric_status : "draft",
        updated_at: now(),
      },
    );
    // Re-derive the draft rubric only when the page changed, so a published or edited rubric survives.
    if (!unchanged)
      await replaceRubric(input.pageId, requirements, draftCompetencies(requirements));
    return {
      roleId: input.pageId,
      requirementCount: requirements.length,
      rubricStatus: unchanged && existing ? existing.rubric_status : "draft",
    };
  },

  getRole: roleView,

  async setTeamContext(pageId: string, items: TeamContextItem[]) {
    await role(pageId);
    const d = db();
    await d.exec("DELETE FROM team_context WHERE role_page_id = ?", [pageId]);
    for (const it of items.slice(0, 60))
      await d.exec(
        "INSERT INTO team_context (id, role_page_id, kind, title, url, excerpt) VALUES (?, ?, ?, ?, ?, ?)",
        [
          randomUUID(),
          pageId,
          it.kind,
          it.title.slice(0, 500),
          it.url.slice(0, 1024),
          it.excerpt.slice(0, 2000),
        ],
      );
    await d.exec("UPDATE roles SET team_context_at = ? WHERE page_id = ?", [now(), pageId]);
    return { stored: Math.min(items.length, 60) };
  },

  /** A person edits the rubric. It goes back to draft until they publish it again. */
  async saveRubric(
    pageId: string,
    competencies: { name: string; weight: number; description: string }[],
  ) {
    await role(pageId);
    const clean = competencies
      .map((c) => ({
        name: (c.name ?? "").trim().replace(/\s+/g, " ").slice(0, 255),
        weight: Math.round(Number(c.weight)),
        description: (c.description ?? "").trim().slice(0, 2000),
      }))
      .filter((c) => c.name);
    if (!clean.length) throw new EngineError(400, "Keep at least one competency.");
    if (clean.length > 10) throw new EngineError(400, "A rubric holds up to 10 competencies.");
    if (clean.some((c) => !(c.weight >= 1 && c.weight <= 5)))
      throw new EngineError(400, "Give each competency a weight from 1 to 5.");
    if (new Set(clean.map((c) => c.name.toLowerCase())).size !== clean.length)
      throw new EngineError(400, "Two competencies have the same name.");
    const d = db();
    await d.exec("DELETE FROM competencies WHERE role_page_id = ?", [pageId]);
    for (const [pos, c] of clean.entries())
      await d.exec(
        "INSERT INTO competencies (id, role_page_id, pos, name, weight, description) VALUES (?, ?, ?, ?, ?, ?)",
        [randomUUID(), pageId, pos, c.name, c.weight, c.description || describeCompetency(c.name)],
      );
    await d.exec("UPDATE roles SET rubric_status = 'draft', updated_at = ? WHERE page_id = ?", [
      now(),
      pageId,
    ]);
    return roleView(pageId);
  },

  async publishRubric(pageId: string) {
    await role(pageId);
    const comps = await db().query("SELECT id FROM competencies WHERE role_page_id = ?", [pageId]);
    if (!comps.length) throw new EngineError(409, "The role has no competencies to publish yet.");
    await db().exec("UPDATE roles SET rubric_status = 'published' WHERE page_id = ?", [pageId]);
    return { status: "published" };
  },

  // ── Candidates ────────────────────────────────────────────────────────────────────────────

  async syncCandidate(input: {
    issueId: string;
    issueKey: string;
    url: string;
    name: string;
    email?: string;
    rolePageId: string;
    statusName: string;
    cv?: { fileName: string; text: string };
  }) {
    await role(input.rolePageId);
    const [existing] = await db().query<CandidateRow>(
      "SELECT * FROM candidates WHERE issue_id = ?",
      [input.issueId],
    );
    const cvChanged = Boolean(input.cv && input.cv.text !== existing?.cv_text);
    const cvStatus = input.cv
      ? input.cv.text.trim()
        ? "ready"
        : "failed"
      : (existing?.cv_status ?? "none");
    await upsert(
      "candidates",
      { issue_id: input.issueId },
      {
        issue_key: input.issueKey,
        role_page_id: input.rolePageId,
        name: input.name.slice(0, 255),
        email: input.email?.slice(0, 255) ?? null,
        url: input.url.slice(0, 1024),
        stage: input.statusName || "New",
        ...(input.cv ? { cv_name: input.cv.fileName.slice(0, 255), cv_text: input.cv.text } : {}),
        cv_status: cvStatus,
        plan_status: existing?.plan_status ?? "none",
        // A new CV makes the old analysis and plan stale; clear them so nobody trusts them.
        ...(cvChanged ? { cv_analysis: null, plan: null, plan_status: "none" } : {}),
        updated_at: now(),
      },
    );
    return { applicationId: input.issueId, cvStatus };
  },

  async stage(issueId: string, statusName: string) {
    await candidate(issueId);
    await db().exec("UPDATE candidates SET stage = ?, updated_at = ? WHERE issue_id = ?", [
      statusName,
      now(),
      issueId,
    ]);
    return { stage: statusName };
  },

  /** The candidate's work item was deleted in Jira: Ribby forgets them (CV analysis, plan, interviews, ratings). */
  async forgetCandidate(issueId: string) {
    const d = db();
    const assessments = await d.query<{ id: string }>(
      "SELECT id FROM assessments WHERE issue_id = ?",
      [issueId],
    );
    for (const a of assessments)
      await d.exec("DELETE FROM ratings WHERE assessment_id = ?", [a.id]);
    await d.exec("DELETE FROM assessments WHERE issue_id = ?", [issueId]);
    await d.exec("DELETE FROM interviews WHERE issue_id = ?", [issueId]);
    const res = await d.exec("DELETE FROM candidates WHERE issue_id = ?", [issueId]);
    return { removed: res.affectedRows > 0 };
  },

  /** Takes a role out of Ribby. The Confluence page stays; it can be added again later. */
  async removeRole(pageId: string) {
    const d = db();
    const [count] = await d.query<{ n: number }>(
      "SELECT COUNT(*) AS n FROM candidates WHERE role_page_id = ?",
      [pageId],
    );
    if (Number(count?.n ?? 0) > 0)
      throw new EngineError(
        409,
        "This role still has candidates. Delete or move their work items first.",
      );
    await d.exec("DELETE FROM requirements WHERE role_page_id = ?", [pageId]);
    await d.exec("DELETE FROM competencies WHERE role_page_id = ?", [pageId]);
    await d.exec("DELETE FROM team_context WHERE role_page_id = ?", [pageId]);
    await d.exec("DELETE FROM roles WHERE page_id = ?", [pageId]);
    return { removed: true };
  },

  async pipeline(pageId: string): Promise<Pipeline> {
    const rows = await db().query<CandidateRow>("SELECT * FROM candidates WHERE role_page_id = ?", [
      pageId,
    ]);
    const candidates: PipelineRow[] = [];
    for (const c of rows.sort((a, b) =>
      a.issue_key.localeCompare(b.issue_key, "en", { numeric: true }),
    )) {
      const a = await latestAssessment(c.issue_id);
      const s = a ? scoreOf(await ratingsOf(a.id)) : null;
      candidates.push({
        issueId: c.issue_id,
        issueKey: c.issue_key,
        name: c.name,
        stage: c.stage,
        score: s ? { value: s.score, coverage: s.coverage, draft: s.draft } : null,
        prep: c.plan_status as Status,
        report: (a?.report_status as PipelineRow["report"]) ?? "none",
      });
    }
    return { candidates };
  },

  /** Everything the Ribby app's lists need (home, candidates, roles, interviews, reports), in five reads. */
  async workspace(): Promise<WorkspaceData> {
    const d = db();
    const [roles, cands, ivs, assess] = await Promise.all([
      d.query<{ page_id: string; title: string; url: string; rubric_status: string }>(
        "SELECT page_id, title, url, rubric_status FROM roles",
      ),
      d.query<{
        issue_id: string;
        issue_key: string;
        role_page_id: string;
        name: string;
        stage: string;
        cv_status: string;
        plan_status: string;
        updated_at: string;
      }>(
        "SELECT issue_id, issue_key, role_page_id, name, stage, cv_status, plan_status, updated_at FROM candidates",
      ),
      d.query<{
        id: string;
        issue_id: string;
        starts_at: string;
        duration_minutes: number;
        status: string;
      }>("SELECT id, issue_id, starts_at, duration_minutes, status FROM interviews"),
      d.query<{
        id: string;
        issue_id: string;
        status: string;
        report_status: string;
        report_summary: string;
        approved_at: string | null;
        created_at: string;
      }>(
        "SELECT id, issue_id, status, report_status, report_summary, approved_at, created_at FROM assessments",
      ),
    ]);
    const latest = new Map<string, (typeof assess)[number]>();
    for (const a of assess) {
      const seen = latest.get(a.issue_id);
      if (!seen || a.created_at > seen.created_at) latest.set(a.issue_id, a);
    }
    const ids = [...latest.values()].map((a) => a.id);
    const ratings = ids.length
      ? await d.query<RatingRow>(
          `SELECT id, assessment_id, pos, competency, weight, proposed_level, level, confirmed, reason FROM ratings WHERE assessment_id IN (${ids.map(() => "?").join(", ")})`,
          ids,
        )
      : [];
    const scoreFor = (assessmentId: string) => {
      const rs = ratings.filter((r) => r.assessment_id === assessmentId);
      if (!rs.length) return null;
      const s = scoreOf(rs);
      return { value: s.score, coverage: s.coverage, draft: s.draft };
    };
    const roleTitle = new Map(roles.map((r) => [r.page_id, r.title]));
    const byIssue = new Map(cands.map((c) => [c.issue_id, c]));
    const candidates: WorkspaceData["candidates"] = cands
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
      .map((c) => {
        const a = latest.get(c.issue_id);
        const own = ivs
          .filter((i) => i.issue_id === c.issue_id)
          .sort((x, y) => y.starts_at.localeCompare(x.starts_at));
        return {
          issueId: c.issue_id,
          issueKey: c.issue_key,
          name: c.name,
          stage: c.stage,
          rolePageId: c.role_page_id,
          roleTitle: roleTitle.get(c.role_page_id) ?? "",
          hasCv: c.cv_status !== "none",
          prep: c.plan_status as Status,
          assessment: (a?.status as WorkspaceData["candidates"][number]["assessment"]) ?? "none",
          interviewed: own.some((i) => i.status === "completed"),
          score: a ? scoreFor(a.id) : null,
          report: (a?.report_status as PipelineRow["report"]) ?? "none",
          updatedAt: c.updated_at,
        };
      });
    return {
      roles: roles
        .map((r) => ({
          pageId: r.page_id,
          title: r.title,
          url: r.url,
          rubric: r.rubric_status as RubricStatus,
          candidates: cands.filter((c) => c.role_page_id === r.page_id).length,
        }))
        .sort((a, b) => a.title.localeCompare(b.title)),
      candidates,
      interviews: ivs
        .flatMap((i) => {
          const c = byIssue.get(i.issue_id);
          return c
            ? [
                {
                  id: i.id,
                  issueKey: c.issue_key,
                  name: c.name,
                  roleTitle: roleTitle.get(c.role_page_id) ?? "",
                  startsAt: i.starts_at,
                  durationMinutes: i.duration_minutes,
                  status: i.status,
                },
              ]
            : [];
        })
        .sort((a, b) => b.startsAt.localeCompare(a.startsAt)),
      reports: [...latest.values()]
        .flatMap((a) => {
          const c = byIssue.get(a.issue_id);
          return c && a.report_status !== "none"
            ? [
                {
                  issueKey: c.issue_key,
                  name: c.name,
                  roleTitle: roleTitle.get(c.role_page_id) ?? "",
                  status: a.report_status as "draft" | "approved",
                  summary: a.report_summary,
                  approvedAt: a.approved_at,
                  createdAt: a.created_at,
                  score: scoreFor(a.id),
                },
              ]
            : [];
        })
        .sort((a, b) => (b.approvedAt ?? b.createdAt).localeCompare(a.approvedAt ?? a.createdAt)),
    };
  },

  async compare(pageId: string, issueIds: string[]): Promise<Comparison> {
    const grid: Comparison["grid"] = [];
    for (const id of issueIds) {
      const c = await candidate(id);
      if (c.role_page_id !== pageId) throw new EngineError(409, "Candidates must share one role.");
      const a = await latestAssessment(id);
      const ratings = a ? await ratingsOf(a.id) : [];
      const s = a ? scoreOf(ratings) : null;
      grid.push({
        issueId: id,
        issueKey: c.issue_key,
        name: c.name,
        score: s ? { value: s.score, coverage: s.coverage } : null,
        ratings: ratings.map((r) => ({
          competency: r.competency,
          weight: r.weight,
          level: toLevel(r.level),
          rating: points(toLevel(r.level)),
          assessed: toLevel(r.level) !== null && toLevel(r.level) !== "not_assessed",
        })),
      });
    }
    // Differences only: the competencies where assessed levels differ. Never a winner.
    const names = [...new Set(grid.flatMap((g) => g.ratings.map((r) => r.competency)))];
    const differences: NonNullable<Comparison["summary"]>["differences"] = [];
    for (const competency of names) {
      const per = grid.map((g) => ({ g, r: g.ratings.find((x) => x.competency === competency) }));
      const levels = new Set(per.filter((p) => p.r?.assessed).map((p) => p.r?.level));
      const missing = per.filter((p) => !p.r?.assessed).map((p) => p.g.name);
      if (levels.size > 1 || (levels.size === 1 && missing.length))
        differences.push({
          competency,
          text: per
            .map((p) => `${p.g.name}: ${p.r?.assessed ? label(p.r.level) : "not assessed"}`)
            .join(" · "),
          missing,
        });
    }
    return {
      status: "ready",
      summary: {
        text: differences.length
          ? `${differences.length} competenc${differences.length === 1 ? "y differs" : "ies differ"}. This lists differences only; people decide.`
          : "No differences in the assessed competencies yet.",
        differences,
      },
      grid,
    };
  },

  // ── Brief ─────────────────────────────────────────────────────────────────────────────────

  async brief(issueId: string): Promise<Brief> {
    const c = await candidate(issueId);
    const r = await role(c.role_page_id);
    const d = db();
    const interviews = await d.query<{ id: string; starts_at: string; status: string }>(
      "SELECT id, starts_at, status FROM interviews WHERE issue_id = ?",
      [issueId],
    );
    const a = await latestAssessment(issueId);
    const ratings = a ? await ratingsOf(a.id) : [];
    const s = a ? scoreOf(ratings) : null;
    const plan = json<Partial<Brief["plan"]>>(c.plan, {});
    const analysis = json<Partial<Brief["cvAnalysis"]>>(c.cv_analysis, {});
    return {
      candidate: { name: c.name, headline: c.cv_name ?? "", issueKey: c.issue_key },
      role: { title: r.title, pageId: r.page_id, url: r.url },
      stage: c.stage,
      cvAnalysis: {
        status: analysisStatus(c),
        matches: analysis.matches ?? [],
        claimsToVerify: analysis.claimsToVerify ?? [],
        ...(analysis.profile ? { profile: analysis.profile } : {}),
      },
      plan: {
        ...plan,
        status: c.plan_status as Status,
        items: plan.items ?? [],
        contextChangedSincePrep: Boolean(
          c.plan &&
          c.plan_context_hash &&
          c.plan_context_hash !== (await contextHash(c.role_page_id)),
        ),
      },
      interviews: interviews
        .sort((x, y) => x.starts_at.localeCompare(y.starts_at))
        .map((i) => ({ id: i.id, startsAt: i.starts_at, status: i.status })),
      score:
        s && ratings.length
          ? {
              value: s.score,
              coverage: s.coverage,
              draft: s.draft,
              breakdown: ratings.map((x) => ({
                competency: x.competency,
                weight: x.weight,
                rating: points(toLevel(x.level)),
                assessed: toLevel(x.level) !== null && toLevel(x.level) !== "not_assessed",
              })),
            }
          : null,
      report: {
        status: (a?.report_status as Brief["report"]["status"]) ?? "none",
        summary: a?.report_summary ?? "",
      },
      links: { ribby: "", desktop: "", practice: "" },
    };
  },

  async prepSources(issueId: string) {
    const c = await candidate(issueId);
    const rows = await db().query<{ id: string; url: string }>(
      "SELECT id, url FROM team_context WHERE role_page_id = ?",
      [c.role_page_id],
    );
    return { sources: rows.map(({ id, url }) => ({ id, url })) };
  },

  async prepare(
    issueId: string,
    readableTeamChunkIds: string[],
    options?: { followUpRatingId?: string; proposeForItemId?: string },
  ) {
    const c = await candidate(issueId);
    if (c.plan_status === "queued" || c.plan_status === "running")
      return { status: c.plan_status, target: "interview_plan" as const };
    if (c.cv_status !== "ready")
      throw new EngineError(409, "Attach a CV (text PDF or DOCX) to the work item first.");
    if (options?.followUpRatingId)
      await engine.unassessedCompetency(issueId, options.followUpRatingId);
    if (
      options?.proposeForItemId &&
      !json<Partial<Brief["plan"]>>(c.plan, {}).items?.some(
        (i) => i.id === options.proposeForItemId,
      )
    )
      throw notFound("Question");
    const jobId = randomUUID();
    await db().exec(
      "INSERT INTO jobs (id, kind, subject, status, created_at) VALUES (?, 'prep', ?, 'queued', ?)",
      [jobId, issueId, now()],
    );
    await db().exec(
      "UPDATE candidates SET plan_status = 'queued', updated_at = ? WHERE issue_id = ?",
      [now(), issueId],
    );
    await schedule({ kind: "prep", jobId, issueId, readableTeamChunkIds, ...options });
    return { status: "queued", target: "interview_plan" as const };
  },

  async reviewTeamQuestion(
    issueId: string,
    _readableTeamChunkIds: string[],
    input: { runId: string; revision: number; decision: "apply" | "dismiss" },
  ) {
    const c = await candidate(issueId);
    const plan = json<Partial<Brief["plan"]>>(c.plan, {});
    const proposal = plan.proposal;
    if (!proposal || proposal.runId !== input.runId || proposal.revision !== input.revision)
      throw new EngineError(409, "That suggestion is out of date.");
    const items = (plan.items ?? []).map((it) =>
      input.decision === "apply" && it.id === proposal.itemId
        ? { ...it, question: proposal.question, reason: proposal.reason, sources: proposal.sources }
        : it,
    );
    const next = { ...plan, items, proposal: undefined };
    // An applied update was written from the current team context, so the plan is current again.
    const hash =
      input.decision === "apply" ? await contextHash(c.role_page_id) : c.plan_context_hash;
    await db().exec(
      "UPDATE candidates SET plan = ?, plan_context_hash = ?, updated_at = ? WHERE issue_id = ?",
      [JSON.stringify(next), hash, now(), issueId],
    );
    return { decision: input.decision };
  },

  async schedule(
    issueId: string,
    input: { startsAt: string; durationMinutes: number; interviewerAccountId?: string },
  ) {
    await candidate(issueId);
    const interviewId = randomUUID();
    await db().exec(
      "INSERT INTO interviews (id, issue_id, starts_at, duration_minutes, interviewer_account_id, status) VALUES (?, ?, ?, ?, ?, 'scheduled')",
      [
        interviewId,
        issueId,
        input.startsAt,
        input.durationMinutes,
        input.interviewerAccountId ?? null,
      ],
    );
    return { interviewId, desktopUrl: "" };
  },

  /** A transcript (pasted, or from a sample interview) starts an assessment. */
  async sampleInterview(issueId: string, transcript: string) {
    await candidate(issueId);
    const interviewId = randomUUID();
    await db().exec(
      "INSERT INTO interviews (id, issue_id, starts_at, duration_minutes, status, transcript) VALUES (?, ?, ?, 0, 'completed', ?)",
      [interviewId, issueId, now(), transcript],
    );
    await db().exec(
      "INSERT INTO assessments (id, issue_id, status, answers, report_status, report_summary, report_markdown, created_at) VALUES (?, ?, 'queued', '[]', 'none', '', '', ?)",
      [randomUUID(), issueId, now()],
    );
    const jobId = randomUUID();
    await db().exec(
      "INSERT INTO jobs (id, kind, subject, status, created_at) VALUES (?, 'assessment', ?, 'queued', ?)",
      [jobId, issueId, now()],
    );
    await schedule({ kind: "assessment", jobId, issueId, interviewId });
    return { status: "queued" };
  },

  // ── Assessment, review and report ─────────────────────────────────────────────────────────

  async assessment(issueId: string): Promise<Assessment> {
    const a = await latestAssessment(issueId);
    if (!a) return { status: "none", assessmentId: null, ratings: [], answers: [], report: null };
    const ratings = await ratingsOf(a.id);
    return {
      status: a.status as Assessment["status"],
      assessmentId: a.id,
      ratings: ratings.map((r) => ({
        id: r.id,
        competency: r.competency,
        level: toLevel(r.level),
        rating: points(toLevel(r.level)),
        assessed: toLevel(r.level) !== null && toLevel(r.level) !== "not_assessed",
        confirmed: Boolean(r.confirmed),
        proposed: r.proposed_level,
        reason: r.reason,
        evidence: json(r.evidence, []),
      })),
      answers: json(a.answers, []),
      report: {
        status: a.report_status as "none" | "draft" | "approved",
        summary: a.report_summary,
        markdown: a.report_markdown ?? "",
      },
    };
  },

  async confirmRating(
    issueId: string,
    ratingId: string,
    change?: { rating: number | null; reason: string },
  ) {
    const a = await latestAssessment(issueId);
    if (!a) throw notFound("Assessment");
    if (a.report_status === "approved")
      throw new EngineError(
        409,
        "The report is approved. Start a new assessment to change ratings.",
      );
    const [r] = await db().query<RatingRow>("SELECT * FROM ratings WHERE id = ?", [ratingId]);
    if (!r || r.assessment_id !== a.id) throw notFound("Rating");
    if (change) {
      const level = change.rating === null ? "not_assessed" : POINTS_TO_LEVEL[change.rating];
      if (!level) throw new EngineError(400, "A rating is 25, 50, 75, 100 or not assessed.");
      await db().exec("UPDATE ratings SET level = ?, confirmed = 1, reason = ? WHERE id = ?", [
        level,
        change.reason.trim().slice(0, 2000),
        ratingId,
      ]);
    } else {
      await db().exec("UPDATE ratings SET confirmed = 1 WHERE id = ?", [ratingId]);
    }
    return { ok: true };
  },

  /** Accepting all is only allowed for ratings whose evidence the person opened first. */
  async acceptAllRatings(issueId: string, opened: string[]) {
    const a = await latestAssessment(issueId);
    if (!a) throw notFound("Assessment");
    const open = new Set(opened);
    const pending = (await ratingsOf(a.id)).filter((r) => !r.confirmed);
    const unopened = pending.filter((r) => !open.has(r.id));
    if (unopened.length)
      throw new EngineError(409, "Open each rating's evidence before accepting all.");
    for (const r of pending)
      await db().exec("UPDATE ratings SET confirmed = 1 WHERE id = ?", [r.id]);
    return { ok: true };
  },

  async approveReport(issueId: string) {
    const a = await latestAssessment(issueId);
    if (!a) throw notFound("Assessment");
    const ratings = await ratingsOf(a.id);
    if (ratings.some((r) => !r.confirmed))
      throw new EngineError(409, "Confirm every rating before approving the report.");
    const c = await candidate(issueId);
    const s = scoreOf(ratings);
    const reportId = a.report_id ?? randomUUID();
    await db().exec(
      "UPDATE assessments SET status = 'approved', report_status = 'approved', report_id = ?, approved_at = ?, report_markdown = ? WHERE id = ?",
      [
        reportId,
        now(),
        reportMarkdown(c.name, c.issue_key, ratings, s.score, s.coverage, a.report_summary),
        a.id,
      ],
    );
    return { ok: true };
  },

  async report(issueId: string): Promise<Report> {
    const a = await latestAssessment(issueId);
    if (!a) return { status: "none", approved: false, markdown: "", score: null };
    const s = scoreOf(await ratingsOf(a.id));
    return {
      status: a.report_status as Report["status"],
      approved: a.report_status === "approved",
      reportId: a.report_id ?? undefined,
      markdown: a.report_markdown ?? "",
      score: s.score,
    };
  },

  /** Used by the AI pipeline: store a finished assessment as a draft for a person to review. */
  async saveAssessment(
    issueId: string,
    input: {
      ratings: {
        competency: string;
        weight: number;
        level: RatingLevel;
        reason: string;
        evidence: { quote: string; source: string }[];
      }[];
      answers: Assessment["answers"];
      summary: string;
    },
  ) {
    const c = await candidate(issueId);
    const pending = (await latestAssessment(issueId).catch(() => undefined)) as
      AssessmentRow | undefined;
    const reuse =
      pending && (pending.status === "queued" || pending.status === "running")
        ? pending.id
        : undefined;
    const id = reuse ?? randomUUID();
    const s = computeScore({
      ratings: input.ratings.map((r, i) => ({ id: String(i), level: r.level, weight: r.weight })),
      coverageThreshold: DEFAULT_COVERAGE_THRESHOLD,
    });
    const row = [
      JSON.stringify(input.answers),
      input.summary.slice(0, 2000),
      reportMarkdown(
        c.name,
        c.issue_key,
        input.ratings.map((r, i) => ({
          competency: r.competency,
          level: r.level,
          weight: r.weight,
          reason: r.reason,
          pos: i,
        })),
        s.score,
        s.coverage,
        input.summary,
      ),
    ];
    if (reuse)
      await db().exec(
        "UPDATE assessments SET status = 'needs_review', answers = ?, report_status = 'draft', report_summary = ?, report_markdown = ? WHERE id = ?",
        [...row, id],
      );
    else
      await db().exec(
        "INSERT INTO assessments (id, issue_id, status, answers, report_status, report_summary, report_markdown, created_at) VALUES (?, ?, 'needs_review', ?, 'draft', ?, ?, ?)",
        [id, issueId, ...row, now()],
      );
    // Re-running replaces the drafted ratings (a person's confirmations only exist after this point).
    await db().exec("DELETE FROM ratings WHERE assessment_id = ?", [id]);
    for (const [pos, r] of input.ratings.entries())
      await db().exec(
        "INSERT INTO ratings (id, assessment_id, pos, competency, weight, proposed_level, level, confirmed, reason, evidence) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)",
        [
          randomUUID(),
          id,
          pos,
          r.competency.slice(0, 255),
          r.weight,
          r.level,
          r.level,
          r.reason.slice(0, 2000),
          JSON.stringify(r.evidence),
        ],
      );
    return { assessmentId: id };
  },

  // Plan and CV analysis writers for the AI pipeline.
  async savePlan(issueId: string, plan: Omit<Brief["plan"], "status">, status: Status) {
    const c = await candidate(issueId);
    await db().exec(
      "UPDATE candidates SET plan = ?, plan_status = ?, plan_context_hash = ?, updated_at = ? WHERE issue_id = ?",
      [JSON.stringify(plan), status, await contextHash(c.role_page_id), now(), issueId],
    );
  },
  async saveCvAnalysis(
    issueId: string,
    analysis: Pick<Brief["cvAnalysis"], "matches" | "claimsToVerify" | "profile">,
  ) {
    await db().exec("UPDATE candidates SET cv_analysis = ?, updated_at = ? WHERE issue_id = ?", [
      JSON.stringify(analysis),
      now(),
      issueId,
    ]);
  },
  async markAssessmentRunning(issueId: string) {
    const a = await latestAssessment(issueId);
    if (a && a.status === "queued")
      await db().exec("UPDATE assessments SET status = 'running' WHERE id = ?", [a.id]);
  },
  async failAssessment(issueId: string, _message: string) {
    const a = await latestAssessment(issueId);
    if (a && (a.status === "queued" || a.status === "running"))
      await db().exec("UPDATE assessments SET status = 'failed' WHERE id = ?", [a.id]);
  },
  /** A proposed update to one question, for a person to apply or dismiss. The plan itself is unchanged. */
  async saveProposal(issueId: string, proposal: NonNullable<Brief["plan"]["proposal"]>) {
    const c = await candidate(issueId);
    const plan = json<Partial<Brief["plan"]>>(c.plan, {});
    await db().exec(
      "UPDATE candidates SET plan = ?, plan_status = 'ready', updated_at = ? WHERE issue_id = ?",
      [JSON.stringify({ ...plan, proposal }), now(), issueId],
    );
  },
  /** Follow-up questions join the plan; questions already in it are not repeated. */
  async addPlanItems(issueId: string, items: Brief["plan"]["items"]) {
    const c = await candidate(issueId);
    const plan = json<Partial<Brief["plan"]>>(c.plan, {});
    const have = new Set((plan.items ?? []).map((i) => i.question.trim().toLowerCase()));
    const fresh = items.filter((i) => !have.has(i.question.trim().toLowerCase()));
    await db().exec(
      "UPDATE candidates SET plan = ?, plan_status = 'ready', updated_at = ? WHERE issue_id = ?",
      [JSON.stringify({ ...plan, items: [...(plan.items ?? []), ...fresh] }), now(), issueId],
    );
  },
  /** The competency behind a rating of this candidate that the interview didn't assess. */
  async unassessedCompetency(issueId: string, ratingId: string) {
    const c = await candidate(issueId);
    const [r] = await db().query<{ competency: string; level: string | null; issue_id: string }>(
      "SELECT r.competency, r.level, a.issue_id FROM ratings r JOIN assessments a ON a.id = r.assessment_id WHERE r.id = ?",
      [ratingId],
    );
    if (!r || r.issue_id !== issueId) throw notFound("Rating");
    if (r.level !== "not_assessed")
      throw new EngineError(
        409,
        "Follow-up questions are for competencies the interview didn't assess.",
      );
    const [comp] = await db().query<{ description: string }>(
      "SELECT description FROM competencies WHERE role_page_id = ? AND name = ?",
      [c.role_page_id, r.competency],
    );
    return { name: r.competency, description: comp?.description ?? "" };
  },
  // ── People edit the plan: add, change or remove a question; add one from the bank ──────────

  async addQuestion(
    issueId: string,
    input: {
      question: string;
      keyPoints?: string[];
      competency?: string;
      origin?: "team" | "bank";
    },
  ) {
    const c = await candidate(issueId);
    const question = cleanQuestion(input.question);
    const plan = json<Partial<Brief["plan"]>>(c.plan, {});
    const items = plan.items ?? [];
    if (items.length >= 20) throw new EngineError(409, "A plan holds up to 20 questions.");
    if (items.some((i) => i.question.trim().toLowerCase() === question.toLowerCase()))
      throw new EngineError(409, "That question is already in the plan.");
    const item: Brief["plan"]["items"][number] = {
      id: randomUUID(),
      question,
      reason: "",
      competency: (input.competency ?? "").trim().slice(0, 255),
      sources: [],
      keyPoints: cleanPoints(input.keyPoints),
      origin: input.origin ?? "team",
    };
    await writePlan(
      issueId,
      { ...plan, items: [...items, item] },
      c.plan_status === "none" ? "ready" : undefined,
    );
    return item;
  },

  async editQuestion(
    issueId: string,
    itemId: string,
    input: { question: string; keyPoints?: string[] },
  ) {
    const c = await candidate(issueId);
    const plan = json<Partial<Brief["plan"]>>(c.plan, {});
    const items = plan.items ?? [];
    if (!items.some((i) => i.id === itemId)) throw notFound("Question");
    const question = cleanQuestion(input.question);
    await writePlan(issueId, {
      ...plan,
      items: items.map((i) =>
        i.id === itemId ? { ...i, question, keyPoints: cleanPoints(input.keyPoints) } : i,
      ),
    });
  },

  async deleteQuestion(issueId: string, itemId: string) {
    const c = await candidate(issueId);
    const plan = json<Partial<Brief["plan"]>>(c.plan, {});
    const items = plan.items ?? [];
    if (!items.some((i) => i.id === itemId)) throw notFound("Question");
    await writePlan(issueId, {
      ...plan,
      items: items.filter((i) => i.id !== itemId),
      proposal: plan.proposal?.itemId === itemId ? undefined : plan.proposal,
    });
  },

  async listBank(): Promise<BankQuestion[]> {
    const rows = await db().query<{
      id: string;
      question: string;
      key_points: string | null;
      competency: string;
      created_at: string;
    }>("SELECT * FROM question_bank");
    return rows
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map((r) => ({
        id: r.id,
        question: r.question,
        keyPoints: json<string[]>(r.key_points, []),
        competency: r.competency,
        createdAt: r.created_at,
      }));
  },

  async saveBankQuestion(input: {
    id?: string;
    question: string;
    keyPoints?: string[];
    competency?: string;
  }) {
    const question = cleanQuestion(input.question);
    const keyPoints = JSON.stringify(cleanPoints(input.keyPoints));
    const competency = (input.competency ?? "").trim().slice(0, 255);
    if (input.id) {
      const res = await db().exec(
        "UPDATE question_bank SET question = ?, key_points = ?, competency = ? WHERE id = ?",
        [question, keyPoints, competency, input.id],
      );
      if (!res.affectedRows) throw notFound("Question");
      return { id: input.id };
    }
    const id = randomUUID();
    await db().exec(
      "INSERT INTO question_bank (id, question, key_points, competency, created_at) VALUES (?, ?, ?, ?, ?)",
      [id, question, keyPoints, competency, now()],
    );
    return { id };
  },

  async deleteBankQuestion(id: string) {
    await db().exec("DELETE FROM question_bank WHERE id = ?", [id]);
    return { removed: true };
  },

  async addFromBank(issueId: string, bankId: string) {
    const q = (await engine.listBank()).find((b) => b.id === bankId);
    if (!q) throw notFound("Question");
    return engine.addQuestion(issueId, {
      question: q.question,
      keyPoints: q.keyPoints,
      competency: q.competency,
      origin: "bank",
    });
  },

  async setPlanStatus(issueId: string, status: Status) {
    await db().exec("UPDATE candidates SET plan_status = ?, updated_at = ? WHERE issue_id = ?", [
      status,
      now(),
      issueId,
    ]);
  },
  candidate,
  role,
};

function cleanQuestion(text: string) {
  const q = (text ?? "").trim().replace(/\s+/g, " ");
  if (q.length < 10) throw new EngineError(400, "Write the question in full.");
  return q.slice(0, 1000);
}
function cleanPoints(points?: string[]) {
  return (points ?? [])
    .map((p) => p.trim().replace(/\s+/g, " ").slice(0, 300))
    .filter(Boolean)
    .slice(0, 4);
}
/** Saves the plan as edited by a person. The plan's context fingerprint stays as it was. */
async function writePlan(issueId: string, plan: Partial<Brief["plan"]>, status?: Status) {
  const { status: _drop, ...rest } = plan as Partial<Brief["plan"]> & { status?: Status };
  await db().exec(
    status
      ? "UPDATE candidates SET plan = ?, plan_status = ?, updated_at = ? WHERE issue_id = ?"
      : "UPDATE candidates SET plan = ?, updated_at = ? WHERE issue_id = ?",
    status
      ? [JSON.stringify(rest), status, now(), issueId]
      : [JSON.stringify(rest), now(), issueId],
  );
}

/** A fingerprint of the team context, so a plan can say "the team's work changed since I was written". */
async function contextHash(rolePageId: string) {
  const rows = await db().query<{ id: string; title: string; excerpt: string }>(
    "SELECT id, title, excerpt FROM team_context WHERE role_page_id = ?",
    [rolePageId],
  );
  const text = rows
    .map((r) => `${r.title}|${r.excerpt}`)
    .sort()
    .join("\n");
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return `${rows.length}:${h.toString(16)}`;
}

function analysisStatus(c: CandidateRow): Status {
  if (c.cv_analysis) return "ready";
  if (c.plan_status === "queued" || c.plan_status === "running") return c.plan_status;
  return c.plan_status === "failed" ? "failed" : "none";
}

const LABELS: Record<string, string> = {
  below: "Below",
  partially_meets: "Partially meets",
  meets: "Meets",
  exceeds: "Exceeds",
  not_assessed: "Not assessed",
};
const label = (level: string | null | undefined) =>
  level ? (LABELS[level] ?? level) : "Not assessed";

function reportMarkdown(
  name: string,
  key: string,
  ratings: readonly { competency: string; level: string | null; weight: number; reason: string }[],
  score: number | null,
  coverage: number,
  summary: string,
) {
  const lines = [
    `# Interview report: ${name} (${key})`,
    "",
    summary ? `${summary}\n` : "",
    `**Score:** ${score === null ? "Insufficient evidence" : `${score}/100`} · **Evidence coverage:** ${Math.round(coverage * 100)}%`,
    "",
    "| Competency | Weight | Rating | Why |",
    "| --- | --- | --- | --- |",
    ...ratings.map(
      (r) =>
        `| ${r.competency} | ${r.weight} | ${label(r.level)} | ${r.reason.replace(/\|/g, "/")} |`,
    ),
    "",
    "The score is computed from ratings people confirmed. Competencies without evidence are not assessed and never count as zero. Ribby does not rank or recommend hiring anyone.",
  ];
  return lines.join("\n");
}
