import { kvs } from "@forge/kvs";
import { engine } from "./engine";
import { cvToText } from "./cv-text";
import {
  addComment,
  canReadTeamSource,
  createPage,
  listSpaces,
  pageInSpace,
  collectTeamContext,
  createCandidateIssue,
  deleteIssue,
  listComments,
  listTransitions,
  transitionIssue,
  findPublishedPage,
  getCandidate,
  getCv,
  getPageForEdit,
  updatePage,
  getRoleLink,
  getRolePage,
  pageTitled,
  publishPage,
  searchIssues,
  searchRolePages,
  setRoleLink,
  spaceKeyOf,
  setScoreProperty,
  siteUrl,
  type As,
} from "./atlassian";
import { teamSourceLocator, visiblePlan } from "../shared/evidence";
import {
  getDemoCandidate,
  getPublishedReport,
  getRole,
  getSettings,
  listRoles,
  savePublishedReport,
  saveRole,
  saveSettings,
} from "./store";
import { NOT_DEMO_TEAM_WORK, demoCandidates } from "../shared/demo";
import { markdownToStorage, reportTitle } from "../shared/text";
import { jobPageStorage, replaceRequirements, type JobDraft } from "../shared/role";
import {
  interviewRecordedComment,
  noteComment,
  stageMovedComment,
  reportApprovedComment,
  reportPublishedComment,
  type AdfDoc,
} from "../shared/comment";
import type { Brief, RoleRef } from "../shared/types";

/**
 * The app's use cases, shared by the UI resolvers, the Rovo actions and the Jira trigger, so the
 * panel, the agent and automation always do the same thing.
 */

/** A history comment on the work item. It never fails the action it describes. */
async function note(issueIdOrKey: string, body: AdfDoc) {
  await addComment(issueIdOrKey, body).catch((e) =>
    console.warn(`Commenting on ${issueIdOrKey} failed: ${e instanceof Error ? e.message : e}`),
  );
}

/**
 * The Jira projects candidates live in: the site's default plus any a role names for its own
 * candidates (a department can keep its hiring separate). Keys only, de-duplicated.
 */
export async function hiringProjects(): Promise<string[]> {
  const [settings, roles] = await Promise.all([getSettings(), listRoles()]);
  const keys = [settings.hiringProjectKey, ...roles.map((r) => r.hiringProjectKey)];
  return [...new Set(keys.filter((k): k is string => Boolean(k)))];
}

const projectsJql = (keys: string[]) =>
  `project in (${keys.map((k) => `"${k.replace(/"/g, "")}"`).join(", ")}) AND ${NOT_DEMO_TEAM_WORK} ORDER BY created DESC`;

export async function connect(site: string, _displayName?: string) {
  // Ribby runs inside Forge: there is no outside service to sign up for. Connecting records the date.
  await saveSettings({ connectedAt: new Date().toISOString() });
  return engine.install(site);
}

// ── Roles (Confluence) ──────────────────────────────────────────────────────────────────────

export async function useAsRole(input: {
  pageId: string;
  wiki: string;
  spaceKey?: string;
  teamProjectKey?: string;
  teamSpaceKey?: string;
  hiringProjectKey?: string;
}) {
  const page = await getRolePage(input.pageId);
  const before = await getRole(input.pageId);
  const url = `${input.wiki}${page.webui}`;
  const synced = await engine.syncRole({
    pageId: page.pageId,
    title: page.title,
    url,
    bodyText: page.bodyText,
  });
  const role = await saveRole({
    pageId: page.pageId,
    title: page.title,
    url,
    spaceKey: input.spaceKey,
    teamProjectKey: input.teamProjectKey,
    teamSpaceKey: input.teamSpaceKey ?? input.spaceKey,
    reportsParentId: page.pageId,
    hiringProjectKey: input.hiringProjectKey ?? before?.hiringProjectKey,
  });
  let teamItems = 0;
  if (role.teamProjectKey || role.teamSpaceKey)
    teamItems = (await refreshTeamContext(role, input.wiki)).stored;
  return { ...synced, teamItems, role };
}

