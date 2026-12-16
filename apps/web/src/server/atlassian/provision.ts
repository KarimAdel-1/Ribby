import "server-only";
import { createHash } from "node:crypto";
import {
  findAtlassianInstallation,
  getAtlassianAccount,
  getAtlassianInstallation,
  getMembership,
  insertAtlassianAccount,
  insertAtlassianInstallation,
  insertMembership,
  isUniqueViolation,
  lockAtlassianAccounts,
  recordAudit,
  upsertUser,
  withWorkspace,
  type Database,
} from "@ii/database";
import { DomainError, errors, type CurrentUser, type Role } from "@ii/shared";
import { createWorkspace } from "../services/workspaces";
import { APP_ACCOUNT_ID, type ForgeIdentity } from "./fit";

/**
 * Tenancy for the Atlassian bridge (docs/codegeist/forge-bridge-api.md "Tenancy"): one Forge
 * installation is one workspace, one Atlassian account is one user, both created on first sight.
 * Only verified identity (the token or the dev headers) is used to find or create them; the
 * body may only offer a display name and the site address as hints.
 *
 * Roles (Role enum in @ii/shared):
 *   - the account that triggers the installation's first call becomes `owner` (it creates the
 *     workspace, exactly as a person who creates a workspace in the web app does);
 *   - every later account becomes `recruiter`: the role that can manage roles, candidates,
 *     interviews and plans and review assessments, which is everything the Jira and Confluence
 *     screens do, without member management or workspace settings. An owner can change it in
 *     Ribby's Members screen; the bridge never changes an existing membership.
 *   - calls the app makes on its own (Forge triggers, no `principal`) act as one "Ribby for
 *     Jira" user per installation: created once, always `recruiter`, never owner, so its
 *     stage moves and syncs show in the audit log under the app's name, not a person's;
 *   - an account linked before whose membership was removed in Ribby stays out (403): removal
 *     is a person's decision, and a Forge call must not undo it.
 */

export const LATER_ACCOUNT_ROLE: Role = "recruiter";
export const APP_USER_ROLE: Role = "recruiter";
export const APP_USER_NAME = "Ribby for Jira";

export type BridgeMember = {
  workspaceId: string;
  user: CurrentUser;
  role: Role;
  membershipId: string;
};

/**
 * Ribby's `users` row for an Atlassian account. The token carries no email, so the address is a
 * stable placeholder under the reserved `.invalid` domain (RFC 2606): unique per account, never
 * deliverable, and never equal to a real person's sign-in address.
 */
export function atlassianUserIdentity(accountId: string): {
  authProviderId: string;
  email: string;
} {
  const hash = createHash("sha256").update(accountId).digest("hex").slice(0, 32);
  return { authProviderId: `atlassian:${accountId}`, email: `atlassian-${hash}@atlassian.invalid` };
}

/** The app's own user for one installation (a separate user per installation, so no user row
 *  is shared between tenants for app calls). */
export function appUserIdentity(installationId: string): { authProviderId: string; email: string } {
  const hash = createHash("sha256").update(installationId).digest("hex").slice(0, 32);
  return {
    authProviderId: `atlassian-app:${hash}`,
    email: `atlassian-app-${hash}@atlassian.invalid`,
  };
}

/** A short, safe display name from the body's hint, or null. */
export function displayNameHint(raw: string | undefined | null): string | null {
  const name = raw
    ?.replace(/\p{Cc}/gu, "")
    .replace(/\s+/g, " ")
    .trim();
  return name ? name.slice(0, 120) : null;
}

/** The workspace name: the site's host ("acme.atlassian.net"), else a neutral label. */
export function workspaceNameFor(siteUrl: string | null, cloudId: string): string {
  if (siteUrl) {
    try {
      return new URL(siteUrl).host.slice(0, 80);
    } catch {
      // fall through
    }
  }
  return `Atlassian site ${cloudId.slice(0, 8)}`;
}

async function ensureUser(
  db: Database,
  identity: ForgeIdentity,
  displayName: string | null,
): Promise<CurrentUser> {
  const { authProviderId, email } = identity.accountId
    ? atlassianUserIdentity(identity.accountId)
    : appUserIdentity(identity.installationId);
  const name = identity.accountId ? displayName : APP_USER_NAME;
  const id = await upsertUser(db, { authProviderId, email, displayName: name });
  return { id, authProviderId, email, name, emailVerified: false };
}

