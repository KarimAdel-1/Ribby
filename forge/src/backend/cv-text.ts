import { unzipSync, strFromU8 } from "fflate";
import { extractText, getDocumentProxy } from "unpdf";
import { storageToText } from "../shared/text";

/**
 * CV to plain text, inside Forge: text PDFs and DOCX only. Scanned PDFs (which need OCR and a vision
 * model) are out of scope here; they come back empty and the panel says so.
 */
export async function cvToText(file: {
  fileName: string;
  contentType: string;
  base64: string;
}): Promise<string> {
  const bytes = new Uint8Array(Buffer.from(file.base64, "base64"));
  const name = file.fileName.toLowerCase();
  if (name.endsWith(".pdf") || file.contentType === "application/pdf") return pdfText(bytes);
  if (name.endsWith(".docx") || file.contentType.includes("wordprocessingml"))
    return docxText(bytes);
  if (name.endsWith(".txt") || file.contentType.startsWith("text/")) return clean(strFromU8(bytes));
  return "";
}

async function pdfText(bytes: Uint8Array) {
  const pdf = await getDocumentProxy(bytes);
  const { text } = await extractText(pdf, { mergePages: true });
  return clean(text);
}

function docxText(bytes: Uint8Array) {
  const files = unzipSync(bytes, { filter: (f) => f.name === "word/document.xml" });
  const xml = files["word/document.xml"];
  if (!xml) return "";
  const text = strFromU8(xml)
    .replace(/<w:tab\/>/g, " ")
    .replace(/<\/w:p>/g, "</p>")
    .replace(/<w:p[ >][^>]*>|<w:p>/g, "<p>")
    .replace(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g, "$1");
  return clean(storageToText(text.replace(/<(?!\/?p>)[^>]+>/g, "")));
}

/** Keep the text bounded: a CV is a few thousand words; more is noise and cost. */
const clean = (s: string) =>
  s
    .replace(/\u0000/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, 40_000);
