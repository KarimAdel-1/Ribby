import { DEFAULT_STAGES } from "@ii/shared";
import { describe, expect, it } from "vitest";
import {
  cvAnalysisStatus,
  matchStage,
  similarity,
  toMatchLevel,
  toReportStatus,
  toWorkStatus,
} from "./status";

const stages = DEFAULT_STAGES.map((s, i) => ({ id: `s${i}`, key: s.key, label: s.label }));
const stageFor = (name: string) => matchStage(name, stages)?.key ?? null;

describe("status mapping", () => {
  it("keeps the five work statuses and maps anything else to none", () => {
    for (const s of ["none", "queued", "running", "ready", "failed"] as const)
      expect(toWorkStatus(s)).toBe(s);
    expect(toWorkStatus("awaiting_human")).toBe("none");
    expect(toWorkStatus(undefined)).toBe("none");
  });

  it("derives the CV analysis status from the run, the coverage and the CV document", () => {
    expect(
      cvAnalysisStatus({ analysis: "running", hasCoverage: false, document: "extracted" }),
    ).toBe("running");
    expect(cvAnalysisStatus({ analysis: "none", hasCoverage: true, document: "extracted" })).toBe(
      "ready",
    );
    expect(cvAnalysisStatus({ analysis: "none", hasCoverage: false, document: "uploaded" })).toBe(
      "queued",
    );
    expect(cvAnalysisStatus({ analysis: "none", hasCoverage: false, document: "extracting" })).toBe(
      "running",
    );
    expect(
      cvAnalysisStatus({ analysis: "none", hasCoverage: false, document: "extraction_failed" }),
    ).toBe("failed");
    expect(cvAnalysisStatus({ analysis: "none", hasCoverage: false, document: null })).toBe("none");
  });

  it("maps coverage levels to match levels; no entry is unclear, never missing", () => {
    expect(toMatchLevel("strong")).toBe("met");
    expect(toMatchLevel("partial")).toBe("partial");
    expect(toMatchLevel("none")).toBe("missing");
    expect(toMatchLevel(undefined)).toBe("unclear");
  });

  it("maps report states: unapproved is a draft, any approved version is approved", () => {
    expect(toReportStatus(null)).toBe("none");
    expect(toReportStatus("draft")).toBe("draft");
    expect(toReportStatus("needs_review")).toBe("draft");
    expect(toReportStatus("approved")).toBe("approved");
    expect(toReportStatus("needs_review", true)).toBe("approved");
  });
});

describe("matchStage", () => {
  it("matches the same name, ignoring case, spacing and punctuation", () => {
    expect(stageFor("Screening")).toBe("screening");
    expect(stageFor("NOT SELECTED")).toBe("not_selected");
    expect(stageFor("not-selected")).toBe("not_selected");
  });

  it("maps common Jira workflow names to the default stages", () => {
    expect(stageFor("To Do")).toBe("applied");
    expect(stageFor("In Progress")).toBe("interview");
    expect(stageFor("Rejected")).toBe("not_selected");
    expect(stageFor("Done")).toBe("hired");
    expect(stageFor("Offer extended")).toBe("offer");
  });

  it("picks the nearest name above the threshold", () => {
    expect(stageFor("Interviews scheduled")).toBe("interview");
    expect(stageFor("Screen")).toBe("screening");
  });

  it("returns null when nothing is close", () => {
    expect(stageFor("Waiting for legal")).toBeNull();
    expect(stageFor("   ")).toBeNull();
  });

  it("a workspace's own stage name wins over a synonym", () => {
    const custom = [...stages, { id: "x", key: "done_custom", label: "Done" }];
    expect(matchStage("Done", custom)?.id).toBe("x");
  });

  it("similarity is 1 for equal names and 0 for unrelated ones", () => {
    expect(similarity("Offer", "offer")).toBe(1);
    expect(similarity("abc", "xyz")).toBe(0);
  });
});
