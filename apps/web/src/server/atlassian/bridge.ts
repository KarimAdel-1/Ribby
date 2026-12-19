import "server-only";
import { createHash, randomUUID } from "node:crypto";
import {
  confirmedScoresForApplications,
  advancePlanRevision,
  applyAiTeamQuestion,
  findCandidateDocumentByHash,
  getAnalysisPlan,
  getApplication,
  getAssessment,
  getAssessmentDetail,
  getCandidate,
  getCaptureSettings,
  getIssueLink,
  getPageLink,
  getPageLinkForRole,
  getPlanForInterview,
  getRole,
  getWorkspace,
  insertKbDocument,
  insertConsent,
  insertSegment,
  insertPageLink,
  latestProfile,
  latestWorkflowRunFor,
  listApplicationsForCandidate,
  listDocuments,
  listIssueLinks,
  listIssueLinksForRole,
  listKbChunks,
  listCompetencies,
  getTeamContextDocument,
  listReports,
  listPlanItems,
  listTeamContextChunks,
  listRequirements,
  roleTeamCitations,
  listRoundTypes,
  listSessionsForInterview,
  listRubricVersions,
  listStages,
  replaceKbChunks,
  recordAudit,
  teamContextSourceRef,
  searchChunksByText,
  setKbDocumentStatus,
  startInterviewSession,
  transitionSession,
  updatePageLinkUrl,
  updatePlan,
  upsertIssueLink,
  usersForAtlassianAccounts,
  type Application,
  type InterviewPlan,
  type Scope,
} from "@ii/database";
import { sql } from "drizzle-orm";
import { normalise } from "@ii/ai/safety";
import {
  CV_MAX_BYTES,
  CV_MIME_TYPES,
  errors,
  isDomainError,
  isLimitedToAssignedRoles,
  LEVEL_POINTS,
  type RatingLevel,
  type Role,
} from "@ii/shared";
import {
  CandidateProfileData,
  CreateCandidateInput,
  CreateRoleInput,
  ReplaceRequirementsInput,
  SaveRubricInput,
  ScheduleInterview,
  UpdateCandidateInput,
  UpdateRoleInput,
  type SourceRef,
} from "@ii/validation";
import { aiEnabled } from "../ai";
import { getEnv } from "../env";
import { startApplication } from "../services/applications";
import {
  acceptAllAssessmentRatings,
  approveAssessmentReport,
  confirmAssessmentRating,
  getApplicationScore,
  getSessionAssessment,
  openRating,
  startSessionAssessment,
} from "../services/assessments";
import {
  createCandidate,
  requireVisibleCandidate,
  updateCandidateDetails,
} from "../services/candidates";
import { getComparisonView, startComparison, type ComparisonView } from "../services/comparison";
import { uploadCv } from "../services/documents";
import { interviewViewer } from "../services/interview-access";
import { listApplicationInterviews, scheduleInterview } from "../services/interviews";
import { generatePlan, getCvAnalysis, getPlan, requestCvAnalysis } from "../services/plans";
import {
  createRole,
  getRoleDetail,
  replaceRoleRequirements,
  requireVisibleRole,
  updateRoleDetails,
} from "../services/roles";
import {
  createRubricVersion,
  draftRubricWithAi,
  getRubric,
  publishRubricVersion,
  saveRubricDraft,
} from "../services/rubrics";
import { getStorage } from "../storage";
import { parseRequirements } from "./requirements";
import {
  cvAnalysisStatus,
  toMatchLevel,
  toReportStatus,
  toWorkStatus,
  type MatchLevel,
  type ReportStatus,
  type WorkStatus,
} from "./status";

/**
 * The bridge's operations (docs/codegeist/forge-bridge-api.md "Endpoints"). Each one translates
 * Atlassian IDs to Ribby rows through the per-workspace link tables and then calls the same
 * services the web app uses, with the caller's role, so visibility, validation, audit and the
 * product rules (people decide, AI drafts, the score is code) are exactly the web app's.
 */

/* ------------------------------------------------------------------------------- links */

async function workspaceSlug(scope: Scope): Promise<string> {
  const ws = await getWorkspace(scope);
  if (!ws) throw errors.notFound("Workspace");
  return ws.slug;
}

export function ribbyLinks(
  appUrl: string,
  slug: string,
  workspaceId: string,
  ids: { candidateId?: string; interviewId?: string | null },
) {
  const base = appUrl.replace(/\/+$/, "");
  return {
    ribby: ids.candidateId
      ? `${base}/app/${slug}/candidates/${ids.candidateId}`
      : `${base}/app/${slug}`,
    // Same link as the web app's launch page (apps/desktop open-link.ts); without an interview,
    // just opens the app.
    desktop: ids.interviewId
      ? `ribby://interview/${ids.interviewId}?workspace=${workspaceId}`
      : "ribby://open",
    practice: `${base}/app/${slug}/interviews/practice`,
  };
}

async function requireRoleForPage(scope: Scope, role: Role, pageId: string) {
  const link = await getPageLink(scope, pageId);
  if (!link) throw errors.notFound("Role page");
  const { row } = await requireVisibleRole(scope, role, link.roleId);
  return { link, row };
}

export async function requireIssue(scope: Scope, role: Role, issueId: string) {
  const link = await getIssueLink(scope, issueId);
  if (!link) throw errors.notFound("Candidate");
  // Hiring managers only see their roles' candidates, as in the web app (404 otherwise).
  await requireVisibleCandidate(scope, role, link.candidateId);
  const application = await getApplication(scope, link.applicationId);
  if (!application) throw errors.notFound("Candidate");
  return { link, application };
}

/* ------------------------------------------------------------------------------- install */

export async function installView(scope: Scope) {
  const slug = await workspaceSlug(scope);
  return {
    workspaceId: scope.ctx.workspaceId,
    ribbyUrl: ribbyLinks(getEnv().APP_URL, slug, scope.ctx.workspaceId, {}).ribby,
  };
}

/* --------------------------------------------------------------------------------- roles */

export type RubricStatus = "published" | "draft" | "drafting" | "none";

/**
 * Create or update the role behind a Confluence page. Requirements the parser finds replace
 * the role's list (same text keeps its ID, so plans citing it stay valid); when it finds none,
 * the role's requirements are left as they are, since someone may have written them in Ribby.
 */
