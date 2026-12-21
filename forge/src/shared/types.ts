/** Shapes shared by the resolvers and the UI. They mirror docs/codegeist/forge-bridge-api.md. */

export type Status = "none" | "queued" | "running" | "ready" | "failed";

export type Source = {
  kind: "cv" | "requirement" | "team";
  label: string;
  url?: string;
  quote?: string;
  viaTeamworkGraph?: boolean;
};

export type CvProfile = {
  headline?: string;
  summary?: string;
  skills: string[];
  experience: { title: string; company: string; dates?: string; points: string[] }[];
  education: { institution: string; qualification?: string; dates?: string }[];
};

export type Brief = {
  candidate: { name: string; headline: string; issueKey: string };
  role: { title: string; pageId: string; url: string };
  stage: string;
  cvAnalysis: {
    status: Status;
    matches: {
      requirement: string;
      level: "met" | "partial" | "missing" | "unclear";
      evidence: string;
    }[];
    claimsToVerify: { claim: string; why: string }[];
    /** The CV read into a profile. Every fact is in the CV; the summary is Ribby's own words. */
    profile?: CvProfile;
  };
  plan: {
    status: Status;
    items: {
      id?: string;
      canPropose?: boolean;
      question: string;
      reason: string;
      competency: string;
      sources: Source[];
      relatedSources?: Source[];
      /** What a good answer includes (2 to 4 points), so the interviewer knows what to listen for. */
      keyPoints?: string[];
      /** Who wrote it: Ribby (from the evidence), a person on the team, or the team's question bank. */
      origin?: "ai" | "team" | "bank";
    }[];
    unavailableSources?: number;
    contextChangedSincePrep?: boolean;
    proposal?: {
      runId: string;
      itemId: string;
      revision: number;
      question: string;
      reason: string;
      sources: Source[];
    };
  };
  interviews: { id: string; startsAt: string; status: string }[];
  score: {
    value: number | null;
    coverage: number;
    /** True while some ratings are still AI proposals a person hasn't confirmed. */
    draft?: boolean;
    breakdown: { competency: string; weight: number; rating: number | null; assessed: boolean }[];
  } | null;
  /** `publishedUrl`: the Confluence page the approved report became, once someone published it. */
  report: { status: "none" | "draft" | "approved"; summary: string; publishedUrl?: string };
  links: { ribby: string; desktop: string; practice: string };
};

export type PipelineRow = {
  issueId: string;
  issueKey: string;
  name: string;
  stage: string;
  score: { value: number | null; coverage: number; draft?: boolean } | null;
  prep: Status;
  report: "none" | "draft" | "approved";
};
export type Pipeline = { candidates: PipelineRow[] };

/** The Ribby app's lists in one read (home, candidates, roles, interviews, reports). */
export type WorkspaceData = {
  roles: { pageId: string; title: string; url: string; rubric: RubricStatus; candidates: number }[];
  candidates: (PipelineRow & {
    rolePageId: string;
    roleTitle: string;
    hasCv: boolean;
    assessment: "none" | "queued" | "running" | "failed" | "needs_review" | "approved";
    interviewed: boolean;
    updatedAt: string;
  })[];
  interviews: {
    id: string;
    issueKey: string;
    name: string;
    roleTitle: string;
    startsAt: string;
    durationMinutes: number;
    status: string;
  }[];
  reports: {
    issueKey: string;
    name: string;
    roleTitle: string;
    status: "draft" | "approved";
    summary: string;
    approvedAt: string | null;
    createdAt: string;
    score: { value: number | null; coverage: number; draft?: boolean } | null;
  }[];
  /** Work items in the hiring project that aren't linked to a role yet. */
  unlinked?: { issueKey: string; name: string }[];
  hiringProjectKey?: string;
  /** Every project candidates live in: the default plus any a role names. */
  hiringProjectKeys?: string[];
};

export type Comparison = {
  status: Status;
  summary?: {
    text: string;
    differences: { competency: string; text: string; missing: string[] }[];
  };
  grid: {
    issueId: string;
    issueKey: string;
    name: string;
    score: { value: number | null; coverage: number } | null;
    ratings: {
      competency: string;
      weight: number;
      level: string | null;
      rating: number | null;
      assessed: boolean;
    }[];
  }[];
};

export type RubricStatus = "published" | "draft" | "drafting" | "none";

export type RoleView = {
  role: {
    title: string;
    url: string;
    requirements: { text: string; priority: string }[];
    competencies: { name: string; weight: number }[];
  };
  teamContext: { count: number; updatedAt: string | null };
  rubric?: {
    status: RubricStatus;
    competencies: { name: string; weight: number; description: string }[];
  };
};

export type Assessment = {
  status: "none" | "queued" | "running" | "failed" | "needs_review" | "approved";
  assessmentId: string | null;
  ratings: {
    id: string;
    competency: string;
    level: string | null;
    /** What the AI proposed before a person confirmed or changed it. */
    proposed: string | null;
    rating: number | null;
    assessed: boolean;
    confirmed: boolean;
    reason: string;
    evidence: { quote: string; source: string }[];
  }[];
  /** Each planned question with key points: which points the candidate's own words touched. */
  answers: {
    id: string;
    question: string;
    verdict: string;
    quote: string;
    keyPoints?: { text: string; covered: boolean; quote: string }[];
  }[];
  report: { status: "none" | "draft" | "approved"; summary: string; markdown: string } | null;
};

export type Report = {
  status: "none" | "draft" | "approved";
  approved: boolean;
  reportId?: string;
  markdown: string;
  score: number | null;
};

export type TeamContextItem = {
  kind: "issue" | "page" | "goal" | "person" | "team" | "graph";
  title: string;
  url: string;
  excerpt: string;
};

export type GraphContextStatus = {
  state: "unconfigured" | "empty" | "unavailable" | "connected";
  items: number;
};

/** A role the app knows about: a Confluence page turned into a Ribby role. */
export type RoleRef = {
  pageId: string;
  title: string;
  url: string;
  spaceKey?: string;
  /** Where the hiring team works, for team context. */
  teamProjectKey?: string;
  teamSpaceKey?: string;
  /** The Jira project this role's candidates go to. Unset: the site's default. */
  hiringProjectKey?: string;
  reportsParentId?: string;
  graphContext?: GraphContextStatus;
};

export type Settings = {
  teamworkQueryKey?: string | null;
  hiringProjectKey?: string;
  connectedAt?: string;
  ribbyUrl?: string;
};

/** Progress of the "create a fictional hiring scenario" setup on the admin page. */
export type DemoProgress = {
  step: number;
  finished: boolean;
  rolePageId?: string;
  issues?: string[];
};

/** A question the team asks often, with what a good answer includes. */
export type BankQuestion = {
  id: string;
  question: string;
  keyPoints: string[];
  competency: string;
  createdAt: string;
};
