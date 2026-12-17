import { useState } from "react";
import { Muted, Notice, Panel, PanelHeader } from "../kit";
import { LogoMark } from "../logo";
import { RoleSetup } from "./RoleSetup";

/** ••• → "Use as Ribby role" on any Confluence page. */
export function RoleAction({
  pageId,
  wiki,
  spaceKey,
}: {
  pageId?: string;
  wiki: string;
  spaceKey?: string;
}) {
  const [done, setDone] = useState<{ requirementCount: number; teamItems: number }>();
  if (!pageId) return <Muted>Open this from a Confluence page.</Muted>;
  return (
    <div className="p-4">
      <Panel>
        <PanelHeader
          title={
            <span className="flex items-center gap-2">
              <LogoMark className="h-6 w-6" />
              {done ? "Role created" : "Use as Ribby role"}
            </span>
          }
        />
        <div className="px-5 pb-5">
          {done ? (
            <Notice tone="success" title="This page is now a Ribby role">
              <span>
                {done.requirementCount} requirements found
                {done.teamItems ? `, ${done.teamItems} items of team context added` : ""}.
              </span>
              <span>
                Insert the “Ribby role” macro on the page to see the rubric and candidates here.
                Link candidates from their Jira work items.
              </span>
            </Notice>
          ) : (
            <RoleSetup pageId={pageId} wiki={wiki} spaceKey={spaceKey} onDone={setDone} />
          )}
        </div>
      </Panel>
    </div>
  );
}
