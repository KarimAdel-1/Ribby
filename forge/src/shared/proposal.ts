import type { RatingLevel } from "./scoring";

/**
 * What a passage of the interview contains. The model only LABELS text (it does not judge a person);
 * this file turns the labels into a proposed level with plain code, so the proposal is repeatable and
 * explainable. A person confirms or changes every level.
 */
export type Passage = {
  quote: string;
  /** Describes a specific situation (a project, an incident, a decision), not a general statement. */
  example: boolean;
  /** Says what the speaker themselves did. */
  action: boolean;
  /** Says what happened as a result, or how it was checked. */
  result: boolean;
  /** Names a limit, a trade-off, a thing not done, or something they would change. */
  limits: boolean;
};

export type Proposal = { level: Exclude<RatingLevel, "below">; reason: string };

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * No passages: not assessed. Otherwise:
 *   exceeds         at least two passages with an example, an action and a result, and a stated limit
 *   meets           at least one passage with an example, an action and a result
 *   partially_meets anything less (general statements, or an example without its result)
 * Ribby never proposes "below": only a person can say that.
 */
export function proposeLevel(passages: Passage[]): Proposal {
  if (!passages.length)
    return { level: "not_assessed", reason: "The interview didn't cover this." };
  const strong = passages.filter((p) => p.example && p.action && p.result).length;
  const limits = passages.filter((p) => p.limits).length;
  const examples = passages.filter((p) => p.example).length;
  const limitNote = limits
    ? ` They also named ${plural(limits, "limit or trade-off", "limits or trade-offs")} of their own approach.`
    : "";
  if (strong >= 2 && limits >= 1)
    return {
      level: "exceeds",
      reason: `${plural(strong, "passage describes", "passages describe")} a specific example, what they did and the result.${limitNote}`,
    };
  if (strong >= 1)
    return {
      level: "meets",
      reason: `${plural(strong, "passage describes", "passages describe")} a specific example, what they did and the result.${limitNote}`,
    };
  return {
    level: "partially_meets",
    reason: examples
      ? `A specific example was given, but without both what they did and the result.${limitNote}`
      : `General statements only; no specific example with an action and a result.${limitNote}`,
  };
}
