import { useEffect, useState } from "react";
import { requestJira } from "@forge/bridge";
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
  ReportPill,
  Select,
  cx,
  scoreTone,
} from "../kit";
import { Icon } from "../icons";
import { LogoLoader } from "../logo";
import { call, useAction, useCall } from "../lib/api";
import { levelLabel } from "../lib/format";
import { IssuePanel } from "../screens/IssuePanel";
import { Rubric } from "../screens/RoleCard";
import { A, useRoute } from "./route";
import { Columns, Initials, PageIntro, StepPill, candidateHref, type Row } from "./layout";
import type {
  Comparison,
  Pipeline,
  RoleRef,
  RoleView,
  WorkspaceData,
} from "../../../src/shared/types";

// ── A candidate: the whole journey on one page ──────────────────────────────────────────────

export function CandidatePage({
  issueKey,
  tab,
  site,
}: {
  issueKey: string;
  tab?: string;
  site: string;
}) {
  const { go } = useRoute();
  return (
    <div className="mx-auto grid max-w-[1180px] grid-cols-[minmax(0,1fr)] gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 px-1">
        <nav aria-label="Breadcrumb" className="flex items-center gap-3 text-[13px]">
          <A
            to="/candidates"
            title="Back to candidates"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-line/70 bg-white text-ink no-underline hover:bg-surface"
          >
            <Icon name="arrowLeft" className="h-4 w-4" />
            <span className="sr-only">Back to candidates</span>
          </A>
          <span className="text-subtle">
            <A to="/candidates" className="text-subtle no-underline hover:text-ink">
              Candidates
            </A>{" "}
            / <span className="text-ink">{issueKey}</span>
          </span>
        </nav>
        <Link href={`${site}/browse/${issueKey}`}>Open work item</Link>
      </div>
      <IssuePanel
        key={`${issueKey}/${tab ?? ""}`}
        issueKey={issueKey}
        initialTab={tab}
        onRemoved={() => go("/candidates")}
      />
    </div>
  );
}

// ── Add a candidate: name, role and CV in one form; Ribby does the rest ─────────────────────

type Project = { key: string; name: string };

