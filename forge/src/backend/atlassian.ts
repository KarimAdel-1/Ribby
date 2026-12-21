import api, { route } from "@forge/api";
import { getSettings, listRoles } from "./store";
import { isTeamWorkPage, orderTeamContext } from "../shared/team-context";
import { adfToText, clip, decodeEntities, findEmail, pickCv, storageToText } from "../shared/text";
import type { GraphContextStatus, RoleRef, TeamContextItem } from "../shared/types";
import type { AdfDoc } from "../shared/comment";

/**
 * Jira and Confluence calls. User-facing calls run as the user (`asUser`), so the app never shows
 * anyone a work item or page they can't open themselves. Triggers run as the app.
 */

export type As = "user" | "app";
const jira = (as: As) => (as === "user" ? api.asUser() : api.asApp());

async function ok<T>(
  res: { ok: boolean; status: number; json: () => Promise<unknown>; text: () => Promise<string> },
  what: string,
): Promise<T> {
  if (!res.ok) throw new Error(`${what} failed (${res.status}): ${clip(await res.text(), 200)}`);
  return (await res.json()) as T;
}

// ── Jira ────────────────────────────────────────────────────────────────────────────────────

export type Candidate = {
  id: string;
  key: string;
  name: string;
  statusName: string;
  projectKey: string;
  descriptionText: string;
  email?: string;
  attachments: { id: string; filename: string; mimeType: string; created: string; size: number }[];
};

type IssueJson = {
  id: string;
  key: string;
  fields: {
    summary: string;
    description?: unknown;
    status?: { name: string };
    project?: { key: string };
    attachment?: {
      id: string;
      filename: string;
      mimeType: string;
      created: string;
      size: number;
    }[];
  };
};

export async function getCandidate(idOrKey: string, as: As = "user"): Promise<Candidate> {
  const res = await jira(as).requestJira(
    route`/rest/api/3/issue/${idOrKey}?fields=summary,description,status,project,attachment`,
  );
  const issue = await ok<IssueJson>(res, "Reading the work item");
  const descriptionText = adfToText(issue.fields.description);
  return {
    id: issue.id,
    key: issue.key,
    name: issue.fields.summary,
    statusName: issue.fields.status?.name ?? "",
    projectKey: issue.fields.project?.key ?? "",
    descriptionText,
    email: findEmail(descriptionText),
    attachments: issue.fields.attachment ?? [],
  };
}

/** The candidate's CV as base64, if one is attached. */
export async function getCv(c: Candidate, as: As = "user") {
  const file = pickCv(c.attachments);
  if (!file) return undefined;
  const res = await jira(as).requestJira(route`/rest/api/3/attachment/content/${file.id}`);
  if (!res.ok) throw new Error(`Downloading the CV failed (${res.status})`);
  const bytes = Buffer.from(await res.arrayBuffer());
  return { fileName: file.filename, contentType: file.mimeType, base64: bytes.toString("base64") };
}

/** The role link lives on the work item itself, as an issue property, so it moves with the item. */
const ROLE_PROPERTY = "ribby-role";

export async function getRoleLink(
  issueIdOrKey: string,
  as: As = "user",
): Promise<{ pageId: string } | undefined> {
  const res = await jira(as).requestJira(
    route`/rest/api/3/issue/${issueIdOrKey}/properties/${ROLE_PROPERTY}`,
  );
  if (res.status === 404) return undefined;
  const body = await ok<{ value?: { pageId?: string } }>(res, "Reading the role link");
  return body.value?.pageId ? { pageId: body.value.pageId } : undefined;
}

export async function setRoleLink(issueIdOrKey: string, pageId: string): Promise<void> {
  const res = await api
    .asUser()
    .requestJira(route`/rest/api/3/issue/${issueIdOrKey}/properties/${ROLE_PROPERTY}`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ pageId }),
    });
  if (!res.ok) throw new Error(`Saving the role failed (${res.status})`);
}

