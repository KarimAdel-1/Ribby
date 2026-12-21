import type { PipelineRow } from "./types";

/** What the hiring team does next for a candidate, in words Rovo can repeat. */
export function nextStepOf(c: Pick<PipelineRow, "prep" | "score" | "report">): string {
  if (c.report === "approved") return "Nothing: the report is approved";
  if (c.report === "draft" && !c.score?.draft) return "Approve the report";
  if (c.score?.draft) return "Confirm the drafted ratings";
  if (c.prep === "queued" || c.prep === "running")
    return "Wait: the interview plan is being written";
  if (c.prep !== "ready") return "Prepare the interview";
  return "Run the interview";
}
