import { DesktopSignInQuery } from "@ii/validation";
import { NextResponse, type NextRequest } from "next/server";
import { getEnv } from "@/server/env";
import {
  authorizeUrl,
  OAUTH_COOKIE,
  OAUTH_COOKIE_PATH,
  OAUTH_TTL_SECONDS,
  sealPending,
} from "@/server/atlassian/oauth";

export const dynamic = "force-dynamic";

/**
 * "Sign in with Atlassian", step 1: Ribby desktop opened this in the system browser with its
 * PKCE challenge and state. Seal them in a short-lived cookie and send the browser to
 * Atlassian's consent screen. Problems land on the callback page, which explains them.
 */
export function GET(request: NextRequest) {
  const env = getEnv();
  const fail = (error: string) =>
    NextResponse.redirect(new URL(`${OAUTH_COOKIE_PATH}/callback?error=${error}`, env.APP_URL));

  const parsed = DesktopSignInQuery.safeParse({
    challenge: request.nextUrl.searchParams.get("challenge"),
    state: request.nextUrl.searchParams.get("state"),
  });
  if (!parsed.success) return fail("invalid");
  if (!env.ATLASSIAN_OAUTH_CLIENT_ID || !env.ATLASSIAN_OAUTH_CLIENT_SECRET) {
    return fail("not_configured");
  }

  const { value, nonce } = sealPending(env.BETTER_AUTH_SECRET, parsed.data);
  const res = NextResponse.redirect(
    authorizeUrl({
      authUrl: env.ATLASSIAN_AUTH_URL,
      clientId: env.ATLASSIAN_OAUTH_CLIENT_ID,
      redirectUri: new URL(`${OAUTH_COOKIE_PATH}/callback`, env.APP_URL).toString(),
      nonce,
    }),
  );
  res.cookies.set(OAUTH_COOKIE, value, {
    httpOnly: true,
    secure: env.APP_URL.startsWith("https:"),
    sameSite: "lax",
    path: OAUTH_COOKIE_PATH,
    maxAge: OAUTH_TTL_SECONDS,
  });
  return res;
}
