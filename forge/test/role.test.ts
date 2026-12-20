import { describe, expect, it } from "vitest";
import {
  descriptorFor,
  describeCompetency,
  draftCompetencies,
  jobPageStorage,
  parseRequirements,
} from "../src/shared/role";
import { storageToText } from "../src/shared/text";

describe("rubric descriptors", () => {
  it("says what good looks like instead of repeating the requirement", () => {
    const [c] = draftCompetencies([
      { text: "Kafka partitioning, event contracts and consumer replay.", priority: "must" },
    ]);
    expect(c!.description).not.toBe(c!.name);
    expect(c!.description).toContain(
      "their work on Kafka partitioning, event contracts and consumer replay,",
    );
    expect(c!.description.split("\n")).toHaveLength(3);
  });

  it("keeps names and reads verb-led requirements naturally", () => {
    expect(describeCompetency("PostgreSQL schema design")).toContain(
      "work on PostgreSQL schema design,",
    );
    expect(describeCompetency("TypeScript services")).toContain("work on TypeScript services,");
    expect(describeCompetency("Event-driven system design.")).toContain(
      "work on Event-driven system design,",
    );
    expect(describeCompetency("Explain how a trade-off affects recovery.")).toContain(
      "a specific time they had to explain how a trade-off affects recovery,",
    );
  });

  it("upgrades older rubrics that stored the requirement as the description", () => {
    const req = "PostgreSQL schema design, indexing, and online migrations";
    expect(descriptorFor(req, req)).toBe(describeCompetency(req));
    expect(descriptorFor(`${req.slice(0, 20)}...`, req)).toBe(describeCompetency(req));
  });

  it("keeps a descriptor a person already wrote", () => {
    expect(
      descriptorFor("Communication", "Explains decisions in writing with options considered."),
    ).toBe("Explains decisions in writing with options considered.");
  });

  it("never proposes rejecting or ranking", () => {
    expect(describeCompetency("Event-driven system design")).not.toMatch(/reject|hire|rank|below/i);
  });
});

describe("a job written in Ribby", () => {
  it("writes a page whose requirements read back the same", () => {
    const storage = jobPageStorage({
      title: "Senior Software Engineer",
      description: "Join the payments team.\n\nYou'll own the API & its reliability.",
      requirements: [
        { text: "Go on Kubernetes", priority: "must" },
        { text: "Postgres <schema> design", priority: "must" },
        { text: "Kafka", priority: "nice" },
      ],
      details: { seniority: "Senior", location: "Hybrid" },
    });
    expect(storage).toContain("&lt;schema&gt;");
    expect(parseRequirements(storageToText(storage))).toEqual([
      { text: "Go on Kubernetes", priority: "must" },
      { text: "Postgres <schema> design", priority: "must" },
      { text: "Kafka", priority: "nice" },
    ]);
  });
});

describe("editing requirements on the job page", () => {
  it("replaces only the requirement sections and keeps the rest of the page", async () => {
    const { replaceRequirements } = await import("../src/shared/role");
    const page =
      "<h2>About the role</h2><p>Payments.</p><h2>Requirements</h2><ul><li><p>Go</p></li></ul>" +
      "<h2>Nice to have</h2><ul><li><p>Kafka</p></li></ul><h2>Benefits</h2><p>Snacks</p>";
    const next = replaceRequirements(page, [
      { text: "Postgres at scale", priority: "must" },
      { text: "Fintech & cards", priority: "nice" },
    ]);
    expect(next).toBe(
      "<h2>About the role</h2><p>Payments.</p><h2>Requirements</h2><ul><li><p>Postgres at scale</p></li></ul>" +
        "<h2>Nice to have</h2><ul><li><p>Fintech &amp; cards</p></li></ul><h2>Benefits</h2><p>Snacks</p>",
    );
    expect(parseRequirements(storageToText(next))).toEqual([
      { text: "Postgres at scale", priority: "must" },
      { text: "Fintech & cards", priority: "nice" },
    ]);
  });

  it("adds the sections to a page that had none", async () => {
    const { replaceRequirements } = await import("../src/shared/role");
    expect(replaceRequirements("<p>Hi</p>", [{ text: "Go", priority: "must" }])).toBe(
      "<p>Hi</p><h2>Requirements</h2><ul><li><p>Go</p></li></ul>",
    );
  });
});
