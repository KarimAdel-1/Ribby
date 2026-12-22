import "server-only";
import { createHash, randomBytes } from "node:crypto";
import {
  addPlanItems,
  getCurrentPlan,
  insertPlan,
  listRequirements,
  listSessionsForInterview,
  softDeletePlanItem,
  type Database,
  type Scope,
} from "@ii/database";
import { normalise } from "@ii/ai/safety";
import { errors, type Role } from "@ii/shared";
import { getEnv } from "../env";
import { createDesktopCode } from "../services/desktop-auth";
import { requireInterview } from "../services/interview-access";
import { getTranscript } from "../services/playback";
import { requireIssue, ribbyLinks, scheduleForIssue } from "./bridge";

/**
 * "Run it live in Ribby desktop" from the Jira panel (Codegeist 2026, Forge + desktop).
 *
 * Atlassian-created users have no Ribby password, so the desktop app could not sign them in
 * (forge-bridge-api.md, "Web links"). The bridge now mints the same one-time desktop code the web
 * sign-in page does, with a PKCE verifier it makes itself, and puts both in the `ribby://` link:
 * the app exchanges them through the ordinary `/desktop/auth/exchange` (single use, 60 s) and
 * opens the interview signed in as the person who clicked. The link only ever goes to that
 * person's own browser, from a panel only they can see.
 */

/** A question from the plan written in Forge, for the desktop briefing. */
export type ForgePlanItem = {
  question: string;
  why?: string;
  keyPoints?: string[];
  requirement?: string;
};

const squash = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/**
 * The plan people prepared in Forge becomes the interview's plan here, so Ribby desktop's briefing
 * shows the same questions and key points. Each item cites the role requirement it came from (or
 * the first must-have), the source the briefing can show. Replaces any plan this interview had.
 */
async function savePlanFromForge(
  scope: Scope,
  application: { id: string; jobRoleId: string },
  interviewId: string,
  items: ForgePlanItem[],
) {
  const requirements = await listRequirements(scope, application.jobRoleId);
  const fallback = requirements.find((r) => r.priority === "must") ?? requirements[0];
  if (!fallback || !items.length) return;
  const current = await getCurrentPlan(scope, interviewId);
  const planId =
    current?.plan.id ??
    (await insertPlan(scope, { interviewId, applicationId: application.id })).id;
  for (const old of current?.items ?? []) await softDeletePlanItem(scope, planId, old.id);
  await addPlanItems(
    scope,
    planId,
    items.slice(0, 20).map((it) => {
      const req =
        (it.requirement && requirements.find((r) => squash(r.text) === squash(it.requirement!))) ||
        fallback;
      const source = { kind: "requirement" as const, requirementId: req.id };
      return {
        origin: "ai" as const,
        kind: "technical" as const,
        question: it.question.slice(0, 1000),
        why: (it.why ?? "").slice(0, 1000),
        keyPoints: (it.keyPoints ?? [])
          .map((k) => k.trim().slice(0, 160))
          .filter(Boolean)
          .slice(0, 4)
          .map((text) => ({ text, sources: [source] })),
        targetType: "requirement" as const,
        targetId: req.id,
        sources: [source],
        normalisedText: normalise(it.question),
      };
    }),
  );
}

/** Start (or reuse) a live interview for the candidate and return the link that opens the app. */
export async function startLive(
  scope: Scope,
  db: Database,
  role: Role,
  input: { issueId: string; actorUserId: string; interviewId?: string; plan?: ForgePlanItem[] },
): Promise<{ interviewId: string; desktopUrl: string; openUrl: string }> {
  const { application } = await requireIssue(scope, role, input.issueId);
  let interviewId = input.interviewId;
  if (interviewId) {
    const { interview } = await requireInterview(scope, role, interviewId);
    if (interview.applicationId !== application.id) throw errors.notFound("Interview");
  } else {
    interviewId = (
      await scheduleForIssue(scope, role, {
        issueId: input.issueId,
        startsAt: new Date().toISOString(),
        durationMinutes: 60,
        actorUserId: input.actorUserId,
      })
    ).interviewId;
  }
  if (input.plan?.length) await savePlanFromForge(scope, application, interviewId, input.plan);
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const code = await createDesktopCode(db, input.actorUserId, challenge);
  const base = ribbyLinks(getEnv().APP_URL, "", scope.ctx.workspaceId, { interviewId }).desktop;
  const desktopUrl = `${base}&code=${encodeURIComponent(code)}&verifier=${encodeURIComponent(verifier)}`;
  return {
    interviewId,
    desktopUrl,
    // Jira's app frame can't open a ribby:// link (no pop-ups, no top navigation), so Forge
    // opens this page, which can. The link rides in the fragment: it never reaches a server log.
    openUrl: `${getEnv().APP_URL.replace(/\/+$/, "")}/desktop/open#${encodeURIComponent(desktopUrl)}`,
  };
}

export type LiveTranscript =
  | { status: "none" | "live" | "failed" }
  | { status: "ended"; sessionId: string; transcript: string; lines: number };

/**
 * The latest session's transcript once the interviewer ends it in the app, as
 * "Interviewer: …" / "Candidate: …" lines (the format the Forge review step reads).
 */
export async function liveTranscript(
  scope: Scope,
  role: Role,
  input: { issueId: string; interviewId: string },
): Promise<LiveTranscript> {
  const { application } = await requireIssue(scope, role, input.issueId);
  const { interview } = await requireInterview(scope, role, input.interviewId);
  if (interview.applicationId !== application.id) throw errors.notFound("Interview");
  const [latest] = await listSessionsForInterview(scope, input.interviewId);
  if (!latest) return { status: "none" };
  if (latest.status === "in_progress") return { status: "live" };
  if (latest.status === "failed") return { status: "failed" };
  const view = await getTranscript(scope, role, latest.id);
  const turns: { who: string; text: string }[] = [];
  for (const s of view.segments) {
    if (!s.text?.trim()) continue;
    const who =
      s.who === "interviewer" ? "Interviewer" : s.who === "candidate" ? "Candidate" : "Other";
    const last = turns.at(-1);
    if (last && last.who === who) last.text += ` ${s.text.trim()}`;
    else turns.push({ who, text: s.text.trim() });
  }
  return {
    status: "ended",
    sessionId: latest.id,
    transcript: turns.map((t) => `${t.who}: ${t.text}`).join("\n"),
    lines: turns.length,
  };
}
