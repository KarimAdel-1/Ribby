import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { router } from "@forge/bridge";
import { LogoLoader } from "../logo";
import { Icon, type IconName } from "../icons";
import { ReportDocument } from "./ReportDocument";
import {
  Avatar,
  Button,
  Disclosure,
  ErrorNotice,
  Footnote,
  Input,
  Label,
  Link,
  Loading,
  Muted,
  Notice,
  Panel,
  PanelHeader,
  Pill,
  Placeholder,
  ReportPill,
  ScoreBar,
  ScoreRing,
  Select,
  StatusPill,
  Table,
  Tabs,
  Tag,
  TextArea,
  cx,
  type Tone,
} from "../kit";
import { call, useAction, useCall, usePoll } from "../lib/api";
import { LEVELS, isWorking } from "../lib/format";
import type { Assessment, Brief, RoleRef, Source } from "../../../src/shared/types";
import {
  TRANSCRIPT_ACCEPT,
  guessCandidate,
  hasSpeakers,
  labelTurns,
  readTranscriptFile,
  speakers,
  type Turn,
} from "../../../src/shared/transcript";

/** Ribby desktop's installer on the public site, for someone without the app yet. */
const DESKTOP_DOWNLOAD_URL = "https://ribby.online/download";

type PanelData =
  | { state: "no-role"; roles: RoleRef[] }
  | { state: "role-not-ready"; roles: RoleRef[]; pageId: string }
  | { state: "ready"; roles: RoleRef[]; brief: Brief; hasCv: boolean; sampleTranscript?: string };

const MATCH: Record<string, { tone: Tone; label: string }> = {
  met: { tone: "green", label: "Met" },
  partial: { tone: "amber", label: "Partly" },
  missing: { tone: "red", label: "Missing" },
  unclear: { tone: "grey", label: "Unclear" },
};

const THRESHOLD = 60;

function SourceList({ sources }: { sources: Source[] }) {
  if (!sources.length) return <Muted>Insufficient evidence</Muted>;
  return (
    <ul className="m-0 grid list-none gap-2.5 p-0">
      {sources.map((s, i) => {
        const kind = s.kind === "team" ? "Team" : s.kind === "cv" ? "CV" : "Role";
        // A CV source's label is the CV itself ("CV"), so it reads "CV", not "CV: CV".
        const named = s.label.trim() && s.label.trim().toLowerCase() !== kind.toLowerCase();
        const label = `${named ? `${kind}: ${s.label}` : kind}${s.viaTeamworkGraph ? " (via Teamwork Graph)" : ""}`;
        return (
          <li key={i} className="grid gap-1 text-[12.5px]">
            {s.url && s.kind !== "cv" ? (
              <Link href={s.url}>{label}</Link>
            ) : (
              <span className="font-medium">{label}</span>
            )}
            {s.quote && (
              <blockquote className="m-0 border-l-2 border-aurora-300 pl-3 text-muted">
                “{s.quote}”
              </blockquote>
            )}
          </li>
        );
      })}
    </ul>
  );
}

const sourceTag = (s: Source) =>
  s.kind === "team"
    ? "Team context"
    : s.kind === "cv"
      ? "CV"
      : `Requirement: ${s.label.length > 28 ? `${s.label.slice(0, 26)}…` : s.label}`;

type PlanItem = Brief["plan"]["items"][number];

const linesOf = (text: string) =>
  text
    .split("\n")
    .map((l) => l.replace(/^[-•*]\s*/, "").trim())
    .filter(Boolean);

