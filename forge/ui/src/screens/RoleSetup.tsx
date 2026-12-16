import { useState } from "react";
import { Button, ErrorNotice, Input, Label, Muted, Select } from "../kit";
import { call, useAction, useCall } from "../lib/api";

type Project = { id: string; key: string; name: string };

/**
 * Turn a Confluence page into a Ribby role. The page's text becomes the requirements; the team's
 * Jira project and Confluence space become the context Ribby grounds interview questions in.
 */
export function RoleSetup(props: {
  pageId: string;
  wiki: string;
  spaceKey?: string;
  onDone: (res: { requirementCount: number; teamItems: number }) => void;
}) {
  const projects = useCall<Project[]>("projects", {});
  const [project, setProject] = useState("");
  const [space, setSpace] = useState("");
  const { busy, error, run } = useAction();

  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        void run(async () =>
          props.onDone(
            await call("useAsRole", {
              pageId: props.pageId,
              wiki: props.wiki,
              spaceKey: props.spaceKey,
              teamProjectKey: project || undefined,
              teamSpaceKey: space.trim() || props.spaceKey,
            }),
          ),
        );
      }}
    >
      <Muted>
        Ribby reads this page as the job description: its requirements become the interview rubric.
        Tell it where the hiring team works and its questions will reflect what the team is really
        building.
      </Muted>
      <div>
        <Label htmlFor="team-project">The team's Jira project</Label>
        <Select
          id="team-project"
          placeholder={projects.loading ? "Loading projects…" : "Optional"}
          value={project}
          onChange={setProject}
          options={(projects.data ?? []).map((p) => ({
            label: `${p.name} (${p.key})`,
            value: p.key,
          }))}
        />
        {projects.error && (
          <Muted>
            Couldn't list Jira projects ({projects.error}). You can still continue without one.
          </Muted>
        )}
      </div>
      <div>
        <Label htmlFor="team-space">The team's Confluence space key</Label>
        <Input
          id="team-space"
          placeholder={props.spaceKey ?? "e.g. ENG"}
          value={space}
          onChange={(e) => setSpace(e.target.value)}
        />
      </div>
      {error && <ErrorNotice error={error} />}
      <div>
        <Button type="submit" variant="primary" busy={busy}>
          {busy ? "Reading the page and the team's work…" : "Use as Ribby role"}
        </Button>
      </div>
    </form>
  );
}
