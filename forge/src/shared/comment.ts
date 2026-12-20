/**
 * The short comments Ribby leaves on a candidate's Jira work item, so the hiring history is
 * readable in Jira itself: when the interview transcript arrives, when people approve the report
 * and when it is published. They are posted as the person who acted, never as the AI.
 */

type Inline =
  | { type: "text"; text: string; marks?: { type: string; attrs?: Record<string, string> }[] }
  | { type: "hardBreak" };

export type AdfDoc = {
  version: 1;
  type: "doc";
  content: { type: "paragraph"; content: Inline[] }[];
};

const strong = (text: string): Inline => ({ type: "text", text, marks: [{ type: "strong" }] });
const plain = (text: string): Inline => ({ type: "text", text });
const link = (text: string, href: string): Inline => ({
  type: "text",
  text,
  marks: [{ type: "link", attrs: { href } }],
});

const doc = (...content: Inline[]): AdfDoc => ({
  version: 1,
  type: "doc",
  content: [{ type: "paragraph", content }],
});

export function interviewRecordedComment(): AdfDoc {
  return doc(
    strong("Interview recorded"),
    plain(" · Ribby drafted the ratings from the transcript. They're waiting for review in "),
    strong("Ribby"),
    plain("."),
  );
}

export function reportApprovedComment(input: {
  confirmed: number;
  total: number;
  score: number | null;
}): AdfDoc {
  const parts = [`${input.confirmed} of ${input.total} ratings confirmed by people`];
  if (input.score !== null) parts.push(`score ${Math.round(input.score)}`);
  return doc(strong("Interview report approved"), plain(` · ${parts.join(" · ")}.`));
}

export function reportPublishedComment(input: { title: string; url: string }): AdfDoc {
  return doc(
    strong("Interview report published"),
    plain(" · "),
    link(input.title, input.url),
    plain(" in Confluence, under the role page."),
  );
}

/** A note someone wrote on the candidate in Ribby. */
export function noteComment(text: string): AdfDoc {
  return {
    version: 1,
    type: "doc",
    content: text
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean)
      .map((p) => ({ type: "paragraph" as const, content: [plain(p)] })),
  };
}

export function stageMovedComment(input: { to: string; note?: string }): AdfDoc {
  return doc(
    strong(`Moved to ${input.to}`),
    plain(input.note?.trim() ? ` · ${input.note.trim()}` : " · in Ribby."),
  );
}