/** Mirrors the score onto the work item (property `ribby-score`) so JQL and other apps can read it. */
export async function setScoreProperty(
  issueIdOrKey: string,
  score: { value: number | null; coverage: number } | null,
  as: As = "user",
) {
  await jira(as).requestJira(route`/rest/api/3/issue/${issueIdOrKey}/properties/ribby-score`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(score ?? { value: null, coverage: 0 }),
  });
}

/** Adds a comment to the work item, as the person who acted (so Jira shows them as its author). */
export async function addComment(issueIdOrKey: string, body: AdfDoc) {
  const res = await api.asUser().requestJira(route`/rest/api/3/issue/${issueIdOrKey}/comment`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ body }),
  });
  await ok(res, "Commenting on the work item");
}

/** Deletes the candidate's work item, as the person (Jira checks they may delete it). */
export async function deleteIssue(issueIdOrKey: string) {
  const res = await api.asUser().requestJira(route`/rest/api/3/issue/${issueIdOrKey}`, {
    method: "DELETE",
  });
  if (!res.ok && res.status !== 404)
    throw new Error(
      res.status === 403
        ? "Jira doesn't let you delete this candidate's work item. Ask a Jira admin."
        : `Removing the candidate failed (${res.status}): ${clip(await res.text(), 200)}`,
    );
}

/** The stages the candidate can move to next: the work item's workflow transitions. */
export async function listTransitions(issueIdOrKey: string) {
  const res = await api.asUser().requestJira(route`/rest/api/3/issue/${issueIdOrKey}/transitions`);
  const body = await ok<{ transitions: { id: string; name: string; to: { name: string } }[] }>(
    res,
    "Reading the hiring stages",
  );
  return body.transitions.map((t) => ({ id: t.id, name: t.name, to: t.to.name }));
}

export async function transitionIssue(issueIdOrKey: string, transitionId: string) {
  const res = await api.asUser().requestJira(route`/rest/api/3/issue/${issueIdOrKey}/transitions`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ transition: { id: transitionId } }),
  });
  if (!res.ok)
    throw new Error(`Moving the candidate failed (${res.status}): ${clip(await res.text(), 200)}`);
}

/** The work item's comments, newest first: Ribby's history and the team's notes. */
export async function listComments(issueIdOrKey: string) {
  const res = await api
    .asUser()
    .requestJira(route`/rest/api/3/issue/${issueIdOrKey}/comment?orderBy=-created&maxResults=50`);
  const body = await ok<{
    comments: { id: string; created: string; author?: { displayName?: string }; body: unknown }[];
  }>(res, "Reading the activity");
  return body.comments.map((c) => ({
    id: c.id,
    created: c.created,
    author: c.author?.displayName ?? "Someone",
    text: adfToText(c.body).trim(),
  }));
}

export async function searchIssues(jql: string, fields: string[], max = 50, as: As = "user") {
  const res = await jira(as).requestJira(route`/rest/api/3/search/jql`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jql, fields, maxResults: max }),
  });
  return (
    await ok<{ issues: IssueJson[] & { fields: Record<string, unknown> }[] }>(
      res,
      "Searching work items",
    )
  ).issues;
}

/** A new candidate work item in the hiring project (a plain task-like type, never a sub-task). */
export async function createCandidateIssue(input: {
  projectKey: string;
  name: string;
  email?: string;
}) {
  const types = await ok<{
    issueTypes?: { id: string; name: string; subtask: boolean }[];
    values?: { id: string; name: string; subtask: boolean }[];
  }>(
    await api
      .asUser()
      .requestJira(route`/rest/api/3/issue/createmeta/${input.projectKey}/issuetypes`),
    "Reading the project's work types",
  );
  const all = (types.issueTypes ?? types.values ?? []).filter((t) => !t.subtask);
  const type =
    all.find((t) => /candidate/i.test(t.name)) ?? all.find((t) => t.name === "Task") ?? all[0];
  if (!type) throw new Error(`The project ${input.projectKey} has no work type Ribby can use.`);
  const paragraph = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
  const res = await api.asUser().requestJira(route`/rest/api/3/issue`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      fields: {
        project: { key: input.projectKey },
        issuetype: { id: type.id },
        summary: input.name,
        description: {
          type: "doc",
          version: 1,
          content: [paragraph("Candidate added from Ribby.")].concat(
            input.email ? [paragraph(`Email: ${input.email}`)] : [],
          ),
        },
      },
    }),
  });
  return ok<{ id: string; key: string }>(res, "Creating the candidate");
}

