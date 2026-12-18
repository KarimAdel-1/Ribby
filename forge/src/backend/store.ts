import { kvs } from "@forge/kvs";
import { db, now } from "./db";
import type { GraphContextStatus, RoleRef, Settings } from "../shared/types";
import type { DemoCandidateKey } from "../shared/demo";

/**
 * Settings and demo markers live in Forge KVS. Roles, candidates and everything Ribby derives from
 * them live in Forge SQL (see migrations.ts), per installation.
 */

const SETTINGS = "settings";
const roleKey = (pageId: string) => `role:${pageId}`;

export async function getSettings(): Promise<Settings> {
  return ((await kvs.get(SETTINGS)) as Settings | undefined) ?? {};
}

export async function getDemoCandidate(issueId: string) {
  return kvs.get<DemoCandidateKey>(`demo-candidate:${issueId}`);
}

export async function markDemoCandidate(issueId: string, key: DemoCandidateKey) {
  await kvs.set(`demo-candidate:${issueId}`, key);
}

export async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  const next = { ...(await getSettings()), ...patch };
  await kvs.set(SETTINGS, next);
  return next;
}

type RoleSqlRow = {
  page_id: string;
  title: string;
  url: string;
  space_key: string | null;
  team_project_key: string | null;
  team_space_key: string | null;
  hiring_project_key: string | null;
  reports_parent_id: string | null;
  graph_state: string | null;
  graph_items: number | null;
};

const toRef = (r: RoleSqlRow): RoleRef => ({
  pageId: r.page_id,
  title: r.title,
  url: r.url,
  spaceKey: r.space_key ?? undefined,
  teamProjectKey: r.team_project_key ?? undefined,
  teamSpaceKey: r.team_space_key ?? undefined,
  hiringProjectKey: r.hiring_project_key ?? undefined,
  reportsParentId: r.reports_parent_id ?? undefined,
  graphContext: r.graph_state
    ? { state: r.graph_state as GraphContextStatus["state"], items: r.graph_items ?? 0 }
    : undefined,
});

export async function getRole(pageId: string): Promise<RoleRef | undefined> {
  const [row] = await db().query<RoleSqlRow>("SELECT * FROM roles WHERE page_id = ?", [pageId]);
  return row ? toRef(row) : undefined;
}

/** Updates a role the engine already created (`engine.syncRole` runs first). */
export async function saveRole(role: RoleRef): Promise<RoleRef> {
  const res = await db().exec(
    `UPDATE roles SET title = ?, url = ?, space_key = ?, team_project_key = ?, team_space_key = ?,
       hiring_project_key = ?, reports_parent_id = ?, graph_state = ?, graph_items = ?, updated_at = ? WHERE page_id = ?`,
    [
      role.title,
      role.url,
      role.spaceKey ?? null,
      role.teamProjectKey ?? null,
      role.teamSpaceKey ?? null,
      role.hiringProjectKey ?? null,
      role.reportsParentId ?? null,
      role.graphContext?.state ?? null,
      role.graphContext?.items ?? null,
      now(),
      role.pageId,
    ],
  );
  const saved = await getRole(role.pageId);
  if (!saved || (res.affectedRows === 0 && !saved))
    throw new Error("This page isn't a Ribby role yet.");
  return saved;
}

export async function listRoles(): Promise<RoleRef[]> {
  const rows = await db().query<RoleSqlRow>("SELECT * FROM roles");
  return rows.map(toRef).sort((a, b) => a.title.localeCompare(b.title));
}

/** Which Confluence page an approved report became, so publishing again opens the same page. */
type PublishedReport = { pageId: string; webui: string; title: string };
const publishedKey = (reportId: string) => `published-report:${reportId}`;

export async function getPublishedReport(reportId: string) {
  return (await kvs.get(publishedKey(reportId))) as PublishedReport | undefined;
}

export async function savePublishedReport(reportId: string, page: PublishedReport) {
  await kvs.set(publishedKey(reportId), page);
}
