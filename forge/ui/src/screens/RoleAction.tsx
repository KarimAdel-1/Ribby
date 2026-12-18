import { useState } from "react";
import { Muted, Notice, Panel, Pill } from "../kit";
import { Icon, type IconName } from "../icons";
import { LogoMark } from "../logo";
import { RoleSetup } from "./RoleSetup";

const HOW: { icon: IconName; text: string }[] = [
  { icon: "doc", text: "Reads this page's requirements" },
  { icon: "scale", text: "Drafts a rubric with weights" },
  { icon: "check", text: "You review and publish it" },
];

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
  if (!pageId)
    return (
      <div className="p-4">
        <Muted>Open this from a Confluence page.</Muted>
      </div>
    );
  return (
    <div className="p-3 sm:p-4">
      <Panel className="grid gap-5 p-5 sm:p-6">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-accent-soft">
              <LogoMark className="h-6 w-6" />
            </span>
            <div className="min-w-0">
              <h2 className="m-0 text-[17px] font-medium tracking-[-0.01em] text-ink">
                {done ? "This page is now a Ribby role" : "Use this page as a Ribby role"}
              </h2>
              <p className="m-0 mt-0.5 text-[12px] text-subtle">
                {done
                  ? "The rubric is a draft until a person publishes it."
                  : "The job description becomes the interview rubric."}
              </p>
            </div>
          </div>
          {done && <Pill tone="green">Role created</Pill>}
        </header>

        {done ? (
          <Notice tone="success" title={`${done.requirementCount} requirements found`}>
            <span>
              {done.teamItems
                ? `${done.teamItems} items of the team's work were added as context. `
                : ""}
              Insert the “Ribby role” macro on this page to review and publish the rubric and see
              the candidates. Link candidates from their Jira work items.
            </span>
          </Notice>
        ) : (
          <>
            <ol className="m-0 grid list-none gap-2 p-0 sm:grid-cols-3">
              {HOW.map((h, i) => (
                <li
                  key={h.text}
                  className="flex items-center gap-2.5 rounded-2xl bg-canvas px-3.5 py-3 text-[12.5px] text-ink"
                >
                  <span className="grid size-7 shrink-0 place-items-center rounded-full bg-white text-accent-strong">
                    <Icon name={h.icon} className="h-4 w-4" />
                  </span>
                  <span>
                    <span className="text-subtle tabular-nums">{i + 1}. </span>
                    {h.text}
                  </span>
                </li>
              ))}
            </ol>
            <RoleSetup pageId={pageId} wiki={wiki} spaceKey={spaceKey} onDone={setDone} />
          </>
        )}
      </Panel>
    </div>
  );
}
