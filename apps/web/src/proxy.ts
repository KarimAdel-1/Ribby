import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Two jobs, both before any page renders:
 *
 * 1. Jira only (RIBBY_JIRA_ONLY=true, the production default): Ribby is used inside Jira,
 *    Confluence and Rovo. This server only backs "Run it live" (the Forge Remote bridge under
 *    /api/atlassian) and Ribby desktop, which Jira signs in with a one-time link or which signs
 *    in with Atlassian (/desktop/sign-in goes to /desktop/atlassian/start). So the web app and
 *    its account pages send people to /jira, which explains where Ribby lives. The API, the
 *    desktop's code exchange and the public pages are untouched.
 * 2. Otherwise (development, tests): a fast redirect for signed-out visitors to /app. This only
 *    checks that a session cookie exists; the real check (session valid, membership, role)
 *    happens on the server in every layout and API handler. Never rely on it for authorization.
 */
export function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (process.env.RIBBY_JIRA_ONLY === "true") {
    // Ribby desktop's sign-in button: Sign in with Atlassian, with the same PKCE parameters.
    if (path === "/desktop/sign-in") {
      const url = new URL("/desktop/atlassian/start", request.url);
      url.search = request.nextUrl.search;
      return NextResponse.redirect(url);
    }
    return NextResponse.redirect(new URL("/jira", request.url));
  }
  if (path === "/app" || path.startsWith("/app/")) {
    const hasSession = getSessionCookie(request, { cookiePrefix: "ii" });
    if (!hasSession) {
      const url = new URL("/sign-in", request.url);
      url.searchParams.set("next", path);
      return NextResponse.redirect(url);
    }
  }
  return NextResponse.next();
}

/** The web screens people could use on their own: the app and the account pages. Next.js reads
 *  this list at build time, so it must stay a literal. */
export const config = {
  matcher: [
    "/app/:path*",
    "/sign-in",
    "/sign-up",
    "/forgot-password",
    "/reset-password",
    "/invite/:path*",
    "/verified",
    "/desktop/sign-in",
  ],
};
