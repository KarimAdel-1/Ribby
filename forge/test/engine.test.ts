import { beforeEach, describe, expect, it } from "vitest";
import { useDb } from "../src/backend/db";
import { engine } from "../src/backend/engine";
import { setScheduler, type Job } from "../src/backend/jobs";
import { sqliteDb } from "./helpers/sqlite-db";

const ROLE = {
  pageId: "100",
  title: "Platform engineer",
  url: "https://x.atlassian.net/wiki/p/100",
  bodyText:
    "# About us\n- We have snacks\n\n## Requirements\n- PostgreSQL schema design\n- Kafka replay\n\n## Nice to have\n- Explain a design trade-off",
};
const jobs: Job[] = [];

async function seed() {
  await engine.syncRole(ROLE);
  for (const [id, key, name] of [
    ["1", "HIRE-1", "Sam"],
    ["2", "HIRE-2", "Jo"],
  ] as const)
    await engine.syncCandidate({
      issueId: id,
      issueKey: key,
      url: `https://x/${key}`,
      name,
      rolePageId: "100",
      statusName: "Screening",
      cv: { fileName: "cv.pdf", text: `${name} built PostgreSQL things` },
    });
}

beforeEach(() => {
  useDb(sqliteDb());
  jobs.length = 0;
  setScheduler(async (j) => void jobs.push(j));
});

describe("roles", () => {
  it("reads requirements by heading and drafts a rubric, ignoring unrelated bullets", async () => {
    const res = await engine.syncRole(ROLE);
    expect(res).toMatchObject({ requirementCount: 3, rubricStatus: "draft" });
    const view = await engine.getRole("100");
    expect(view.role.requirements.map((r) => r.priority)).toEqual(["must", "must", "nice"]);
    expect(view.role.competencies.map((c) => c.weight)).toEqual([3, 3, 1]);
  });

  it("keeps a published rubric when the page text is unchanged", async () => {
    await engine.syncRole(ROLE);
    await engine.publishRubric("100");
    expect((await engine.syncRole(ROLE)).rubricStatus).toBe("published");
    expect(
      (await engine.syncRole({ ...ROLE, bodyText: ROLE.bodyText + "\n- Go" })).rubricStatus,
    ).toBe("draft");
  });

  it("stores team context and replaces it on refresh", async () => {
    await engine.syncRole(ROLE);
    const item = {
      kind: "issue" as const,
      title: "PAY-1",
      url: "https://x/PAY-1",
      excerpt: "refunds",
    };
    await engine.setTeamContext("100", [item, item]);
    await engine.setTeamContext("100", [item]);
    expect((await engine.getRole("100")).teamContext.count).toBe(1);
  });
});

describe("candidates and the pipeline", () => {
  it("syncs repeatably and lists the role's candidates without ranking", async () => {
    await seed();
    await seed();
    const { candidates } = await engine.pipeline("100");
    expect(candidates.map((c) => c.issueKey)).toEqual(["HIRE-1", "HIRE-2"]);
    expect(candidates[0]).toMatchObject({ prep: "none", report: "none", score: null });
  });

  it("gives the Ribby app its lists in one read: roles, candidates, interviews and reports", async () => {
    await seed();
    await engine.sampleInterview(
      "1",
      "Interviewer: Tell me about Kafka.\nCandidate: I replayed a partition.",
    );
    const ws = await engine.workspace();
    expect(ws.roles).toEqual([
      expect.objectContaining({ pageId: "100", title: "Platform engineer", candidates: 2 }),
    ]);
    expect(ws.candidates.map((c) => c.issueKey).sort()).toEqual(["HIRE-1", "HIRE-2"]);
    const sam = ws.candidates.find((c) => c.issueKey === "HIRE-1")!;
    expect(sam).toMatchObject({
      roleTitle: "Platform engineer",
      hasCv: true,
      assessment: "queued",
      interviewed: true,
      report: "none",
      score: null,
    });
    expect(ws.interviews).toEqual([
      expect.objectContaining({ issueKey: "HIRE-1", name: "Sam", status: "completed" }),
    ]);
    expect(ws.reports).toEqual([]);
  });

  it("refuses to prepare without a CV, then queues exactly one job", async () => {
    await engine.syncRole(ROLE);
    await engine.syncCandidate({
      issueId: "9",
      issueKey: "HIRE-9",
      url: "u",
      name: "No CV",
      rolePageId: "100",
      statusName: "New",
    });
    await expect(engine.prepare("9", [])).rejects.toThrow(/CV/);
    await seed();
    await engine.prepare("1", []);
    await engine.prepare("1", []);
    expect(jobs.filter((j) => j.kind === "prep")).toHaveLength(1);
    expect((await engine.brief("1")).plan.status).toBe("queued");
  });

  it("clears a stale plan when a new CV arrives", async () => {
    await seed();
    await engine.savePlan(
      "1",
      { items: [{ question: "q", reason: "r", competency: "c", sources: [] }] },
      "ready",
    );
    await engine.syncCandidate({
      issueId: "1",
      issueKey: "HIRE-1",
      url: "u",
      name: "Sam",
      rolePageId: "100",
      statusName: "Screening",
      cv: { fileName: "new.pdf", text: "different" },
    });
    const b = await engine.brief("1");
    expect(b.plan.items).toEqual([]);
    expect(b.plan.status).toBe("none");
  });
});

