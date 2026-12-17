import type { Metadata } from "next";
import Link from "next/link";
import { FaqList, LANDING_FAQS, type FaqItem } from "@/components/landing/faq";
import { FinalCta } from "@/components/marketing/final-cta";
import { CenteredHero } from "@/components/marketing/page-blocks";
import { FadeIn, RevealLines } from "@/components/motion/reveal";
import { Container } from "@/components/ui";

export const metadata: Metadata = {
  title: "FAQ",
  description: "Answers about Ribby in Jira, Confluence and Rovo, interviews, privacy and pricing.",
};

const GROUPS: { id: string; title: string; items: FaqItem[] }[] = [
  { id: "general", title: "General", items: LANDING_FAQS },
  {
    id: "atlassian",
    title: "Jira, Confluence & Rovo",
    items: [
      {
        q: "How do I install Ribby?",
        a: "A site admin opens the installation link, chooses the site and accepts the scopes. Then open Settings → Apps → Ribby → Get started to choose the Jira project for candidates.",
      },
      {
        q: "Which Atlassian features does Ribby use?",
        a: "A Jira page, an issue panel and admin pages; a Confluence page action and macro; a Rovo agent with five actions; four Atlassian MCP tools; the Teamwork Graph; and Forge SQL, KVS, queues and Forge LLMs.",
      },
      {
        q: "What can the Ribby Hiring Copilot do in Rovo?",
        a: "Brief you on a candidate, prepare an interview, show a role's pipeline, compare candidates on the same rubric and summarise what the team is working on. It cites its sources and never ranks anyone.",
      },
      {
        q: "Do we need the Teamwork Graph?",
        a: "No. When an Atlassian team is assigned to the team's recent work, questions can cite it. Without one, questions cite Jira and Confluence directly.",
      },
    ],
  },
  {
    id: "product",
    title: "Interviews",
    items: [
      {
        q: "Do I need Ribby desktop?",
        a: "Only for live interviews. Otherwise, upload the meeting's transcript (.vtt, .srt, .docx or .txt) on the work item and review it in Jira.",
      },
      {
        q: "Does it work for in-person interviews?",
        a: "Yes. Ribby desktop records with the laptop's microphone in the room, with the same consent step.",
      },
      {
        q: "How long does preparation take?",
        a: "About a minute. The briefing and plan are ready once the CV and the published rubric are in place.",
      },
      {
        q: "Which video tools does it work with?",
        a: "Any: Teams, Zoom, Meet, Webex and others. Ribby desktop captures audio on the interviewer's computer; no bot joins.",
      },
    ],
  },
  {
    id: "privacy",
    title: "Privacy & security",
    items: [
      {
        q: "Is candidate data used to train AI?",
        a: "No. Candidate data is never used to train models.",
      },
      {
        q: "What leaves Atlassian?",
        a: "Only Run it live: the role, the candidate and their CV go to Ribby's service, which records and transcribes the interview after consent. The transcript comes back into Jira, and the review and the report happen there.",
      },
      {
        q: "How long are recordings kept?",
        a: "On Ribby's service, recordings are deleted after 90 days and transcripts after a year by default.",
      },
      {
        q: "Who can see an interview?",
        a: "Anyone who can open the candidate's work item in Jira. Ribby adds no access of its own.",
      },
    ],
  },
  {
    id: "pricing",
    title: "Pricing",
    items: [
      {
        q: "Is it free?",
        a: "Yes. Ribby is free during early access.",
      },
      {
        q: "Is Ribby on the Atlassian Marketplace?",
        a: "Not yet. It installs through an installation link today; a Marketplace listing is next.",
      },
    ],
  },
];

/** FAQ: grouped questions with a sticky topic menu. */
export default function FaqPage() {
  return (
    <>
      <CenteredHero
        label="Resources"
        title="Frequently asked questions"
        description="Everything about Ribby in Jira, Confluence and Rovo, interviews and privacy. Can't find an answer? Talk to us."
      />
      <Container className="grid gap-10 pb-10 lg:grid-cols-[220px_1fr]">
        <nav aria-label="FAQ topics" className="lg:sticky lg:top-24 lg:self-start">
          <ul className="flex flex-wrap gap-2 lg:flex-col lg:gap-1">
            {GROUPS.map((g) => (
              <li key={g.id}>
                <Link
                  href={`#${g.id}`}
                  className="block rounded-full border border-line px-3.5 py-1.5 text-[13.5px] text-muted transition-colors hover:border-ink hover:text-ink lg:rounded-xl lg:border-transparent lg:px-3 lg:py-2"
                >
                  {g.title}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="space-y-16 pb-16">
          {GROUPS.map((g) => (
            <section key={g.id} id={g.id} className="scroll-mt-28">
              <RevealLines
                lines={[g.title]}
                className="text-[22px] font-medium tracking-[-0.03em]"
              />
              <FadeIn className="mt-5">
                <FaqList items={g.items} openFirst={false} />
              </FadeIn>
            </section>
          ))}
        </div>
      </Container>
      <FinalCta />
    </>
  );
}
