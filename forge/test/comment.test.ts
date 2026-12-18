import { describe, expect, it } from "vitest";
import {
  interviewRecordedComment,
  reportApprovedComment,
  reportPublishedComment,
} from "../src/shared/comment";

const text = (doc: ReturnType<typeof interviewRecordedComment>) =>
  doc.content.flatMap((p) => p.content.map((n) => ("text" in n ? n.text : "\n"))).join("");

describe("work item history comments", () => {
  it("are valid ADF documents", () => {
    const doc = interviewRecordedComment();
    expect(doc).toMatchObject({ version: 1, type: "doc" });
    expect(doc.content[0]?.type).toBe("paragraph");
  });

  it("say how many ratings people confirmed, and the score", () => {
    expect(text(reportApprovedComment({ confirmed: 5, total: 6, score: 77.6 }))).toBe(
      "Interview report approved · 5 of 6 ratings confirmed by people · score 78.",
    );
  });

  it("leave the score out when there isn't one", () => {
    expect(text(reportApprovedComment({ confirmed: 0, total: 0, score: null }))).toBe(
      "Interview report approved · 0 of 0 ratings confirmed by people.",
    );
  });

  it("link the published report page", () => {
    const doc = reportPublishedComment({
      title: "Interview report · HIRE-5",
      url: "https://x/wiki/p",
    });
    const linked = doc.content[0]!.content.find(
      (n) => "marks" in n && n.marks?.some((m) => m.type === "link"),
    );
    expect(linked).toMatchObject({
      text: "Interview report · HIRE-5",
      marks: [{ type: "link", attrs: { href: "https://x/wiki/p" } }],
    });
  });
});
