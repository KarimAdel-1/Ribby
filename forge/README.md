# Ribby for Jira and Confluence

**Fair, evidence-based interviews, run where your team already works.** Codegeist 2026 entry,
category **Apps for Business Teams** (HR).

Candidates are **Jira work items**. Roles are **Confluence pages**. The **Ribby Hiring Copilot**
lives in **Rovo**. Ribby prepares every interview from the CV, the role _and what the hiring team
is actually working on_, then turns the interview into a scorecard that a person approves and
publishes back to Confluence.

> AI drafts; people decide. Ribby never rejects, shortlists or ranks anyone. Every suggestion cites
> the CV, the role or the team's work, or says there isn't enough evidence. The score is computed in
> code from ratings a person confirmed, and "not assessed" is never a zero.

Spec (requirements, design, tasks): [docs/specs/07-forge-atlassian-app](../docs/specs/07-forge-atlassian-app/requirements.md).
Every Atlassian feature used, with links to the code: [docs/codegeist/README.md](../docs/codegeist/README.md).

## Why it belongs in Atlassian

Generic recruiting tools see a CV and a job ad. They don't know the team. Ribby reads the hiring
team's real context — its recent Jira work, its Confluence pages, the people and teams around it
(Teamwork Graph) — and writes questions about **the work the new hire will actually do**:

> _"The payments team moved refunds to an event-driven flow last month (PAY-412). Ask how the
> candidate kept consumers idempotent in their Kafka project (CV, Acme Bank 2023)."_

## What's in the app

![Ribby in Jira](../docs/media/jira-candidate.png)

| Where           | Module                                            | What it does                                                                                                                             |
| --------------- | ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Jira            | `jira:globalPage` **Ribby**                       | The whole app under Apps → Ribby: dashboard, candidates, roles, interviews and reports, with the same design as the web app              |
| Jira work item  | `jira:issuePanel` **Ribby interview copilot**     | Link the role, see the step, score and report status, then open the five steps: Role → Prepare → Interview → Review → Report             |
| Jira automation | `trigger` on created/updated work items           | New candidate or new CV → synced; status change → stage move (a person moved it; the AI never does)                                      |
| Jira settings   | `jira:adminPage` **Ribby** (Get started)          | Connect the site (no separate sign-up), choose the hiring project, optional Teamwork Graph query, a fictional demo scenario              |
| Confluence page | `confluence:contentAction` **Use as Ribby role**  | The job description becomes the rubric; choose the team's Jira project and space for context                                             |
| Confluence page | `macro` **Ribby role**                            | Rubric, team context and the live candidate pipeline on the role page                                                                    |
| Rovo            | `rovo:agent` **Ribby Hiring Copilot** + 5 actions | "Prepare my interview for this candidate", "What should I verify in this CV?", "Compare the candidates", "What is this team working on?" |
| Any MCP client  | `rovo:mcp` **Ribby hiring**                       | The same tools for any MCP agent (enabled by a site admin); a [skill file](skills/ribby-hiring/SKILL.md) tells agents how to use them    |
| Jira search     | issue property `ribby-score`                      | `issue.property[ribby-score].value` for JQL and dashboards                                                                               |

For the interview itself there are two ways. **Upload the call's transcript** (.vtt, .srt, .txt or
.docx, read in the browser) on the Interview step, or **Run it live** with Ribby desktop beside the
video call. Either way, the transcript lands on the Review step.

## Architecture

![Architecture](../docs/media/architecture.png)

Everything except the live interview runs on Atlassian:

- **UI:** one Custom UI build (`ui/`, React 19, Vite, Tailwind 4) serves every module; the module
  type picks the screen.
- **Data:** Forge SQL (`sql`, migrations run on install and upgrade through a queue). Forge KVS keeps
  the app settings and small markers (demo and live interview). Candidates stay Jira work items; roles stay Confluence pages.
- **AI:** Forge LLMs (`llm`), run as async jobs (`consumer` queue `ribby-jobs`), so long steps don't
  hit the resolver time limit. The prompts ask for citations, and code checks every quote against
  its source before it is shown.
- **Permissions:** Jira and Confluence are read **as the user** (`asUser`), so Ribby only sees what the
  person in front of it can see. Triggers run as the app.
