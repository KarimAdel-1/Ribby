import { invokeRemote } from "@forge/api";
import type {
  Assessment,
  Brief,
  Pipeline,
  Comparison,
  RoleView,
  Report,
  TeamContextItem,
} from "../shared/types";

/**
 * The Ribby bridge client. Every call goes through Forge Remote, which signs it with a Forge
 * Invocation Token: Ribby reads the installation and the acting user from that token, never from
 * the body (docs/codegeist/forge-bridge-api.md).
 */

const BASE = "/api/atlassian/v1";

export class RibbyError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

async function call<T>(
  method: "GET" | "POST" | "PUT" | "PATCH",
  path: string,
  body?: unknown,
): Promise<T> {
  const res = await invokeRemote("ribby", {
    path: BASE + path,
    method,
    headers: { "content-type": "application/json", accept: "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await res.text();
  let data: unknown;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch {
    data = undefined;
  }
  if (!res.ok) {
    const err = (data as { error?: { code?: string; message?: string } } | undefined)?.error;
    throw new RibbyError(
      res.status,
      err?.code ?? "ribby_error",
      err?.message ?? "Ribby is unavailable right now.",
    );
  }
  return data as T;
}

const enc = encodeURIComponent;

export type Actor = { displayName?: string };

export const ribby = {
  install: (siteUrl: string, actor?: Actor) =>
    call<{ workspaceId: string; ribbyUrl: string }>("POST", "/install", { siteUrl, actor }),

  syncRole: (input: {
    pageId: string;
    title: string;
    url: string;
    bodyText: string;
    actor?: Actor;
  }) =>
    call<{ roleId: string; requirementCount: number; rubricStatus: string }>(
      "POST",
      "/roles/sync",
      input,
    ),
  getRole: (pageId: string) => call<RoleView>("GET", `/roles/${enc(pageId)}`),
  setTeamContext: (pageId: string, items: TeamContextItem[]) =>
    call<{ stored: number }>("POST", `/roles/${enc(pageId)}/team-context`, { items }),
  pipeline: (pageId: string) => call<Pipeline>("GET", `/roles/${enc(pageId)}/pipeline`),
  compare: (pageId: string, issueIds: string[]) =>
    call<Comparison>("POST", `/roles/${enc(pageId)}/compare`, { issueIds }),

  syncCandidate: (input: {
    issueId: string;
    issueKey: string;
    url: string;
    name: string;
    email?: string;
    rolePageId: string;
    statusName: string;
    cv?: { fileName: string; contentType: string; base64: string };
  }) => call<{ applicationId: string; cvStatus: string }>("POST", "/candidates/sync", input),
  brief: (issueId: string) => call<Brief>("GET", `/candidates/${enc(issueId)}/brief`),
  prepSources: (issueId: string) =>
    call<{ sources: { id: string; url: string }[] }>("GET", `/candidates/${enc(issueId)}/prepare`),
  prepare: (
    issueId: string,
    readableTeamChunkIds: string[],
    options?: { followUpRatingId?: string; proposeForItemId?: string },
  ) =>
    call<{ status: string; target: "interview_plan" | "cv_analysis" }>(
      "POST",
      `/candidates/${enc(issueId)}/prepare`,
      { readableTeamChunkIds, ...options },
    ),
  stage: (issueId: string, statusName: string) =>
    call<{ stage: string }>("POST", `/candidates/${enc(issueId)}/stage`, { statusName }),
  reviewTeamQuestion: (
    issueId: string,
    readableTeamChunkIds: string[],
    input: { runId: string; revision: number; decision: "apply" | "dismiss" },
  ) =>
    call<{ decision: string }>("PATCH", `/candidates/${enc(issueId)}/prepare`, {
      readableTeamChunkIds,
      ...input,
    }),
  schedule: (
    issueId: string,
    input: { startsAt: string; durationMinutes: number; interviewerAccountId?: string },
  ) =>
    call<{ interviewId: string; desktopUrl: string }>(
      "POST",
      `/candidates/${enc(issueId)}/interviews`,
      input,
    ),
  /** Live interview in Ribby desktop: the link signs the app in as the person who clicked. */
  startLive: (
    issueId: string,
    interviewId?: string,
    plan?: { question: string; why?: string; keyPoints?: string[]; requirement?: string }[],
  ) =>
    /** `openUrl`: a ribby.online page that opens the app (Jira's frame can't open ribby://). */
    call<{ interviewId: string; desktopUrl: string; openUrl?: string }>(
      "POST",
      `/candidates/${enc(issueId)}/live`,
      {
        ...(interviewId ? { interviewId } : {}),
        ...(plan?.length ? { plan } : {}),
      },
    ),
  liveTranscript: (issueId: string, interviewId: string) =>
    call<
      | { status: "none" | "live" | "failed" }
      | { status: "ended"; sessionId: string; transcript: string; lines: number }
    >("GET", `/candidates/${enc(issueId)}/live?interviewId=${enc(interviewId)}`),
  sampleInterview: (issueId: string, transcript: string) =>
    call<{ status: string }>("PUT", `/candidates/${enc(issueId)}/interviews`, { transcript }),
  report: (issueId: string) => call<Report>("GET", `/candidates/${enc(issueId)}/report`),

  // Human review, done in Jira: people confirm or change ratings and approve the report.
  assessment: (issueId: string) =>
    call<Assessment>("GET", `/candidates/${enc(issueId)}/assessment`),
  confirmRating: (
    issueId: string,
    ratingId: string,
    change?: { rating: number | null; reason: string },
  ) =>
    call<unknown>(
      "POST",
      `/candidates/${enc(issueId)}/assessment/ratings/${enc(ratingId)}`,
      change ?? {},
    ),
  /** `opened`: the ratings the panel showed, with their evidence (Ribby requires each be opened first). */
  acceptAllRatings: (issueId: string, opened: string[]) =>
    call<unknown>("POST", `/candidates/${enc(issueId)}/assessment/ratings/accept-all`, { opened }),
  approveReport: (issueId: string) =>
    call<unknown>("POST", `/candidates/${enc(issueId)}/report/approve`),
  /** `competencies`: the rubric published in Forge, so Ribby's copy for the live prompts matches it. */
  publishRubric: (
    pageId: string,
    competencies?: { name: string; weight: number; description: string }[],
  ) =>
    call<unknown>(
      "POST",
      `/roles/${enc(pageId)}/rubric/publish`,
      competencies?.length ? { competencies } : undefined,
    ),
};
