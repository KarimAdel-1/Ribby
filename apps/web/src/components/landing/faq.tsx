"use client";

import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useId, useState } from "react";
import { Icon } from "../icons";
import { EASE_OUT, FadeIn } from "../motion/reveal";
import { Container, cx } from "../ui";
import { SectionHeading } from "../marketing/section-heading";

export type FaqItem = { q: string; a: string };

export const LANDING_FAQS: FaqItem[] = [
  {
    q: "What do I need to use Ribby?",
    a: "An Atlassian Cloud site with Jira and Confluence, and Rovo for the agent. A site admin installs the app; everyone signs in with their Atlassian account.",
  },
  {
    q: "Does the AI decide who gets hired?",
    a: "No. The model quotes the candidate and labels the evidence; tested code proposes a level; your interviewers confirm or change every rating. Ribby never ranks, shortlists or rejects anyone, and the Rovo agent refuses to.",
  },
  {
    q: "Where is our data, and who can see it?",
    a: "Candidates, plans, ratings and reports are stored on Atlassian, in Forge SQL, Jira and Confluence. Every read runs as the person, so they only see what they can open. Only Run it live uses Ribby's own service.",
  },
  {
    q: "Do candidates know they're being recorded?",
    a: "Yes. In Ribby desktop, recording only starts after the interviewer confirms the candidate was informed and consented. You can also skip recording and upload the meeting's transcript instead.",
  },
  {
    q: "What stops it from suggesting unfair questions?",
    a: "Every question must cite a verifiable source, and every suggestion passes a screen for protected topics and questions that aren't job-related. If a check fails, the question is dropped.",
  },
];

export function Faq({
  items = LANDING_FAQS,
  title = ["Questions,", "answered"],
  id = "faq",
}: {
  items?: FaqItem[];
  title?: string[];
  id?: string;
}) {
  return (
    <section id={id} className="scroll-mt-6 py-24 sm:py-32">
      <Container className="grid gap-12 lg:grid-cols-[1fr_1.4fr]">
        <SectionHeading
          align="left"
          title={title}
          description={
            <>
              Can&apos;t find what you need?{" "}
              <Link href="/contact" className="font-medium text-ink underline underline-offset-4">
                Talk to us
              </Link>
              .
            </>
          }
        />
        <FadeIn>
          <FaqList items={items} />
        </FadeIn>
      </Container>
    </section>
  );
}

/** The accordion on its own, for pages that lay out their own headings (e.g. /faq). */
export function FaqList({ items, openFirst = true }: { items: FaqItem[]; openFirst?: boolean }) {
  const [open, setOpen] = useState<number | null>(openFirst ? 0 : null);
  const base = useId();
  return (
    <ul className="divide-y divide-line border-y border-line">
      {items.map((f, i) => {
        const isOpen = open === i;
        return (
          <li key={f.q}>
            <h3>
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={`${base}-${i}`}
                onClick={() => setOpen(isOpen ? null : i)}
                className="flex w-full items-center justify-between gap-6 py-5 text-left text-[15px] font-medium tracking-[-0.01em] text-ink"
              >
                {f.q}
                <span
                  className={cx(
                    "flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-line transition-transform duration-300",
                    isOpen && "rotate-45 bg-ink text-white",
                  )}
                >
                  <Icon name="plus" className="h-3.5 w-3.5" strokeWidth={2} />
                </span>
              </button>
            </h3>
            <AnimatePresence initial={false}>
              {isOpen ? (
                <motion.div
                  id={`${base}-${i}`}
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.45, ease: EASE_OUT }}
                  className="overflow-hidden"
                >
                  <p className="max-w-2xl pb-5 text-sm leading-relaxed text-muted">{f.a}</p>
                </motion.div>
              ) : null}
            </AnimatePresence>
          </li>
        );
      })}
    </ul>
  );
}
