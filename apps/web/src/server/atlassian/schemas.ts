import { CV_MAX_BYTES, PLANNED_DURATION_MAX, PLANNED_DURATION_MIN } from "@ii/shared";
import { z } from "zod";
import { atlassianId } from "./with-atlassian";

/**
 * Request bodies of the Atlassian bridge (docs/codegeist/forge-bridge-api.md). Unknown keys are
 * dropped rather than refused, so a newer Forge app can send more than this server reads. Nothing
 * here identifies the tenant or the user: that comes from the token.
 */

const httpsUrl = z
  .url()
  .max(2_000)
  .refine((u) => u.startsWith("https://") || u.startsWith("http://localhost"), "Use an https URL");

export const Actor = z.object({ displayName: z.string().max(200).optional() }).optional();

export const InstallBody = z.object({ siteUrl: httpsUrl.optional(), actor: Actor }).default({});

export const RoleSyncBody = z.object({
  pageId: atlassianId,
  title: z.string().trim().min(1).max(255),
  url: httpsUrl,
  bodyText: z.string().max(200_000).default(""),
  actor: Actor,
});

/**
 * The rubric the interviewer reviewed and published in Forge. Ribby keeps a copy for the live
 * prompts, so the live interview runs on the same competencies as the scoring.
 */
export const RubricPublishBody = z
  .object({
    competencies: z
      .array(
        z.object({
          name: z.string().trim().min(2).max(100),
          weight: z.number().min(0).max(100),
          description: z.string().trim().max(1_000).default(""),
        }),
      )
      .max(20)
      .optional(),
  })
  .optional();

export const TeamContextBody = z.object({
  items: z
    .array(
      z.object({
        kind: z.enum(["issue", "page", "goal", "person", "team", "graph"]),
        title: z.string().trim().min(1).max(300),
        url: httpsUrl,
        excerpt: z.string().trim().max(1_500).default(""),
      }),
    )
    .max(50),
});

export const CompareBody = z.object({
  // The contract allows up to 6; Ribby's comparison grid holds 5 (ComparisonRequest, spec 03).
  issueIds: z
    .array(atlassianId)
    .min(2)
    .max(5)
    .refine((xs) => new Set(xs).size === xs.length, "Pick different candidates"),
});

/** Base64 of the largest CV Ribby accepts, plus room for the rest of the body. */
export const CANDIDATE_SYNC_MAX_BYTES = Math.ceil((CV_MAX_BYTES * 4) / 3) + 64_000;

export const CandidateSyncBody = z.object({
  issueId: atlassianId,
  issueKey: z.string().trim().min(1).max(64),
  url: httpsUrl,
  name: z.string().trim().min(1).max(200),
  email: z.string().trim().max(254).nullable().optional(),
  rolePageId: atlassianId,
  statusName: z.string().trim().max(100).optional(),
  cv: z
    .object({
      fileName: z.string().max(255),
      contentType: z.string().max(200),
      base64: z
        .string()
        .min(1)
        .max(Math.ceil((CV_MAX_BYTES * 4) / 3) + 8),
    })
    .optional(),
  actor: Actor,
});

export const StageBody = z.object({ statusName: z.string().trim().min(1).max(100) });

export const PrepareBody = z
  .object({
    readableTeamChunkIds: z.array(z.uuid()).max(50).default([]),
    followUpRatingId: z.uuid().optional(),
    proposeForItemId: z.uuid().optional(),
  })
  .prefault({});

export const ReviewTeamQuestionBody = z.strictObject({
  runId: z.uuid(),
  revision: z.int().min(1),
  decision: z.enum(["apply", "dismiss"]),
  readableTeamChunkIds: z.array(z.uuid()).max(50),
});

export const InterviewBody = z.object({
  startsAt: z.iso.datetime({ offset: true }),
  durationMinutes: z.int().min(PLANNED_DURATION_MIN).max(PLANNED_DURATION_MAX),
  interviewerAccountId: z.string().trim().min(1).max(128).optional(),
});

export const SampleInterviewBody = z.object({
  transcript: z.string().trim().min(20).max(12_000),
});

export const pageParams = z.object({ pageId: atlassianId });
export const issueParams = z.object({ issueId: atlassianId });
export const ratingParams = z.object({ issueId: atlassianId, ratingId: z.uuid() });

/** No `rating`: confirm the proposed level. A number: that level's points. null: not assessed. */
export const RatingBody = z
  .strictObject({
    rating: z.int().nullable().optional(),
    reason: z.string().trim().min(3).max(500).optional(),
  })
  .optional();

/** The ratings the panel showed opened (FR-611), recorded before "accept all". */
export const AcceptAllBody = z
  .strictObject({ opened: z.array(z.uuid()).max(50).optional() })
  .optional();

export const ApproveBody = z.strictObject({ revision: z.int().min(1).optional() }).optional();
