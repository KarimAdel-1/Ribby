import type { ReactNode } from "react";
import { cx } from "../kit";
import { Icon } from "../icons";
import { LogoMark } from "../logo";
import type { Assessment, Brief } from "../../../src/shared/types";

/**
 * The interview report as a page, ported from the web app (apps/web/src/components/app/report-document.tsx):
 * the same six numbered sections in the same design. Written by AI from the interview, read-only; the
 * ratings in it are the ones the interviewer confirmed. Ribby never recommends hiring or rejecting, so
 * the last section gives the overall score and leaves the decision to people.
 */

const STRONG = new Set(["meets", "exceeds"]);
const LEVEL: Record<string, string> = {
  below: "Below",
  partially_meets: "Partially meets",
  meets: "Meets",
  exceeds: "Exceeds",
  not_assessed: "Not assessed",
};

function Section({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <section className="mt-7">
      <h3 className="m-0 flex items-center gap-2.5 text-[15px] font-semibold tracking-[-0.01em]">
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-ink text-[11px] font-semibold text-white">
          {n}
        </span>
        {title}
      </h3>
      <div className="mt-2.5 text-[13.5px] leading-relaxed text-muted">{children}</div>
    </section>
  );
}

function Bullets({ items, tone, empty }: { items: string[]; tone: string; empty: string }) {
  if (!items.length) return <p className="m-0">{empty}</p>;
  return (
    <ul className="m-0 grid list-none gap-1.5 p-0">
      {items.map((t, i) => (
        <li key={i} className="flex gap-2.5">
          <span className={cx("mt-[8px] h-1.5 w-1.5 shrink-0 rounded-full", tone)} />
          {t}
        </li>
      ))}
    </ul>
  );
}

