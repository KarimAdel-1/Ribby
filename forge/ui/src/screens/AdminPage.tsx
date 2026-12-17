import { useState } from "react";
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
import wordmark from "../assets/ribby-wordmark.png";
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
        title="Try a fictional hiring scenario"
        subtitle="Creates a role, a decision page and two candidates"
      />
      <Muted>
        Creates a Confluence role and design decision, a Jira work item, and two fictional
        candidates with résumés. Retry here to resume setup.
      </Muted>
      <div>
        <Label htmlFor="ribby-demo-project">Jira test project</Label>
        <Select
          id="ribby-demo-project"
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
      <label className="flex items-start gap-2 text-[12.5px]">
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
      {progress && !progress.finished && <Muted>Completed {progress.step} of 5 setup steps.</Muted>}
      {progress?.finished && (
        <div className="grid gap-2">
          <Muted>
            The fictional role and both candidates are ready. Review the rubric before starting a
            sample interview.
          </Muted>
          {progress.rolePageId && (
            <Link href={`${site}/wiki/pages/viewpage.action?pageId=${progress.rolePageId}`}>
              Open the fictional role
            </Link>
          )}
          {rubric?.competencies.map((item) => (
            <p key={item.name} className="m-0 text-[12.5px]">
              <strong>{item.name}.</strong> {item.description}
            </p>
          ))}
          {rubric?.status === "drafting" && <Muted>Ribby is drafting the fictional rubric.</Muted>}
          <div>
            <Button
              onClick={() => void act(true)}
              disabled={busy || published || rubric?.status !== "draft"}
            >
              {published || rubric?.status === "published"
                ? "Demo rubric published"
                : "Approve and publish demo rubric"}
            </Button>
          </div>
          {progress.issues?.map((issue) => (
            <Link
              key={issue}
              href={`${site}/browse/${issue}`}
            >{`Open demo candidate ${issue}`}</Link>
          ))}
        </div>
      )}
      {error && <ErrorNotice error={error} />}
    </Panel>
  );
}

const Step = ({ n, title, children }: { n: number; title: string; children: React.ReactNode }) => (
  <section className="grid gap-2">
    <h2 className="m-0 flex items-center gap-2 text-[15px] font-medium tracking-[-0.02em]">
      <span className="grid size-6 place-items-center rounded-full bg-ink text-[12px] text-white">
        {n}
      </span>
      {title}
    </h2>
    {children}
  </section>
);

/** Get started: connect Ribby (nothing to sign up for) and choose the hiring project. */
export function AdminPage({ site }: { site: string }) {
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

  return (
    <div className="mx-auto grid max-w-3xl gap-7 p-6">
      <header className="grid gap-3">
        <img src={wordmark} alt="Ribby" className="h-9 w-auto object-contain" />
        <h1 className="m-0 text-[30px] font-medium leading-[1.1] tracking-[-0.04em]">
          Fair, evidence-based interviews, inside Jira.
        </h1>
        <p className="m-0 max-w-2xl text-[14px] text-muted">
          Candidates are work items, roles are Confluence pages, and the Ribby Hiring Copilot is in
          Rovo. Ribby prepares each interview from the CV, the role and what your team is really
          working on, then turns the interview into a scorecard a person approves.
        </p>
      </header>

      <Step n={1} title="Connect Ribby">
        {s.connectedAt ? (
          <div>
            <Pill tone="green">Connected</Pill>
          </div>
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
        <Muted>
          Ribby runs inside Atlassian: your hiring data stays in this site's Forge storage. There is
          nothing else to sign up for.
        </Muted>
      </Step>

      <Step n={2} title="Choose the hiring project">
        <div className="max-w-sm">
          <Label htmlFor="hiring-project">Candidates are work items in</Label>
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
        <div className="flex items-center gap-3">
          <Button
            disabled={!project}
            busy={busy}
            onClick={() => void go(() => call("saveSettings", { hiringProjectKey: project }))}
          >
            Save
          </Button>
          {s.hiringProjectKey && <Pill tone="green">Watching {s.hiringProjectKey}</Pill>}
        </div>
      </Step>

      <Step n={3} title="Make a role">
        <Muted>
          Open a job description in Confluence and choose ••• → Use as Ribby role. Then open a
          candidate's work item and pick the role in its Ribby panel.
        </Muted>
      </Step>

      {s.connectedAt && site && <DemoSetup site={site} projects={projects.data ?? []} />}

      <Panel className="grid gap-3 p-5 sm:p-6">
        <PanelHeader
          title="Teamwork Graph (optional)"
          subtitle="Ground questions in who works on what"
        />
        <Muted>
          Save the persisted query key for this installation, then refresh team context on a linked
          role.
        </Muted>
        <Label htmlFor="ribby-graph-key">Saved query key</Label>
        <Input
          id="ribby-graph-key"
          value={queryKey ?? s.teamworkQueryKey ?? ""}
          onChange={(e) => setQueryKey(e.target.value)}
        />
        <div className="flex flex-wrap items-center gap-3">
          <Button
            disabled={queryKey === undefined}
            busy={busy}
            onClick={() => void go(() => call("setTeamworkQueryKey", { queryKey }))}
          >
            Save Graph query
          </Button>
          <Link href="https://teamwork-graph.atlassian.com/query-builder">
            Open Teamwork Graph Query Builder
          </Link>
        </div>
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
