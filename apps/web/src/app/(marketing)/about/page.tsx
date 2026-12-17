import type { Metadata } from "next";
import { AboutHeroVisual, BeliefCards } from "@/components/marketing/about-visuals";
import { FinalCta } from "@/components/marketing/final-cta";
import {
  ScrollStatement,
  SectionShell,
  SplitHero,
  Timeline,
} from "@/components/marketing/page-blocks";
import { SectionHeading } from "@/components/marketing/section-heading";
import { ButtonLink } from "@/components/ui";
import { site } from "@/lib/site";

export const metadata: Metadata = {
  title: "About",
  description: "Why we're building Ribby, and the principles behind it.",
};

const ROADMAP = [
  {
    title: "Ribby on Forge",
    body: "Candidates as Jira work items, roles from Confluence pages, cited preparation, evidence-based review and reports published to Confluence, all on Forge SQL and Forge LLMs.",
    status: "done" as const,
  },
  {
    title: "Rovo, MCP and the Teamwork Graph",
    body: "The Ribby Hiring Copilot with five actions, four Atlassian MCP tools, and the Atlassian team behind the team's work as a cited source.",
    status: "done" as const,
  },
  {
    title: "Run it live",
    body: "Ribby desktop opened from Jira through Forge Remote: consent-first capture, live suggestions and coverage, with the transcript back in Jira.",
    status: "done" as const,
  },
  {
    title: "Atlassian Marketplace",
    body: "A Marketplace listing, so any Atlassian site can install Ribby in a few clicks.",
    status: "now" as const,
  },
  {
    title: "Panels and more context",
    body: "Interview panels with several interviewers, more Teamwork Graph signals such as goals and projects, and scanned CVs.",
    status: "next" as const,
  },
];

/**
 * About: a split hero with the moments we care about floating around the mark, a short
 * scroll-lit statement, the four beliefs each shown as real product UI, and the roadmap.
 */
export default function AboutPage() {
  return (
    <>
      <SplitHero
        label="About Ribby"
        title="The interview copilot we wished we had"
        description="Interviews are where hiring decisions are made, yet most are run from memory and judged by gut feeling. The context that makes questions specific already lives in Jira, Confluence and the Teamwork Graph, so that is where Ribby runs."
        actions={
          <>
            <ButtonLink href={site.installUrl}>Install in Jira</ButtonLink>
            <ButtonLink href={site.repoUrl} variant="secondary">
              Source code
            </ButtonLink>
          </>
        }
        visual={<AboutHeroVisual />}
      />

      <section className="py-20 sm:py-28">
        <div className="mx-auto max-w-[1180px] px-5 sm:px-8">
          <ScrollStatement
            text="Every candidate deserves a fair, well-prepared interview. Every hiring decision should be explainable."
            className="mx-auto max-w-[24ch] text-center text-[clamp(1.9rem,3.8vw,3.6rem)] leading-[1.1] font-medium tracking-[-0.04em] text-ink"
          />
        </div>
      </section>

      <SectionShell>
        <SectionHeading
          title={["What we", "believe"]}
          description="Four ideas shape every decision we make about the product."
        />
        <div className="mt-12">
          <BeliefCards />
        </div>
      </SectionShell>

      <SectionShell>
        <div className="rounded-[28px] border border-white/90 bg-white/70 p-6 backdrop-blur-xl sm:p-12">
          <div className="grid gap-12 lg:grid-cols-[1fr_1.4fr] lg:gap-20">
            <SectionHeading
              align="left"
              title={["Where we", "are today"]}
              description="Ribby was built for Atlassian Codegeist 2026 and is in early access. The source code is open."
            />
            <Timeline items={ROADMAP} />
          </div>
        </div>
      </SectionShell>

      <FinalCta
        title={["Help shape", "what we build"]}
        description="If you run interviews every week, we'd love your feedback during early access."
      />
    </>
  );
}