export async function listProjects() {
  const path = route`/rest/api/3/project/search?maxResults=100&orderBy=name`;
  let res = await api.asUser().requestJira(path);
  // From Confluence the viewer may not have consented to Jira access for Ribby; the app itself can still list projects.
  if (!res.ok) res = await api.asApp().requestJira(path);
  const body = await ok<{ values: { id: string; key: string; name: string }[] }>(
    res,
    "Listing projects",
  );
  return body.values.map((p) => ({ id: p.id, key: p.key, name: p.name }));
}

export async function siteUrl(as: As = "user"): Promise<string> {
  const res = await jira(as).requestJira(route`/rest/api/3/serverInfo`);
  return (await ok<{ baseUrl: string }>(res, "Reading the site URL")).baseUrl;
}

export async function canReadTeamSource(source: { kind: "jira" | "confluence"; id: string }) {
  const response =
    source.kind === "jira"
      ? await api.asUser().requestJira(route`/rest/api/3/issue/${source.id}?fields=summary`)
      : await api.asUser().requestConfluence(route`/wiki/api/v2/pages/${source.id}`);
  return response.ok;
}

// ── Confluence ──────────────────────────────────────────────────────────────────────────────

export type RolePage = {
  pageId: string;
  title: string;
  spaceId: string;
  bodyText: string;
  webui: string;
};

export async function getRolePage(pageId: string): Promise<RolePage> {
  const res = await api
    .asUser()
    .requestConfluence(route`/wiki/api/v2/pages/${pageId}?body-format=storage`);
  const page = await ok<{
    id: string;
    title: string;
    spaceId: string;
    body?: { storage?: { value?: string } };
    _links?: { webui?: string };
  }>(res, "Reading the role page");
  return {
    pageId: page.id,
    title: page.title,
    spaceId: page.spaceId,
    bodyText: storageToText(page.body?.storage?.value ?? ""),
    webui: page._links?.webui ?? `/pages/viewpage.action?pageId=${page.id}`,
  };
}

/**
 * Confluence pages a person could turn into a role, found from Jira: the most recent pages, or
 * those whose title matches what they typed. Runs as the user, so it only lists what they can read.
 */
export async function searchRolePages(query: string) {
  const q = query.trim().replace(/["\\]/g, "");
  const cql = q
    ? `type = page AND title ~ "${q}*" ORDER BY lastmodified DESC`
    : `type = page ORDER BY lastmodified DESC`;
  const res = await api
    .asUser()
    .requestConfluence(route`/wiki/rest/api/search?cql=${cql}&limit=15&expand=content.space`);
  const body = await ok<{
    results: {
      title: string;
      lastModified?: string;
      content?: { id: string; space?: { key?: string; name?: string } };
    }[];
  }>(res, "Searching Confluence");
  return body.results
    .filter((r) => r.content?.id && !r.title.startsWith("Interview report · "))
    .map((r) => ({
      pageId: r.content!.id,
      title: r.title,
      spaceKey: r.content?.space?.key,
      spaceName: r.content?.space?.name,
      lastModified: r.lastModified,
    }));
}

/** A space's key from its id (the v2 page API only gives the id). */
export async function spaceKeyOf(spaceId: string): Promise<string | undefined> {
  const res = await api.asUser().requestConfluence(route`/wiki/api/v2/spaces/${spaceId}`);
  if (!res.ok) return undefined;
  return ((await res.json()) as { key?: string }).key;
}

export async function publishPage(input: {
  spaceId: string;
  parentId: string;
  title: string;
  storage: string;
}) {
  const res = await api.asUser().requestConfluence(route`/wiki/api/v2/pages`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      spaceId: input.spaceId,
      parentId: input.parentId,
      status: "current",
      title: input.title,
      body: { representation: "storage", value: input.storage },
    }),
  });
  const page = await ok<{ id: string; _links?: { webui?: string } }>(res, "Publishing the report");
  return { pageId: page.id, webui: page._links?.webui ?? "" };
}