export async function syncRole(
  scope: Scope,
  role: Role,
  input: { pageId: string; title: string; url: string; bodyText: string },
): Promise<{ roleId: string; requirementCount: number }> {
  const title = input.title.trim().slice(0, 120).padEnd(2, ".");
  const description = input.bodyText.slice(0, 20_000);
  const existing = await getPageLink(scope, input.pageId);
  let roleId: string;
  if (existing) {
    roleId = existing.roleId;
    const row = await getRole(scope, roleId);
    const changes: Record<string, string> = {};
    if (row && row.title !== title) changes.title = title;
    if (row && row.description !== description) changes.description = description;
    if (Object.keys(changes).length > 0) {
      await updateRoleDetails(scope, role, roleId, UpdateRoleInput.parse(changes));
    }
    if (existing.url !== input.url) await updatePageLinkUrl(scope, existing.id, input.url);
  } else {
    const created = await createRole(
      scope,
      CreateRoleInput.parse({ title, description, status: "open" }),
    );
    roleId = created.id;
    await insertPageLink(scope, { pageId: input.pageId, roleId, url: input.url });
  }

  const parsed = parseRequirements(input.bodyText);
  const current = await listRequirements(scope, roleId);
  if (parsed.length > 0) {
    const byText = new Map(current.map((r) => [r.text.trim().toLowerCase(), r.id]));
    const same =
      parsed.length === current.length &&
      parsed.every((p, i) => current[i]?.text === p.text && current[i]?.priority === p.priority);
    if (!same) {
      await replaceRoleRequirements(
        scope,
        role,
        roleId,
        ReplaceRequirementsInput.parse({
          requirements: parsed.map((p) => ({
            ...p,
            ...(byText.has(p.text.toLowerCase()) ? { id: byText.get(p.text.toLowerCase()) } : {}),
          })),
        }),
      );
    }
    return { roleId, requirementCount: parsed.length };
  }
  return { roleId, requirementCount: current.length };
}

/** Where the role's rubric stands; with `draft`, starts the AI drafter when it has none. */
export async function rubricStatusFor(
  scope: Scope,
  role: Role,
  roleId: string,
  opts: { draft: boolean; requestId: string },
): Promise<RubricStatus> {
  const versions = await listRubricVersions(scope, roleId);
  if (versions.some((v) => v.status === "published")) return "published";
  if (versions.length > 0) return "draft";
  const run = await latestWorkflowRunFor(scope, "rubric.draft", "roleId", roleId);
  if (run && (run.status === "queued" || run.status === "running")) return "drafting";
  if (!opts.draft || !aiEnabled()) return "none";
  try {
    await draftRubricWithAi(scope, role, roleId, opts.requestId);
    return "drafting";
  } catch (err) {
    // No content to draft from, budget or concurrency: the role still synced; a person can
    // draft from Ribby. The status says nothing is drafting.
    if (isDomainError(err)) return "none";
    throw err;
  }
}

export async function roleView(scope: Scope, role: Role, pageId: string) {
  const { link, row } = await requireRoleForPage(scope, role, pageId);
  const detail = await getRoleDetail(scope, role, row.id);
  const doc = await getTeamContextDocument(scope, row.id);
  const count = doc ? (await listKbChunks(scope, doc.id)).length : 0;
  return {
    role: {
      title: detail.title,
      url: link.url,
      requirements: detail.requirements.map((r) => ({ text: r.text, priority: r.priority })),
      competencies: detail.competencies.map((c) => ({ name: c.name, weight: c.weight })),
    },
    teamContext: { count, updatedAt: doc ? doc.updatedAt.toISOString() : null },
    rubric: await rubricCard(scope, role, row.id),
  };
}

export type TeamItem = {
  kind: "issue" | "page" | "goal" | "person" | "team" | "graph";
  title: string;
  url: string;
  excerpt: string;
};

/**
 * Store the team's context as role knowledge: one knowledge document per role, one chunk per
 * item (title + excerpt, with kind, title and URL as its source location). Each call replaces the
 * previous set. Chunks are indexed for full-text search at once; nothing calls a model here.
 */
