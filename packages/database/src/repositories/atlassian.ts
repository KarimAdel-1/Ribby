import { and, asc, count, desc, eq, inArray, like, or, sql } from "drizzle-orm";
import type { Database } from "../client";
import type { Scope } from "../context";
import {
  applications,
  atlassianAccounts,
  atlassianInstallations,
  atlassianIssueLinks,
  atlassianPageLinks,
  candidateDocuments,
  kbChunks,
  kbDocuments,
  type AtlassianAccount,
  type AtlassianInstallation,
  type AtlassianIssueLink,
  type AtlassianPageLink,
  type CandidateDocument,
  type KbDocument,
} from "../schema";

/**
 * The Atlassian bridge's links (docs/codegeist/forge-bridge-api.md). Everything here is
 * workspace-scoped except `findAtlassianInstallation`, which wraps the one SECURITY DEFINER
 * lookup the bridge needs before it knows the workspace (migration 0021).
 */

/** The workspace of a Forge installation, or null. Pass the VERIFIED token's installation ID. */
export async function findAtlassianInstallation(
  db: Database,
  installationId: string,
): Promise<string | null> {
  const res = await db.execute<{ workspace_id: string }>(
    sql`SELECT * FROM app.find_atlassian_installation(${installationId})`,
  );
  return res.rows[0]?.workspace_id ?? null;
}

/* ------------------------------------------------------------------------- installation */

export async function insertAtlassianInstallation(
  scope: Scope,
  input: { installationId: string; cloudId: string; siteUrl: string | null },
): Promise<AtlassianInstallation> {
  const [row] = await scope.tx
    .insert(atlassianInstallations)
    .values({ workspaceId: scope.ctx.workspaceId, ...input })
    .returning();
  if (!row) throw new Error("insert atlassian installation returned no row");
  return row;
}

export async function getAtlassianInstallation(
  scope: Scope,
): Promise<AtlassianInstallation | null> {
  const [row] = await scope.tx
    .select()
    .from(atlassianInstallations)
    .where(eq(atlassianInstallations.workspaceId, scope.ctx.workspaceId));
  return row ?? null;
}

export async function setAtlassianSiteUrl(scope: Scope, siteUrl: string): Promise<void> {
  await scope.tx
    .update(atlassianInstallations)
    .set({ siteUrl, updatedAt: new Date() })
    .where(eq(atlassianInstallations.workspaceId, scope.ctx.workspaceId));
}

/* ------------------------------------------------------------------------------ accounts */

export async function getAtlassianAccount(
  scope: Scope,
  accountId: string,
): Promise<AtlassianAccount | null> {
  const [row] = await scope.tx
    .select()
    .from(atlassianAccounts)
    .where(
      and(
        eq(atlassianAccounts.workspaceId, scope.ctx.workspaceId),
        eq(atlassianAccounts.accountId, accountId),
      ),
    );
  return row ?? null;
}

export async function insertAtlassianAccount(
  scope: Scope,
  input: { accountId: string; userId: string },
): Promise<AtlassianAccount> {
  const [row] = await scope.tx
    .insert(atlassianAccounts)
    .values({ workspaceId: scope.ctx.workspaceId, ...input })
    .onConflictDoNothing()
    .returning();
  if (row) return row;
  const existing = await getAtlassianAccount(scope, input.accountId);
  if (!existing) throw new Error("atlassian account link conflicts with another user");
  return existing;
}

/**
 * Serialise first sightings of accounts in one workspace for the rest of the transaction, so
 * two first calls can't both decide they are the first account.
 */
