import { z } from "zod";
import { errors } from "@ii/shared";
import { liveTranscript, startLive } from "@/server/atlassian/live";
import { issueParams } from "@/server/atlassian/schemas";
import { withAtlassian } from "@/server/atlassian/with-atlassian";

export const dynamic = "force-dynamic";

const StartBody = z.object({ interviewId: z.uuid().optional() });

/** Start a live interview in Ribby desktop: `{ interviewId, desktopUrl }` (signs the app in). */
export const POST = withAtlassian({
  permission: "interviews.manage",
  params: issueParams,
  body: StartBody,
  handler: async ({ params, body, user, workspace, db, inWorkspace }) =>
    inWorkspace(({ scope }) =>
      startLive(scope, db, workspace.role, {
        issueId: params.issueId,
        actorUserId: user.id,
        interviewId: body.interviewId,
      }),
    ),
});

/** `?interviewId=`: the latest session's state, and its transcript once it has ended. */
export const GET = withAtlassian({
  permission: "interviews.manage",
  params: issueParams,
  handler: async ({ req, params, workspace, inWorkspace }) => {
    const interviewId = z.uuid().safeParse(new URL(req.url).searchParams.get("interviewId"));
    if (!interviewId.success) throw errors.validation({ interviewId: "required" });
    return inWorkspace(({ scope }) =>
      liveTranscript(scope, workspace.role, {
        issueId: params.issueId,
        interviewId: interviewId.data,
      }),
    );
  },
});