/**
 * Confluence spaces the person can see, for where a new job page goes. Found through search (the
 * app's search scope), so listing them needs no extra permission. Personal spaces are left out.
 */
export async function listSpaces() {
  const cql = "type = space";
  const res = await api
    .asUser()
    .requestConfluence(route`/wiki/rest/api/search?cql=${cql}&limit=100`);
  const body = await ok<{
    results: { space?: { key?: string; name?: string; type?: string } }[];
  }>(res, "Listing Confluence spaces");
  const seen = new Map<string, { key: string; name: string }>();
  for (const { space: sp } of body.results)
    if (sp?.key && sp.type !== "personal" && !sp.key.startsWith("~"))
      seen.set(sp.key, { key: sp.key, name: decodeEntities(sp.name ?? sp.key) });
  return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** A page with this exact title in the space, if there is one (titles are unique per space). */
export async function pageInSpace(spaceKey: string, title: string) {
  const cql = `type = page AND space = "${spaceKey.replace(/["\\]/g, "")}" AND title = "${title.replace(/["\\]/g, "")}"`;
  const res = await api.asUser().requestConfluence(route`/wiki/rest/api/search?cql=${cql}&limit=1`);
  const body = await ok<{ results: { content?: { id?: string } }[] }>(
    res,
    "Checking for a page with that title",
  );
  return body.results[0]?.content?.id ?? null;
}

/** The space's id (the page API wants it), read from any page in the space. */
async function spaceIdOf(spaceKey: string): Promise<string> {
  const cql = `type = page AND space = "${spaceKey.replace(/["\\]/g, "")}"`;
  const res = await api.asUser().requestConfluence(route`/wiki/rest/api/search?cql=${cql}&limit=1`);
  const body = await ok<{ results: { content?: { id?: string } }[] }>(res, "Finding the space");
  const pageId = body.results[0]?.content?.id;
  if (!pageId) throw new Error("Choose a space that already has a page in it.");
  return (await getRolePage(pageId)).spaceId;
}

/** A new page at the top of a space (the job description Ribby writes for a new role). */
export async function createPage(input: { spaceKey: string; title: string; storage: string }) {
  const spaceId = await spaceIdOf(input.spaceKey);
  const res = await api.asUser().requestConfluence(route`/wiki/api/v2/pages`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      spaceId,
      status: "current",
      title: input.title,
      body: { representation: "storage", value: input.storage },
    }),
  });
  const page = await ok<{ id: string }>(res, "Writing the job page");
  return { pageId: page.id };
}

/** The page's storage body and version, to edit it. */
export async function getPageForEdit(pageId: string) {
  const res = await api
    .asUser()
    .requestConfluence(route`/wiki/api/v2/pages/${pageId}?body-format=storage`);
  const page = await ok<{
    id: string;
    title: string;
    version?: { number?: number };
    body?: { storage?: { value?: string } };
  }>(res, "Reading the job page");
  return {
    title: page.title,
    version: page.version?.number ?? 1,
    storage: page.body?.storage?.value ?? "",
  };
}

export async function updatePage(input: {
  pageId: string;
  title: string;
  storage: string;
  version: number;
  message: string;
}) {
  const res = await api.asUser().requestConfluence(route`/wiki/api/v2/pages/${input.pageId}`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      id: input.pageId,
      status: "current",
      title: input.title,
      body: { representation: "storage", value: input.storage },
      version: { number: input.version + 1, message: input.message },
    }),
  });
  await ok(res, "Saving the job page");
}

