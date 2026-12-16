import { rateForIssue } from "@/server/atlassian/bridge";
import { ratingParams, RatingBody } from "@/server/atlassian/schemas";
import { withAtlassian } from "@/server/atlassian/with-atlassian";

export const dynamic = "force-dynamic";

/** Confirm a rating as proposed, or change it with a reason (FR-604). People only, never the app. */
export const POST = withAtlassian({
  permission: "assessments.review",
  params: ratingParams,
  body: RatingBody,
  handler: async ({ params, body, workspace, inWorkspace }) =>
    inWorkspace(({ scope }) =>
      rateForIssue(scope, workspace.role, params.issueId, params.ratingId, body ?? {}),
    ),
});
