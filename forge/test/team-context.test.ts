import { describe, expect, it } from "vitest";
import { orderTeamContext } from "../src/shared/team-context";
import type { TeamContextItem } from "../src/shared/types";

function makeItems(kind: TeamContextItem["kind"], count: number): TeamContextItem[] {
  return Array.from({ length: count }, (_, index) => ({
    kind,
    title: `${kind}-${index}`,
    url: "",
    excerpt: "",
  }));
}

describe("ordering the team's interview context", () => {
  it("keeps Confluence and Graph in the prompt window when Jira fills it alone", () => {
    const work = makeItems("issue", 30);
    const pages = makeItems("page", 15);
    const graph = makeItems("team", 3);
    const people = makeItems("person", 8);
    const ordered = orderTeamContext(work, pages, graph, people);

    const promptWindow = ordered.slice(0, 12);
    expect(promptWindow).toContain(work[0]);
    expect(promptWindow).toContain(pages[0]);
    expect(promptWindow).toContain(graph[0]);
    expect(ordered.filter((item) => item.kind === "issue")).toEqual(work);
    expect(ordered.filter((item) => item.kind === "page")).toEqual(pages);
    expect(ordered).toHaveLength(50);
    expect(ordered.slice(48)).toEqual(people.slice(0, 2));
  });

  it("keeps all work evidence available when optional sources are missing", () => {
    const work = makeItems("issue", 20);
    const people = makeItems("person", 2);

    expect(orderTeamContext(work, [], [], people)).toEqual([...work, ...people]);
  });
});
