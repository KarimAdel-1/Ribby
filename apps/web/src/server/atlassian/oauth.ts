import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";

/**
 * "Sign in with Atlassian" for Ribby desktop: OAuth 2.0 authorization code grants (3LO) with
 * the User identity API (`read:me`), the way Jira Cloud companion apps sign in.
 *
 *   desktop ──challenge, state──▶ /desktop/atlassian/start ──▶ auth.atlassian.com/authorize
 *   Atlassian ──code──▶ /desktop/atlassian/callback ──▶ token + /me (server only, client secret)
 *   callback ──one-time desktop code──▶ ribby://auth (the ordinary PKCE exchange, spec 06 D1)
 *
 * The desktop's PKCE challenge and state ride across Atlassian in a short-lived, HMAC-sealed,
 * httpOnly cookie; Atlassian's `state` is a fresh nonce bound to that cookie. The Atlassian
 * access token is used once, for `/me`, and never stored.
 */

export const OAUTH_COOKIE = "ribby_atlassian_oauth";
export const OAUTH_COOKIE_PATH = "/desktop/atlassian";
export const OAUTH_TTL_SECONDS = 600;

export type Pending = { challenge: string; state: string; nonce: string; exp: number };

const mac = (secret: string, body: string) =>
  createHmac("sha256", secret).update(`ribby-atlassian-oauth:${body}`).digest("base64url");

/** Seal the pending sign-in for the cookie. */
export function sealPending(
  secret: string,
  input: { challenge: string; state: string },
  now = Date.now(),
): { value: string; nonce: string } {
  const nonce = randomBytes(24).toString("base64url");
  const pending: Pending = { ...input, nonce, exp: now + OAUTH_TTL_SECONDS * 1000 };
  const body = Buffer.from(JSON.stringify(pending)).toString("base64url");
  return { value: `${body}.${mac(secret, body)}`, nonce };
}

const PendingShape = z.strictObject({
  challenge: z.string().min(1),
  state: z.string().min(1),
  nonce: z.string().min(1),
  exp: z.number(),
});

/** The pending sign-in from the cookie, or null if it was tampered with or has expired. */
export function openPending(
  secret: string,
  value: string | undefined,
  now = Date.now(),
): Pending | null {
  if (!value) return null;
  const [body, sig] = value.split(".");
  if (!body || !sig) return null;
  const want = Buffer.from(mac(secret, body));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    const parsed = PendingShape.safeParse(JSON.parse(Buffer.from(body, "base64url").toString()));
    if (!parsed.success || parsed.data.exp < now) return null;
    return parsed.data;
  } catch {
    return null;
  }
}

/** Atlassian's consent screen for the User identity API only. */
export function authorizeUrl(input: {
  authUrl: string;
  clientId: string;
  redirectUri: string;
  nonce: string;
}): string {
  const u = new URL("/authorize", input.authUrl);
  u.searchParams.set("audience", "api.atlassian.com");
  u.searchParams.set("client_id", input.clientId);
  u.searchParams.set("scope", "read:me");
  u.searchParams.set("redirect_uri", input.redirectUri);
  u.searchParams.set("state", input.nonce);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("prompt", "consent");
  return u.toString();
}

const TokenResponse = z.object({ access_token: z.string().min(1) });
const MeResponse = z.object({
  account_id: z.string().min(1).max(128),
  name: z.string().optional(),
});

export class AtlassianOAuthError extends Error {}

/** Exchange the code (server side, with the client secret) and read who signed in. */
export async function fetchAtlassianIdentity(input: {
  authUrl: string;
  apiUrl: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  code: string;
  fetchImpl?: typeof fetch;
}): Promise<{ accountId: string; name: string | null }> {
  const f = input.fetchImpl ?? fetch;
  const tokenRes = await f(new URL("/oauth/token", input.authUrl), {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      grant_type: "authorization_code",
      client_id: input.clientId,
      client_secret: input.clientSecret,
      code: input.code,
      redirect_uri: input.redirectUri,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  const token = TokenResponse.safeParse(tokenRes.ok ? await tokenRes.json() : null);
  if (!token.success) throw new AtlassianOAuthError(`token exchange failed (${tokenRes.status})`);

  const meRes = await f(new URL("/me", input.apiUrl), {
    headers: { authorization: `Bearer ${token.data.access_token}`, accept: "application/json" },
    signal: AbortSignal.timeout(10_000),
  });
  const me = MeResponse.safeParse(meRes.ok ? await meRes.json() : null);
  if (!me.success) throw new AtlassianOAuthError(`identity lookup failed (${meRes.status})`);
  return { accountId: me.data.account_id, name: me.data.name?.trim() || null };
}
