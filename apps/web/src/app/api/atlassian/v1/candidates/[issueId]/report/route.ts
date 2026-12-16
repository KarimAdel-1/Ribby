import { reportView } from "@/server/atlassian/bridge";
import { issueParams } from "@/server/atlassian/schemas";
import { withAtlassian } from "@/server/atlassian/with-atlassian";

export const dynamic = "force-dynamic";

/** The report as Markdown for Confluence; a draft says it isn't reviewed. */
export const GET = withAtlassian({
  permission: "assessments.read",
  params: issueParams,
  handler: async ({ params, workspace, inWorkspace }) =>
    inWorkspace(({ scope }) => reportView(scope, workspace.role, params.issueId)),
});
