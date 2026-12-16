import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import {
  guessCandidate,
  labelTurns,
  parseTranscript,
  readTranscriptFile,
  speakers,
} from "../src/shared/transcript";

const file = (name: string, body: string | Uint8Array) => {
  const bytes = typeof body === "string" ? new TextEncoder().encode(body) : body;
  return {
    name,
    size: bytes.length,
    text: async () => new TextDecoder().decode(bytes),
    arrayBuffer: async () =>
      bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
  };
};

/** A minimal .docx: a zip holding word/document.xml, deflated like Word does. */
function docx(paragraphs: string[]): Uint8Array {
  const xml = `<?xml version="1.0"?><w:document xmlns:w="x"><w:body>${paragraphs
    .map(
      (p) =>
        `<w:p><w:pPr><w:jc w:val="left"/></w:pPr><w:r><w:t xml:space="preserve">${p}</w:t></w:r></w:p>`,
    )
    .join("")}</w:body></w:document>`;
  const name = new TextEncoder().encode("word/document.xml");
  const data = deflateRawSync(Buffer.from(xml));
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(8, 8);
  local.writeUInt32LE(data.length, 18);
  local.writeUInt32LE(xml.length, 22);
  local.writeUInt16LE(name.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(8, 10);
  central.writeUInt32LE(data.length, 20);
  central.writeUInt32LE(xml.length, 24);
  central.writeUInt16LE(name.length, 28);
  central.writeUInt32LE(0, 42);
  const cdOffset = local.length + name.length + data.length;
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length + name.length, 12);
  end.writeUInt32LE(cdOffset, 16);
  return new Uint8Array(Buffer.concat([local, name, data, central, name, end]));
}

describe("transcript files", () => {
  it("reads a Teams .vtt with voice tags and merges a speaker's consecutive cues", async () => {
    const vtt = [
      "WEBVTT",
      "",
      "a1b2/12-0",
      "00:00:01.000 --> 00:00:04.000",
      "<v Priya Shah>How did you replay the order events?</v>",
      "",
      "a1b2/13-0",
      "00:00:05.000 --> 00:00:09.000",
      "<v Jo Moss>I added an idempotency table</v>",
      "",
      "00:00:09.000 --> 00:00:12.000",
      "<v Jo Moss>keyed by event id &amp; tested a forced failure.</v>",
    ].join("\n");
    const { turns } = await readTranscriptFile(file("meeting.vtt", vtt));
    expect(turns).toEqual([
      { speaker: "Priya Shah", text: "How did you replay the order events?" },
      {
        speaker: "Jo Moss",
        text: "I added an idempotency table keyed by event id & tested a forced failure.",
      },
    ]);
    expect(labelTurns(turns, guessCandidate(turns, "Fictional candidate — Jo Moss")!)).toBe(
      "Interviewer: How did you replay the order events?\nCandidate: I added an idempotency table keyed by event id & tested a forced failure.",
    );
  });

  it("reads a Zoom .vtt with 'Name: words' cues", async () => {
    const vtt =
      "WEBVTT\n\n1\n00:00:01.000 --> 00:00:03.000\nPriya Shah: What would make you roll back?\n\n2\n00:00:04.000 --> 00:00:08.000\nJo Moss: Consumer lag over two minutes.\n";
    const { turns } = await readTranscriptFile(file("zoom.vtt", vtt));
    expect(speakers(turns)).toEqual(["Priya Shah", "Jo Moss"]);
  });

  it("reads an .srt", async () => {
    const srt =
      "1\r\n00:00:01,000 --> 00:00:03,000\r\nInterviewer: Tell me about Kafka.\r\n\r\n2\r\n00:00:04,000 --> 00:00:06,000\r\nCandidate: I replayed a partition.\r\n";
    const { turns } = await readTranscriptFile(file("call.srt", srt));
    expect(labelTurns(turns, guessCandidate(turns, "Anyone")!)).toBe(
      "Interviewer: Tell me about Kafka.\nCandidate: I replayed a partition.",
    );
  });

  it("reads a Teams/Meet .docx with a 'Name 0:03' heading above the words", async () => {
    const { turns } = await readTranscriptFile(
      file(
        "Interview.docx",
        docx([
          "Interview with Jo",
          "Priya Shah   0:03",
          "How did you test it?",
          "Jo Moss   0:09",
          "With a TypeScript integration test.",
          "It replayed one partition.",
        ]),
      ),
    );
    expect(turns).toEqual([
      { speaker: "Priya Shah", text: "How did you test it?" },
      {
        speaker: "Jo Moss",
        text: "With a TypeScript integration test. It replayed one partition.",
      },
    ]);
  });

  it("reads timestamped 'Name: words' lines from a .txt", () => {
    const { turns } = parseTranscript(
      "[00:00:01] Priya Shah: Hello Jo.\n00:00:04\nJo Moss: Hi, thanks for having me.\nI've been at Northwind two years.",
    );
    expect(turns.at(-1)).toEqual({
      speaker: "Jo Moss",
      text: "Hi, thanks for having me. I've been at Northwind two years.",
    });
  });

  it("keeps unlabelled text as it is", () => {
    const parsed = parseTranscript("We talked about Kafka replays for most of the hour.");
    expect(parsed.turns).toEqual([]);
    expect(parsed.text).toBe("We talked about Kafka replays for most of the hour.");
  });

  it("guesses the one answering, not asking, when no name matches", () => {
    const turns = [
      {
        speaker: "Priya Shah",
        text: "Thanks for joining. How did you design the database and replay your order events?",
      },
      { speaker: "Jo Moss", text: "An idempotency table keyed by event id." },
      { speaker: "Priya Shah", text: "What would make you pause or roll back the rollout?" },
      { speaker: "Jo Moss", text: "Consumer lag over two minutes." },
    ];
    expect(guessCandidate(turns, "Sam Vale")).toBe("Jo Moss");
  });

  it("guesses the candidate who talks most when no name matches", () => {
    const turns = [
      { speaker: "A. Interviewer", text: "Why?" },
      { speaker: "Sam", text: "Because the replay needed an idempotency key and a test." },
    ];
    expect(guessCandidate(turns, "Fictional candidate — Jo Moss")).toBe("Sam");
  });

  it("refuses other file types", async () => {
    await expect(readTranscriptFile(file("notes.pdf", "x"))).rejects.toThrow(
      /\.vtt, \.srt, \.txt or \.docx/,
    );
  });
});
