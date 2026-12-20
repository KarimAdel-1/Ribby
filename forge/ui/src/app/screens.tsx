import { useEffect, useState } from "react";
import {
  Button,
  Empty,
  ErrorNotice,
  Footnote,
  Input,
  Label,
  Select,
  TextArea,
  Loading,
  Muted,
  Notice,
  Panel,
  PanelHeader,
  Pill,
  Placeholder,
  ScoreRing,
  cx,
  scoreTone,
} from "../kit";
import { Icon } from "../icons";
import { call, useAction, useCall } from "../lib/api";
import { A, useRoute } from "./route";
import { AskCopilot, GaugeCard, PipelineMix, ScheduleWidget } from "./widgets";
import {
  BigStat,
  COLUMNS,
  Columns,
  EmptyCell,
  Initials,
  PageIntro,
  Priority,
  RoundLink,
  STEP,
  StepPill,
  candidateHref,
  stepOfRow,
  when,
  type Row,
} from "./layout";
import type { WorkspaceData } from "../../../src/shared/types";

// ── Shared pieces ───────────────────────────────────────────────────────────────────────────

function Score({ score }: { score: Row["score"] }) {
  // The web app's ScoreChip: a draft score is never shown outside the reviewer's view.
  if (!score)
    return (
      <Pill tone="grey" dot={false}>
        Not scored
      </Pill>
    );
  if (score.draft)
    return (
      <Pill tone="violet" dot={false}>
        In review
      </Pill>
    );
  if (score.value === null)
    return (
      <Pill tone="grey" dot={false}>
        Insufficient evidence
      </Pill>
    );
  return <Pill tone={scoreTone(score.value)}>{Math.round(score.value)}</Pill>;
}

/** The Pipeline colours, one per step (Prepare … Done): Ribby's blues, light to deep as a hire moves on. */
const MIX_TONES = ["bg-[#cfe1fd]", "bg-[#8fb8f6]", "bg-[#4688ec]", "bg-[#1868db]", "bg-[#0b3a8c]"];

function useWorkspace() {
  return useCall<WorkspaceData>("workspace", {});
}

function Frame({
  children,
  loading,
  error,
  data,
}: {
  children: (d: WorkspaceData) => React.ReactNode;
  loading: boolean;
  error?: string;
  data?: WorkspaceData;
}) {
  if (loading && !data) return <Loading label="Loading Ribby…" />;
  if (error) return <ErrorNotice error={error} />;
  if (!data) return null;
  return <>{children(data)}</>;
}

// ── Dashboard ───────────────────────────────────────────────────────────────────────────────

