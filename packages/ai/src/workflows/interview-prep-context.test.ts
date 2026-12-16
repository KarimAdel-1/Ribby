import { describe, expect, it } from "vitest";
import { selectTeamContext } from "./interview-prep-context";

describe("interview team context selection", () => {
  it("keeps relevant Confluence and Graph sources when Jira dominates the input", () => {
    const issues = Array.from({ length: 30 }, (_, i) => ({
      id: `jira-${i}`,
      kind: "issue",
      text: "TypeScript services Kubernetes migration",
    }));
    const page = { id: "decision", kind: "page", text: "Kubernetes rollout decision" };
    const team = { id: "graph", kind: "team", text: "The team owns TypeScript services" };
    const otherPage = { id: "unrelated", kind: "page", text: "Office visitor parking" };

    const selected = selectTeamContext(
      [...issues, otherPage, page, team],
      ["Maintain TypeScript services in Kubernetes"],
    );
    expect(selected).toHaveLength(12);
    expect(selected.map((item) => item.id)).toContain(page.id);
    expect(selected.map((item) => item.id)).toContain(team.id);
    expect(selected.map((item) => item.id)).not.toContain(otherPage.id);
  });

  it("preserves collection order when the sources have no words in common with the role", () => {
    const chunks = [
      { id: "first", kind: "issue", text: "Document visitor parking" },
      { id: "second", kind: null, text: "Update the welcome booklet" },
    ];
    expect(selectTeamContext(chunks, ["Kubernetes"])).toEqual(
      chunks.map(({ id, text }) => ({ id, text })),
    );
  });
});
