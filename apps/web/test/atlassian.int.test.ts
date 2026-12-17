// Bridge on, with the dev headers standing in for the Forge token (forge-bridge-api.md: local and
// test only). AI on: the web app only starts runs; the CV analysis is executed below with the
// fake provider, so no model is called.
process.env.ATLASSIAN_BRIDGE_DEV_SECRET = "test-bridge-secret-0123456789";
process.env.OPENAI_API_KEY = "test-key-never-sent";

import { randomUUID } from "node:crypto";
import {
  createAiRuntime,
  createFakeLiveProvider,
  PROMPTS_DIR,
  TIERS,
  type ModelConfig,
} from "@ii/ai";
import { FakeLlmProvider, type FakeStep } from "@ii/ai/testing";
import {
  countAtlassianAccounts,
  createDatabase,
  deleteMembership,
  finishWorkflowRun,
  findAtlassianInstallation,
  getApplication,
  getAtlassianAccount,
  getCaptureSettings,
  getMembership,
  insertAssessment,
  insertConsent,
  insertDocument,
  insertProfile,
  insertRubricVersion,
  latestWorkflowRunFor,
  listAuditEvents,
  listCompetencies,
  listIssueLinks,
  listInterviews,
  listSessionsForInterview,
  listRequirements,
  listRubricVersions,
  listTeamContextChunks,
  replaceCompetencies,
  setAiLimits,
  startInterviewSession,
  transitionSession,
  updateDocument,
  updateWorkflowRunStatus,
  withWorkspace,
  type NewAssessment,
} from "@ii/database";
import { CV_MIME } from "@ii/shared";
import { buildKey } from "@ii/storage";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import * as ratingRoute from "@/app/api/atlassian/v1/candidates/[issueId]/assessment/ratings/[ratingId]/route";
import * as acceptAllRoute from "@/app/api/atlassian/v1/candidates/[issueId]/assessment/ratings/accept-all/route";
import * as assessmentRoute from "@/app/api/atlassian/v1/candidates/[issueId]/assessment/route";
import * as briefRoute from "@/app/api/atlassian/v1/candidates/[issueId]/brief/route";
import * as interviewsRoute from "@/app/api/atlassian/v1/candidates/[issueId]/interviews/route";
import * as prepareRoute from "@/app/api/atlassian/v1/candidates/[issueId]/prepare/route";
import * as approveRoute from "@/app/api/atlassian/v1/candidates/[issueId]/report/approve/route";
import * as reportRoute from "@/app/api/atlassian/v1/candidates/[issueId]/report/route";
import * as stageRoute from "@/app/api/atlassian/v1/candidates/[issueId]/stage/route";
import * as candidateSyncRoute from "@/app/api/atlassian/v1/candidates/sync/route";
import * as installRoute from "@/app/api/atlassian/v1/install/route";
import * as compareRoute from "@/app/api/atlassian/v1/roles/[pageId]/compare/route";
import * as pipelineRoute from "@/app/api/atlassian/v1/roles/[pageId]/pipeline/route";
import * as roleRoute from "@/app/api/atlassian/v1/roles/[pageId]/route";
import * as publishRoute from "@/app/api/atlassian/v1/roles/[pageId]/rubric/publish/route";
import * as teamRoute from "@/app/api/atlassian/v1/roles/[pageId]/team-context/route";
import * as roleSyncRoute from "@/app/api/atlassian/v1/roles/sync/route";
import type { RouteHandler } from "@/server/api/with-api";
import { getBriefing } from "@/server/services/live-sessions";
import { call } from "./helpers";
import { CLAIM_FACT_ID, CV_TEXT, PROFILE_DATA } from "./interview-fixtures";

/**
 * The Atlassian bridge against a real PostgreSQL: provisioning is idempotent (also under
 * concurrent first calls), two installations can't see each other's rows, and a Confluence role
 * plus a Jira candidate flow through to the brief.
 */

const urls = inject("db");
const app = createDatabase(urls.appUrl, { max: 6 });
const SECRET = process.env.ATLASSIAN_BRIDGE_DEV_SECRET!;

type Site = { installation: string; cloud: string; host: string };
const newSite = (): Site => {
  const id = randomUUID();
  return {
    installation: `ari:cloud:ecosystem::installation/${id}`,
    cloud: randomUUID(),
    host: `site-${id.slice(0, 8)}.atlassian.net`,
  };
};

type BridgeCall = {
  as?: string | null;
  params?: Record<string, string>;
  body?: unknown;
  method?: string;
  headers?: Record<string, string>;
};

function bridge(handler: RouteHandler, site: Site, opts: BridgeCall = {}) {
  const headers: Record<string, string> = {
    "x-ribby-dev-secret": SECRET,
    "x-ribby-dev-installation": site.installation,
    "x-ribby-dev-cloud": site.cloud,
    ...opts.headers,
  };
  // `as: null` is an app call (a Forge trigger): no account header.
  if (opts.as !== null) headers["x-ribby-dev-account"] = opts.as ?? "acct-owner";
  return call(handler, {
    method: opts.method ?? (opts.body === undefined ? "GET" : "POST"),
    path: "/api/atlassian/v1/test",
    params: opts.params,
    body: opts.body,
    headers,
  });
}

const install = (site: Site, as?: string | null) =>
  bridge(installRoute.POST, site, {
    as,
    method: "POST",
    body: { siteUrl: `https://${site.host}`, actor: { displayName: `Person ${as}` } },
  });

const sys = (workspaceId: string) => ({ workspaceId, userId: null });

async function roleOf(workspaceId: string, accountId: string) {
  const link = await withWorkspace(app.db, sys(workspaceId), (s) =>
    getAtlassianAccount(s, accountId),
  );
  if (!link) return null;
  return (await getMembership(app.db, link.userId, workspaceId))?.role ?? null;
}

