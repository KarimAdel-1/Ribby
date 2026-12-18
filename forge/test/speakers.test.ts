import { afterEach, describe, expect, it } from "vitest";
import { useLlm } from "../src/backend/llm";
import { separateSpeakers } from "../src/backend/speakers";
import {
  guessCandidate,
  hasSpeakers,
  labelSentences,
  labelTurns,
  parseTranscript,
  sentences,
} from "../src/shared/transcript";

afterEach(() =>
  useLlm(async () => {
    throw new Error("no model in tests");
  }),
);

describe("transcripts from an interview in one room", () => {
  it("reads Q: and A: notes as the interviewer and the candidate", () => {
    const parsed = parseTranscript(
      "Q: Tell me about replay.\nA: We replayed from offsets.\nQ: Why?",
    );
    expect(parsed.turns.map((t) => t.speaker)).toEqual(["Interviewer", "Candidate", "Interviewer"]);
    const who = guessCandidate(parsed.turns, "Sam Vale")!;
    expect(labelTurns(parsed.turns, who)).toBe(
      "Interviewer: Tell me about replay.\nCandidate: We replayed from offsets.\nInterviewer: Why?",
    );
  });

  it("knows when the speakers are already named", () => {
    expect(hasSpeakers("Candidate: I did it.")).toBe(true);
    expect(hasSpeakers("Jo: Hi.\nSam: Hello.")).toBe(true);
    expect(hasSpeakers("Thanks for coming in. Sure, happy to be here.")).toBe(false);
  });

  it("splits unnamed text into sentences without changing a word", () => {
    const text =
      "Thanks for coming in. Can you start?\nSure. I led the v2.1 migration… It took 3 weeks.";
    expect(sentences(text)).toEqual([
      "Thanks for coming in.",
      "Can you start?",
      "Sure.",
      "I led the v2.1 migration…",
      "It took 3 weeks.",
    ]);
  });

  it("joins labelled sentences into turns", () => {
    expect(labelSentences(["Hi.", "Why?", "Because.", "It was slow."], ["I", "I", "C", "C"])).toBe(
      "Interviewer: Hi. Why?\nCandidate: Because. It was slow.",
    );
  });

  it("asks the model only for one letter per sentence and keeps the original words", async () => {
    let prompt = "";
    useLlm(async ({ user }) => {
      prompt = user;
      return '{"candidate": [2]}';
    });
    const out = await separateSpeakers(
      "How do you replay events? From the stored offsets, idempotently. Good, that's what we do.",
    );
    expect(prompt).toContain("1. How do you replay events?");
    expect(out).toBe(
      "Interviewer: How do you replay events?\nCandidate: From the stored offsets, idempotently.\nInterviewer: Good, that's what we do.",
    );
  });

  it("leaves a transcript that names its speakers alone", async () => {
    const text = "Interviewer: Hi.\nCandidate: Hello.";
    expect(await separateSpeakers(text)).toBe(text);
  });

  it("asks again when the model names a line that doesn't exist", async () => {
    const replies = ['{"candidate": [2, 3, 9]}', '{"candidate": [2, 3]}'];
    useLlm(async () => replies.shift()!);
    expect(await separateSpeakers("Why? Because it was slow. And it failed.")).toBe(
      "Interviewer: Why?\nCandidate: Because it was slow. And it failed.",
    );
  });
});
