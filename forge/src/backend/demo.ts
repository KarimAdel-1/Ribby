import api, { route } from "@forge/api";
import { kvs } from "@forge/kvs";
import { randomUUID } from "node:crypto";
import {
  demoCandidates,
  demoCvPdf,
  demoDecision,
  demoRole,
  SAMPLE_CANDIDATE_LABEL,
  SAMPLE_PREFIX,
  DEMO_TEAM_WORK_LABEL,
} from "../shared/demo";
import {
  findPublishedPage,
  getCandidate,
  getRolePage,
  publishPage,
  searchIssues,
  siteUrl,
} from "./atlassian";
import { engine } from "./engine";
import { linkRole, useAsRole } from "./service";
import { markDemoCandidate, saveSettings } from "./store";
import type { DemoProgress } from "../shared/types";

export type { DemoProgress };

type SavedDemo = {
  root: string;
  step: number;
  rolePageId?: string;
  decisionId?: string;
  issueKeys?: string[];
};

const STEPS = 5;

async function requireAdmin() {
  const response = await api
    .asUser()
    .requestJira(route`/rest/api/3/mypermissions?permissions=ADMINISTER`);
  if (!response.ok || !(await response.json()).permissions?.ADMINISTER?.havePermission)
    throw new Error("A Jira administrator can create the demo.");
}

function identifiers(projectKey: string, root: string) {
  if (!/^[A-Z][A-Z0-9_]{1,19}$/.test(projectKey) || !/^\d+$/.test(root))
    throw new Error("Choose the Jira test project and enter the ID of a Confluence page.");
  return `demo-setup:v1:${projectKey}`;
}

async function createPage(
  root: Awaited<ReturnType<typeof getRolePage>>,
  content: { title: string; storage: string },
) {
  const existing = await findPublishedPage(root.spaceId, root.pageId, content.title);
  return (
    existing ??
    publishPage({
      ...content,
      spaceId: root.spaceId,
      parentId: root.pageId,
    })
  );
}

async function findOrCreateIssue(
  project: string,
  marker: string,
  summary: string,
  description: string,
  candidate = false,
) {
  const found = await searchIssues(
    `project = "${project}" AND labels = "${marker}"`,
    ["summary"],
    2,
  );
  if (found.length > 1)
    throw new Error(`Multiple demo work items use the label ${marker}. Keep one before resuming.`);
  if (found[0]) return found[0].key;
  const projectResponse = await api.asUser().requestJira(route`/rest/api/3/project/${project}`);
  if (!projectResponse.ok) throw new Error("Could not read the Jira test project.");
  const { issueTypes } = (await projectResponse.json()) as {
    issueTypes?: { id: string; name: string; subtask: boolean }[];
  };
  const type =
    issueTypes?.find((it) => it.name === "Task") ?? issueTypes?.find((it) => !it.subtask);
  if (!type) throw new Error("Choose a Jira project with a Task work type.");
  const response = await api.asUser().requestJira(route`/rest/api/3/issue`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      fields: {
        project: { key: project },
        issuetype: { id: type.id },
        summary,
        labels: candidate ? [marker, SAMPLE_CANDIDATE_LABEL] : [marker],
        description: {
          version: 1,
          type: "doc",
          content: [{ type: "paragraph", content: [{ type: "text", text: description }] }],
        },
      },
    }),
  });
  if (!response.ok)
    throw new Error(`Could not create the Jira demo work item (${response.status}).`);
  return ((await response.json()) as { key: string }).key;
}

async function attachCv(issueKey: string, key: string, pdf: string) {
  const name = `ribby-fictional-${key}.pdf`;
  if ((await getCandidate(issueKey)).attachments.some((attachment) => attachment.filename === name))
    return;
  const boundary = `ribby-${randomUUID()}`;
  const response = await api
    .asUser()
    .requestJira(route`/rest/api/3/issue/${issueKey}/attachments`, {
      method: "POST",
      headers: {
        "content-type": `multipart/form-data; boundary=${boundary}`,
        "X-Atlassian-Token": "no-check",
      },
      body: `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: application/pdf\r\n\r\n${pdf}\r\n--${boundary}--\r\n`,
    });
  if (!response.ok) throw new Error(`Could not attach the fictional résumé (${response.status}).`);
}

export async function advanceDemo(projectKey: string, rootId: string): Promise<DemoProgress> {
  await requireAdmin();
  const key = identifiers(projectKey, rootId);
  const lease = `${key}:lease`;
  const owner = randomUUID();
  try {
    await kvs.set(lease, owner, {
      keyPolicy: "FAIL_IF_EXISTS",
      ttl: { value: 60, unit: "SECONDS" },
    });
  } catch {
    throw new Error("Demo setup is already running. Retry in a moment.");
  }
  try {
    const root = await getRolePage(rootId);
    const state = ((await kvs.get(key)) as SavedDemo | undefined) ?? { root: rootId, step: 0 };
    if (state.root !== rootId)
      throw new Error("Resume this project with the original Confluence page ID.");
    if (state.step === 0) {
      state.decisionId = (await createPage(root, demoDecision)).pageId;
      state.rolePageId = (await createPage(root, demoRole)).pageId;
    } else if (state.step === 1) {
      await findOrCreateIssue(
        projectKey,
        DEMO_TEAM_WORK_LABEL,
        `${SAMPLE_PREFIX}Replay order events safely`,
        "Partition Kafka events by customer; use PostgreSQL idempotency keys and replay integration tests.",
      );
    } else if (state.step === 2) {
      const spaceKey = /\/spaces\/([^/]+)/.exec(root.webui)?.[1];
      await useAsRole({
        pageId: state.rolePageId!,
        wiki: `${await siteUrl()}/wiki`,
        spaceKey,
        teamProjectKey: projectKey,
      });
    } else if (state.step < STEPS) {
      const demo = demoCandidates[state.step - 3]!;
      state.issueKeys ??= [];
      const pos = state.step - 3;
      const issue =
        state.issueKeys[pos] ??
        (await findOrCreateIssue(
          projectKey,
          `ribby-demo-${demo.key}-v1`,
          `${SAMPLE_PREFIX}${demo.name}`,
          "Fictional candidate for the Ribby demo.",
          true,
        ));
      state.issueKeys[pos] = issue;
      await kvs.set(key, state);
      await attachCv(issue, demo.key, demoCvPdf(demo.name, demo.cv));
      // Same path as a person linking the role: reads the CV and starts preparing the interview.
      await linkRole(issue, state.rolePageId!);
      await markDemoCandidate((await getCandidate(issue)).id, demo.key);
    }
    state.step = Math.min(STEPS, state.step + 1);
    await kvs.set(key, state);
    return {
      step: state.step,
      finished: state.step === STEPS,
      rolePageId: state.rolePageId,
      issues: state.issueKeys,
    };
  } finally {
    if ((await kvs.get(lease)) === owner) await kvs.delete(lease);
  }
}

export async function publishDemoRubric(projectKey: string, rootId: string) {
  await requireAdmin();
  const state = (await kvs.get(identifiers(projectKey, rootId))) as SavedDemo | undefined;
  if (state?.root !== rootId || state.step !== STEPS || !state.rolePageId)
    throw new Error("Finish creating the fictional scenario first.");
  await getRolePage(state.rolePageId);
  return engine.publishRubric(state.rolePageId);
}

export async function setTeamworkQueryKey(value: string) {
  await requireAdmin();
  const key = value.trim();
  if (key && !/^[\w.:-]{1,200}$/.test(key))
    throw new Error("Enter the key from the Teamwork Graph saved query.");
  return saveSettings({ teamworkQueryKey: key || null });
}