export async function storeTeamContext(
  scope: Scope,
  role: Role,
  pageId: string,
  collectedItems: TeamItem[],
): Promise<{ stored: number }> {
  const { link, row } = await requireRoleForPage(scope, role, pageId);
  const roleOrigin = new URL(link.url).origin;
  const items = collectedItems.filter((item) => {
    if (item.kind !== "page") return true;
    const url = new URL(item.url);
    if (url.origin !== roleOrigin) return true;
    const sourceId =
      /\/pages\/(\d+)(?:\/|$)/.exec(url.pathname)?.[1] ??
      (url.pathname.endsWith("/pages/viewpage.action") ? url.searchParams.get("pageId") : null);
    return sourceId !== pageId;
  });
  const hash = (s: string) => createHash("sha256").update(s).digest("hex");
  const texts = items.map((i) => `${i.title}\n${i.excerpt}`.trim());
  const ref = teamContextSourceRef(row.id);
  await scope.tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${ref}, 0))`);
  const doc = await getTeamContextDocument(scope, row.id);
  if (doc?.status === "ready") {
    const existing = await listKbChunks(scope, doc.id);
    const same =
      existing.length === items.length &&
      existing.every((chunk, index) => {
        const item = items[index];
        return (
          item &&
          chunk.text === texts[index] &&
          chunk.sourceLocation.kind === item.kind &&
          chunk.sourceLocation.title === item.title &&
          chunk.sourceLocation.url === item.url
        );
      });
    if (same) return { stored: items.length };
  }
  const next = await insertKbDocument(scope, {
    kind: "other",
    title: `Team context: ${row.title}`.slice(0, 300),
    sourceRef: `${ref}:${randomUUID()}`,
    contentHash: hash(texts.join("\n\n")),
  });
  await replaceKbChunks(
    scope,
    next.id,
    items.map((item, ordinal) => ({
      ordinal,
      text: texts[ordinal]!,
      sourceLocation: { kind: item.kind, title: item.title, url: item.url },
      contentHash: hash(texts[ordinal]!),
    })),
  );
  await setKbDocumentStatus(scope, next.id, "ready");
  return { stored: items.length };
}

/**
 * Team items related to a question: full-text matches in the role's team-context document.
 * Deterministic retrieval, not model output: the brief shows them as further reading next to the
 * plan's own sources.
 */
async function teamSourcesFor(
  scope: Scope,
  docId: string | null,
  query: string,
): Promise<BriefSource[]> {
  if (!docId) return [];
  // websearch syntax: OR of the question's longer words, so one shared term is enough.
  const words = [...new Set(query.toLowerCase().match(/[a-z0-9][a-z0-9+#.-]{3,}/g) ?? [])].slice(
    0,
    12,
  );
  if (words.length === 0) return [];
  const hits = await searchChunksByText(scope, words.join(" OR "), {
    documentIds: [docId],
    limit: 2,
  });
  return hits.map(teamSource);
}

/** A stored team-context chunk as the brief shows it: the Jira or Confluence item it came from. */
function teamSource(c: { text: string; sourceLocation: Record<string, unknown> }): BriefSource {
  return {
    kind: "team",
    label: String(c.sourceLocation.title ?? c.text.split("\n")[0] ?? "").slice(0, 200),
    url: String(c.sourceLocation.url ?? ""),
    ...(c.sourceLocation.kind === "graph" ? { viaTeamworkGraph: true } : {}),
  };
}

/* ---------------------------------------------------------------------------- pipeline */

type InterviewLite = {
  id: string;
  scheduledAt: string;
  status: string;
  rubricVersionId: string;
  prep: WorkStatus | null;
};

/** The interview to prepare for: the next scheduled one, else the most recent that isn't cancelled. */
function focusInterview(list: InterviewLite[], now = Date.now()): InterviewLite | null {
  const live = list.filter((i) => i.status !== "cancelled");
  const next = live
    .filter((i) => i.status === "scheduled" && Date.parse(i.scheduledAt) >= now - 3_600_000)
    .sort((a, b) => Date.parse(a.scheduledAt) - Date.parse(b.scheduledAt))[0];
  return (
    next ?? live.sort((a, b) => Date.parse(b.scheduledAt) - Date.parse(a.scheduledAt))[0] ?? null
  );
}

async function interviewsOf(scope: Scope, role: Role, applicationId: string) {
  const views = await listApplicationInterviews(scope, role, [applicationId]);
  return views.map((v): InterviewLite => ({
    id: v.id,
    scheduledAt: v.scheduledAt,
    status: v.status,
    rubricVersionId: v.rubricVersionId,
    prep: v.prepStatus ? toWorkStatus(v.prepStatus.status) : null,
  }));
}

async function reportFor(
  scope: Scope,
  role: Role,
  interviewIds: string[],
): Promise<{ assessmentId: string; status: ReportStatus; summary: string } | null> {
  if (interviewIds.length === 0) return null;
  const rows = await listReports(scope, await interviewViewer(scope, role), {
    approvedOnly: false,
    limit: 200,
  });
  const mine = rows.filter((r) => interviewIds.includes(r.interviewId));
  const latest = mine[0];
  if (!latest) return null;
  return {
    assessmentId: latest.assessmentId,
    status: toReportStatus(latest.reportStatus),
    summary: latest.summary,
  };
}

export async function pipelineView(scope: Scope, role: Role, pageId: string) {
  const { row } = await requireRoleForPage(scope, role, pageId);
  const links = await listIssueLinksForRole(scope, row.id);
  const stages = new Map(
    (await listStages(scope, { includeArchived: true })).map((s) => [s.id, s]),
  );
  const scores = await confirmedScoresForApplications(
    scope,
    links.map((l) => l.applicationId),
  );
  const candidates = [];
  for (const link of links) {
    const candidate = await getCandidate(scope, link.candidateId);
    const interviews = await interviewsOf(scope, role, link.applicationId);
    const focus = focusInterview(interviews);
    // Before an interview exists, "prep" is the CV analysis against the role.
    const prep: WorkStatus =
      focus?.prep ??
      (await cvAnalysisFor(scope, role, link.applicationId, link.candidateId)).status;
    const report = await reportFor(
      scope,
      role,
      interviews.map((i) => i.id),
    );
    const s = scores.get(link.applicationId);
    candidates.push({
      issueId: link.issueId,
      issueKey: link.issueKey,
      name: candidate?.fullName ?? "",
      stage: stages.get(link.stageId)?.label ?? "",
      score: s ? { value: s.score, coverage: s.coverage } : null,
      prep,
      report: report?.status ?? "none",
    });
  }
  return { candidates };
}

/* -------------------------------------------------------------------------- comparison */

export async function compareView(scope: Scope, role: Role, pageId: string, issueIds: string[]) {
  const { row } = await requireRoleForPage(scope, role, pageId);
  const links = await listIssueLinks(scope, { issueIds });
  const byIssue = new Map(links.map((l) => [l.issueId, l]));
  const applicationIds = issueIds.map((id) => {
    const link = byIssue.get(id);
    if (!link) throw errors.notFound("Candidate");
    return link.applicationId;
  });
  const view: ComparisonView = aiEnabled()
    ? await startComparison(scope, role, row.id, applicationIds)
    : await getComparisonView(scope, role, row.id, applicationIds);
  const issueOf = new Map(links.map((l) => [l.applicationId, l]));
  return {
    status: view.state,
    ...(view.summary
      ? {
          summary: {
            text: "Differences per competency, from confirmed ratings. Not a ranking.",
            differences: view.summary.competencies.map((c) => ({
              competency: c.label,
              text: c.differences,
              missing: c.missing,
            })),
          },
        }
      : {}),
    grid: view.candidates.map((c) => ({
      issueId: issueOf.get(c.applicationId)?.issueId ?? "",
      issueKey: issueOf.get(c.applicationId)?.issueKey ?? "",
      name: c.name,
      score: { value: c.score, coverage: c.coverage },
      ratings: view.competencies.map((comp) => {
        const level = c.levels[comp.id];
        return {
          competency: comp.label,
          weight: comp.weight,
          level: level?.level ?? null,
          rating: level?.points ?? null,
          assessed: Boolean(level && level.level !== "not_assessed"),
        };
      }),
    })),
  };
}

/* -------------------------------------------------------------------------- candidates */

export type CvUpload = { fileName: string; contentType: string; base64: string };

function decodeCv(cv: CvUpload): Uint8Array {
  const contentType = cv.contentType.split(";")[0]!.trim().toLowerCase();
  if (!CV_MIME_TYPES.includes(contentType)) throw errors.unsupportedFile();
  const clean = cv.base64.replace(/\s+/g, "");
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(clean) || clean.length % 4 !== 0) {
    throw errors.validation({
      in: "body",
      issues: [{ path: "cv.base64", message: "Invalid base64" }],
    });
  }
  const bytes = Buffer.from(clean, "base64");
  if (bytes.byteLength === 0) {
    throw errors.validation({ in: "body", issues: [{ path: "cv", message: "The file is empty" }] });
  }
  if (bytes.byteLength > CV_MAX_BYTES) throw errors.payloadTooLarge();
  return new Uint8Array(bytes);
}

/**
 * Create or update the candidate and application behind a Jira work item, and store its CV.
 * The pipeline stage is never changed here: a stage move is its own call (`/stage`), made when a
 * person moves the work item. A CV is parsed by the worker, which then compares it with the
 * role's requirements; the same file sent again is not stored twice.
 */
export async function syncCandidate(
  scope: Scope,
  role: Role,
  input: {
    issueId: string;
    issueKey: string;
    url: string;
    name: string;
    email?: string | null;
    rolePageId: string;
    cv?: CvUpload;
  },
  onRollback: (fn: () => Promise<void>) => void,
): Promise<{ applicationId: string; candidateId: string; cvStatus: WorkStatus }> {
  const { row: jobRole } = await requireRoleForPage(scope, role, input.rolePageId);
  const fields = CreateCandidateInput.parse({
    fullName: input.name.trim().slice(0, 120).padEnd(2, "."),
    email: input.email ?? null,
  });
  const existing = await getIssueLink(scope, input.issueId);
  let candidateId: string;
  let application: Application | null = null;

  if (existing) {
    candidateId = existing.candidateId;
    const candidate = await requireVisibleCandidate(scope, role, candidateId);
    const changes: Record<string, unknown> = {};
    if (candidate.fullName !== fields.fullName) changes.fullName = fields.fullName;
    if (input.email !== undefined && (candidate.email ?? null) !== (fields.email ?? null))
      changes.email = fields.email;
    if (Object.keys(changes).length > 0)
      await updateCandidateDetails(scope, role, candidateId, UpdateCandidateInput.parse(changes));
    application = await getApplication(scope, existing.applicationId);
  } else {
    const detail = await createCandidate(scope, role, { ...fields, roleId: jobRole.id });
    candidateId = detail.id;
  }

  // The work item may have moved to another role's page: apply there too (the old application
  // stays, with its history).
  if (!application || application.jobRoleId !== jobRole.id) {
    const apps = await listApplicationsForCandidate(scope, candidateId, null);
    const onRole = apps.find((a) => a.roleId === jobRole.id);
    application = onRole
      ? await getApplication(scope, onRole.id)
      : await startApplication(scope, { candidateId, roleId: jobRole.id });
  }
  if (!application) throw errors.notFound("Application");
  await upsertIssueLink(scope, {
    issueId: input.issueId,
    issueKey: input.issueKey,
    url: input.url,
    candidateId,
    applicationId: application.id,
  });

  let cvStatus: WorkStatus | null = null;
  if (input.cv) {
    const bytes = decodeCv(input.cv);
    const sha = createHash("sha256").update(bytes).digest("hex");
    if (!(await findCandidateDocumentByHash(scope, candidateId, sha))) {
      await uploadCv(
        scope,
        role,
        getStorage(),
        {
          candidateId,
          bytes,
          contentType: input.cv.contentType.split(";")[0]!.trim().toLowerCase(),
          fileName: input.cv.fileName,
        },
        onRollback,
      );
      cvStatus = "queued";
    }
  }
  cvStatus ??= (await cvAnalysisFor(scope, role, application.id, candidateId)).status;
  return { applicationId: application.id, candidateId, cvStatus };
}

/* ------------------------------------------------------------------------------- brief */

export type BriefSource = {
  kind: "cv" | "requirement" | "team";
  label: string;
  url: string;
  quote?: string;
  viaTeamworkGraph?: boolean;
};

/** The most recent generated coverage and claims: the analysis or any interview's plan. */
async function latestCoveragePlan(
  scope: Scope,
  applicationId: string,
  interviewIds: string[],
): Promise<InterviewPlan | null> {
  const analysis = await getAnalysisPlan(scope, applicationId);
  let latest: InterviewPlan | null = analysis?.generatedAt ? analysis : null;
  for (const id of interviewIds) {
    const p = await getPlanForInterview(scope, id);
    if (p?.generatedAt && (!latest || p.generatedAt > latest.generatedAt!)) latest = p;
  }
  return latest;
}

async function cvAnalysisFor(
  scope: Scope,
  role: Role,
  applicationId: string,
  candidateId: string,
  interviewIds: string[] = [],
) {
  const view = await getCvAnalysis(scope, role, applicationId);
  const [doc] = await listDocuments(scope, candidateId);
  if (!view.visible) {
    return {
      status: cvAnalysisStatus({
        analysis: "none",
        hasCoverage: false,
        document: doc?.status ?? null,
      }),
      matches: [],
      claimsToVerify: [],
    };
  }
  const plan = await latestCoveragePlan(scope, applicationId, interviewIds);
  const coverage = plan?.coverage ?? view.coverage;
  const byReq = new Map(coverage.map((c) => [c.requirementId, c]));
  const cvQuote = (sources: SourceRef[]) =>
    sources.find((s): s is Extract<SourceRef, { kind: "cv" }> => s.kind === "cv")?.quote;
  const matches = view.requirements.map((r) => {
    const c = byReq.get(r.id);
    const level: MatchLevel = toMatchLevel(c?.level);
    return {
      requirement: r.text,
      level,
      // Every item cites the CV or says so (product rule).
      evidence: (c && (cvQuote(c.sources) ?? c.note)) || "Insufficient evidence",
    };
  });
  return {
    status: cvAnalysisStatus({
      analysis: toWorkStatus(view.prepStatus.status),
      hasCoverage: coverage.length > 0,
      document: doc?.status ?? null,
    }),
    matches: coverage.length > 0 ? matches : [],
    claimsToVerify: (plan?.claims ?? []).map((c) => ({
      claim: c.sources[0]?.quote ?? "",
      why: c.reason,
    })),
  };
}

export async function briefView(scope: Scope, role: Role, issueId: string) {
  const { link, application } = await requireIssue(scope, role, issueId);
  const env = getEnv();
  const slug = await workspaceSlug(scope);
  const candidate = await getCandidate(scope, link.candidateId);
  const jobRole = await getRole(scope, application.jobRoleId);
  const pageLink = await getPageLinkForRole(scope, application.jobRoleId);
  const stage = (await listStages(scope, { includeArchived: true })).find(
    (s) => s.id === application.stageId,
  );
  const profile = await latestProfile(scope, link.candidateId);
  const headline = profile
    ? (CandidateProfileData.safeParse(profile.data).data?.headline?.text ?? "")
    : "";

  const interviews = await interviewsOf(scope, role, application.id);
  const focus = focusInterview(interviews);
  const cvAnalysis = await cvAnalysisFor(
    scope,
    role,
    application.id,
    link.candidateId,
    interviews.map((i) => i.id),
  );

  // The plan of the interview to prepare for, with its sources in the brief's terms.
  let plan: {
    status: WorkStatus;
    items: unknown[];
    unavailableSources?: number;
    contextChangedSincePrep?: boolean;
    proposal?: {
      runId: string;
      itemId: string;
      revision: number;
      question: string;
      reason: string;
      sources: BriefSource[];
    };
  } = {
    status: "none",
    items: [],
  };
  if (focus) {
    const payload = await getPlan(scope, role, focus.id);
    if (payload.planVisible) {
      const requirements = new Map(
        (await listRequirements(scope, application.jobRoleId)).map((r) => [r.id, r.text]),
      );
      const competencies = new Map(
        (await listCompetencies(scope, [focus.rubricVersionId])).map((c) => [c.id, c.name]),
      );
      const teamDoc = await getTeamContextDocument(scope, application.jobRoleId);
      const currentTeam = teamDoc ? await listKbChunks(scope, teamDoc.id) : [];
      const currentByUrl = new Map(
        currentTeam.map((chunk) => [chunk.sourceLocation.url, chunk.text]),
      );
      const stored = await getPlanForInterview(scope, focus.id);
      const proposal = stored?.teamQuestionProposal;
      const teamIds = [
        ...payload.items.flatMap((item) => item.sources),
        ...(proposal?.sources ?? []),
      ].flatMap((source) => (source.kind === "kb_chunk" ? [source.chunkId] : []));
      const teamChunks = new Map(
        (await roleTeamCitations(scope, application.jobRoleId, teamIds)).map((c) => [c.id, c]),
      );
      const pageUrl = pageLink?.url ?? "";
      const candidateUrl = ribbyLinks(env.APP_URL, slug, scope.ctx.workspaceId, {
        candidateId: link.candidateId,
      }).ribby;
      const items = [];
      let unavailableSources = 0;
      for (const item of payload.items) {
        if (item.sources.some((s) => s.kind === "kb_chunk" && !teamChunks.has(s.chunkId))) {
          unavailableSources++;
          continue;
        }
        const sources: BriefSource[] = [];
        for (const s of item.sources) {
          if (s.kind === "cv") sources.push({ kind: "cv", label: s.quote, url: candidateUrl });
          else if (s.kind === "requirement" && requirements.has(s.requirementId))
            sources.push({
              kind: "requirement",
              label: requirements.get(s.requirementId)!,
              url: pageUrl,
            });
          // The rubric is part of the role's requirements as Confluence shows them.
          else if (s.kind === "competency" && competencies.has(s.competencyId))
            sources.push({
              kind: "requirement",
              label: competencies.get(s.competencyId)!,
              url: pageUrl,
            });
          // Cited by the question writer and checked against the stored chunk (prep grounding).
          else if (s.kind === "kb_chunk" && teamChunks.has(s.chunkId))
            sources.push({ ...teamSource(teamChunks.get(s.chunkId)!), quote: s.quote });
        }
        // Items written before the role had team context (or by people) get full-text matches as
        // further reading instead.
        const relatedSources = sources.some((x) => x.kind === "team")
          ? []
          : await teamSourcesFor(scope, teamDoc?.id ?? null, `${item.question} ${item.why}`);
        items.push({
          id: item.id,
          canPropose:
            focus.status === "scheduled" &&
            item.origin === "ai" &&
            !item.pinned &&
            !item.editedAt &&
            item.sources.some((source) => {
              const chunk = source.kind === "kb_chunk" ? teamChunks.get(source.chunkId) : undefined;
              const current = chunk && currentByUrl.get(chunk.sourceLocation.url);
              return Boolean(chunk && current && current !== chunk.text);
            }),
          question: item.question,
          reason: item.why,
          competency:
            (item.targetType === "competency"
              ? competencies.get(item.targetId)
              : requirements.get(item.targetId)) ?? "",
          sources,
          relatedSources,
        });
      }
      const generatedAt = payload.plan.generatedAt;
      const contextChangedSincePrep =
        focus.status === "scheduled" &&
        Boolean(teamDoc && generatedAt && teamDoc.updatedAt.getTime() > Date.parse(generatedAt));
      plan = {
        status: toWorkStatus(payload.prepStatus.status),
        items,
        unavailableSources,
        contextChangedSincePrep,
        ...(focus.status === "scheduled" && proposal && proposal.revision === payload.plan.revision
          ? {
              proposal: {
                runId: proposal.runId,
                itemId: proposal.itemId,
                revision: proposal.revision,
                question: proposal.question,
                reason: proposal.why,
                sources: proposal.sources.flatMap((source): BriefSource[] => {
                  if (source.kind !== "kb_chunk") return [];
                  const chunk = teamChunks.get(source.chunkId);
                  return [
                    {
                      ...(chunk
                        ? teamSource(chunk)
                        : { kind: "team", label: "Unavailable", url: "" }),
                      quote: source.quote,
                    },
                  ];
                }),
              },
            }
          : {}),
      };
    } else {
      plan = { status: focus.prep ?? "none", items: [], unavailableSources: 0 };
    }
  }

  const { score } = await getApplicationScore(scope, role, application.id);
  const report = await reportFor(
    scope,
    role,
    interviews.map((i) => i.id),
  );

  return {
    candidate: { name: candidate?.fullName ?? "", headline, issueKey: link.issueKey },
    role: { title: jobRole?.title ?? "", pageId: pageLink?.pageId ?? "", url: pageLink?.url ?? "" },
    stage: stage?.label ?? "",
    cvAnalysis,
    plan,
    interviews: interviews.map((i) => ({ id: i.id, startsAt: i.scheduledAt, status: i.status })),
    // "Not assessed" is never zero: such lines carry `rating: null, assessed: false`, and no
    // confirmed score at all is `null`, not 0.
    score: score
      ? {
          value: score.score,
          coverage: score.coverage,
          breakdown: score.breakdown.map((b) => ({
            competency: b.label,
            weight: b.weight,
            rating: b.points,
            assessed: b.level !== null && b.level !== "not_assessed",
          })),
        }
      : null,
    report: { status: report?.status ?? "none", summary: report?.summary ?? "" },
    links: ribbyLinks(env.APP_URL, slug, scope.ctx.workspaceId, {
      candidateId: link.candidateId,
      interviewId: focus?.id ?? null,
    }),
  };
}

/* ----------------------------------------------------------------------------- prepare */

/**
 * "Prepare": with an interview to prepare for, generate its plan; without one, (re)run the CV
 * analysis against the role, which is what can be prepared before scheduling.
 */
export async function prepSources(scope: Scope, role: Role, issueId: string) {
  const { application } = await requireIssue(scope, role, issueId);
  const doc = await getTeamContextDocument(scope, application.jobRoleId);
  if (doc?.status !== "ready") return { sources: [] };
  const chunks = await listKbChunks(scope, doc.id);
  return {
    sources: chunks.flatMap(({ id, sourceLocation }) =>
      typeof sourceLocation.url === "string" ? [{ id, url: sourceLocation.url }] : [],
    ),
  };
}

export async function prepare(
  scope: Scope,
  role: Role,
  issueId: string,
  requestId: string,
  readableTeamChunkIds: string[],
  options?: { followUpRatingId?: string; proposeForItemId?: string },
): Promise<{ status: WorkStatus; target: "interview_plan" | "cv_analysis" }> {
  const { application } = await requireIssue(scope, role, issueId);
  const interviews = await interviewsOf(scope, role, application.id);
  const focus = focusInterview(interviews);
  let focusCompetencyId: string | undefined;
  if (options?.followUpRatingId) {
    const previous = await requireAssessmentFor(scope, role, issueId);
    const rating = (await getAssessmentDetail(scope, previous.id))?.ratings.find(
      (item) => item.id === options.followUpRatingId,
    );
    const level = rating?.confirmedLevel ?? rating?.proposedLevel;
    if (!rating?.competencyId || (level && level !== "not_assessed"))
      throw errors.conflict("Choose an unassessed competency from the scorecard.");
    if (!focus || focus.status !== "scheduled" || focus.id === previous.interviewId)
      throw errors.conflict(
        "Schedule a later interview in the Interview tab before preparing follow-ups.",
      );
    const competencies = await listCompetencies(scope, [focus.rubricVersionId]);
    focusCompetencyId = competencies.find(
      (item) => item.id === rating.competencyId || item.name === rating.label,
    )?.id;
    if (!focusCompetencyId)
      throw errors.conflict("The later round's rubric does not include that competency.");
  }
  if (options?.proposeForItemId && (!focus || focus.status !== "scheduled"))
    throw errors.conflict("Choose a question from a scheduled interview.");
  try {
    if (focus && focus.status === "scheduled") {
      const res = await generatePlan(
        scope,
        role,
        focus.id,
        focusCompetencyId ? { mode: "more", add: 2 } : { mode: "generate" },
        requestId,
        readableTeamChunkIds,
        { focusCompetencyId, proposeForItemId: options?.proposeForItemId },
      );
      return { status: toWorkStatus(res.prepStatus.status), target: "interview_plan" };
    }
    const res = await requestCvAnalysis(scope, role, application.id, requestId);
    return { status: toWorkStatus(res.prepStatus.status), target: "cv_analysis" };
  } catch (err) {
    // Already running: report that rather than fail, so a second click is harmless.
    if (isDomainError(err) && err.code === "PLAN_BUSY") {
      return {
        status: "running",
        target: focus?.status === "scheduled" ? "interview_plan" : "cv_analysis",
      };
    }
    throw err;
  }
}

export async function reviewTeamQuestion(
  scope: Scope,
  role: Role,
  issueId: string,
  input: {
    runId: string;
    revision: number;
    decision: "apply" | "dismiss";
    readableTeamChunkIds: string[];
  },
) {
  const { application } = await requireIssue(scope, role, issueId);
  const focus = focusInterview(await interviewsOf(scope, role, application.id));
  if (!focus || focus.status !== "scheduled")
    throw errors.conflict("The interview plan is no longer open.");
  if (!(await getPlan(scope, role, focus.id)).planVisible) throw errors.notFound("Plan");
  const plan = await getPlanForInterview(scope, focus.id, { forUpdate: true });
  const proposal = plan?.teamQuestionProposal;
  if (!plan || !proposal || proposal.runId !== input.runId)
    throw errors.conflict("The question proposal changed. Reload the plan.");
  if (plan.revision !== input.revision || proposal.revision !== input.revision)
    throw errors.conflict("The plan was edited. Reload the plan and request a new proposal.");
  if (input.decision === "apply") {
    const current = new Set(
      (await listTeamContextChunks(scope, application.jobRoleId)).map(({ id }) => id),
    );
    const readable = new Set(input.readableTeamChunkIds);
    if (
      proposal.sources.some(
        (source) =>
          source.kind === "kb_chunk" &&
          (!current.has(source.chunkId) || !readable.has(source.chunkId)),
      )
    )
      throw errors.conflict("The cited source changed or is unavailable. Request a new proposal.");
    const normalized = normalise(proposal.question);
    if (
      (await listPlanItems(scope, plan.id)).some(
        (item) => item.id !== proposal.itemId && item.normalisedText === normalized,
      )
    )
      throw errors.conflict("This question is already in the plan.");
    if (!(await applyAiTeamQuestion(scope, plan.id, proposal, normalized)))
      throw errors.conflict("This question was edited or pinned. Reload the plan.");
    await advancePlanRevision(scope, plan.id, input.revision);
  }
  await updatePlan(scope, plan.id, { teamQuestionProposal: null });
  await recordAudit(scope, {
    action: input.decision === "apply" ? "plan.proposal_applied" : "plan.proposal_dismissed",
    resourceType: "interview_plan",
    resourceId: plan.id,
    metadata: { interviewId: focus.id, planItemId: proposal.itemId, workflowRunId: proposal.runId },
  });
  return { decision: input.decision };
}

/* -------------------------------------------------------------------------- interviews */

export async function scheduleForIssue(
  scope: Scope,
  role: Role,
  input: {
    issueId: string;
    startsAt: string;
    durationMinutes: number;
    interviewerAccountId?: string;
    actorUserId: string;
  },
): Promise<{ interviewId: string; desktopUrl: string }> {
  const { application } = await requireIssue(scope, role, input.issueId);
  let interviewerId = input.actorUserId;
  if (input.interviewerAccountId) {
    const found = (await usersForAtlassianAccounts(scope, [input.interviewerAccountId])).get(
      input.interviewerAccountId,
    );
    // Only people who have opened Ribby in Jira or Confluence have a Ribby account to assign.
    if (!found) throw errors.notFound("Interviewer");
    interviewerId = found;
  }
  const [roundType] = await listRoundTypes(scope);
  if (!roundType) throw errors.conflict("Add an interview round type in Ribby first.");
  const { interview } = await scheduleInterview(
    scope,
    role,
    ScheduleInterview.parse({
      applicationId: application.id,
      roundType: roundType.key,
      scheduledAt: input.startsAt,
      plannedDurationMin: input.durationMinutes,
      interviewerIds: [interviewerId],
    }),
    { queuePrep: false },
  );
  return {
    interviewId: interview.id,
    desktopUrl: ribbyLinks(getEnv().APP_URL, "", scope.ctx.workspaceId, {
      interviewId: interview.id,
    }).desktop,
  };
}

/** Load a fictional transcript into the normal interview and assessment pipeline. */
export async function recordSampleInterview(
  scope: Scope,
  role: Role,
  issueId: string,
  transcript: string,
  actorId: string,
) {
  const { application, link } = await requireIssue(scope, role, issueId);
  const candidate = await getCandidate(scope, link.candidateId);
  if (!candidate?.fullName.startsWith("[Ribby demo] "))
    throw errors.notFound("Fictional candidate");
  if (!aiEnabled()) throw errors.aiNotConfigured();
  const turns = transcript
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const parsed = turns.map((line) => /^(Interviewer|Candidate):\s+(.+)$/i.exec(line));
  if (
    turns.length > 40 ||
    parsed.some((m) => !m || m[2]!.length > 1500) ||
    !parsed.some((m) => m?.[1]?.toLowerCase() === "candidate") ||
    !parsed.some((m) => m?.[1]?.toLowerCase() === "interviewer")
  ) {
    throw errors.validation({
      in: "body",
      issues: [
        {
          path: "transcript",
          message:
            "Use up to 40 lines beginning with Interviewer: or Candidate:. Include both speakers.",
        },
      ],
    });
  }
  const fingerprint = createHash("sha256").update(turns.join("\n")).digest("hex").slice(0, 24);
  const appVersion = `ribby-sample-${fingerprint}`;
  await scope.tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${application.id}, 0))`);
  const interviews = await interviewsOf(scope, role, application.id);
  for (const interview of interviews) {
    const sessions = await listSessionsForInterview(scope, interview.id);
    const prior = sessions.find(
      (session) => session.appVersion === appVersion && session.status === "completed",
    );
    if (prior) return prior.id;
  }
  const scheduled = interviews.find((interview) => interview.status === "scheduled");
  const interviewId =
    scheduled?.id ??
    (
      await scheduleForIssue(scope, role, {
        issueId,
        startsAt: new Date(Date.now() + 60_000).toISOString(),
        durationMinutes: 30,
        actorUserId: actorId,
      })
    ).interviewId;
  const { notice } = await getCaptureSettings(scope);
  const consent = await insertConsent(scope, {
    interviewId,
    noticeVersionId: notice.id,
    consentMode: notice.consentMode,
    outcome: "confirmed",
    candidateAgreement: notice.consentMode === "explicit_agreement" ? "agreed" : "not_asked",
    recordedBy: actorId,
  });
  const result = await startInterviewSession(scope, {
    interviewId,
    consentId: consent.id,
    userId: actorId,
    captureMode: "video_call",
    appVersion,
    device: { os: "browser", arch: "synthetic" },
  });
  if ("error" in result) throw errors.conflict("The sample session could not start.");
  const id = result.session.id;
  for (const [index, turn] of parsed.entries()) {
    const interviewer = turn![1]!.toLowerCase() === "interviewer";
    await insertSegment(scope, id, {
      seq: index + 1,
      channel: interviewer ? "mic" : "system",
      speaker: interviewer ? "interviewer" : "system",
      startMs: index * 12_000,
      endMs: index * 12_000 + 8_000,
      text: turn![2]!,
    });
  }
  await transitionSession(scope, id, "syncing", { reason: "ended" });
  await transitionSession(scope, id, "completed");
  return id;
}

