/**
 * "Open in Ribby" links from the web app (the Zoom/Teams pattern; structure after Jitsi Meet's
 * deep-linking page, no code taken): `ribby://interview/<interviewId>?workspace=<workspaceId>`.
 * The browser asks "Open Ribby?", Windows starts the app (or hands the link to the running one)
 * and the app opens that interview's briefing. Anything else is ignored.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type OpenInterview = { workspaceId: string; interviewId: string };

/**
 * From Jira ("Run it live in Ribby desktop"), the link also carries a one-time desktop sign-in
 * code and its PKCE verifier (`&code=…&verifier=…`): people who use Ribby from Jira have no Ribby
 * password, so the app signs in with these through the ordinary code exchange (single use, 60 s).
 */
export type Handoff = { code: string; verifier: string };

const OPAQUE = /^[A-Za-z0-9_-]{32,128}$/;

export function parseOpenInterview(url: string): (OpenInterview & { handoff?: Handoff }) | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== "ribby:" || u.hostname !== "interview") return null;
  const interviewId = u.pathname.replace(/^\/+|\/+$/g, "");
  const workspaceId = u.searchParams.get("workspace") ?? "";
  if (!UUID.test(interviewId) || !UUID.test(workspaceId)) return null;
  const open = { workspaceId: workspaceId.toLowerCase(), interviewId: interviewId.toLowerCase() };
  const code = u.searchParams.get("code") ?? "";
  const verifier = u.searchParams.get("verifier") ?? "";
  // Both or neither: a half hand-off is ignored and the app opens as it is signed in.
  if (OPAQUE.test(code) && OPAQUE.test(verifier)) return { ...open, handoff: { code, verifier } };
  return open;
}
