import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { config, proxy } from "./proxy";

const req = (path: string, cookie?: string) =>
  new NextRequest(new URL(path, "https://ribby.test"), {
    headers: cookie ? { cookie } : {},
  });

afterEach(() => vi.unstubAllEnvs());

describe("proxy", () => {
  it("sends the web app and account pages to /jira when Ribby is Jira only", () => {
    vi.stubEnv("RIBBY_JIRA_ONLY", "true");
    for (const path of ["/app", "/app/northwind", "/sign-in", "/sign-up"]) {
      const res = proxy(req(path, "ii.session_token=x"));
      expect(res.headers.get("location")).toBe("https://ribby.test/jira");
    }
  });

  it("sends Ribby desktop's sign-in to Sign in with Atlassian, keeping its PKCE parameters", () => {
    vi.stubEnv("RIBBY_JIRA_ONLY", "true");
    const res = proxy(req("/desktop/sign-in?challenge=c&state=s"));
    expect(res.headers.get("location")).toBe(
      "https://ribby.test/desktop/atlassian/start?challenge=c&state=s",
    );
  });

  it("otherwise sends signed-out visitors of /app to sign-in, and lets the rest through", () => {
    vi.stubEnv("RIBBY_JIRA_ONLY", "");
    expect(proxy(req("/app/northwind")).headers.get("location")).toBe(
      "https://ribby.test/sign-in?next=%2Fapp%2Fnorthwind",
    );
    expect(proxy(req("/sign-in")).headers.get("location")).toBeNull();
  });

  it("never matches the API, so Forge Remote and the desktop exchange keep working", () => {
    expect(config.matcher.some((m) => m.startsWith("/api"))).toBe(false);
  });
});
