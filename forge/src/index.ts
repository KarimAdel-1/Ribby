import Resolver from "@forge/resolver";
import { EngineError } from "./backend/engine";
import * as svc from "./backend/service";
import { parseIssueKeys } from "./shared/text";
import { nextStepOf } from "./shared/next-step";
import type { Brief } from "./shared/types";
import { ensureSchema } from "./backend/runtime";
import { advanceDemo, publishDemoRubric, setTeamworkQueryKey } from "./backend/demo";

// ── UI resolvers (issue panel, hiring page, admin page, Confluence macro and action) ────────

const resolver = new Resolver();

/** Errors reach the UI as a message, never a stack trace. */
function guard<P, R>(fn: (payload: P, accountId?: string) => Promise<R>) {
  return async ({ payload, context }: { payload: P; context: { accountId?: string } }) => {
    try {
      await ensureSchema();
      return { ok: true as const, data: await fn(payload, context.accountId) };
    } catch (e) {
      const message =
        e instanceof EngineError || e instanceof Error ? e.message : "Something went wrong.";
      console.error("resolver failed", message);
      return { ok: false as const, error: message };
    }
  };
}

resolver.define(
  "connect",
  guard(async (p: { siteUrl: string; displayName?: string }) =>
    svc.connect(p.siteUrl, p.displayName),
  ),
);
resolver.define(
  "settings",
  guard(async () => svc.getSettings()),
);
resolver.define(
  "saveSettings",
  guard(async (p: { hiringProjectKey: string }) =>
    svc.saveSettings({ hiringProjectKey: p.hiringProjectKey }),
  ),
);
resolver.define(
  "projects",
  guard(async () => (await import("./backend/atlassian")).listProjects()),
);
resolver.define(
  "advanceDemo",
  guard(async (p: { projectKey: string; pageId: string }) => advanceDemo(p.projectKey, p.pageId)),
);
resolver.define(
  "publishDemoRubric",
  guard(async (p: { projectKey: string; pageId: string }) =>
    publishDemoRubric(p.projectKey, p.pageId),
  ),
);
resolver.define(
  "setTeamworkQueryKey",
  guard(async (p: { queryKey: string }) => setTeamworkQueryKey(p.queryKey)),
);
resolver.define(
  "roles",
  guard(async () => svc.listRoles()),
);

resolver.define(
  "panel",
  guard(async (p: { issueKey: string }) => svc.panel(p.issueKey)),
);
resolver.define(
  "linkRole",
  guard(async (p: { issueKey: string; pageId: string }) => svc.linkRole(p.issueKey, p.pageId)),
);
resolver.define(
  "startLive",
  guard(async (p: { issueKey: string }) => (await import("./backend/live")).startLive(p.issueKey)),
);
resolver.define(
  "liveStatus",
  guard(async (p: { issueKey: string }) => (await import("./backend/live")).liveStatus(p.issueKey)),
);
resolver.define(
  "rolePages",
  guard(async (p: { query?: string }) => svc.rolePageCandidates(p.query ?? "")),
);
resolver.define(
  "createRoleAndLink",
  guard(async (p: { issueKey: string; pageId: string; spaceKey?: string }) =>
    svc.createRoleAndLink(p.issueKey, p.pageId, p.spaceKey),
  ),
);
resolver.define(
  "sync",
  guard(async (p: { issueKey: string }) => svc.syncCandidate(p.issueKey)),
);
resolver.define(
  "prepare",
  guard(async (p: { issueKey: string; followUpRatingId?: string; proposeForItemId?: string }) =>
    svc.prepare(p.issueKey, {
      followUpRatingId: p.followUpRatingId,
      proposeForItemId: p.proposeForItemId,
    }),
  ),
);
resolver.define(
  "reviewTeamQuestion",
  guard(
    async (p: {
      issueKey: string;
      runId: string;
      revision: number;
      decision: "apply" | "dismiss";
    }) =>
      svc.reviewTeamQuestion(p.issueKey, {
        runId: p.runId,
        revision: p.revision,
        decision: p.decision,
      }),
  ),
);
resolver.define(
  "schedule",
  guard(async (p: { issueKey: string; startsAt: string; durationMinutes: number }, accountId) =>
    svc.schedule(p.issueKey, p.startsAt, p.durationMinutes, accountId),
  ),
);
resolver.define(
  "publishReport",
  guard(async (p: { issueKey: string }) => svc.publishReport(p.issueKey)),
);
resolver.define(
  "submitTranscript",
  guard(async (p: { issueKey: string; transcript: string }) =>
    svc.submitTranscript(p.issueKey, p.transcript),
  ),
);
resolver.define(
  "compare",
  guard(async (p: { issueKeys: string[] }) => svc.compareKeys(p.issueKeys)),
);
resolver.define(
  "workspace",
  guard(async () => svc.workspace()),
);
resolver.define(
  "addCandidate",
  guard(
    async (p: {
      name: string;
      email?: string;
      projectKey?: string;
      rolePageId?: string;
      requestId?: string;
    }) => svc.addCandidate(p),
  ),
);
resolver.define(
  "separateSpeakers",
  guard(async (p: { transcript: string }) => {
    const text = p.transcript.trim();
    if (text.length > 120_000)
      throw new Error("That transcript is too long. Keep it under 120,000 characters.");
    const { separateSpeakers } = await import("./backend/speakers");
    return { transcript: await separateSpeakers(text) };
  }),
);
resolver.define(
  "setRoleHiringProject",
  guard(async (p: { pageId: string; projectKey: string | null }) =>
    svc.setRoleHiringProject(p.pageId, p.projectKey),
  ),
);
resolver.define(
  "spaces",
  guard(async () => svc.listSpaces()),
);
resolver.define(
  "writeRole",
  guard(async (p: Parameters<typeof svc.writeRole>[0]) => svc.writeRole(p)),
);
resolver.define(
  "createRole",
  guard(async (p: { pageId: string; spaceKey?: string }) => svc.createRole(p.pageId, p.spaceKey)),
);
resolver.define(
  "overview",
  guard(async (p: { projectKey?: string }) => svc.hiringOverview(p.projectKey)),
);