export async function refreshTeamContext(role: RoleRef, wiki: string) {
  await getRolePage(role.pageId);
  const { items, graph } = await collectTeamContext(role, wiki);
  const result = await engine.setTeamContext(role.pageId, items);
  await saveRole({ ...role, graphContext: graph });
  return { ...result, graph };
}

export async function roleCard(pageId: string) {
  const ref = await getRole(pageId);
  if (!ref) return { linked: false as const };
  const [view, pipeline] = await Promise.all([engine.getRole(pageId), engine.pipeline(pageId)]);
  return { linked: true as const, ref, view, pipeline };
}

// ── Candidates (Jira) ───────────────────────────────────────────────────────────────────────

/** Send a candidate work item (and its CV) to Ribby. Safe to repeat. */
export async function syncCandidate(issueIdOrKey: string, as: As = "user") {
  const link = await getRoleLink(issueIdOrKey, as);
  if (!link) return { synced: false as const, reason: "no-role" as const };
  const c = await getCandidate(issueIdOrKey, as);
  const site = await siteUrl(as);
  const file = await getCv(c, as);
  const text = file ? await cvToText(file).catch(() => "") : undefined;
  const cv = file && text !== undefined ? { fileName: file.fileName, text } : undefined;
  const res = await engine.syncCandidate({
    issueId: c.id,
    issueKey: c.key,
    url: `${site}/browse/${c.key}`,
    name: c.name,
    email: c.email,
    rolePageId: link.pageId,
    statusName: c.statusName,
    cv,
  });
  return { synced: true as const, ...res, hasCv: Boolean(cv) };
}

/**
 * Link the candidate to a role, read the CV and, when there is one, start preparing the interview
 * straight away, so the person lands on a plan being written instead of another button.
 */
export async function linkRole(issueIdOrKey: string, pageId: string) {
  await setRoleLink(issueIdOrKey, pageId);
  const synced = await syncCandidate(issueIdOrKey);
  let preparing = false;
  if (synced.synced && synced.hasCv) {
    try {
      const { c, site } = await candidateForPrep(issueIdOrKey);
      await engine.prepare(c.id, await readablePrepSources(c.id, site));
      preparing = true;
    } catch (e) {
      // The link stands; the panel still offers "Prepare interview".
      console.warn(`Auto-prepare after linking failed: ${e instanceof Error ? e.message : e}`);
    }
  }
  return { ...synced, preparing };
}

/** Confluence pages that could become a role, for the picker in the Jira panel. */
export async function rolePageCandidates(query: string) {
  const [pages, roles] = await Promise.all([searchRolePages(query), listRoles()]);
  const isRole = new Set(roles.map((r) => r.pageId));
  return pages.map((p) => ({ ...p, isRole: isRole.has(p.pageId) }));
}

/**
 * Turn a Confluence page into a role from Jira (same as ••• → Use as Ribby role in Confluence),
 * then link this candidate to it and start preparing. One step instead of a trip to Confluence.
 */
export async function createRoleAndLink(issueIdOrKey: string, pageId: string, spaceKey?: string) {
  if (!(await getRole(pageId))) {
    const site = await siteUrl();
    const key = spaceKey ?? (await spaceKeyOf((await getRolePage(pageId)).spaceId));
    await useAsRole({ pageId, wiki: `${site}/wiki`, spaceKey: key });
  }
  return linkRole(issueIdOrKey, pageId);
}

