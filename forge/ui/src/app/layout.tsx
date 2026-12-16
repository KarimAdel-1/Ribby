import type { ReactNode } from "react";
import { Avatar, Pill, cx, type Tone } from "../kit";
import { Icon, type IconName } from "../icons";
import { A } from "./route";
import type { WorkspaceData } from "../../../src/shared/types";

/** The web app's page building blocks (apps/web/src/components/app/kit.tsx). Keep in step. */

export function BigStat({
  value,
  label,
  icon,
  pad = 0,
}: {
  value: number;
  label: string;
  icon?: IconName;
  pad?: number;
}) {
  return (
    <div className="min-w-0 sm:min-w-[88px]">
      <p className="m-0 text-[34px] leading-none font-light tracking-[-0.045em] text-ink tabular-nums sm:text-[52px]">
        {pad ? String(value).padStart(pad, "0") : value}
      </p>
      <p className="m-0 mt-2 flex items-start gap-1.5 text-[11.5px] leading-tight text-subtle sm:items-center sm:text-[12px] sm:whitespace-nowrap">
        {icon ? <Icon name={icon} className="h-3.5 w-3.5 shrink-0" /> : null}
        <span className="min-w-0 sm:truncate">{label}</span>
      </p>
    </div>
  );
}

export function PageIntro({
  title,
  subtitle,
  crumbs,
  stats,
  action,
}: {
  title: string;
  subtitle?: string;
  crumbs?: { label: string; to?: string }[];
  stats?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-5 px-1 pt-1 pb-1 sm:pt-2">
      <div className="min-w-0">
        {crumbs ? (
          <nav aria-label="Breadcrumb" className="mb-2 flex items-center gap-1.5 text-[13px]">
            {crumbs.map((c, i) => (
              <span key={c.label} className="flex items-center gap-1.5">
                {i > 0 ? (
                  <Icon name="chevronDown" className="h-3 w-3 -rotate-90 text-subtle" />
                ) : null}
                {c.to ? (
                  <A to={c.to} className="text-subtle no-underline hover:text-ink">
                    {c.label}
                  </A>
                ) : (
                  <span className="text-muted">{c.label}</span>
                )}
              </span>
            ))}
          </nav>
        ) : null}
        <h1 className="m-0 text-[26px] leading-tight font-normal tracking-[-0.03em] text-ink sm:text-[34px]">
          {title}
        </h1>
        {subtitle ? <p className="m-0 mt-1.5 text-[14px] text-muted">{subtitle}</p> : null}
      </div>
      {stats ? (
        <div className="grid w-full grid-cols-3 gap-3 sm:flex sm:w-auto sm:flex-wrap sm:gap-x-14 sm:gap-y-4">
          {stats}
        </div>
      ) : null}
      {action}
    </div>
  );
}

/**
 * The web app's two-column page (apps/web/src/components/app/kit.tsx). On phones both columns
 * dissolve (`contents`) into one list: the intro first, then <Priority> items by rank, then the
 * rest in source order. Desktop keeps the rail on the left.
 */
export function Columns({
  intro,
  rail,
  children,
}: {
  intro?: ReactNode;
  rail: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[300px_minmax(0,1fr)] lg:items-start xl:grid-cols-[320px_minmax(0,1fr)]">
      <div className="contents lg:col-start-2 lg:row-start-1 lg:grid lg:min-w-0 lg:grid-cols-[minmax(0,1fr)] lg:gap-4">
        {intro ? <div className="-order-6 min-w-0 lg:order-none">{intro}</div> : null}
        {children}
      </div>
      <div className="contents lg:sticky lg:top-[92px] lg:col-start-1 lg:row-start-1 lg:grid lg:min-w-0 lg:grid-cols-[minmax(0,1fr)] lg:gap-4">
        {rail}
      </div>
    </div>
  );
}

const PRIORITY = ["-order-5", "-order-4", "-order-3", "-order-2", "-order-1"] as const;

/**
 * Phone ordering inside <Columns>, as in the web app: rank 1 first, then 2, …; anything without a
 * rank follows in source order. Desktop keeps the source order. `desktopOnly` hides it on phones.
 */
export function Priority({
  rank,
  desktopOnly = false,
  className,
  children,
}: {
  rank?: 1 | 2 | 3 | 4 | 5;
  desktopOnly?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cx(
        "min-w-0 lg:order-none",
        rank ? PRIORITY[rank - 1] : undefined,
        desktopOnly && "hidden lg:block",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** A round icon link at the top right of a panel. */
export function RoundLink({
  to,
  icon = "arrowUpRight",
  label,
}: {
  to: string;
  icon?: IconName;
  label: string;
}) {
  return (
    <A
      to={to}
      title={label}
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line/70 bg-white text-ink hover:bg-surface"
    >
      <Icon name={icon} className="h-4 w-4" />
      <span className="sr-only">{label}</span>
    </A>
  );
}

/** The web app's Avatar, as used in lists. */
export function Initials({ name, size = 36 }: { name: string; size?: number }) {
  return <Avatar name={name} size={size} />;
}

// ── Where each candidate is in the journey: Prepare → Interview → Review → Report ───────────

export type Row = WorkspaceData["candidates"][number];
export type StepKey =
  "prepare" | "preparing" | "interview" | "drafting" | "review" | "report" | "done" | "failed";

export function stepOfRow(c: Row): StepKey {
  if (c.assessment === "queued" || c.assessment === "running") return "drafting";
  if (c.report === "approved") return "done";
  if (c.score?.draft) return "review";
  if (c.report === "draft") return "report";
  if (c.assessment === "failed") return "failed";
  if (c.prep === "queued" || c.prep === "running") return "preparing";
  if (c.prep !== "ready") return "prepare";
  return "interview";
}

export const STEP: Record<
  StepKey,
  { label: string; tone: Tone; todo: string; tab: string; column: number }
> = {
  prepare: {
    label: "To prepare",
    tone: "grey",
    todo: "Prepare the interview",
    tab: "prepare",
    column: 0,
  },
  preparing: {
    label: "Preparing",
    tone: "blue",
    todo: "Plan is being written",
    tab: "prepare",
    column: 0,
  },
  interview: {
    label: "Ready to interview",
    tone: "violet",
    todo: "Run the interview",
    tab: "interview",
    column: 1,
  },
  drafting: {
    label: "Drafting ratings",
    tone: "blue",
    todo: "Ratings are being drafted",
    tab: "review",
    column: 2,
  },
  failed: {
    label: "Needs a new transcript",
    tone: "red",
    todo: "Submit the transcript again",
    tab: "interview",
    column: 1,
  },
  review: {
    label: "To review",
    tone: "amber",
    todo: "Confirm the drafted ratings",
    tab: "review",
    column: 2,
  },
  report: {
    label: "Report to approve",
    tone: "amber",
    todo: "Approve the report",
    tab: "review",
    column: 3,
  },
  done: {
    label: "Report approved",
    tone: "green",
    todo: "Publish the report",
    tab: "review",
    column: 4,
  },
};

export const COLUMNS = ["Prepare", "Interview", "Review", "Report", "Done"];

export function StepPill({ c }: { c: Row }) {
  const s = STEP[stepOfRow(c)];
  return <Pill tone={s.tone}>{s.label}</Pill>;
}

export const candidateHref = (c: { issueKey: string }, tab?: string) =>
  `/candidates/${c.issueKey}${tab ? `/${tab}` : ""}`;

export const when = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleString(undefined, {
        weekday: "short",
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      });
};

export function EmptyCell() {
  return <span aria-hidden className="block h-9 w-full max-w-[86px] rounded-full bg-ink/[0.035]" />;
}
