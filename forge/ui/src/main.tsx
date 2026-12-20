import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { router, view } from "@forge/bridge";
import "./styles.css";
import { Loading, ErrorNotice } from "./kit";
import { IssuePanel } from "./screens/IssuePanel";
import { RoleCard } from "./screens/RoleCard";
import { RoleAction } from "./screens/RoleAction";
import { AdminPage } from "./screens/AdminPage";
import { RibbyApp } from "./app/RibbyApp";
import { appUrl } from "./app/route";

type Ctx = {
  siteUrl?: string;
  localId?: string;
  extension?: {
    type?: string;
    issue?: { key?: string };
    project?: { key?: string };
    content?: { id?: string };
    space?: { key?: string };
  };
};

/** One bundle serves every module; the module's type picks the screen. */
function App() {
  const [ctx, setCtx] = useState<Ctx>();
  const [error, setError] = useState<string>();
  useEffect(() => {
    view.getContext().then(
      (c) => setCtx(c as Ctx),
      (e) => setError(String(e)),
    );
  }, []);
  if (error) return <ErrorNotice error={error} />;
  if (!ctx) return <Loading label="Loading Ribby…" />;
  const ext = ctx.extension ?? {};
  const site = ctx.siteUrl ?? "";
  const wiki = `${site}/wiki`;
  switch (ext.type) {
    // The Ribby app: one place for the whole hiring flow.
    case "jira:globalPage":
    case "jira:projectPage":
      return <RibbyApp site={site} />;
    // On a candidate's work item: where they are, and a button into the app.
    case "jira:issuePanel": {
      const openApp = (path: string) => {
        const url = appUrl(site, ctx.localId, path);
        void router.navigate(url).catch(() => router.open(url));
      };
      return ext.issue?.key ? (
        <div className="p-1">
          <IssuePanel issueKey={ext.issue.key} openApp={openApp} />
        </div>
      ) : (
        <Loading label="Loading Ribby…" />
      );
    }
    case "jira:adminPage":
      return <AdminPage site={site} localId={ctx.localId} />;
    case "macro":
      return ext.content?.id ? (
        <div className="p-1">
          <RoleCard pageId={ext.content.id} wiki={wiki} spaceKey={ext.space?.key} />
        </div>
      ) : (
        <Loading label="Loading the Ribby role…" />
      );
    case "confluence:contentAction":
      return <RoleAction pageId={ext.content?.id} wiki={wiki} spaceKey={ext.space?.key} />;
    default:
      // The local preview (no Jira around it) shows the app.
      return <RibbyApp site={site} />;
  }
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