- **The one exception, the live interview:** "Run it live" calls the Ribby service through Forge
  Remote (`remotes: ribby`, a signed Forge Invocation Token, `src/backend/live.ts`). The service
  opens Ribby desktop through a `ribby://` link, already signed in as the person who clicked.
  Opened on its own, the app signs in with the person's Atlassian account (**Sign in with
  Atlassian**, OAuth 2.0 3LO with `read:me` only); there are no Ribby passwords. Audio is captured and transcribed beside the call, and the transcript comes back to the Review
  step. See [`docs/codegeist/forge-bridge-api.md`](../docs/codegeist/forge-bridge-api.md).

![The live interview](../docs/media/live-interview.png)

## Develop and deploy

Prerequisites: Node 24.22 or newer (the Forge CLI needs it), an Atlassian developer site (free at https://go.atlassian.com/cloud-dev),
and the Forge CLI (`npm install -g @forge/cli`).

```sh
cd forge
npm install
forge login                       # your Atlassian account and API token
export RIBBY_REMOTE_BASE_URL=https://ribby.example.com   # only used by the live interview
forge register                    # only for a new app that does not already have an app ID
forge deploy
forge install --product jira      # then again with --product confluence, same site
```

Set `RIBBY_REMOTE_BASE_URL` to the public HTTPS origin of your Ribby backend before running Forge
CLI commands. In PowerShell, use `$env:RIBBY_REMOTE_BASE_URL = 'https://ribby.example.com'` in the
same window. For local testing, use a public HTTPS tunnel that forwards requests to the backend.
For judging, use a stable HTTPS address.

Set `ATLASSIAN_FORGE_APP_ID` to the registered `app.id` from `manifest.yml` on the Ribby backend.
Forge Remote supplies a signed Forge Invocation Token that Ribby validates against that ID.

Teamwork Graph (optional): register the following persisted Cypher query for the app in the
[Teamwork Graph query builder](https://teamwork-graph.atlassian.com/query-builder). Test it with
the ARI of a Jira work item assigned to a team. Define `issue` as an Entity ID (ARI).

```cypher
MATCH (item:JiraWorkItem {ari: $issue})<-[:atlassian_team_assigned_jira_work_item]-(team:AtlassianTeam)
RETURN team, item
LIMIT 10
```

Save the key in Jira administration under **Ribby → Get started → Teamwork Graph**. For an
environment-wide setting, run `forge variables set RIBBY_TWG_WORK_QUERY_KEY <queryKey>` and
redeploy. Grant the Teamwork Graph scopes and assign a team to a recent Jira work item in that
project. Refresh context on the Confluence role card to see the connection status. Ribby uses
matching Graph results only when the acting user can also read the work item in Jira.

Checks: `npm test` (unit tests), `npm run typecheck`, `forge lint`.

UI preview without a site: `cd ui && npx vite --mode preview --port 5181`, then open
`http://127.0.0.1:5181/?module=jira:globalPage&path=/` (or `module=jira:issuePanel`, `module=macro`).
It runs on the mock bridge in `ui/dev/mock-bridge.ts` with fictional data.

## Try the fictional scenario

1. In Jira administration, open **Ribby → Get started** and connect the site. Choose a dedicated
   Jira project and enter a Confluence parent page you can edit under **Try a fictional hiring
   scenario**. Confirm the project is for fictional data and create the demo.
2. Review and publish the drafted rubric. Open the first fictional candidate's work item and choose
   **Open in Ribby** in the **Ribby interview copilot** panel. Prepare an interview and inspect the CV and team source excerpts behind
   its questions.
3. In the sample Confluence decision, change one constraint a question cites and choose **Refresh
   team context** on the Ribby role card. The candidate's plan now says the team's work changed since it was
   written; choose **Propose an update** to see the old and the proposed question side by side,
   then **Apply to plan** or **Dismiss**.
4. On the Interview step, open the **Fictional sample interview** for the seeded candidate. Run the assessment, review
   transcript evidence, confirm or revise the ratings, and approve before publishing to the role
   in Confluence. Editing and assessing the sample again creates a separate interview.
5. On the Review step, open a competency the interview didn't assess and choose **Prepare follow-up
   questions**: two or three cited questions for the next round join the plan.
6. If Rovo is available on your site, ask **Ribby Hiring Copilot** which candidate claim you should
   verify and why it matters for the role. Inspect the linked evidence.

For a larger CLI fixture, see `scripts/seed-demo-site.ts`. It creates the fictional Northwind role,
team sources, and four candidate issues from existing Jira projects and a Confluence space.
