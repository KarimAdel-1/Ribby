import type { Status } from "../../../src/shared/types";

/** The score is never shown without its coverage: a high score on little evidence isn't strong. */
export function scoreText(
  score: { value: number | null; coverage: number } | null | undefined,
): string {
  if (!score || score.value === null) return "Not assessed";
  return `${Math.round(score.value)} / 100 · ${Math.round(score.coverage * 100)}% covered`;
}

export const isWorking = (s: Status) => s === "queued" || s === "running";

/** Ribby's rating levels and their points (packages/shared/src/scoring.ts). */
export const LEVELS = [
  { points: 25, label: "Below" },
  { points: 50, label: "Partially meets" },
  { points: 75, label: "Meets" },
  { points: 100, label: "Exceeds" },
] as const;

export function levelLabel(points: number | null | undefined): string {
  if (points === null || points === undefined) return "Not assessed";
  return LEVELS.find((l) => l.points === points)?.label ?? `${points} points`;
}

/** Weights are relative (e.g. 3, 2, 1); show each as its share of the total. */
export function weightShare(weight: number, all: readonly { weight: number }[]): string {
  const total = all.reduce((n, x) => n + x.weight, 0);
  return total > 0 ? `${Math.round((weight / total) * 100)}%` : "–";
}
