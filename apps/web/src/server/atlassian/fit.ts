import "server-only";
import { timingSafeEqual } from "node:crypto";
import { createRemoteJWKSet, errors as joseErrors, jwtVerify, type JWTVerifyGetKey } from "jose";
import { DomainError } from "@ii/shared";

/**
 * Forge Invocation Token (FIT) verification for the Atlassian bridge
 * (docs/codegeist/forge-bridge-api.md "Transport and auth").
 *
 * Forge Remote sends `Authorization: Bearer <FIT>`. Per Atlassian's "Forge remote essentials"
 * (https://developer.atlassian.com/platform/forge/remote/essentials/, checked 10 Dec 2026):
 *   - signed with RS256 keys published at FORGE_JWKS_URL;
 *   - `iss` is "forge/invocation-token", `aud` is the app ID (an ARI), and `app.id` must match a
 *     trusted app ID too (here: ATLASSIAN_FORGE_APP_ID, one ID or several separated by commas:
 *     the app shared by installation link and its Marketplace copy run the same code);
 *   - `app.installationId` identifies the installation, `context.cloudId` the site,
 *     `context.siteUrl` its address, and `principal` the account that invoked the app (UI
 *     modules and the resolvers they call).
 * Tenant and user identity come only from here (or the dev headers below), never from a body.
 */

export const FORGE_JWKS_URL = "https://forge.cdn.prod.atlassian-dev.net/.well-known/jwks.json";
export const FIT_ISSUER = "forge/invocation-token";
const APP_ARI_PREFIX = "ari:cloud:ecosystem::app/";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Atlassian IDs are opaque, but always short printable strings without spaces. */
const ID_RE = /^[\x21-\x7e]{1,300}$/;

export type ForgeIdentity = {
  installationId: string;
  cloudId: string;
  /**
   * The acting user's Atlassian account ID, or null when the app itself is calling (Forge
   * triggers such as "issue updated" run without a user). Routes decide whether they accept that.
   */
  accountId: string | null;
  /** From the token (`context.siteUrl`); null for the dev headers. */
  siteUrl: string | null;
  via: "fit" | "dev";
};

export type BridgeAuthConfig = {
  nodeEnv: "development" | "test" | "production";
  appId: string | undefined;
  devSecret: string | undefined;
};

const invalid = () =>
  new DomainError("UNAUTHENTICATED", "The Forge invocation token is missing or invalid.");

/** The audience the token must carry: the ARI, whether the env holds it or the bare UUID. */
export function expectedAudience(appId: string): string {
  const trimmed = appId.trim();
  return UUID_RE.test(trimmed) ? `${APP_ARI_PREFIX}${trimmed}` : trimmed;
}

/** Every trusted app's audience, from one app ID or several separated by commas. */
export function expectedAudiences(appIds: string): string[] {
  return [...new Set(appIds.split(",").map(expectedAudience).filter(Boolean))];
}

// jose caches the fetched keys and refetches (rate-limited) when a token names an unknown key,
// so Atlassian's key rotation needs nothing from us. One set per process.
let remoteJwks: JWTVerifyGetKey | undefined;
export function forgeJwks(): JWTVerifyGetKey {
  remoteJwks ??= createRemoteJWKSet(new URL(FORGE_JWKS_URL), {
    cacheMaxAge: 10 * 60_000,
    cooldownDuration: 30_000,
    timeoutDuration: 5_000,
  });
  return remoteJwks;
}

/** Reserved for the app's own account row (provision.ts); never accepted as a person's ID. */
export const APP_ACCOUNT_ID = "ribby:app";

const str = (v: unknown): string | null => (typeof v === "string" && ID_RE.test(v) ? v : null);
const account = (v: unknown): string | null => {
  const id = str(v);
  return id && id !== APP_ACCOUNT_ID ? id : null;
};
const obj = (v: unknown): Record<string, unknown> =>
  v !== null && typeof v === "object" ? (v as Record<string, unknown>) : {};

/** Verify a FIT and read the identity from it. Throws UNAUTHENTICATED on any problem. */
export async function verifyForgeToken(
  token: string,
  appId: string,
  jwks: JWTVerifyGetKey,
  now?: Date,
): Promise<ForgeIdentity> {
  const audiences = expectedAudiences(appId);
  if (audiences.length === 0) throw invalid();
  let payload: Record<string, unknown>;
  try {
    ({ payload } = await jwtVerify(token, jwks, {
      issuer: FIT_ISSUER,
      audience: audiences,
      algorithms: ["RS256"],
      requiredClaims: ["exp", "iat"],
      // Forge tokens live about 25 seconds; a little leeway for clock drift.
      clockTolerance: 30,
      currentDate: now,
    }));
  } catch (err) {
    // Only the reason class is useful; the token itself is never logged or echoed.
    if (err instanceof joseErrors.JOSEError) throw invalid();
    throw err;
  }
  const app = obj(payload.app);
  const context = obj(payload.context);
  // `app.id` must be a trusted app and the one the token is addressed to (Atlassian: check it
  // against a trusted value), so one app's token can't speak for another.
  const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (typeof app.id !== "string" || !audiences.includes(app.id) || !aud.includes(app.id)) {
    throw invalid();
  }
  const installationId = str(app.installationId);
  const cloudId = str(context.cloudId);
  if (!installationId || !cloudId) throw invalid();
  // Calls with no user behind them (triggers, scheduled functions) carry no `principal`: null
  // here, and only the routes that allow app calls accept them (with-atlassian.ts).
  if (payload.principal !== undefined && !account(payload.principal)) throw invalid();
  const accountId = account(payload.principal);
  const siteUrl = typeof context.siteUrl === "string" ? safeSiteUrl(context.siteUrl) : null;
  return { installationId, cloudId, accountId, siteUrl, via: "fit" };
}

/** An https URL's origin, or null. */
export function safeSiteUrl(raw: string): string | null {
  try {
    const u = new URL(raw);
    return u.protocol === "https:" ? u.origin : null;
  } catch {
    return null;
  }
}

function sameSecret(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Whether the dev headers are honoured at all: a secret is set and this isn't production. */
export function devBridgeEnabled(config: BridgeAuthConfig): boolean {
  return Boolean(config.devSecret) && config.nodeEnv !== "production";
}

/**
 * Authenticate a bridge request: the dev headers when they are enabled and present, else the
 * FIT. Without ATLASSIAN_FORGE_APP_ID no token can be checked, so every FIT call is refused.
 */
export async function authenticateForgeRequest(
  req: Request,
  config: BridgeAuthConfig,
  jwks: () => JWTVerifyGetKey = forgeJwks,
): Promise<ForgeIdentity> {
  const devSecret = req.headers.get("x-ribby-dev-secret");
  if (devSecret !== null && devBridgeEnabled(config)) {
    if (!sameSecret(devSecret, config.devSecret!)) throw invalid();
    const installationId = str(req.headers.get("x-ribby-dev-installation"));
    const cloudId = str(req.headers.get("x-ribby-dev-cloud"));
    // No account header: the app itself is calling (like a Forge trigger).
    const rawAccount = req.headers.get("x-ribby-dev-account");
    const accountId = rawAccount === null ? null : account(rawAccount);
    if (!installationId || !cloudId || (rawAccount !== null && !accountId)) throw invalid();
    return { installationId, cloudId, accountId, siteUrl: null, via: "dev" };
  }
  const header = req.headers.get("authorization") ?? "";
  const match = /^Bearer\s+([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/.exec(header.trim());
  if (!match || !config.appId) throw invalid();
  return verifyForgeToken(match[1]!, config.appId, jwks());
}
