import { getApplication, getIssueLink, listStages } from "@ii/database";
import { DomainError, errors } from "@ii/shared";
import { matchStage } from "@/server/atlassian/status";
import { issueParams, StageBody } from "@/server/atlassian/schemas";
import { withAtlassian } from "@/server/atlassian/with-atlassian";
import { requireVisibleCandidate } from "@/server/services/candidates";
import { moveStage } from "@/server/services/stage-moves";

export const dynamic = "force-dynamic";

/**
 * A person moved the Jira work item: move the application to the pipeline stage with the same
 * or nearest name. Stage changes stay human-only (stage-moves.ts): this route only relays a move
 * a person made in Jira, so it is the second HTTP route allowed to call `moveStage`. Forge
 * triggers ("issue updated") call it without a user and are audited as the app (`allowApp`).
 */
export const POST = withAtlassian({
  permission: "pipeline.move",
  params: issueParams,
  body: StageBody,
  allowApp: true,
  handler: async ({ params, body, workspace, inWorkspace }) =>
    inWorkspace(async ({ scope }) => {
      const link = await getIssueLink(scope, params.issueId);
      if (!link) throw errors.notFound("Candidate");
      await requireVisibleCandidate(scope, workspace.role, link.candidateId);
      const application = await getApplication(scope, link.applicationId);
      if (!application) throw errors.notFound("Candidate");
      const stages = (await listStages(scope)).map((s) => ({
        id: s.id,
        key: s.key,
        label: s.label,
      }));
      const target = matchStage(body.statusName, stages);
      if (!target) {
        throw new DomainError("VALIDATION", "No pipeline stage matches this Jira status.", {
          in: "body",
          issues: [{ path: "statusName", message: "No pipeline stage has this or a similar name" }],
        });
      }
      // Already there (Jira sends the event again, or the status maps to the current stage).
      if (target.id !== application.stageId) {
        await moveStage(scope, workspace.role, application.id, { toStageId: target.id });
      }
      return { stage: target.label };
    }),
});