export function Dashboard({ firstName }: { firstName?: string }) {
  const ws = useWorkspace();
  return (
    <Frame {...ws}>
      {(d) => {
        const awaiting = d.candidates.filter((c) =>
          ["review", "report"].includes(stepOfRow(c)),
        ).length;
        const todo = d.candidates
          .map((c) => ({ c, s: stepOfRow(c) }))
          .filter(({ s }) => s !== "done" && s !== "preparing" && s !== "drafting")
          .sort((a, b) => STEP[b.s].column - STEP[a.s].column)
          .slice(0, d.unlinked?.length ? 3 : 4);
        const approved = d.candidates.filter((c) => c.report === "approved").length;
        const count = (pageId: string | null, col: number) =>
          d.candidates.filter(
            (c) =>
              (pageId === null || c.rolePageId === pageId) && STEP[stepOfRow(c)].column === col,
          ).length;
        return (
          <Columns
            intro={
              <PageIntro
                title={firstName ? `Hi, ${firstName}!` : "Hi there!"}
                subtitle="Let's make hiring fair and fast today."
                stats={
                  <>
                    <BigStat value={d.roles.length} pad={2} label="Open roles" icon="roles" />
                    <BigStat value={d.candidates.length} label="Candidates" icon="candidates" />
                    <BigStat value={awaiting} pad={2} label="Awaiting review" icon="eye" />
                  </>
                }
              />
            }
            rail={
              <>
                {/* Phones: today first, then the to-do list, then Copilot (also in the tab bar). */}
                <Priority rank={3}>
                  <AskCopilot />
                </Priority>
                <Priority rank={1}>
                  <ScheduleWidget
                    kinds={["Scheduled", "Completed"]}
                    entries={d.interviews.map((i) => ({
                      id: i.id,
                      startsAt: i.startsAt,
                      kind: i.status === "scheduled" ? "Scheduled" : "Completed",
                      title: `Interview with ${i.name}`,
                      to: candidateHref(i, i.status === "scheduled" ? "interview" : "review"),
                    }))}
                  />
                </Priority>
              </>
            }
          >
            {d.roles.length === 0 ? (
              <GetStarted hasProject={Boolean(d.hiringProjectKey)} />
            ) : (
              <Panel className="p-5 sm:p-6">
                <PanelHeader
                  title="Hiring stages"
                  subtitle="Candidates per role and step"
                  action={<RoundLink to="/roles" label="All roles" />}
                />
                {/* Phones: one card per role with a five-step strip (as in the web app). */}
                <ul className="m-0 mt-4 grid list-none grid-cols-[minmax(0,1fr)] gap-2 p-0 md:hidden">
                  {d.roles.map((r) => (
                    <li key={r.pageId}>
                      <A
                        to={`/roles/${r.pageId}`}
                        className="block rounded-[18px] bg-surface/80 p-3.5 text-ink no-underline transition-colors active:bg-surface"
                      >
                        <span className="flex items-start justify-between gap-3">
                          <span className="min-w-0">
                            <span className="block truncate text-[14px] font-medium">
                              {r.title}
                            </span>
                            <span className="mt-0.5 block text-[11.5px] text-subtle">
                              {r.candidates} candidate{r.candidates === 1 ? "" : "s"}
                            </span>
                          </span>
                          <Icon
                            name="arrowUpRight"
                            className="mt-0.5 h-4 w-4 shrink-0 text-subtle"
                          />
                        </span>
                        <span className="mt-3 grid grid-cols-5 gap-1.5">
                          {COLUMNS.map((label, col) => {
                            const n = count(r.pageId, col);
                            return (
                              <span
                                key={label}
                                className={cx(
                                  "min-w-0 rounded-xl px-1 py-2 text-center",
                                  n ? "bg-white" : "bg-white/50",
                                )}
                              >
                                <span
                                  className={cx(
                                    "block text-[15px] leading-none tabular-nums",
                                    n ? "font-medium text-ink" : "text-subtle",
                                  )}
                                >
                                  {n || "–"}
                                </span>
                                <span className="mt-1.5 block truncate text-[10px] text-subtle">
                                  {label}
                                </span>
                              </span>
                            );
                          })}
                        </span>
                      </A>
                    </li>
                  ))}
                </ul>
                {/* Tablets up: the table. Columns shrink with the page instead of scrolling. */}
                <div className="-mx-2 mt-5 hidden overflow-x-auto px-2 md:block">
                  <div className="min-w-[560px] rounded-[20px] bg-white/70 p-3">
                    <div className="grid grid-cols-[minmax(0,1.6fr)_repeat(5,minmax(0,1fr))] gap-2 px-3 pt-1 pb-3 text-[12.5px] text-subtle">
                      <span>Role</span>
                      {COLUMNS.map((c) => (
                        <span key={c} className="truncate">
                          {c}
                        </span>
                      ))}
                    </div>
                    <ul className="m-0 list-none p-0">
                      {d.roles.map((r) => (
                        <li
                          key={r.pageId}
                          className="grid grid-cols-[minmax(0,1.6fr)_repeat(5,minmax(0,1fr))] items-center gap-2 rounded-2xl px-3 py-2.5 transition-colors hover:bg-white"
                        >
                          <A to={`/roles/${r.pageId}`} className="min-w-0 text-ink no-underline">
                            <p
                              className="m-0 line-clamp-2 text-[14px] leading-snug font-medium"
                              title={r.title}
                            >
                              {r.title}
                            </p>
                            <p className="m-0 mt-0.5 text-[11.5px] text-subtle">
                              {r.candidates} candidate{r.candidates === 1 ? "" : "s"}
                            </p>
                          </A>
                          {COLUMNS.map((label, col) => {
                            const n = count(r.pageId, col);
                            return n ? (
                              <A
                                key={label}
                                to={`/roles/${r.pageId}`}
                                className="flex h-9 w-full max-w-[86px] items-center justify-between rounded-full border border-line/60 bg-white pr-2 pl-3 text-[13px] text-ink tabular-nums no-underline hover:border-line-strong"
                              >
                                {String(n).padStart(2, "0")}
                                <Icon
                                  name="chevronDown"
                                  className="h-3.5 w-3.5 shrink-0 -rotate-90 text-subtle"
                                />
                              </A>
                            ) : (
                              <EmptyCell key={label} />
                            );
                          })}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </Panel>
            )}

            <div className="contents md:grid md:grid-cols-2 md:gap-4 xl:grid-cols-3">
              <PipelineMix
                title="Pipeline"
                items={COLUMNS.map((label, col) => ({
                  label,
                  value: count(null, col),
                  tone: MIX_TONES[col]!,
                }))}
              />
              <Panel className="-order-4 p-5 md:order-last md:col-span-2 xl:order-none xl:col-span-1">
                <PanelHeader
                  title="Needs your attention"
                  subtitle="Drafts wait for a person to confirm"
                  action={<RoundLink to="/candidates" label="All candidates" />}
                />
                {todo.length === 0 && !d.unlinked?.length ? (
                  <p className="m-0 mt-4 text-[13px] text-subtle">
                    Nothing waiting on you. Add a candidate to start.
                  </p>
                ) : null}
                <ul className="m-0 mt-4 grid list-none grid-cols-[minmax(0,1fr)] gap-1 p-0">
                  {d.unlinked?.slice(0, 1).map((u) => (
                    <li key={u.issueKey}>
                      <A
                        to={candidateHref(u)}
                        className="group flex items-center gap-3 rounded-2xl px-2 py-2.5 text-ink no-underline hover:bg-surface"
                      >
                        <Initials name={u.name} />
                        <span className="min-w-0 flex-1">
                          <span className="block text-[13px] font-medium">Choose the role</span>
                          <span className="block truncate text-[11.5px] text-subtle">
                            {u.name} · {u.issueKey}
                          </span>
                        </span>
                        <span className="flex h-8 w-8 items-center justify-center rounded-full border border-line/70 bg-white text-muted group-hover:text-ink">
                          <Icon name="roles" className="h-3.5 w-3.5" />
                        </span>
                      </A>
                    </li>
                  ))}
                  {todo.map(({ c, s }) => (
                    <li key={c.issueKey}>
                      <A
                        to={candidateHref(c, STEP[s].tab)}
                        className="group flex items-center gap-3 rounded-2xl px-2 py-2.5 text-ink no-underline hover:bg-surface"
                      >
                        <Initials name={c.name} />
                        <span className="min-w-0 flex-1">
                          <span className="block text-[13px] font-medium">{STEP[s].todo}</span>
                          <span className="block truncate text-[11.5px] text-subtle">
                            {c.name} · {c.roleTitle}
                          </span>
                        </span>
                        <span className="flex h-8 w-8 items-center justify-center rounded-full border border-line/70 bg-white text-muted group-hover:text-ink">
                          <Icon
                            name={s === "interview" ? "mic" : s === "prepare" ? "doc" : "reports"}
                            className="h-3.5 w-3.5"
                          />
                        </span>
                      </A>
                    </li>
                  ))}
                </ul>
              </Panel>
              <GaugeCard
                title="Reports approved"
                subtitle="Approved out of all candidates"
                value={d.candidates.length ? Math.round((approved / d.candidates.length) * 100) : 0}
                label="% approved"
                to="/reports"
              />
            </div>
            <Footnote>
              Ribby never rejects, shortlists or ranks anyone. Every rating is confirmed by a
              person.
            </Footnote>
          </Columns>
        );
      }}
    </Frame>
  );
}

function GetStarted({ hasProject }: { hasProject: boolean }) {
  return (
    <Panel className="grid gap-5 p-6">
      <PanelHeader
        title="Get started in three steps"
        subtitle="Everything stays in your Jira and Confluence."
      />
      <ol className="m-0 grid list-none gap-3 p-0">
        {[
          {
            n: 1,
            t: "Add a role",
            d: "Pick the job description page in Confluence. It becomes the rubric.",
            to: "/roles/new",
            cta: "Add role",
          },
          {
            n: 2,
            t: "Add a candidate",
            d: hasProject
              ? "Their name and CV. Ribby creates the Jira work item and prepares the interview."
              : "Choose the Jira project for candidates in settings first.",
            to: "/candidates/new",
            cta: "Add candidate",
          },
          {
            n: 3,
            t: "Interview and review",
            d: "Run it live in Ribby desktop or add a transcript. Confirm the drafted ratings, approve the report.",
            to: "/interviews",
            cta: "Interviews",
          },
        ].map((s) => (
          <li
            key={s.n}
            className="flex flex-wrap items-center gap-4 rounded-2xl bg-surface px-4 py-3.5"
          >
            <span className="grid size-8 place-items-center rounded-full bg-ink text-[13px] text-white">
              {s.n}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[14px] font-medium">{s.t}</span>
              <span className="block text-[12.5px] text-muted">{s.d}</span>
            </span>
            <A
              to={s.to}
              className="rounded-full border border-line bg-white px-4 py-2 text-[13px] font-medium text-ink no-underline hover:bg-surface"
            >
              {s.cta}
            </A>
          </li>
        ))}
      </ol>
    </Panel>
  );
}

// ── Candidates ──────────────────────────────────────────────────────────────────────────────

export function Candidates() {
  const ws = useWorkspace();
  const [q, setQ] = useState("");
  const [col, setCol] = useState<number | null>(null);
  const [view, setView] = useState<"list" | "board">("list");
  return (
    <Frame {...ws}>
      {(d) => {
        const match = (c: Row) =>
          !q || `${c.name} ${c.issueKey} ${c.roleTitle}`.toLowerCase().includes(q.toLowerCase());
        const rows = d.candidates.filter(
          (c) => match(c) && (col === null || STEP[stepOfRow(c)].column === col),
        );
        const inReview = d.candidates.filter((c) =>
          ["review", "report", "drafting"].includes(stepOfRow(c)),
        ).length;
        const ready = d.candidates.filter((c) => stepOfRow(c) === "interview").length;
        const count = (n: number) =>
          d.candidates.filter((c) => STEP[stepOfRow(c)].column === n).length;
        return (
          <Columns
            rail={
              <>
                <AskCopilot compact className="hidden lg:flex" />
                <PipelineMix
                  title="By step"
                  items={COLUMNS.map((label, n) => ({
                    label,
                    value: count(n),
                    tone: MIX_TONES[n]!,
                  }))}
                />
              </>
            }
          >
            <PageIntro
              title="Candidates"
              subtitle="Great talent awaits. Let's hire with evidence."
              stats={
                <>
                  <BigStat value={d.candidates.length} label="In the pipeline" icon="candidates" />
                  <BigStat value={ready} pad={2} label="Ready to interview" icon="mic" />
                  <BigStat value={inReview} pad={2} label="In review" icon="eye" />
                </>
              }
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <nav aria-label="View" className="inline-flex rounded-full bg-white/70 p-1">
                {(
                  [
                    ["list", "List", "menu"],
                    ["board", "Board", "layers"],
                  ] as const
                ).map(([id, label, icon]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={view === id}
                    onClick={() => setView(id)}
                    className={cx(
                      "inline-flex cursor-pointer items-center gap-1.5 rounded-full border-0 px-3.5 py-1.5 text-[13px] transition-colors",
                      view === id
                        ? "bg-ink text-white"
                        : "bg-transparent text-muted hover:text-ink",
                    )}
                  >
                    <Icon name={icon} className="h-3.5 w-3.5" />
                    {label}
                  </button>
                ))}
              </nav>
              <A
                to="/candidates/new"
                className="flex h-10 items-center rounded-full bg-ink px-4 text-[13px] font-medium text-white no-underline hover:bg-[#26262c]"
              >
                Add candidate
              </A>
            </div>

            {view === "board" ? (
              <div className="-mx-1 overflow-x-auto px-1 pb-1">
                {/* Five columns that share the width; each keeps at least 190px and the board scrolls
                    sideways below that (phones, narrow Jira panels). */}
                <div className="grid grid-cols-[repeat(5,minmax(190px,1fr))] gap-3">
                  {COLUMNS.map((label, n) => {
                    const cards = d.candidates.filter(
                      (c) => match(c) && STEP[stepOfRow(c)].column === n,
                    );
                    return (
                      <section
                        key={label}
                        className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-2 rounded-[22px] bg-ink/[0.03] p-2.5"
                      >
                        <header className="flex items-center justify-between px-1.5 pt-1 pb-1 text-[13px]">
                          <span className="flex items-center gap-2 font-medium">
                            <span className={cx("h-2 w-2 rounded-full", MIX_TONES[n])} />
                            {label}
                          </span>
                          <span className="text-subtle tabular-nums">{cards.length}</span>
                        </header>
                        {cards.map((c) => (
                          <A
                            key={c.issueKey}
                            to={candidateHref(c, STEP[stepOfRow(c)].tab)}
                            className="grid min-w-0 gap-2.5 rounded-[18px] bg-white p-3 text-ink no-underline transition-colors hover:ring-1 hover:ring-line"
                          >
                            <span className="flex min-w-0 items-start gap-2.5">
                              <Initials name={c.name} size={30} />
                              <span className="min-w-0 flex-1">
                                <span
                                  className="line-clamp-2 block text-[13px] leading-snug font-medium"
                                  title={c.name}
                                >
                                  {c.name}
                                </span>
                                <span className="mt-0.5 line-clamp-2 block text-[11px] leading-snug text-subtle">
                                  {c.roleTitle}
                                </span>
                              </span>
                            </span>
                            <span className="flex flex-wrap items-center gap-1.5">
                              <StepPill c={c} />
                            </span>
                          </A>
                        ))}
                        {cards.length === 0 ? (
                          <span className="block rounded-[18px] border border-dashed border-line/80 px-3 py-4 text-center text-[11.5px] text-subtle">
                            Nobody here
                          </span>
                        ) : null}
                      </section>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="rounded-[24px] border border-white/90 bg-white/55 p-3 backdrop-blur-xl sm:p-4">
                <div className="flex flex-wrap items-center justify-between gap-3 px-1 pb-3">
                  <div
                    role="tablist"
                    aria-label="Step"
                    className="-mx-1 flex w-[calc(100%+0.5rem)] gap-1.5 overflow-x-auto px-1 [scrollbar-width:none] sm:mx-0 sm:w-auto sm:flex-wrap sm:px-0"
                  >
                    {[null, ...COLUMNS.map((_, n) => n)].map((n) => {
                      const on = col === n;
                      return (
                        <button
                          key={n ?? "all"}
                          type="button"
                          role="tab"
                          aria-selected={on}
                          onClick={() => setCol(n)}
                          className={cx(
                            "h-10 shrink-0 cursor-pointer rounded-full border-0 px-4 text-[13px] transition-colors",
                            on ? "bg-ink text-white" : "bg-white/80 text-muted hover:text-ink",
                          )}
                        >
                          {n === null ? "All" : COLUMNS[n]}
                        </button>
                      );
                    })}
                  </div>
                  <label className="flex h-10 w-full items-center gap-2 rounded-full bg-white px-4 sm:w-60">
                    <Icon name="search" className="h-4 w-4 text-subtle" />
                    <span className="sr-only">Search candidates</span>
                    <input
                      value={q}
                      onChange={(e) => setQ(e.target.value)}
                      placeholder="Search by name or role"
                      className="min-w-0 flex-1 border-0 bg-transparent text-[16px] outline-none placeholder:text-subtle sm:text-[13px]"
                    />
                  </label>
                </div>
                {rows.length === 0 ? (
                  <p className="m-0 px-2 py-8 text-center text-[13px] text-subtle">
                    {d.candidates.length
                      ? "No candidates match."
                      : "No candidates yet. Add one with their CV and Ribby prepares the interview."}
                  </p>
                ) : (
                  <>
                    {/* Phones: one card per candidate (as in the web app). */}
                    <ul className="m-0 grid list-none grid-cols-[minmax(0,1fr)] gap-2 p-0 md:hidden">
                      {rows.map((c) => (
                        <li key={c.issueId}>
                          <A
                            to={candidateHref(c, STEP[stepOfRow(c)].tab)}
                            className="flex w-full items-center gap-3 rounded-[18px] bg-white/80 p-3 text-ink no-underline active:bg-white"
                          >
                            <Initials name={c.name} size={42} />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[14px] font-medium">
                                {c.name}
                              </span>
                              <span className="block truncate text-[12px] text-subtle">
                                {c.roleTitle || c.issueKey}
                              </span>
                              <span className="mt-2 flex flex-wrap gap-1.5">
                                <StepPill c={c} />
                                <Score score={c.score} />
                              </span>
                            </span>
                            <Icon
                              name="chevronDown"
                              className="h-4 w-4 shrink-0 -rotate-90 text-subtle"
                            />
                          </A>
                        </li>
                      ))}
                    </ul>
                    <div className="hidden overflow-x-auto rounded-[20px] bg-white/80 md:block">
                      <table className="w-full min-w-[600px] border-collapse text-left text-[13.5px]">
                        <thead className="text-[12.5px] text-subtle">
                          <tr className="border-b border-line">
                            <th className="py-3.5 ps-5 text-start font-normal">Name</th>
                            <th className="py-3.5 text-start font-normal">Score</th>
                            <th className="py-3.5 text-start font-normal">Role</th>
                            <th className="py-3.5 text-start font-normal">Step</th>
                            <th className="hidden py-3.5 text-start font-normal xl:table-cell">
                              Updated
                            </th>
                            <th className="py-3.5 pe-5 text-end font-normal">Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {rows.map((c) => (
                            <tr
                              key={c.issueId}
                              className="border-b border-line/60 transition-colors last:border-0 hover:bg-white"
                            >
                              <td className="py-3 ps-5">
                                <A
                                  to={candidateHref(c)}
                                  className="flex items-center gap-3 text-ink no-underline"
                                >
                                  <Initials name={c.name} size={36} />
                                  <span className="min-w-0">
                                    <span className="block truncate font-medium">{c.name}</span>
                                    <span className="block truncate text-[11.5px] text-subtle">
                                      {c.issueKey}
                                      {c.hasCv ? "" : " · no CV"}
                                    </span>
                                  </span>
                                </A>
                              </td>
                              <td className="py-3">
                                <Score score={c.score} />
                              </td>
                              <td className="max-w-[220px] py-3 pe-3">
                                <span className="line-clamp-2">{c.roleTitle || "—"}</span>
                              </td>
                              <td className="py-3">
                                <StepPill c={c} />
                              </td>
                              <td className="hidden py-3 text-muted xl:table-cell">
                                {c.updatedAt
                                  ? new Date(c.updatedAt).toLocaleDateString(undefined, {
                                      month: "short",
                                      day: "numeric",
                                      year: "numeric",
                                    })
                                  : "—"}
                              </td>
                              <td className="py-3 pe-5">
                                <div className="flex justify-end gap-1 text-muted">
                                  <A
                                    to={candidateHref(c, STEP[stepOfRow(c)].tab)}
                                    title={`Open ${c.name}`}
                                    className="flex h-8 w-8 items-center justify-center rounded-full text-muted hover:bg-white hover:text-ink"
                                  >
                                    <Icon name="doc" className="h-4 w-4" />
                                    <span className="sr-only">Open {c.name}</span>
                                  </A>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
                <div className="flex flex-wrap items-center justify-between gap-3 px-2 pt-4 text-[12.5px] text-subtle">
                  <span>
                    {rows.length} of {d.candidates.length} · listed by most recent activity, never
                    ranked
                  </span>
                </div>
              </div>
            )}
            {d.unlinked && d.unlinked.length > 0 && (
              <Notice
                title={`${d.unlinked.length} work item${d.unlinked.length === 1 ? "" : "s"} in ${(d.hiringProjectKeys?.length ? d.hiringProjectKeys : [d.hiringProjectKey]).join(", ")} without a role`}
              >
                <span className="flex flex-wrap gap-2">
                  {d.unlinked.slice(0, 8).map((u) => (
                    <A
                      key={u.issueKey}
                      to={candidateHref(u)}
                      className="font-medium text-accent-strong"
                    >
                      {u.issueKey} {u.name}
                    </A>
                  ))}
                </span>
              </Notice>
            )}
          </Columns>
        );
      }}
    </Frame>
  );
}

// ── Roles ───────────────────────────────────────────────────────────────────────────────────

const RUBRIC: Record<string, { label: string; tone: "green" | "amber" | "blue" | "grey" }> = {
  published: { label: "Rubric published", tone: "green" },
  draft: { label: "Rubric draft", tone: "amber" },
  drafting: { label: "Drafting rubric", tone: "blue" },
  none: { label: "No rubric", tone: "grey" },
};

const LEGEND_TONES = ["bg-accent", "bg-aurora-700", "bg-ink/15"];

export function Roles() {
  const ws = useWorkspace();
  const [tab, setTab] = useState<"all" | "published" | "draft">("all");
  const [q, setQ] = useState("");
  return (
    <Frame {...ws}>
      {(d) => {
        const total = d.candidates.length;
        const past = d.candidates.filter((c) => STEP[stepOfRow(c)].column >= 1).length;
        const interviewing = d.candidates.filter((c) => STEP[stepOfRow(c)].column === 1).length;
        const approved = d.candidates.filter((c) => c.report === "approved").length;
        const top = [...d.roles]
          .sort((a, b) => b.candidates - a.candidates)
          .filter((r) => r.candidates > 0)
          .slice(0, 3);
        const shown = d.roles.filter(
          (r) =>
            (tab === "all" ||
              (tab === "published" ? r.rubric === "published" : r.rubric !== "published")) &&
            (!q || r.title.toLowerCase().includes(q.toLowerCase())),
        );
        return (
          <Columns
            rail={
              <>
                <AskCopilot compact className="hidden lg:flex" />
                <GaugeCard
                  title="Hiring insights"
                  subtitle="All roles"
                  value={total ? Math.round((past / total) * 100) : 0}
                  label="% past the first step"
                  legend={top.map((r, i) => ({
                    label: r.title,
                    value: `${Math.round((r.candidates / Math.max(1, total)) * 100)}%`,
                    tone: LEGEND_TONES[i]!,
                  }))}
                />
              </>
            }
          >
            <PageIntro
              crumbs={[{ label: "Dashboard", to: "/" }, { label: "Roles" }]}
              title="Active roles"
              stats={
                <>
                  <BigStat value={total} label="Candidates" icon="doc" />
                  <BigStat value={interviewing} label="Interviewing" icon="candidates" />
                  <BigStat value={approved} pad={2} label="Reports approved" icon="check" />
                </>
              }
            />
            {d.roles.length > 0 ? (
              <div className="flex justify-end">
                <A
                  to="/roles/new"
                  className="flex h-10 items-center rounded-full bg-ink px-4 text-[13px] font-medium text-white no-underline hover:bg-[#26262c]"
                >
                  New role
                </A>
              </div>
            ) : null}
            {d.roles.length === 0 ? (
              <Empty title="No roles yet">
                Write the job and Ribby drafts its rubric.
                <A
                  to="/roles/new"
                  className="mx-auto mt-4 flex h-10 w-fit items-center rounded-full bg-ink px-4 text-[13px] font-medium text-white no-underline"
                >
                  New role
                </A>
              </Empty>
            ) : (
              <div className="grid gap-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="-mx-1 flex w-[calc(100%+0.5rem)] gap-1.5 overflow-x-auto px-1 [scrollbar-width:none] sm:mx-0 sm:w-auto sm:flex-wrap sm:px-0">
                    {(
                      [
                        ["all", "All"],
                        ["published", "Rubric published"],
                        ["draft", "Draft"],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        aria-pressed={tab === id}
                        onClick={() => setTab(id)}
                        className={cx(
                          "h-10 shrink-0 cursor-pointer rounded-full border-0 px-4 text-[13px] transition-colors",
                          tab === id
                            ? "bg-ink text-white"
                            : "bg-white/70 text-muted hover:text-ink",
                        )}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <label className="flex h-10 w-full items-center gap-2 rounded-full bg-white/80 px-4 sm:w-60">
                    <Icon name="search" className="h-4 w-4 text-subtle" />
                    <span className="sr-only">Search roles</span>
                    <input
                      value={q}
                      onChange={(e) => setQ(e.target.value)}
                      placeholder="Search by job title"
                      className="min-w-0 flex-1 border-0 bg-transparent text-[16px] outline-none placeholder:text-subtle sm:text-[13px]"
                    />
                  </label>
                </div>
                <ul className="m-0 grid list-none grid-cols-[minmax(0,1fr)] gap-3 p-0 sm:grid-cols-2 2xl:grid-cols-3">
                  {shown.map((r) => {
                    const cs = d.candidates.filter((c) => c.rolePageId === r.pageId);
                    const steps = COLUMNS.map((label, col) => ({
                      label,
                      n: cs.filter((c) => STEP[stepOfRow(c)].column === col).length,
                    })).filter((s) => s.n > 0);
                    const rubric = RUBRIC[r.rubric] ?? { label: r.rubric, tone: "grey" as const };
                    return (
                      <li
                        key={r.pageId}
                        className="group relative h-full rounded-[22px] border border-white/90 bg-white/70 p-5 backdrop-blur-xl transition-colors hover:bg-white"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <h3 className="m-0 text-[17px] font-medium tracking-[-0.01em]">
                            <A
                              to={`/roles/${r.pageId}`}
                              className="text-ink no-underline after:absolute after:inset-0 after:rounded-[22px]"
                            >
                              {r.title}
                            </A>
                          </h3>
                          {r.rubric !== "published" ? (
                            <Pill tone={rubric.tone} dot={false}>
                              {rubric.label}
                            </Pill>
                          ) : null}
                        </div>
                        <div className="mt-3 flex min-h-[26px] flex-wrap gap-1.5">
                          {steps.length ? (
                            steps.map((s) => (
                              <span
                                key={s.label}
                                className="inline-flex items-center rounded-full border border-line/70 bg-white/80 px-2.5 py-1 text-[11px] whitespace-nowrap text-muted"
                              >
                                {s.label} · {s.n}
                              </span>
                            ))
                          ) : (
                            <span className="inline-flex items-center rounded-full border border-line/70 bg-white/80 px-2.5 py-1 text-[11px] text-muted">
                              No candidates yet
                            </span>
                          )}
                        </div>
                        <div className="mt-8 flex items-end justify-between gap-3">
                          <div className="min-w-0">
                            <p className="m-0 text-[11.5px] text-subtle">
                              Confluence job description
                            </p>
                            <p className="m-0 mt-0.5 truncate text-[15px] font-medium">
                              {rubric.label}
                            </p>
                          </div>
                          <A
                            to={`/roles/${r.pageId}`}
                            className="relative z-10 flex h-10 items-center gap-2 rounded-full border border-line/60 bg-white px-3.5 text-[13px] text-ink tabular-nums no-underline transition-colors hover:border-line-strong"
                          >
                            <Icon name="candidates" className="h-4 w-4 text-muted" />
                            {cs.length}
                            <span className="sr-only">Candidates for {r.title}</span>
                          </A>
                        </div>
                      </li>
                    );
                  })}
                </ul>
                {shown.length === 0 ? (
                  <p className="m-0 py-6 text-center text-[13px] text-subtle">No roles match.</p>
                ) : null}
              </div>
            )}
          </Columns>
        );
      }}
    </Frame>
  );
}

type RolePage = {
  pageId: string;
  title: string;
  spaceKey?: string;
  spaceName?: string;
  isRole: boolean;
};

type Project = { key: string; name: string };
type Space = { key: string; name: string };
type Req = { text: string; priority: "must" | "nice" };

/**
 * Add a role, as in the Ribby web app: write the job (title, description, requirements) and Ribby
 * keeps it as a Confluence page and drafts the rubric. A job description already in Confluence can
 * be picked instead.
 */
export function NewRole() {
  const [mode, setMode] = useState<"write" | "page">("write");
  return (
    <div className="mx-auto grid max-w-3xl gap-4">
      <PageIntro
        title="Add a role"
        subtitle="Write the job. Ribby keeps it in Confluence and drafts the rubric from it."
        crumbs={[{ label: "Roles", to: "/roles" }, { label: "Add role" }]}
      />
      <div role="tablist" className="flex w-fit gap-1 rounded-full bg-ink/[0.04] p-1">
        {(
          [
            ["write", "Write a new job"],
            ["page", "Use an existing page"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={mode === id}
            onClick={() => setMode(id)}
            className={cx(
              "cursor-pointer rounded-full border-0 px-4 py-2 text-[13px] font-medium transition-colors",
              mode === id
                ? "bg-white text-ink shadow-sm"
                : "bg-transparent text-muted hover:text-ink",
            )}
          >
            {label}
          </button>
        ))}
      </div>
      {mode === "write" ? <WriteJob /> : <ExistingPage />}
    </div>
  );
}

function WriteJob() {
  const { go } = useRoute();
  const spaces = useCall<Space[]>("spaces", {});
  const projects = useCall<Project[]>("projects", {});
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [reqs, setReqs] = useState<Req[]>([]);
  const [draft, setDraft] = useState("");
  const [priority, setPriority] = useState<Req["priority"]>("must");
  const [team, setTeam] = useState("");
  const [space, setSpace] = useState("");
  const [details, setDetails] = useState({
    seniority: "",
    location: "",
    employment: "",
    salary: "",
  });
  const { busy, error, run } = useAction();
  const spaceKey = space || spaces.data?.[0]?.key || "";
  const add = () => {
    const text = draft.trim();
    if (text.length < 3) return;
    setReqs((r) => [...r, { text, priority }].slice(0, 12));
    setDraft("");
  };
  const ready = title.trim().length > 1 && reqs.length > 0 && !!spaceKey;
  return (
    <Panel className="grid gap-5 p-5 sm:p-6">
      <div>
        <Label htmlFor="job-title">Job title</Label>
        <Input
          id="job-title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Senior Software Engineer"
        />
      </div>
      <div>
        <Label htmlFor="job-description">Job description</Label>
        <TextArea
          id="job-description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="What the person will do, the team they join, what success looks like…"
          rows={5}
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="job-requirement">Requirements</Label>
        {reqs.length > 0 && (
          <ul className="m-0 grid list-none gap-1.5 p-0">
            {reqs.map((r, i) => (
              <li
                key={i}
                className="flex items-center gap-3 rounded-2xl border border-line/70 bg-white px-3 py-2 text-[13px]"
              >
                <button
                  type="button"
                  title="Switch must-have / nice-to-have"
                  onClick={() =>
                    setReqs((all) =>
                      all.map((x, j) =>
                        j === i ? { ...x, priority: x.priority === "must" ? "nice" : "must" } : x,
                      ),
                    )
                  }
                  className={cx(
                    "shrink-0 cursor-pointer rounded-full border-0 px-2.5 py-1 text-[11.5px] font-medium",
                    r.priority === "must" ? "bg-ink text-white" : "bg-accent-soft text-accent",
                  )}
                >
                  {r.priority === "must" ? "Must" : "Nice"}
                </button>
                <span className="min-w-0 flex-1">{r.text}</span>
                <button
                  type="button"
                  aria-label={`Remove ${r.text}`}
                  onClick={() => setReqs((all) => all.filter((_, j) => j !== i))}
                  className="cursor-pointer border-0 bg-transparent text-subtle hover:text-ink"
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-0 flex-1">
            <Input
              id="job-requirement"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  add();
                }
              }}
              placeholder="e.g. PostgreSQL in production"
            />
          </div>
          <div className="flex gap-1 rounded-full bg-ink/[0.04] p-1">
            {(["must", "nice"] as const).map((p) => (
              <button
                key={p}
                type="button"
                aria-pressed={priority === p}
                onClick={() => setPriority(p)}
                className={cx(
                  "cursor-pointer rounded-full border-0 px-3 py-1.5 text-[12px] font-medium",
                  priority === p ? "bg-white text-ink shadow-sm" : "bg-transparent text-muted",
                )}
              >
                {p === "must" ? "Must-have" : "Nice-to-have"}
              </button>
            ))}
          </div>
          <Button small onClick={add} disabled={draft.trim().length < 3}>
            Add
          </Button>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="job-team">The team's Jira project</Label>
          <Select
            id="job-team"
            placeholder="Optional: grounds the questions"
            value={team}
            onChange={setTeam}
            options={(projects.data ?? []).map((p) => ({
              label: `${p.name} (${p.key})`,
              value: p.key,
            }))}
          />
        </div>
        <div>
          <Label htmlFor="job-space">Keep the job page in</Label>
          <Select
            id="job-space"
            placeholder="Confluence space"
            value={spaceKey}
            onChange={setSpace}
            options={(spaces.data ?? []).map((s) => ({ label: s.name, value: s.key }))}
          />
        </div>
      </div>
      <details className="group rounded-2xl border border-line bg-white/60">
        <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-[13px] font-medium">
          More details
          <span className="font-normal text-subtle">
            Seniority, location, employment, salary (optional)
          </span>
        </summary>
        <div className="grid gap-4 border-t border-line px-4 py-4 sm:grid-cols-2">
          {(
            [
              ["seniority", "Seniority", "Senior"],
              ["location", "Work location", "Hybrid"],
              ["employment", "Employment type", "Full time"],
              ["salary", "Salary range", "€60k – €75k"],
            ] as const
          ).map(([k, label, ph]) => (
            <div key={k}>
              <Label htmlFor={`job-${k}`}>{label}</Label>
              <Input
                id={`job-${k}`}
                value={details[k]}
                placeholder={ph}
                onChange={(e) => setDetails((d) => ({ ...d, [k]: e.target.value }))}
              />
            </div>
          ))}
        </div>
      </details>
      {(error || spaces.error) && <ErrorNotice error={error ?? spaces.error ?? ""} />}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Muted className="text-subtle">
          Ribby writes the job page in Confluence and drafts the rubric with Forge LLMs.
        </Muted>
        <Button
          variant="primary"
          disabled={!ready}
          busy={busy}
          onClick={() =>
            run(async () => {
              const res = await call<{ pageId: string }>("writeRole", {
                title,
                description,
                requirements: reqs,
                details,
                spaceKey,
                teamProjectKey: team || undefined,
              });
              go(`/roles/${res.pageId}`);
            })
          }
        >
          {busy ? "Creating the role…" : "Create role"}
        </Button>
      </div>
    </Panel>
  );
}

function ExistingPage() {
  const { go } = useRoute();
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setQuery(text), 350);
    return () => clearTimeout(t);
  }, [text]);
  const pages = useCall<RolePage[]>("rolePages", { query });
  const { busy, error, run } = useAction();
  const [chosen, setChosen] = useState<string>();
  return (
    <>
      <Panel className="grid gap-4 p-5 sm:p-6">
        <div className="relative">
          <Icon
            name="search"
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-subtle"
          />
          <Input
            aria-label="Search Confluence pages"
            placeholder="Search Confluence pages by title"
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="pl-9"
          />
        </div>
        {pages.error && <ErrorNotice error={pages.error} />}
        {pages.loading && !pages.data ? (
          <Loading label="Looking in Confluence…" />
        ) : pages.data?.length === 0 ? (
          <Muted>No pages match. Try another word from the job description's title.</Muted>
        ) : (
          <ul className="m-0 grid list-none grid-cols-[minmax(0,1fr)] gap-2 p-0">
            {pages.data?.map((p) => (
              <li
                key={p.pageId}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line/70 px-4 py-3"
              >
                <span className="grid min-w-0">
                  <span className="truncate text-[13.5px] font-medium">{p.title}</span>
                  <span className="text-[11.5px] text-subtle">
                    {p.spaceName ?? p.spaceKey ?? "Confluence"}
                    {p.isRole ? " · already a role" : ""}
                  </span>
                </span>
                {p.isRole ? (
                  <A
                    to={`/roles/${p.pageId}`}
                    className="rounded-full border border-line bg-white px-3.5 py-2 text-[12.5px] font-medium text-ink no-underline"
                  >
                    Open
                  </A>
                ) : (
                  <Button
                    small
                    variant="primary"
                    disabled={busy}
                    busy={busy && chosen === p.pageId}
                    onClick={() =>
                      run(async () => {
                        setChosen(p.pageId);
                        await call("createRole", { pageId: p.pageId, spaceKey: p.spaceKey });
                        go(`/roles/${p.pageId}`);
                      })
                    }
                  >
                    {busy && chosen === p.pageId ? "Creating role…" : "Use as role"}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        {error && <ErrorNotice error={error} />}
      </Panel>
    </>
  );
}

// ── Interviews ──────────────────────────────────────────────────────────────────────────────

type BoardTab = "upcoming" | "review" | "done";
type BoardRow = {
  id: string;
  issueKey: string;
  name: string;
  roleTitle: string;
  startsAt?: string;
  minutes?: number;
  c?: Row;
};

const dayLabel = (iso?: string) => {
  if (!iso) return "Ready, not scheduled";
  const d = new Date(iso);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diff = Math.round((new Date(d).setHours(0, 0, 0, 0) - today.getTime()) / 86_400_000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff === -1) return "Yesterday";
  return d.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });
};

/** The web app's desktop-copilot card: Ribby desktop runs the live interview. */
function DesktopAppCard() {
  return (
    <section className="relative isolate overflow-hidden rounded-[24px] border border-white/90 bg-white/70 p-5 backdrop-blur-xl">
      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-ink text-white">
        <Icon name="desktop" className="h-[18px] w-[18px]" />
      </span>
      <h2 className="m-0 mt-5 text-[17px] font-medium tracking-[-0.01em]">Desktop copilot</h2>
      <p className="m-0 mt-1.5 text-[13px] leading-relaxed text-muted">
        Runs beside any video call or in the room. Opens the interview plan, records after the
        candidate is told, and sends the transcript back to Jira.
      </p>
      <a
        href="ribby://open"
        className="mt-5 flex h-10 w-full items-center justify-center gap-2 rounded-full bg-ink text-[13px] font-medium text-white no-underline hover:bg-[#26262c]"
      >
        <Icon name="desktop" className="h-4 w-4" /> Open Ribby
      </a>
      <p className="m-0 mt-2 text-[11.5px] leading-relaxed text-subtle">
        Get the desktop app from your workspace owner.
      </p>
    </section>
  );
}

export function Interviews() {
  const ws = useWorkspace();
  const [tab, setTab] = useState<BoardTab>("upcoming");
  return (
    <Frame {...ws}>
      {(d) => {
        const byKey = new Map(d.candidates.map((c) => [c.issueKey, c]));
        const now = Date.now();
        const startOfToday = new Date();
        startOfToday.setHours(0, 0, 0, 0);
        const scheduled = d.interviews.filter((i) => i.status === "scheduled");
        const inDays = (days: number) =>
          scheduled.filter((i) => {
            const t = Date.parse(i.startsAt);
            return t >= startOfToday.getTime() && t < startOfToday.getTime() + days * 86_400_000;
          }).length;
        const toRow = (i: WorkspaceData["interviews"][number]): BoardRow => ({
          id: i.id,
          issueKey: i.issueKey,
          name: i.name,
          roleTitle: i.roleTitle,
          startsAt: i.startsAt,
          minutes: i.durationMinutes,
          c: byKey.get(i.issueKey),
        });
        const scheduledKeys = new Set(scheduled.map((i) => i.issueKey));
        const upcoming: BoardRow[] = [
          ...scheduled
            .map(toRow)
            .sort((a, b) => (a.startsAt ?? "").localeCompare(b.startsAt ?? "")),
          ...d.candidates
            .filter((c) => stepOfRow(c) === "interview" && !scheduledKeys.has(c.issueKey))
            .map((c) => ({
              id: c.issueKey,
              issueKey: c.issueKey,
              name: c.name,
              roleTitle: c.roleTitle,
              c,
            })),
        ];
        const past = d.interviews.filter((i) => i.status !== "scheduled").map(toRow);
        const review = past.filter((r) => r.c?.report !== "approved");
        const done = past.filter((r) => r.c?.report === "approved");
        const lists: Record<BoardTab, BoardRow[]> = { upcoming, review, done };
        const next =
          upcoming.find(
            (r) => !r.startsAt || Date.parse(r.startsAt) + (r.minutes ?? 60) * 60_000 > now,
          ) ?? null;
        const groups = lists[tab].reduce<{ label: string; rows: BoardRow[] }[]>((acc, r) => {
          const label = dayLabel(r.startsAt);
          const last = acc[acc.length - 1];
          if (last && last.label === label) last.rows.push(r);
          else acc.push({ label, rows: [r] });
          return acc;
        }, []);
        return (
          <Columns
            rail={
              <>
                <DesktopAppCard />
                <Priority desktopOnly>
                  <ScheduleWidget
                    kinds={["Scheduled", "Completed"]}
                    entries={d.interviews.map((i) => ({
                      id: i.id,
                      startsAt: i.startsAt,
                      kind: i.status === "scheduled" ? "Scheduled" : "Completed",
                      title: `Interview with ${i.name}`,
                      to: candidateHref(i, i.status === "scheduled" ? "interview" : "review"),
                    }))}
                  />
                </Priority>
              </>
            }
          >
            <PageIntro
              title="Interviews"
              subtitle="Prepare, run with the desktop copilot, then review."
              stats={
                <>
                  <BigStat value={inDays(1)} pad={2} label="Today" icon="calendar" />
                  <BigStat value={inDays(7)} pad={2} label="This week" icon="interviews" />
                  <BigStat value={review.length} pad={2} label="To review" icon="eye" />
                </>
              }
            />

            {next ? (
              <Panel className="relative isolate overflow-hidden p-5 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex min-w-0 items-center gap-4">
                    <Initials name={next.name} size={56} />
                    <div className="min-w-0">
                      <p className="m-0 flex items-center gap-2 text-[12px] text-accent-strong">
                        <span className="animate-pulse-soft h-2 w-2 rounded-full bg-accent" />
                        Next up · {next.startsAt ? when(next.startsAt) : "plan ready"}
                      </p>
                      <h2 className="m-0 mt-1 text-[22px] font-normal tracking-[-0.02em]">
                        Interview with {next.name}
                      </h2>
                      <p className="m-0 text-[13px] text-muted">
                        {next.roleTitle}
                        {next.minutes ? ` · ${next.minutes} min` : ""} · {next.issueKey}
                      </p>
                    </div>
                  </div>
                  <div className="flex w-full gap-2 sm:w-auto [&>*]:flex-1 [&>*]:justify-center sm:[&>*]:flex-none">
                    <A
                      to={candidateHref(next, "prepare")}
                      className="flex h-10 items-center rounded-full border border-line bg-white px-4 text-[13px] font-medium text-ink no-underline hover:bg-surface"
                    >
                      Open briefing
                    </A>
                    <A
                      to={candidateHref(next, "interview")}
                      className="flex h-10 items-center gap-2 rounded-full bg-ink px-4 text-[13px] font-medium text-white no-underline hover:bg-[#26262c]"
                    >
                      <Icon name="desktop" className="h-4 w-4 shrink-0" />
                      <span className="whitespace-nowrap">Start in desktop app</span>
                    </A>
                  </div>
                </div>
                <div className="mt-6 grid gap-3 md:grid-cols-2">
                  <div className="min-w-0 rounded-2xl bg-surface/70 p-4">
                    <p className="m-0 text-[12px] text-subtle">Claims to verify</p>
                    <p className="m-0 mt-2 text-[13px] leading-relaxed">
                      Quoted from the CV in the briefing, each with the question to ask.
                    </p>
                  </div>
                  <div className="min-w-0 rounded-2xl bg-surface/70 p-4">
                    <p className="m-0 text-[12px] text-subtle">Gaps to explore</p>
                    <p className="m-0 mt-2 text-[13px] leading-relaxed">
                      Rubric competencies the CV doesn't show yet.
                    </p>
                  </div>
                </div>
              </Panel>
            ) : (
              <Panel className="p-5 sm:p-6">
                <p className="m-0 text-[12px] text-subtle">Next up</p>
                <p className="m-0 mt-1 text-[15px]">No upcoming interviews.</p>
                <p className="m-0 mt-1 text-[13px] text-subtle">
                  When a candidate's plan is ready, run the interview live in Ribby desktop or add
                  its transcript.
                </p>
              </Panel>
            )}

            <div className="rounded-[24px] border border-white/90 bg-white/55 p-3 backdrop-blur-xl sm:p-4">
              <div className="flex gap-1.5 overflow-x-auto px-1 pb-3 [scrollbar-width:none] sm:flex-wrap">
                {(
                  [
                    ["upcoming", "Upcoming"],
                    ["review", "Awaiting review"],
                    ["done", "Completed"],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={tab === id}
                    onClick={() => setTab(id)}
                    className={cx(
                      "flex h-10 shrink-0 cursor-pointer items-center gap-2 rounded-full border-0 px-4 text-[13px] transition-colors",
                      tab === id ? "bg-ink text-white" : "bg-white/80 text-muted hover:text-ink",
                    )}
                  >
                    {label}
                    <span
                      className={cx(
                        "rounded-full px-1.5 text-[11px] tabular-nums",
                        tab === id ? "bg-white/20" : "bg-surface",
                      )}
                    >
                      {lists[id].length}
                    </span>
                  </button>
                ))}
              </div>
              {groups.length === 0 ? (
                <p className="m-0 px-2 py-8 text-center text-[13px] text-subtle">Nothing here.</p>
              ) : (
                <div className="grid gap-4">
                  {groups.map((g) => (
                    <div key={g.label}>
                      <h3 className="m-0 px-2 pb-2 text-[12.5px] font-normal text-subtle">
                        {g.label}
                      </h3>
                      <ul className="m-0 grid list-none grid-cols-[minmax(0,1fr)] gap-2 p-0">
                        {g.rows.map((r) => {
                          const step = r.c ? STEP[stepOfRow(r.c)] : null;
                          const t = r.startsAt ? new Date(r.startsAt) : null;
                          return (
                            <li
                              key={r.id}
                              className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-[20px] bg-white/85 p-3 sm:flex-nowrap sm:pr-4"
                            >
                              <div className="w-16 shrink-0 text-center">
                                <p className="m-0 text-[20px] leading-none font-light tracking-[-0.03em] tabular-nums">
                                  {t
                                    ? t.toLocaleTimeString(undefined, {
                                        hour: "2-digit",
                                        minute: "2-digit",
                                      })
                                    : "—"}
                                </p>
                                <p className="m-0 mt-1 text-[11px] text-subtle">
                                  {r.minutes ? `${r.minutes} min` : "any time"}
                                </p>
                              </div>
                              <span className="hidden h-10 w-px bg-line sm:block" />
                              <A
                                to={candidateHref(r, tab === "upcoming" ? "prepare" : "review")}
                                className="flex min-w-0 flex-1 items-center gap-3 text-ink no-underline"
                              >
                                <Initials name={r.name} size={38} />
                                <span className="min-w-0">
                                  <span className="block truncate text-[14px] font-medium">
                                    {r.name}
                                  </span>
                                  <span className="block truncate text-[12px] text-subtle">
                                    {r.roleTitle} · {r.issueKey}
                                  </span>
                                  {step ? (
                                    <span className="mt-1.5 block sm:hidden">
                                      <Pill tone={step.tone}>{step.label}</Pill>
                                    </span>
                                  ) : null}
                                </span>
                              </A>
                              <span className="hidden items-center gap-1.5 text-[12px] text-muted md:flex">
                                <Icon name="video" className="h-4 w-4" />
                                Video call
                              </span>
                              {step ? (
                                <span className="hidden shrink-0 sm:inline-flex">
                                  <Pill tone={step.tone}>{step.label}</Pill>
                                </span>
                              ) : null}
                              <div className="flex w-full shrink-0 items-center gap-2 border-t border-line/60 pt-3 sm:w-auto sm:border-0 sm:pt-0 [&>*]:flex-1 [&>*]:justify-center sm:[&>*]:flex-none">
                                {tab === "upcoming" ? (
                                  <>
                                    <A
                                      to={candidateHref(r, "prepare")}
                                      className="flex h-9 items-center rounded-full border border-line px-3.5 text-[12.5px] font-medium text-ink no-underline hover:bg-surface"
                                    >
                                      Briefing
                                    </A>
                                    <A
                                      to={candidateHref(r, "interview")}
                                      className="flex h-9 items-center gap-1.5 rounded-full bg-ink px-3.5 text-[12.5px] font-medium text-white no-underline hover:bg-[#26262c]"
                                    >
                                      <Icon name="desktop" className="h-4 w-4" /> Start
                                    </A>
                                  </>
                                ) : tab === "review" ? (
                                  <A
                                    to={candidateHref(r, "review")}
                                    className="flex h-9 items-center gap-1.5 rounded-full bg-ink px-3.5 text-[12.5px] font-medium text-white no-underline"
                                  >
                                    Review <Icon name="arrowRight" className="h-3.5 w-3.5" />
                                  </A>
                                ) : (
                                  <A
                                    to={candidateHref(r, "review")}
                                    className="flex h-9 items-center rounded-full border border-line px-3.5 text-[12.5px] font-medium text-ink no-underline hover:bg-surface"
                                  >
                                    Report
                                  </A>
                                )}
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Columns>
        );
      }}
    </Frame>
  );
}

// ── Reports ─────────────────────────────────────────────────────────────────────────────────

/** The web app's report states: ratings still to confirm, confirmed but not approved, approved. */
type ReportState = "needs_review" | "draft" | "approved";
const REPORT_STATE: Record<
  ReportState,
  { label: string; tone: "violet" | "grey" | "green"; bar: string }
> = {
  needs_review: { label: "Needs review", tone: "violet", bar: "bg-[#4688ec]" },
  draft: { label: "Draft", tone: "grey", bar: "bg-[#cfe1fd]" },
  approved: { label: "Approved", tone: "green", bar: "bg-[#0b3a8c]" },
};
const stateOf = (r: WorkspaceData["reports"][number]): ReportState =>
  r.status === "approved" ? "approved" : r.score?.draft ? "needs_review" : "draft";

/** Reports (apps/web reports page + reports-list): one card per interview review, newest first. */
export function Reports() {
  const ws = useWorkspace();
  const [tab, setTab] = useState<"all" | ReportState>("all");
  return (
    <Frame {...ws}>
      {(d) => {
        const n = (s: ReportState) => d.reports.filter((r) => stateOf(r) === s).length;
        const list = d.reports.filter((r) => tab === "all" || stateOf(r) === tab);
        return (
          <Columns
            rail={
              <>
                <AskCopilot compact className="hidden lg:flex" />
                <PipelineMix
                  title="Report status"
                  items={(["approved", "needs_review", "draft"] as ReportState[]).map((s) => ({
                    label: REPORT_STATE[s].label,
                    value: n(s),
                    tone: REPORT_STATE[s].bar,
                  }))}
                />
              </>
            }
          >
            <PageIntro
              title="Reports"
              subtitle="Drafted from the interview. Approved by people."
              stats={
                <>
                  <BigStat value={n("needs_review")} pad={2} label="Needs review" icon="eye" />
                  <BigStat value={n("draft")} pad={2} label="Drafts" icon="doc" />
                  <BigStat value={n("approved")} pad={2} label="Approved" icon="check" />
                </>
              }
            />
            <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
              {(["all", "needs_review", "draft", "approved"] as const).map((id) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={tab === id}
                  onClick={() => setTab(id)}
                  className={cx(
                    "h-10 shrink-0 cursor-pointer rounded-full border-0 px-4 text-[13px] transition-colors",
                    tab === id ? "bg-ink text-white" : "bg-white/70 text-muted hover:text-ink",
                  )}
                >
                  {id === "all" ? "All" : REPORT_STATE[id].label}
                </button>
              ))}
            </div>
            {list.length === 0 ? (
              <Placeholder>
                {d.reports.length === 0
                  ? "No reports yet. After an interview, its review is drafted here for the interviewer to confirm."
                  : "Nothing in this tab."}
              </Placeholder>
            ) : (
              <ul className="m-0 grid list-none grid-cols-[minmax(0,1fr)] gap-3 p-0 xl:grid-cols-2">
                {list.map((r) => {
                  const s = stateOf(r);
                  const confirmed = r.score && !r.score.draft ? r.score.value : null;
                  return (
                    <li key={r.issueKey}>
                      <A
                        to={candidateHref(r, "review")}
                        className="group flex h-full flex-col rounded-[22px] border border-white/90 bg-white/70 p-5 text-ink no-underline backdrop-blur-xl transition-colors hover:bg-white"
                      >
                        <div className="flex items-start gap-3">
                          <Initials name={r.name} size={42} />
                          <div className="min-w-0 flex-1">
                            <p className="m-0 truncate text-[15px] font-medium">{r.name}</p>
                            <p className="m-0 truncate text-[12px] text-subtle">
                              {r.roleTitle} · {r.issueKey}
                            </p>
                          </div>
                          <ScoreRing value={confirmed} size={46} stroke={4} />
                        </div>
                        {r.summary ? (
                          <p className="m-0 mt-4 line-clamp-2 text-[13px] leading-relaxed text-muted">
                            {r.summary}
                          </p>
                        ) : null}
                        <div className="mt-auto flex items-center justify-between pt-5 text-[12px] text-subtle">
                          <Pill tone={REPORT_STATE[s].tone} dot={false}>
                            {REPORT_STATE[s].label}
                          </Pill>
                          <span className="flex items-center gap-1.5">
                            Updated {when(r.approvedAt ?? r.createdAt)}
                            <Icon
                              name="arrowRight"
                              className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
                            />
                          </span>
                        </div>
                      </A>
                    </li>
                  );
                })}
              </ul>
            )}
          </Columns>
        );
      }}
    </Frame>
  );
}
