import { beforeEach, describe, expect, it } from "vitest";
import { useDb } from "../src/backend/db";
import { engine } from "../src/backend/engine";
import { setScheduler, type Job } from "../src/backend/jobs";
import { useLlm } from "../src/backend/llm";
import { runJob } from "../src/backend/pipeline";
import { sqliteDb } from "./helpers/sqlite-db";

const CV =
  "Designed PostgreSQL tables and indexes for an online schema migration. Partitioned Kafka order events by customer and tested consumer replay.";
const ROLE = {
  pageId: "100",
  title: "Platform engineer",
  url: "https://x.atlassian.net/wiki/p/100",
  bodyText: "## Requirements\n- PostgreSQL schema design\n- Kafka replay\n- Leadership of a team",
};
const queue: Job[] = [];
let replies: string[] = [];

async function seed() {
  await engine.syncRole(ROLE);
  await engine.setTeamContext("100", [
    {
      kind: "issue",
      title: "PAY-412 event-driven refunds",
      url: "https://x/browse/PAY-412",
      excerpt: "Refunds moved to an event-driven flow; consumers must stay idempotent.",
    },
  ]);
  await engine.syncCandidate({
    issueId: "1",
    issueKey: "HIRE-1",
    url: "u",
    name: "Sam",
    rolePageId: "100",
    statusName: "Screening",
    cv: { fileName: "cv.pdf", text: CV },
  });
}
const drain = async () => {
  while (queue.length) await runJob(queue.shift()!);
};

beforeEach(() => {
  useDb(sqliteDb());
  queue.length = 0;
  replies = [];
  setScheduler(async (j) => void queue.push(j));
  useLlm(async () => {
    const r = replies.shift();
    if (!r) throw new Error("unexpected model call");
    return r;
  });
});

describe("prepare", () => {
  const analysis = JSON.stringify({
    matches: [
      {
        index: 0,
        level: "met",
        evidence: "Designed PostgreSQL tables and indexes for an online schema migration",
      },
      { index: 1, level: "met", evidence: "Led the Kafka platform for all of Europe" }, // invented quote
      { index: 2, level: "missing", evidence: "" },
    ],
    claims: [
      { quote: "tested consumer replay", why: "Ask how they verified idempotency." },
      { quote: "managed 40 engineers", why: "not in the CV" },
    ],
  });
  const plan = JSON.stringify({
    questions: [
      {
        question: "How did you keep Kafka consumers idempotent during replay?",
        reason: "Matches PAY-412.",
        competency: "Kafka replay",
        cites: [{ ref: "T0" }, { ref: "CV", quote: "tested consumer replay" }],
      },
      {
        question: "How old are you and do you plan to retire soon?",
        reason: "x",
        competency: "x",
        cites: [{ ref: "R0" }],
      },
      {
        question: "Tell me about a hard problem you solved at work.",
        reason: "Open question.",
        competency: "General",
        cites: [],
      },
      {
        question: "Walk through your online schema migration plan.",
        reason: "From the CV.",
        competency: "PostgreSQL",
        cites: [{ ref: "CV", quote: "Invented line that is not in the CV at all" }, { ref: "R0" }],
      },
    ],
  });

  const readable = async () => (await engine.prepSources("1")).sources.map((x) => x.id);

  it("keeps only grounded evidence and cited, lawful questions", async () => {
    await seed();
    replies = [analysis, plan];
    await engine.prepare("1", await readable());
    await drain();
    const b = await engine.brief("1");
    expect(b.cvAnalysis.status).toBe("ready");
    // The invented quote cannot support a "met": it falls back to unclear with no quote.
    expect(b.cvAnalysis.matches[0]).toMatchObject({ level: "met" });
    expect(b.cvAnalysis.matches[1]).toMatchObject({ level: "unclear", evidence: "" });
    expect(b.cvAnalysis.claimsToVerify.map((c) => c.claim)).toEqual(["tested consumer replay"]);
    expect(b.plan.status).toBe("ready");
    expect(b.plan.items.map((i) => i.competency)).toEqual(["Kafka replay", "PostgreSQL"]);
    const first = b.plan.items[0]!;
    expect(first.sources.map((s) => s.kind)).toEqual(["team", "cv"]);
    // The invented CV quote is dropped, but the real requirement citation keeps the question.
    expect(b.plan.items[1]!.sources.map((s) => s.kind)).toEqual(["requirement"]);
  });

  it("flags a plan when the team's work changed afterwards", async () => {
    await seed();
    replies = [analysis, plan];
    await engine.prepare("1", await readable());
    await drain();
    expect((await engine.brief("1")).plan.contextChangedSincePrep).toBe(false);
    await engine.setTeamContext("100", []);
    expect((await engine.brief("1")).plan.contextChangedSincePrep).toBe(true);
  });

  it("repairs a malformed reply once, then fails cleanly rather than showing a spinner", async () => {
    await seed();
    replies = ["not json", analysis, "still not json", "nope"];
    await engine.prepare("1", []);
    await drain();
    expect((await engine.brief("1")).plan.status).toBe("failed");
    const [job] = await (
      await import("../src/backend/db")
    )
      .db()
      .query<{ status: string }>("SELECT status FROM jobs");
    expect(job?.status).toBe("failed");
  });

  it("uses only team sources the person may read", async () => {
    await seed();
    const [row] = await (
      await import("../src/backend/db")
    )
      .db()
      .query<{ id: string }>("SELECT id FROM team_context");
    let seen = "";
    useLlm(async ({ user }) => {
      seen += user;
      return seen.includes("T0.") ? plan : analysis;
    });
    await engine.prepare("1", ["not-a-readable-id"]);
    await drain();
    expect(row?.id).toBeTruthy();
    expect(seen).not.toContain("PAY-412");
  });
});