export async function analyseSampleInterview(
  scope: Scope,
  role: Role,
  sessionId: string,
  requestId: string,
) {
  await scope.tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${sessionId}, 0))`);
  const run = await latestWorkflowRunFor(scope, "assessment.analyse", "sessionId", sessionId);
  if (run?.status === "queued" || run?.status === "running" || run?.status === "succeeded")
    return { status: toWorkStatus(run.status) };
  const result = await startSessionAssessment(scope, role, sessionId, {}, requestId);
  return { status: result.state === "running" ? "running" : "queued" };
}

/* ------------------------------------------------------------------------------ report */

function reportMarkdown(input: {
  candidate: string;
  role: string;
  approved: boolean;
  sections: {
    overview?: string;
    summary: string;
    strengths: { text: string }[];
    concerns: { text: string }[];
    jobFit: { text: string }[];
    openQuestions: { text: string }[];
    verdict?: string;
  };
  score: {
    value: number | null;
    coverage: number;
    lines: { label: string; level: string | null }[];
  } | null;
}): string {
  const s = input.sections;
  const list = (title: string, items: { text: string }[]) =>
    items.length ? [`## ${title}`, "", ...items.map((i) => `- ${i.text}`), ""] : [];
  const out = [
    `# Interview report: ${input.candidate}`,
    "",
    `Role: ${input.role}`,
    "",
    input.approved
      ? "_Approved by a person in Ribby._"
      : "_Draft written with AI. Not reviewed: a person must check and approve it in Ribby._",
    "",
  ];
  if (s.overview) out.push("## Overview", "", s.overview, "");
  out.push("## Summary", "", s.summary || "Insufficient evidence.", "");
  out.push(...list("Strengths", s.strengths), ...list("Concerns", s.concerns));
  out.push(...list("Fit with the role", s.jobFit), ...list("Open questions", s.openQuestions));
  if (s.verdict) out.push("## Assessment", "", s.verdict, "");
  if (input.score) {
    out.push(
      "## Score",
      "",
      input.score.value === null
        ? `Insufficient evidence (coverage ${Math.round(input.score.coverage * 100)}%).`
        : `${input.score.value}/100 (coverage ${Math.round(input.score.coverage * 100)}%), computed from rubric ratings.`,
      "",
      ...input.score.lines.map(
        (l) =>
          `- ${l.label}: ${l.level === null || l.level === "not_assessed" ? "not assessed" : l.level.replace(/_/g, " ")}`,
      ),
      "",
    );
  }
  return out.join("\n").trimEnd() + "\n";
}

