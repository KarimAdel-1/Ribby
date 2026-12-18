/**
 * The model, behind one small door. Production calls Forge LLMs (Claude, hosted by Atlassian: no
 * egress, no API key, nothing leaves the site). Tests replace it with a fake.
 *
 * Forge LLMs is text-only, 100 requests/min per installation, and an inference can take up to 5
 * minutes inside an async-event function.
 */
export type LlmRequest = {
  system: string;
  user: string;
  maxTokens?: number;
  tier?: "fast" | "smart";
};
export type Llm = (req: LlmRequest) => Promise<string>;

export const MODELS = { fast: "claude-haiku-5-5", smart: "claude-sonnet-5-5" } as const;

const forgeLlm: Llm = async ({ system, user, maxTokens = 4000, tier = "smart" }) => {
  // Imported on first use: the package needs the Forge runtime, which tests don't have.
  const { chat } = await import("@forge/llm");
  const res = await chat({
    model: MODELS[tier],
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
    max_completion_tokens: maxTokens,
  });
  const choice = res.choices?.[0];
  const text = contentText(choice?.message?.content);
  if (!text.trim()) {
    // Say why (e.g. "length": the token budget ran out before any answer), never the content.
    const reason = (choice as { finish_reason?: string } | undefined)?.finish_reason;
    throw new Error(`The model returned nothing${reason ? ` (${reason})` : ""}.`);
  }
  return text;
};

/** The reply text. Forge LLMs may return a plain string or a list of {type:"text", text} parts. */
export function contentText(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((p) =>
        typeof p === "string"
          ? p
          : typeof (p as { text?: unknown })?.text === "string"
            ? (p as { text: string }).text
            : "",
      )
      .join("");
  }
  return "";
}

let impl: Llm = forgeLlm;
export const llm: Llm = (req) => impl(req);
/** Tests only. */
export const useLlm = (next: Llm) => {
  impl = next;
};

/** The first JSON object in a reply, tolerating a code fence or a sentence around it. */
export function extractJson(text: string): unknown {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text)?.[1] ?? text;
  const start = fenced.indexOf("{");
  const end = fenced.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("The model didn't return JSON.");
  return JSON.parse(fenced.slice(start, end + 1));
}

/** Ask for JSON and validate it; retry once with the validation error so the model can repair it. */
export async function askJson<T>(req: LlmRequest, parse: (raw: unknown) => T): Promise<T> {
  let lastError = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    const user =
      attempt === 0
        ? req.user
        : `${req.user}\n\nYour previous reply was invalid: ${lastError}\nReply again with only the corrected JSON object.`;
    let reply = "";
    try {
      reply = await llm({ ...req, user });
      return parse(extractJson(reply));
    } catch (e) {
      lastError = e instanceof Error ? e.message.slice(0, 400) : "invalid";
      // Shape only (length and the first few characters), so candidate text never lands in the logs.
      console.warn(
        `askJson attempt ${attempt + 1} failed: ${lastError} | reply length ${reply.length}, starts: ${reply.slice(0, 40).replace(/\s+/g, " ")}`,
      );
    }
  }
  throw new Error(`The model's answer couldn't be used (${lastError}).`);
}
