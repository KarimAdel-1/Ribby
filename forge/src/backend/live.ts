import { getAppContext } from "@forge/api";
import { kvs } from "@forge/kvs";
import { getCandidate, getCv, getRoleLink, getRolePage, siteUrl } from "./atlassian";
import { engine } from "./engine";
import { RibbyError, ribby } from "./ribby";
import { submitTranscript } from "./service";
import { getRole } from "./store";

/**
 * The live interview, in Ribby desktop beside the video call (Codegeist 2026).
 *
 * Everything else in Ribby runs inside Forge. The live part can't: it captures audio on the
 * interviewer's computer and transcribes it as people speak. So the Interview step reaches the
 * Ribby service through Forge Remote (signed with a Forge Invocation Token) only for this:
 *
 *   1. "Run it live" sends the role and the candidate (with the CV) to Ribby, starts the
 *      interview there and returns a `ribby://` link that opens the desktop app already signed
 *      in as the person who clicked (people from Jira have no Ribby password).
 *   2. While the panel is open it asks whether the session has ended; when it has, the
 *      transcript comes back into Forge and the usual Review step starts on it. Nothing about the
 *      ratings or the report happens outside Forge.
 */

type Saved = { interviewId: string; startedAt: string; importedSessionId?: string };
const key = (issueId: string) => `live-interview:${issueId}`;

export type LiveStatus =
  | { status: "none" }
  | { status: "live" | "waiting" | "failed"; startedAt: string }
  | { status: "imported" | "empty"; startedAt: string };

const UNREACHABLE =
  "Ribby desktop's service isn't reachable right now. You can still paste or attach the transcript.";

function friendly(e: unknown): never {
  if (e instanceof RibbyError && e.status >= 500) throw new Error(UNREACHABLE);
  if (e instanceof RibbyError) throw new Error(e.message);
  if (e instanceof Error && /remote|fetch|ECONN|ENOTFOUND|timed? ?out/i.test(e.message))
    throw new Error(UNREACHABLE);
  throw e;
}

/** The candidate's page in the Ribby app in Jira (the work item if the app's ids aren't known). */
export function ribbyCandidateUrl(site: string, issueKey: string) {
  try {
    const { appAri, environmentAri } = getAppContext();
    return `${site}/jira/apps/${appAri.appId}/${environmentAri.environmentId}/candidates/${issueKey}`;
  } catch {
    return `${site}/browse/${issueKey}`;
  }
}

export async function startLive(issueKey: string): Promise<{ desktopUrl: string }> {
  // `desktopUrl` is what the panel opens: the hand-off page when the service gives one.
  const c = await getCandidate(issueKey);
  const link = await getRoleLink(c.id);
  if (!link) throw new Error("Link a role before starting the interview.");
  const [site, role, page, cv] = await Promise.all([
    siteUrl(),
    getRole(link.pageId),
    getRolePage(link.pageId),
    getCv(c),
  ]);
  try {
    // The service learns the site and the person from the signed token; these are idempotent.
    await ribby.install(site);
    await ribby.syncRole({
      pageId: page.pageId,
      title: page.title,
      url: role?.url ?? `${site}/wiki${page.webui}`,
      bodyText: page.bodyText,
    });
    await ribby.syncCandidate({
      issueId: c.id,
      issueKey: c.key,
      // Where Ribby desktop sends the interviewer after the interview: the candidate's page in Ribby.
      url: ribbyCandidateUrl(site, c.key),
      name: c.name,
      email: c.email,
      rolePageId: link.pageId,
      statusName: c.statusName,
      cv,
    });
    // The service only schedules interviews for a published rubric. Its copy drives the live
    // prompts only; the rubric people review and publish, and the scoring, stay in Forge.
    // Send the rubric published here, so Ribby's copy matches it and never waits on a draft.
    const view = await engine.getRole(link.pageId).catch(() => undefined);
    const published =
      view?.rubric?.status === "published"
        ? view.rubric.competencies.map((c) => ({
            name: c.name.slice(0, 100),
            weight: c.weight,
            description: c.description.slice(0, 1_000),
          }))
        : undefined;
    await ribby.publishRubric(link.pageId, published);
    const saved = (await kvs.get(key(c.id))) as Saved | undefined;
    // Reuse an interview that hasn't produced a transcript yet; after one did, start a new one.
    const reuse = saved && !saved.importedSessionId ? saved.interviewId : undefined;
    // The plan people prepared (and edited) here is the one Ribby desktop shows in its briefing.
    const brief = await engine.brief(c.id).catch(() => undefined);
    const plan = (brief?.plan.items ?? []).slice(0, 20).map((i) => ({
      question: i.question.slice(0, 1000),
      why: i.reason ? i.reason.slice(0, 1000) : undefined,
      keyPoints: i.keyPoints?.length
        ? i.keyPoints.map((k) => k.slice(0, 300)).slice(0, 4)
        : undefined,
      requirement: i.sources.find((s) => s.kind === "requirement")?.label.slice(0, 1000),
    }));
    const res = await ribby.startLive(c.id, reuse, plan);
    await kvs.set(key(c.id), {
      interviewId: res.interviewId,
      startedAt: reuse && saved ? saved.startedAt : new Date().toISOString(),
    } satisfies Saved);
    return { desktopUrl: res.openUrl ?? res.desktopUrl };
  } catch (e) {
    friendly(e);
  }
}

/**
 * Where the live interview is. When the interviewer has ended it in the app, its transcript is
 * submitted to Forge's own review step once (the session id is remembered so it never repeats).
 */
export async function liveStatus(issueKey: string): Promise<LiveStatus> {
  const c = await getCandidate(issueKey);
  const saved = (await kvs.get(key(c.id))) as Saved | undefined;
  if (!saved) return { status: "none" };
  if (saved.importedSessionId) return { status: "imported", startedAt: saved.startedAt };
  let t: Awaited<ReturnType<typeof ribby.liveTranscript>>;
  try {
    t = await ribby.liveTranscript(c.id, saved.interviewId);
  } catch (e) {
    friendly(e);
  }
  if (t.status === "none") return { status: "waiting", startedAt: saved.startedAt };
  if (t.status !== "ended") return { status: t.status, startedAt: saved.startedAt };
  if (t.transcript.trim().length < 20) return { status: "empty", startedAt: saved.startedAt };
  await submitTranscript(issueKey, t.transcript);
  await kvs.set(key(c.id), { ...saved, importedSessionId: t.sessionId } satisfies Saved);
  return { status: "imported", startedAt: saved.startedAt };
}
