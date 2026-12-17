import type { Metadata } from "next";
import { FaqList } from "@/components/landing/faq";
import { ActionRows, SectionShell } from "@/components/marketing/page-blocks";
import { SectionHeading } from "@/components/marketing/section-heading";
import { DiagonalGlow } from "@/components/motion/gradient-field";
import { FadeIn, RevealWords } from "@/components/motion/reveal";
import { Container } from "@/components/ui";
import { site } from "@/lib/site";

export const metadata: Metadata = {
  title: "Ribby runs in Jira",
  description:
    "Ribby is an app for Jira, Confluence and Rovo. Install it on your Atlassian site and open it from Apps → Ribby.",
};

/**
 * Where Ribby lives. The web app and its account pages redirect here in production (proxy.ts,
 * RIBBY_JIRA_ONLY): Ribby is used inside Jira, Confluence and Rovo, and this server only backs
 * "Run it live" and Ribby desktop.
 */
export default function JiraPage() {
  const rows = [
    {
      icon: "upload" as const,
      title: "Install Ribby on your Atlassian site",
      body: "A site admin installs it once, for Jira and Confluence.",
      href: site.installUrl === "/jira" ? "/faq" : site.installUrl,
      cta: site.installUrl === "/jira" ? "How to install" : "Install in Jira",
    },
    {
      icon: "candidates" as const,
      title: "Open it in Jira",
      body: "Apps → Ribby, or the Ribby panel on any candidate work item.",
      href: "/product",
      cta: "See the product",
    },
    {
      icon: "desktop" as const,
      title: "Run an interview live",
      body: "On a candidate, choose Run it live. Ribby desktop opens, already signed in.",
      href: "/product/desktop-app",
      cta: "About Ribby desktop",
    },
    {
      icon: "spark" as const,
      title: "Ask the Ribby Hiring Copilot",
      body: "In Rovo, or from any MCP client through the Atlassian MCP server.",
      href: "/product/copilot",
      cta: "About the agent",
    },
  ];

  return (
    <>
      <section className="relative overflow-hidden pt-14 pb-20 sm:pt-20 sm:pb-28">
        <DiagonalGlow className="opacity-60" />
        <Container className="grid gap-14 lg:grid-cols-[1fr_1.2fr] lg:gap-20">
          <div>
            <FadeIn trigger="mount" delay={0.1} y={6}>
              <p className="text-[11px] font-medium tracking-[0.04em] text-ink/70 uppercase">
                Ribby for Jira
              </p>
            </FadeIn>
            <RevealWords
              as="h1"
              text="Ribby lives in Jira"
              className="text-display mt-5 max-w-[12ch] text-ink"
              delay={0.25}
            />
            <FadeIn trigger="mount" delay={0.9} y={8}>
              <p className="mt-6 max-w-md text-[15.5px] leading-relaxed text-muted">
                There is no separate Ribby account to create. Candidates are Jira work items, roles
                are Confluence pages, and you sign in with your Atlassian account. If you came here
                from Ribby desktop, go back to the candidate in Jira and choose{" "}
                <span className="font-medium text-ink">Run it live</span>.
              </p>
            </FadeIn>
          </div>
          <FadeIn trigger="mount" delay={0.6} y={24} className="lg:pt-6">
            <ActionRows rows={rows} />
          </FadeIn>
        </Container>
      </section>

      <SectionShell className="pt-0">
        <div className="grid gap-12 lg:grid-cols-[1fr_1.4fr]">
          <SectionHeading align="left" title={["Good to", "know"]} />
          <FadeIn>
            <FaqList
              items={[
                {
                  q: "What do I need?",
                  a: "An Atlassian Cloud site with Jira and Confluence, and Rovo for the agent. A site admin installs the app.",
                },
                {
                  q: "Where is my data?",
                  a: "Candidates, plans, reviews and reports are stored on Atlassian, in Forge SQL. Only Run it live uses Ribby's own service: it receives the role, the candidate and their CV, and records the interview after the candidate consents. The transcript then comes back into Jira for review.",
                },
                {
                  q: "Do I need Ribby desktop?",
                  a: "Only to run an interview live. You can also upload the meeting's transcript in Jira and review it there.",
                },
              ]}
            />
          </FadeIn>
        </div>
      </SectionShell>
    </>
  );
}