export async function panel(issueIdOrKey: string) {
  const link = await getRoleLink(issueIdOrKey);
  const roles = await listRoles();
  if (!link) return { state: "no-role" as const, roles };
  // Linked to a page that isn't a Ribby role yet (e.g. seeded or linked by hand): say what to do.
  if (!roles.some((r) => r.pageId === link.pageId))
    return { state: "role-not-ready" as const, roles, pageId: link.pageId };
  const c = await getCandidate(issueIdOrKey);
  const [site] = await Promise.all([siteUrl(), getRolePage(link.pageId)]);
  let brief: Brief;
  try {
    brief = await engine.brief(c.id);
  } catch {
    // First open after linking (or the trigger hasn't run yet): sync, then read.
    await syncCandidate(c.id);
    brief = await engine.brief(c.id);
  }
  // Keep the score property in step so JQL ("ribbyScore >= 70") works. Only a confirmed score counts.
  await setScoreProperty(
    c.id,
    brief.score
      ? { value: brief.score.draft ? null : brief.score.value, coverage: brief.score.coverage }
      : null,
  ).catch(() => {});
  brief = { ...brief, plan: await visiblePlan(brief.plan, site, canReadTeamSource) };
  if (brief.report.status === "approved") {
    // Published already? Then the panel links to the page instead of asking to publish again.
    const report = await engine.report(c.id).catch(() => undefined);
    const page =
      report?.reportId && (await getPublishedReport(report.reportId).catch(() => undefined));
    if (page)
      brief = { ...brief, report: { ...brief.report, publishedUrl: `${site}/wiki${page.webui}` } };
  }
  const demo = await getDemoCandidate(c.id);
  return {
    state: "ready" as const,
    roles,
    brief,
    hasCv: c.attachments.length > 0,
    sampleTranscript: demoCandidates.find(({ key }) => key === demo)?.transcript,
  };
}

/** A transcript (typed, pasted or the fictional sample) starts Ribby's draft assessment. */
export async function submitTranscript(issueKey: string, transcript: string) {
  const text = transcript.trim();
  if (text.length < 20) throw new Error("Paste the interview transcript first.");
  if (text.length > 120_000)
    throw new Error("That transcript is too long. Keep it under 120,000 characters.");
  const candidate = await getCandidate(issueKey);
  const link = await getRoleLink(candidate.id);
  if (!link) throw new Error("Link a Confluence role before submitting an interview.");
  await syncCandidate(candidate.id);
  const result = await engine.sampleInterview(candidate.id, text);
  await note(candidate.id, interviewRecordedComment());
  return result;
}

async function candidateForPrep(issueIdOrKey: string) {
  const c = await getCandidate(issueIdOrKey);
  const link = await getRoleLink(c.id);
  if (!link) throw new Error("Link a Confluence role before preparing this candidate.");
  const [site] = await Promise.all([siteUrl(), getRolePage(link.pageId)]);
  return { c, site };
}

async function readablePrepSources(issueId: string, site: string) {
  const { sources } = await engine.prepSources(issueId);
  const verified = await Promise.all(
    sources.map(async ({ id, url }) => {
      const source = teamSourceLocator(url, site);
      return source && (await canReadTeamSource(source).catch(() => false)) ? id : null;
    }),
  );
  return verified.filter((id) => id !== null);
}

export async function prepare(
  issueIdOrKey: string,
  options?: { followUpRatingId?: string; proposeForItemId?: string },
) {
  const { c, site } = await candidateForPrep(issueIdOrKey);
  await syncCandidate(c.id);
  return engine.prepare(c.id, await readablePrepSources(c.id, site), options);
}

export async function reviewTeamQuestion(
  issueIdOrKey: string,
  input: { runId: string; revision: number; decision: "apply" | "dismiss" },
) {
  const { c, site } = await candidateForPrep(issueIdOrKey);
  const readable = input.decision === "apply" ? await readablePrepSources(c.id, site) : [];
  return engine.reviewTeamQuestion(c.id, readable, input);
}

export async function schedule(
  issueIdOrKey: string,
  startsAt: string,
  durationMinutes: number,
  accountId?: string,
) {
  const c = await getCandidate(issueIdOrKey);
  return engine.schedule(c.id, { startsAt, durationMinutes, interviewerAccountId: accountId });
}