/** Adds a candidate; from a role's page (`/candidates/new/<rolePageId>`) that role is chosen. */
export function AddCandidate({ rolePageId }: { rolePageId?: string } = {}) {
  const { go } = useRoute();
  const roles = useCall<RoleRef[]>("roles", {});
  const settings = useCall<{ hiringProjectKey?: string }>("settings", {});
  const projects = useCall<Project[]>(
    "projects",
    settings.data && !settings.data.hiringProjectKey ? {} : null,
  );
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [pageId, setPageId] = useState("");
  const [projectKey, setProjectKey] = useState("");
  const [file, setFile] = useState<File>();
  const [stage, setStage] = useState<string>();
  const { busy, error, run } = useAction();
  useEffect(() => {
    const list = roles.data ?? [];
    const given = rolePageId && list.find((r) => r.pageId === rolePageId);
    if (given) setPageId(given.pageId);
    else if (list.length === 1) setPageId(list[0]!.pageId);
  }, [roles.data, rolePageId]);

  if ((roles.loading && !roles.data) || (settings.loading && !settings.data))
    return <Loading label="Loading…" />;
  const role = roles.data?.find((r) => r.pageId === pageId);
  // The role's own project wins; then the site's default; asked here only when neither is set.
  const targetProject = role?.hiringProjectKey ?? settings.data?.hiringProjectKey;
  const needsProject = !targetProject;
  const ready = name.trim().length > 1 && pageId && (!needsProject || projectKey);

  const submit = () =>
    run(async () => {
      // One id per click: if the add is sent again (a lost reply), Ribby returns the same work item.
      const requestId = crypto.randomUUID();
      if (needsProject) {
        setStage("Saving the hiring project…");
        await call("saveSettings", { hiringProjectKey: projectKey });
      }
      setStage("Creating the work item in Jira…");
      const issue = await call<{ key: string }>("addCandidate", {
        name,
        email,
        projectKey: projectKey || undefined,
        rolePageId: pageId,
        requestId,
      });
      if (file) {
        setStage("Attaching the CV…");
        const form = new FormData();
        form.append("file", file, file.name);
        const res = await requestJira(`/rest/api/3/issue/${issue.key}/attachments`, {
          method: "POST",
          headers: { "X-Atlassian-Token": "no-check" },
          body: form,
        });
        if (!res.ok)
          throw new Error(
            `Attaching the CV failed (${res.status}). The candidate is ${issue.key}; attach the CV there.`,
          );
      }
      setStage(file ? "Reading the CV and starting the interview plan…" : "Linking the role…");
      await call("linkRole", { issueKey: issue.key, pageId });
      go(candidateHref({ issueKey: issue.key }));
    }).finally(() => setStage(undefined));

  return (
    <div className="mx-auto grid max-w-2xl gap-4">
      <PageIntro
        title="Add a candidate"
        subtitle="Ribby creates the Jira work item, reads the CV against the role and starts writing the interview plan."
        crumbs={[{ label: "Candidates", to: "/candidates" }, { label: "Add candidate" }]}
      />
      <Panel className="grid gap-5 p-5 sm:p-6">
        {roles.data?.length === 0 ? (
          <Notice title="Add a role first">
            <span>
              Candidates are assessed against a role's rubric.{" "}
              <A to="/roles/new" className="font-medium text-accent-strong">
                Add a role from Confluence
              </A>
              , then come back.
            </span>
          </Notice>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Label htmlFor="name">Name</Label>
            <Input
              id="name"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Full name"
            />
          </div>
          <div>
            <Label htmlFor="email">Email (optional)</Label>
            <Input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
            />
          </div>
          <div>
            <Label htmlFor="role">Role</Label>
            <Select
              id="role"
              placeholder="Choose a role"
              value={pageId}
              onChange={setPageId}
              options={(roles.data ?? []).map((r) => ({ label: r.title, value: r.pageId }))}
            />
            {targetProject && (
              <Muted className="mt-1.5">Saved as a work item in {targetProject}.</Muted>
            )}
          </div>
          {needsProject && (
            <div className="sm:col-span-2">
              <Label htmlFor="project">Jira project for candidates</Label>
              <Select
                id="project"
                placeholder={projects.loading ? "Loading projects…" : "Choose a project"}
                value={projectKey}
                onChange={setProjectKey}
                options={(projects.data ?? []).map((p) => ({
                  label: `${p.name} (${p.key})`,
                  value: p.key,
                }))}
              />
              <Muted className="mt-1.5">
                Asked once. Every candidate becomes a work item there.
              </Muted>
            </div>
          )}
          <div className="sm:col-span-2">
            <Label htmlFor="cv">CV</Label>
            <label
              htmlFor="cv"
              className={cx(
                "flex cursor-pointer items-center gap-3 rounded-2xl border border-dashed px-4 py-4 transition-colors",
                file ? "border-accent/40 bg-accent-soft/40" : "border-line hover:bg-surface",
              )}
            >
              <span className="grid size-10 place-items-center rounded-full bg-white">
                <Icon name={file ? "doc" : "upload"} className="h-4 w-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-medium">
                  {file ? file.name : "Choose the CV"}
                </span>
                <span className="block text-[11.5px] text-subtle">
                  {file
                    ? `${Math.max(1, Math.round(file.size / 1024))} KB`
                    : "PDF or Word (.docx) with text"}
                </span>
              </span>
              {file ? <span className="text-[12px] text-accent">Change</span> : null}
            </label>
            <input
              id="cv"
              type="file"
              accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              className="sr-only"
              onChange={(e) => setFile(e.target.files?.[0])}
            />
          </div>
        </div>
        {error && <ErrorNotice error={error} />}
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary" disabled={!ready} busy={busy} onClick={() => void submit()}>
            {busy ? "Adding…" : file ? "Add and prepare the interview" : "Add candidate"}
          </Button>
          {stage ? (
            <LogoLoader size="sm" label={stage} />
          ) : (
            <Muted className="text-subtle">
              {file ? "" : "Without a CV Ribby can't prepare yet. You can attach it later."}
            </Muted>
          )}
        </div>
      </Panel>
      <Footnote>The CV is stored on the Jira work item. Ribby drafts; people decide.</Footnote>
    </div>
  );
}

// ── A role: rubric, candidates and side-by-side comparison ─────────────────────────────────

/**
 * Which Jira project this role's candidates are created in. Most sites use one hiring project;
 * a department can keep its own. Changing it affects new candidates only.
 */
function CandidatesProject(props: { pageId: string; current?: string; onSaved: () => unknown }) {
  const settings = useCall<{ hiringProjectKey?: string }>("settings", {});
  const projects = useCall<Project[]>("projects", {});
  const [value, setValue] = useState(props.current ?? "");
  const { busy, error, run } = useAction();
  const fallback = settings.data?.hiringProjectKey;
  const changed = value !== (props.current ?? "");
  return (
    <Panel className="grid gap-3 p-5">
      <PanelHeader title="Candidates" subtitle="Where new candidates are added" />
      <Select
        id="role-project"
        placeholder={fallback ? `Same as the site (${fallback})` : "Same as the site"}
        value={value}
        onChange={setValue}
        options={(projects.data ?? []).map((p) => ({
          label: `${p.name} (${p.key})`,
          value: p.key,
        }))}
      />
      <Muted className="text-subtle">Applies to new candidates for this role.</Muted>
      {error && <ErrorNotice error={error} />}
      {changed && (
        <div>
          <Button
            small
            variant="primary"
            busy={busy}
            onClick={() =>
              run(async () => {
                await call("setRoleHiringProject", {
                  pageId: props.pageId,
                  projectKey: value || null,
                });
                await props.onSaved();
              })
            }
          >
            {busy ? "Saving…" : "Save"}
          </Button>
        </div>
      )}
    </Panel>
  );
}

/** The team's Jira project: Ribby reads its recent work to ground the interview questions. */
function TeamProject(props: {
  pageId: string;
  site: string;
  current?: string;
  onSaved: () => unknown;
}) {
  const projects = useCall<Project[]>("projects", {});
  const [value, setValue] = useState(props.current ?? "");
  const { busy, error, run } = useAction();
  const changed = value !== (props.current ?? "");
  return (
    <div className="grid gap-2">
      <Select
        id="team-project"
        placeholder="The team's Jira project"
        value={value}
        onChange={setValue}
        options={(projects.data ?? []).map((p) => ({
          label: `${p.name} (${p.key})`,
          value: p.key,
        }))}
      />
      {error && <ErrorNotice error={error} />}
      {changed && (
        <div>
          <Button
            small
            variant="primary"
            busy={busy}
            onClick={() =>
              run(async () => {
                await call("setRoleTeamProject", {
                  pageId: props.pageId,
                  projectKey: value || null,
                  wiki: `${props.site}/wiki`,
                });
                await props.onSaved();
              })
            }
          >
            {busy ? "Reading the team's work…" : "Save"}
          </Button>
        </div>
      )}
    </div>
  );
}

/** Takes the role out of Ribby once it has no candidates. The Confluence page itself stays. */
function RemoveRole({ pageId, candidates }: { pageId: string; candidates: number }) {
  const { go } = useRoute();
  const remove = useAction();
  const [sure, setSure] = useState(false);
  return (
    <Panel className="grid gap-3 p-5">
      <PanelHeader title="Remove from Ribby" subtitle="The Confluence page stays" />
      {candidates > 0 ? (
        <p className="m-0 text-[12.5px] text-muted">Remove this role's candidates first.</p>
      ) : (
        <>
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
                      await call("removeRole", { pageId });
                      go("/roles");
                    })
                  }
                >
                  {remove.busy ? "Removing…" : "Remove the role"}
                </Button>
                <Button small variant="ghost" onClick={() => setSure(false)}>
                  Keep it
                </Button>
              </>
            ) : (
              <Button small onClick={() => setSure(true)}>
                Remove role
              </Button>
            )}
          </div>
        </>
      )}
    </Panel>
  );
}