/** The installation's workspace, creating it (with this account as owner) on first sight. */
async function ensureWorkspace(
  db: Database,
  identity: ForgeIdentity,
  user: CurrentUser,
  siteUrlHint: string | null,
): Promise<{ workspaceId: string; created: boolean }> {
  const existing = await findAtlassianInstallation(db, identity.installationId);
  if (existing) return { workspaceId: existing, created: false };
  // The app may never own a workspace: its first call must come from a person (the install
  // screen or any Ribby panel), who becomes the owner.
  if (!identity.accountId) {
    throw errors.conflict(
      "Ribby isn't set up for this site yet. Open Ribby in Jira or Confluence once to finish.",
    );
  }
  const siteUrl = identity.siteUrl ?? siteUrlHint;
  try {
    const workspace = await createWorkspace(
      db,
      user,
      { name: workspaceNameFor(siteUrl, identity.cloudId) },
      async (scope) => {
        await insertAtlassianInstallation(scope, {
          installationId: identity.installationId,
          cloudId: identity.cloudId,
          siteUrl,
        });
        await insertAtlassianAccount(scope, { accountId: identity.accountId!, userId: user.id });
        await recordAudit(scope, {
          action: "atlassian.installed",
          resourceType: "workspace",
          resourceId: scope.ctx.workspaceId,
          metadata: { via: identity.via },
        });
      },
    );
    return { workspaceId: workspace.id, created: true };
  } catch (err) {
    // Two first calls raced: the other one created the workspace (this one rolled back whole).
    if (isUniqueViolation(err, "atlassian_installations_installation")) {
      const raced = await findAtlassianInstallation(db, identity.installationId);
      if (raced) return { workspaceId: raced, created: false };
    }
    throw err;
  }
}

/**
 * Resolve (and on first sight create) the workspace, user and membership for a verified Forge
 * identity. Idempotent: repeated and concurrent calls end with one workspace per installation,
 * one user per account and one membership per pair.
 */
export async function provisionBridgeMember(
  db: Database,
  identity: ForgeIdentity,
  hints: { displayName?: string | null; siteUrl?: string | null } = {},
): Promise<BridgeMember & { created: boolean }> {
  const user = await ensureUser(db, identity, displayNameHint(hints.displayName));
  const { workspaceId, created } = await ensureWorkspace(db, identity, user, hints.siteUrl ?? null);

  const membership = await withWorkspace(db, { workspaceId, userId: user.id }, async (scope) => {
    const installation = await getAtlassianInstallation(scope);
    // The same installation ID on another site would be a forged or confused token.
    if (!installation || installation.cloudId !== identity.cloudId) throw errors.forbidden();

    const accountId = identity.accountId ?? APP_ACCOUNT_ID;
    // Known accounts (every call after the first) take no lock.
    let linked = await getAtlassianAccount(scope, accountId);
    if (!linked) {
      await lockAtlassianAccounts(scope);
      linked = await getAtlassianAccount(scope, accountId);
    }
    // app.get_membership is the same narrow lookup withApi uses; the transaction runs it.
    const current = await getMembership(scope.tx as unknown as Database, user.id, workspaceId);
    if (linked) {
      if (linked.userId !== user.id) throw errors.forbidden();
      if (!current) {
        throw new DomainError(
          "FORBIDDEN",
          "Your access to this Ribby workspace was removed. Ask a workspace owner.",
        );
      }
      return current;
    }
    // First sight of this account in this workspace.
    let role: Role;
    let membershipId: string;
    if (current) {
      role = current.role;
      membershipId = current.membershipId;
    } else {
      // The owner is the account that created the workspace (linked in ensureWorkspace), so
      // anyone seen here later joins below owner.
      role = identity.accountId ? LATER_ACCOUNT_ROLE : APP_USER_ROLE;
      membershipId = (await insertMembership(scope, { userId: user.id, role })).id;
    }
    await insertAtlassianAccount(scope, { accountId, userId: user.id });
    await recordAudit(scope, {
      action: "atlassian.account_linked",
      resourceType: "workspace_membership",
      resourceId: membershipId,
      metadata: { role, via: identity.via, actor: identity.accountId ? "person" : "app" },
    });
    return { role, membershipId };
  });

  return {
    workspaceId,
    user,
    role: membership.role,
    membershipId: membership.membershipId,
    created,
  };
}
