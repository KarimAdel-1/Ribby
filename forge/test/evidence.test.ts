import { describe, expect, it, vi } from "vitest";
import { teamSourceLocator, visiblePlan } from "../src/shared/evidence";
import type { Brief } from "../src/shared/types";

const site = "https://example.atlassian.net";

describe("Jira interview evidence visibility", () => {
  it("only resolves Jira work items or Confluence pages on the current site", () => {
    expect(teamSourceLocator(`${site}/browse/WEB-15`, site)).toEqual({
      kind: "jira",
      id: "WEB-15",
    });
    expect(teamSourceLocator(`${site}/wiki/spaces/ENG/pages/123/Design`, site)).toEqual({
      kind: "confluence",
      id: "123",
    });
    expect(teamSourceLocator("https://another.atlassian.net/browse/WEB-15", site)).toBeNull();
    expect(teamSourceLocator(`${site}/wiki/search`, site)).toBeNull();
  });

  it("withholds text derived from unreadable sources and deduplicates access checks", async () => {
    const open = { kind: "team" as const, label: "Open policy", url: `${site}/browse/WEB-1` };
    const restricted = {
      kind: "team" as const,
      label: "Restricted project",
      url: `${site}/browse/WEB-2`,
      quote: "Private project excerpt",
    };
    const plan: Brief["plan"] = {
      status: "ready",
      unavailableSources: 1,
      items: [
        {
          question: "Ask about a past rollout",
          reason: "Use the open policy",
          competency: "Reliability",
          sources: [open],
          relatedSources: [open, restricted],
        },
        {
          question: "Ask about the private project",
          reason: "Private project excerpt",
          competency: "Reliability",
          sources: [restricted],
        },
      ],
    };
    const canRead = vi.fn(async ({ id }: { id: string }) => id === "WEB-1");
    const result = await visiblePlan(plan, site, canRead);

    expect(result.unavailableSources).toBe(2);
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.relatedSources).toEqual([open]);
    expect(JSON.stringify(result)).not.toContain("Private project excerpt");
    expect(canRead).toHaveBeenCalledTimes(2);
  });
});