const ROLE_PAGE_TEXT = [
  "Backend Engineer",
  "About the role",
  "Build the order platform.",
  "Requirements",
  "- PostgreSQL schema design",
  "- Mentoring",
  "Nice to have",
  "- Kafka",
].join("\n");

const syncRole = (site: Site, pageId: string, title = "Backend Engineer") =>
  bridge(roleSyncRoute.POST, site, {
    body: {
      pageId,
      title,
      url: `https://${site.host}/wiki/spaces/HR/pages/${pageId}`,
      bodyText: ROLE_PAGE_TEXT,
    },
  });

const syncCandidate = (site: Site, issueId: string, pageId: string, as?: string | null) =>
  bridge(candidateSyncRoute.POST, site, {
    as,
    body: {
      issueId,
      issueKey: `HIRE-${issueId}`,
      url: `https://${site.host}/browse/HIRE-${issueId}`,
      name: "Ada Example",
      email: "ada@example.com",
      rolePageId: pageId,
      statusName: "To Do",
    },
  });

afterAll(async () => {
  await app.close();
});

/* ------------------------------------------------------------------------------ auth */

describe("authentication", () => {
  it("refuses a call without the token or the dev secret", async () => {
    const site = newSite();
    const res = await bridge(installRoute.POST, site, {
      method: "POST",
      body: {},
      headers: { "x-ribby-dev-secret": "wrong-secret-0000000000" },
    });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHENTICATED");
    expect(await findAtlassianInstallation(app.db, site.installation)).toBeNull();
  });
});

/* ---------------------------------------------------------------------- provisioning */

describe("provisioning", () => {
  it("creates one workspace per installation, named after the site; repeat calls reuse it", async () => {
    const site = newSite();
    const first = await install(site, "acct-owner");
    expect(first.status).toBe(200);
    const again = await install(site, "acct-owner");
    expect(again.body.workspaceId).toBe(first.body.workspaceId);
    expect(first.body.ribbyUrl).toMatch(
      /^http:\/\/localhost:3000\/app\/site-[0-9a-f]{8}-atlassian-net$/,
    );
    expect(await findAtlassianInstallation(app.db, site.installation)).toBe(first.body.workspaceId);
    expect(await roleOf(first.body.workspaceId, "acct-owner")).toBe("owner");
    const accounts = await withWorkspace(
      app.db,
      sys(first.body.workspaceId),
      countAtlassianAccounts,
    );
    expect(accounts).toBe(1);
  });

  it("later accounts become recruiters; the first stays the only owner", async () => {
    const site = newSite();
    const ws = (await install(site, "acct-a")).body.workspaceId as string;
    await install(site, "acct-b");
    await install(site, "acct-b");
    expect(await roleOf(ws, "acct-a")).toBe("owner");
    expect(await roleOf(ws, "acct-b")).toBe("recruiter");
  });

  it("concurrent first calls end with one workspace and one owner", async () => {
    const site = newSite();
    const accounts = ["c1", "c2", "c3", "c4", "c5"];
    const results = await Promise.all(accounts.map((a) => install(site, a)));
    expect(results.map((r) => r.status)).toEqual(accounts.map(() => 200));
    const ids = new Set(results.map((r) => r.body.workspaceId));
    expect(ids.size).toBe(1);
    const ws = [...ids][0] as string;
    const roles = await Promise.all(accounts.map((a) => roleOf(ws, a)));
    expect(roles.filter((r) => r === "owner")).toHaveLength(1);
    expect(roles.filter((r) => r === "recruiter")).toHaveLength(4);
  });

  it("refuses a token whose cloud doesn't match the installation's site", async () => {
    const site = newSite();
    await install(site, "acct-owner");
    const res = await install({ ...site, cloud: randomUUID() }, "acct-owner");
    expect(res.status).toBe(403);
  });

  it("keeps an account whose membership was removed in Ribby out", async () => {
    const site = newSite();
    const ws = (await install(site, "acct-owner")).body.workspaceId as string;
    await install(site, "acct-gone");
    const link = await withWorkspace(app.db, sys(ws), (s) => getAtlassianAccount(s, "acct-gone"));
    const membership = await getMembership(app.db, link!.userId, ws);
    await withWorkspace(app.db, sys(ws), (s) => deleteMembership(s, membership!.membershipId));
    const res = await install(site, "acct-gone");
    expect(res.status).toBe(403);
    expect(await getMembership(app.db, link!.userId, ws)).toBeNull();
  });

  it("app calls (no user) are refused before a person set the site up, and on user-only routes", async () => {
    const site = newSite();
    const early = await syncCandidate(site, "1", "1", null);
    expect(early.status).toBe(409);
    expect(await findAtlassianInstallation(app.db, site.installation)).toBeNull();
    await install(site, "acct-owner");
    const userOnly = await install(site, null);
    expect(userOnly.status).toBe(401);
  });

  it("app calls act as one recruiter-level 'Ribby for Jira' user and are audited as the app", async () => {
    const site = newSite();
    const ws = (await install(site, "acct-owner")).body.workspaceId as string;
    expect((await syncRole(site, "500")).status).toBe(200);
    const first = await syncCandidate(site, "900", "500", null);
    expect(first.status).toBe(200);
    const second = await syncCandidate(site, "900", "500", null);
    expect(second.body.applicationId).toBe(first.body.applicationId);
    const appLink = await withWorkspace(app.db, sys(ws), (s) =>
      getAtlassianAccount(s, "ribby:app"),
    );
    expect(appLink).not.toBeNull();
    expect((await getMembership(app.db, appLink!.userId, ws))?.role).toBe("recruiter");
    const { events } = await withWorkspace(app.db, sys(ws), (s) =>
      listAuditEvents(s, { limit: 200 }),
    );
    const appCalls = events.filter((e) => e.action === "atlassian.app_call");
    expect(appCalls).toHaveLength(2);
    expect(appCalls.every((e) => e.actorUserId === appLink!.userId)).toBe(true);
    expect(appCalls[0]!.metadata).toMatchObject({ actor: "app" });
    const created = events.find((e) => e.action === "candidate.created");
    expect(created?.actorUserId).toBe(appLink!.userId);
  });
});