/** Publish the approved report as a Confluence page under the role page. Never a draft. */
export async function publishReport(issueIdOrKey: string) {
  const c = await getCandidate(issueIdOrKey);
  const link = await getRoleLink(c.id);
  const role = link && (await getRole(link.pageId));
  if (!role) throw new Error("Link this candidate to a role first.");
  const report = await engine.report(c.id);
  if (!report.approved || !report.reportId || !report.markdown)
    throw new Error(
      "A person has to approve the report in the scorecard before it can be published.",
    );
  // Publishing the same approved version again opens the page it already became.
  const remembered = await getPublishedReport(report.reportId);
  if (remembered) return { pageId: remembered.pageId, webui: remembered.webui };
  const page = await getRolePage(role.reportsParentId ?? role.pageId);
  // Reports published before titles were readable carry the version's ID in the title.
  const legacy = await findPublishedPage(
    page.spaceId,
    page.pageId,
    `Interview report · ${c.key} · ${report.reportId}`,
  );
  if (legacy) return legacy;
  // A readable title, free in this space: "Interview report · Sam Vale · HIRE-5 · 18 Dec 2026".
  const today = new Date();
  let title = reportTitle(c.name, c.key, today);
  for (let attempt = 2; attempt <= 20 && (await pageTitled(page.spaceId, title)); attempt++)
    title = reportTitle(c.name, c.key, today, attempt);
  const site = await siteUrl();
  const storage =
    `<p><em>Interview report for <a href="${site}/browse/${c.key}">${c.key}</a>, approved by the hiring team. ` +
    `Drafted by Ribby from the interview evidence; people made every decision.</em></p>` +
    markdownToStorage(report.markdown);
  try {
    const published = await publishPage({
      spaceId: page.spaceId,
      parentId: page.pageId,
      title,
      storage,
    });
    await savePublishedReport(report.reportId, { ...published, title });
    await note(c.id, reportPublishedComment({ title, url: `${site}/wiki${published.webui}` }));
    return published;
  } catch (error) {
    // A concurrent publish of the same version may have finished first.
    const published = await getPublishedReport(report.reportId).catch(() => undefined);
    if (published) return { pageId: published.pageId, webui: published.webui };
    throw error;
  }
}

// ── Human review (the "people decide" step, in Jira) ────────────────────────────────────────

async function issueId(issueIdOrKey: string) {
  return (await getCandidate(issueIdOrKey)).id;
}

export async function assessment(issueIdOrKey: string) {
  return engine.assessment(await issueId(issueIdOrKey));
}

export async function confirmRating(
  issueIdOrKey: string,
  ratingId: string,
  change?: { rating: number | null; reason: string },
) {
  if (change && !change.reason.trim()) throw new Error("Give a reason when you change a rating.");
  const id = await issueId(issueIdOrKey);
  await engine.confirmRating(id, ratingId, change);
  return engine.assessment(id);
}

export async function acceptAllRatings(issueIdOrKey: string, opened: string[]) {
  const id = await issueId(issueIdOrKey);
  await engine.acceptAllRatings(id, opened);
  return engine.assessment(id);
}

export async function approveReport(issueIdOrKey: string) {
  const id = await issueId(issueIdOrKey);
  await engine.approveReport(id);
  const [result, report] = await Promise.all([engine.assessment(id), engine.report(id)]);
  await syncScoreProperty(id);
  const assessed = result.ratings.filter((r) => r.assessed);
  await note(
    id,
    reportApprovedComment({
      confirmed: assessed.filter((r) => r.confirmed).length,
      total: assessed.length,
      score: report.score,
    }),
  );
  return result;
}

/** Mirrors the approved score onto the work item, so JQL can find it (ribbyScore >= 70). */
async function syncScoreProperty(issueId: string) {
  const brief = await engine.brief(issueId).catch(() => undefined);
  const s = brief?.score;
  await setScoreProperty(
    issueId,
    s ? { value: s.draft ? null : s.value, coverage: s.coverage } : null,
  ).catch((e) =>
    console.warn(`Saving the score on ${issueId} failed: ${e instanceof Error ? e.message : e}`),
  );
}

// ── The candidate's page: stage, notes, activity, removal (Jira does the work behind the scenes) ──

