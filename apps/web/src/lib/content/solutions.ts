import type { IconName } from "@/components/icons";
import type { Tint } from "@/components/marketing/page-blocks";
import type { VisualKey } from "./products";

/** Audience pages (/solutions/[slug]). */

export type Solution = {
  slug: string;
  icon: IconName;
  audience: string;
  title: string;
  description: string;
  visual: VisualKey;
  tint: Tint;
  challenges: { problem: string; answer: string }[];
  /** Each stage shows a live product screen: a module scene (see components/marketing/animated/scenes). */
  workflow: { title: string; body: string; scene: { slug: string; step: number } }[];
  modules: string[];
  outcome: string;
};

export const SOLUTIONS: Solution[] = [
  {
    slug: "team-leads",
    icon: "team",
    audience: "Team leads",
    title: "Interview for the work your team actually does",
    description:
      "Your team's Jira work items, Confluence decisions and Atlassian team become cited interview questions, so candidates are asked about the problems they would really work on.",
    visual: "chips",
    tint: "warm",
    challenges: [
      {
        problem: "Interview questions come from a generic job ad",
        answer:
          "Questions cite the team's recent work items and pages, and the Teamwork Graph team behind them.",
      },
      {
        problem: "The plan goes stale as the team's work moves on",
        answer:
          "When a cited page or work item changes, Ribby proposes an updated question for you to apply or dismiss.",
      },
      {
        problem: "Writing a rubric takes a meeting",
        answer:
          "Ribby drafts it from the Confluence job description you already have; you publish it.",
      },
      {
        problem: "Hiring lives in a separate tool nobody opens",
        answer:
          "Candidates are Jira work items and roles are Confluence pages, where the team works.",
      },
    ],
    workflow: [
      {
        title: "Define the role",
        body: "Use the Confluence job description as the role and publish the rubric.",
        scene: { slug: "candidates", step: 0 },
      },
      {
        title: "Prepare",
        body: "Plans cite the CV, the role and your team's Jira and Confluence work.",
        scene: { slug: "preparation", step: 1 },
      },
      {
        title: "Review",
        body: "Read the approved report under the role page in Confluence.",
        scene: { slug: "reports", step: 1 },
      },
    ],
    modules: ["candidates", "preparation", "reports"],
    outcome: "Interviews about the real work",
  },
  {
    slug: "hr-teams",
    icon: "roles",
    audience: "In-house HR teams",
    title: "One fair, structured process, on Atlassian",
    description:
      "Give every hiring team the same structured process inside the Jira and Confluence they already use, without another tool to administer.",
    visual: "plan",
    tint: "lilac",
    challenges: [
      {
        problem: "Each department hires its own way",
        answer: "Published rubrics and cited plans keep interviews consistent and fair.",
      },
      {
        problem: "Interviewers aren't trained to probe",
        answer: "Briefings and live suggestions help every interviewer ask good follow-ups.",
      },
      {
        problem: "Decisions are hard to audit",
        answer:
          "Confirmed ratings, approved reports and the score are kept in Jira and Confluence, with history.",
      },
      {
        problem: "Another tool, another set of permissions",
        answer:
          "Ribby uses Atlassian permissions: people see a candidate only if they can open the work item.",
      },
    ],
    workflow: [
      {
        title: "Set the standard",
        body: "Turn job descriptions into rubrics a person publishes.",
        scene: { slug: "preparation", step: 1 },
      },
      {
        title: "Support interviewers",
        body: "Preparation and the live copilot for every interview.",
        scene: { slug: "copilot", step: 2 },
      },
      {
        title: "Decide fairly",
        body: "Compare on the same rubric; people decide.",
        scene: { slug: "reports", step: 2 },
      },
    ],
    modules: ["preparation", "ratings", "reports"],
    outcome: "Consistent, auditable hiring",
  },
  {
    slug: "hiring-managers",
    icon: "check",
    audience: "Hiring managers",
    title: "Clear evidence for every hiring decision",
    description:
      "See what each candidate actually said against the requirements you care about, and ask Rovo about any candidate or role.",
    visual: "decide",
    tint: "mint",
    challenges: [
      {
        problem: 'Feedback is vague: "seemed strong"',
        answer: "Ratings come with quotes, so you see the evidence behind every level.",
      },
      {
        problem: "Comparing candidates is apples to oranges",
        answer:
          "The Ribby Hiring Copilot compares candidates on the same rubric and shows the gaps, never a winner.",
      },
      {
        problem: "Too many debrief meetings",
        answer: "Approved reports in Confluence give everyone the same picture before you meet.",
      },
      {
        problem: "Hard to explain a score later",
        answer:
          "The score is a weighted formula on confirmed ratings, and withheld when coverage is too low.",
      },
    ],
    workflow: [
      {
        title: "Define the role",
        body: "Agree the requirements and the rubric on the Confluence page.",
        scene: { slug: "candidates", step: 0 },
      },
      {
        title: "Review evidence",
        body: "Read reports with quotes for every competency.",
        scene: { slug: "ratings", step: 1 },
      },
      {
        title: "Decide",
        body: "Compare in Rovo, then move the work item in Jira.",
        scene: { slug: "reports", step: 2 },
      },
    ],
    modules: ["ratings", "reports", "candidates"],
    outcome: "Confident, explainable decisions",
  },
  {
    slug: "interviewers",
    icon: "mic",
    audience: "Interviewers",
    title: "Be present in the interview; we take the notes",
    description:
      "Prepare from the work item in minutes, run the interview live with Ribby desktop, and finish your review in Jira with the evidence already gathered.",
    visual: "interview",
    tint: "blue",
    challenges: [
      {
        problem: "Typing notes means not listening",
        answer: "The conversation is captured, with consent, so you can focus on the person.",
      },
      {
        problem: "Running out of good follow-ups",
        answer: "The copilot suggests follow-ups grounded in what was just said.",
      },
      {
        problem: "Forgetting a competency",
        answer: "Coverage tracking shows what's still missing before time runs out.",
      },
      {
        problem: "Assessments take ages",
        answer: "Proposed levels with quotes are ready for you to confirm in Jira.",
      },
    ],
    workflow: [
      {
        title: "Prepare",
        body: "Read the briefing and plan on the work item.",
        scene: { slug: "preparation", step: 0 },
      },
      {
        title: "Interview",
        body: "Run it live; the copilot listens and suggests.",
        scene: { slug: "desktop-app", step: 1 },
      },
      {
        title: "Assess",
        body: "Confirm ratings backed by quotes.",
        scene: { slug: "ratings", step: 2 },
      },
    ],
    modules: ["preparation", "copilot", "desktop-app"],
    outcome: "Better interviews in less time",
  },
];

export function getSolution(slug: string): Solution | undefined {
  return SOLUTIONS.find((s) => s.slug === slug);
}
