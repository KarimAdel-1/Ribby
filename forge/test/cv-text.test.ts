import { zipSync, strToU8 } from "fflate";
import { describe, expect, it } from "vitest";
import { cvToText } from "../src/backend/cv-text";
import { demoCvPdf } from "../src/shared/demo";

const b64 = (s: string | Uint8Array) =>
  Buffer.from(typeof s === "string" ? s : s).toString("base64");

describe("cvToText", () => {
  it("reads a text PDF", async () => {
    const pdf = demoCvPdf("Sam Vale", ["Designed PostgreSQL tables.", "Partitioned Kafka events."]);
    const text = await cvToText({
      fileName: "cv.pdf",
      contentType: "application/pdf",
      base64: b64(pdf),
    });
    expect(text).toContain("PostgreSQL");
    expect(text).toContain("Kafka");
  });

  it("reads a DOCX", async () => {
    const xml = `<w:document><w:body><w:p><w:r><w:t>Led the migration</w:t></w:r></w:p><w:p><w:r><w:t>TypeScript tests</w:t></w:r></w:p></w:body></w:document>`;
    const docx = zipSync({ "word/document.xml": strToU8(xml) });
    const text = await cvToText({
      fileName: "cv.docx",
      contentType: "application/octet-stream",
      base64: b64(docx),
    });
    expect(text).toContain("Led the migration");
    expect(text).toContain("TypeScript tests");
  });

  it("returns nothing for an image, so the panel can say OCR isn't available", async () => {
    expect(
      await cvToText({ fileName: "scan.png", contentType: "image/png", base64: b64("x") }),
    ).toBe("");
  });
});