/** Where the candidate can move next (the work item's workflow), and where they are now. */
export async function stages(issueIdOrKey: string) {
  const c = await getCandidate(issueIdOrKey);
  return { current: c.statusName, transitions: await listTransitions(c.id) };
}

export async function moveStage(issueIdOrKey: string, transitionId: string, noteText?: string) {
  const c = await getCandidate(issueIdOrKey);
  const t = (await listTransitions(c.id)).find((x) => x.id === transitionId);
  if (!t) throw new Error("That stage isn't available for this candidate any more.");
  await transitionIssue(c.id, t.id);
  await engine.stage(c.id, t.to).catch(() => {});
  await note(c.id, stageMovedComment({ to: t.to, note: noteText?.slice(0, 2000) }));
  return { stage: t.to };
}

export async function activity(issueIdOrKey: string) {
  return listComments(issueIdOrKey);
}

export async function addNote(issueIdOrKey: string, text: string) {
  const body = text.trim();
  if (!body) throw new Error("Write the note first.");
  if (body.length > 5000) throw new Error("Keep the note under 5,000 characters.");
  await addComment(issueIdOrKey, noteComment(body));
  return listComments(issueIdOrKey);
}

/** Removes the candidate: their work item is deleted in Jira and Ribby forgets their data. */
export async function removeCandidate(issueIdOrKey: string) {
  const c = await getCandidate(issueIdOrKey);
  await deleteIssue(c.id);
  await engine.forgetCandidate(c.id);
  const { kvs } = await import("@forge/kvs");
  await kvs.delete(`live-interview:${c.id}`).catch(() => {});
  await kvs.delete(`demo-candidate:${c.id}`).catch(() => {});
  return { removed: true, issueKey: c.key };
}

// ── The interview plan, edited by people; the team's question bank ───────────────────────────

export async function addQuestion(
  issueIdOrKey: string,
  input: { question: string; keyPoints?: string[]; competency?: string },
) {
  return engine.addQuestion(await issueId(issueIdOrKey), input);
}
export async function editQuestion(
  issueIdOrKey: string,
  itemId: string,
  input: { question: string; keyPoints?: string[] },
) {
  return engine.editQuestion(await issueId(issueIdOrKey), itemId, input);
}
export async function deleteQuestion(issueIdOrKey: string, itemId: string) {
  return engine.deleteQuestion(await issueId(issueIdOrKey), itemId);
}
export async function addFromBank(issueIdOrKey: string, bankId: string) {
  return engine.addFromBank(await issueId(issueIdOrKey), bankId);
}

export async function publishRubric(pageId: string) {
  await engine.publishRubric(pageId);
  return engine.getRole(pageId);
}

export async function rolePipelineFor(issueIdOrKey?: string, roleTitle?: string) {
  let pageId: string | undefined;
  if (issueIdOrKey) pageId = (await getRoleLink(issueIdOrKey))?.pageId;
  if (!pageId && roleTitle) {
    const t = roleTitle.toLowerCase();
    pageId = (await listRoles()).find((r) => r.title.toLowerCase().includes(t))?.pageId;
  }
  if (!pageId) return undefined;
  const role = await getRole(pageId);
  return { role, pipeline: await engine.pipeline(pageId) };
}

/** Every role's candidates, for questions across roles such as "who's waiting on me?". */
export async function allRolePipelines() {
  const roles = await listRoles();
  return Promise.all(
    roles.map(async (role) => ({
      role,
      pipeline: await engine.pipeline(role.pageId).catch(() => ({ candidates: [] })),
    })),
  );
}

export async function compareKeys(keys: string[]) {
  const candidates = await Promise.all(keys.map((k) => getCandidate(k)));
  const links = await Promise.all(candidates.map((c) => getRoleLink(c.id)));
  const pageIds = new Set(links.map((l) => l?.pageId));
  if (pageIds.size !== 1 || !links[0])
    throw new Error("Candidates can only be compared within the same role.");
  const result = await engine.compare(
    links[0].pageId,
    candidates.map((c) => c.id),
  );
  return { candidates: candidates.map((c) => ({ id: c.id, key: c.key, name: c.name })), result };
}