export async function reportView(scope: Scope, role: Role, issueId: string) {
  const { link, application } = await requireIssue(scope, role, issueId);
  const interviews = await interviewsOf(scope, role, application.id);
  const report = await reportFor(
    scope,
    role,
    interviews.map((i) => i.id),
  );
  const { score } = await getApplicationScore(scope, role, application.id);
  const scoreOut = score ? { value: score.score, coverage: score.coverage } : null;
  if (!report) return { status: "none" as const, approved: false, markdown: "", score: scoreOut };
  const detail = await getAssessmentDetail(scope, report.assessmentId);
  // An older approval does not authorize publication of a newer draft.
  const approved = detail?.report?.status === "approved";
  // Hiring managers read approved reports only (spec 03 D7), as in the web app.
  if (!detail?.report || (isLimitedToAssignedRoles(role) && !approved)) {
    return { status: approved ? "approved" : "draft", approved, markdown: "", score: scoreOut };
  }
  const candidate = await getCandidate(scope, link.candidateId);
  const jobRole = await getRole(scope, application.jobRoleId);
  return {
    status: approved ? "approved" : "draft",
    approved,
    ...(approved ? { reportId: detail.report.id } : {}),
    markdown: reportMarkdown({
      candidate: candidate?.fullName ?? "",
      role: jobRole?.title ?? "",
      approved: detail.report.status === "approved",
      sections: detail.report.sections,
      score: score
        ? {
            value: score.score,
            coverage: score.coverage,
            lines: score.breakdown.map((b) => ({ label: b.label, level: b.level })),
          }
        : null,
    }),
    score: scoreOut,
  };
}

