import { compareView } from "@/server/atlassian/bridge";
import { CompareBody, pageParams } from "@/server/atlassian/schemas";
import { withAtlassian } from "@/server/atlassian/with-atlassian";

export const dynamic = "force-dynamic";

/** The comparison grid of confirmed ratings and, with AI on, a summary of differences (no winner). */
export const POST = withAtlassian({
  permission: "candidates.read",
  params: pageParams,
  body: CompareBody,
  handler: async ({ params, body, workspace, inWorkspace }) =>
    inWorkspace(({ scope }) => compareView(scope, workspace.role, params.pageId, body.issueIds)),
});
