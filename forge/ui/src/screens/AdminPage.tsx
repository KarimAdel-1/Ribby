import { useState } from "react";
import { router } from "@forge/bridge";
import { appUrl } from "../app/route";
import {
  Button,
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
  Select,
} from "../kit";
import { SilkThreads } from "../app/SilkThreads";
import ribbyIcon from "../assets/ribby-icon.png";
import { Icon, type IconName } from "../icons";
import { call, useAction, useCall, usePoll } from "../lib/api";
import type { DemoProgress, RoleView, Settings } from "../../../src/shared/types";

type Project = { id: string; key: string; name: string };

function DemoSetup({ site, projects }: { site: string; projects: Project[] }) {
  const [project, setProject] = useState("");
  const [page, setPage] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [progress, setProgress] = useState<DemoProgress>();
  const [published, setPublished] = useState(false);
  const { busy, error, run } = useAction();
  const pageId = page.trim().match(/^\d+$/)?.[0] ?? /\/pages\/(\d+)(?:\/|$)/.exec(page)?.[1];
  const roleCard = useCall<{ view: RoleView }>(
    "roleCard",
    progress?.finished && progress.rolePageId ? { pageId: progress.rolePageId } : null,
  );
  const rubric = roleCard.data?.view.rubric;
  usePoll(
    Boolean(progress?.finished && (!rubric || rubric.status === "drafting")),
    roleCard.reload,
  );

  const act = (publish: boolean) =>
    run(async () => {
      const input = { projectKey: project, pageId };
      if (publish) {
        await call("publishDemoRubric", input);
        setPublished(true);
        return;
      }
      for (let step = 0; step < 5; step++) {
        const result = await call<DemoProgress>("advanceDemo", input);
        setProgress(result);
        if (result.finished) break;
      }
    });

  return (
    <Panel className="grid gap-4 p-5 sm:p-6">
      <PanelHeader
        title={
          <span className="flex items-center gap-2.5">
            <IconBadge name="bolt" />
            Try a fictional hiring scenario
          </span>
        }
        subtitle="Creates a role, a decision page and two candidates"
      />
      <Muted>
        Creates a Confluence role and design decision, a Jira work item, and two fictional
        candidates with résumés. If setup stops, run it again here to resume.
      </Muted>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="ribby-demo-project">Jira test project</Label>
          <Select
            id="ribby-demo-project"
            placeholder="Choose a project"
            value={project}
            onChange={setProject}
            disabled={busy || !!progress}
            options={projects.map(({ key, name }) => ({ value: key, label: name }))}
          />
        </div>
        <div>
          <Label htmlFor="ribby-demo-page">Parent page in the Confluence test space</Label>
          <Input
            id="ribby-demo-page"
            placeholder="Confluence page URL or ID"
            value={page}
            disabled={busy || !!progress}
            onChange={(e) => setPage(e.target.value)}
          />
        </div>
      </div>
      <label className="flex cursor-pointer items-start gap-2.5 rounded-2xl bg-canvas px-4 py-3 text-[12.5px]">
        <input
          type="checkbox"
          checked={confirmed}
          onChange={(e) => setConfirmed(e.target.checked)}
          className="mt-0.5 size-4 accent-ink"
        />
        These are dedicated test spaces that can hold fictional hiring data
      </label>
      <div>
        <Button
          variant="primary"
          busy={busy && !progress?.finished}
          disabled={!project || !pageId || !confirmed || !!progress?.finished}
          onClick={() => void act(false)}
        >
          {busy && !progress?.finished
            ? "Creating fictional scenario…"
            : progress && !progress.finished
              ? "Resume demo setup"
              : "Create fictional scenario"}
        </Button>
      </div>
      {progress && !progress.finished && (
        <div className="grid gap-1.5">
          <div className="h-1.5 overflow-hidden rounded-full bg-canvas">
            <div
              className="h-full rounded-full bg-accent transition-[width]"
              style={{ width: `${(progress.step / 5) * 100}%` }}
            />
          </div>
          <Muted>Completed {progress.step} of 5 setup steps.</Muted>
        </div>
      )}
      {progress?.finished && (
        <div className="grid gap-4">
          <Notice tone="success" title="The fictional role and both candidates are ready">
            <span>
              Review the rubric, publish it, then open a candidate to prepare the interview.
            </span>
          </Notice>
          <div className="grid gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="m-0 text-[14px] font-medium text-ink">Rubric</h3>
              {rubric && (
                <Pill tone={rubric.status === "published" || published ? "green" : "amber"}>
                  {rubric.status === "published" || published
                    ? "Published"
                    : rubric.status === "drafting"
                      ? "Drafting…"
                      : "Draft: review and publish"}
                </Pill>
              )}
            </div>
            {rubric?.status === "drafting" && (
              <Muted>Ribby is drafting the fictional rubric.</Muted>
            )}
            <ul className="m-0 grid list-none gap-2 p-0">
              {rubric?.competencies.map((item) => (
                <li key={item.name} className="grid gap-1.5 rounded-2xl bg-canvas px-4 py-3">
                  <span className="text-[13px] font-medium text-ink">
                    {item.name.replace(/\.+$/, "")}
                  </span>
                  {criteria(item.description).map(([label, text]) => (
                    <span key={label + text} className="text-[12.5px] leading-[1.5] text-muted">
                      {label && <span className="font-medium text-ink">{label}: </span>}
                      {text}
                    </span>
                  ))}
                </li>
              ))}
            </ul>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant={published || rubric?.status === "published" ? "secondary" : "primary"}
              onClick={() => void act(true)}
              disabled={busy || published || rubric?.status !== "draft"}
            >
              {published || rubric?.status === "published"
                ? "Demo rubric published"
                : "Approve and publish demo rubric"}
            </Button>
            {progress.rolePageId && (
              <Link href={`${site}/wiki/pages/viewpage.action?pageId=${progress.rolePageId}`}>
                Open the fictional role
              </Link>
            )}
          </div>
          {progress.issues && progress.issues.length > 0 && (
            <div className="grid gap-2">
              <h3 className="m-0 text-[14px] font-medium text-ink">Fictional candidates</h3>
              <div className="flex flex-wrap gap-2">
                {progress.issues.map((issue) => (
                  <a
                    key={issue}
                    href={`${site}/browse/${issue}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-2 rounded-full border border-line bg-white px-3.5 py-2 text-[12.5px] font-medium text-ink no-underline transition-colors hover:bg-surface"
                  >
                    <Icon name="candidates" className="h-4 w-4 text-accent-strong" />
                    {issue}
                    <Icon name="arrowUpRight" className="h-3.5 w-3.5 text-subtle" />
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
      {error && <ErrorNotice error={error} />}
    </Panel>
  );
}

/** "Meets: … Exceeds: … Partly meets: …" → one line per level; other text stays one line. */
function criteria(text: string): [string, string][] {
  const parts = text.split(/(?=\b(?:Meets|Exceeds|Partly meets|Below):)/).map((s) => s.trim());
  const lines = parts.filter(Boolean).map((s): [string, string] => {
    const m = /^(Meets|Exceeds|Partly meets|Below):\s*(.*)$/s.exec(s);
    return m ? [m[1]!, m[2]!.trim()] : ["", s];
  });
  return lines.length ? lines : [["", text]];
}

const IconBadge = ({ name }: { name: IconName }) => (
  <span className="grid size-8 shrink-0 place-items-center rounded-full bg-accent-soft text-accent-strong">
    <Icon name={name} className="h-4 w-4" />
  </span>
);

type StepState = "done" | "next" | "todo";
const STEP_PILL: Record<StepState, { label: string; tone: "green" | "blue" | "grey" }> = {
  done: { label: "Done", tone: "green" },
  next: { label: "Next", tone: "blue" },
  todo: { label: "To do", tone: "grey" },
};

function Step({
  n,
  title,
  state,
  children,
}: {
  n: number;
  title: string;
  state: StepState;
  children: React.ReactNode;
}) {
  return (
    <Panel className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 p-5 sm:gap-x-4 sm:p-6">
      <span
        className={
          state === "done"
            ? "grid size-9 place-items-center rounded-full bg-[#dfe9fb] text-[#0b3a8c]"
            : "grid size-9 place-items-center rounded-full bg-ink text-[13px] font-medium text-white"
        }
      >
        {state === "done" ? <Icon name="check" className="h-4 w-4" strokeWidth={2.2} /> : n}
      </span>
      <div className="grid min-w-0 gap-3">
        <div className="flex min-h-9 flex-wrap items-center justify-between gap-2">
          <h2 className="m-0 text-[17px] font-medium tracking-[-0.01em] text-ink">{title}</h2>
          <Pill tone={STEP_PILL[state].tone}>{STEP_PILL[state].label}</Pill>
        </div>
        {children}
      </div>
    </Panel>
  );
}

const FACTS: { icon: IconName; text: string }[] = [
  { icon: "candidates", text: "Candidates are Jira work items" },
  { icon: "doc", text: "Roles are Confluence pages" },
  { icon: "spark", text: "The copilot is in Rovo" },
];

/** Get started: connect Ribby (nothing to sign up for) and choose the hiring project. */
export function AdminPage({ site, localId }: { site: string; localId?: string }) {
  const settings = useCall<Settings>("settings", {});
  const projects = useCall<Project[]>("projects", {});
  const [project, setProject] = useState("");
  const [queryKey, setQueryKey] = useState<string>();
  const { busy, error, run } = useAction();
  if (settings.loading && !settings.data) return <Loading label="Loading…" />;
  const s = settings.data ?? {};
  const go = (fn: () => Promise<unknown>) =>
    run(async () => {
      await fn();
      await settings.reload();
    });
  const connected = Boolean(s.connectedAt);
  const watching = Boolean(s.hiringProjectKey);

  return (
    <div className="mx-auto grid max-w-[880px] gap-5 p-4 sm:p-6">
      <header className="relative isolate grid gap-4 overflow-hidden rounded-[28px] border border-white p-6 text-ink sm:p-8">
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
          <div className="absolute inset-0 bg-white" />
          <SilkThreads focus={[1, 1]} reach={0.85} />
          <div className="glass-sheet absolute inset-0 rounded-[inherit]" />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white">
              <img src={ribbyIcon} alt="" className="h-6 w-6 object-contain" />
            </span>
            <span className="text-[22px] font-semibold tracking-[-0.03em]">Ribby</span>
          </span>
          <Pill tone="blue">Get started</Pill>
        </div>
        <h1 className="m-0 max-w-[720px] text-[28px] leading-[1.1] font-medium tracking-[-0.04em] sm:text-[36px]">
          Fair, evidence-based interviews, inside Jira.
        </h1>
        <p className="m-0 max-w-[640px] text-[14px] leading-[1.6] text-muted">
          Ribby prepares each interview from the CV, the role and what your team is really working
          on, then turns the interview into a scorecard a person approves.
        </p>
        <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
          {FACTS.map((f) => (
            <li
              key={f.text}
              className="glass-pill flex items-center gap-2 rounded-full px-3 py-1.5 text-[12.5px] text-ink"
            >
              <Icon name={f.icon} className="h-4 w-4 text-accent-strong" />
              {f.text}
            </li>
          ))}
        </ul>
      </header>

      <Step n={1} title="Connect Ribby" state={connected ? "done" : "next"}>
        <Muted>
          Ribby runs inside Atlassian: your hiring data stays in this site's Forge storage. There is
          nothing else to sign up for.
        </Muted>
        {connected ? (
          <Pill tone="green">This site is connected</Pill>
        ) : (
          <div>
            <Button
              variant="primary"
              busy={busy}
              onClick={() => void go(() => call("connect", { siteUrl: site }))}
            >
              Connect this site
            </Button>
          </div>
        )}
      </Step>

      <Step
        n={2}
        title="Choose the hiring project"
        state={watching ? "done" : connected ? "next" : "todo"}
      >
        <Muted>
          Candidates are work items in this Jira project. A new CV there syncs to Ribby. A role can
          keep its candidates in its own project instead, from the role's page in Ribby.
        </Muted>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1 sm:max-w-sm">
            <Label htmlFor="hiring-project">Jira project</Label>
            <Select
              id="hiring-project"
              placeholder={s.hiringProjectKey ?? "Choose a project"}
              value={project}
              onChange={setProject}
              options={(projects.data ?? []).map((p) => ({
                label: `${p.name} (${p.key})`,
                value: p.key,
              }))}
            />
          </div>
          <Button
            disabled={!project}
            busy={busy}
            onClick={() => void go(() => call("saveSettings", { hiringProjectKey: project }))}
          >
            Save
          </Button>
        </div>
        {s.hiringProjectKey && <Pill tone="green">Watching {s.hiringProjectKey}</Pill>}
      </Step>

      <Step n={3} title="Make a role" state={connected && watching ? "next" : "todo"}>
        <ol className="m-0 grid gap-2 p-0 text-[13px] text-muted">
          {[
            "Open Ribby: it starts on a new role. Later, find it under Apps → Ribby.",
            "Write the job and its requirements. Ribby keeps it as a Confluence page and drafts the rubric; you publish it.",
            "Add candidates with their CV. Ribby reads each CV and prepares the interview.",
          ].map((line, i) => (
            <li key={line} className="flex items-start gap-2.5 rounded-2xl bg-canvas px-3.5 py-2.5">
              <span className="mt-px text-[12px] font-medium text-subtle tabular-nums">
                {i + 1}.
              </span>
              <span>{line}</span>
            </li>
          ))}
        </ol>
        <div className="mt-3">
          <Button
            variant="primary"
            disabled={!connected || !watching}
            onClick={() => {
              const url = appUrl(site, localId, "/roles/new");
              void router.navigate(url).catch(() => router.open(url));
            }}
          >
            Open Ribby
          </Button>
        </div>
      </Step>

      {connected && site && <DemoSetup site={site} projects={projects.data ?? []} />}

      <Panel className="grid gap-3 p-5 sm:p-6">
        <PanelHeader
          title={
            <span className="flex items-center gap-2.5">
              <IconBadge name="team" />
              Who works on what (optional)
            </span>
          }
          subtitle="The hiring team's people, teams and recent work"
        />
        <Muted>
          Paste a saved query key once. Each role uses it the next time its team context refreshes,
          so interview questions reflect who the candidate would work with.
        </Muted>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1">
            <Label htmlFor="ribby-graph-key">Saved query key</Label>
            <Input
              id="ribby-graph-key"
              value={queryKey ?? s.teamworkQueryKey ?? ""}
              onChange={(e) => setQueryKey(e.target.value)}
            />
          </div>
          <Button
            disabled={queryKey === undefined}
            busy={busy}
            onClick={() => void go(() => call("setTeamworkQueryKey", { queryKey }))}
          >
            Save
          </Button>
        </div>
        <Link href="https://teamwork-graph.atlassian.com/query-builder">Get a query key</Link>
      </Panel>
      {error && <ErrorNotice error={error} />}
      <Notice title="How Ribby uses AI">
        <span>
          AI drafts; people decide. Ribby never rejects, shortlists or ranks anyone. Every
          suggestion cites the CV, the role or the team's work, or says there is not enough
          evidence. The score is computed in code from ratings a person confirmed.
        </span>
      </Notice>
      <Footnote>Ribby for Jira and Confluence · built for Codegeist 2026</Footnote>
    </div>
  );
}
