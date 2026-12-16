import { acceptAllForIssue } from "@/server/atlassian/bridge";
import { AcceptAllBody, issueParams } from "@/server/atlassian/schemas";
import { withAtlassian } from "@/server/atlassian/with-atlassian";

export const dynamic = "force-dynamic";

/** "Accept all": only once every rating was opened (FR-611). People only, never the app. */
export const POST = withAtlassian({
  permission: "assessments.review",
  params: issueParams,
  body: AcceptAllBody,
  handler: async ({ params, body, workspace, inWorkspace }) =>
    inWorkspace(({ scope }) =>
      acceptAllForIssue(scope, workspace.role, params.issueId, body?.opened ?? []),
    ),
});
