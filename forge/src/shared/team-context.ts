import type { TeamContextItem } from "./types";

const MAX_TEAM_CONTEXT_ITEMS = 50;

/**
 * Whether a Confluence page is the team's own work, fit to ground interview questions. Hiring
 * pages are not: any role Ribby manages (another role's requirements would be read as this
 * one's) and interview reports (another candidate's evaluation must never reach a plan).
 */
export function isTeamWorkPage(
  page: { id?: string; title: string },
  rolePageIds: ReadonlySet<string>,
): boolean {
  if (page.id && rolePageIds.has(page.id)) return false;
  return !page.title.startsWith("Interview report · ");
}

/** Keep each API's ordering while giving it a place in the planner's first 12 sources. */
export function orderTeamContext(
  workItems: readonly TeamContextItem[],
  pages: readonly TeamContextItem[],
  graph: readonly TeamContextItem[],
  people: readonly TeamContextItem[],
): TeamContextItem[] {
  const sources = [workItems, pages, graph];
  const longest = Math.max(workItems.length, pages.length, graph.length);
  const ordered: TeamContextItem[] = [];

  for (let index = 0; index < longest && ordered.length < MAX_TEAM_CONTEXT_ITEMS; index++) {
    for (const source of sources) {
      const item = source[index];
      if (item) ordered.push(item);
    }
  }

  return [...ordered, ...people].slice(0, MAX_TEAM_CONTEXT_ITEMS);
}
