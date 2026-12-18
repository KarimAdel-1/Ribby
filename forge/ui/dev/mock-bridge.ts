/**
 * A stand-in for @forge/bridge so the Custom UI can be previewed in a normal browser:
 *   npm run preview  →  http://localhost:5173/?module=jira:issuePanel
 * It answers the same resolver names the real backend does, with a fictional hiring scenario.
 */
type Json = Record<string, unknown>;

const params = new URLSearchParams(location.search);
const type = params.get("module") ?? "jira:issuePanel";
const stage = params.get("stage") ?? "scored"; // empty | prepped | scored

const role = {
  pageId: "100",
  title: "Platform engineer, Order Events",
  url: "https://demo.atlassian.net/wiki/spaces/ENG/pages/100",
  spaceKey: "ENG",
  teamProjectKey: "PAY",
  teamSpaceKey: "ENG",
  reportsParentId: "100",
  graphContext: { state: "connected", items: 6 },
};
const competencies = [
  {
    name: "PostgreSQL schema design and online migrations",
    weight: 3,
    description: "Designs schemas and ships migrations without downtime.",
  },
  {
    name: "Kafka partitioning and consumer replay",
    weight: 3,
    description: "Keeps ordering and idempotency across replay.",
  },
  {
    name: "TypeScript services and integration tests",
    weight: 2,
    description: "Writes tests that catch real failures.",
  },
  {
    name: "Explain a design trade-off and its effect on reliability",
    weight: 1,
    description: "Names costs honestly and links them to reliability.",
  },
];
const src = (kind: string, label: string, extra: Json = {}) => ({ kind, label, ...extra });
const items = [
  {
    id: "q1",
    question:
      "The payments team moved refunds to an event-driven flow last month (PAY-412). How did you keep consumers idempotent in your Kafka project at Acme Bank?",
    reason:
      "Connects the candidate's Kafka replay work to the problem the team is solving right now.",
    competency: "Kafka partitioning and consumer replay",
    sources: [
      src("team", "PAY-412 Refunds as events", {
        url: "https://demo.atlassian.net/browse/PAY-412",
        viaTeamworkGraph: true,
        quote: "Consumers must stay idempotent on replay.",
      }),
      src("cv", "CV", {
        quote: "Partitioned Kafka order events by customer and tested consumer replay.",
      }),
    ],
  },
  {
    id: "q2",
    question:
      "Walk me through the online schema migration you designed: what was the rollback plan?",
    reason: "The CV claims an online migration but gives no rollback detail.",
    competency: "PostgreSQL schema design and online migrations",
    sources: [
      src("cv", "CV", {
        quote: "Designed PostgreSQL tables and indexes for an online schema migration.",
      }),
      src("requirement", "PostgreSQL schema design and online migrations", { url: role.url }),
    ],
  },
  {
    id: "q3",
    question: "Which failure did your integration tests catch that unit tests missed?",
    reason: "Probes how deep the testing claim goes.",
    competency: "TypeScript services and integration tests",
    sources: [
      src("cv", "CV", {
        quote: "Built TypeScript integration tests that check for duplicate notifications.",
      }),
    ],
  },
];
const matches = [
  {
    requirement: competencies[0]!.name,
    level: "met",
    evidence: "Designed PostgreSQL tables and indexes for an online schema migration.",
  },
  {
    requirement: competencies[1]!.name,
    level: "met",
    evidence: "Partitioned Kafka order events by customer and tested consumer replay.",
  },
  {
    requirement: competencies[2]!.name,
    level: "partial",
    evidence: "Built TypeScript integration tests.",
  },
  { requirement: competencies[3]!.name, level: "unclear", evidence: "" },
];
const ratings = [
  {
    id: "r1",
    competency: competencies[0]!.name,
    level: "meets",
    proposed: "meets",
    rating: 75,
    assessed: true,
    confirmed: true,
    reason: "Built an idempotency table keyed by event identifier.",
    evidence: [
      {
        quote: "I added a PostgreSQL idempotency table keyed by event identifier.",
        source: "transcript",
      },
    ],
  },
  {
    id: "r2",
    competency: competencies[1]!.name,
    level: "exceeds",
    proposed: "exceeds",
    rating: 100,
    assessed: true,
    confirmed: false,
    reason: "Replayed a partition after a forced failure and measured consumer lag.",
    evidence: [
      {
        quote:
          "A TypeScript integration test replayed one customer partition after a forced worker failure.",
        source: "transcript",
      },
    ],
  },
  {
    id: "r3",
    competency: competencies[2]!.name,
    level: "meets",
    proposed: "meets",
    rating: 75,
    assessed: true,
    confirmed: false,
    reason: "Tests verified one notification per event.",
    evidence: [{ quote: "verified one notification per event", source: "transcript" }],
  },
  {
    id: "r4",
    competency: competencies[3]!.name,
    level: "not_assessed",
    proposed: "not_assessed",
    rating: null,
    assessed: false,
    confirmed: false,
    reason: "The interview didn't cover this.",
    evidence: [],
  },
];
const brief = () => ({
  candidate: { name: "Sam Vale", headline: "cv.pdf", issueKey: "HIRE-1" },
  role: { title: role.title, pageId: role.pageId, url: role.url },
  stage: "Interview",
  cvAnalysis: {
    status: stage === "empty" ? "none" : "ready",
    matches: stage === "empty" ? [] : matches,
    claimsToVerify:
      stage === "empty"
        ? []
        : [
            {
              claim: "tested consumer replay",
              why: "Ask how they proved no duplicate side effects.",
            },
          ],
  },
  plan: { status: stage === "empty" ? "none" : "ready", items: stage === "empty" ? [] : items },
  interviews:
    stage === "scored" ? [{ id: "i1", startsAt: "2026-12-17T10:00:00Z", status: "completed" }] : [],
  score:
    stage === "scored"
      ? {
          value: 88,
          coverage: 0.889,
          draft: true,
          breakdown: ratings.map((r, i) => ({
            competency: r.competency,
            weight: competencies[i]!.weight,
            rating: r.rating,
            assessed: r.assessed,
          })),
        }
      : null,
  report: {
    status: stage === "scored" ? "draft" : "none",
    summary:
      stage === "scored"
        ? "Strong evidence on data design and replay; trade-off reasoning was not covered."
        : "",
  },
  links: { ribby: "", desktop: "", practice: "" },
});
const row = (key: string, name: string, s: Json) => ({
  issueId: key,
  issueKey: key,
  name,
  stage: "Interview",
  prep: "ready",
  report: "draft",
  score: s,
});
const approvedRow = {
  ...row("HIRE-4", "Lena Fischer", { value: 82, coverage: 1 }),
  report: "approved",
};
const pipeline = {
  candidates: [
    { ...row("HIRE-1", "Sam Vale", { value: 88, coverage: 0.889, draft: true }) },
    approvedRow,
    row("HIRE-2", "Jo Moss", { value: 54, coverage: 0.667 }),
    { ...row("HIRE-3", "Priya Nair", null as never), prep: "none", report: "none" },
  ],
};

