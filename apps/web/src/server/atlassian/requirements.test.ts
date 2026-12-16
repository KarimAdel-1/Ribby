import { describe, expect, it } from "vitest";
import { MAX_REQUIREMENTS, parseRequirements } from "./requirements";

describe("parseRequirements", () => {
  it("reads bulleted must-haves and nice-to-haves under their headings", () => {
    const text = [
      "Senior Backend Engineer",
      "About the role",
      "You will build our order platform.",
      "Requirements",
      "- 5+ years of Go or Java",
      "- PostgreSQL schema design",
      "Nice to have:",
      "* Kubernetes",
      "• Kafka",
      "Benefits",
      "- Remote first",
    ].join("\n");
    expect(parseRequirements(text)).toEqual([
      { text: "5+ years of Go or Java", priority: "must" },
      { text: "PostgreSQL schema design", priority: "must" },
      { text: "Kubernetes", priority: "nice" },
      { text: "Kafka", priority: "nice" },
    ]);
  });

  it("reads lines without list markers (storage-format conversion drops them)", () => {
    const text =
      "## Must have\nTypeScript\nREST API design\n\n## Bonus\nRust\n## How to apply\nEmail us";
    expect(parseRequirements(text)).toEqual([
      { text: "TypeScript", priority: "must" },
      { text: "REST API design", priority: "must" },
      { text: "Rust", priority: "nice" },
    ]);
  });

  it("reads one-line forms and inline nice-to-have markers", () => {
    const text = [
      "Must have: Go; gRPC",
      "Nice to have: Terraform",
      "Qualifications",
      "1. Mentoring experience (nice to have)",
      "2) On-call experience is a plus",
      "3. English at C1",
    ].join("\n");
    expect(parseRequirements(text)).toEqual([
      { text: "Go", priority: "must" },
      { text: "gRPC", priority: "must" },
      { text: "Terraform", priority: "nice" },
      { text: "Mentoring experience", priority: "nice" },
      { text: "On-call experience is a plus", priority: "nice" },
      { text: "English at C1", priority: "must" },
    ]);
  });

  it("ends the requirements section at an unrelated Confluence heading", () => {
    expect(
      parseRequirements(
        "## Requirements\n### Must have\n- PostgreSQL schema design\n## What we assess\n- Event-driven system design",
      ),
    ).toEqual([{ text: "PostgreSQL schema design", priority: "must" }]);
  });

  it("finds nothing without requirement headings (the caller falls back to the drafter)", () => {
    expect(parseRequirements("We are hiring.\nJoin a friendly team.\n- Remote")).toEqual([]);
    expect(parseRequirements("")).toEqual([]);
  });

  it("drops duplicates, caps length and count", () => {
    const long = "x".repeat(400);
    const many = Array.from({ length: 80 }, (_, i) => `- Skill ${i}`).join("\n");
    const out = parseRequirements(`Requirements\n- Go\n- go\n- ${long}\n${many}`);
    expect(out.filter((r) => r.text.toLowerCase() === "go")).toHaveLength(1);
    expect(out[1]!.text.length).toBeLessThanOrEqual(300);
    expect(out).toHaveLength(MAX_REQUIREMENTS);
  });

  it("skips long prose paragraphs inside a requirements section", () => {
    const prose = "We value people who ".repeat(30);
    expect(parseRequirements(`Requirements\n${prose}\n- SQL`)).toEqual([
      { text: "SQL", priority: "must" },
    ]);
  });
});
