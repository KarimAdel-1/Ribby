/**
 * Reads the transcript files meeting tools already produce (Zoom and Teams .vtt, .srt, Google Meet
 * and Teams .docx, plain .txt) into speaker turns, then labels them "Interviewer:" / "Candidate:",
 * the form Ribby's assessment reads. Runs in the browser; nothing leaves Jira.
 */

export type Turn = { speaker: string; text: string };
export type ParsedTranscript = { turns: Turn[]; text: string };

export const TRANSCRIPT_ACCEPT = ".vtt,.srt,.txt,.docx";

const TIMING = /-->/;
const ONLY_TIME = /^[[(]?\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d+)?[\])]?$/;
const LEAD_TIME = /^[[(]?\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d+)?[\])]?\s*[-–]?\s*/;
// "Name: words". The name is short and starts with a letter, so "Note: …" style prose rarely matches
// twice and URLs ("https://…") never do.
const NAMED = /^([\p{L}][\p{L}\p{M}'’.\- ]{0,48}?)\s*:\s+(\S.*)$/u;
// A heading line before the words: "Jo Moss   0:03" or "Jo Moss 00:01:23" (Teams/Meet .docx).
const HEADING = /^([\p{L}][\p{L}\p{M}'’.\- ]{0,48}?)\s+[[(]?\d{1,2}:\d{2}(?::\d{2})?[\])]?$/u;
const VOICE = /<v(?:\.[^\s>]+)?\s+([^>]+)>([\s\S]*?)(?:<\/v>|$)/g;

function clean(s: string) {
  return s
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function plausibleSpeaker(name: string) {
  const words = name.trim().split(/\s+/);
  return words.length <= 5 && !/^(https?|note|notes|summary|agenda)$/i.test(name.trim());
}

/** Hand-written notes use "Q:" and "A:": the questions are the interviewer's, the answers the candidate's. */
function speakerName(raw: string) {
  const name = raw.trim();
  if (/^(q|question)$/i.test(name)) return "Interviewer";
  if (/^(a|answer)$/i.test(name)) return "Candidate";
  return name;
}

function push(turns: Turn[], speaker: string, text: string) {
  const t = clean(text);
  if (!t) return;
  const last = turns[turns.length - 1];
  if (last && last.speaker === speaker) last.text += " " + t;
  else turns.push({ speaker, text: t });
}

/** Subtitle files: blocks of an optional id, a "start --> end" line, then the words. */
function fromCues(raw: string): Turn[] {
  const turns: Turn[] = [];
  let current = "";
  for (const block of raw.split(/\n\s*\n/)) {
    const lines = block
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    const at = lines.findIndex((l) => TIMING.test(l));
    if (at < 0) continue; // WEBVTT header, NOTE and STYLE blocks
    const body = lines.slice(at + 1).join("\n");
    if (!body) continue;
    if (body.includes("<v")) {
      for (const m of body.matchAll(VOICE)) push(turns, (current = clean(m[1]!)), m[2]!);
      continue;
    }
    for (const line of body.split("\n")) {
      const m = NAMED.exec(clean(line));
      if (m && plausibleSpeaker(m[1]!)) push(turns, (current = speakerName(m[1]!)), m[2]!);
      else push(turns, current, line);
    }
  }
  return turns;
}

/** Documents and plain text: "Name: words" lines, or a "Name 0:03" heading above the words. */
function fromLines(raw: string): Turn[] {
  const turns: Turn[] = [];
  let current = "";
  for (const rawLine of raw.split("\n")) {
    const line = rawLine.trim();
    if (!line || ONLY_TIME.test(line)) continue;
    const heading = HEADING.exec(line);
    if (heading && plausibleSpeaker(heading[1]!)) {
      current = speakerName(heading[1]!);
      continue;
    }
    const m = NAMED.exec(line.replace(LEAD_TIME, ""));
    if (m && plausibleSpeaker(m[1]!)) push(turns, (current = speakerName(m[1]!)), m[2]!);
    else push(turns, current, line.replace(LEAD_TIME, ""));
  }
  return turns;
}

/** Splits text into turns. With fewer than two named speakers there is nothing to label. */
export function parseTranscript(raw: string): ParsedTranscript {
  const text = raw.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  const turns = TIMING.test(text) ? fromCues(text) : fromLines(text);
  const named = turns.filter((t) => t.speaker);
  return speakers(named).length >= 2
    ? { turns: named, text: text.trim() }
    : { turns: [], text: text.trim() };
}

/** Speakers in order of first appearance. */
export function speakers(turns: Turn[]): string[] {
  return [...new Set(turns.map((t) => t.speaker).filter(Boolean))];
}

const tokens = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\s]/gu, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2);

/**
 * Who the candidate probably is: a speaker literally called "Candidate", else the speaker whose
 * name shares the most words with the candidate's name, else whoever talks the most.
 */
export function guessCandidate(turns: Turn[], candidateName: string): string | undefined {
  const all = speakers(turns);
  if (!all.length) return undefined;
  const literal = all.find((s) => /^candidate$/i.test(s));
  if (literal) return literal;
  const want = new Set(tokens(candidateName).filter((w) => w !== "candidate" && w !== "fictional"));
  const score = (s: string) => tokens(s).filter((w) => want.has(w)).length;
  const best = all.reduce((a, b) => (score(b) > score(a) ? b : a));
  if (score(best) > 0) return best;
  // No name to go on: interviewers ask, candidates answer. Fewest questions per turn wins, then
  // whoever talks the most.
  const own = (s: string) => turns.filter((t) => t.speaker === s);
  const asks = (s: string) =>
    own(s).filter((t) => t.text.trim().endsWith("?")).length / own(s).length;
  const words = (s: string) => own(s).reduce((n, t) => n + t.text.split(/\s+/).length, 0);
  return all.reduce((a, b) =>
    asks(b) < asks(a) || (asks(b) === asks(a) && words(b) > words(a)) ? b : a,
  );
}

/** The labelled transcript Ribby assesses: everyone but the candidate is the interviewer. */
export function labelTurns(turns: Turn[], candidate: string): string {
  return turns
    .map((t) => `${t.speaker === candidate ? "Candidate" : "Interviewer"}: ${t.text}`)
    .join("\n");
}

async function inflateRaw(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart])
    .stream()
    .pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** The one file a .docx keeps its words in, read straight from the zip. */
async function docxXml(buf: ArrayBuffer): Promise<string> {
  const b = new Uint8Array(buf);
  const v = new DataView(buf);
  let end = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65_557); i--) {
    if (v.getUint32(i, true) === 0x06054b50) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new Error("That file isn't a Word document Ribby can read.");
  const count = v.getUint16(end + 10, true);
  let p = v.getUint32(end + 16, true);
  for (let n = 0; n < count && v.getUint32(p, true) === 0x02014b50; n++) {
    const method = v.getUint16(p + 10, true);
    const size = v.getUint32(p + 20, true);
    const nameLen = v.getUint16(p + 28, true);
    const extra = v.getUint16(p + 30, true);
    const comment = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    const name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nameLen));
    if (name === "word/document.xml") {
      const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
      const data = b.subarray(start, start + size);
      const xml = method === 8 ? await inflateRaw(data) : method === 0 ? data : null;
      if (!xml)
        throw new Error(
          "That Word document uses a format Ribby can't read. Save it as .txt and try again.",
        );
      return new TextDecoder().decode(xml);
    }
    p += 46 + nameLen + extra + comment;
  }
  throw new Error("That file isn't a Word document Ribby can read.");
}