const role2 = {
  pageId: "200",
  title: "Product designer, Checkout",
  url: "https://demo.atlassian.net/wiki/spaces/ENG/pages/200",
};
const wsRow = (key: string, name: string, r: { pageId: string; title: string }, extra: Json) => ({
  issueId: key,
  issueKey: key,
  name,
  stage: "Interview",
  rolePageId: r.pageId,
  roleTitle: r.title,
  hasCv: true,
  prep: "ready",
  assessment: "none",
  interviewed: false,
  score: null,
  report: "none",
  updatedAt: "2026-12-15T10:00:00Z",
  ...extra,
});
const workspace = () => ({
  roles: [
    { pageId: role.pageId, title: role.title, url: role.url, rubric: "published", candidates: 4 },
    { pageId: role2.pageId, title: role2.title, url: role2.url, rubric: "draft", candidates: 2 },
  ],
  candidates: [
    wsRow("HIRE-1", "Sam Vale", role, {
      assessment: "needs_review",
      interviewed: true,
      score: { value: 88, coverage: 0.889, draft: true },
      report: "draft",
    }),
    wsRow("HIRE-4", "Lena Fischer", role, {
      assessment: "approved",
      interviewed: true,
      score: { value: 82, coverage: 1 },
      report: "approved",
    }),
    wsRow("HIRE-2", "Jo Moss", role, {
      assessment: "needs_review",
      interviewed: true,
      score: { value: 54, coverage: 0.667 },
      report: "draft",
    }),
    wsRow("HIRE-3", "Priya Nair", role, { prep: "running" }),
    wsRow("HIRE-5", "Tomás Ruiz", role2, {}),
    wsRow("HIRE-6", "Aiko Tanaka", role2, { prep: "none", hasCv: false }),
  ],
  interviews: [
    {
      id: "i3",
      issueKey: "HIRE-5",
      name: "Tomás Ruiz",
      roleTitle: role2.title,
      startsAt: "2026-12-18T09:30:00Z",
      durationMinutes: 45,
      status: "scheduled",
    },
    {
      id: "i1",
      issueKey: "HIRE-1",
      name: "Sam Vale",
      roleTitle: role.title,
      startsAt: "2026-12-15T10:00:00Z",
      durationMinutes: 45,
      status: "completed",
    },
    {
      id: "i2",
      issueKey: "HIRE-2",
      name: "Jo Moss",
      roleTitle: role.title,
      startsAt: "2026-12-14T15:00:00Z",
      durationMinutes: 45,
      status: "completed",
    },
    {
      id: "i4",
      issueKey: "HIRE-4",
      name: "Lena Fischer",
      roleTitle: role.title,
      startsAt: "2026-12-12T11:00:00Z",
      durationMinutes: 60,
      status: "completed",
    },
  ],
  reports: [
    {
      issueKey: "HIRE-1",
      name: "Sam Vale",
      roleTitle: role.title,
      status: "draft",
      summary: "Strong evidence on data design and replay; trade-off reasoning was not covered.",
      approvedAt: null,
      createdAt: "2026-12-15T11:00:00Z",
      score: { value: 88, coverage: 0.889, draft: true },
    },
    {
      issueKey: "HIRE-4",
      name: "Lena Fischer",
      roleTitle: role.title,
      status: "approved",
      summary: "Clear examples of online migrations with rollback; good on replay.",
      approvedAt: "2026-12-13T09:00:00Z",
      createdAt: "2026-12-12T12:00:00Z",
      score: { value: 82, coverage: 1 },
    },
  ],
  unlinked: [{ issueKey: "HIRE-7", name: "Noor Haddad" }],
  hiringProjectKey: "HIRE",
});