/** Everything the Ribby app shows on its lists, plus the hiring project's items without a role. */
export async function workspace() {
  const [data, settings, projects] = await Promise.all([
    engine.workspace(),
    getSettings(),
    hiringProjects(),
  ]);
  let unlinked: { issueKey: string; name: string }[] = [];
  if (projects.length) {
    const known = new Set(data.candidates.map((c) => c.issueKey));
    const issues = await searchIssues(projectsJql(projects), ["summary"], 50).catch(() => []);
    unlinked = issues
      .filter((i) => !known.has(i.key))
      .map((i) => ({ issueKey: i.key, name: i.fields.summary }));
  }
  return {
    ...data,
    unlinked,
    hiringProjectKey: settings.hiringProjectKey,
    hiringProjectKeys: projects,
  };
}

/**
 * Step 1 of "Add candidate": the Jira work item. The CV is attached by the browser, then linkRole.
 * Safe to repeat: a request sent again with the same requestId (a lost or timed-out reply that is
 * retried) gets the work item the first one created, instead of a second one.
 */
export async function addCandidate(input: {
  name: string;
  email?: string;
  projectKey?: string;
  rolePageId?: string;
  requestId?: string;
}) {
  const id =
    input.requestId && /^[A-Za-z0-9-]{8,64}$/.test(input.requestId) ? input.requestId : null;
  if (!id) return createCandidate(input);
  const k = `add-candidate:${id}`;
  for (let wait = 0; ; wait++) {
    const seen = (await kvs.get(k)) as { key?: string; id?: string; at: number } | undefined;
    if (!seen) break;
    if (seen.key && seen.id) return { id: seen.id, key: seen.key };
    // The first request is still creating it: wait for its result rather than make another.
    if (Date.now() - seen.at > 60_000 || wait >= 20) break;
    await new Promise((r) => setTimeout(r, 1000));
  }
  await kvs.set(k, { at: Date.now() });
  try {
    const issue = await createCandidate(input);
    await kvs.set(k, { at: Date.now(), key: issue.key, id: issue.id });
    return issue;
  } catch (e) {
    await kvs.delete(k).catch(() => undefined);
    throw e;
  }
}

async function createCandidate(input: {
  name: string;
  email?: string;
  projectKey?: string;
  rolePageId?: string;
}) {
  const name = input.name.trim();
  if (name.length < 2) throw new Error("Give the candidate's name.");
  const role = input.rolePageId ? await getRole(input.rolePageId) : undefined;
  const projectKey =
    input.projectKey || role?.hiringProjectKey || (await getSettings()).hiringProjectKey;
  if (!projectKey)
    throw new Error("Choose the Jira project for candidates in Ribby's settings first.");
  return createCandidateIssue({
    projectKey,
    name: name.slice(0, 250),
    email: input.email?.trim() || undefined,
  });
}

/** Turn a Confluence page into a role from inside Jira (the app's Roles screen). */
export async function createRole(pageId: string, spaceKey?: string) {
  const existing = await getRole(pageId);
  if (existing) return existing;
  const site = await siteUrl();
  const key = spaceKey ?? (await spaceKeyOf((await getRolePage(pageId)).spaceId));
  return (await useAsRole({ pageId, wiki: `${site}/wiki`, spaceKey: key })).role;
}

/** The team this role joins: its Jira project grounds the interview questions in the team's real work. */
export async function setRoleTeamProject(pageId: string, projectKey: string | null, wiki: string) {
  const role = await getRole(pageId);
  if (!role) throw new Error("This page isn't a Ribby role yet.");
  if (projectKey !== null && !/^[A-Z][A-Z0-9_]{1,19}$/.test(projectKey))
    throw new Error("Choose a Jira project.");
  const saved = await saveRole({ ...role, teamProjectKey: projectKey ?? undefined });
  return refreshTeamContext(saved, wiki);
}