/* ------------------------------------------------------------------------------ rubric */

/**
 * The role's rubric as the Confluence card shows it: the latest version's competencies and where
 * it stands. "draft" means the latest version can be published from Confluence; "published"
 * means interviews can be scheduled on it; "drafting" means the AI drafter is running.
 */
export async function rubricCard(scope: Scope, role: Role, roleId: string) {
  const view = await getRubric(scope, role, roleId);
  const latest = view.latest;
  const running = view.aiDraft?.status === "queued" || view.aiDraft?.status === "running";
  const status: RubricStatus = running
    ? "drafting"
    : !latest
      ? "none"
      : latest.status === "draft"
        ? "draft"
        : "published";
  return {
    status,
    competencies: (latest?.competencies ?? []).map((c) => ({
      name: c.name,
      weight: c.defaultWeight,
      description: c.description,
    })),
  };
}

export type PublishedCompetency = { name: string; weight: number; description: string };

/** A competency from Forge as the rubric service stores it: every level described. */
function toCompetencyInput(c: PublishedCompetency) {
  const what = c.description || c.name;
  return {
    name: c.name,
    description: c.description,
    defaultWeight: Math.min(10, Math.max(1, Math.round(c.weight))),
    anchors: {
      below: `No example of ${c.name.toLowerCase()}.`,
      partially_meets: "General statements, no specific example.",
      meets: `A specific example: ${what}`.slice(0, 600),
      exceeds: "More than one such example, plus the trade-offs or limits they weighed.",
    },
  };
}