/** Paragraph text from WordprocessingML, one paragraph per line. */
export function docxText(xml: string): string {
  return (xml.match(/<w:p[\s>][\s\S]*?<\/w:p>/g) ?? [])
    .map((p) =>
      p
        .replace(/<w:tab\/>/g, "\t")
        .replace(/<w:br\/>/g, "\n")
        .replace(
          /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<[^>]+>/g,
          (_, t: string | undefined) => t ?? "",
        )
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'"),
    )
    .join("\n");
}

/** Reads an uploaded transcript file into turns (when it names the speakers) and its text. */
export async function readTranscriptFile(file: {
  name: string;
  size: number;
  text(): Promise<string>;
  arrayBuffer(): Promise<ArrayBuffer>;
}): Promise<ParsedTranscript> {
  if (file.size > 5_000_000)
    throw new Error("That file is too large. Transcripts are usually under 1 MB.");
  const ext = file.name.toLowerCase().split(".").pop();
  if (ext === "docx") return parseTranscript(docxText(await docxXml(await file.arrayBuffer())));
  if (ext === "vtt" || ext === "srt" || ext === "txt") return parseTranscript(await file.text());
  throw new Error("Upload a .vtt, .srt, .txt or .docx transcript.");
}

// ── Transcripts without speaker names (an interview in one room, typed or recorded) ─────────

/** True when the text already says who is speaking ("Candidate:" lines, or two named speakers). */
export function hasSpeakers(text: string): boolean {
  return /^\s*candidate\s*:/im.test(text) || parseTranscript(text).turns.length > 0;
}

/**
 * Splits unnamed text into sentences, the unit a speaker label is given to. Line breaks always
 * split; so does the end of a sentence. The words are never changed.
 */
export function sentences(text: string): string[] {
  return text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .flatMap((line) => line.split(/(?<=[.?!…])["”’)]*\s+(?=["“‘(]?[\p{Lu}\d])/u))
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

export type Side = "I" | "C";

/** Joins labelled sentences into "Interviewer:" / "Candidate:" turns, the format Ribby assesses. */
export function labelSentences(parts: string[], sides: Side[]): string {
  if (parts.length !== sides.length) throw new Error("Every sentence needs a speaker.");
  const turns: Turn[] = [];
  parts.forEach((text, i) => push(turns, sides[i] === "C" ? "Candidate" : "Interviewer", text));
  return turns.map((t) => `${t.speaker}: ${t.text}`).join("\n");
}
