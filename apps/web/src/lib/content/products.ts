import type { IconName } from "@/components/icons";
import type { Tint } from "@/components/marketing/page-blocks";

/** Product module pages (/product/[slug]). Honest copy: describes what the product does. */

export type VisualKey =
  | "add-candidate"
  | "chips"
  | "prepare"
  | "plan"
  | "interview"
  | "coverage"
  | "desktop"
  | "recovery"
  | "assess"
  | "evidence"
  | "decide"
  | "decision";

export type ProductModule = {
  slug: string;
  icon: IconName;
  name: string;
  tagline: string;
  description: string;
  heroVisual: VisualKey;
  tint: Tint;
  steps: { title: string; body: string }[];
  capabilities: { icon: IconName; title: string; body: string }[];
  spotlight: { title: string; body: string; points: string[]; visual: VisualKey; tint: Tint };
  safeguards: string[];
  faqs: { q: string; a: string }[];
};

export const PRODUCTS: ProductModule[] = [
  {
    slug: "candidates",
    icon: "candidates",
    name: "Candidates & roles",
    tagline: "Candidates in Jira, roles in Confluence",
    description:
      "Every candidate is a Jira work item with the CV attached, and every role is the Confluence job description your team already wrote. Ribby reads the page, drafts the rubric for a person to publish, and keeps the pipeline in step with your Jira workflow.",
    heroVisual: "add-candidate",
    tint: "warm",
    steps: [
      {
        title: "Use a Confluence page as the role",
        body: "On the job description, choose Use as Ribby role. Ribby drafts competencies and weights; a person publishes the rubric.",
      },
      {
        title: "Add candidates as work items",
        body: "Create a work item with the CV attached, or add one from Ribby. The CV is read inside Forge.",
      },
      {
        title: "Move them through your workflow",
        body: "A status change in Jira becomes the candidate's stage in Ribby, with no second board to update.",
      },
    ],
    capabilities: [
      {
        icon: "doc",
        title: "Roles from Confluence",
        body: "The requirements are read from the page in code, so the rubric matches what the team wrote.",
      },
      {
        icon: "roles",
        title: "The Ribby role macro",
        body: "The rubric, the team context and the live candidate pipeline, right on the role page.",
      },
      {
        icon: "upload",
        title: "CVs you can check",
        body: "Text PDFs, Word and plain-text CVs. Every quote Ribby uses is checked against the CV.",
      },
      {
        icon: "filter",
        title: "Your Jira workflow",
        body: "Stages follow the work item's status. Ribby never moves a candidate on its own.",
      },
      {
        icon: "search",
        title: "JQL for the score",
        body: "The approved score is stored on the work item, so you can filter with JQL.",
      },
      {
        icon: "lock",
        title: "Atlassian permissions",
        body: "People see a candidate only if they can open the work item in Jira.",
      },
    ],
    spotlight: {
      title: "The pipeline on the role page",
      body: "The Ribby role macro shows every candidate for the role and where each one is, so the hiring team sees the same picture in Confluence and Jira.",
      points: [
        "Counts by stage from Jira",
        "The published rubric beside it",
        "Team context with its sources",
      ],
      visual: "chips",
      tint: "mint",
    },
    safeguards: [
      "Rubrics are drafts until a person publishes them",
      "Protected characteristics are never extracted or used",
      "Every read runs as the person, with their Atlassian permissions",
    ],
    faqs: [
      {
        q: "Which CV formats are supported?",
        a: "Text PDFs, Word (.docx) and plain text. Scanned CVs need a vision model, which is on the roadmap.",
      },
      {
        q: "Do we need a special Jira project?",
        a: "Any project you choose in Ribby's settings. A separate project for hiring keeps candidate data apart.",
      },
      {
        q: "Who can see a candidate?",
        a: "Anyone who can open the work item in Jira. Ribby adds no access of its own.",
      },
    ],
  },
  {
    slug: "preparation",
    icon: "doc",
    name: "Interview preparation",
    tagline: "Questions built from the CV, the role and your team's real work",
    description:
      "Ribby compares the CV with every requirement, flags claims worth verifying and writes a question plan. Every question cites its source: a CV quote, a requirement, or the hiring team's recent Jira work, Confluence pages and the Atlassian team the Teamwork Graph links to that work.",
    heroVisual: "prepare",
    tint: "peach",
    steps: [
      {
        title: "Read the briefing",
        body: "Strengths, gaps and claims to verify, each linked to the CV quote behind it.",
      },
      {
        title: "Review the plan",
        body: "Questions per competency, citing the CV, the role or the team's Jira and Confluence work.",
      },
      {
        title: "Share it with the panel",
        body: "The plan lives on the work item, for everyone who can open it. When the team's work changes, Ribby proposes an update.",
      },
    ],
    capabilities: [
      {
        icon: "doc",
        title: "CV against the role",
        body: "What the CV shows for each requirement, with the quote that shows it.",
      },
      {
        icon: "quote",
        title: "Claims to verify",
        body: "Neutral prompts for statements that need more detail.",
      },
      {
        icon: "layers",
        title: "Team context",
        body: "Recent Jira work items, Confluence pages and the Teamwork Graph team behind them.",
      },
      {
        icon: "check",
        title: "Cited or dropped",
        body: "A question without a verifiable source never reaches the plan.",
      },
      {
        icon: "bolt",
        title: "Runs on Forge",
        body: "Forge LLMs on a Forge queue, so long steps never block Jira.",
      },
      {
        icon: "clock",
        title: "Ready in about a minute",
        body: "Prep that used to take an hour, done before the interview.",
      },
    ],
    spotlight: {
      title: "Questions about the work the hire will do",
      body: "A plan that asks about the incident the team fixed last month beats one written from a job ad. Every team citation opens the work item or page it came from.",
      points: [
        "Sources you can open",
        "Only what the person can see",
        "Updates proposed, never applied silently",
      ],
      visual: "plan",
      tint: "lilac",
    },
    safeguards: [
      "Questions are screened for protected topics before you see them",
      "Team context is filtered to what the person can open, right before each AI step",
      "Plans are drafts until an interviewer accepts them",
    ],
    faqs: [
      {
        q: "Where do questions come from?",
        a: "From the role's requirements, the CV and the hiring team's recent Jira and Confluence work. Each one cites its source.",
      },
      {
        q: "What does the Teamwork Graph add?",
        a: "The Atlassian team assigned to the team's recent work items, so questions can cite who the new hire would work with.",
      },
      {
        q: "Is the briefing shared with the candidate?",
        a: "No. It stays on the work item, for the people who can open it.",
      },
    ],
  },
  {
    slug: "copilot",
    icon: "spark",
    name: "Live copilot",
    tagline: "The next best question, while you talk",
    description:
      "Choose Run it live on a candidate and Ribby desktop opens beside the video call. After consent, it suggests follow-up questions grounded in the plan, the CV and what the candidate just said, and tracks which competencies are covered. When you finish, the transcript comes back into Jira.",
    heroVisual: "interview",
    tint: "lilac",
    steps: [
      {
        title: "Consent first",
        body: "Recording starts only after the interviewer confirms the candidate agreed.",
      },
      {
        title: "Listen and suggest",
        body: "Follow-ups appear within seconds, linked to the CV and the plan.",
      },
      {
        title: "Track coverage",
        body: "See which competencies have evidence and which still need questions.",
      },
    ],
    capabilities: [
      {
        icon: "spark",
        title: "Grounded follow-ups",
        body: "Suggestions reference the plan, the CV and what was just said.",
      },
      {
        icon: "check",
        title: "Coverage tracking",
        body: "Competencies light up as evidence is gathered.",
      },
      {
        icon: "shield",
        title: "Screened suggestions",
        body: "Job-related only. Blocked if a safety check fails.",
      },
      {
        icon: "mic",
        title: "Speaker separation",
        body: "Interviewer and candidate are kept on separate channels.",
      },
      {
        icon: "eye",
        title: "Glanceable",
        body: "One suggestion at a time, so you stay in the conversation.",
      },
      {
        icon: "upload",
        title: "Back into Jira",
        body: "The transcript returns to the work item, and the review starts there.",
      },
    ],
    spotlight: {
      title: "Never miss a competency",
      body: "Coverage updates as the conversation moves, so you know what to ask before time runs out.",
      points: ["Live coverage map", "Gaps flagged before the end", "Plan stays in view"],
      visual: "coverage",
      tint: "blue",
    },
    safeguards: [
      "No recording or transcription without recorded consent",
      "Suggestions about protected topics are blocked, and so is anything when checks fail",
      "No emotion, personality or voice analysis, ever",
    ],
    faqs: [
      {
        q: "Does a bot join the call?",
        a: "No. Ribby desktop runs on the interviewer's computer beside any video call, or in the room.",
      },
      {
        q: "Do I need the live copilot?",
        a: "No. You can upload the meeting's transcript (.vtt, .srt, .docx or .txt) on the work item instead, and the review works the same way.",
      },
      {
        q: "Can the candidate see the suggestions?",
        a: "No. Suggestions are visible only to the interviewer.",
      },
    ],
  },
  {
    slug: "desktop-app",
    icon: "desktop",
    name: "Ribby desktop",
    tagline: "Opened from Jira, beside any call or in the room",
    description:
      "A lightweight Windows and macOS app for the live interview. Run it live in Jira opens it already signed in as you, with the candidate's briefing and plan. It runs the consent check, records interviewer and candidate on separate channels, and sends the transcript back to Jira when you finish.",
    heroVisual: "desktop",
    tint: "blue",
    steps: [
      {
        title: "Run it live from Jira",
        body: "One click on the candidate opens the app, signed in, with the briefing and plan.",
      },
      {
        title: "Check consent, start",
        body: "A clear consent step, then capture begins on separate channels.",
      },
      {
        title: "Finish and sync",
        body: "The session syncs, and the transcript appears on the work item for review.",
      },
    ],
    capabilities: [
      {
        icon: "video",
        title: "Works with any call",
        body: "Teams, Zoom, Meet, Webex, or in person.",
      },
      {
        icon: "mic",
        title: "Separate channels",
        body: "Mic and system audio never mixed, so speakers stay clear.",
      },
      {
        icon: "lock",
        title: "Sign in with Atlassian",
        body: "Your Atlassian account, on Atlassian's own sign-in page. No Ribby password.",
      },
      {
        icon: "bolt",
        title: "Recovers from drops",
        body: "Network gaps are filled from the recording afterwards.",
      },
      {
        icon: "shield",
        title: "Signed by Forge",
        body: "Jira reaches Ribby's service through Forge Remote, with a Forge Invocation Token.",
      },
      {
        icon: "upload",
        title: "Resumable upload",
        body: "Large recordings upload in parts and resume after interruptions.",
      },
    ],
    spotlight: {
      title: "Built to survive real networks",
      body: "If the connection drops mid-interview, recording continues and the gaps are recovered from the audio afterwards.",
      points: ["Gap ledger per session", "Batch re-transcription", "Clear status on every session"],
      visual: "recovery",
      tint: "mint",
    },
    safeguards: [
      "Capture cannot start before the consent step is completed",
      "Local audio is deleted only after the server confirms the upload",
      "Ratings and the report are made in Jira, never in the app",
    ],
    faqs: [
      {
        q: "Which operating systems?",
        a: "Windows, from Download for Windows on this page. macOS (Apple Silicon and Intel) disk images are on the GitHub releases page; they're unsigned, so the first time, right-click the app and choose Open.",
      },
      {
        q: "How do I sign in?",
        a: "With your Atlassian account: choose Sign in with Atlassian in the app. Or choose Run it live on a candidate in Jira, and the app opens already signed in as you.",
      },
      {
        q: "What if the laptop crashes?",
        a: "The session is saved as it goes and resumes or uploads when the app restarts.",
      },
    ],
  },
  {
    slug: "ratings",
    icon: "scale",
    name: "Evidence-based ratings",
    tagline: "Quoted by AI, proposed by code, decided by people",
    description:
      'After the interview, Ribby quotes what the candidate said for each competency. A small, tested function turns that evidence into a proposed level; the model never judges a person. Missing evidence is "not assessed", never zero, and an interviewer confirms or changes every rating.',
    heroVisual: "assess",
    tint: "rose",
    steps: [
      {
        title: "Review the proposal",
        body: "A level for each competency, with the quotes that support it.",
      },
      {
        title: "Check the evidence",
        body: "Every quote is checked against the transcript before you see it.",
      },
      { title: "Confirm or change", body: "Nothing counts until an interviewer confirms it." },
    ],
    capabilities: [
      {
        icon: "quote",
        title: "Quoted evidence",
        body: "Every proposal cites what the candidate actually said.",
      },
      {
        icon: "scale",
        title: "Your rubric",
        body: "Levels follow the competencies and weights published for the role.",
      },
      {
        icon: "eye",
        title: "Gaps labelled",
        body: '"Not assessed" instead of a guess, and never counted as zero.',
      },
      {
        icon: "check",
        title: "Human confirmation",
        body: "Interviewers confirm or edit each rating.",
      },
      {
        icon: "spark",
        title: "Follow-ups for the gaps",
        body: "Cited questions for the next round on competencies the interview missed.",
      },
      {
        icon: "layers",
        title: "Transparent code",
        body: "The level comes from a tested function you can read, not from a model.",
      },
    ],
    spotlight: {
      title: "Evidence you can stand behind",
      body: "Quotes are checked against the transcript, so every rating traces back to something real.",
      points: [
        "Quotes verified against the source",
        "Levels proposed by code",
        "No invented evidence",
      ],
      visual: "evidence",
      tint: "peach",
    },
    safeguards: [
      "Ratings are proposals until a person confirms them",
      "Quotes must match the transcript exactly, or they're dropped",
      "No scores from voice, face, tone or personality",
    ],
    faqs: [
      {
        q: "Why doesn't the AI rate the candidate?",
        a: "Asking a model to judge a person is unreliable and unfair. The model only quotes and labels; code proposes the level; a person decides.",
      },
      {
        q: "What if the evidence is thin?",
        a: 'The competency is "not assessed", and Ribby can prepare cited follow-up questions for the next round.',
      },
      {
        q: "Can we use our own rubric?",
        a: "Yes. The rubric is drafted from your Confluence role page and published by a person.",
      },
    ],
  },
  {
    slug: "reports",
    icon: "reports",
    name: "Reports & Rovo",
    tagline: "Approved reports in Confluence, answers in Rovo",
    description:
      "Confirmed ratings become a structured report with an explainable score. Once a person approves it, the score is stored on the work item for JQL and the report is published to Confluence under the role page. The Ribby Hiring Copilot in Rovo answers questions about candidates and the team.",
    heroVisual: "decide",
    tint: "mint",
    steps: [
      {
        title: "Draft the report",
        body: "A structured write-up from confirmed ratings and their evidence.",
      },
      {
        title: "Approve and publish",
        body: "A person approves it, and Ribby publishes it to Confluence under the role page.",
      },
      {
        title: "Compare in Rovo",
        body: "Ask the Ribby Hiring Copilot to compare candidates on the same rubric.",
      },
    ],
    capabilities: [
      {
        icon: "reports",
        title: "Structured reports",
        body: "Summary, competencies, evidence and open questions.",
      },
      {
        icon: "scale",
        title: "Explainable score",
        body: "A weighted formula, withheld below 60% coverage.",
      },
      {
        icon: "search",
        title: "Score in JQL",
        body: "issue.property[ribby-score].value on every candidate work item.",
      },
      {
        icon: "spark",
        title: "Ribby Hiring Copilot",
        body: "A Rovo agent with five actions: brief, prepare, pipeline, compare and team context.",
      },
      {
        icon: "layers",
        title: "Atlassian MCP",
        body: "Four of the actions are MCP tools, so other agents can use them too.",
      },
      {
        icon: "doc",
        title: "Published to Confluence",
        body: "The approved report lives under the role page, with page history.",
      },
    ],
    spotlight: {
      title: "From interview to decision, on Atlassian",
      body: "The report, the score and the answers in Rovo all come from the same confirmed evidence, so the hiring team works from one picture.",
      points: [
        "Approved by a person",
        "Differences shown, never a winner",
        "History in Confluence and Jira",
      ],
      visual: "decision",
      tint: "lilac",
    },
    safeguards: [
      "No AI rankings, shortlists or recommendations; the agent refuses to",
      "Approved reports never change silently",
      "Comparisons show missing evidence instead of hiding it",
    ],
    faqs: [
      {
        q: "Does the AI pick the best candidate?",
        a: "No. Comparisons show differences on the same rubric; people make the decision.",
      },
      {
        q: "What can I ask the Ribby Hiring Copilot?",
        a: '"What should I verify in this CV?", "Prepare my interview for HIRE-12", "Compare the candidates for this role" or "What is this team working on?"',
      },
      {
        q: "Can other agents use Ribby?",
        a: "Yes. A site admin can enable the Ribby hiring tools for the Atlassian MCP server.",
      },
    ],
  },
];

export function getProduct(slug: string): ProductModule | undefined {
  return PRODUCTS.find((p) => p.slug === slug);
}
