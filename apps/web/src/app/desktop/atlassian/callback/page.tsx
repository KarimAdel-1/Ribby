import { listMyWorkspaces, upsertUser } from "@ii/database";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getTranslations } from "next-intl/server";
import { OpenDesktopApp } from "@/components/desktop/open-desktop-app";
import { LogoMark } from "@/components/logo";
import {
  AtlassianOAuthError,
  fetchAtlassianIdentity,
  OAUTH_COOKIE,
  OAUTH_COOKIE_PATH,
  openPending,
} from "@/server/atlassian/oauth";
import { atlassianUserIdentity, displayNameHint } from "@/server/atlassian/provision";
import { getDb } from "@/server/db";
import { getEnv } from "@/server/env";
import { createDesktopCode } from "@/server/services/desktop-auth";

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: (await getTranslations("pageTitle"))("desktopAtlassian"),
    robots: { index: false },
  };
}
export const dynamic = "force-dynamic";

type Problem = "invalid" | "not_configured" | "expired" | "denied" | "failed" | "no_workspace";

/**
 * "Sign in with Atlassian", step 2 (server/atlassian/oauth.ts): Atlassian sends the browser back
 * with a code. Check it belongs to the sign-in this browser started, confirm the Atlassian
 * account, and hand Ribby desktop the same one-time code the web sign-in does. The account maps
 * to the Ribby user that Jira's bridge creates for it (provision.ts), so the app sees the same
 * workspaces as the person's Jira site.
 */
export default async function AtlassianCallbackPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const raw = await searchParams;
  const t = await getTranslations("desktopAtlassian");
  const one = (k: string) => (typeof raw[k] === "string" ? raw[k] : undefined);

  const shell = (body: React.ReactNode) => (
    <main id="main" className="flex min-h-dvh items-center justify-center bg-canvas px-4">
      <div className="w-full max-w-md rounded-[24px] border border-white/90 bg-white/70 p-8 text-center backdrop-blur-xl">
        <LogoMark className="mx-auto h-10 w-10" />
        {body}
      </div>
    </main>
  );
  const problem = (p: Problem) => {
    const key = {
      invalid: "invalid",
      not_configured: "notConfigured",
      expired: "expired",
      denied: "denied",
      failed: "failed",
      no_workspace: "noWorkspace",
    }[p];
    return shell(
      <>
        <h1 className="mt-4 text-[22px] font-medium tracking-[-0.02em]">{t(`${key}Title`)}</h1>
        <p className="mt-2 text-[14px] text-muted">{t(`${key}Body`)}</p>
      </>,
    );
  };

  const error = one("error");
  if (error === "not_configured") return problem("not_configured");
  if (error === "access_denied") return problem("denied");
  if (error) return problem("invalid");

  const env = getEnv();
  if (!env.ATLASSIAN_OAUTH_CLIENT_ID || !env.ATLASSIAN_OAUTH_CLIENT_SECRET) {
    return problem("not_configured");
  }
  const pending = openPending(env.BETTER_AUTH_SECRET, (await cookies()).get(OAUTH_COOKIE)?.value);
  if (!pending) return problem("expired");
  const code = one("code");
  if (!code || one("state") !== pending.nonce) return problem("invalid");

  let identity: { accountId: string; name: string | null };
  try {
    identity = await fetchAtlassianIdentity({
      authUrl: env.ATLASSIAN_AUTH_URL,
      apiUrl: env.ATLASSIAN_API_URL,
      clientId: env.ATLASSIAN_OAUTH_CLIENT_ID,
      clientSecret: env.ATLASSIAN_OAUTH_CLIENT_SECRET,
      redirectUri: new URL(`${OAUTH_COOKIE_PATH}/callback`, env.APP_URL).toString(),
      code,
    });
  } catch (e) {
    if (e instanceof AtlassianOAuthError) return problem("failed");
    throw e;
  }

  const db = getDb();
  const name = displayNameHint(identity.name);
  const userId = await upsertUser(db, {
    ...atlassianUserIdentity(identity.accountId),
    displayName: name,
  });
  if ((await listMyWorkspaces(db, userId)).length === 0) return problem("no_workspace");

  const desktopCode = await createDesktopCode(db, userId, pending.challenge);
  const href = `ribby://auth?code=${encodeURIComponent(desktopCode)}&state=${encodeURIComponent(pending.state)}`;
  return shell(
    <>
      <h1 className="mt-4 text-[22px] font-medium tracking-[-0.02em]">{t("opening")}</h1>
      <p className="mt-2 text-[14px] text-muted">{t("body", { name: name ?? t("someone") })}</p>
      <OpenDesktopApp href={href} label={t("open")} noAppLabel={t("noApp")} />
    </>,
  );
}
