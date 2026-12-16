import { rubricStatusFor, syncRole } from "@/server/atlassian/bridge";
import { RoleSyncBody } from "@/server/atlassian/schemas";
import { withAtlassian } from "@/server/atlassian/with-atlassian";

export const dynamic = "force-dynamic";

/**
 * Create or update the role behind a Confluence page. Two transactions on purpose: the rubric
 * drafter starts in its own transaction (WorkflowRunner.start), so the role it reads must be
 * committed first.
 */
export const POST = withAtlassian({
  permission: "roles.manage",
  body: RoleSyncBody,
  hints: (b) => ({ displayName: b.actor?.displayName }),
  handler: async ({ body, workspace, inWorkspace, requestId }) => {
    const synced = await inWorkspace(({ scope }) => syncRole(scope, workspace.role, body));
    const rubricStatus = await inWorkspace(({ scope }) =>
      rubricStatusFor(scope, workspace.role, synced.roleId, { draft: true, requestId }),
    );
    return { roleId: synced.roleId, requirementCount: synced.requirementCount, rubricStatus };
  },
});
