import { useState } from "react";
import {
  Button,
  ErrorNotice,
  Footnote,
  Input,
  Link,
  Loading,
  Muted,
  Notice,
  Panel,
  PanelHeader,
  Pill,
  ReportPill,
  StatusPill,
  Table,
  Tag,
  TextArea,
} from "../kit";
import { call, useAction, useCall } from "../lib/api";
import { scoreText, weightShare } from "../lib/format";
import { RoleSetup } from "./RoleSetup";
import type { Pipeline, RoleRef, RoleView } from "../../../src/shared/types";

type CardData =
  { linked: false } | { linked: true; ref: RoleRef; view: RoleView; pipeline: Pipeline };

/** Ribby drafts the rubric from the page; a person publishes it before interviews use it. */
export function Rubric({
  pageId,
  view,
  onChange,
}: {
  pageId: string;
  view: RoleView;
  onChange: () => void;
}) {
  const { busy, error, run } = useAction();
  const rubric = view.rubric;
  const status = rubric?.status ?? "none";
  const [draft, setDraft] = useState<{ name: string; weight: number; description: string }[]>();
  const save = useAction();
  if (draft)
    return (
      <section className="grid gap-3">
        <PanelHeader
          title="Edit the rubric"
          subtitle="Name, weight (1 to 5) and what good looks like for each competency"
        />
        <ul className="m-0 grid list-none gap-3 p-0">
          {draft.map((c, i) => {
            const set = (v: Partial<(typeof draft)[number]>) =>
              setDraft(draft.map((x, j) => (j === i ? { ...x, ...v } : x)));
            return (
              <li key={i} className="grid gap-2 rounded-2xl border border-line/70 bg-white p-4">
                <div className="flex gap-2">
                  <Input
                    aria-label={`Competency ${i + 1}`}
                    value={c.name}
                    onChange={(e) => set({ name: e.target.value })}
                    className="flex-1"
                  />
                  <Input
                    aria-label={`Weight of competency ${i + 1}`}
                    type="number"
                    min={1}
                    max={5}
                    value={c.weight}
                    onChange={(e) => set({ weight: Number(e.target.value) })}
                    className="w-20"
                  />
                  <Button
                    small
                    variant="ghost"
                    aria-label={`Remove competency ${i + 1}`}
                    onClick={() => setDraft(draft.filter((_, j) => j !== i))}
                  >
                    Remove
                  </Button>
                </div>
                <TextArea
                  aria-label={`What good looks like for competency ${i + 1}`}
                  className="min-h-20"
                  value={c.description}
                  onChange={(e) => set({ description: e.target.value })}
                />
              </li>
            );
          })}
        </ul>
        <div>
          <Button
            small
            onClick={() => setDraft([...draft, { name: "", weight: 2, description: "" }])}
            disabled={draft.length >= 10}
          >
            Add a competency
          </Button>
        </div>
        {save.error && <ErrorNotice error={save.error} />}
        <div className="flex gap-2">
          <Button
            small
            variant="primary"
            busy={save.busy}
            onClick={() =>
              save.run(async () => {
                await call("saveRubric", { pageId, competencies: draft });
                setDraft(undefined);
                onChange();
              })
            }
          >
            {save.busy ? "Saving…" : "Save rubric"}
          </Button>
          <Button small variant="ghost" onClick={() => setDraft(undefined)}>
            Cancel
          </Button>
        </div>
      </section>
    );
  return (
    <section className="grid gap-3">
      <PanelHeader
        title="Rubric"
        subtitle="What good looks like for each competency"
        action={
          <Pill tone={status === "published" ? "green" : status === "draft" ? "amber" : "grey"}>
            {status === "published"
              ? "Published"
              : status === "draft"
                ? "Draft: review and publish"
                : status === "drafting"
                  ? "Drafting…"
                  : "No rubric"}
          </Pill>
        }
      />
      {rubric && rubric.competencies.length > 0 ? (
        <Table
          head={["Competency", "Weight", "What good looks like"]}
          rows={rubric.competencies.map((c, i) => ({
            key: String(i),
            cells: [
              c.name,
              weightShare(c.weight, rubric.competencies),
              <Descriptor key="d" text={c.description} />,
            ],
          }))}
        />
      ) : (
        <Muted>
          {view.role.competencies.map((c) => c.name).join(" · ") ||
            "Add requirements as bullet points under a “Requirements” heading and use the page as a role again."}
        </Muted>
      )}
      {error && <ErrorNotice error={error} />}
      {rubric && rubric.competencies.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <Button small onClick={() => setDraft(rubric.competencies.map((c) => ({ ...c })))}>
            Edit rubric
          </Button>
        </div>
      )}
      {status === "draft" && (
        <div>
          <Button
            variant="primary"
            busy={busy}
            onClick={() =>
              run(async () => {
                await call("publishRubric", { pageId });
                onChange();
              })
            }
          >
            Publish rubric
          </Button>
        </div>
      )}
    </section>
  );
}