describe("assessment, review and the score", () => {
  const input = {
    ratings: [
      {
        competency: "PostgreSQL",
        weight: 3,
        level: "meets" as const,
        reason: "idempotency table",
        evidence: [{ quote: "keyed by event id", source: "transcript" }],
      },
      {
        competency: "Kafka",
        weight: 3,
        level: "exceeds" as const,
        reason: "lag-based rollback",
        evidence: [],
      },
      {
        competency: "Trade-offs",
        weight: 1,
        level: "not_assessed" as const,
        reason: "not discussed",
        evidence: [],
      },
    ],
    answers: [],
    summary: "Strong on data and replay.",
  };

  it("computes a draft score from proposals and never counts 'not assessed' as zero", async () => {
    await seed();
    await engine.saveAssessment("1", input);
    const b = await engine.brief("1");
    expect(b.score).toMatchObject({ value: 88, draft: true });
    expect(b.score?.coverage).toBeCloseTo(0.857, 3);
    expect(b.score?.breakdown.at(-1)).toMatchObject({ assessed: false, rating: null });
  });

  it("needs every rating confirmed, with a changed rating recorded, before approval", async () => {
    await seed();
    await engine.saveAssessment("1", input);
    await expect(engine.approveReport("1")).rejects.toThrow(/Confirm every rating/);
    const a = await engine.assessment("1");
    await expect(engine.acceptAllRatings("1", [])).rejects.toThrow(/Open each/);
    await engine.confirmRating("1", a.ratings[0]!.id, { rating: 50, reason: "answer was thin" });
    await engine.acceptAllRatings(
      "1",
      a.ratings.map((r) => r.id),
    );
    await engine.approveReport("1");
    const report = await engine.report("1");
    expect(report).toMatchObject({ approved: true });
    expect(report.reportId).toBeTruthy();
    expect(report.score).toBe(Math.floor((2 * (3 * 50 + 3 * 100) + 6) / 12));
    expect((await engine.brief("1")).score?.draft).toBe(false);
    await expect(engine.confirmRating("1", a.ratings[1]!.id)).rejects.toThrow(/approved/);
  });

  it("compares candidates on differences only, with no winner field", async () => {
    await seed();
    await engine.saveAssessment("1", input);
    await engine.saveAssessment("2", {
      ...input,
      ratings: input.ratings.map((r) => ({ ...r, level: "below" as const })),
    });
    const cmp = await engine.compare("100", ["1", "2"]);
    expect(cmp.summary?.differences.length).toBeGreaterThan(0);
    expect(JSON.stringify(cmp)).not.toMatch(/winner|best|recommend/i);
  });
});

describe("removing data", () => {
  it("forgets a candidate whose work item was deleted, with their interviews and ratings", async () => {
    await seed();
    await engine.sampleInterview(
      "1",
      "Interviewer: Tell me about Kafka.\nCandidate: I replayed a partition.",
    );
    expect(await engine.forgetCandidate("1")).toEqual({ removed: true });
    expect(await engine.forgetCandidate("1")).toEqual({ removed: false });
    const ws = await engine.workspace();
    expect(ws.candidates.map((c) => c.issueKey)).toEqual(["HIRE-2"]);
  });

  it("removes a role only once it has no candidates", async () => {
    await seed();
    await expect(engine.removeRole("100")).rejects.toThrow(/still has candidates/);
    await engine.forgetCandidate("1");
    await engine.forgetCandidate("2");
    await engine.removeRole("100");
    expect((await engine.workspace()).roles).toEqual([]);
  });
});

describe("editing the plan and the question bank", () => {
  it("adds, edits and removes questions with key points", async () => {
    await seed();
    const q = await engine.addQuestion("1", {
      question: "Walk me through a schema change you shipped.",
      keyPoints: [" Backfill plan ", "", "Rollback", "a", "b", "c"],
      competency: "Postgres",
    });
    expect(q.origin).toBe("team");
    expect(q.keyPoints).toEqual(["Backfill plan", "Rollback", "a", "b"]);
    await expect(
      engine.addQuestion("1", { question: "walk me through a schema change you shipped." }),
    ).rejects.toThrow(/already in the plan/);
    await engine.editQuestion("1", q.id!, {
      question: "How did you roll the change back?",
      keyPoints: ["Steps"],
    });
    let plan = (await engine.brief("1")).plan;
    expect(plan.status).toBe("ready");
    expect(plan.items.map((i) => [i.question, i.keyPoints])).toEqual([
      ["How did you roll the change back?", ["Steps"]],
    ]);
    await engine.deleteQuestion("1", q.id!);
    plan = (await engine.brief("1")).plan;
    expect(plan.items).toEqual([]);
  });

  it("keeps a team question bank and adds from it", async () => {
    await seed();
    const { id } = await engine.saveBankQuestion({
      question: "Tell me about an incident you led.",
      keyPoints: ["Timeline", "What changed after"],
      competency: "Ownership",
    });
    await engine.saveBankQuestion({
      id,
      question: "Tell me about an incident you ran.",
      keyPoints: ["Timeline"],
    });
    expect((await engine.listBank()).map((b) => b.question)).toEqual([
      "Tell me about an incident you ran.",
    ]);
    const item = await engine.addFromBank("2", id);
    expect(item.origin).toBe("bank");
    expect((await engine.brief("2")).plan.items[0]?.keyPoints).toEqual(["Timeline"]);
    await engine.deleteBankQuestion(id);
    expect(await engine.listBank()).toEqual([]);
  });
});
