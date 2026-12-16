import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { createDatabase, type Database } from "./client";
import { withWorkspace } from "./context";
import {
  findAtlassianInstallation,
  getAtlassianAccount,
  getAtlassianInstallation,
  insertAtlassianAccount,
  insertAtlassianInstallation,
} from "./repositories/atlassian";
import { upsertUser } from "./repositories/lookups";
import { insertWorkspace } from "./repositories/workspaces";
import { atlassianInstallations } from "./schema";

/**
 * Migration 0021: the Atlassian link tables are isolated per workspace, and the one
 * SECURITY DEFINER lookup returns only the named installation's workspace ID.
 */

const urls = inject("db");
let app: ReturnType<typeof createDatabase>;
let db: Database;

async function workspaceWithInstallation(tag: string) {
  const userId = await upsertUser(db, {
    authProviderId: `test|atl-${tag}`,
    email: `atl-${tag}@test.dev`,
  });
  const workspaceId = randomUUID();
  const installationId = `ari:cloud:ecosystem::installation/${randomUUID()}`;
  await withWorkspace(db, { workspaceId, userId }, async (s) => {
    await insertWorkspace(s, { name: `Atl ${tag}`, slug: `atl-${tag}` });
    await insertAtlassianInstallation(s, {
      installationId,
      cloudId: `cloud-${tag}`,
      siteUrl: null,
    });
    await insertAtlassianAccount(s, { accountId: `acct-${tag}`, userId });
  });
  return { workspaceId, installationId, userId };
}

let A: Awaited<ReturnType<typeof workspaceWithInstallation>>;
let B: Awaited<ReturnType<typeof workspaceWithInstallation>>;

beforeAll(async () => {
  app = createDatabase(urls.appUrl, { max: 4 });
  db = app.db;
  const tag = randomUUID().slice(0, 8);
  A = await workspaceWithInstallation(`${tag}-a`);
  B = await workspaceWithInstallation(`${tag}-b`);
});
afterAll(async () => {
  await app.close();
});

describe("app.find_atlassian_installation", () => {
  it("returns the named installation's workspace only, and nothing for unknown IDs", async () => {
    expect(await findAtlassianInstallation(db, A.installationId)).toBe(A.workspaceId);
    expect(await findAtlassianInstallation(db, B.installationId)).toBe(B.workspaceId);
    expect(await findAtlassianInstallation(db, "nope")).toBeNull();
  });

  it("is SECURITY DEFINER with a pinned search_path and not executable by PUBLIC", async () => {
    const res = await db.execute<{
      secdef: boolean;
      config: string[] | null;
      public_exec: boolean;
    }>(sql`
      SELECT p.prosecdef AS secdef, p.proconfig AS config,
             has_function_privilege('public', p.oid, 'EXECUTE') AS public_exec
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'app' AND p.proname = 'find_atlassian_installation'`);
    const row = res.rows[0]!;
    expect(row.secdef).toBe(true);
    expect(row.config?.some((c) => c.startsWith("search_path="))).toBe(true);
    expect(row.public_exec).toBe(false);
  });
});

describe("row-level security on the link tables", () => {
  it("shows a workspace only its own installation and accounts", async () => {
    await withWorkspace(db, { workspaceId: A.workspaceId, userId: null }, async (s) => {
      expect((await getAtlassianInstallation(s))?.installationId).toBe(A.installationId);
      expect(await getAtlassianAccount(s, `acct-${B.installationId}`)).toBeNull();
      const all = await s.tx.select().from(atlassianInstallations);
      expect(all.map((r) => r.workspaceId)).toEqual([A.workspaceId]);
    });
  });

  it("returns nothing without a workspace context", async () => {
    const res = await db.execute<{ n: number }>(
      sql`SELECT count(*)::int AS n FROM atlassian_installations`,
    );
    expect(res.rows[0]!.n).toBe(0);
  });

  it("refuses a row for another workspace", async () => {
    await expect(
      withWorkspace(db, { workspaceId: A.workspaceId, userId: null }, (s) =>
        s.tx.insert(atlassianInstallations).values({
          workspaceId: B.workspaceId,
          installationId: `x-${randomUUID()}`,
          cloudId: "c",
        }),
      ),
    ).rejects.toThrow();
  });
});
