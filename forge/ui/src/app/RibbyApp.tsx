import { useEffect, useState } from "react";
import { requestJira } from "@forge/bridge";
import { Shell } from "./Shell";
import { RouterProvider, useRoute } from "./route";
import { Candidates, Dashboard, Interviews, NewRole, Reports, Roles } from "./screens";
import { AddCandidate, CandidatePage, RoleDetail } from "./detail";
import { QuestionBank } from "./bank";

/** Ribby as one app inside Jira: the web app's dashboard, candidates, roles, interviews and reports. */
export function RibbyApp({ site }: { site: string }) {
  const name = useDisplayName();
  return (
    <RouterProvider>
      <Shell name={name}>
        <Screen site={site} firstName={name?.split(" ")[0]} />
      </Shell>
    </RouterProvider>
  );
}

function useDisplayName() {
  const [name, setName] = useState<string>();
  useEffect(() => {
    requestJira("/rest/api/3/myself")
      .then((r) => (r.ok ? r.json() : null))
      .then((me: { displayName?: string } | null) => setName(me?.displayName))
      .catch(() => {});
  }, []);
  return name;
}

function Screen({ site, firstName }: { site: string; firstName?: string }) {
  const { path } = useRoute();
  const parts = path.split("?")[0]!.split("/").filter(Boolean);
  const [section, id, sub] = parts;
  switch (section) {
    case undefined:
      return <Dashboard firstName={firstName} />;
    case "candidates":
      if (id === "new") return <AddCandidate rolePageId={sub} />;
      return id ? (
        <CandidatePage issueKey={decodeURIComponent(id)} tab={sub} site={site} />
      ) : (
        <Candidates />
      );
    case "roles":
      if (id === "new") return <NewRole />;
      return id ? <RoleDetail pageId={id} site={site} /> : <Roles />;
    case "interviews":
      return <Interviews />;
    case "reports":
      return <Reports />;
    case "questions":
      return <QuestionBank />;
    default:
      return <Dashboard firstName={firstName} />;
  }
}
