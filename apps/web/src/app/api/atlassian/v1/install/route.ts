import { setAtlassianSiteUrl, getAtlassianInstallation } from "@ii/database";
import { installView } from "@/server/atlassian/bridge";
import { safeSiteUrl } from "@/server/atlassian/fit";
import { InstallBody } from "@/server/atlassian/schemas";
import { withAtlassian } from "@/server/atlassian/with-atlassian";

export const dynamic = "force-dynamic";

/** First call from a site (also implicit on every call): returns the workspace and its URL. */
export const POST = withAtlassian({
  permission: "workspace.read",
  body: InstallBody,
  hints: (b) => ({
    displayName: b.actor?.displayName,
    siteUrl: b.siteUrl ? safeSiteUrl(b.siteUrl) : null,
  }),
  handler: async ({ body, identity, inWorkspace }) =>
    inWorkspace(async ({ scope }) => {
      // The body's address is a hint: kept only when the token didn't carry one.
      const installation = await getAtlassianInstallation(scope);
      const hinted = body.siteUrl ? safeSiteUrl(body.siteUrl) : null;
      if (installation && !installation.siteUrl && !identity.siteUrl && hinted) {
        await setAtlassianSiteUrl(scope, hinted);
      }
      return installView(scope);
    }),
});
