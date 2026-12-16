import { assessmentView } from "@/server/atlassian/bridge";
import { issueParams } from "@/server/atlassian/schemas";
import { withAtlassian } from "@/server/atlassian/with-atlassian";

export const dynamic = "force-dynamic";

/** The human-review step for the Jira panel; what's shown follows the web app's own rules. */
export const GET = withAtlassian({
  permission: "assessments.read",
  params: issueParams,
  handler: async ({ params, workspace, inWorkspace }) =>
    inWorkspace(({ scope }) => assessmentView(scope, workspace.role, params.issueId)),
});
