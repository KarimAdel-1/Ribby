import { publishRubricForPage } from "@/server/atlassian/bridge";
import { pageParams, RubricPublishBody } from "@/server/atlassian/schemas";
import { withAtlassian } from "@/server/atlassian/with-atlassian";

export const dynamic = "force-dynamic";

/**
 * Publish the role's rubric, so interviews can be scheduled. People only, never the app. With
 * `competencies` (the rubric published in Forge), Ribby's copy is written from them first.
 */
export const POST = withAtlassian({
  permission: "roles.manage",
  params: pageParams,
  body: RubricPublishBody,
  handler: async ({ params, body, workspace, inWorkspace }) =>
    inWorkspace(({ scope }) =>
      publishRubricForPage(scope, workspace.role, params.pageId, body?.competencies),
    ),
});