/**
 * Publish the role's rubric with the web app's own service (same checks: the latest, unlocked
 * draft with at least one competency). Publishing again is a no-op.
 *
 * With `competencies` (the rubric the interviewer published in Forge), a role without a
 * published rubric gets those competencies first, so the live interview never waits on, or
 * differs from, an AI draft made here.
 */
export async function publishRubricForPage(
  scope: Scope,
  role: Role,
  pageId: string,
  competencies?: PublishedCompetency[],
) {
  const { row } = await requireRoleForPage(scope, role, pageId);
  let [latest] = await listRubricVersions(scope, row.id);
  if (latest?.status !== "published" && competencies?.length) {
    if (!latest || latest.lockedAt) {
      await createRubricVersion(scope, role, row.id);
      [latest] = await listRubricVersions(scope, row.id);
    }
    if (latest) {
      await saveRubricDraft(
        scope,
        role,
        row.id,
        latest.id,
        SaveRubricInput.parse({ competencies: competencies.map(toCompetencyInput) }),
      );
    }
  }
  if (!latest) throw errors.conflict("This role has no rubric yet. Draft one first.");
  if (latest.status === "draft") await publishRubricVersion(scope, role, row.id, latest.id);
  return { rubric: await rubricCard(scope, role, row.id) };
}

/* -------------------------------------------------------------------------- assessment */

/** The current (not superseded) assessment of the application's latest reported interview. */
async function currentAssessmentFor(scope: Scope, role: Role, issueId: string) {
  const { application } = await requireIssue(scope, role, issueId);
  const interviews = await interviewsOf(scope, role, application.id);
  const report = await reportFor(
    scope,
    role,
    interviews.map((i) => i.id),
  );
  const assessment = report ? await getAssessment(scope, report.assessmentId) : null;
  return assessment;
}

