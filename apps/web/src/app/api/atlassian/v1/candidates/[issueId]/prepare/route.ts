import { prepare, prepSources, reviewTeamQuestion } from "@/server/atlassian/bridge";
import { issueParams, PrepareBody, ReviewTeamQuestionBody } from "@/server/atlassian/schemas";
import { withAtlassian } from "@/server/atlassian/with-atlassian";

export const dynamic = "force-dynamic";

export const GET = withAtlassian({
  permission: "plans.edit",
  params: issueParams,
  handler: async ({ params, workspace, inWorkspace }) =>
    inWorkspace(({ scope }) => prepSources(scope, workspace.role, params.issueId)),
});

/** Queue the interview plan (or, before any interview, the CV analysis). */
export const POST = withAtlassian({
  permission: "plans.edit",
  params: issueParams,
  body: PrepareBody,
  handler: async ({ params, body, workspace, inWorkspace, requestId }) =>
    inWorkspace(({ scope }) =>
      prepare(scope, workspace.role, params.issueId, requestId, body.readableTeamChunkIds, body),
    ),
});

export const PATCH = withAtlassian({
  permission: "plans.edit",
  params: issueParams,
  body: ReviewTeamQuestionBody,
  handler: async ({ params, body, workspace, inWorkspace }) =>
    inWorkspace(({ scope }) => reviewTeamQuestion(scope, workspace.role, params.issueId, body)),
});
