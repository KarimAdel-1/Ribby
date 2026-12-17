import type { Metadata } from "next";
import { Icon } from "@/components/icons";
import { FinalCta } from "@/components/marketing/final-cta";
import {
  IsolationLayers,
  StatementRows,
  SafeguardBand,
  SectionShell,
  SplitHero,
} from "@/components/marketing/page-blocks";
import { SectionHeading } from "@/components/marketing/section-heading";
import { FadeIn, FadeItem, Stagger } from "@/components/motion/reveal";
import { ButtonLink } from "@/components/ui";

export const metadata: Metadata = {
  title: "Security & privacy",
  description:
    "How Ribby protects candidate data in Jira and Confluence: Atlassian permissions, data on Forge, consent, citations checked in code and people-in-the-loop decisions.",
};

const COMMITMENTS = [
  {
    title: "Atlassian permissions on every read",
    body: "Ribby reads Jira and Confluence as the person using it, so it only shows, and only sends to the model, what they can open. Team context is filtered again right before each AI step.",
  },
  {
    title: "Consent before anything is captured",
    body: "In Ribby desktop, recording and transcription start only after the interviewer confirms the candidate was informed and agreed. The consent is stored with the interview.",
  },
  {
    title: "Cited, job-related questions only",
    body: "A question without a verifiable source is dropped, a quote that isn't in its source is dropped, and protected characteristics and verdict language are filtered out.",
  },
  {
    title: "People make the decisions",
    body: "The model quotes and labels; tested code proposes a level; a person confirms every rating and approves every report. Ribby never ranks, shortlists or rejects anyone.",
  },
  {
    title: "No inferences about people",
    body: "No personality, emotion or protected-trait inference from voice, face or writing. Candidate data is never used to train AI models.",
  },
];

const FLOW = [
  {
    icon: "spark" as const,
    title: "Question drafted",
    body: "From the CV, the role and the team's work",
  },
  {
    icon: "filter" as const,
    title: "Checked in code",
    body: "Citations, protected topics, verdicts",
  },
  { icon: "check" as const, title: "Shown to the interviewer", body: "Only if every check passes" },
  { icon: "close" as const, title: "Dropped", body: "If a check fails or can't run" },
];

const DATA = [
  {
    what: "Candidates and CVs",
    where: "Jira work items and attachments",
    access: "Who can open the work item",
    kept: "Your Jira settings",
  },
  {
    what: "Roles and rubrics",
    where: "Confluence pages, Forge SQL",
    access: "Who can open the page",
    kept: "Until deleted",
  },
  {
    what: "Plans, ratings and transcripts",
    where: "Forge SQL, on Atlassian",
    access: "Who can open the work item",
    kept: "Until deleted",
  },
  {
    what: "Approved reports",
    where: "Confluence, under the role page",
    access: "Confluence page permissions",
    kept: "Until deleted",
  },
  {
    what: "Run it live recordings",
    where: "Ribby's service, private storage",
    access: "The interviewer, through Jira",
    kept: "90 days (transcripts 1 year)",
  },
];

/** Security: split hero with the isolation diagram, commitments, fail-closed flow, data table. */
export default function SecurityPage() {
  return (
    <>
      <SplitHero
        label="Security & privacy"
        title="Designed for the most sensitive part of hiring"
        description="Interviews hold personal information about people who haven't chosen to be your customers. Ribby keeps it on Atlassian, behind Atlassian permissions, and puts the safeguards first."
        actions={
          <>
            <ButtonLink href="/contact">Ask a security question</ButtonLink>
            <ButtonLink href="/privacy" variant="secondary">
              Privacy policy
            </ButtonLink>
          </>
        }
        visual={<IsolationLayers />}
      />

      <SectionShell>
        <SectionHeading
          title={["Five commitments", "built into the product"]}
          description="Each one is enforced in code and covered by automated tests."
        />
        <div className="mt-12">
          <StatementRows rows={COMMITMENTS} />
        </div>
      </SectionShell>

      <SectionShell>
        <SectionHeading
          title={["We fail", "closed"]}
          description="If a check errors or times out, the question or suggestion is dropped. Long AI steps always end as done or failed, never stuck."
        />
        <Stagger className="mt-12 grid gap-3 md:grid-cols-4" stagger={0.12}>
          {FLOW.map((f, i) => (
            <FadeItem
              key={f.title}
              className={
                i === 3
                  ? "rounded-[22px] border border-danger/20 bg-danger-soft p-6"
                  : i === 2
                    ? "rounded-[22px] border border-success/20 bg-success-soft p-6"
                    : "rounded-[22px] border border-line bg-surface-raised/80 p-6"
              }
            >
              <Icon name={f.icon} className="h-5 w-5" />
              <p className="mt-4 text-[15px] font-medium">{f.title}</p>
              <p className="mt-1 text-[13px] text-muted">{f.body}</p>
            </FadeItem>
          ))}
        </Stagger>
      </SectionShell>

      <SectionShell>
        <SectionHeading
          title={["Where your", "data lives"]}
          description="Almost everything stays in your Atlassian site. Only Run it live uses Ribby's own service, through Forge Remote."
        />
        <FadeIn className="mt-12 overflow-x-auto rounded-[22px] border border-line">
          <table className="w-full min-w-[640px] text-left text-[14px]">
            <thead className="bg-surface-raised/80 text-[12px] text-subtle">
              <tr>
                {["Data", "Where", "Who can access", "Kept for"].map((h) => (
                  <th key={h} scope="col" className="px-6 py-4 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {DATA.map((d) => (
                <tr key={d.what}>
                  <th scope="row" className="px-6 py-4 font-medium">
                    {d.what}
                  </th>
                  <td className="px-6 py-4 text-muted">{d.where}</td>
                  <td className="px-6 py-4 text-muted">{d.access}</td>
                  <td className="px-6 py-4 text-muted">{d.kept}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </FadeIn>
      </SectionShell>

      <SafeguardBand
        title="Built on Forge"
        items={[
          "Ribby runs on Atlassian's Forge platform: Forge SQL, KVS, queues and Forge LLMs",
          "Calls to Ribby's service are signed with a Forge Invocation Token; identity is never taken from the request body",
          "Ribby desktop has no password of its own: it signs in with Atlassian, or Jira signs it in with a one-time link valid for 60 seconds",
          "Found a vulnerability? Report it privately through the contact page",
        ]}
      />

      <FinalCta />
    </>
  );
}