const handlers: Record<string, (p: Json) => unknown> = {
  workspace,
  roles: () => [role, role2],
  rolePages: () => [
    {
      pageId: "300",
      title: "Data engineer, Ledger",
      spaceKey: "ENG",
      spaceName: "Engineering",
      isRole: false,
    },
    { pageId: "100", title: role.title, spaceKey: "ENG", spaceName: "Engineering", isRole: true },
  ],
  // ?stage=no-role and ?stage=role-not-ready show the panel before a role is set.
  panel: () =>
    stage === "no-role"
      ? { state: "no-role", roles: [] }
      : stage === "role-not-ready"
        ? { state: "role-not-ready", pageId: "300", roles: [role] }
        : {
            state: "ready",
            roles: [role],
            brief: brief(),
            hasCv: true,
            sampleTranscript:
              stage === "empty"
                ? "Interviewer: How did you design the database and replay your order events?\nCandidate: I added a PostgreSQL idempotency table keyed by event identifier."
                : undefined,
          },
  assessment: () => ({
    status: "needs_review",
    assessmentId: "a1",
    ratings,
    answers: [],
    report: { status: "draft", summary: "", markdown: "" },
  }),
  overview: () => ({ roles: [{ role, pipeline }], unlinked: 2 }),
  advanceDemo: () => ({ step: 5, finished: true, rolePageId: "100", issues: ["HIRE-5", "HIRE-6"] }),
  publishDemoRubric: () => ({ ok: true }),
  roleCard: () => ({
    linked: true,
    ref: role,
    view: {
      role: {
        title: role.title,
        url: role.url,
        requirements: competencies.map((c) => ({ text: c.name, priority: "must" })),
        competencies,
      },
      teamContext: { count: 14, updatedAt: "2026-12-15" },
      rubric: { status: "draft", competencies },
    },
    pipeline,
  }),
  // ?stage=empty shows Get started as on a fresh install.
  settings: () =>
    stage === "empty" ? {} : { connectedAt: "2026-12-15T09:00:00Z", hiringProjectKey: "HIRE" },
  projects: () => [
    { id: "1", key: "HIRE", name: "Hiring" },
    { id: "2", key: "PAY", name: "Payments" },
  ],
  compare: () => ({
    candidates: [],
    result: {
      status: "ready",
      summary: {
        text: "2 competencies differ. This lists differences only; people decide.",
        differences: [
          {
            competency: competencies[1]!.name,
            text: "Sam: Exceeds · Jo: Partially meets",
            missing: [],
          },
        ],
      },
      grid: [
        {
          issueId: "1",
          issueKey: "HIRE-1",
          name: "Sam Vale",
          score: { value: 88, coverage: 0.889 },
          ratings: ratings.map((r) => ({ ...r, weight: 1 })),
        },
        {
          issueId: "2",
          issueKey: "HIRE-2",
          name: "Jo Moss",
          score: { value: 54, coverage: 0.667 },
          ratings: ratings.map((r) => ({ ...r, weight: 1, rating: r.rating ? 50 : null })),
        },
      ],
    },
  }),
};

export async function invoke(name: string, payload: Json = {}) {
  await new Promise((r) => setTimeout(r, 150));
  const h = handlers[name];
  if (!h) return { ok: true, data: { ok: true } };
  return { ok: true, data: h(payload) };
}
export const view = {
  getContext: async () => ({
    siteUrl: "https://demo.atlassian.net",
    extension: {
      type,
      issue: { key: "HIRE-1" },
      project: { key: "HIRE" },
      content: { id: "100" },
      space: { key: "ENG" },
    },
  }),
};
// The preview has no Jira URL to keep the route in: history lives in memory.
const listeners = new Set<(u: { location: { pathname: string } }) => void>();
const memory = {
  location: { pathname: params.get("path") ?? "/" },
  push(p: string) {
    memory.location = { pathname: p };
    listeners.forEach((l) => l({ location: memory.location }));
  },
  listen(fn: (u: { location: { pathname: string } }) => void) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};
(view as Json).createHistory = async () => memory;
export const router = {
  open: async (url: string) => void console.info("open", url),
  navigate: async (url: string) => void console.info("navigate", url),
};
export const rovo = { open: async (p: unknown) => void console.info("rovo", p) };
export async function requestJira(path: string) {
  return {
    ok: true,
    status: 200,
    json: async () => (path.includes("myself") ? { displayName: "Alex Morgan" } : {}),
  };
}
