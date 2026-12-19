import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWK } from "jose";
import { beforeAll, describe, expect, it } from "vitest";
import {
  APP_ACCOUNT_ID,
  authenticateForgeRequest,
  devBridgeEnabled,
  expectedAudience,
  expectedAudiences,
  FIT_ISSUER,
  verifyForgeToken,
  type BridgeAuthConfig,
} from "./fit";

/**
 * FIT verification with a locally generated RS256 key and a local JWKS standing in for
 * Atlassian's (tests never reach the network). Claim names follow Atlassian's "Forge remote
 * essentials": app.id, app.installationId, context.cloudId, context.siteUrl, principal.
 */

const APP_UUID = "8db33809-1f32-48bb-8c52-5877dab48107";
const APP_ARI = `ari:cloud:ecosystem::app/${APP_UUID}`;
const INSTALLATION = "ari:cloud:ecosystem::installation/2b2d5a3c-1111-4bbb-8ccc-0123456789ab";
const CLOUD = "a436116f-02ce-4520-8fbb-7301462a1674";
const ACCOUNT = "557058:f58131cb-b67d-43c7-b30d-6b58d40bd077";

let privateKey: CryptoKey;
let otherKey: CryptoKey;
let jwks: ReturnType<typeof createLocalJWKSet>;

beforeAll(async () => {
  const pair = await generateKeyPair("RS256", { extractable: true });
  privateKey = pair.privateKey;
  otherKey = (await generateKeyPair("RS256")).privateKey;
  const jwk: JWK = {
    ...(await exportJWK(pair.publicKey)),
    kid: "forge/invocation-token/test",
    alg: "RS256",
    use: "sig",
  };
  jwks = createLocalJWKSet({ keys: [jwk] });
});

type Claims = Record<string, unknown>;
const baseClaims = (): Claims => ({
  app: { id: APP_ARI, installationId: INSTALLATION, appVersion: "1.0.0" },
  context: { cloudId: CLOUD, siteUrl: "https://acme.atlassian.net" },
  principal: ACCOUNT,
});

async function sign(
  claims: Claims = baseClaims(),
  opts: { iss?: string; aud?: string; exp?: number; key?: CryptoKey; kid?: string } = {},
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT(claims)
    .setProtectedHeader({ alg: "RS256", kid: opts.kid ?? "forge/invocation-token/test" })
    .setIssuer(opts.iss ?? FIT_ISSUER)
    .setAudience(opts.aud ?? APP_ARI)
    .setIssuedAt(now)
    .setNotBefore(now)
    .setExpirationTime(opts.exp ?? now + 25)
    .setJti("test-jti")
    .sign(opts.key ?? privateKey);
}

describe("verifyForgeToken", () => {
  it("reads installation, cloud, account and site from a valid token", async () => {
    const id = await verifyForgeToken(await sign(), APP_ARI, jwks);
    expect(id).toEqual({
      installationId: INSTALLATION,
      cloudId: CLOUD,
      accountId: ACCOUNT,
      siteUrl: "https://acme.atlassian.net",
      via: "fit",
    });
  });

  it("accepts the bare app UUID as configuration", async () => {
    expect(expectedAudience(APP_UUID)).toBe(APP_ARI);
    await expect(verifyForgeToken(await sign(), APP_UUID, jwks)).resolves.toMatchObject({
      accountId: ACCOUNT,
    });
  });

  it.each([
    ["another audience", { aud: "ari:cloud:ecosystem::app/00000000-0000-4000-8000-000000000000" }],
    ["another issuer", { iss: "someone-else" }],
    ["an expired token", { exp: Math.floor(Date.now() / 1000) - 120 }],
  ])("refuses %s", async (_label, opts) => {
    await expect(
      verifyForgeToken(await sign(baseClaims(), opts), APP_ARI, jwks),
    ).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
    });
  });

  it("refuses a token signed with a key that isn't in the JWKS", async () => {
    await expect(
      verifyForgeToken(await sign(baseClaims(), { key: otherKey }), APP_ARI, jwks),
    ).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
  });

  it("refuses a tampered payload", async () => {
    const [h, , s] = (await sign()).split(".");
    const forged = Buffer.from(
      JSON.stringify({ ...baseClaims(), app: { id: APP_ARI, installationId: "other" } }),
    ).toString("base64url");
    await expect(verifyForgeToken(`${h}.${forged}.${s}`, APP_ARI, jwks)).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
    });
  });

  it("trusts several apps (comma-separated), each only with its own app.id", async () => {
    const OTHER = "ari:cloud:ecosystem::app/0f1e2d3c-4b5a-4968-8776-655443322110";
    const trusted = `${APP_UUID}, ${OTHER}`;
    expect(expectedAudiences(trusted)).toEqual([APP_ARI, OTHER]);
    await expect(verifyForgeToken(await sign(), trusted, jwks)).resolves.toMatchObject({
      accountId: ACCOUNT,
    });
    const other = { ...baseClaims(), app: { id: OTHER, installationId: INSTALLATION } };
    await expect(
      verifyForgeToken(await sign(other, { aud: OTHER }), trusted, jwks),
    ).resolves.toMatchObject({ accountId: ACCOUNT });
    // Addressed to one trusted app while claiming to be the other: refused.
    await expect(verifyForgeToken(await sign(other), trusted, jwks)).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
    });
    // Neither app is the configured one: refused.
    await expect(
      verifyForgeToken(await sign(other, { aud: OTHER }), APP_ARI, jwks),
    ).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
    });
  });

  it("refuses an app.id that doesn't match the audience", async () => {
    const claims = {
      ...baseClaims(),
      app: { id: "ari:cloud:ecosystem::app/other", installationId: INSTALLATION },
    };
    await expect(verifyForgeToken(await sign(claims), APP_ARI, jwks)).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
    });
  });

  it("refuses a token without installation or cloud", async () => {
    const noInstall = { ...baseClaims(), app: { id: APP_ARI } };
    const noCloud = { ...baseClaims(), context: {} };
    for (const claims of [noInstall, noCloud]) {
      await expect(verifyForgeToken(await sign(claims), APP_ARI, jwks)).rejects.toMatchObject({
        code: "UNAUTHENTICATED",
      });
    }
  });

  it("an app call (no principal) has no account; a malformed or reserved principal is refused", async () => {
    const { principal: _p, ...noPrincipal } = baseClaims();
    expect((await verifyForgeToken(await sign(noPrincipal), APP_ARI, jwks)).accountId).toBeNull();
    for (const principal of ["", "has space", APP_ACCOUNT_ID, 42]) {
      await expect(
        verifyForgeToken(await sign({ ...baseClaims(), principal }), APP_ARI, jwks),
      ).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
    }
  });

  it("drops a site URL that isn't https", async () => {
    const claims = { ...baseClaims(), context: { cloudId: CLOUD, siteUrl: "javascript:alert(1)" } };
    expect((await verifyForgeToken(await sign(claims), APP_ARI, jwks)).siteUrl).toBeNull();
  });
});