resolver.define(
  "assessment",
  guard(async (p: { issueKey: string }) => svc.assessment(p.issueKey)),
);
resolver.define(
  "confirmRating",
  guard(
    async (p: {
      issueKey: string;
      ratingId: string;
      change?: { rating: number | null; reason: string };
    }) => svc.confirmRating(p.issueKey, p.ratingId, p.change),
  ),
);
resolver.define(
  "acceptAllRatings",
  guard(async (p: { issueKey: string; opened?: string[] }) =>
    svc.acceptAllRatings(p.issueKey, p.opened ?? []),
  ),
);
resolver.define(
  "approveReport",
  guard(async (p: { issueKey: string }) => svc.approveReport(p.issueKey)),
);
resolver.define(
  "publishRubric",
  guard(async (p: { pageId: string }) => svc.publishRubric(p.pageId)),
);

resolver.define(
  "setRoleTeamProject",
  guard(async (p: { pageId: string; projectKey: string | null; wiki: string }) =>
    svc.setRoleTeamProject(p.pageId, p.projectKey, p.wiki),
  ),
);
resolver.define(
  "removeRole",
  guard(async (p: { pageId: string }) =>
    (await import("./backend/engine")).engine.removeRole(p.pageId),
  ),
);
resolver.define(
  "stages",
  guard(async (p: { issueKey: string }) => svc.stages(p.issueKey)),
);
resolver.define(
  "moveStage",
  guard(async (p: { issueKey: string; transitionId: string; note?: string }) =>
    svc.moveStage(p.issueKey, p.transitionId, p.note),
  ),
);
resolver.define(
  "activity",
  guard(async (p: { issueKey: string }) => svc.activity(p.issueKey)),
);
resolver.define(
  "addNote",
  guard(async (p: { issueKey: string; text: string }) => svc.addNote(p.issueKey, p.text)),
);
resolver.define(
  "removeCandidate",
  guard(async (p: { issueKey: string }) => svc.removeCandidate(p.issueKey)),
);
resolver.define(
  "addQuestion",
  guard(
    async (p: { issueKey: string; question: string; keyPoints?: string[]; competency?: string }) =>
      svc.addQuestion(p.issueKey, p),
  ),
);
resolver.define(
  "editQuestion",
  guard(async (p: { issueKey: string; itemId: string; question: string; keyPoints?: string[] }) =>
    svc.editQuestion(p.issueKey, p.itemId, p),
  ),
);
resolver.define(
  "deleteQuestion",
  guard(async (p: { issueKey: string; itemId: string }) =>
    svc.deleteQuestion(p.issueKey, p.itemId),
  ),
);
resolver.define(
  "addFromBank",
  guard(async (p: { issueKey: string; bankId: string }) => svc.addFromBank(p.issueKey, p.bankId)),
);
resolver.define(
  "questionBank",
  guard(async () => (await import("./backend/engine")).engine.listBank()),
);
resolver.define(
  "saveBankQuestion",
  guard(async (p: { id?: string; question: string; keyPoints?: string[]; competency?: string }) => {
    const { engine } = await import("./backend/engine");
    await engine.saveBankQuestion(p);
    return engine.listBank();
  }),
);
resolver.define(
  "deleteBankQuestion",
  guard(async (p: { id: string }) => {
    const { engine } = await import("./backend/engine");
    await engine.deleteBankQuestion(p.id);
    return engine.listBank();
  }),
);
resolver.define(
  "editRequirements",
  guard(
    async (p: {
      pageId: string;
      requirements: { text: string; priority: "must" | "nice" }[];
      wiki: string;
    }) => svc.editRequirements(p.pageId, p.requirements, p.wiki),
  ),
);
resolver.define(
  "saveRubric",
  guard(
    async (p: {
      pageId: string;
      competencies: { name: string; weight: number; description: string }[];
    }) => svc.saveRubric(p.pageId, p.competencies),
  ),
);
resolver.define(
  "roleCard",
  guard(async (p: { pageId: string }) => svc.roleCard(p.pageId)),
);
resolver.define(
  "useAsRole",
  guard(
    async (p: {
      pageId: string;
      wiki: string;
      spaceKey?: string;
      teamProjectKey?: string;
      teamSpaceKey?: string;
    }) => svc.useAsRole(p),
  ),
);
resolver.define(
  "refreshTeamContext",
  guard(async (p: { pageId: string; wiki: string }) => {
    const role = await svc.getRole(p.pageId);
    if (!role) throw new Error("This page isn't a Ribby role yet.");
    return (await import("./backend/service")).refreshTeamContext(role, p.wiki);
  }),
);