/** The Ribby role card, placed on the role's Confluence page: rubric, team context, live pipeline. */
export function RoleCard({
  pageId,
  wiki,
  spaceKey,
}: {
  pageId: string;
  wiki: string;
  spaceKey?: string;
}) {
  const { data, error, loading, reload } = useCall<CardData>("roleCard", { pageId });
  const [refreshing, setRefreshing] = useState(false);

  if (loading && !data) return <Loading label="Loading the Ribby role…" />;
  if (error) return <ErrorNotice error={error} />;
  if (!data) return null;
  if (!data.linked)
    return (
      <Panel className="p-5 sm:p-6">
        <RoleSetup pageId={pageId} wiki={wiki} spaceKey={spaceKey} onDone={() => void reload()} />
      </Panel>
    );

  const { ref, view, pipeline } = data;
  const graph = ref.graphContext;
  const site = wiki.replace(/\/wiki$/, "");
  return (
    <Panel className="grid gap-6 p-5 sm:p-6">
      <PanelHeader
        title={`Ribby role: ${view.role.title}`}
        subtitle="Rubric, team context and the live pipeline"
        action={<Pill tone="green">{view.role.requirements.length} requirements</Pill>}
      />
      <Rubric pageId={pageId} view={view} onChange={() => void reload()} />
      <Notice title="Team context">
        <span>
          {view.teamContext.count > 0
            ? `${view.teamContext.count} recent work items, pages and people from ${[ref.teamProjectKey, ref.teamSpaceKey].filter(Boolean).join(" and ")} ground the interview questions.`
            : "Add the team's Jira project or Confluence space so questions reflect the team's real work."}
        </span>
        <span className="opacity-80">
          {graph?.state === "connected"
            ? `Teamwork Graph linked ${graph.items} work items to their assigned teams.`
            : graph?.state === "empty"
              ? "Teamwork Graph returned no matching work. Check team assignments and granted scopes."
              : graph?.state === "unavailable"
                ? "Teamwork Graph couldn’t load. Jira and Confluence sources are still available."
                : "Teamwork Graph is optional. Register a team assignment query to include it."}
        </span>
        <div className="mt-2">
          <Button
            small
            busy={refreshing}
            onClick={async () => {
              setRefreshing(true);
              try {
                await call("refreshTeamContext", { pageId, wiki });
                await reload();
              } finally {
                setRefreshing(false);
              }
            }}
          >
            {refreshing ? "Reading the team's work…" : "Refresh team context"}
          </Button>
        </div>
      </Notice>
      <section className="grid gap-3">
        <PanelHeader
          title="Candidates"
          subtitle={`${pipeline.candidates.length} linked to this role`}
        />
        <Table
          empty="No candidates yet. Link a Jira work item to this role from its Ribby panel."
          head={["Candidate", "Stage", "Prep", "Score", "Report"]}
          rows={pipeline.candidates.map((c) => ({
            key: c.issueId,
            cells: [
              <Link
                key="n"
                href={`${site}/browse/${c.issueKey}`}
              >{`${c.issueKey} ${c.name}`}</Link>,
              <Tag key="s">{c.stage}</Tag>,
              <StatusPill key="p" status={c.prep} />,
              scoreText(c.score),
              <ReportPill key="r" status={c.report} />,
            ],
          }))}
        />
      </section>
      <Footnote>Listed in Jira order, never ranked. Ribby drafts; people decide.</Footnote>
    </Panel>
  );
}

/** "Meets: …" / "Exceeds: …" / "Partly meets: …" on their own lines, the level in medium weight. */
function Descriptor({ text }: { text: string }) {
  return (
    <span className="grid gap-1">
      {text.split("\n").map((line, i) => {
        const m = /^([A-Z][a-z]+(?: [a-z]+)?):\s*(.*)$/.exec(line);
        return (
          <span key={i}>
            {m ? (
              <>
                <span className="font-medium text-ink">{m[1]}:</span>{" "}
                <span className="text-muted">{m[2]}</span>
              </>
            ) : (
              line
            )}
          </span>
        );
      })}
    </span>
  );
}