describe("assessment", () => {
  const transcript = [
    "Interviewer: How did you replay order events?",
    "Candidate: I added a PostgreSQL idempotency table keyed by event identifier and replayed one partition after a forced worker failure.",
    "Interviewer: What would make you roll back?",
    "Candidate: I watched Kafka consumer lag and paused the rollout when it exceeded two minutes.",
  ].join("\n");

  it("proposes levels only from quoted candidate passages, in code, and never without evidence", async () => {
    await seed();
    replies = [
      JSON.stringify({
        topics: [
          {
            topic: "PostgreSQL schema design",
            passages: [
              {
                quote:
                  "added a PostgreSQL idempotency table keyed by event identifier and replayed one partition after a forced worker failure",
                example: true,
                action: true,
                result: true,
                limits: false,
              },
            ],
          },
          {
            topic: "Kafka replay",
            passages: [
              {
                quote: "an invented sentence the candidate never said",
                example: true,
                action: true,
                result: true,
                limits: true,
              },
            ],
          },
          {
            topic: "Leadership of a team",
            passages: [
              {
                quote: "How did you replay order events?",
                example: true,
                action: true,
                result: true,
                limits: false,
              },
            ],
          }, // interviewer's words
        ],
        summary: "I recommend we hire this candidate.",
      }),
    ];
    await engine.sampleInterview("1", transcript);
    expect((await engine.assessment("1")).status).toBe("queued");
    await drain();
    const a = await engine.assessment("1");
    expect(a.status).toBe("needs_review");
    const by = Object.fromEntries(a.ratings.map((r) => [r.competency, r]));
    expect(by["PostgreSQL schema design"]).toMatchObject({
      level: "meets",
      assessed: true,
      confirmed: false,
    });
    expect(by["PostgreSQL schema design"]!.evidence).toHaveLength(1);
    // Invented quotes and the interviewer's own words are not evidence.
    expect(by["Kafka replay"]).toMatchObject({ level: "not_assessed", assessed: false });
    expect(by["Leadership of a team"]).toMatchObject({ level: "not_assessed" });
    // A verdict in the summary is replaced by a neutral one.
    expect(a.report?.summary).not.toMatch(/recommend|hire/i);
    // Only 1 of 3 competencies has evidence (33% coverage, under the 60% threshold): the score is
    // withheld as "insufficient evidence" instead of calling a strong answer a strong candidate.
    const brief = await engine.brief("1");
    expect(brief.score?.value).toBeNull();
    expect(brief.score?.coverage).toBeCloseTo(0.333, 3);
  });

  it("does not ask the model to rate anyone", async () => {
    await seed();
    let prompt = "";
    useLlm(async (req) => {
      prompt = req.system;
      return JSON.stringify({ topics: [], summary: "" });
    });
    await engine.sampleInterview("1", transcript);
    await drain();
    expect(prompt).not.toMatch(/rating|rate |score|hire|recommend a|reject|shortlist/i);
  });

  it("marks the assessment failed when the model keeps returning garbage", async () => {
    await seed();
    replies = ["x", "y"];
    await engine.sampleInterview("1", transcript);
    await drain();
    expect((await engine.assessment("1")).status).toBe("failed");
  });
});

import { contentText } from "../src/backend/llm";

describe("contentText (Forge LLMs reply shapes)", () => {
  it("returns a plain string unchanged", () => {
    expect(contentText('{"a":1}')).toBe('{"a":1}');
  });
  it("joins text parts instead of stringifying the wrapper", () => {
    expect(
      contentText([
        { type: "text", text: '{"matches":' },
        { type: "text", text: "[]}" },
      ]),
    ).toBe('{"matches":[]}');
  });
  it("ignores anything else", () => {
    expect(contentText(undefined)).toBe("");
    expect(contentText([{ type: "image" }])).toBe("");
  });
});

import { proposeLevel } from "../src/shared/proposal";

describe("proposeLevel", () => {
  const full = { quote: "q", example: true, action: true, result: true, limits: false };
  it("has no level without passages", () => expect(proposeLevel([]).level).toBe("not_assessed"));
  it("meets with one full passage", () => expect(proposeLevel([full]).level).toBe("meets"));
  it("exceeds needs two full passages and a stated limit", () => {
    expect(proposeLevel([full, full]).level).toBe("meets");
    expect(proposeLevel([full, { ...full, limits: true }]).level).toBe("exceeds");
  });
  it("partially meets with general statements or an example without its result", () => {
    expect(
      proposeLevel([{ quote: "q", example: false, action: false, result: false, limits: false }])
        .level,
    ).toBe("partially_meets");
    expect(
      proposeLevel([{ quote: "q", example: true, action: true, result: false, limits: false }])
        .level,
    ).toBe("partially_meets");
  });
  it("never proposes below, whatever the labels", () => {
    for (const bits of Array.from({ length: 16 }, (_, i) => i)) {
      const p = {
        quote: "q",
        example: !!(bits & 1),
        action: !!(bits & 2),
        result: !!(bits & 4),
        limits: !!(bits & 8),
      };
      expect(["not_assessed", "partially_meets", "meets", "exceeds"]).toContain(
        proposeLevel([p]).level,
      );
    }
  });
});
