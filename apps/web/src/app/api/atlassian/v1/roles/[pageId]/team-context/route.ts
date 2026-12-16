import { storeTeamContext } from "@/server/atlassian/bridge";
import { pageParams, TeamContextBody } from "@/server/atlassian/schemas";
import { withAtlassian } from "@/server/atlassian/with-atlassian";

export const dynamic = "force-dynamic";

/** Replace the role's team context (issues, pages, goals, people, teams) with these items. */
export const POST = withAtlassian({
  permission: "roles.manage",
  params: pageParams,
  body: TeamContextBody,
  handler: async ({ params, body, workspace, inWorkspace }) =>
    inWorkspace(({ scope }) => storeTeamContext(scope, workspace.role, params.pageId, body.items)),
});