type Req = { text: string; priority: "must" | "nice" };

/** The job's requirements: edited here, saved to the Confluence job page behind the scenes. */
function Requirements({
  pageId,
  site,
  requirements,
  onSaved,
}: {
  pageId: string;
  site: string;
  requirements: { text: string; priority: string }[];
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState<Req[]>();
  const [text, setText] = useState("");
  const save = useAction();
  const editing = draft !== undefined;
  const list: Req[] =
    draft ??
    requirements.map((r) => ({ text: r.text, priority: r.priority === "nice" ? "nice" : "must" }));
  const set = (i: number, r: Partial<Req>) =>
    setDraft(list.map((x, j) => (j === i ? { ...x, ...r } : x)));
  const add = () => {
    if (text.trim().length < 3) return;
    setDraft([...list, { text: text.trim(), priority: "must" }]);
    setText("");
  };
  return (
    <Panel className="grid gap-4 p-5 sm:p-6">
      <PanelHeader
        title="Requirements"
        subtitle={editing ? "Saved to the job page in Confluence" : "What the role requires"}
        action={
          !editing ? (
            <Button small onClick={() => setDraft(list)}>
              Edit requirements
            </Button>
          ) : undefined
        }
      />
      <ul className="m-0 grid list-none gap-2 p-0">
        {list.map((r, i) => (
          <li
            key={i}
            className={cx(
              "items-center gap-2 text-[13px]",
              editing ? "grid grid-cols-[minmax(0,1fr)_auto_auto]" : "flex",
            )}
          >
            {editing ? (
              <>
                <Input
                  aria-label={`Requirement ${i + 1}`}
                  value={r.text}
                  onChange={(e) => set(i, { text: e.target.value })}
                />
                <Button
                  small
                  onClick={() => set(i, { priority: r.priority === "must" ? "nice" : "must" })}
                  title="Switch must-have / nice-to-have"
                >
                  {r.priority === "must" ? "Must-have" : "Nice to have"}
                </Button>
                <Button
                  small
                  variant="ghost"
                  aria-label={`Remove requirement ${i + 1}`}
                  onClick={() => setDraft(list.filter((_, j) => j !== i))}
                >
                  <Icon name="close" className="h-3.5 w-3.5" />
                </Button>
              </>
            ) : (
              <>
                <Pill tone={r.priority === "must" ? "blue" : "grey"}>
                  {r.priority === "must" ? "Must" : "Nice"}
                </Pill>
                <span>{r.text}</span>
              </>
            )}
          </li>
        ))}
      </ul>
      {editing && (
        <>
          <div className="flex gap-2">
            <Input
              id="new-requirement"
              value={text}
              placeholder="Add a requirement and press Enter"
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  add();
                }
              }}
              className="flex-1"
            />
            <Button small onClick={add} disabled={text.trim().length < 3}>
              Add
            </Button>
          </div>
          <Muted className="text-subtle">
            Saving updates the job page and redrafts the rubric for you to review and publish.
          </Muted>
          {save.error && <ErrorNotice error={save.error} />}
          <div className="flex gap-2">
            <Button
              small
              variant="primary"
              busy={save.busy}
              onClick={() =>
                save.run(async () => {
                  await call("editRequirements", {
                    pageId,
                    requirements: list,
                    wiki: `${site}/wiki`,
                  });
                  setDraft(undefined);
                  onSaved();
                })
              }
            >
              {save.busy ? "Saving to the job page…" : "Save requirements"}
            </Button>
            <Button small variant="ghost" onClick={() => setDraft(undefined)}>
              Cancel
            </Button>
          </div>
        </>
      )}
    </Panel>
  );
}