export { listSpaces };

/**
 * A new role written in Ribby (title, description, requirements): Ribby writes the job page in
 * Confluence, then makes it a role, with the team's Jira project grounding the questions.
 */
export async function writeRole(input: JobDraft & { spaceKey: string; teamProjectKey?: string }) {
  const title = input.title.trim();
  if (title.length < 2) throw new Error("Give the job a title.");
  if (!input.requirements.some((r) => r.text.trim()))
    throw new Error("Add at least one requirement.");
  const spaces = await listSpaces();
  const space = spaces.find((s) => s.key === input.spaceKey);
  if (!space) throw new Error("Choose a Confluence space for the job page.");
  if (await pageInSpace(space.key, title))
    throw new Error(
      `"${title}" already has a page in ${space.name}. Pick it under Use an existing page.`,
    );
  const { pageId } = await createPage({
    spaceKey: space.key,
    title,
    storage: jobPageStorage(input),
  });
  const site = await siteUrl();
  const res = await useAsRole({
    pageId,
    wiki: `${site}/wiki`,
    spaceKey: space.key,
    teamProjectKey: input.teamProjectKey || undefined,
  });
  return { pageId, requirementCount: res.requirementCount };
}

/**
 * The job's requirements, edited in Ribby. Ribby rewrites the requirement sections of the Confluence
 * job page (the rest of the page is kept) and re-reads it; the rubric is redrafted for a person to publish.
 */
export async function editRequirements(
  pageId: string,
  requirements: JobDraft["requirements"],
  wiki: string,
) {
  const role = await getRole(pageId);
  if (!role) throw new Error("This page isn't a Ribby role yet.");
  const reqs = requirements
    .map((r) => ({
      text: r.text.trim().slice(0, 500),
      priority: r.priority === "nice" ? ("nice" as const) : ("must" as const),
    }))
    .filter((r) => r.text.length >= 3);
  if (!reqs.some((r) => r.priority === "must")) throw new Error("Keep at least one must-have.");
  if (reqs.length > 12) throw new Error("A job holds up to 12 requirements.");
  const page = await getPageForEdit(pageId);
  await updatePage({
    pageId,
    title: page.title,
    storage: replaceRequirements(page.storage, reqs),
    version: page.version,
    message: "Requirements edited in Ribby",
  });
  await useAsRole({
    pageId,
    wiki,
    spaceKey: role.spaceKey,
    teamProjectKey: role.teamProjectKey,
    teamSpaceKey: role.teamSpaceKey,
    hiringProjectKey: role.hiringProjectKey,
  });
  return engine.getRole(pageId);
}

export async function saveRubric(
  pageId: string,
  competencies: { name: string; weight: number; description: string }[],
) {
  return engine.saveRubric(pageId, competencies);
}

/** Send this role's candidates to their own Jira project, or back to the site's default (null). */
export async function setRoleHiringProject(pageId: string, projectKey: string | null) {
  const role = await getRole(pageId);
  if (!role) throw new Error("This page isn't a Ribby role yet.");
  if (projectKey !== null && !/^[A-Z][A-Z0-9_]{1,19}$/.test(projectKey))
    throw new Error("Choose a Jira project.");
  return saveRole({ ...role, hiringProjectKey: projectKey ?? undefined });
}

export async function hiringOverview(projectKey?: string) {
  const keys = projectKey ? [projectKey] : await hiringProjects();
  if (!keys.length) throw new Error("Choose the Jira project for candidates in Get started first.");
  const roles = await listRoles();
  const pipelines = await Promise.all(
    roles.map(async (r) => ({
      role: r,
      pipeline: await engine.pipeline(r.pageId).catch(() => ({ candidates: [] })),
    })),
  );
  const issues = await searchIssues(projectsJql(keys), ["summary", "status"], 100);
  return {
    roles: pipelines,
    unlinked: issues.length - pipelines.reduce((n, p) => n + p.pipeline.candidates.length, 0),
  };
}

export { getSettings, saveSettings, listRoles, getRole };
