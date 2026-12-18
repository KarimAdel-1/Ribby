import { describe, expect, it } from "vitest";
import {
  adfToText,
  clip,
  decodeEntities,
  findEmail,
  markdownToStorage,
  parseIssueKeys,
  pickCv,
  reportTitle,
  storageToText,
} from "../src/shared/text";

describe("storageToText", () => {
  it("keeps headings and bullets so Ribby can find the requirements", () => {
    const storage =
      "<h2>Requirements</h2><ul><li><p>5+ years of TypeScript</p></li><li>Postgres &amp; RLS</li></ul>" +
      "<h3>Nice to have</h3><p>Forge experience&nbsp;</p>";
    expect(storageToText(storage)).toBe(
      "## Requirements\n\n- 5+ years of TypeScript\n- Postgres & RLS\n\n### Nice to have\n\nForge experience",
    );
  });

  it("drops macros, including Ribby's own role card", () => {
    const storage =
      '<p>Intro</p><ac:structured-macro ac:name="ribby"><ac:parameter>x</ac:parameter></ac:structured-macro><p>Body</p>';
    expect(storageToText(storage)).toBe("Intro\n\nBody");
  });

  it("turns tables into readable rows", () => {
    expect(
      storageToText(
        "<table><tr><th>Skill</th><th>Level</th></tr><tr><td>Go</td><td>Senior</td></tr></table>",
      ),
    ).toContain("Skill | Level |");
  });
});

describe("markdownToStorage", () => {
  it("converts the report subset and escapes text", () => {
    const md = "# Report\n\nScore **72** with <script>\n\n- One\n- Two\n\n1. First\n\n> “a quote”";
    expect(markdownToStorage(md)).toBe(
      "<h1>Report</h1><p>Score <strong>72</strong> with &lt;script&gt;</p><ul><li>One</li><li>Two</li></ul>" +
        "<ol><li>First</li></ol><blockquote><p>“a quote”</p></blockquote>",
    );
  });

  it("converts tables and skips the separator row", () => {
    expect(markdownToStorage("| A | B |\n|---|---|\n| 1 | 2 |")).toBe(
      "<table><tbody><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></tbody></table>",
    );
  });

  it("only links http(s) URLs", () => {
    expect(markdownToStorage("[ok](https://x.test) [bad](javascript:alert(1))")).toBe(
      '<p><a href="https://x.test">ok</a> [bad](javascript:alert(1))</p>',
    );
  });
});

describe("adfToText", () => {
  it("reads Jira descriptions", () => {
    const adf = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Email: sam@example.test" }] },
        {
          type: "bulletList",
          content: [
            {
              type: "listItem",
              content: [{ type: "paragraph", content: [{ type: "text", text: "Go" }] }],
            },
          ],
        },
      ],
    };
    expect(adfToText(adf)).toBe("Email: sam@example.test\n\n- Go");
    expect(adfToText(undefined)).toBe("");
  });
});

describe("helpers", () => {
  it("decodes numeric entities", () => expect(decodeEntities("&#233;&#x41;")).toBe("éA"));
  it("clips with an ellipsis", () => expect(clip("a  b   c d e", 5)).toBe("a b…"));
  it("finds an email", () =>
    expect(findEmail("reach me at Sam.Lee@acme.co.uk today")).toBe("Sam.Lee@acme.co.uk"));
  it("parses and de-duplicates issue keys", () =>
    expect(parseIssueKeys("hire-12, HIRE-15 HIRE-15")).toEqual(["HIRE-12", "HIRE-15"]));
});

describe("pickCv", () => {
  const a = (filename: string, mimeType: string, created: string, size = 1000) => ({
    filename,
    mimeType,
    created,
    size,
  });
  it("prefers files named like a CV, then the newest", () => {
    expect(
      pickCv([
        a("portfolio.pdf", "application/pdf", "2026-12-09"),
        a("Sam_CV.pdf", "application/pdf", "2026-12-01"),
        a("photo.png", "image/png", "2026-12-10"),
      ])?.filename,
    ).toBe("Sam_CV.pdf");
    expect(
      pickCv([
        a("a.pdf", "application/pdf", "2026-12-01"),
        a("b.docx", "application/octet-stream", "2026-12-05"),
      ])?.filename,
    ).toBe("b.docx");
  });
  it("ignores images and oversized files", () => {
    expect(
      pickCv([
        a("cv.png", "image/png", "2026-12-10"),
        a("cv.pdf", "application/pdf", "2026-12-10", 20_000_000),
      ]),
    ).toBeUndefined();
  });
});

describe("report titles", () => {
  const day = new Date("2026-12-18T15:00:00Z");
  it("say who, which work item and when", () => {
    expect(reportTitle("Sam  Vale", "HIRE-5", day)).toBe(
      "Interview report · Sam Vale · HIRE-5 · 18 Dec 2026",
    );
  });
  it("number a second report on the same day", () => {
    expect(reportTitle("Sam Vale", "HIRE-5", day, 2)).toBe(
      "Interview report · Sam Vale · HIRE-5 · 18 Dec 2026 (2)",
    );
  });
});