export const uiResolver = resolver.getDefinitions();

// ── Jira trigger: keep Ribby in step with the hiring board ──────────────────────────────────

type IssueEvent = {
  eventType: string;
  issue: { id: string; key: string; fields?: { project?: { key?: string } } };
  changelog?: { items?: { field: string; toString?: string | null }[] };
};

/**
 * A new candidate or a new CV syncs to Ribby; a status change becomes a stage move. A person moved
 * the work item; Ribby only follows it (the AI never changes a stage). A deleted work item takes the
 * candidate's Ribby data with it.
 */
export async function onIssueEvent(event: IssueEvent) {
  try {
    await ensureSchema();
    const projects = await svc.hiringProjects();
    const project = event.issue.fields?.project?.key;
    if (!projects.length || (project && !projects.includes(project))) return;
    if (event.eventType === "avi:jira:deleted:issue") {
      const { engine } = await import("./backend/engine");
      const { kvs } = await import("@forge/kvs");
      await engine.forgetCandidate(event.issue.id);
      await kvs.delete(`live-interview:${event.issue.id}`).catch(() => {});
      await kvs.delete(`demo-candidate:${event.issue.id}`).catch(() => {});
      return;
    }
    const items = event.changelog?.items ?? [];
    const status = items.find((i) => i.field === "status");
    const touchesCandidate =
      event.eventType === "avi:jira:created:issue" ||
      items.some((i) => ["Attachment", "summary", "description"].includes(i.field));
    if (touchesCandidate) await svc.syncCandidate(event.issue.id, "app");
    if (status?.toString) {
      const { engine } = await import("./backend/engine");
      await engine.stage(event.issue.id, status.toString).catch(() => {});
    }
  } catch (e) {
    console.error("issue sync failed", e instanceof Error ? e.message : e);
  }
}

// ── Rovo actions (also the MCP tools) ───────────────────────────────────────────────────────

type ActionPayload = {
  issueKey?: string;
  issueKeys?: string;
  roleTitle?: string;
  allRoles?: boolean | string;
  context?: { jira?: { issueKey?: string } };
};