/** A current page with this exact title anywhere in the space (Confluence titles are unique per space). */
export async function pageTitled(spaceId: string, title: string) {
  const response = await api
    .asUser()
    .requestConfluence(route`/wiki/api/v2/pages?space-id=${spaceId}&title=${title}&status=current`);
  const body = await ok<{ results: { id: string; title: string; _links?: { webui?: string } }[] }>(
    response,
    "Checking for a page with that title",
  );
  const page = body.results.find((entry) => entry.title === title);
  return page
    ? { pageId: page.id, webui: page._links?.webui ?? `/pages/viewpage.action?pageId=${page.id}` }
    : null;
}

export async function findPublishedPage(spaceId: string, parentId: string, title: string) {
  const response = await api
    .asUser()
    .requestConfluence(route`/wiki/api/v2/pages?space-id=${spaceId}&title=${title}&status=current`);
  const body = await ok<{
    results: { id: string; parentId?: string; title: string; _links?: { webui?: string } }[];
  }>(response, "Checking for a published report");
  const page = body.results.find((entry) => entry.parentId === parentId && entry.title === title);
  return page
    ? { pageId: page.id, webui: page._links?.webui ?? `/pages/viewpage.action?pageId=${page.id}` }
    : null;
}

// ── Team context ────────────────────────────────────────────────────────────────────────────

/**
 * What the hiring team actually works on: recent work items in its Jira project, recent pages in
 * its Confluence space, and the people doing that work. Ribby stores these as role knowledge and
 * cites them in interview questions ("the team is migrating billing to event sourcing: ask how…").
 * Runs as the user, so only what they can see is sent.
 */
export async function collectTeamContext(
  role: RoleRef,
  wiki: string,
): Promise<{ items: TeamContextItem[]; graph: GraphContextStatus }> {
  const workItems: TeamContextItem[] = [];
  const pages: TeamContextItem[] = [];
  const people = new Map<string, { name: string; count: number; topics: string[] }>();

  if (role.teamProjectKey) {
    const issues = (await searchIssues(
      `project = "${role.teamProjectKey.replace(/"/g, "")}" AND (labels IS EMPTY OR labels != "ribby-fictional-candidate") AND updated >= -60d ORDER BY updated DESC`,
      ["summary", "description", "status", "assignee", "issuetype", "parent"],
      30,
    )) as unknown as {
      key: string;
      fields: {
        summary: string;
        description?: unknown;
        status?: { name: string };
        issuetype?: { name: string };
        assignee?: { accountId: string; displayName: string } | null;
      };
    }[];
    for (const i of issues) {
      const desc = adfToText(i.fields.description);
      workItems.push({
        kind: i.fields.issuetype?.name === "Epic" ? "goal" : "issue",
        title: `${i.key}: ${i.fields.summary}`,
        url: `${wiki.replace(/\/wiki$/, "")}/browse/${i.key}`,
        excerpt: clip(
          `${i.fields.issuetype?.name ?? "Work item"} · ${i.fields.status?.name ?? ""}. ${desc}`,
          1500,
        ),
      });
      const a = i.fields.assignee;
      if (a) {
        const p = people.get(a.accountId) ?? { name: a.displayName, count: 0, topics: [] };
        p.count += 1;
        if (p.topics.length < 4) p.topics.push(i.fields.summary);
        people.set(a.accountId, p);
      }
    }
  }

  if (role.teamSpaceKey) {
    const cql = `space = "${role.teamSpaceKey.replace(/"/g, "")}" AND type = page ORDER BY lastmodified DESC`;
    const res = await api
      .asUser()
      .requestConfluence(route`/wiki/rest/api/search?cql=${cql}&limit=15&excerpt=highlight`);
    if (res.ok) {
      const body = (await res.json()) as {
        results: { title: string; excerpt?: string; url?: string; content?: { id: string } }[];
      };
      const rolePageIds = new Set([role.pageId, ...(await listRoles()).map((r) => r.pageId)]);
      for (const r of body.results) {
        if (!isTeamWorkPage({ id: r.content?.id, title: r.title }, rolePageIds)) continue;
        pages.push({
          kind: "page",
          title: r.title,
          url: r.url ? `${wiki}${r.url}` : wiki,
          excerpt: clip(storageToText(r.excerpt ?? ""), 1500),
        });
      }
    }
  }

  const contributors: TeamContextItem[] = [...people.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, 8)
    .map((p) => ({
      kind: "person",
      title: p.name,
      url: "",
      excerpt: clip(`Works on: ${p.topics.join("; ")}`, 600),
    }));
  const graph = await teamworkGraphContext(workItems).catch(() => ({
    state: "unavailable" as const,
    items: [],
  }));
  const graphUrls = new Set(graph.items.map((item) => item.url));
  const items = orderTeamContext(
    workItems.filter((item) => !graphUrls.has(item.url)),
    pages,
    graph.items,
    contributors,
  );
  return { items, graph: { state: graph.state, items: graph.items.length } };
}