export function ReportDocument({
  brief,
  a,
  actions,
  notice,
}: {
  brief: Brief;
  a: Assessment;
  actions?: ReactNode;
  notice?: ReactNode;
}) {
  const approved = a.report?.status === "approved";
  const score = brief.score;
  const overall = score && !score.draft ? score.value : (score?.value ?? null);
  const date = new Date().toLocaleDateString(undefined, {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const line = (r: Assessment["ratings"][number]) =>
    `${r.competency}: ${r.reason || LEVEL[r.level ?? "not_assessed"]}`;
  const strengths = a.ratings.filter((r) => r.level && STRONG.has(r.level)).map(line);
  const improvements = a.ratings
    .filter((r) => !r.level || !STRONG.has(r.level))
    .map((r) =>
      r.level === "not_assessed" || !r.assessed
        ? `${r.competency}: not covered in the interview. Ask about it in the next round.`
        : line(r),
    );
  const proposed = a.ratings.some((r) => !r.confirmed);
  return (
    <article className="rounded-[24px] border border-line bg-white p-5 sm:p-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <span className="flex items-center gap-2 text-[17px] font-semibold tracking-[-0.035em]">
          <LogoMark className="h-6 w-6" /> Ribby
        </span>
        <span className="flex flex-wrap items-center gap-2">
          <span
            className={cx(
              "rounded-full px-2.5 py-1 text-[11.5px] font-medium",
              approved ? "bg-success-soft text-success" : "bg-accent-soft text-accent-strong",
            )}
          >
            {approved ? "Approved" : "AI report · not reviewed yet"}
            <span className="hidden sm:inline"> · Interview report</span>
          </span>
          {actions}
        </span>
      </header>
      <div aria-hidden className="bg-aurora mt-4 h-1 rounded-full" />

      {notice ? <div className="mt-5">{notice}</div> : null}

      <div className="mt-5 rounded-[20px] bg-surface p-5 sm:p-6">
        <h2 className="m-0 text-[22px] leading-tight font-medium tracking-[-0.03em] sm:text-[26px]">
          Interview Evaluation Report
        </h2>
        <dl className="m-0 mt-4 grid gap-2.5 sm:grid-cols-[1fr_1fr_0.6fr]">
          {[
            ["Candidate", brief.candidate.name],
            ["Job role", brief.role.title],
            ["Date", date],
          ].map(([k, v]) => (
            <div key={k} className="rounded-2xl bg-white px-3.5 py-3">
              <dt className="text-[10.5px] tracking-[0.06em] text-subtle uppercase">{k}</dt>
              <dd className="m-0 mt-0.5 text-[14px] font-medium text-ink">{v}</dd>
            </div>
          ))}
        </dl>
      </div>

      <Section n={1} title="Overview">
        <p className="m-0">
          {brief.candidate.name} interviewed for {brief.role.title}. Ribby drafted this report from
          the interview transcript and assessed {a.ratings.length} competenc
          {a.ratings.length === 1 ? "y" : "ies"} from the role's rubric, quoting the evidence for
          each.
        </p>
      </Section>
      <Section n={2} title="Assessment Summary">
        <p className="m-0">{a.report?.summary || brief.report.summary || "No summary."}</p>
      </Section>
      <Section n={3} title="Strengths">
        <Bullets items={strengths} tone="bg-success" empty="None recorded." />
      </Section>
      <Section n={4} title="Areas of Improvement">
        <Bullets items={improvements} tone="bg-warning" empty="None recorded." />
      </Section>
      <Section n={5} title="Scoring Criteria">
        <div className="overflow-hidden rounded-2xl border border-line">
          <div className="grid grid-cols-[1fr_auto_1.4fr] gap-3 bg-surface px-4 py-2.5 text-[10.5px] tracking-[0.05em] text-subtle uppercase sm:grid-cols-[1.1fr_0.55fr_1.6fr]">
            <span>Area</span>
            <span className="text-center whitespace-nowrap">Score /10</span>
            <span>Comments</span>
          </div>
          {a.ratings.map((r) => (
            <div
              key={r.id}
              className="grid grid-cols-[1fr_auto_1.4fr] items-center gap-3 border-t border-line px-4 py-3 text-[13px] sm:grid-cols-[1.1fr_0.55fr_1.6fr]"
            >
              <span className="font-medium text-ink">{r.competency}</span>
              <span className="text-center">
                <span
                  title={r.confirmed ? undefined : "Proposed, not confirmed yet"}
                  className={cx(
                    "inline-block min-w-10 rounded-full px-2.5 py-0.5 text-[12.5px] font-semibold tabular-nums",
                    r.confirmed
                      ? "bg-accent-soft text-accent-strong"
                      : "border border-dashed border-accent/40 text-accent-strong",
                  )}
                >
                  {r.rating === null ? "—" : r.rating / 10}
                </span>
              </span>
              <span>{r.reason || LEVEL[r.level ?? "not_assessed"]}</span>
            </div>
          ))}
        </div>
        {proposed ? (
          <p className="m-0 mt-2 text-[11.5px] text-subtle">
            Dashed scores are proposals until the interviewer confirms them.
          </p>
        ) : null}
      </Section>
      <Section n={6} title="Overall">
        <div className="rounded-[20px] bg-accent-soft p-5">
          <p className="m-0 flex flex-wrap items-end gap-x-2.5">
            <span className="text-[34px] leading-none font-semibold tracking-[-0.04em] text-accent-strong">
              {overall === null ? "Insufficient evidence" : overall}
            </span>
            <span className="mb-1 text-[12px] text-accent-strong">
              Overall score{score?.draft ? " (draft)" : ""}
            </span>
          </p>
          <p className="m-0 mt-2 text-[12.5px] text-accent-strong">
            {Math.round((score?.coverage ?? 0) * 100)}% of the rubric covered by evidence.
          </p>
          <p className="m-0 mt-4 text-[10.5px] tracking-[0.06em] text-subtle uppercase">Decision</p>
          <p className="m-0 mt-1 text-[13.5px] leading-relaxed text-ink">
            Made by the hiring team. Ribby doesn't recommend hiring, rejecting or ranking anyone.
          </p>
        </div>
      </Section>

      <footer className="mt-8 flex items-center gap-1.5 border-t border-line pt-3 text-[11.5px] text-subtle">
        <Icon name="check" className="h-3.5 w-3.5" />
        Written by AI from the interview; ratings confirmed by the interviewer
      </footer>
    </article>
  );
}
