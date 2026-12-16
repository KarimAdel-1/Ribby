import { publishRubricForPage } from "@/server/atlassian/bridge";
import { pageParams } from "@/server/atlassian/schemas";
import { withAtlassian } from "@/server/atlassian/with-atlassian";

export const dynamic = "force-dynamic";

/** Publish the role's draft rubric, so interviews can be scheduled. People only, never the app. */
export const POST = withAtlassian({
  permission: "roles.manage",
  params: pageParams,
  handler: async ({ params, workspace, inWorkspace }) =>
    inWorkspace(({ scope }) => publishRubricForPage(scope, workspace.role, params.pageId)),
});