describe("authenticateForgeRequest", () => {
  const SECRET = "dev-secret-at-least-16";
  const dev: BridgeAuthConfig = { nodeEnv: "test", appId: APP_ARI, devSecret: SECRET };
  const req = (headers: Record<string, string>) =>
    new Request("http://localhost/api/atlassian/v1/install", { method: "POST", headers });
  const devHeaders = {
    "x-ribby-dev-secret": SECRET,
    "x-ribby-dev-installation": "inst-1",
    "x-ribby-dev-cloud": "cloud-1",
    "x-ribby-dev-account": "acct-1",
  };

  it("verifies the bearer token", async () => {
    const id = await authenticateForgeRequest(
      req({ authorization: `Bearer ${await sign()}` }),
      { ...dev, devSecret: undefined },
      () => jwks,
    );
    expect(id.via).toBe("fit");
  });

  it("refuses a missing or malformed header, and any token when no app ID is configured", async () => {
    const cfg = { ...dev, devSecret: undefined };
    await expect(authenticateForgeRequest(req({}), cfg, () => jwks)).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
    });
    await expect(
      authenticateForgeRequest(req({ authorization: "Basic abc" }), cfg, () => jwks),
    ).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
    await expect(
      authenticateForgeRequest(
        req({ authorization: `Bearer ${await sign()}` }),
        { ...cfg, appId: undefined },
        () => jwks,
      ),
    ).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
  });

  it("accepts the dev headers outside production only", async () => {
    expect(await authenticateForgeRequest(req(devHeaders), dev, () => jwks)).toEqual({
      installationId: "inst-1",
      cloudId: "cloud-1",
      accountId: "acct-1",
      siteUrl: null,
      via: "dev",
    });
    const prod: BridgeAuthConfig = { ...dev, nodeEnv: "production" };
    expect(devBridgeEnabled(prod)).toBe(false);
    // In production the dev headers are ignored: without a token the call is refused.
    await expect(authenticateForgeRequest(req(devHeaders), prod, () => jwks)).rejects.toMatchObject(
      {
        code: "UNAUTHENTICATED",
      },
    );
  });

  it("refuses a wrong dev secret, and missing dev identity headers", async () => {
    await expect(
      authenticateForgeRequest(
        req({ ...devHeaders, "x-ribby-dev-secret": "wrong-secret-xxxxxxx" }),
        dev,
        () => jwks,
      ),
    ).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
    const { "x-ribby-dev-cloud": _c, ...noCloud } = devHeaders;
    await expect(authenticateForgeRequest(req(noCloud), dev, () => jwks)).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
    });
  });

  it("dev headers without an account are an app call", async () => {
    const { "x-ribby-dev-account": _a, ...appOnly } = devHeaders;
    expect((await authenticateForgeRequest(req(appOnly), dev, () => jwks)).accountId).toBeNull();
  });
});
