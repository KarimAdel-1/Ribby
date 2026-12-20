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

  it("reads the CV into a profile that holds only what the CV says", async () => {
    await seed();
    const profile = JSON.stringify({
      headline: "Principal Kafka architect", // not in the CV
      summary: "Backend engineer with database and event-streaming work.",
      skills: ["PostgreSQL", "Kafka", "Rust", "PostgreSQL"], // Rust is invented, PostgreSQL repeated
      experience: [
        {
          title: "Designed PostgreSQL tables",
          company: "Acme Payments", // invented
          points: [
            "Partitioned Kafka order events by customer",
            "Ran the company's whole data platform", // invented
          ],
        },
        { title: "CTO", company: "Globex", points: [] }, // invented entirely
      ],
      education: [{ institution: "MIT", qualification: "PhD" }],
    });
    replies = [analysis, plan, profile];
    await engine.prepare("1", await readable());
    await drain();
    const p = (await engine.brief("1")).cvAnalysis.profile!;
    expect(p.headline).toBeUndefined();
    expect(p.summary).toMatch(/event-streaming/);
    expect(p.skills).toEqual(["PostgreSQL", "Kafka"]);
    expect(p.experience).toEqual([
      {
        title: "Designed PostgreSQL tables",
        company: "",
        points: ["Partitioned Kafka order events by customer"],
      },
    ]);
    expect(p.education).toEqual([]);
  });

  it("keeps the plan when the profile can't be read", async () => {
    await seed();
    replies = [analysis, plan]; // no reply left for the profile
    await engine.prepare("1", await readable());
    await drain();
    const b = await engine.brief("1");
    expect(b.plan.status).toBe("ready");
    expect(b.cvAnalysis.profile).toBeUndefined();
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

  it("ignores what the candidate took back and mere agreement with the interviewer", async () => {
    await seed();
    const passage = (quote: string, flags: Record<string, boolean> = {}) => ({
      quote,
      example: true,
      action: true,
      result: true,
      limits: false,
      ...flags,
    });
    replies = [
      JSON.stringify({
        topics: [
          {
            topic: "PostgreSQL schema design",
            passages: [
              passage("I added a PostgreSQL idempotency table keyed by event identifier", {
                retracted: true,
              }),
            ],
          },
          {
            topic: "Kafka replay",
            passages: [
              passage("I watched Kafka consumer lag", { echo: true }),
              passage("paused the rollout when it exceeded two minutes"),
            ],
          },
        ],
        summary: "",
      }),
    ];
    await engine.sampleInterview("1", transcript);
    await drain();
    const by = Object.fromEntries(
      (await engine.assessment("1")).ratings.map((r) => [r.competency, r]),
    );
    expect(by["PostgreSQL schema design"]).toMatchObject({ level: "not_assessed" });
    expect(by["Kafka replay"]!.evidence.map((e) => e.quote)).toEqual([
      "paused the rollout when it exceeded two minutes",
    ]);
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

describe("team-question proposals and follow-up questions", () => {
  const analysis = JSON.stringify({
    matches: [{ index: 0, level: "met", evidence: "Designed PostgreSQL tables and indexes" }],
    claims: [],
  });
  const plan = JSON.stringify({
    questions: [
      {
        question: "How did you keep Kafka consumers idempotent during replay?",
        reason: "Matches PAY-412.",
        competency: "Kafka replay",
        cites: [{ ref: "T0" }],
      },
    ],
  });
  const readable = async () => (await engine.prepSources("1")).sources.map((x) => x.id);
  const prepared = async () => {
    await seed();
    replies = [analysis, plan];
    await engine.prepare("1", await readable());
    await drain();
    return (await engine.brief("1")).plan.items[0]!;
  };

  it("proposes an update to one question without changing the plan, and a person applies it", async () => {
    const before = await prepared();
    await engine.setTeamContext("100", [
      {
        kind: "page",
        title: "Refunds: outbox pattern decision",
        url: "https://x/wiki/p/7",
        excerpt: "Refund events now go through a transactional outbox.",
      },
    ]);
    expect((await engine.brief("1")).plan.contextChangedSincePrep).toBe(true);
    replies = [
      JSON.stringify({
        question: "How would you publish refund events through a transactional outbox?",
        reason: "The team moved refunds to an outbox.",
        cites: [{ ref: "T0" }],
      }),
    ];
    await engine.prepare("1", await readable(), { proposeForItemId: before.id });
    await drain();
    const b = await engine.brief("1");
    expect(b.plan.status).toBe("ready");
    expect(b.plan.items.map((i) => i.question)).toEqual([before.question]);
    expect(b.plan.proposal).toMatchObject({ itemId: before.id, revision: 1 });
    expect(b.plan.proposal!.sources.map((s) => s.kind)).toEqual(["team"]);

    await engine.reviewTeamQuestion("1", [], {
      runId: b.plan.proposal!.runId,
      revision: 1,
      decision: "apply",
    });
    const after = await engine.brief("1");
    expect(after.plan.items[0]!.question).toMatch(/transactional outbox/);
    expect(after.plan.proposal).toBeUndefined();
    expect(after.plan.contextChangedSincePrep).toBe(false);
  });

  it("drops a proposed update that cites nothing it can verify, and keeps the plan ready", async () => {
    const before = await prepared();
    replies = [
      JSON.stringify({
        question: "Tell me about outboxes in general please.",
        cites: [{ ref: "T9" }],
      }),
    ];
    await engine.prepare("1", await readable(), { proposeForItemId: before.id });
    await drain();
    const b = await engine.brief("1");
    expect(b.plan.status).toBe("ready");
    expect(b.plan.proposal).toBeUndefined();
    expect(b.plan.items[0]!.question).toBe(before.question);
  });

  it("adds cited follow-up questions for a competency the interview didn't assess", async () => {
    await prepared();
    replies = [JSON.stringify({ topics: [], summary: "" })];
    await engine.sampleInterview("1", "Interviewer: Hello.\nCandidate: Hi, thanks for having me.");
    await drain();
    const rating = (await engine.assessment("1")).ratings.find(
      (r) => r.competency === "Leadership of a team",
    )!;
    expect(rating.level).toBe("not_assessed");
    replies = [
      JSON.stringify({
        questions: [
          {
            question: "Tell me about a time you led a team through a risky release.",
            reason: "Leadership had no evidence.",
            cites: [{ ref: "R2" }],
          },
          { question: "Are you planning to have children soon?", cites: [{ ref: "R2" }] },
          { question: "Describe your leadership philosophy in detail.", cites: [] },
        ],
      }),
    ];
    await engine.prepare("1", await readable(), { followUpRatingId: rating.id });
    await drain();
    const items = (await engine.brief("1")).plan.items;
    expect(items).toHaveLength(2);
    expect(items[1]).toMatchObject({ competency: "Leadership of a team" });
    expect(items[1]!.sources.map((s) => s.kind)).toEqual(["requirement"]);
  });

  it("refuses follow-ups for a competency that was assessed", async () => {
    await prepared();
    replies = [
      JSON.stringify({
        topics: [
          {
            topic: "PostgreSQL schema design",
            passages: [
              {
                quote: "Designed PostgreSQL tables and indexes for the migration last year",
                example: true,
                action: true,
                result: true,
                limits: false,
              },
            ],
          },
        ],
        summary: "",
      }),
    ];
    await engine.sampleInterview(
      "1",
      "Interviewer: Tell me.\nCandidate: Designed PostgreSQL tables and indexes for the migration last year.",
    );
    await drain();
    const rating = (await engine.assessment("1")).ratings.find(
      (r) => r.competency === "PostgreSQL schema design",
    )!;
    expect(rating.level).toBe("meets");
    await expect(
      engine.prepare("1", await readable(), { followUpRatingId: rating.id }),
    ).rejects.toThrow(/didn't assess/);
  });
});
