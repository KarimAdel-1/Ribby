import { approveReportForIssue } from "@/server/atlassian/bridge";
import { ApproveBody, issueParams } from "@/server/atlassian/schemas";
import { withAtlassian } from "@/server/atlassian/with-atlassian";

export const dynamic = "force-dynamic";

/** Approve the report (every rating confirmed first); it's then frozen. People only. */
export const POST = withAtlassian({
  permission: "assessments.review",
  params: issueParams,
  body: ApproveBody,
  handler: async ({ params, body, workspace, inWorkspace }) =>
    inWorkspace(({ scope }) =>
      approveReportForIssue(scope, workspace.role, params.issueId, body?.revision),
    ),
});