export async function lockAtlassianAccounts(scope: Scope): Promise<void> {
  await scope.tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtextextended(${"app.atlassian_accounts:" + scope.ctx.workspaceId}, 0))`,
  );
}

export async function countAtlassianAccounts(scope: Scope): Promise<number> {
  const [row] = await scope.tx
    .select({ n: count() })
    .from(atlassianAccounts)
    .where(eq(atlassianAccounts.workspaceId, scope.ctx.workspaceId));
  return row?.n ?? 0;
}

/** Account IDs → user IDs, for the accounts linked in this workspace. */
export async function usersForAtlassianAccounts(
  scope: Scope,
  accountIds: string[],
): Promise<Map<string, string>> {
  if (accountIds.length === 0) return new Map();
  const rows = await scope.tx
    .select({ accountId: atlassianAccounts.accountId, userId: atlassianAccounts.userId })
    .from(atlassianAccounts)
    .where(
      and(
        eq(atlassianAccounts.workspaceId, scope.ctx.workspaceId),
        inArray(atlassianAccounts.accountId, accountIds),
      ),
    );
  return new Map(rows.map((r) => [r.accountId, r.userId]));
}

/* --------------------------------------------------------------------------------- pages */

export async function getPageLink(scope: Scope, pageId: string): Promise<AtlassianPageLink | null> {
  const [row] = await scope.tx
    .select()
    .from(atlassianPageLinks)
    .where(
      and(
        eq(atlassianPageLinks.workspaceId, scope.ctx.workspaceId),
        eq(atlassianPageLinks.pageId, pageId),
      ),
    );
  return row ?? null;
}

export async function getPageLinkForRole(
  scope: Scope,
  roleId: string,
): Promise<AtlassianPageLink | null> {
  const [row] = await scope.tx
    .select()
    .from(atlassianPageLinks)
    .where(
      and(
        eq(atlassianPageLinks.workspaceId, scope.ctx.workspaceId),
        eq(atlassianPageLinks.roleId, roleId),
      ),
    );
  return row ?? null;
}

export async function insertPageLink(
  scope: Scope,
  input: { pageId: string; roleId: string; url: string },
): Promise<AtlassianPageLink> {
  const [row] = await scope.tx
    .insert(atlassianPageLinks)
    .values({ workspaceId: scope.ctx.workspaceId, ...input })
    .returning();
  if (!row) throw new Error("insert page link returned no row");
  return row;
}

export async function updatePageLinkUrl(scope: Scope, id: string, url: string): Promise<void> {
  await scope.tx
    .update(atlassianPageLinks)
    .set({ url, updatedAt: new Date() })
    .where(
      and(eq(atlassianPageLinks.workspaceId, scope.ctx.workspaceId), eq(atlassianPageLinks.id, id)),
    );
}

/* -------------------------------------------------------------------------------- issues */

export async function getIssueLink(
  scope: Scope,
  issueId: string,
): Promise<AtlassianIssueLink | null> {
  const [row] = await scope.tx
    .select()
    .from(atlassianIssueLinks)
    .where(
      and(
        eq(atlassianIssueLinks.workspaceId, scope.ctx.workspaceId),
        eq(atlassianIssueLinks.issueId, issueId),
      ),
    );
  return row ?? null;
}

export async function listIssueLinks(
  scope: Scope,
  opts: { issueIds?: string[]; applicationIds?: string[] },
): Promise<AtlassianIssueLink[]> {
  if (opts.issueIds?.length === 0 || opts.applicationIds?.length === 0) return [];
  return scope.tx
    .select()
    .from(atlassianIssueLinks)
    .where(
      and(
        eq(atlassianIssueLinks.workspaceId, scope.ctx.workspaceId),
        opts.issueIds ? inArray(atlassianIssueLinks.issueId, opts.issueIds) : undefined,
        opts.applicationIds
          ? inArray(atlassianIssueLinks.applicationId, opts.applicationIds)
          : undefined,
      ),
    );
}

export async function upsertIssueLink(
  scope: Scope,
  input: {
    issueId: string;
    issueKey: string;
    url: string;
    candidateId: string;
    applicationId: string;
  },
): Promise<AtlassianIssueLink> {
  const [row] = await scope.tx
    .insert(atlassianIssueLinks)
    .values({ workspaceId: scope.ctx.workspaceId, ...input })
    .onConflictDoUpdate({
      target: [atlassianIssueLinks.workspaceId, atlassianIssueLinks.issueId],
      set: {
        issueKey: input.issueKey,
        url: input.url,
        candidateId: input.candidateId,
        applicationId: input.applicationId,
        updatedAt: new Date(),
      },
    })
    .returning();
  if (!row) throw new Error("upsert issue link returned no row");
  return row;
}

/** The issue links whose application is on this role. */
export async function listIssueLinksForRole(
  scope: Scope,
  roleId: string,
): Promise<(AtlassianIssueLink & { stageId: string })[]> {
  const rows = await scope.tx
    .select({ link: atlassianIssueLinks, stageId: applications.stageId })
    .from(atlassianIssueLinks)
    .innerJoin(
      applications,
      and(
        eq(applications.workspaceId, atlassianIssueLinks.workspaceId),
        eq(applications.id, atlassianIssueLinks.applicationId),
      ),
    )
    .where(
      and(
        eq(atlassianIssueLinks.workspaceId, scope.ctx.workspaceId),
        eq(applications.jobRoleId, roleId),
      ),
    )
    .orderBy(asc(atlassianIssueLinks.createdAt), asc(atlassianIssueLinks.id));
  return rows.map((r) => ({ ...r.link, stageId: r.stageId }));
}

/**
 * The candidate's document with these exact bytes, if any. Forge sends the attached CV on every
 * sync; the same file isn't stored (and parsed, and paid for) twice.
 */
export async function findCandidateDocumentByHash(
  scope: Scope,
  candidateId: string,
  sha256: string,
): Promise<{ id: string; status: CandidateDocument["status"] } | null> {
  const [row] = await scope.tx
    .select({ id: candidateDocuments.id, status: candidateDocuments.status })
    .from(candidateDocuments)
    .where(
      and(
        eq(candidateDocuments.workspaceId, scope.ctx.workspaceId),
        eq(candidateDocuments.candidateId, candidateId),
        eq(candidateDocuments.sha256, sha256),
      ),
    )
    .limit(1);
  return row ?? null;
}

/* ------------------------------------------------------------------------- team context */

/** Prefix shared by revisions of a role's team context. The bare prefix supports older roles. */
export const teamContextSourceRef = (roleId: string) => `atlassian:team-context:${roleId}`;

function roleContextSource(roleId: string) {
  const ref = teamContextSourceRef(roleId);
  return or(eq(kbDocuments.sourceRef, ref), like(kbDocuments.sourceRef, ref + ":%"));
}

/** Maximum number of source candidates stored for one role by the bridge. */
const TEAM_CONTEXT_CANDIDATES = 50;

export async function getTeamContextDocument(
  scope: Scope,
  roleId: string,
): Promise<KbDocument | null> {
  const [row] = await scope.tx
    .select()
    .from(kbDocuments)
    .where(and(eq(kbDocuments.workspaceId, scope.ctx.workspaceId), roleContextSource(roleId)))
    .orderBy(desc(kbDocuments.updatedAt), desc(kbDocuments.id))
    .limit(1);
  return row ?? null;
}

/**
 * The stored chunks of a role's team context in collection order. Prep ranks these candidates
 * before choosing which ones to include in the prompt.
 */
export async function listTeamContextChunks(
  scope: Scope,
  roleId: string,
): Promise<{ id: string; text: string; kind: string | null }[]> {
  const doc = await getTeamContextDocument(scope, roleId);
  if (!doc || doc.status !== "ready") return [];
  return scope.tx
    .select({
      id: kbChunks.id,
      text: kbChunks.text,
      kind: sql<string | null>`${kbChunks.sourceLocation}->>'kind'`,
    })
    .from(kbChunks)
    .where(and(eq(kbChunks.workspaceId, scope.ctx.workspaceId), eq(kbChunks.documentId, doc.id)))
    .orderBy(asc(kbChunks.ordinal))
    .limit(TEAM_CONTEXT_CANDIDATES);
}

/** Retrieve exact cited historical chunks for this role, before checking access in Forge. */
export async function roleTeamCitations(scope: Scope, roleId: string, ids: string[]) {
  if (!ids.length) return [];
  return scope.tx
    .select({ id: kbChunks.id, text: kbChunks.text, sourceLocation: kbChunks.sourceLocation })
    .from(kbChunks)
    .innerJoin(
      kbDocuments,
      and(
        eq(kbDocuments.id, kbChunks.documentId),
        eq(kbDocuments.workspaceId, kbChunks.workspaceId),
      ),
    )
    .where(
      and(
        eq(kbChunks.workspaceId, scope.ctx.workspaceId),
        roleContextSource(roleId),
        inArray(kbChunks.id, ids),
      ),
    );
}