/* ------------------------------------------------------------------------ isolation */

describe("tenant isolation between installations", () => {
  const A = newSite();
  const B = newSite();
  let wsA: string;
  let wsB: string;

  beforeAll(async () => {
    wsA = (await install(A)).body.workspaceId;
    wsB = (await install(B)).body.workspaceId;
    // The same Confluence page ID on both sites: each gets its own role.
    await syncRole(A, "100", "Role on A");
    await syncRole(B, "100", "Role on B");
    expect((await syncCandidate(A, "200", "100")).status).toBe(200);
  });

  it("the same page ID maps to a different role per installation", async () => {
    const a = await bridge(roleRoute.GET, A, { params: { pageId: "100" } });
    const b = await bridge(roleRoute.GET, B, { params: { pageId: "100" } });
    expect(a.body.role.title).toBe("Role on A");
    expect(b.body.role.title).toBe("Role on B");
  });

  it("B can't read, move or prepare A's candidate (404, A unchanged)", async () => {
    const params = { issueId: "200" };
    expect((await bridge(briefRoute.GET, B, { params })).status).toBe(404);
    expect((await bridge(reportRoute.GET, B, { params })).status).toBe(404);
    expect(
      (await bridge(stageRoute.POST, B, { params, body: { statusName: "Offer" } })).status,
    ).toBe(404);
    expect((await bridge(prepareRoute.POST, B, { params, method: "POST" })).status).toBe(404);
    const pipelineB = await bridge(pipelineRoute.GET, B, { params: { pageId: "100" } });
    expect(pipelineB.body.candidates).toEqual([]);
    const briefA = await bridge(briefRoute.GET, A, { params });
    expect(briefA.status).toBe(200);
    expect(briefA.body.stage).toBe("Applied");
  });

  it("row-level security keeps the link tables apart", async () => {
    const inB = await withWorkspace(app.db, sys(wsB), (s) =>
      listIssueLinks(s, { issueIds: ["200"] }),
    );
    expect(inB).toEqual([]);
    const inA = await withWorkspace(app.db, sys(wsA), (s) =>
      listIssueLinks(s, { issueIds: ["200"] }),
    );
    expect(inA).toHaveLength(1);
    // Nothing is visible without a workspace context.
    const raw = await app.db.execute(`SELECT count(*)::int AS n FROM atlassian_issue_links`);
    expect((raw.rows[0] as { n: number }).n).toBe(0);
  });

  it("B's candidate sync can't name A's role page", async () => {
    const res = await syncCandidate(B, "201", "999");
    expect(res.status).toBe(404);
  });
});

/* ---------------------------------------------------------------- sync → brief flow */

const MODELS = Object.fromEntries(
  TIERS.map((t) => [t, { model: "m-test", fallback: null }]),
) as ModelConfig;
const PRICES = { "m-test": { input: 1, cachedInput: 0.1, output: 4 } };

const isOutput = (name: string) => (r: { output?: { name: string } }) => r.output?.name === name;
function allowAll(r: { messages: unknown[] }): FakeStep {
  const text = (r.messages[0] as { content: string }).content;
  const n = (text.match(/^\d+\. /gm) ?? []).length;
  return {
    kind: "json",
    value: {
      verdicts: Array.from({ length: n }, (_, i) => ({
        index: i + 1,
        verdict: "allow",
        categories: [],
        reason: "Job-related.",
      })),
    },
  };
}

