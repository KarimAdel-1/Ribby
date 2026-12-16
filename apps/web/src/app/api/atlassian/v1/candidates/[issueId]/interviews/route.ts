import {
  analyseSampleInterview,
  recordSampleInterview,
  scheduleForIssue,
} from "@/server/atlassian/bridge";
import { InterviewBody, issueParams, SampleInterviewBody } from "@/server/atlassian/schemas";
import { withAtlassian } from "@/server/atlassian/with-atlassian";

export const dynamic = "force-dynamic";

/** Schedule an interview; the interviewer defaults to the person calling. */
export const POST = withAtlassian({
  permission: "interviews.manage",
  params: issueParams,
  body: InterviewBody,
  handler: async ({ params, body, workspace, user, inWorkspace }) =>
    inWorkspace(({ scope }) =>
      scheduleForIssue(scope, workspace.role, {
        issueId: params.issueId,
        ...body,
        actorUserId: user.id,
      }),
    ),
});

/** Complete the fictional browsing experience with the standard scorecard and review. */
export const PUT = withAtlassian({
  permission: "interviews.manage",
  params: issueParams,
  body: SampleInterviewBody,
  handler: async ({ params, body, user, workspace, inWorkspace, requestId }) => {
    const id = await inWorkspace(({ scope }) =>
      recordSampleInterview(scope, workspace.role, params.issueId, body.transcript, user.id),
    );
    return inWorkspace(({ scope }) => analyseSampleInterview(scope, workspace.role, id, requestId));
  },
});
