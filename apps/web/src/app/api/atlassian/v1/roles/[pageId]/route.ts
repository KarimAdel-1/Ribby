import { roleView } from "@/server/atlassian/bridge";
import { pageParams } from "@/server/atlassian/schemas";
import { withAtlassian } from "@/server/atlassian/with-atlassian";

export const dynamic = "force-dynamic";

export const GET = withAtlassian({
  permission: "roles.read",
  params: pageParams,
  handler: async ({ params, workspace, inWorkspace }) =>
    inWorkspace(({ scope }) => roleView(scope, workspace.role, params.pageId)),
});