describe("Confluence role + Jira candidate → brief", () => {
  const S = newSite();
  let ws: string;
  let applicationId: string;

  beforeAll(async () => {
    ws = (await install(S)).body.workspaceId;
    await withWorkspace(app.db, sys(ws), (s) =>
      setAiLimits(s, { dailyCostLimitUsd: 5, monthlyCostLimitUsd: 50, maxConcurrentRuns: 50 }),
    );
  });

  it("syncs the role page: parsed requirements, and the rubric drafter starts", async () => {
    const res = await syncRole(S, "300");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ requirementCount: 3, rubricStatus: "drafting" });
    const again = await syncRole(S, "300");
    expect(again.body.roleId).toBe(res.body.roleId);
    expect(again.body.rubricStatus).toBe("drafting");
    const run = await withWorkspace(app.db, sys(ws), (s) =>
      latestWorkflowRunFor(s, "rubric.draft", "roleId", res.body.roleId),
    );
    expect(run?.status).toBe("queued");
    const role = await bridge(roleRoute.GET, S, { params: { pageId: "300" } });
    expect(role.body.role.requirements).toEqual([
      { text: "PostgreSQL schema design", priority: "must" },
      { text: "Mentoring", priority: "must" },
      { text: "Kafka", priority: "nice" },
    ]);
    expect(role.body.teamContext).toEqual({ count: 0, updatedAt: null });
  });

  it("stores team context as role knowledge", async () => {
    const res = await bridge(teamRoute.POST, S, {
      params: { pageId: "300" },
      body: {
        items: [
          {
            kind: "issue",
            title: "ORD-12 PostgreSQL partitioning for orders",
            url: `https://${S.host}/browse/ORD-12`,
            excerpt: "Split the orders table by month; migration plan and rollback.",
          },
          {
            kind: "team",
            title: "Platform team",
            url: `https://${S.host}/people/team/1`,
            excerpt: "",
          },
        ],
      },
    });
    expect(res.body).toEqual({ stored: 2 });
    const role = await bridge(roleRoute.GET, S, { params: { pageId: "300" } });
    expect(role.body.teamContext.count).toBe(2);
  });

  it("syncs the Jira candidate idempotently", async () => {
    const res = await syncCandidate(S, "400", "300", "acct-owner");
    expect(res.status).toBe(200);
    expect(res.body.cvStatus).toBe("none");
    applicationId = res.body.applicationId;
    const again = await syncCandidate(S, "400", "300", "acct-owner");
    expect(again.body.applicationId).toBe(applicationId);
  });

  it("runs the CV analysis (fake provider) and shows it in the brief", async () => {
    // A parsed CV, as the worker leaves it (fixture data shared with the prep tests).
    const ownerLink = await withWorkspace(app.db, sys(ws), (s) =>
      getAtlassianAccount(s, "acct-owner"),
    );
    const userId = ownerLink!.userId;
    const links = await withWorkspace(app.db, sys(ws), (s) =>
      listIssueLinks(s, { issueIds: ["400"] }),
    );
    const candidateId = links[0]!.candidateId;
    await withWorkspace(app.db, { workspaceId: ws, userId }, async (s) => {
      const doc = await insertDocument(s, {
        candidateId,
        storageKey: buildKey(ws, "candidates", candidateId, "documents", "fixture"),
        mime: CV_MIME.pdf,
        sizeBytes: 10,
        sha256: "0".repeat(64),
        originalName: "cv.pdf",
        uploadedBy: userId,
      });
      await updateDocument(s, doc.id, { status: "extracted", extractedText: CV_TEXT });
      await insertProfile(s, { candidateId, documentId: doc.id, origin: "ai", data: PROFILE_DATA });
    });

    const prep = await bridge(prepareRoute.POST, S, { params: { issueId: "400" }, method: "POST" });
    expect(prep.body).toEqual({ status: "queued", target: "cv_analysis" });

    const reqs = await withWorkspace(app.db, sys(ws), async (s) =>
      listRequirements(s, (await getApplication(s, applicationId))!.jobRoleId),
    );
    const pg = reqs.find((r) => r.text === "PostgreSQL schema design")!;
    const mentoring = reqs.find((r) => r.text === "Mentoring")!;

    const provider = new FakeLlmProvider();
    provider.on(isOutput("safety_verdicts"), allowAll);
    provider.on(isOutput("interviews_coverage_analyst"), () => ({
      kind: "json",
      value: {
        coverage: [
          {
            requirementId: pg.id,
            level: "strong",
            note: "Led a PostgreSQL 16 migration.",
            sources: [
              {
                kind: "cv",
                id: CLAIM_FACT_ID,
                quote: "Led the migration of the order service to PostgreSQL 16",
                anchorLevel: null,
              },
            ],
          },
          { requirementId: mentoring.id, level: "none", note: "Not stated.", sources: [] },
        ],
        claims: [
          { factId: CLAIM_FACT_ID, reason: "Their own part in the migration isn't stated." },
        ],
      },
    }));
    const ai = createAiRuntime({
      db: app.db,
      provider,
      models: MODELS,
      prices: PRICES,
      enqueue: async () => {},
      promptsDir: PROMPTS_DIR,
      cancelPollMs: 50,
    });
    const run = await withWorkspace(app.db, sys(ws), (s) =>
      latestWorkflowRunFor(s, "interview.cv_analysis", "applicationId", applicationId),
    );
    expect(await ai.runner.execute(sys(ws), run!.id)).toEqual({ status: "succeeded" });

    const brief = await bridge(briefRoute.GET, S, { params: { issueId: "400" } });
    expect(brief.status).toBe(200);
    const b = brief.body;
    expect(Object.keys(b).sort()).toEqual(
      [
        "candidate",
        "role",
        "stage",
        "cvAnalysis",
        "plan",
        "interviews",
        "score",
        "report",
        "links",
      ].sort(),
    );
    expect(b.candidate).toEqual({ name: "Ada Example", headline: "", issueKey: "HIRE-400" });
    expect(b.role).toEqual({
      title: "Backend Engineer",
      pageId: "300",
      url: `https://${S.host}/wiki/spaces/HR/pages/300`,
    });
    expect(b.stage).toBe("Applied");
    expect(b.cvAnalysis.status).toBe("ready");
    expect(b.cvAnalysis.matches).toEqual([
      {
        requirement: "PostgreSQL schema design",
        level: "met",
        evidence: "Led the migration of the order service to PostgreSQL 16",
      },
      // A "none" note is the validator's fixed wording, never the model's.
      { requirement: "Mentoring", level: "missing", evidence: "Insufficient evidence in the CV" },
      { requirement: "Kafka", level: "unclear", evidence: "Insufficient evidence" },
    ]);
    expect(b.cvAnalysis.claimsToVerify).toHaveLength(1);
    expect(b.cvAnalysis.claimsToVerify[0].why).toBe(
      "Their own part in the migration isn't stated.",
    );
    expect(b.plan).toEqual({ status: "none", items: [] });
    expect(b.interviews).toEqual([]);
    expect(b.score).toBeNull();
    expect(b.report).toEqual({ status: "none", summary: "" });
    expect(b.links.desktop).toBe("ribby://open");
    expect(b.links.ribby).toBe(
      `http://localhost:3000/app/${b.links.ribby.split("/")[4]}/candidates/${candidateId}`,
    );
    expect(b.links.practice).toMatch(/\/interviews\/practice$/);
  });

  it("relays a Jira move to the nearest stage; a person's move, audited", async () => {
    const res = await bridge(stageRoute.POST, S, {
      params: { issueId: "400" },
      body: { statusName: "In Progress" },
    });
    expect(res.body).toEqual({ stage: "Interview" });
    // The same status again changes nothing.
    expect(
      (
        await bridge(stageRoute.POST, S, {
          params: { issueId: "400" },
          body: { statusName: "Interview" },
        })
      ).body,
    ).toEqual({ stage: "Interview" });
    const unknown = await bridge(stageRoute.POST, S, {
      params: { issueId: "400" },
      body: { statusName: "Waiting for legal" },
    });
    expect(unknown.status).toBe(400);
    const { events } = await withWorkspace(app.db, sys(ws), (s) =>
      listAuditEvents(s, { limit: 200 }),
    );
    expect(events.filter((e) => e.action === "application.stage_changed")).toHaveLength(1);
    const brief = await bridge(briefRoute.GET, S, { params: { issueId: "400" } });
    expect(brief.body.stage).toBe("Interview");
  });

  it("scheduling needs a rubric a person published (the AI draft isn't enough)", async () => {
    const res = await bridge(interviewsRoute.POST, S, {
      params: { issueId: "400" },
      body: { startsAt: new Date(Date.now() + 86_400_000).toISOString(), durationMinutes: 45 },
    });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("NO_PUBLISHED_RUBRIC");
  });

  it("pipeline, report and comparison read the same rows", async () => {
    const pipeline = await bridge(pipelineRoute.GET, S, { params: { pageId: "300" } });
    expect(pipeline.body.candidates).toEqual([
      {
        issueId: "400",
        issueKey: "HIRE-400",
        name: "Ada Example",
        stage: "Interview",
        score: null,
        prep: "ready",
        report: "none",
      },
    ]);
    const report = await bridge(reportRoute.GET, S, { params: { issueId: "400" } });
    expect(report.body).toEqual({ status: "none", approved: false, markdown: "", score: null });
    await syncCandidate(S, "401", "300");
    const compare = await bridge(compareRoute.POST, S, {
      params: { pageId: "300" },
      body: { issueIds: ["400", "401"] },
    });
    // Comparison needs confirmed scores: people confirm ratings first.
    expect(compare.status).toBe(400);
  });
});

