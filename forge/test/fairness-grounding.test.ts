import { describe, expect, it } from "vitest";
import { DATA_RULES, PRONOUN_RULE, plainRoles } from "../src/backend/pipeline";
import { isTeamWorkPage } from "../src/shared/team-context";

describe("team context pages", () => {
  const roles = new Set(["100", "200"]);

  it("keeps the team's own pages", () => {
    expect(isTeamWorkPage({ id: "300", title: "Payments router rollout plan" }, roles)).toBe(true);
  });

  it("leaves out every role Ribby manages, not only the one being planned", () => {
    expect(isTeamWorkPage({ id: "200", title: "Senior Payments Engineer" }, roles)).toBe(false);
  });

  it("leaves out other candidates' interview reports", () => {
    expect(
      isTeamWorkPage(
        { id: "400", title: "Interview report · Leo Hart · RIBDEMO-21 · 20 Dec 2026" },
        roles,
      ),
    ).toBe(false);
  });
});

describe("how the candidate is referred to", () => {
  it("every CV and plan prompt carries the pronoun rule", () => {
    expect(DATA_RULES).toContain(PRONOUN_RULE);
    expect(PRONOUN_RULE).toMatch(/never "he", "she"/);
  });

  it("writes the transcript's speaker labels as ordinary nouns in prose", () => {
    expect(plainRoles("The Candidate described the API. Candidate noted a gap.")).toBe(
      "The candidate described the API. Candidate noted a gap.",
    );
    expect(plainRoles("They answered the Interviewer's questions.")).toBe(
      "They answered the interviewer's questions.",
    );
  });
});
