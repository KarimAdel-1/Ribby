const PROMPT_SOURCES = 12;
const SOURCE_CHARS = 500;
const COMMON_WORDS = new Set(
  "about after also and are can for from have into more our should that the their them there they this through using was were what when where which will with would".split(
    " ",
  ),
);

type TeamSource = { id: string; text: string; kind: string | null };

export function teamContextExcerpt(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > SOURCE_CHARS ? `${clean.slice(0, SOURCE_CHARS - 1)}…` : clean;
}

function words(text: string): Set<string> {
  const tokens =
    text
      .toLowerCase()
      .normalize("NFKC")
      .match(/[\p{L}\p{N}]+[+#]*/gu) ?? [];
  return new Set(tokens.filter((term) => term.length >= 3 && !COMMON_WORDS.has(term)));
}

function sourceGroup(kind: string | null): string | undefined {
  if (kind === "goal" || kind === "issue") return "jira";
  if (kind === "page") return "confluence";
  if (kind === "team" || kind === "graph") return "graph";
}

/** Rank by role terms the question writer will actually see, using collection order for ties. */
export function selectTeamContext(
  chunks: readonly TeamSource[],
  roleTargets: readonly string[],
): { id: string; text: string }[] {
  const targets = words(roleTargets.join(" "));
  const frequency = new Map<string, number>();
  const entries = chunks.map((chunk) => {
    const matches = [...words(teamContextExcerpt(chunk.text))].filter((word) => targets.has(word));
    for (const word of matches) frequency.set(word, (frequency.get(word) ?? 0) + 1);
    return { chunk, matches };
  });
  const ranked = entries
    .map(({ chunk, matches }) => ({
      chunk,
      score: matches.reduce((total, word) => total + 1 / (frequency.get(word) ?? 1), 0),
    }))
    .sort((left, right) => right.score - left.score);

  // Give each source type a place when it has relevant evidence. Fill remaining slots by score.
  const groupLeaders = new Map<string, TeamSource>();
  for (const { chunk, score } of ranked) {
    const group = sourceGroup(chunk.kind);
    if (group && score > 0 && !groupLeaders.has(group)) groupLeaders.set(group, chunk);
  }
  const ordered = new Set([...groupLeaders.values(), ...ranked.map(({ chunk }) => chunk)]);
  const selected = new Set([...ordered].slice(0, PROMPT_SOURCES));
  return ranked
    .filter(({ chunk }) => selected.has(chunk))
    .map(({ chunk }) => ({ id: chunk.id, text: chunk.text }));
}
