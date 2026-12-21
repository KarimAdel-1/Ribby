import { describe, expect, it } from "vitest";
import { nextStepOf } from "../src/shared/next-step";

describe("nextStepOf", () => {
  const row = (p: Partial<Parameters<typeof nextStepOf>[0]>) =>
    nextStepOf({ prep: "none", score: null, report: "none", ...p });

  it("walks the journey from preparing to an approved report", () => {
    expect(row({})).toBe("Prepare the interview");
    expect(row({ prep: "running" })).toMatch(/being written/);
    expect(row({ prep: "ready" })).toBe("Run the interview");
    expect(
      row({ prep: "ready", score: { value: 70, coverage: 1, draft: true }, report: "draft" }),
    ).toBe("Confirm the drafted ratings");
    expect(row({ prep: "ready", score: { value: 70, coverage: 1 }, report: "draft" })).toBe(
      "Approve the report",
    );
    expect(row({ prep: "ready", score: { value: 70, coverage: 1 }, report: "approved" })).toMatch(
      /^Nothing/,
    );
  });
});