/* ------------------------------------- the whole loop in Jira and Confluence (no Ribby login) */

const ANCHORS = {
  below: "Can't explain a schema they built.",
  partially_meets: "Explains a schema with help.",
  meets: "Designs and explains a schema on their own.",
  exceeds: "Weighs partitioning and indexing trade-offs unprompted.",
};

describe("rubric from Confluence, team context in prep, review in Jira", () => {
  const S = newSite();
  let ws: string;
  let roleId: string;
  let ownerId: string;
  let interviewId: string;

  beforeAll(async () => {
    ws = (await install(S)).body.workspaceId;
    await withWorkspace(app.db, sys(ws), (s) =>
      setAiLimits(s, { dailyCostLimitUsd: 5, monthlyCostLimitUsd: 50, maxConcurrentRuns: 50 }),
    );
    roleId = (await syncRole(S, "800")).body.roleId;
    ownerId = (await withWorkspace(app.db, sys(ws), (s) => getAtlassianAccount(s, "acct-owner")))!
      .userId;
  });

  it("shows the AI draft on the role card and publishes it from Confluence", async () => {
    let card = await bridge(roleRoute.GET, S, { params: { pageId: "800" } });
    expect(card.body.rubric).toEqual({ status: "drafting", competencies: [] });

    // What the rubric drafter leaves when it finishes: an AI draft version, never published.
    await withWorkspace(app.db, { workspaceId: ws, userId: ownerId }, async (s) => {
      const run = await latestWorkflowRunFor(s, "rubric.draft", "roleId", roleId);
      await updateWorkflowRunStatus(s, run!.id, "running");
      await finishWorkflowRun(s, run!.id, "succeeded", null);
      const v = await insertRubricVersion(s, { roleId, createdBy: ownerId, origin: "ai" });
      await replaceCompetencies(s, v.id, [
        {
          name: "Database design",
          description: "Designs schemas for high-volume order data.",
          indicators: [],
          anchors: ANCHORS,
          defaultWeight: 3,
        },
      ]);
    });
    card = await bridge(roleRoute.GET, S, { params: { pageId: "800" } });
    expect(card.body.rubric).toEqual({
      status: "draft",
      competencies: [
        {
          name: "Database design",
          weight: 3,
          description: "Designs schemas for high-volume order data.",
        },
      ],
    });

    // Only a person publishes: the app (a trigger) can't.
    const asApp = await bridge(publishRoute.POST, S, {
      as: null,
      params: { pageId: "800" },
      method: "POST",
    });
    expect(asApp.status).toBe(401);
    const res = await bridge(publishRoute.POST, S, { params: { pageId: "800" }, method: "POST" });
    expect(res.status).toBe(200);
    expect(res.body.rubric.status).toBe("published");
    const again = await bridge(publishRoute.POST, S, { params: { pageId: "800" }, method: "POST" });
    expect(again.body.rubric.status).toBe("published");
    const { events } = await withWorkspace(app.db, sys(ws), (s) =>
      listAuditEvents(s, { limit: 200 }),
    );
    expect(events.filter((e) => e.action === "rubric.published")).toHaveLength(1);
    expect(
      await bridge(publishRoute.POST, S, { params: { pageId: "missing" }, method: "POST" }),
    ).toMatchObject({ status: 404 });
  });

  it("schedules from Jira and grounds the interview prep in the team's context", async () => {
    await bridge(teamRoute.POST, S, {
      params: { pageId: "800" },
      body: {
        items: [
          {
            kind: "page",
            title: "Role description with a different slug",
            url: `https://${S.host}/wiki/spaces/HR/pages/800/Role-description?from=refresh`,
            excerpt: "The role requirements should not appear as team evidence.",
          },
          {
            kind: "issue",
            title: "ORD-20 Move order events to Kafka",
            url: `https://${S.host}/browse/ORD-20`,
            excerpt: "This quarter we are moving order events to Kafka, partitioned by customer.",
          },
          {
            kind: "issue",
            title: "ORD-21 Restricted PostgreSQL schema design",
            url: `https://${S.host}/browse/ORD-21`,
            excerpt: "Confidential schema notes for the order events migration.",
          },
        ],
      },
    });
    await syncCandidate(S, "900", "800");
    const scheduled = await bridge(interviewsRoute.POST, S, {
      params: { issueId: "900" },
      body: { startsAt: new Date(Date.now() + 86_400_000).toISOString(), durationMinutes: 45 },
    });
    expect(scheduled.status).toBe(200);
    interviewId = scheduled.body.interviewId;
    expect(scheduled.body.desktopUrl).toBe(`ribby://interview/${interviewId}?workspace=${ws}`);
    // Ribby desktop's briefing links back to the candidate's work item ("Open in Jira").
    const briefing = await withWorkspace(app.db, { workspaceId: ws, userId: ownerId }, (s) =>
      getBriefing(s, "owner", interviewId),
    );
    expect(briefing.interview.jiraUrl).toBe(`https://${S.host}/browse/HIRE-900`);

    const params = { issueId: "900" };
    const available = await bridge(prepareRoute.GET, S, { params });
    expect(available.body.sources).toHaveLength(2);
    const readable = available.body.sources.find(({ url }: { url: string }) =>
      url.endsWith("/ORD-20"),
    );
    const prep = await bridge(prepareRoute.POST, S, {
      params,
      body: { readableTeamChunkIds: [readable.id] },
    });
    expect(prep.body).toEqual({ status: "queued", target: "interview_plan" });

    const { pg, chunk } = await withWorkspace(app.db, sys(ws), async (s) => ({
      pg: (await listRequirements(s, roleId)).find((r) => r.text === "PostgreSQL schema design")!,
      chunk: (await listTeamContextChunks(s, roleId))[0]!,
    }));
    const provider = new FakeLlmProvider();
    provider.on(isOutput("safety_verdicts"), allowAll);
    provider.on(isOutput("interviews_question_writer"), () => ({
      kind: "json",
      value: {
        questions: [
          {
            question: "How would you partition order events by customer in a new Kafka pipeline?",
            why: "Checks schema and partitioning depth on the team's real work.",
            kind: "technical",
            targetType: "requirement",
            targetId: pg.id,
            priority: 1,
            sources: [
              {
                kind: "team",
                id: chunk.id,
                quote: "moving order events to Kafka",
                anchorLevel: null,
              },
            ],
          },
        ],
      },
    }));
    provider.on(isOutput("interviews_answer_guide"), () => ({
      kind: "json",
      value: { guides: [] },
    }));
    const ai = createAiRuntime({
      db: app.db,
      provider,
      models: MODELS,
      prices: PRICES,
      enqueue: async () => {},
      promptsDir: PROMPTS_DIR,
      cancelPollMs: 50,
    });
    const run = await withWorkspace(app.db, sys(ws), (s) =>
      latestWorkflowRunFor(s, "interview.prep", "interviewId", interviewId),
    );
    expect(await ai.runner.execute(sys(ws), run!.id)).toEqual({ status: "succeeded" });
    // The writer read the team context, as data.
    const sent = (
      provider.calls.find(isOutput("interviews_question_writer"))!.messages[0] as {
        content: string;
      }
    ).content;
    expect(sent).toContain(`team:${chunk.id} ORD-20 Move order events to Kafka`);
    expect(sent).not.toContain("ORD-21 Restricted PostgreSQL schema design");
    expect(sent).not.toContain("Confidential schema notes");

    const brief = await bridge(briefRoute.GET, S, { params: { issueId: "900" } });
    const item = brief.body.plan.items.find((i: { question: string }) =>
      i.question.startsWith("How would you partition order events"),
    );
    expect(item.sources).toEqual([
      {
        kind: "team",
        label: "ORD-20 Move order events to Kafka",
        url: `https://${S.host}/browse/ORD-20`,
        quote: "moving order events to Kafka",
      },
      {
        kind: "requirement",
        label: "PostgreSQL schema design",
        url: `https://${S.host}/wiki/spaces/HR/pages/800`,
      },
    ]);
    expect(brief.body.plan.contextChangedSincePrep).toBe(false);
    await bridge(teamRoute.POST, S, {
      params: { pageId: "800" },
      body: {
        items: [
          {
            kind: "issue",
            title: "ORD-20 Move order events to Kafka",
            url: `https://${S.host}/browse/ORD-20`,
            excerpt: "The team now partitions historical order events by region.",
          },
        ],
      },
    });
    const updated = await bridge(briefRoute.GET, S, { params });
    expect(updated.body.plan.contextChangedSincePrep).toBe(true);
    expect(updated.body.plan.unavailableSources).toBe(0);
    expect(updated.body.plan.items.find((q: { id: string }) => q.id === item.id)).toMatchObject({
      question: item.question,
      canPropose: true,
    });
    const [revision] = (await bridge(prepareRoute.GET, S, { params })).body.sources;
    const proposed = await bridge(prepareRoute.POST, S, {
      params,
      body: { proposeForItemId: item.id, readableTeamChunkIds: [revision.id] },
    });
    expect(proposed.status).toBe(200);
    const writer = new FakeLlmProvider()
      .on(isOutput("safety_verdicts"), allowAll)
      .on(isOutput("interviews_question_writer"), () => ({
        kind: "json",
        value: {
          questions: [
            {
              question:
                "How would you test order event replay when a partition is moved to another region?",
              why: "Checks the current partitioning and schema design decision.",
              kind: "technical",
              targetType: "requirement",
              targetId: pg.id,
              priority: 1,
              sources: [
                {
                  kind: "team",
                  id: revision.id,
                  quote: "partitions historical order events by region",
                  anchorLevel: null,
                },
              ],
            },
          ],
        },
      }))
      .on(isOutput("interviews_answer_guide"), () => ({ kind: "json", value: { guides: [] } }));
    const proposalAi = createAiRuntime({
      db: app.db,
      provider: writer,
      models: MODELS,
      prices: PRICES,
      enqueue: async () => {},
      promptsDir: PROMPTS_DIR,
      cancelPollMs: 50,
    });
    const proposalRun = await withWorkspace(app.db, sys(ws), (s) =>
      latestWorkflowRunFor(s, "interview.prep", "interviewId", interviewId),
    );
    expect(await proposalAi.runner.execute(sys(ws), proposalRun!.id)).toEqual({
      status: "succeeded",
    });
    const preview = (await bridge(briefRoute.GET, S, { params })).body.plan;
    expect(preview.proposal.sources[0].quote).toBe("partitions historical order events by region");
    expect(preview.items.find((q: { id: string }) => q.id === item.id).question).toBe(
      item.question,
    );
    const action = {
      runId: preview.proposal.runId,
      revision: preview.proposal.revision,
      decision: "apply",
      readableTeamChunkIds: [revision.id],
    };
    expect(
      (
        await bridge(prepareRoute.PATCH, S, {
          params,
          method: "PATCH",
          body: { ...action, revision: action.revision + 1 },
        })
      ).status,
    ).toBe(409);
    expect(
      (
        await bridge(prepareRoute.PATCH, S, {
          params,
          method: "PATCH",
          body: { ...action, readableTeamChunkIds: [] },
        })
      ).status,
    ).toBe(409);
    expect(
      (await bridge(prepareRoute.PATCH, S, { params, method: "PATCH", body: action })).status,
    ).toBe(200);
    const applied = (await bridge(briefRoute.GET, S, { params })).body.plan;
    expect(applied.proposal).toBeUndefined();
    expect(applied.items.find((q: { id: string }) => q.id === item.id).question).toBe(
      preview.proposal.question,
    );
  });

  it("runs an editable fictional transcript with safe retries and the real review pipeline", async () => {
    const params = { issueId: "901" };
    await bridge(candidateSyncRoute.POST, S, {
      body: {
        ...params,
        issueKey: "HIRE-901",
        url: `https://${S.host}/browse/HIRE-901`,
        name: "[Ribby demo] Sample",
        rolePageId: "800",
        statusName: "To Do",
      },
    });
    const transcript =
      "Interviewer: How did you design the PostgreSQL schema?\nCandidate: I validated the index with explain analyze and then tested the migration.";
    const runSample = (text: string, issueId = params.issueId) =>
      bridge(interviewsRoute.PUT, S, {
        params: { issueId },
        method: "PUT",
        body: { transcript: text },
      });
    expect((await runSample(transcript, "900")).status).toBe(404);
    expect((await runSample("Candidate: there is no interviewer here")).status).toBe(400);
    expect((await runSample(transcript)).body).toEqual({ status: "queued" });
    expect((await runSample(transcript)).body).toEqual({ status: "queued" });
    const readSessions = () =>
      withWorkspace(app.db, sys(ws), async (scope) => {
        const [link] = await listIssueLinks(scope, { issueIds: [params.issueId] });
        const interviews = await listInterviews(
          scope,
          { kind: "all" },
          { applicationIds: [link!.applicationId], limit: 5 },
        );
        return (
          await Promise.all(interviews.map(({ id }) => listSessionsForInterview(scope, id)))
        ).flat();
      });
    const first = await readSessions();
    expect(first).toHaveLength(1);
    const run = await withWorkspace(app.db, sys(ws), (scope) =>
      latestWorkflowRunFor(scope, "assessment.analyse", "sessionId", first[0]!.id),
    );
    const runtime = createAiRuntime({
      db: app.db,
      provider: createFakeLiveProvider(),
      models: MODELS,
      prices: PRICES,
      enqueue: async () => {},
      promptsDir: PROMPTS_DIR,
      cancelPollMs: 50,
    });
    expect((await runtime.runner.execute(sys(ws), run!.id)).status).toBe("succeeded");
    expect((await bridge(assessmentRoute.GET, S, { params })).body.status).toBe("needs_review");
    expect((await runSample(transcript + " The second run includes a new detail.")).status).toBe(
      200,
    );
    expect(await readSessions()).toHaveLength(2);
  });

  it("does the human review in Jira: confirm, change with a reason, accept all, approve", async () => {
    const none = await bridge(assessmentRoute.GET, S, { params: { issueId: "900" } });
    expect(none.body).toEqual({
      status: "none",
      assessmentId: null,
      ratings: [],
      answers: [],
      report: null,
    });

    // An analysed interview, as the assessment workflow leaves it.
    const applicationId = (
      await withWorkspace(app.db, sys(ws), (s) => listIssueLinks(s, { issueIds: ["900"] }))
    )[0]!.applicationId;
    await withWorkspace(app.db, { workspaceId: ws, userId: ownerId }, async (s) => {
      const { notice } = await getCaptureSettings(s);
      const consent = await insertConsent(s, {
        interviewId,
        noticeVersionId: notice.id,
        consentMode: notice.consentMode,
        outcome: "confirmed",
        candidateAgreement: notice.consentMode === "explicit_agreement" ? "agreed" : "not_asked",
        recordedBy: ownerId,
      });
      const started = await startInterviewSession(s, {
        interviewId,
        consentId: consent.id,
        userId: ownerId,
        captureMode: "video_call",
        appVersion: "0.1.0",
        device: { os: "win32", arch: "x64" },
      });
      if ("error" in started) throw new Error(started.error);
      const sessionId = started.session.id;
      await transitionSession(s, sessionId, "syncing", { reason: "ended" });
      await transitionSession(s, sessionId, "completed");
      const [version] = await listRubricVersions(s, roleId);
      const [competency] = await listCompetencies(s, [version!.id]);
      const rating = (label: string, level: "meets" | "exceeds", competencyId: string | null) => ({
        target: competencyId ? ("competency" as const) : ("language" as const),
        competencyId,
        languageId: competencyId ? null : "00000000-0000-4000-8000-000000000001",
        label,
        weight: competencyId ? 3 : 1,
        proposedLevel: level,
        anchorLevel: level,
        rationale: "Explained the trade-offs.",
        evidence: [],
        limitations: [],
        failed: false,
      });
      const draft: NewAssessment = {
        sessionId,
        interviewId,
        applicationId,
        practice: false,
        rubricVersionId: version!.id,
        workspacePolicyId: null,
        rolePolicyId: null,
        policyVersion: "0.0",
        workflowRunId: null,
        counts: {},
        limitations: [],
        createdBy: null,
        answers: [
          {
            questionText: "How would you partition order events by customer?",
            questionSegmentIds: [],
            answerSegmentIds: [],
            answerQuote: "by customer ID, so one customer's events stay in order",
            atMs: 60_000,
            planItemId: null,
            suggestionId: null,
            keyPointSource: "rubric",
            keyPoints: [],
            verdict: "correct",
            right: "Kept ordering per customer.",
            missing: "",
            confidence: "high",
            failed: false,
          },
        ],
        cvChecks: [],
        ratings: [
          rating("Database design", "meets", competency!.id),
          rating("Language: English (C1)", "exceeds", null),
        ],
        policyChecks: [],
        draftScore: {
          score: 81,
          coverage: 1,
          coverageThreshold: 0.6,
          breakdown: [],
          knockOutFlags: [],
          formulaVersion: "1",
          policyVersion: "0.0",
        },
        report: {
          status: "draft",
          sections: {
            summary: "Clear on partitioning.",
            strengths: [],
            concerns: [],
            jobFit: [],
            openQuestions: [],
          },
          critic: { pass: true, issues: [] },
          blocked: 0,
        },
      };
      await insertAssessment(s, draft);
    });

    const view = await bridge(assessmentRoute.GET, S, { params: { issueId: "900" } });
    expect(view.status).toBe(200);
    expect(view.body.status).toBe("needs_review");
    expect(view.body.answers).toEqual([
      {
        id: expect.any(String),
        question: "How would you partition order events by customer?",
        verdict: "correct",
        quote: "by customer ID, so one customer's events stay in order",
      },
    ]);
    expect(view.body.report).toMatchObject({ status: "draft", summary: "Clear on partitioning." });
    expect(view.body.report.markdown).toContain("Not reviewed");
    const [design, language] = view.body.ratings as { id: string; competency: string }[];
    expect(view.body.ratings[0]).toEqual({
      id: design!.id,
      competency: "Database design",
      level: "meets",
      rating: 75,
      assessed: true,
      confirmed: false,
      evidence: [],
      reason: "Explained the trade-offs.",
    });

    const rate = (ratingId: string, body?: unknown, as?: string | null) =>
      bridge(ratingRoute.POST, S, {
        as,
        params: { issueId: "900", ratingId },
        body,
        method: "POST",
      });
    // Never without a person.
    expect((await rate(design!.id, {}, null)).status).toBe(401);
    // A changed level needs a reason; a level that isn't a rubric level is refused.
    expect((await rate(design!.id, { rating: 100 })).status).toBe(400);
    expect((await rate(design!.id, { rating: 60, reason: "Strong answer" })).status).toBe(400);
    const changed = await rate(design!.id, {
      rating: 100,
      reason: "Weighed partitioning unprompted.",
    });
    expect(changed.status).toBe(200);
    expect(changed.body.ratings[0]).toMatchObject({
      level: "exceeds",
      rating: 100,
      confirmed: true,
      reason: "Weighed partitioning unprompted.",
    });

    // Accept-all needs every rating opened first (FR-611).
    const unopened = await bridge(acceptAllRoute.POST, S, {
      params: { issueId: "900" },
      method: "POST",
    });
    expect(unopened.status).toBe(409);
    expect(unopened.body.error.code).toBe("RATINGS_NOT_OPENED");
    const accepted = await bridge(acceptAllRoute.POST, S, {
      params: { issueId: "900" },
      body: { opened: [language!.id] },
    });
    expect(accepted.status).toBe(200);
    expect(accepted.body.ratings.map((r: { confirmed: boolean }) => r.confirmed)).toEqual([
      true,
      true,
    ]);

    const approved = await bridge(approveRoute.POST, S, {
      params: { issueId: "900" },
      method: "POST",
    });
    expect(approved.status).toBe(200);
    expect(approved.body.status).toBe("approved");
    expect(approved.body.report.status).toBe("approved");
    expect(approved.body.report.markdown).toContain("Approved by a person");
    // Frozen once approved.
    expect((await rate(design!.id, {})).status).toBe(409);
    expect(
      (await bridge(approveRoute.POST, S, { params: { issueId: "900" }, method: "POST" })).status,
    ).toBe(409);

    const report = await bridge(reportRoute.GET, S, { params: { issueId: "900" } });
    expect(report.body).toMatchObject({ approved: true, score: { value: expect.any(Number) } });
    const { events } = await withWorkspace(app.db, sys(ws), (s) =>
      listAuditEvents(s, { limit: 200 }),
    );
    const approval = events.find((e) => e.action === "report.approved");
    expect(approval?.actorUserId).toBe(ownerId);
  });
});