export function KeyPoints({ points }: { points?: string[] }) {
  if (!points?.length) return null;
  return (
    <div className="grid gap-1">
      <span className="text-[11.5px] font-medium text-subtle">What a good answer includes</span>
      <ul className="m-0 grid list-none gap-1 p-0">
        {points.map((k, i) => (
          <li key={i} className="flex items-start gap-2 text-[12.5px] text-muted">
            <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-aurora-300" />
            {k}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The question and its key points, as a form: used to add, edit and fill the bank. */
export function QuestionForm({
  initial,
  submitLabel,
  busyLabel,
  showCompetency,
  onSubmit,
  onCancel,
  idPrefix,
}: {
  initial?: { question: string; keyPoints?: string[]; competency?: string };
  submitLabel: string;
  busyLabel: string;
  showCompetency?: boolean;
  onSubmit: (v: { question: string; keyPoints: string[]; competency: string }) => Promise<unknown>;
  onCancel?: () => void;
  idPrefix: string;
}) {
  const [question, setQuestion] = useState(initial?.question ?? "");
  const [points, setPoints] = useState((initial?.keyPoints ?? []).join("\n"));
  const [competency, setCompetency] = useState(initial?.competency ?? "");
  const act = useAction();
  return (
    <div className="grid gap-3">
      <div>
        <Label htmlFor={`${idPrefix}-question`}>Question</Label>
        <TextArea
          id={`${idPrefix}-question`}
          className="min-h-20"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask about a specific situation, what they did and the result"
        />
      </div>
      <div>
        <Label htmlFor={`${idPrefix}-points`}>
          What a good answer includes (one per line, up to 4)
        </Label>
        <TextArea
          id={`${idPrefix}-points`}
          className="min-h-20"
          value={points}
          onChange={(e) => setPoints(e.target.value)}
          placeholder={"Names the trade-off\nSays how they measured it"}
        />
      </div>
      {showCompetency && (
        <div>
          <Label htmlFor={`${idPrefix}-competency`}>Competency (optional)</Label>
          <Input
            id={`${idPrefix}-competency`}
            value={competency}
            onChange={(e) => setCompetency(e.target.value)}
            placeholder="System design"
          />
        </div>
      )}
      {act.error && <ErrorNotice error={act.error} />}
      <div className="flex gap-2">
        <Button
          small
          variant="primary"
          disabled={question.trim().length < 10}
          busy={act.busy}
          onClick={() =>
            act.run(async () => {
              await onSubmit({ question, keyPoints: linesOf(points).slice(0, 4), competency });
              if (!initial) {
                setQuestion("");
                setPoints("");
                setCompetency("");
              }
            })
          }
        >
          {act.busy ? busyLabel : submitLabel}
        </Button>
        {onCancel && (
          <Button small variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </div>
  );
}

const ORIGIN: Record<string, string> = {
  team: "Added by the team",
  bank: "From the question bank",
};

function Question({
  item,
  featured,
  issueKey,
  reload,
}: {
  item: PlanItem;
  featured: boolean;
  issueKey?: string;
  reload?: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const remove = useAction();
  const editable = Boolean(issueKey && reload && item.id);
  return (
    <li
      className={cx(
        "list-none rounded-2xl border p-4",
        featured ? "border-transparent bg-accent-soft" : "border-line/70 bg-white",
      )}
    >
      {editing && issueKey && reload ? (
        <QuestionForm
          idPrefix={`edit-${item.id}`}
          initial={item}
          submitLabel="Save question"
          busyLabel="Saving…"
          onCancel={() => setEditing(false)}
          onSubmit={async (v) => {
            await call("editQuestion", { issueKey, itemId: item.id, ...v });
            setEditing(false);
            reload();
          }}
        />
      ) : (
        <div className="grid gap-2.5">
          {featured && (
            <span className="text-[11px] font-medium tracking-wide text-accent-strong uppercase">
              Start with this question
            </span>
          )}
          <p className="m-0 text-[14px] leading-snug">{item.question}</p>
          <div className="flex flex-wrap gap-1.5">
            {item.origin && ORIGIN[item.origin] && <Tag>{ORIGIN[item.origin]}</Tag>}
            {item.competency && <Tag>{item.competency}</Tag>}
            {[...new Set(item.sources.map(sourceTag))].map((t) => (
              <Tag key={t}>{t}</Tag>
            ))}
          </div>
          <KeyPoints points={item.keyPoints} />
          {item.sources.length > 0 && (
            <Disclosure label="Why ask this? · cited evidence">
              {item.reason && <p className="m-0 text-[12.5px]">{item.reason}</p>}
              <SourceList sources={item.sources} />
              {Boolean(item.relatedSources?.length) && (
                <>
                  <p className="m-0 text-[12px] font-medium text-muted">Related reading</p>
                  <SourceList sources={item.relatedSources ?? []} />
                </>
              )}
            </Disclosure>
          )}
          {remove.error && <ErrorNotice error={remove.error} />}
          {editable && (
            <div className="flex gap-2">
              <Button small variant="ghost" onClick={() => setEditing(true)}>
                Edit
              </Button>
              <Button
                small
                variant="ghost"
                busy={remove.busy}
                onClick={() =>
                  remove.run(async () => {
                    await call("deleteQuestion", { issueKey, itemId: item.id });
                    reload!();
                  })
                }
              >
                {remove.busy ? "Removing…" : "Remove"}
              </Button>
            </div>
          )}
        </div>
      )}
    </li>
  );
}

type Bank = { id: string; question: string; keyPoints: string[]; competency: string }[];

/** Add a question of your own, or one from the team's question bank. */
function AddQuestion({ issueKey, reload }: { issueKey: string; reload: () => void }) {
  const [mode, setMode] = useState<"closed" | "write" | "bank">("closed");
  const bank = useCall<Bank>("questionBank", mode === "bank" ? {} : null);
  const add = useAction();
  if (mode === "closed")
    return (
      <div className="flex flex-wrap gap-2">
        <Button small onClick={() => setMode("write")}>
          Add a question
        </Button>
        <Button small onClick={() => setMode("bank")}>
          Add from the question bank
        </Button>
      </div>
    );
  return (
    <div className="grid gap-3 rounded-2xl border border-line/70 bg-white p-4">
      {mode === "write" ? (
        <>
          <p className="m-0 text-[13px] font-medium">Add a question</p>
          <QuestionForm
            idPrefix="new"
            showCompetency
            submitLabel="Add to plan"
            busyLabel="Adding…"
            onCancel={() => setMode("closed")}
            onSubmit={async (v) => {
              await call("addQuestion", { issueKey, ...v });
              setMode("closed");
              reload();
            }}
          />
        </>
      ) : (
        <>
          <p className="m-0 text-[13px] font-medium">From the question bank</p>
          {bank.loading && !bank.data && <Loading label="Loading the question bank…" />}
          {bank.error && <ErrorNotice error={bank.error} />}
          {bank.data && bank.data.length === 0 && (
            <Muted>
              The bank is empty. Add the questions your team asks often under Question bank.
            </Muted>
          )}
          {add.error && <ErrorNotice error={add.error} />}
          <ul className="m-0 grid list-none gap-2 p-0">
            {(bank.data ?? []).map((q) => (
              <li
                key={q.id}
                className="flex items-start justify-between gap-3 rounded-xl border border-line/70 p-3"
              >
                <span className="grid gap-1">
                  <span className="text-[13px]">{q.question}</span>
                  {q.competency && <span className="text-[12px] text-subtle">{q.competency}</span>}
                </span>
                <Button
                  small
                  disabled={add.busy}
                  onClick={() =>
                    add.run(async () => {
                      await call("addFromBank", { issueKey, bankId: q.id });
                      setMode("closed");
                      reload();
                    })
                  }
                >
                  Add
                </Button>
              </li>
            ))}
          </ul>
          <div>
            <Button small variant="ghost" onClick={() => setMode("closed")}>
              Close
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

type RolePage = {
  pageId: string;
  title: string;
  spaceKey?: string;
  spaceName?: string;
  isRole: boolean;
};

/** Search Confluence from Jira and turn a page into a role without leaving the work item. */
function RolePagePicker({ issueKey, onDone }: { issueKey: string; onDone: () => void }) {
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setQuery(text), 350);
    return () => clearTimeout(t);
  }, [text]);
  const pages = useCall<RolePage[]>("rolePages", { query });
  const { busy, error, run } = useAction();
  const [chosen, setChosen] = useState<string>();
  const use = (p: RolePage) =>
    run(async () => {
      setChosen(p.pageId);
      await call("createRoleAndLink", { issueKey, pageId: p.pageId, spaceKey: p.spaceKey });
      onDone();
    });
  return (
    <div className="grid gap-3">
      <Input
        aria-label="Search Confluence pages"
        placeholder="Search Confluence pages by title"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      {pages.error && <ErrorNotice error={pages.error} />}
      {pages.loading && !pages.data ? (
        <Loading label="Looking in Confluence…" />
      ) : pages.data?.length === 0 ? (
        <Muted>No pages match. Try another word from the job description's title.</Muted>
      ) : (
        <ul className="m-0 grid max-h-[360px] list-none gap-2 overflow-y-auto overscroll-contain p-0 pe-1 [scrollbar-width:thin]">
          {pages.data?.map((p) => (
            <li
              key={p.pageId}
              className="flex items-center gap-3 rounded-2xl border border-line/70 px-3.5 py-2.5 transition-colors hover:bg-surface"
            >
              <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-canvas text-subtle">
                <Icon name="doc" className="h-4 w-4" />
              </span>
              <span className="grid min-w-0 flex-1">
                <span className="truncate text-[13px] font-medium">{p.title}</span>
                <span className="text-[11.5px] text-subtle">
                  {p.spaceName ?? p.spaceKey ?? "Confluence"}
                  {p.isRole ? " · already a Ribby role" : ""}
                </span>
              </span>
              <Button
                small
                variant={p.isRole ? "secondary" : "primary"}
                disabled={busy}
                busy={busy && chosen === p.pageId}
                onClick={() => void use(p)}
              >
                {busy && chosen === p.pageId
                  ? p.isRole
                    ? "Linking…"
                    : "Creating role…"
                  : p.isRole
                    ? "Link"
                    : "Use as role"}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {error && <ErrorNotice error={error} />}
    </div>
  );
}

function PickRole({
  issueKey,
  roles,
  onDone,
  bare,
}: {
  issueKey: string;
  roles: RoleRef[];
  onDone: () => void;
  /** Inside another card: no card or header of its own. */
  bare?: boolean;
}) {
  const [pageId, setPageId] = useState("");
  const { busy, error, run } = useAction();
  const Wrap = bare ? BareWrap : Panel;
  return (
    <Wrap className={bare ? "grid gap-4 pt-2" : "grid gap-5 p-5 sm:p-6"}>
      {!bare && (
        <PanelHeader
          title="Which role is this candidate for?"
          subtitle="Ribby reads the CV against that role and starts preparing the interview straight away."
        />
      )}
      {roles.length > 0 && (
        <div className="grid gap-3">
          <Select
            id="role"
            placeholder="Choose a role"
            value={pageId}
            onChange={setPageId}
            options={roles.map((r) => ({ label: r.title, value: r.pageId }))}
          />
          {error && <ErrorNotice error={error} />}
          <div>
            <Button
              variant="primary"
              disabled={!pageId}
              busy={busy}
              onClick={() =>
                run(async () => {
                  await call("linkRole", { issueKey, pageId });
                  onDone();
                })
              }
            >
              {busy ? "Reading the CV…" : "Link role and prepare"}
            </Button>
          </div>
        </div>
      )}
      {roles.length > 0 ? (
        <Disclosure label="Role not listed? Use any Confluence page as the role">
          <RolePagePicker issueKey={issueKey} onDone={onDone} />
        </Disclosure>
      ) : (
        <div className="grid gap-2">
          <Muted>
            Pick the job description in Confluence. It becomes the rubric, and the team's real work
            grounds the questions.
          </Muted>
          <RolePagePicker issueKey={issueKey} onDone={onDone} />
        </div>
      )}
    </Wrap>
  );
}

const BareWrap = ({ children, className }: { children: ReactNode; className?: string }) => (
  <div className={className}>{children}</div>
);

// ── The journey: one connected flow, Role → Prepare → Interview → Review → Report ───────────

type Step = "prepare" | "interview" | "drafting" | "review" | "report" | "done";
const STEPS: { id: Exclude<Step, "drafting" | "done">; label: string; tab: string }[] = [
  { id: "prepare", label: "Prepare", tab: "prepare" },
  { id: "interview", label: "Interview", tab: "interview" },
  { id: "review", label: "Review", tab: "review" },
  { id: "report", label: "Report", tab: "review" },
];

function stepOf(b: Brief, drafting: boolean): Step {
  if (drafting) return "drafting";
  if (b.plan.status !== "ready" && !b.score) return "prepare";
  if (!b.score && b.report.status === "none") return "interview";
  if (b.score?.draft) return "review";
  if (b.report.status !== "approved") return "report";
  return "done";
}
const STEP_LABEL: Record<Step, string> = {
  prepare: "Prepare",
  interview: "Interview",
  drafting: "Drafting ratings",
  review: "Review",
  report: "Report",
  done: "Report approved",
};
function nextInterview(b: Brief) {
  const up = b.interviews
    .filter((i) => i.status === "scheduled" && new Date(i.startsAt).getTime() > Date.now())
    .sort((a, z) => a.startsAt.localeCompare(z.startsAt))[0];
  return up
    ? new Date(up.startsAt).toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "Not scheduled";
}
const tabOf = (s: Step) =>
  s === "prepare" ? "prepare" : s === "interview" ? "interview" : "review";
const rank = (s: Step) =>
  ({ prepare: 0, interview: 1, drafting: 2, review: 2, report: 3, done: 4 })[s];

function Journey({ step, onGo }: { step: Step; onGo: (tab: string) => void }) {
  const now = rank(step);
  return (
    <ol className="m-0 flex list-none flex-wrap items-center gap-1 p-0" aria-label="Hiring steps">
      <li className="flex items-center gap-1">
        <span className="inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-[12.5px] text-success">
          <Check />
          Role
        </span>
        <Line done />
      </li>
      {STEPS.map((s, i) => {
        const state = i < now ? "done" : i === now ? "current" : "next";
        return (
          <li key={s.id} className="flex items-center gap-1">
            <button
              type="button"
              aria-current={state === "current" ? "step" : undefined}
              onClick={() => onGo(s.tab)}
              className={cx(
                "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-[12.5px] font-medium transition-colors",
                state === "done" && "text-success hover:bg-success-soft",
                state === "current" && "bg-accent-soft text-accent-strong",
                state === "next" && "text-subtle hover:text-ink",
              )}
            >
              {state === "done" ? (
                <Check />
              ) : (
                <span
                  className={cx(
                    "grid size-4.5 place-items-center rounded-full text-[10.5px]",
                    state === "current" ? "bg-accent text-white" : "border border-line",
                  )}
                >
                  {i + 1}
                </span>
              )}
              {s.label}
            </button>
            {i < STEPS.length - 1 && <Line done={i < now} />}
          </li>
        );
      })}
    </ol>
  );
}
/**
 * The web app's stage stepper (apps/web/src/components/app/stage-stepper.tsx) for Ribby's steps:
 * done = filled, current = ring, next = muted, joined by a line that fills as the candidate moves.
 * Scrolls sideways on narrow screens with the current step in view.
 */
const STEPPER: { label: string; icon: IconName; tab?: string }[] = [
  { label: "Role", icon: "roles" },
  { label: "Prepare", icon: "doc", tab: "prepare" },
  { label: "Interview", icon: "interviews", tab: "interview" },
  { label: "Review", icon: "scale", tab: "review" },
  { label: "Report", icon: "reports", tab: "review" },
];

function StageStepper({
  step,
  published,
  onGo,
}: {
  step: Step;
  published?: boolean;
  onGo: (tab: string) => void;
}) {
  // Role is always done here; the other steps follow the journey.
  const index = step === "done" ? STEPPER.length : rank(step) + 1;
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = scroller.current;
    if (!el || el.scrollWidth <= el.clientWidth) return;
    const w = el.scrollWidth / STEPPER.length;
    el.scrollLeft = Math.max(
      0,
      w * (Math.min(index, STEPPER.length - 1) + 0.5) - el.clientWidth / 2,
    );
  }, [index]);
  const doneCount = Math.min(index, STEPPER.length);
  return (
    <div className="flex flex-col gap-4 rounded-[20px] border border-line/70 bg-white/70 p-4 sm:flex-row sm:items-center">
      <div ref={scroller} className="min-w-0 flex-1 overflow-x-auto [scrollbar-width:none]">
        <ol
          className="relative m-0 grid list-none px-0 py-1.5"
          style={{
            gridTemplateColumns: `repeat(${STEPPER.length}, minmax(0, 1fr))`,
            minWidth: `${STEPPER.length * 94}px`,
          }}
          aria-label="Hiring steps"
        >
          {STEPPER.map((s, i) => {
            const done = i < index;
            const now = i === index;
            const body = (
              <>
                <span
                  className={cx(
                    "relative z-[1] flex h-[40px] w-[40px] items-center justify-center rounded-full border-2",
                    done && "border-accent bg-accent text-white",
                    now && "border-accent bg-white text-accent ring-4 ring-accent-soft",
                    !done && !now && "border-line bg-white text-subtle",
                  )}
                >
                  <Icon name={s.icon} className="h-[20px] w-[20px]" strokeWidth={2} />
                </span>
                <span
                  className={cx(
                    "mt-2.5 text-[12.5px]",
                    now ? "font-medium text-accent-strong" : done ? "text-ink" : "text-subtle",
                  )}
                >
                  {s.label}
                </span>
                <span className="mt-0.5 text-[11px] text-subtle">
                  {done ? "Done" : now ? (step === "drafting" ? "Drafting…" : "Now") : " "}
                </span>
              </>
            );
            return (
              <li key={s.label} className="relative flex flex-col items-center text-center">
                {i > 0 ? (
                  // From the previous circle's edge to this one's, with a small gap (circles are 40px).
                  <span
                    aria-hidden="true"
                    className="absolute top-[19px] h-[2px] overflow-hidden rounded-full bg-line"
                    style={{ left: "calc(-50% + 26px)", right: "calc(50% + 26px)" }}
                  >
                    <span
                      className={cx(
                        "block h-full origin-left rounded-full bg-accent transition-transform duration-500",
                        i <= index ? "scale-x-100" : "scale-x-0",
                      )}
                    />
                  </span>
                ) : null}
                {s.tab ? (
                  <button
                    type="button"
                    aria-current={now ? "step" : undefined}
                    onClick={() => onGo(s.tab!)}
                    className="flex cursor-pointer flex-col items-center border-0 bg-transparent p-0 font-[inherit]"
                  >
                    {body}
                  </button>
                ) : (
                  body
                )}
              </li>
            );
          })}
        </ol>
      </div>
      <div className="shrink-0 rounded-2xl bg-accent-soft px-6 py-4 text-center">
        <p className="m-0 text-[26px] leading-none font-medium tracking-[-0.03em]">
          {doneCount} of {STEPPER.length}
        </p>
        <p className="m-0 mt-1.5 text-[11.5px] text-muted">
          {step !== "done" ? "steps done" : published ? "report published" : "report approved"}
        </p>
      </div>
    </div>
  );
}

const Check = () => (
  <svg
    viewBox="0 0 16 16"
    className="size-4"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
  >
    <path d="m3.5 8.5 3 3 6-7" />
  </svg>
);
const Line = ({ done }: { done?: boolean }) => (
  <span aria-hidden className={cx("h-px w-4 sm:w-6", done ? "bg-success/50" : "bg-line")} />
);

/** One clear next action, so the person never wonders where to go. */
function NextStep({
  step,
  brief,
  hasCv,
  issueKey,
  tab,
  onGo,
  reload,
}: {
  step: Step;
  brief: Brief;
  hasCv: boolean;
  issueKey: string;
  tab: string;
  onGo: (tab: string) => void;
  reload: () => void;
}) {
  // A button that only opens the tab you are already on is noise: hide it there.
  const goButton = (target: string, label: string, primary = true) =>
    target === tab ? null : (
      <Button variant={primary ? "primary" : "secondary"} small onClick={() => onGo(target)}>
        {label}
      </Button>
    );
  const { busy, error, run } = useAction();
  const working = isWorking(brief.plan.status) || isWorking(brief.cvAnalysis.status);
  let text: ReactNode;
  let action: ReactNode = null;
  if (step === "prepare") {
    if (working)
      text = (
        <LogoLoader
          size="sm"
          label="Ribby is reading the CV, the role and your team's work. The plan fills in by itself."
        />
      );
    else if (!hasCv)
      text = "Attach the candidate's CV to this work item, then prepare the interview.";
    else {
      text =
        brief.plan.status === "failed"
          ? "Preparing didn't finish. Nothing was changed; try again."
          : "Prepare the interview: Ribby compares the CV with the role and writes cited questions.";
      action = (
        <Button
          variant="primary"
          small
          busy={busy}
          onClick={() =>
            run(async () => {
              await call("prepare", { issueKey });
              reload();
            })
          }
        >
          Prepare interview
        </Button>
      );
    }
  } else if (step === "interview") {
    text = `The plan is ready: ${brief.plan.items.length} cited questions. Run the interview live in Ribby desktop, or add a transcript.`;
    action = goButton("interview", "Go to interview");
  } else if (step === "drafting") {
    text = (
      <LogoLoader
        size="sm"
        label="Ribby is drafting ratings from the interview, with quotes. Review opens when it's ready."
      />
    );
  } else if (step === "review") {
    text = "Ratings are drafted. Open each one, check the quotes and confirm or change it.";
    action = goButton("review", "Review ratings");
  } else if (step === "report") {
    text = "Every rating is confirmed. Approve the report, then publish it to Confluence.";
    action = goButton("review", "Go to report");
  } else if (brief.report.publishedUrl) {
    text =
      "Report published on the role's Confluence page, and the work item has a comment linking to it.";
    action = <Link href={brief.report.publishedUrl}>Open report page</Link>;
  } else {
    text = "Report approved. Publish it to the role's Confluence page for the hiring team.";
    action = goButton("review", "Open report", false);
  }
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-ink/[0.03] px-4 py-3">
        <span className="flex min-w-0 items-center gap-2 text-[13px]">
          {typeof text === "string" && (
            <span className="shrink-0 text-[11px] font-medium tracking-wide text-accent-strong uppercase">
              Next
            </span>
          )}
          <span className="text-muted">{text}</span>
        </span>
        {action}
      </div>
      {error && <ErrorNotice error={error} />}
    </div>
  );
}

function Prep({ brief, issueKey, reload }: { brief: Brief; issueKey: string; reload: () => void }) {
  const { busy, error, run } = useAction();
  const { cvAnalysis: cv, plan } = brief;
  const featured = plan.items.find((i) => i.sources.some((s) => s.kind === "team"));
  const previous = plan.items.find((i) => i.id === plan.proposal?.itemId);
  const submit = (name: string, input: Record<string, unknown>) =>
    run(async () => {
      await call(name, { issueKey, ...input });
      reload();
    });
  const working = isWorking(plan.status);
  // Gaps: what the CV doesn't show (missing, unclear) first, then what it only partly covers.
  const gaps = [
    ...cv.matches.filter((m) => m.level === "missing" || m.level === "unclear"),
    ...cv.matches.filter((m) => m.level === "partial"),
  ];
  return (
    <>
      <Panel className="grid gap-4 p-5 sm:p-6">
        <PanelHeader
          title="Interview plan"
          subtitle="Questions, the CV against the role, and what to verify"
          action={
            plan.status === "ready" ? (
              <Pill tone="green">Briefing ready</Pill>
            ) : (
              <StatusPill status={plan.status} />
            )
          }
        />
        {working && <Loading label="Ribby is reading the CV, the role and your team's work…" />}
        {plan.status === "failed" && (
          <ErrorNotice error="Ribby couldn't prepare this interview. Nothing was changed; try again." />
        )}
        {plan.status === "none" && (
          <Placeholder>
            Not prepared yet. Ribby compares the CV with each requirement and the team's real work,
            and cites the line each question relies on.
          </Placeholder>
        )}
        {error && <ErrorNotice error={error} />}
        {plan.contextChangedSincePrep && (
          <Notice title="Team context changed">
            <span>
              The team's work changed since this plan was written.{" "}
              {featured?.id && plan.status === "ready" && !plan.proposal
                ? "Ribby can propose an update to the question built on it, or regenerate the whole plan."
                : "Regenerate to use the current context."}
            </span>
            {featured?.id && plan.status === "ready" && !plan.proposal && (
              <div className="mt-2">
                <Button
                  small
                  disabled={busy}
                  onClick={() => submit("prepare", { proposeForItemId: featured.id })}
                >
                  Propose an update
                </Button>
              </div>
            )}
          </Notice>
        )}
        {plan.proposal && previous && (
          <Notice tone="info" title="Review a proposed question update">
            <span className="font-medium">Current question</span>
            <span>{previous.question}</span>
            <span className="font-medium">Proposed question</span>
            <span>{plan.proposal.question}</span>
            <span>{plan.proposal.reason}</span>
            <div className="mt-2 flex gap-2">
              <Button
                variant="primary"
                small
                disabled={busy}
                onClick={() =>
                  submit("reviewTeamQuestion", {
                    decision: "apply",
                    runId: plan.proposal!.runId,
                    revision: plan.proposal!.revision,
                  })
                }
              >
                Apply to plan
              </Button>
              <Button
                small
                disabled={busy}
                onClick={() =>
                  submit("reviewTeamQuestion", {
                    decision: "dismiss",
                    runId: plan.proposal!.runId,
                    revision: plan.proposal!.revision,
                  })
                }
              >
                Dismiss
              </Button>
            </div>
          </Notice>
        )}
        <div>
          <Button
            variant={plan.status === "ready" ? "secondary" : "primary"}
            disabled={working}
            busy={busy}
            onClick={() => submit("prepare", {})}
          >
            {plan.status === "ready" ? "Regenerate" : "Prepare interview"}
          </Button>
        </div>
      </Panel>

      <Panel className="grid gap-4 p-5 sm:p-6">
        <PanelHeader title="CV vs requirements" subtitle="How the CV covers each requirement" />
        {cv.status === "ready" ? (
          <Table
            head={["Requirement", "Match", "Evidence in the CV"]}
            rows={cv.matches.map((m, i) => ({
              key: String(i),
              cells: [
                m.requirement,
                <Pill key="m" tone={MATCH[m.level]?.tone ?? "grey"}>
                  {MATCH[m.level]?.label ?? m.level}
                </Pill>,
                m.evidence ? (
                  <span key="e" className="text-muted">
                    “{m.evidence}”
                  </span>
                ) : (
                  <span key="e" className="text-subtle">
                    Insufficient evidence
                  </span>
                ),
              ],
            }))}
          />
        ) : (
          <Placeholder>
            Not analysed yet. The plan compares the CV with each requirement and cites the CV line
            it relies on.
          </Placeholder>
        )}
      </Panel>

      <div className="grid gap-4 sm:grid-cols-2">
        <Panel className="grid content-start gap-3 p-5 sm:p-6">
          <PanelHeader title="Claims to verify" subtitle="CV statements worth probing" />
          {cv.claimsToVerify.length ? (
            <ul className="m-0 grid list-none gap-3 p-0 text-[12.5px]">
              {cv.claimsToVerify.map((c, i) => (
                <li key={i} className="grid gap-0.5">
                  <span>“{c.claim}”</span>
                  <span className="text-subtle">{c.why}</span>
                </li>
              ))}
            </ul>
          ) : (
            <Muted className="text-subtle">
              {cv.status === "ready"
                ? "Nothing stands out."
                : "Appears once Ribby has read the CV."}
            </Muted>
          )}
        </Panel>
        <Panel className="grid content-start gap-3 p-5 sm:p-6">
          <PanelHeader title="Gaps" subtitle="Requirements the CV doesn't fully show" />
          {gaps.length ? (
            <ul className="m-0 grid list-none gap-2.5 p-0 text-[12.5px]">
              {gaps.map((g, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span
                    className={cx(
                      "mt-1.5 size-1.5 shrink-0 rounded-full",
                      g.level === "partial" ? "bg-warning" : "bg-danger",
                    )}
                  />
                  <span className="grid gap-0.5">
                    <span>{g.requirement}</span>
                    <span className="text-subtle">
                      {g.level === "partial"
                        ? "Partly shown. Probe the depth."
                        : g.level === "missing"
                          ? "Not in the CV. Ask about it."
                          : "The CV is unclear. Ask about it."}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <Muted className="text-subtle">
              {cv.status === "ready"
                ? "The CV shows every requirement. Probe the claims above."
                : "Appears once Ribby has read the CV."}
            </Muted>
          )}
        </Panel>
      </div>

      <Panel className="grid gap-4 p-5 sm:p-6">
        <PanelHeader
          title="Questions"
          subtitle={
            plan.items.length
              ? `${plan.items.length} questions · each cites its evidence`
              : "Cited questions appear here"
          }
        />
        {Boolean(plan.unavailableSources) && (
          <Notice title="Some questions are hidden">
            <span>Ribby couldn’t verify that you can read one or more cited sources.</span>
          </Notice>
        )}
        {plan.items.length === 0 ? (
          <Placeholder>No questions yet.</Placeholder>
        ) : (
          <ul className="m-0 grid gap-3 p-0">
            {featured && <Question item={featured} featured issueKey={issueKey} reload={reload} />}
            {plan.items
              .filter((i) => i !== featured)
              .map((i) => (
                <Question
                  key={i.id ?? i.question}
                  item={i}
                  featured={false}
                  issueKey={issueKey}
                  reload={reload}
                />
              ))}
          </ul>
        )}
        {!working && <AddQuestion issueKey={issueKey} reload={reload} />}
      </Panel>
    </>
  );
}

// ── Profile: the CV read into facts, each one in the CV itself ─────────────────────────────────

function Profile({ brief }: { brief: Brief }) {
  const { cvAnalysis: cv, plan } = brief;
  const p = cv.profile;
  if (!p)
    return (
      <Panel className="grid gap-4 p-5 sm:p-6">
        <PanelHeader title="Profile" subtitle="Read from the CV" />
        {isWorking(plan.status) ? (
          <Loading label="Ribby is reading the CV…" />
        ) : (
          <Placeholder>
            Not read yet. When Ribby prepares the interview it reads the CV into a profile: role,
            skills, experience and education, each taken from the CV itself.
          </Placeholder>
        )}
      </Panel>
    );
  return (
    <>
      <Panel className="grid gap-4 p-5 sm:p-6">
        <PanelHeader title="Profile" subtitle="Read from the CV · every fact is in the CV" />
        {p.headline && <p className="m-0 text-[16px] font-medium">{p.headline}</p>}
        {p.summary && (
          <div className="grid gap-1 rounded-2xl bg-ink/[0.03] px-4 py-3 text-[13px]">
            <span className="text-[12px] text-subtle">Ribby's summary</span>
            <span>{p.summary}</span>
          </div>
        )}
        {p.skills.length > 0 && (
          <div className="grid gap-2">
            <span className="text-[12px] text-subtle">Skills</span>
            <div className="flex flex-wrap gap-1.5">
              {p.skills.map((s) => (
                <Pill key={s} dot={false}>
                  {s}
                </Pill>
              ))}
            </div>
          </div>
        )}
      </Panel>
      <div className="grid gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Panel className="grid content-start gap-3 p-5 sm:p-6">
          <PanelHeader title="Experience" subtitle="As the CV lists it" />
          {p.experience.length ? (
            <ol className="m-0 grid list-none gap-4 p-0">
              {p.experience.map((e, i) => (
                <li key={i} className="grid gap-1 border-l-2 border-line pl-4">
                  <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <span className="text-[13.5px] font-medium">
                      {[e.title, e.company].filter(Boolean).join(" · ")}
                    </span>
                    {e.dates && <span className="text-[12px] text-subtle">{e.dates}</span>}
                  </span>
                  {e.points.length > 0 && (
                    <ul className="m-0 grid gap-1 pl-4 text-[12.5px] text-muted">
                      {e.points.map((pt, j) => (
                        <li key={j}>{pt}</li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ol>
          ) : (
            <Muted className="text-subtle">The CV lists no roles Ribby could confirm.</Muted>
          )}
        </Panel>
        <Panel className="grid content-start gap-3 p-5 sm:p-6">
          <PanelHeader title="Education" subtitle="As the CV lists it" />
          {p.education.length ? (
            <ul className="m-0 grid list-none gap-3 p-0 text-[12.5px]">
              {p.education.map((e, i) => (
                <li key={i} className="grid gap-0.5">
                  <span className="font-medium">{e.institution}</span>
                  {(e.qualification || e.dates) && (
                    <span className="text-subtle">
                      {[e.qualification, e.dates].filter(Boolean).join(" · ")}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <Muted className="text-subtle">None listed in the CV.</Muted>
          )}
        </Panel>
      </div>
    </>
  );
}

function Transcript({
  issueKey,
  candidateName,
  initial,
  sample,
  onSubmitted,
}: {
  issueKey: string;
  candidateName: string;
  initial: string;
  sample: boolean;
  onSubmitted: () => void;
}) {
  const [transcript, setTranscript] = useState(initial);
  const [upload, setUpload] = useState<{ name: string; turns: Turn[]; candidate?: string }>();
  const [dragging, setDragging] = useState(false);
  const [readError, setReadError] = useState<string>();
  const input = useRef<HTMLInputElement>(null);
  const { busy, error, run } = useAction();

  const read = async (file?: File) => {
    if (!file) return;
    setReadError(undefined);
    try {
      const parsed = await readTranscriptFile(file);
      const candidate = guessCandidate(parsed.turns, candidateName);
      setUpload({ name: file.name, turns: parsed.turns, candidate });
      setTranscript(
        parsed.turns.length && candidate ? labelTurns(parsed.turns, candidate) : parsed.text,
      );
    } catch (e) {
      setUpload(undefined);
      setReadError(e instanceof Error ? e.message : "Ribby couldn't read that file.");
    }
  };
  const pickCandidate = (who: string) => {
    if (!upload || !who) return;
    setUpload({ ...upload, candidate: who });
    setTranscript(labelTurns(upload.turns, who));
  };
  const people = upload ? speakers(upload.turns) : [];
  const [marked, setMarked] = useState(false);
  const marking = useAction();
  const unnamed = transcript.trim().length >= 20 && !hasSpeakers(transcript);
  const markSpeakers = () =>
    marking.run(async () => {
      const res = await call<{ transcript: string }>("separateSpeakers", { transcript });
      setTranscript(res.transcript);
      setMarked(true);
    });

  return (
    <Panel className="grid gap-4 p-5 sm:p-6">
      <PanelHeader
        title={sample ? "Fictional sample interview" : "Or add the transcript"}
        subtitle="Upload the transcript file from Zoom, Teams or Google Meet, or paste it"
        action={
          sample ? (
            <Pill tone="violet" dot={false}>
              Fictional
            </Pill>
          ) : undefined
        }
      />
      <Muted>
        Ribby drafts a rating per competency and quotes the evidence. A person confirms every rating
        in the Review tab.
      </Muted>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void read(e.dataTransfer.files[0]);
        }}
        className={cx(
          "flex flex-wrap items-center gap-x-4 gap-y-3 rounded-[18px] border border-dashed px-4 py-4 transition-colors",
          dragging ? "border-accent bg-accent-soft" : "border-ink/15 bg-white/60",
        )}
      >
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-ink/[0.05] text-ink">
          <Icon name="upload" className="size-[18px]" />
        </span>
        <div className="min-w-0 flex-1 basis-[200px]">
          <p className="m-0 text-[13px] font-medium text-ink">
            {upload ? upload.name : "Drop the transcript file here"}
          </p>
          <p className="m-0 text-[12px] text-subtle">
            {upload
              ? upload.turns.length
                ? `${people.length} speakers · ${upload.turns.length} turns · check the text below before you send it`
                : "No speaker names found · Ribby works out who said what"
              : ".vtt, .srt, .txt or .docx · read in your browser, it doesn't leave Jira"}
          </p>
        </div>
        <input
          ref={input}
          type="file"
          accept={TRANSCRIPT_ACCEPT}
          className="hidden"
          onChange={(e) => {
            void read(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <Button small onClick={() => input.current?.click()}>
          {upload ? "Choose another file" : "Choose a file"}
        </Button>
      </div>
      {readError && (
        <Notice title="Ribby couldn't read that file">
          <span>{readError}</span>
        </Notice>
      )}
      {people.length >= 2 && (
        <div className="max-w-[340px]">
          <Label htmlFor="ribby-candidate-speaker">Who is the candidate?</Label>
          <Select
            id="ribby-candidate-speaker"
            value={upload?.candidate}
            onChange={pickCandidate}
            options={people.map((p) => ({ label: p, value: p }))}
          />
        </div>
      )}
      <div>
        <Label htmlFor="ribby-transcript">{sample ? "Fictional transcript" : "Transcript"}</Label>
        <TextArea
          id="ribby-transcript"
          value={transcript}
          onChange={(e) => {
            setTranscript(e.target.value);
            setMarked(false);
          }}
        />
      </div>
      {unnamed && (
        <Notice title="No speaker names">
          <span>
            Fine for an interview in one room. Ribby works out who asked and who answered, and only
            the candidate's words count as evidence. Mark them now to check before you send it.
          </span>
          <span className="mt-2 block">
            <Button small busy={marking.busy} onClick={() => void markSpeakers()}>
              {marking.busy ? "Reading the conversation…" : "Mark who said what"}
            </Button>
          </span>
        </Notice>
      )}
      {marking.error && <ErrorNotice error={marking.error} />}
      {marked && !unnamed && (
        <Muted>
          Ribby marked each line Interviewer or Candidate without changing the words. Fix any line
          by hand, then draft the ratings.
        </Muted>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="primary"
          busy={busy}
          disabled={transcript.trim().length < 20}
          onClick={() =>
            run(async () => {
              await call("submitTranscript", { issueKey, transcript });
              onSubmitted();
            })
          }
        >
          {busy
            ? "Starting analysis…"
            : sample
              ? "Analyse fictional interview"
              : "Draft ratings from transcript"}
        </Button>
        <Muted>Review opens and fills in as soon as the ratings are drafted.</Muted>
      </div>
      {error && <ErrorNotice error={error} />}
    </Panel>
  );
}

type LiveStatus =
  | { status: "none" }
  | { status: "live" | "waiting" | "failed" | "imported" | "empty"; startedAt: string };

/**
 * The live interview in Ribby desktop: one click opens the app signed in, on this candidate's
 * interview; when the interviewer ends it there, the transcript comes back and Review starts.
 */
function LiveInterview({ issueKey, onImported }: { issueKey: string; onImported: () => void }) {
  const { data, reload, setData } = useCall<LiveStatus>("liveStatus", { issueKey });
  const [link, setLink] = useState<string>();
  const { busy, error, run } = useAction();
  const waiting = data?.status === "live" || data?.status === "waiting";
  usePoll(waiting, reload, 5000);
  const was = useRef(data?.status);
  useEffect(() => {
    if (data?.status === "imported" && was.current && was.current !== "imported") onImported();
    was.current = data?.status;
  }, [data?.status, onImported]);

  const open = () =>
    run(async () => {
      const { desktopUrl } = await call<{ desktopUrl: string }>("startLive", { issueKey });
      setLink(desktopUrl);
      setData({ status: "waiting", startedAt: new Date().toISOString() });
      // The host opens the link in a new tab (Custom UI runs in a sandboxed iframe that can't open
      // ribby:// itself): a ribby.online page that opens Ribby desktop.
      await router.open(desktopUrl).catch(() => undefined);
    });
  const since =
    data && "startedAt" in data
      ? new Date(data.startedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      : "";

  return (
    <Panel className="grid gap-4 p-5 sm:p-6">
      <PanelHeader
        title="Run it live in Ribby desktop"
        subtitle="Beside your video call: the plan's questions, a live transcript and follow-up prompts"
        action={
          waiting ? (
            <Pill tone="violet">Live</Pill>
          ) : data?.status === "imported" ? (
            <Pill tone="green">Transcript received</Pill>
          ) : undefined
        }
      />
      {waiting ? (
        <div className="flex flex-wrap items-center gap-3">
          <LogoLoader
            size="sm"
            label={`${data?.status === "live" ? "Interview in progress" : "Waiting for Ribby desktop"} since ${since}. End it in the app and the transcript comes back here.`}
          />
        </div>
      ) : data?.status === "imported" ? (
        <Muted>
          The live transcript came back from Ribby desktop and Review has the drafted ratings.
        </Muted>
      ) : data?.status === "empty" ? (
        <Muted>
          The last session ended without speech. Start it again, or paste the transcript below.
        </Muted>
      ) : data?.status === "failed" ? (
        <Muted>
          The last session didn't finish. Start it again, or paste the transcript below.
        </Muted>
      ) : (
        <Muted>
          Ribby opens on this candidate, already signed in. Only the live part runs outside Jira;
          the ratings and the report stay here.
        </Muted>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button variant={waiting ? "secondary" : "primary"} busy={busy} onClick={open}>
          {busy
            ? "Opening Ribby desktop…"
            : waiting
              ? "Open Ribby desktop again"
              : data?.status === "imported"
                ? "Run another live interview"
                : "Run it live"}
        </Button>
        {link && (
          <span className="text-[12.5px]">
            <Link href={link}>Didn't open? Open Ribby desktop</Link>
          </span>
        )}
        <span className="text-[12.5px] text-muted">
          No app yet? <Link href={DESKTOP_DOWNLOAD_URL}>Download Ribby desktop</Link>
        </span>
      </div>
      {error && <ErrorNotice error={error} />}
    </Panel>
  );
}

function Interview({
  brief,
  issueKey,
  reload,
  sampleTranscript,
  onSubmitted,
}: {
  brief: Brief;
  issueKey: string;
  reload: () => void;
  sampleTranscript?: string;
  onSubmitted: () => void;
}) {
  const [date, setDate] = useState("");
  const [time, setTime] = useState("10:00");
  const { busy, error, run } = useAction();
  return (
    <>
      <LiveInterview issueKey={issueKey} onImported={onSubmitted} />
      <Transcript
        key={issueKey}
        issueKey={issueKey}
        candidateName={brief.candidate.name}
        initial={sampleTranscript ?? ""}
        sample={Boolean(sampleTranscript)}
        onSubmitted={onSubmitted}
      />
      <Panel className="grid gap-4 p-5 sm:p-6">
        <PanelHeader
          title="Schedule"
          subtitle="Plan the interview and keep the date on the work item"
        />
        {brief.interviews.length > 0 && (
          <Table
            head={["When", "Status"]}
            rows={brief.interviews.map((iv) => ({
              key: iv.id,
              cells: [
                new Date(iv.startsAt).toLocaleString(undefined, {
                  dateStyle: "medium",
                  timeStyle: "short",
                }),
                <Pill key="s" tone="grey" dot={false}>
                  {iv.status}
                </Pill>,
              ],
            }))}
          />
        )}
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <Label htmlFor="when">Interview date</Label>
            <Input id="when" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="when-time">Time</Label>
            <Input
              id="when-time"
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
            />
          </div>
          <Button
            disabled={!date || !time}
            busy={busy}
            onClick={() =>
              run(async () => {
                await call("schedule", {
                  issueKey,
                  startsAt: new Date(`${date}T${time}:00`).toISOString(),
                  durationMinutes: 45,
                });
                reload();
              })
            }
          >
            Schedule interview
          </Button>
        </div>
        {error && <ErrorNotice error={error} />}
      </Panel>
    </>
  );
}

const CHIPS: { label: string; points: number | null }[] = [
  ...LEVELS.map((l) => ({ label: l.label, points: l.points as number | null })),
  { label: "Not assessed", points: null },
];
const levelOfPoints = (p: number | null) =>
  p === null
    ? "not_assessed"
    : (
        { 25: "below", 50: "partially_meets", 75: "meets", 100: "exceeds" } as Record<
          number,
          string
        >
      )[p];
const proposedLabel = (l: string | null) =>
  CHIPS.find((c) => levelOfPoints(c.points) === l)?.label ?? "Not assessed";

function RatingCard({
  r,
  busy,
  opened,
  onOpen,
  onChoose,
  onFollowUp,
}: {
  r: Assessment["ratings"][number];
  busy: boolean;
  opened: boolean;
  onOpen: () => void;
  onChoose: (points: number | null, reason?: string) => Promise<unknown>;
  onFollowUp?: () => Promise<unknown>;
}) {
  const [open, setOpen] = useState(false);
  const unassessed = (r.confirmed ? r.level : r.proposed) === "not_assessed";
  const [pending, setPending] = useState<number | null | undefined>();
  const [reason, setReason] = useState("");
  const value = r.confirmed ? r.rating : undefined;
  const toggle = () => {
    setOpen((o) => !o);
    onOpen();
  };
  const choose = async (points: number | null) => {
    if (!open) {
      setOpen(true);
      onOpen();
    }
    const proposedPoints = CHIPS.find((c) => levelOfPoints(c.points) === r.proposed)?.points;
    if (!r.confirmed && points === proposedPoints) return void (await onChoose(points));
    setPending(points);
  };
  return (
    <li className="list-none rounded-[20px] bg-white/85 p-4">
      <button
        type="button"
        aria-expanded={open}
        onClick={toggle}
        className="flex w-full cursor-pointer flex-wrap items-center justify-between gap-2 text-left"
      >
        <span className="text-[14px] font-medium">{r.competency}</span>
        <span className="text-[12px] text-subtle">
          {r.confirmed ? (
            "Confirmed"
          ) : (
            <>
              Proposed: <span className="font-medium text-accent">{proposedLabel(r.proposed)}</span>{" "}
              · {opened ? "opened" : "not opened yet"}
            </>
          )}
        </span>
      </button>
      {open && (
        <div className="mt-3 grid gap-2 text-[12.5px]">
          {r.reason && <p className="m-0 text-muted">{r.reason}</p>}
          {r.evidence.length ? (
            r.evidence.map((e, i) => (
              <blockquote key={i} className="m-0 border-l-2 border-aurora-300 pl-3 text-muted">
                “{e.quote}” <span className="text-subtle">({e.source})</span>
              </blockquote>
            ))
          ) : (
            <p className="m-0 text-subtle">No evidence in the interview.</p>
          )}
          {unassessed && onFollowUp && (
            <div>
              <Button small disabled={busy} onClick={() => void onFollowUp()}>
                Prepare follow-up questions
              </Button>
            </div>
          )}
        </div>
      )}
      <div className="mt-3 flex flex-wrap gap-1.5" role="radiogroup" aria-label={r.competency}>
        {CHIPS.map((c) => {
          const on =
            (pending !== undefined ? pending : value) === c.points &&
            (pending !== undefined || value !== undefined);
          return (
            <button
              key={c.label}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={busy}
              onClick={() => void choose(c.points)}
              className={cx(
                "h-9 cursor-pointer rounded-full px-3.5 text-[12.5px] transition-colors disabled:cursor-default",
                on
                  ? "bg-ink text-white"
                  : cx(
                      "border bg-white text-muted hover:text-ink",
                      levelOfPoints(c.points) === r.proposed
                        ? "border-dashed border-accent/40"
                        : "border-line/70",
                    ),
              )}
            >
              {c.label}
            </button>
          );
        })}
      </div>
      {pending !== undefined && (
        <form
          className="mt-3 grid gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (reason.trim().length < 3) return;
            await onChoose(pending, reason.trim());
            setPending(undefined);
            setReason("");
          }}
        >
          <label className="text-[12px] font-medium" htmlFor={`reason-${r.id}`}>
            Why {pending === null ? "not assessed" : CHIPS.find((c) => c.points === pending)?.label}
            ? (required, kept in the audit trail)
          </label>
          <TextArea
            id={`reason-${r.id}`}
            rows={2}
            className="min-h-16"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <span className="flex gap-2">
            <Button
              small
              variant="primary"
              type="submit"
              disabled={reason.trim().length < 3 || busy}
            >
              Confirm
            </Button>
            <Button small variant="ghost" onClick={() => setPending(undefined)}>
              Cancel
            </Button>
          </span>
        </form>
      )}
    </li>
  );
}

/** The human-review step: confirm or change each AI-drafted rating (with a reason), then approve. */
function Review({
  brief,
  issueKey,
  onChanged,
  onSettled,
  onGo,
}: {
  brief: Brief;
  issueKey: string;
  onChanged: () => void;
  onSettled: () => void;
  onGo: (tab: string) => void;
}) {
  const { data, error, loading, setData, reload } = useCall<Assessment>("assessment", { issueKey });
  const [opened, setOpened] = useState<string[]>([]);
  const { busy, error: actionError, run } = useAction();
  const drafting = data?.status === "queued" || data?.status === "running";
  usePoll(drafting, reload, 4000);
  // When the drafting finishes, refresh the panel so the steps and the score move on by themselves.
  const was = useRef(drafting);
  useEffect(() => {
    if (data && !drafting) {
      if (was.current) onChanged();
      onSettled();
    }
    was.current = drafting;
  }, [drafting, data, onChanged, onSettled]);

  if (loading && !data) return <Loading label="Loading the interview review…" />;
  if (error) return <ErrorNotice error={error} />;
  if (!data || data.status === "none")
    return (
      <Panel className="p-5 sm:p-6">
        <PanelHeader title="Review" subtitle="Appears after the interview" />
        <div className="mt-4 grid gap-3">
          <Placeholder>
            Add the interview transcript and Ribby drafts a rating per competency, with quotes, for
            you to confirm.
          </Placeholder>
          <div>
            <Button small onClick={() => onGo("interview")}>
              Add transcript
            </Button>
          </div>
        </div>
      </Panel>
    );
  if (data.status === "failed")
    return (
      <ErrorNotice error="Ribby couldn't draft ratings for this interview. Submit the transcript again." />
    );
  if (drafting)
    return (
      <Panel className="grid place-items-center gap-2 p-10">
        <Loading label="Ribby is drafting ratings from the interview, quoting the evidence for each…" />
      </Panel>
    );

  const act = (name: string, payload: Record<string, unknown>) =>
    run(async () => {
      setData(await call<Assessment>(name, { issueKey, ...payload }));
      onChanged();
    });
  const open = data.ratings.filter((r) => !r.confirmed);
  const unopened = open.filter((r) => !opened.includes(r.id)).length;
  const { score } = brief;
  const confirmedValue = score && !score.draft ? score.value : null;
  const approved = data.report?.status === "approved";

  const scorePanel = (
    <Panel className="grid grid-cols-[minmax(0,1fr)] gap-5 p-5 sm:p-6">
      <PanelHeader
        title="Confirmed score"
        subtitle={`${data.ratings.length - open.length} of ${data.ratings.length} ratings confirmed`}
      />
      <div className="flex items-center gap-5">
        <ScoreRing key={confirmedValue ?? "none"} value={confirmedValue} size={96} stroke={8} />
        <div className="text-[12.5px] text-muted">
          <p className="m-0">
            Coverage{" "}
            <span className="font-medium text-ink">
              {Math.round((score?.coverage ?? 0) * 100)}%
            </span>
          </p>
          <p className="m-0 mt-0.5">Needed {THRESHOLD}%</p>
          {score && score.value === null && !score.draft && (
            <p className="m-0 mt-1 text-warning">Insufficient evidence</p>
          )}
        </div>
      </div>
      {score?.draft && !approved && (
        <div className="flex items-center justify-between rounded-2xl border border-dashed border-accent/30 bg-accent-soft/50 px-4 py-3 text-[12.5px]">
          <span className="text-accent-strong">Draft score from proposals</span>
          <span className="font-medium tabular-nums">{score.value ?? "Insufficient evidence"}</span>
        </div>
      )}
      <p className="m-0 text-[11.5px] leading-relaxed text-subtle">
        Only reviewers see the draft. Lists and comparisons use the confirmed score. Competencies
        without evidence are not assessed and never count as zero.
      </p>
      {score && score.breakdown.length > 0 && (
        <ul className="m-0 grid grid-cols-[minmax(0,1fr)] gap-3 p-0">
          {score.breakdown.map((b, i) => (
            <ScoreBar
              key={i}
              label={b.competency}
              weight={b.weight}
              points={data.ratings[i]?.confirmed && b.assessed ? b.rating : null}
            />
          ))}
        </ul>
      )}
    </Panel>
  );

  // The web app's review layout: ratings and the report document in the main column, the score in a
  // sticky rail on the right.
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
        <Panel className="grid gap-4 p-5 sm:p-6">
          <PanelHeader
            title="Competency ratings"
            subtitle="Proposed with quotes. Only confirmed ratings count."
            action={
              open.length > 0 ? (
                <Button
                  small
                  disabled={unopened > 0 || busy}
                  onClick={() => act("acceptAllRatings", { opened })}
                >
                  {unopened
                    ? `Open each rating first (${unopened} left)`
                    : "Confirm all as drafted"}
                </Button>
              ) : (
                <Pill tone="green">All confirmed</Pill>
              )
            }
          />
          <ul className="m-0 grid gap-3 p-0">
            {data.ratings.map((r) => (
              <RatingCard
                key={r.id}
                r={r}
                busy={busy || approved}
                opened={opened.includes(r.id)}
                onOpen={() => setOpened((o) => (o.includes(r.id) ? o : [...o, r.id]))}
                onChoose={(points, reason) =>
                  act("confirmRating", {
                    ratingId: r.id,
                    change: reason ? { rating: points, reason } : undefined,
                  })
                }
                onFollowUp={() =>
                  run(async () => {
                    await call("prepare", { issueKey, followUpRatingId: r.id });
                    onChanged();
                    onGo("prepare");
                  })
                }
              />
            ))}
          </ul>
          {actionError && <ErrorNotice error={actionError} />}
        </Panel>

        {data.answers.some((a) => a.keyPoints?.length) && (
          <Panel className="grid gap-4 p-5 sm:p-6">
            <PanelHeader
              title="Answers against the key points"
              subtitle="Which points came up, in the candidate's own words. For reference; it doesn't change the score."
            />
            <ul className="m-0 grid list-none gap-4 p-0">
              {data.answers
                .filter((a) => a.keyPoints?.length)
                .map((a) => (
                  <li key={a.id} className="grid gap-2 rounded-2xl border border-line/70 p-4">
                    <p className="m-0 text-[13.5px]">{a.question}</p>
                    <span className="text-[12px] text-subtle">{a.verdict}</span>
                    <ul className="m-0 grid list-none gap-2 p-0">
                      {a.keyPoints!.map((k, i) => (
                        <li key={i} className="grid gap-0.5 text-[12.5px]">
                          <span className="flex items-start gap-2">
                            <span
                              className={cx(
                                "mt-1.5 size-1.5 shrink-0 rounded-full",
                                k.covered ? "bg-success" : "bg-line",
                              )}
                            />
                            <span className={k.covered ? "" : "text-subtle"}>
                              {k.text}
                              {k.covered ? "" : " · didn't come up"}
                            </span>
                          </span>
                          {k.quote && (
                            <blockquote className="m-0 ml-3.5 border-l-2 border-aurora-300 pl-3 text-muted">
                              “{k.quote}”
                            </blockquote>
                          )}
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
            </ul>
          </Panel>
        )}

        <ReportPanel
          brief={brief}
          a={data}
          issueKey={issueKey}
          canApprove={open.length === 0 && !approved && Boolean(data.report)}
          approved={approved}
          busy={busy}
          onApprove={() => act("approveReport", {})}
        />
      </div>
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 lg:sticky lg:top-[92px]">
        {scorePanel}
      </div>
    </div>
  );
}

/** The report document (as in the web app) with its actions: approve, then publish to Confluence. */
function ReportPanel({
  brief,
  a,
  issueKey,
  canApprove,
  approved,
  busy,
  onApprove,
}: {
  brief: Brief;
  a: Assessment;
  issueKey: string;
  canApprove: boolean;
  approved: boolean;
  busy: boolean;
  onApprove: () => void;
}) {
  const [published, setPublished] = useState<string | undefined>(brief.report.publishedUrl);
  const { busy: publishing, error, run } = useAction();
  const publish = () =>
    run(async () => {
      const page = await call<{ webui: string }>("publishReport", { issueKey });
      setPublished(`${brief.role.url.split("/wiki")[0]}/wiki${page.webui}`);
    });
  const actions = !approved ? (
    <button
      type="button"
      disabled={!canApprove || busy}
      onClick={onApprove}
      title={canApprove ? undefined : "Confirm every rating first"}
      className="flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-ink px-3.5 text-[12.5px] font-medium text-white hover:bg-[#26262c] disabled:cursor-not-allowed disabled:bg-ink/15 disabled:text-muted"
    >
      Approve report <Icon name="check" className="h-3.5 w-3.5" />
    </button>
  ) : published ? (
    <Link href={published}>Open report page</Link>
  ) : (
    <Button small variant="primary" busy={publishing} onClick={() => void publish()}>
      {publishing ? "Publishing…" : "Publish report"}
    </Button>
  );
  return (
    <ReportDocument
      brief={brief}
      a={a}
      actions={actions}
      notice={
        error ? (
          <ErrorNotice error={error} />
        ) : published ? (
          <Notice tone="success" title="Report published">
            <span>
              It's a page under the role's job description, and the work item has a comment linking
              to it.
            </span>
          </Notice>
        ) : !approved ? (
          <p className="m-0 text-[11.5px] text-subtle">
            Drafted by AI. Confirm each rating, then approve; only an approved report can be
            published.
          </p>
        ) : (
          <p className="m-0 text-[11.5px] text-subtle">
            Publishing adds the report as a page under the role's job description, where the hiring
            team reads it.
          </p>
        )
      }
    />
  );
}

/**
 * A candidate's whole journey. In the Ribby app it is the full candidate page; in Jira's issue panel
 * (`openApp` given) it is a short summary that opens the app at the right step.
 */
export function IssuePanel({
  issueKey,
  initialTab,
  openApp,
  onRemoved,
}: {
  issueKey: string;
  initialTab?: string;
  openApp?: (path: string) => void;
  /** In the Ribby app: where to go once the candidate is removed. */
  onRemoved?: () => void;
}) {
  const { data, error, loading, reload } = useCall<PanelData>("panel", { issueKey });
  const working =
    data?.state === "ready" &&
    (isWorking(data.brief.cvAnalysis.status) || isWorking(data.brief.plan.status));
  usePoll(Boolean(working), reload);

  if (loading && !data) return <Loading label="Loading Ribby…" />;
  if (error) return <ErrorNotice error={error} />;
  if (!data) return null;
  if (data.state === "no-role")
    return <PickRole issueKey={issueKey} roles={data.roles} onDone={reload} />;
  if (data.state === "role-not-ready")
    return (
      <MakeLinkedPageARole
        issueKey={issueKey}
        pageId={data.pageId}
        roles={data.roles}
        onDone={reload}
      />
    );
  if (openApp) return <Summary data={data} issueKey={issueKey} openApp={openApp} />;
  return (
    <Workspace
      data={data}
      issueKey={issueKey}
      reload={reload}
      initialTab={initialTab}
      onRemoved={onRemoved}
    />
  );
}

const SUMMARY: Record<Step, string> = {
  prepare: "Next: prepare the interview from the CV and the role.",
  interview: "The interview plan is ready. Next: run the interview.",
  drafting: "Ribby is drafting ratings from the interview.",
  review: "Ratings are drafted. Next: confirm them.",
  report: "Every rating is confirmed. Next: approve the report.",
  done: "Report approved.",
};

/** The issue panel: where this candidate is, and one button into the Ribby app. */
function Summary({
  data,
  issueKey,
  openApp,
}: {
  data: Extract<PanelData, { state: "ready" }>;
  issueKey: string;
  openApp: (path: string) => void;
}) {
  const { brief } = data;
  const step = stepOf(brief, false);
  const working = isWorking(brief.plan.status) || isWorking(brief.cvAnalysis.status);
  const confirmed = brief.score && !brief.score.draft ? brief.score.value : null;
  const open = (tab?: string) => openApp(`/candidates/${issueKey}${tab ? `/${tab}` : ""}`);
  return (
    <Panel className="grid gap-4 p-4">
      <div className="flex items-center gap-3">
        <ScoreRing value={confirmed} size={48} stroke={5} />
        <div className="min-w-0 flex-1">
          <p className="m-0 truncate text-[14px] font-medium">{brief.role.title}</p>
          <p className="m-0 text-[12px] text-subtle">
            {brief.plan.items.length
              ? `${brief.plan.items.length} planned questions`
              : "No plan yet"}
            {brief.score ? ` · ${Math.round(brief.score.coverage * 100)}% covered` : ""}
          </p>
        </div>
        <ReportPill status={brief.report.status} />
      </div>
      <Journey step={step} onGo={(tab) => open(tab)} />
      <div className="rounded-2xl bg-ink/[0.03] px-4 py-3 text-[12.5px]">
        {working ? (
          <LogoLoader size="sm" label="Ribby is reading the CV, the role and your team's work…" />
        ) : step === "done" && brief.report.publishedUrl ? (
          "Report published."
        ) : (
          SUMMARY[step]
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" small onClick={() => open(tabOf(step))}>
          Open in Ribby
        </Button>
        {step === "interview" && (
          <Button small onClick={() => open("interview")}>
            Start interview
          </Button>
        )}
      </div>
    </Panel>
  );
}

function Workspace({
  data,
  issueKey,
  reload,
  initialTab,
  onRemoved,
}: {
  data: Extract<PanelData, { state: "ready" }>;
  issueKey: string;
  reload: () => void;
  initialTab?: string;
  onRemoved?: () => void;
}) {
  const { brief } = data;
  const [drafting, setDrafting] = useState(false);
  const step = stepOf(brief, drafting);
  // The panel opens on the tab for the current stage; after that it moves only when the person acts
  // (next-step button, submitting a transcript), never under someone who is reading.
  const [tab, setTab] = useState(() =>
    initialTab && ["profile", "prepare", "interview", "review", "activity"].includes(initialTab)
      ? initialTab
      : tabOf(step),
  );
  const go = useCallback((t: string) => setTab(t), []);
  const setChosen = setTab;
  const settled = useCallback(() => setDrafting(false), []);
  const submitted = useCallback(() => {
    setDrafting(true);
    setChosen("review");
    reload();
  }, [reload]);
  const now = rank(step);
  const mark = (i: number) => (i < now ? <span className="ml-1 text-success">✓</span> : null);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      {/* The web app's candidate header: avatar, name, facts, then the stage stepper. */}
      <Panel className="p-5 sm:p-6">
        <div className="flex items-start gap-4 sm:gap-5">
          <Avatar name={brief.candidate.name} size={60} />
          <div className="min-w-0 flex-1">
            <h1 className="m-0 text-[24px] leading-tight font-normal tracking-[-0.03em] sm:text-[30px]">
              {brief.candidate.name}
            </h1>
            <p className="m-0 mt-1.5 flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-muted">
              <span className="flex items-center gap-1.5">
                <Icon name="roles" className="h-4 w-4" />
                {brief.role.url ? (
                  <Link href={brief.role.url}>{brief.role.title}</Link>
                ) : (
                  brief.role.title
                )}
              </span>
              <span className="flex items-center gap-1.5">
                <Icon name="doc" className="h-4 w-4" /> {brief.candidate.issueKey}
              </span>
            </p>
          </div>
        </div>
        <dl className="m-0 mt-6 grid w-full grid-cols-2 gap-x-6 gap-y-4 text-[13px] sm:w-auto sm:grid-cols-4 sm:gap-x-10">
          <div>
            <dt className="text-[12px] text-subtle">Role</dt>
            <dd className="m-0 mt-1 font-medium">{brief.role.title}</dd>
          </div>
          <div>
            <dt className="text-[12px] text-subtle">Hiring stage</dt>
            <dd className="m-0 mt-1 font-medium">{brief.stage}</dd>
          </div>
          <div>
            <dt className="text-[12px] text-subtle">Current step</dt>
            <dd className="m-0 mt-1 font-medium text-accent-strong">
              {step === "done" && brief.report.publishedUrl ? "Report published" : STEP_LABEL[step]}
            </dd>
          </div>
          <div>
            <dt className="text-[12px] text-subtle">Next interview</dt>
            <dd className="m-0 mt-1 font-medium">{nextInterview(brief)}</dd>
          </div>
        </dl>
        <div className="mt-4 flex flex-wrap gap-2">
          <MoveStage issueKey={issueKey} onMoved={reload} />
        </div>
        <div className="mt-6">
          <StageStepper step={step} published={!!brief.report.publishedUrl} onGo={go} />
        </div>
        <div className="mt-4">
          <NextStep
            step={step}
            brief={brief}
            hasCv={data.hasCv}
            issueKey={issueKey}
            tab={tab}
            onGo={go}
            reload={reload}
          />
        </div>
      </Panel>
      <Tabs
        value={tab}
        onChange={go}
        tabs={[
          {
            id: "profile",
            label: "Profile",
            content: <Profile brief={brief} />,
          },
          {
            id: "prepare",
            label: <>Prepare{mark(0)}</>,
            content: <Prep brief={brief} issueKey={issueKey} reload={reload} />,
          },
          {
            id: "interview",
            label: <>Interview{mark(1)}</>,
            content: (
              <Interview
                brief={brief}
                issueKey={issueKey}
                reload={reload}
                sampleTranscript={data.sampleTranscript}
                onSubmitted={submitted}
              />
            ),
          },
          {
            id: "review",
            label: <>Review{mark(3)}</>,
            content: (
              <Review
                brief={brief}
                issueKey={issueKey}
                onChanged={reload}
                onSettled={settled}
                onGo={go}
              />
            ),
          },
          {
            id: "activity",
            label: "Notes & activity",
            content: <Activity issueKey={issueKey} onRemoved={onRemoved} />,
          },
        ]}
      />
      <Footnote>
        Ribby drafts; people decide. It never rejects, shortlists or ranks anyone.
      </Footnote>
    </div>
  );
}

// ── Stage, notes and activity: done in Ribby, kept on the Jira work item behind the scenes ──

type Stages = { current: string; transitions: { id: string; name: string; to: string }[] };

/** Move the candidate to another hiring stage. A person picks it; the note goes on the timeline. */
function MoveStage({ issueKey, onMoved }: { issueKey: string; onMoved: () => void }) {
  const [open, setOpen] = useState(false);
  const stages = useCall<Stages>("stages", open ? { issueKey } : null);
  const [to, setTo] = useState<string>();
  const [text, setText] = useState("");
  const move = useAction();
  if (!open)
    return (
      <Button small onClick={() => setOpen(true)}>
        Move stage
      </Button>
    );
  const options = stages.data?.transitions.filter((t) => t.to !== stages.data?.current) ?? [];
  return (
    <div className="grid w-full gap-3 rounded-2xl border border-line/70 bg-white p-4">
      <p className="m-0 text-[13px] font-medium">
        Move {stages.data ? `from ${stages.data.current}` : ""}
      </p>
      {stages.loading && !stages.data && <Loading label="Reading the stages…" />}
      {stages.error && <ErrorNotice error={stages.error} />}
      {stages.data && options.length === 0 && (
        <Muted>There's no other stage to move to from here.</Muted>
      )}
      {options.length > 0 && (
        <div role="radiogroup" aria-label="Move to" className="flex flex-wrap gap-2">
          {options.map((t) => (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={to === t.id}
              onClick={() => setTo(t.id)}
              className={cx(
                "rounded-full border px-3.5 py-1.5 text-[12.5px]",
                to === t.id
                  ? "border-ink bg-ink text-white"
                  : "border-line bg-white text-ink hover:bg-surface",
              )}
            >
              {t.to}
            </button>
          ))}
        </div>
      )}
      <div>
        <Label htmlFor="stage-note">Note (optional)</Label>
        <Input
          id="stage-note"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Why the move, for the timeline"
        />
      </div>
      {move.error && <ErrorNotice error={move.error} />}
      <div className="flex gap-2">
        <Button
          small
          variant="primary"
          disabled={!to}
          busy={move.busy}
          onClick={() =>
            move.run(async () => {
              await call("moveStage", { issueKey, transitionId: to, note: text || undefined });
              setOpen(false);
              setTo(undefined);
              setText("");
              onMoved();
            })
          }
        >
          {move.busy ? "Moving…" : "Move"}
        </Button>
        <Button small variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

type ActivityItem = { id: string; created: string; author: string; text: string };

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

function Activity({ issueKey, onRemoved }: { issueKey: string; onRemoved?: () => void }) {
  const feed = useCall<ActivityItem[]>("activity", { issueKey });
  const [items, setItems] = useState<ActivityItem[]>();
  const [text, setText] = useState("");
  const save = useAction();
  const list = items ?? feed.data ?? [];
  return (
    <>
      <Panel className="grid gap-4 p-5 sm:p-6">
        <PanelHeader
          title="Notes"
          subtitle="For the hiring team. Kept on the candidate's timeline"
        />
        <TextArea
          id="candidate-note"
          className="min-h-24"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Add a note about this candidate"
        />
        {save.error && <ErrorNotice error={save.error} />}
        <div>
          <Button
            small
            variant="primary"
            disabled={!text.trim()}
            busy={save.busy}
            onClick={() =>
              save.run(async () => {
                setItems(await call<ActivityItem[]>("addNote", { issueKey, text }));
                setText("");
              })
            }
          >
            {save.busy ? "Saving…" : "Add note"}
          </Button>
        </div>
      </Panel>
      <Panel className="grid gap-4 p-5 sm:p-6">
        <PanelHeader title="Timeline" subtitle="Notes, stage moves and Ribby's history" />
        {feed.loading && !feed.data ? (
          <Loading label="Loading the timeline…" />
        ) : feed.error ? (
          <ErrorNotice error={feed.error} />
        ) : list.length === 0 ? (
          <Placeholder>Nothing yet.</Placeholder>
        ) : (
          <ol className="m-0 grid list-none gap-4 p-0">
            {list.map((a) => (
              <li key={a.id} className="grid gap-1 border-l-2 border-line/70 pl-4">
                <span className="text-[12px] text-subtle">
                  {a.author} · {when(a.created)}
                </span>
                <span className="text-[13px] whitespace-pre-line">{a.text}</span>
              </li>
            ))}
          </ol>
        )}
      </Panel>
      {onRemoved && <RemoveCandidate issueKey={issueKey} onRemoved={onRemoved} />}
    </>
  );
}

function RemoveCandidate({ issueKey, onRemoved }: { issueKey: string; onRemoved: () => void }) {
  const [sure, setSure] = useState(false);
  const remove = useAction();
  return (
    <Panel className="grid gap-3 p-5 sm:p-6">
      <PanelHeader
        title="Remove candidate"
        subtitle="Deletes their CV analysis, plan, interviews, ratings and work item"
      />
      {remove.error && <ErrorNotice error={remove.error} />}
      <div className="flex gap-2">
        {sure ? (
          <>
            <Button
              small
              variant="primary"
              busy={remove.busy}
              onClick={() =>
                remove.run(async () => {
                  await call("removeCandidate", { issueKey });
                  onRemoved();
                })
              }
            >
              {remove.busy ? "Removing…" : "Remove for good"}
            </Button>
            <Button small variant="ghost" onClick={() => setSure(false)}>
              Keep them
            </Button>
          </>
        ) : (
          <Button small onClick={() => setSure(true)}>
            Remove candidate
          </Button>
        )}
      </div>
    </Panel>
  );
}

/** The work item points at a Confluence page that isn't a role yet: make it one right here. */
function MakeLinkedPageARole({
  issueKey,
  pageId,
  roles,
  onDone,
}: {
  issueKey: string;
  pageId: string;
  roles: RoleRef[];
  onDone: () => void;
}) {
  const { busy, error, run } = useAction();
  return (
    <div className="grid gap-4">
      <Panel className="grid gap-4 p-5 sm:p-6">
        <PanelHeader
          title="This candidate's role isn't set up yet"
          subtitle="The work item points at a Confluence page that isn't a Ribby role. Make it one here; no need to leave Jira."
          action={<Pill tone="amber">Role needed</Pill>}
        />
        {error && <ErrorNotice error={error} />}
        <div>
          <Button
            variant="primary"
            busy={busy}
            onClick={() =>
              run(async () => {
                await call("createRoleAndLink", { issueKey, pageId });
                onDone();
              })
            }
          >
            {busy ? "Creating the role…" : "Make it a Ribby role and prepare"}
          </Button>
        </div>
        <Disclosure label="Or choose a different role">
          <PickRole issueKey={issueKey} roles={roles} onDone={onDone} bare />
        </Disclosure>
      </Panel>
    </div>
  );
}