/** The assessment to act on, or 404 when the candidate has none the caller can see. */
async function requireAssessmentFor(scope: Scope, role: Role, issueId: string) {
  const assessment = await currentAssessmentFor(scope, role, issueId);
  if (!assessment) throw errors.notFound("Assessment");
  return assessment;
}

const ratingPoints = (level: RatingLevel | null): number | null =>
  level && level !== "not_assessed" ? LEVEL_POINTS[level] : null;

/**
 * The human-review step as the Jira panel shows it. The web app's own view decides what the
 * caller may see: reviewers see the AI's proposals, hiring managers only an approved review.
 * `rating` is the level's points (25, 50, 75, 100), never a score: the score stays code's.
 */
export async function assessmentView(scope: Scope, role: Role, issueId: string) {
  const empty = { assessmentId: null, ratings: [], answers: [], report: null };
  const assessment = await currentAssessmentFor(scope, role, issueId);
  const { link, application } = await requireIssue(scope, role, issueId);
  if ((await getCandidate(scope, link.candidateId))?.fullName.startsWith("[Ribby demo] ")) {
    const interviews = await interviewsOf(scope, role, application.id);
    const sessions = (
      await Promise.all(
        interviews.slice(0, 10).map(({ id }) => listSessionsForInterview(scope, id)),
      )
    )
      .flat()
      .filter(
        (session) =>
          session.appVersion?.startsWith("ribby-sample-") && session.status === "completed",
      )
      .sort((a, b) => b.actualStartedAt.getTime() - a.actualStartedAt.getTime());
    const latest = sessions[0];
    if (latest && (!assessment || latest.actualStartedAt > assessment.createdAt)) {
      const sample = await getSessionAssessment(scope, role, latest.id);
      if (sample.state === "queued" || sample.state === "running" || sample.state === "failed")
        return { status: sample.state, ...empty };
    }
  }
  if (!assessment) return { status: "none" as const, ...empty };
  const payload = await getSessionAssessment(scope, role, assessment.sessionId);
  const a = payload.assessment;
  if (!a) return { status: payload.state, ...empty };
  const report = a.report ? await reportView(scope, role, issueId) : null;
  return {
    status: payload.state,
    assessmentId: a.id,
    ratings: a.ratings.map((r) => {
      const level = r.confirmed ?? r.proposed;
      return {
        id: r.id,
        competency: r.label,
        level,
        rating: ratingPoints(level),
        assessed: level !== null && level !== "not_assessed",
        // ADR-030: the AI's level counts until a person acts (no `confirmedBy`); `confirmed` says
        // whether a person has confirmed or changed it.
        confirmed: r.confirmedBy !== null,
        evidence: r.evidence.map((e) => ({ quote: e.evidence.quote, source: e.evidence.kind })),
        // A person's reason when they changed the level, else the AI's rationale.
        reason: r.changeReason ?? r.rationale,
      };
    }),
    answers: a.answers.map((x) => ({
      id: x.id,
      question: x.question,
      verdict: x.verdict,
      quote: x.quote,
    })),
    report: a.report
      ? {
          status: toReportStatus(a.report.status),
          summary: a.report.sections.summary,
          markdown: report?.markdown ?? "",
        }
      : null,
  };
}

/** Points → rubric level; null means "Not assessed". Anything else is refused. */
function levelFor(rating: number | null): RatingLevel {
  if (rating === null) return "not_assessed";
  const level = (Object.keys(LEVEL_POINTS) as (keyof typeof LEVEL_POINTS)[]).find(
    (l) => LEVEL_POINTS[l] === rating,
  );
  if (!level)
    throw errors.validation({
      in: "body",
      issues: [{ path: "rating", message: "Use 25, 50, 75 or 100, or null for not assessed" }],
    });
  return level;
}

/**
 * Confirm a rating as proposed (no `rating`) or change it (with a reason when it differs), with
 * the web app's `confirmAssessmentRating`: same reviewer check, same reason rule, same frozen
 * approved review. Opening is recorded as part of confirming, as in the web app.
 */
export async function rateForIssue(
  scope: Scope,
  role: Role,
  issueId: string,
  ratingId: string,
  body: { rating?: number | null; reason?: string },
) {
  const assessment = await requireAssessmentFor(scope, role, issueId);
  let level: RatingLevel;
  if (body.rating === undefined) {
    const detail = await getAssessmentDetail(scope, assessment.id);
    const rating = detail?.ratings.find((r) => r.id === ratingId);
    if (!rating) throw errors.notFound("Rating");
    if (!rating.proposedLevel)
      throw errors.validation({
        in: "body",
        issues: [{ path: "rating", message: "There's no proposed level to confirm; choose one" }],
      });
    level = rating.proposedLevel as RatingLevel;
  } else {
    level = levelFor(body.rating);
  }
  await confirmAssessmentRating(scope, role, assessment.id, ratingId, {
    level,
    ...(body.reason ? { reason: body.reason } : {}),
  });
  return assessmentView(scope, role, issueId);
}

/**
 * "Accept all" with the web app's rule (FR-611): every rating must have been opened first. The
 * panel says which ratings it showed opened (`opened`), as the web app's open calls do; those are
 * recorded with `openRating` (reviewer check included) before accepting. Since ADR-030 the AI's
 * levels already count, so the web app's accept-all has nothing to fill; here the person's
 * sign-off is recorded too: each rating no person has acted on is confirmed at its proposed level
 * with `confirmAssessmentRating` (same checks and audit as confirming one by one).
 */
export async function acceptAllForIssue(
  scope: Scope,
  role: Role,
  issueId: string,
  opened: readonly string[],
) {
  const assessment = await requireAssessmentFor(scope, role, issueId);
  for (const ratingId of new Set(opened)) await openRating(scope, role, assessment.id, ratingId);
  await acceptAllAssessmentRatings(scope, role, assessment.id);
  const detail = await getAssessmentDetail(scope, assessment.id);
  for (const r of detail?.ratings ?? []) {
    if (r.confirmedBy !== null || !r.proposedLevel) continue;
    await confirmAssessmentRating(scope, role, assessment.id, r.id, {
      level: r.proposedLevel as RatingLevel,
    });
  }
  return assessmentView(scope, role, issueId);
}

/**
 * Approve the report with the web app's `approveAssessmentReport` (every rating confirmed; the
 * approved version is frozen). `revision` guards against approving a report someone changed
 * after the panel loaded it; without it the current revision is approved.
 */
export async function approveReportForIssue(
  scope: Scope,
  role: Role,
  issueId: string,
  revision: number | undefined,
) {
  const assessment = await requireAssessmentFor(scope, role, issueId);
  const detail = await getAssessmentDetail(scope, assessment.id);
  if (!detail?.report) throw errors.conflict("There's no report to approve yet.");
  await approveAssessmentReport(scope, role, assessment.id, {
    revision: revision ?? detail.report.revision,
  });
  return assessmentView(scope, role, issueId);
}
