/**
 * "Every claim cited": a quote counts only if it really appears in the source text. Models paraphrase
 * and invent; this is the check that keeps invented evidence out of the screen.
 */
const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[‐-―]/g, "-")
    .replace(/\s+/g, " ")
    .trim();

export function isGrounded(source: string, quote: string | undefined | null): boolean {
  if (!quote) return false;
  const q = norm(quote).replace(/^["'…\.]+|["'…\.]+$/g, "");
  if (q.length < 12) return false; // a few words match anything
  return norm(source).includes(q);
}

/** A short fact (a skill, a company, a date) counts only if the CV itself contains it. */
export function appearsIn(source: string, fact: string | undefined | null): boolean {
  const f = norm(fact ?? "");
  return f.length >= 2 && norm(source).includes(f);
}

/** Protected traits are never a basis for a question or a rating. */
const PROTECTED =
  /\b(old are you|retire\w*|married|marital|spouse|husband|wife|pregnan\w*|family plans?|(have|any|plan\w*) (any )?(children|kids)|religio\w*|church|mosque|ethnic\w*|racial|nationality|citizen\w*|where are you from|accent|gender|sexual\w*|disabilit\w*|health condition|political\w*)\b/i;
export const touchesProtectedTrait = (text: string) => PROTECTED.test(text);

/** Ribby never recommends hiring or rejecting. */
const VERDICT =
  /\b(hire|hiring|reject\w*|shortlist\w*|recommend\w*|best candidate|not a fit|good fit|strong fit)\b/i;
export const soundsLikeAVerdict = (text: string) => VERDICT.test(text);
