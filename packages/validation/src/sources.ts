import { ANCHOR_LEVELS } from "@ii/shared";
import { z } from "zod";
import { ProfileFactId } from "./api/candidates";

/**
 * The one `SourceRef` and `KeyPoint` (spec 05 design "Shared contracts"). Every plan item cites
 * at least one of these. Spec 06 adds its `transcript` member to this union for live panels.
 * `kb_chunk` is a plan kind too: the prep question writer may cite a role's team-context
 * document, and the validator keeps such a source only when the chunk is stored and the quote is
 * in its text. Strict objects: an unknown key is an error, never silently dropped.
 */

/** A CV fact. `quote` and the span are set by code from the located quote (Req 5.4). */
export const CvSourceRef = z
  .strictObject({
    kind: z.literal("cv"),
    factId: ProfileFactId,
    quote: z.string().min(1).max(400),
    charStart: z.int().min(0).optional(),
    charEnd: z.int().min(1).optional(),
  })
  .refine(
    (s) =>
      (s.charStart === undefined) === (s.charEnd === undefined) &&
      (s.charStart === undefined || s.charEnd! > s.charStart),
    "A CV span needs both ends, with charEnd after charStart",
  );

/** A `job_requirements` row. */
export const RequirementSourceRef = z.strictObject({
  kind: z.literal("requirement"),
  requirementId: z.uuid(),
});

/** A `rubric_competencies` row; `anchorLevel` when a key point cites an anchor. */
export const CompetencySourceRef = z.strictObject({
  kind: z.literal("competency"),
  competencyId: z.uuid(),
  anchorLevel: z.enum(ANCHOR_LEVELS).optional(),
});

/** An `interview_plan_items` row (carry-over from an earlier round). */
export const PlanItemSourceRef = z.strictObject({
  kind: z.literal("plan_item"),
  planItemId: z.uuid(),
});

/** An approved report (FR-403). Reports come with spec 03; until then the validator drops these. */
export const PreviousReportSourceRef = z.strictObject({
  kind: z.literal("previous_report"),
  reportId: z.uuid(),
});

/** A stored `kb_chunks` row; `quote` is checked against the chunk's text by code. */
export const KbChunkSourceRef = z.strictObject({
  kind: z.literal("kb_chunk"),
  chunkId: z.uuid(),
  quote: z.string().min(1).max(400),
});

export const SourceRef = z.discriminatedUnion("kind", [
  CvSourceRef,
  RequirementSourceRef,
  CompetencySourceRef,
  PlanItemSourceRef,
  PreviousReportSourceRef,
  KbChunkSourceRef,
]);
export type SourceRef = z.infer<typeof SourceRef>;
export type SourceKind = SourceRef["kind"];
export const SOURCE_KINDS = [
  "cv",
  "requirement",
  "competency",
  "plan_item",
  "previous_report",
  "kb_chunk",
] as const satisfies readonly SourceKind[];

/** "What a good answer includes" (FR-407). At most 25 words too, checked in code. */
export const KeyPoint = z.strictObject({
  text: z.string().min(1).max(160),
  sources: z.array(SourceRef).min(1).max(3),
});
export type KeyPoint = z.infer<typeof KeyPoint>;