/** Query team assignments for recent work the acting user has already read in Jira. */
async function teamworkGraphContext(
  workItems: TeamContextItem[],
): Promise<{ state: GraphContextStatus["state"]; items: TeamContextItem[] }> {
  const queryKey = (await getSettings()).teamworkQueryKey ?? process.env.RIBBY_TWG_WORK_QUERY_KEY;
  if (!queryKey) return { state: "unconfigured", items: [] };
  const settled = await Promise.allSettled(
    workItems.slice(0, 6).map((work) => readGraphTeamAssignment(queryKey, work)),
  );
  const results = settled.flatMap((result) =>
    result.status === "fulfilled" ? [result.value] : [],
  );
  const items = results.filter((item): item is TeamContextItem => item !== null);
  const state = items.length
    ? "connected"
    : results.length || !workItems.length
      ? "empty"
      : "unavailable";
  return { state, items };
}

async function readGraphTeamAssignment(
  queryKey: string,
  work: TeamContextItem,
): Promise<TeamContextItem | null> {
  const query = `query ribbyTeamWork($queryKey: String!, $queryParams: CypherRequestParams) {
    customQuery(queryKey: $queryKey, queryParams: $queryParams, first: 10) {
      edges { node { columns { key value {
        ... on CypherQueryResultNode { data {
          ... on AtlassianTeam { displayName }
          ... on JiraWorkItem { key }
        } }
      } } } }
    }
  }`;
  const res = await api
    .asUser()
    .requestTeamworkGraph(
      query,
      { queryKey, queryParams: { _resolveFromUrl: { issue: work.url } } },
      undefined,
      undefined,
      { "X-ExperimentalApi": "TeamworkGraph" },
    );
  if (!res.ok) throw new Error("Teamwork Graph request failed.");
  const body = (await res.json()) as {
    errors?: unknown[];
    data?: {
      customQuery?: {
        edges?: {
          node: {
            columns: { key: string; value?: { data?: { displayName?: string; key?: string } } }[];
          };
        }[];
      };
    };
  };
  if (body.errors?.length || !body.data?.customQuery) {
    throw new Error("Teamwork Graph could not resolve this work item.");
  }

  const workKey = work.url.split("/").at(-1);
  for (const edge of body.data.customQuery.edges ?? []) {
    const columns = new Map(edge.node.columns.map((column) => [column.key, column.value?.data]));
    const team = columns.get("team")?.displayName;
    if (team && columns.get("item")?.key === workKey) {
      return {
        ...work,
        kind: "graph",
        excerpt: clip(
          `Teamwork Graph: ${team} is assigned to this work item. ${work.excerpt}`,
          1500,
        ),
      };
    }
  }
  return null;
}
