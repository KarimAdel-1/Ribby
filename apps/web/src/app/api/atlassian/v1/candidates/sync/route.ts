import { syncCandidate } from "@/server/atlassian/bridge";
import { CANDIDATE_SYNC_MAX_BYTES, CandidateSyncBody } from "@/server/atlassian/schemas";
import { withAtlassian } from "@/server/atlassian/with-atlassian";

export const dynamic = "force-dynamic";

/**
 * Create or update the candidate and application behind a Jira work item and store its CV.
 * Also called by Forge triggers (issue created/updated) with no user: those act as the
 * installation's "Ribby for Jira" user (`allowApp`).
 */
export const POST = withAtlassian({
  permission: "candidates.manage",
  body: CandidateSyncBody,
  maxBodyBytes: CANDIDATE_SYNC_MAX_BYTES,
  allowApp: true,
  hints: (b) => ({ displayName: b.actor?.displayName }),
  handler: async ({ body, workspace, inWorkspace }) => {
    const res = await inWorkspace(({ scope, onRollback }) =>
      syncCandidate(scope, workspace.role, body, onRollback),
    );
    return { applicationId: res.applicationId, cvStatus: res.cvStatus };
  },
});
