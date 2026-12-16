import { briefView } from "@/server/atlassian/bridge";
import { issueParams } from "@/server/atlassian/schemas";
import { withAtlassian } from "@/server/atlassian/with-atlassian";

export const dynamic = "force-dynamic";

export const GET = withAtlassian({
  permission: "candidates.read",
  params: issueParams,
  handler: async ({ params, workspace, inWorkspace }) =>
    inWorkspace(({ scope }) => briefView(scope, workspace.role, params.issueId)),
});
