import { describe, expect, it, vi } from "vitest";
import {
  AtlassianOAuthError,
  authorizeUrl,
  fetchAtlassianIdentity,
  openPending,
  sealPending,
} from "./oauth";

const SECRET = "a-test-secret-that-is-long-enough-123";
const pending = { challenge: "c".repeat(43), state: "s".repeat(24) };

describe("the sealed pending sign-in", () => {
  it("round-trips, with a fresh nonce each time", () => {
    const a = sealPending(SECRET, pending, 1_000);
    const b = sealPending(SECRET, pending, 1_000);
    expect(a.nonce).not.toBe(b.nonce);
    expect(openPending(SECRET, a.value, 2_000)).toMatchObject({ ...pending, nonce: a.nonce });
  });

  it("refuses a tampered, foreign or expired cookie", () => {
    const { value } = sealPending(SECRET, pending, 0);
    const [body, sig] = value.split(".");
    const forged = Buffer.from(
      JSON.stringify({ ...pending, state: "attacker", nonce: "n", exp: 9e15 }),
    ).toString("base64url");
    expect(openPending(SECRET, `${forged}.${sig}`, 1)).toBeNull();
    expect(openPending("another-secret-that-is-long-enough-1", value, 1)).toBeNull();
    expect(openPending(SECRET, `${body}.`, 1)).toBeNull();
    expect(openPending(SECRET, undefined)).toBeNull();
    expect(openPending(SECRET, value, 10 * 60_000 + 1)).toBeNull();
  });
});

describe("authorizeUrl", () => {
  it("asks Atlassian for the identity scope only, with consent", () => {
    const u = new URL(
      authorizeUrl({
        authUrl: "https://auth.atlassian.com",
        clientId: "client",
        redirectUri: "https://ribby.test/desktop/atlassian/callback",
        nonce: "nonce",
      }),
    );
    expect(u.origin + u.pathname).toBe("https://auth.atlassian.com/authorize");
    expect(Object.fromEntries(u.searchParams)).toEqual({
      audience: "api.atlassian.com",
      client_id: "client",
      scope: "read:me",
      redirect_uri: "https://ribby.test/desktop/atlassian/callback",
      state: "nonce",
      response_type: "code",
      prompt: "consent",
    });
  });
});

describe("fetchAtlassianIdentity", () => {
  const base = {
    authUrl: "https://auth.test",
    apiUrl: "https://api.test",
    clientId: "client",
    clientSecret: "secret",
    redirectUri: "https://ribby.test/desktop/atlassian/callback",
    code: "the-code",
  };

  it("exchanges the code with the secret, then reads /me with the token", async () => {
    const fetchImpl = vi.fn(async (url: URL | RequestInfo, init?: RequestInit) => {
      const u = String(url);
      if (u === "https://auth.test/oauth/token") {
        expect(JSON.parse(String(init?.body))).toEqual({
          grant_type: "authorization_code",
          client_id: "client",
          client_secret: "secret",
          code: "the-code",
          redirect_uri: base.redirectUri,
        });
        return Response.json({ access_token: "tok" });
      }
      expect(u).toBe("https://api.test/me");
      expect(new Headers(init?.headers).get("authorization")).toBe("Bearer tok");
      return Response.json({ account_id: "557058:abc", name: " Alex Lee " });
    });
    await expect(
      fetchAtlassianIdentity({ ...base, fetchImpl: fetchImpl as typeof fetch }),
    ).resolves.toEqual({ accountId: "557058:abc", name: "Alex Lee" });
  });

  it("fails closed when Atlassian refuses the code or the identity", async () => {
    const refused = vi.fn(async () => new Response("no", { status: 400 }));
    await expect(
      fetchAtlassianIdentity({ ...base, fetchImpl: refused as typeof fetch }),
    ).rejects.toBeInstanceOf(AtlassianOAuthError);

    const noMe = vi.fn(async (url: URL | RequestInfo) =>
      String(url).endsWith("/oauth/token")
        ? Response.json({ access_token: "tok" })
        : Response.json({ nope: true }),
    );
    await expect(
      fetchAtlassianIdentity({ ...base, fetchImpl: noMe as typeof fetch }),
    ).rejects.toBeInstanceOf(AtlassianOAuthError);
  });
});
