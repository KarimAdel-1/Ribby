import { pipelineView } from "@/server/atlassian/bridge";
import { pageParams } from "@/server/atlassian/schemas";
import { withAtlassian } from "@/server/atlassian/with-atlassian";

export const dynamic = "force-dynamic";

export const GET = withAtlassian({
  permission: "candidates.read",
  params: pageParams,
  handler: async ({ params, workspace, inWorkspace }) =>
    inWorkspace(({ scope }) => pipelineView(scope, workspace.role, params.pageId)),
});
