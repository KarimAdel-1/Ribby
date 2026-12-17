# Ribby at Codegeist 2026

**Ribby for Jira, Confluence and Rovo** is an interview copilot built on Atlassian Forge. Category: **Apps for Business Teams** (HR).

Hiring already runs in Jira and Confluence: the roles are written on Confluence pages, and the candidates move across a Jira board. Ribby adds the missing parts:

- before the interview, a question plan grounded in the CV, the role and the hiring team's real work;
- after it, ratings drafted from quotes that a person confirms;
- an explainable score;
- an approved report published back to Confluence.

The AI drafts; people decide.

- Install link and demo video: on the Devpost submission page.
- The app: [`forge/`](../../forge/README.md)
- The spec: [docs/specs/07-forge-atlassian-app](../specs/07-forge-atlassian-app/requirements.md)

## Atlassian platform features used

| Feature                                              | How Ribby uses it                                                                                                                 | Code                                                                                                     |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| **Jira** `jira:globalPage`                           | The Ribby app under Apps → Ribby: dashboard, candidates, roles, interviews, reports                                               | [`ui/src/app`](../../forge/ui/src/app)                                                                   |
| **Jira** `jira:issuePanel`                           | Ribby on every candidate work item: link the role, current step, score, report status                                             | [`IssuePanel.tsx`](../../forge/ui/src/screens/IssuePanel.tsx)                                            |
| **Jira** `jira:adminPage` (Get started)              | Connect the site, pick the hiring project, Teamwork Graph query, fictional demo scenario                                          | [`AdminPage.tsx`](../../forge/ui/src/screens/AdminPage.tsx)                                              |
| **Jira** triggers `avi:jira:created/updated:issue`   | A new candidate or CV syncs; a status change becomes the stage (people move cards, the AI never does)                             | [`src/index.ts`](../../forge/src/index.ts) `onIssueEvent`                                                |
| **Jira** REST v3, issue properties, JQL              | Candidates are work items; CVs are attachments; `ribby-role` and `ribby-score` properties; JQL for team work                      | [`atlassian.ts`](../../forge/src/backend/atlassian.ts)                                                   |
| **Confluence** `confluence:contentAction`            | **Use as Ribby role** turns a job description page into requirements and a rubric                                                 | [`RoleAction.tsx`](../../forge/ui/src/screens/RoleAction.tsx)                                            |
| **Confluence** `macro`                               | **Ribby role** card: rubric, team context, live pipeline on the role page                                                         | [`RoleCard.tsx`](../../forge/ui/src/screens/RoleCard.tsx)                                                |
| **Confluence** REST v2 and CQL search                | Reads role pages and the team's recent pages; publishes approved interview reports                                                | [`atlassian.ts`](../../forge/src/backend/atlassian.ts)                                                   |
| **Rovo** `rovo:agent` + 5 `action`s                  | **Ribby Hiring Copilot**: candidate brief, prepare interview, role pipeline, compare candidates, team context                     | [`manifest.yml`](../../forge/manifest.yml), [`hiring-copilot.md`](../../forge/prompts/hiring-copilot.md) |
| **Rovo** `rovo:mcp`                                  | The four read actions as MCP tools for any MCP client a site admin enables, with an open-source skill file for third-party agents | [`manifest.yml`](../../forge/manifest.yml), [`SKILL.md`](../../forge/skills/ribby-hiring/SKILL.md)       |
| **Teamwork Graph**                                   | Which Atlassian team is assigned to the team's recent work, as a source questions can cite                                        | [`atlassian.ts`](../../forge/src/backend/atlassian.ts) `teamworkGraphContext`                            |
| **Forge LLMs** (`llm`, Claude)                       | CV against requirements, cited question plan, quoted and labelled interview evidence                                              | [`llm.ts`](../../forge/src/backend/llm.ts), [`pipeline.ts`](../../forge/src/backend/pipeline.ts)         |
| **Forge SQL** (`sql`) + migrations                   | Roles, requirements, rubric, team context, candidates, interviews, assessments, ratings, jobs                                     | [`migrations.ts`](../../forge/src/backend/migrations.ts), [`db.ts`](../../forge/src/backend/db.ts)       |
| **Forge async events** (`consumer`, queues)          | AI steps and schema migrations run as queued jobs, up to 15 minutes                                                               | [`runtime.ts`](../../forge/src/backend/runtime.ts)                                                       |
| **Forge KVS**                                        | App settings, demo and live-interview markers                                                                                     | [`store.ts`](../../forge/src/backend/store.ts)                                                           |
| **Custom UI** (React 19, Vite, Tailwind 4)           | One build for every module, in the web app's design, down to phone width                                                          | [`forge/ui`](../../forge/ui)                                                                             |
| **Forge Remote** (`remotes`, Forge Invocation Token) | Only for **Run it live**: opens Ribby desktop beside the video call; the transcript returns to Jira                               | [`live.ts`](../../forge/src/backend/live.ts), [bridge API](forge-bridge-api.md)                          |

## Built with context

The Codegeist theme is connected context. Ribby's interview questions cite three kinds of source:

- **The CV:** a verbatim quote, checked in code to be really in the CV.
- **The role:** a requirement from the Confluence page.
- **The team's work:**
  - the hiring team's recent Jira work items;
  - its recent Confluence pages;
  - the Atlassian team the Teamwork Graph assigns to that work.

It reads all of them as the person using it, so nobody sees, or sends to the model, anything they couldn't open themselves.

The context stays live. When the team's work changes after a plan was written, the plan says so, and Ribby can propose an updated question from the new context. A person applies or dismisses it. After an interview, a competency with no evidence can get cited follow-up questions for the next round.

## Responsible AI, in code

- Every quote is checked against its source before it is shown (`isGrounded`). A question without a verifiable source is dropped.
- The model only quotes and labels interview passages. The proposed level comes from code (`proposeLevel`), never "below", and a person confirms every rating.
- The score is a deterministic formula. "Not assessed" is never zero, and below 60% coverage there is no score.
- Questions, claims and summaries that touch protected traits or sound like a hiring verdict are removed.
- The Rovo agent never ranks, rejects or shortlists, even when asked.

## Try it

1. **Install** with the link on the Devpost page, in Jira and Confluence on the same site.
2. In **Jira administration → Ribby → Get started**, connect the site and create the **fictional hiring scenario** in a test project.
3. Follow the walkthrough in [forge/README.md](../../forge/README.md#try-the-fictional-scenario).

To build it yourself, see [Develop and deploy](../../forge/README.md#develop-and-deploy). To see the screens without a site, run the preview (`cd forge/ui && npx vite --mode preview`). Tests: `cd forge && npm test`.

## What was built for Codegeist

Ribby started in November 2026 as a web app and desktop app (specs 01–06): the AI engine, interview prep, the live copilot and the assessment.

For Codegeist 2026 it was rebuilt on Forge as an Atlassian app (spec 07, December 2026):

- candidates became Jira work items, and roles became Confluence pages;
- data moved to Forge SQL, and the AI steps to Forge LLMs on async events;
- the Rovo agent and the MCP tools were added;
- Jira, Confluence and Teamwork Graph context now grounds the questions;
- **Run it live** reaches the desktop app through Forge Remote, and the desktop app signs in with the person's Atlassian account;
- the Ribby service's own web app redirects to Jira in production: people use Ribby in Jira, Confluence and Rovo.

The commit history shows both stages.