const issueFrom = (p: ActionPayload) => p.issueKey?.trim() || p.context?.jira?.issueKey;

async function action<T>(fn: () => Promise<T>): Promise<T | { error: string }> {
  try {
    await ensureSchema();
    return await fn();
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Ribby couldn't complete that." };
  }
}

/** A compact, citation-preserving view of the brief for the agent. */
export function briefForAgent(b: Brief) {
  return {
    candidate: b.candidate,
    role: b.role,
    stage: b.stage,
    cvAnalysis: b.cvAnalysis,
    questionPlan: b.plan,
    score: b.score
      ? {
          ...b.score,
          note: "Computed from rubric ratings. AI-proposed ratings may count in a draft. Unassessed competencies are excluded.",
        }
      : { value: null, note: "There is no available score yet." },
    report: b.report,
    links: b.links,
    rules:
      "Ribby drafts, people decide. Do not rank, reject, shortlist or recommend hiring anyone.",
  };
}

export const actionCandidateBrief = (p: ActionPayload) =>
  action(async () => {
    const key = issueFrom(p);
    if (!key) return { error: "Which candidate? Give a work item key such as HIRE-12." };
    const res = await svc.panel(key);
    if (res.state === "no-role")
      return {
        error: `${key} isn't linked to a role yet. Open its Ribby panel and pick the role.`,
      };
    if (res.state === "role-not-ready")
      return {
        error: `${key}'s role page isn't a Ribby role yet. Open it in Confluence and choose ••• → Use as Ribby role.`,
      };
    return briefForAgent(res.brief);
  });

export const actionPrepareInterview = (p: ActionPayload) =>
  action(async () => {
    const key = issueFrom(p);
    if (!key) return { error: "Which candidate? Give a work item key such as HIRE-12." };
    const res = await svc.prepare(key);
    return {
      status: res.status,
      message: `Ribby is preparing the interview for ${key}. The plan appears in its Ribby panel in about a minute.`,
    };
  });

export const actionRolePipeline = (p: ActionPayload) =>
  action(async () => {
    const all = p.allRoles === true || String(p.allRoles ?? "").toLowerCase() === "true";
    if (all || (!issueFrom(p) && !p.roleTitle?.trim())) {
      const roles = await svc.allRolePipelines();
      return {
        roles: roles.map(({ role, pipeline }) => ({
          role: role.title,
          roleUrl: role.url,
          candidates: pipeline.candidates.map((c) => ({ ...c, nextStep: nextStepOf(c) })),
        })),
        rules: "Listed, not ranked. nextStep is what the hiring team does next for that candidate.",
      };
    }
    const res = await svc.rolePipelineFor(issueFrom(p), p.roleTitle);
    if (!res)
      return {
        error: "I couldn't find that role. Name the role or give a candidate's work item key.",
      };
    return {
      role: res.role?.title,
      roleUrl: res.role?.url,
      candidates: res.pipeline.candidates.map((c) => ({ ...c, nextStep: nextStepOf(c) })),
      rules: "Listed, not ranked. nextStep is what the hiring team does next for that candidate.",
    };
  });

export const actionCompare = (p: ActionPayload) =>
  action(async () => {
    const keys = parseIssueKeys(p.issueKeys ?? "");
    if (keys.length < 2 || keys.length > 5)
      return { error: "Give 2 to 5 candidate work item keys from the same role." };
    return { ...(await svc.compareKeys(keys)), rules: "Differences only; no winner is named." };
  });

export const actionTeamContext = (p: ActionPayload) =>
  action(async () => {
    const res = await svc.rolePipelineFor(issueFrom(p), p.roleTitle);
    if (!res?.role) return { error: "I couldn't find the role for that candidate." };
    const { engine } = await import("./backend/engine");
    const view = await engine.getRole(res.role.pageId);
    return {
      role: res.role.title,
      team: {
        jiraProject: res.role.teamProjectKey ?? null,
        confluenceSpace: res.role.teamSpaceKey ?? null,
      },
      requirements: view.role.requirements,
      teamContext: view.teamContext,
    };
  });

// ── Forge SQL schema and the AI job queue ───────────────────────────────────────────────────

export { enqueueMigration, runMigration, onJob } from "./backend/runtime";