type CardData =
  { linked: false } | { linked: true; ref: RoleRef; view: RoleView; pipeline: Pipeline };
type Compared = { candidates: { id: string; key: string; name: string }[]; result: Comparison };

export function RoleDetail({ pageId, site }: { pageId: string; site: string }) {
  const { data, error, loading, reload } = useCall<CardData>("roleCard", { pageId });
  const ws = useCall<WorkspaceData>("workspace", {});
  const [picked, setPicked] = useState<string[]>([]);
  const [compared, setCompared] = useState<Compared>();
  const cmp = useAction();
  const team = useAction();
  if (loading && !data) return <Loading label="Loading the role…" />;
  if (error) return <ErrorNotice error={error} />;
  if (!data) return null;
  if (!data.linked)
    return <ErrorNotice error="This page isn't a Ribby role yet. Add it from Roles → Add role." />;
  const { ref, view } = data;
  const rows: Row[] = (ws.data?.candidates ?? []).filter((c) => c.rolePageId === pageId);
  const toggle = (key: string) =>
    setPicked((p) => (p.includes(key) ? p.filter((k) => k !== key) : [...p, key].slice(-5)));
  const competencies = compared
    ? [...new Set(compared.result.grid.flatMap((g) => g.ratings.map((r) => r.competency)))]
    : [];

  return (
    <Columns
      intro={
        <PageIntro
          title={view.role.title}
          subtitle={`${view.role.requirements.length} requirements · ${rows.length} candidate${rows.length === 1 ? "" : "s"}`}
          crumbs={[{ label: "Roles", to: "/roles" }, { label: view.role.title }]}
        />
      }
      rail={
        <>
          <Panel className="grid gap-3 p-5">
            <PanelHeader title="Job description" subtitle="Kept as a Confluence page" />
            <Link href={view.role.url}>Open job description</Link>
          </Panel>
          <Panel className="grid gap-3 p-5">
            <PanelHeader title="Team context" subtitle="Grounds the interview questions" />
            <TeamProject
              pageId={pageId}
              site={site}
              current={ref.teamProjectKey}
              onSaved={reload}
            />
            <p className="m-0 text-[12.5px] text-muted">
              {view.teamContext.count > 0
                ? `${view.teamContext.count} recent work items, pages and people from ${[ref.teamProjectKey, ref.teamSpaceKey].filter(Boolean).join(" and ")}.`
                : "Choose the team's Jira project so questions reflect the team's real work."}
            </p>
            {team.error && <ErrorNotice error={team.error} />}
            <div>
              <Button
                small
                busy={team.busy}
                onClick={() =>
                  team.run(async () => {
                    await call("refreshTeamContext", { pageId, wiki: `${site}/wiki` });
                    await reload();
                  })
                }
              >
                {team.busy ? "Reading the team's work…" : "Refresh team context"}
              </Button>
            </div>
          </Panel>
          <CandidatesProject pageId={pageId} current={ref.hiringProjectKey} onSaved={reload} />
          <RemoveRole pageId={pageId} candidates={rows.length} />
        </>
      }
    >
      <Requirements
        pageId={pageId}
        site={site}
        requirements={view.role.requirements}
        onSaved={() => void reload()}
      />
      <Panel className="p-5 sm:p-6">
        <Rubric pageId={pageId} view={view} onChange={() => void reload()} />
      </Panel>
      <Panel className="grid gap-4 p-5 sm:p-6">
        <PanelHeader
          title="Candidates"
          subtitle="Select 2 to 5 to compare on the same rubric"
          action={
            <A
              to={`/candidates/new/${pageId}`}
              className="flex h-9 items-center gap-1.5 rounded-full border border-line bg-white px-3.5 text-[12.5px] font-medium text-ink no-underline hover:bg-surface"
            >
              <Icon name="plus" className="h-3.5 w-3.5" />
              Add
            </A>
          }
        />
        {rows.length === 0 ? (
          <Muted>No candidates for this role yet.</Muted>
        ) : (
          <ul className="m-0 grid list-none grid-cols-[minmax(0,1fr)] gap-1 p-0">
            {rows.map((c) => (
              <li
                key={c.issueKey}
                className="flex items-center gap-3 rounded-2xl px-2 py-2 hover:bg-surface"
              >
                <input
                  type="checkbox"
                  aria-label={`Select ${c.name} to compare`}
                  checked={picked.includes(c.issueKey)}
                  onChange={() => toggle(c.issueKey)}
                  className="size-4 cursor-pointer accent-ink"
                />
                <A
                  to={candidateHref(c)}
                  className="flex min-w-0 flex-1 items-center gap-3 text-ink no-underline"
                >
                  <Initials name={c.name} size={34} />
                  <span className="min-w-0">
                    <span className="block truncate text-[13px] font-medium">{c.name}</span>
                    <span className="block text-[11.5px] text-subtle">{c.issueKey}</span>
                  </span>
                </A>
                <StepPill c={c} />
                <span className="hidden w-[120px] sm:block">
                  {c.score && !c.score.draft && c.score.value !== null ? (
                    <Pill tone={scoreTone(c.score.value)}>{Math.round(c.score.value)}</Pill>
                  ) : (
                    <span className="text-[12px] text-subtle">—</span>
                  )}
                </span>
                <ReportPill status={c.report} />
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <Button
            disabled={picked.length < 2}
            busy={cmp.busy}
            onClick={() =>
              cmp.run(async () =>
                setCompared(await call<Compared>("compare", { issueKeys: picked })),
              )
            }
          >
            {cmp.busy ? "Comparing…" : picked.length >= 2 ? `Compare ${picked.length}` : "Compare"}
          </Button>
          <Muted className="text-subtle">
            Differences with evidence only. Ribby never names a winner.
          </Muted>
        </div>
        {cmp.error && <ErrorNotice error={cmp.error} />}
        {compared && (
          <div className="grid gap-3">
            {compared.result.summary && (
              <Notice title="What differs">
                <span>{compared.result.summary.text}</span>
                {compared.result.summary.differences.map((d, i) => (
                  <span key={i}>
                    • {d.competency}: {d.text}
                  </span>
                ))}
              </Notice>
            )}
            <div className="overflow-x-auto rounded-[20px] bg-surface/70">
              <table className="w-full border-collapse text-left text-[12.5px]">
                <thead>
                  <tr className="text-[11.5px] text-subtle">
                    <th className="px-4 py-3 font-medium">Competency</th>
                    {compared.result.grid.map((g) => (
                      <th key={g.issueId} className="px-4 py-3 font-medium">
                        {g.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {competencies.map((name) => (
                    <tr key={name} className="border-t border-line/70">
                      <td className="px-4 py-3">{name}</td>
                      {compared.result.grid.map((g) => {
                        const r = g.ratings.find((x) => x.competency === name);
                        return (
                          <td key={g.issueId} className="px-4 py-3">
                            {r?.assessed ? (
                              levelLabel(r.rating)
                            ) : (
                              <span className="text-subtle">Not assessed</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Panel>
      <Footnote>Listed, never ranked. Ribby drafts; people decide.</Footnote>
    </Columns>
  );
}
