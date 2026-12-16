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

## Why it belongs in Atlassian

Generic recruiting tools see a CV and a job ad. They don't know the team. Ribby reads the hiring
team's real context — its recent Jira work, its Confluence pages, the people and teams around it
(Teamwork Graph) — and writes questions about **the work the new hire will actually do**:

> _"The payments team moved refunds to an event-driven flow last month (PAY-412). Ask how the
> candidate kept consumers idempotent in their Kafka project (CV, Acme Bank 2023)."_

## What's in the app

| Where           | Module                                            | What it does                                                                                                                                                                                                  |
| --------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Jira work item  | `jira:issuePanel` **Ribby interview copilot**     | Pick the role → CV vs requirements, claims to verify, a cited question plan, schedule the interview, live desktop copilot link, evidence-based score with breakdown and coverage, publish the approved report |
| Jira project    | `jira:projectPage` **Hiring**                     | Every role and its candidates with prep, score and report status; compare 2–5 candidates on the same rubric (differences only, no winner)                                                                     |
| Jira automation | `trigger` on created/updated work items           | New candidate or new CV → synced to Ribby; status change → stage move (a person moved it; the AI never does)                                                                                                  |
| Jira settings   | `jira:adminPage` **Get started**                  | Connect the site (no separate sign-up), choose the hiring project                                                                                                                                             |
| Confluence page | `confluence:contentAction` **Use as Ribby role**  | The job description becomes the rubric; choose the team's Jira project and space for context                                                                                                                  |
| Confluence page | `macro` **Ribby role**                            | Rubric, team context and the live candidate pipeline on the role page                                                                                                                                         |
| Rovo            | `rovo:agent` **Ribby Hiring Copilot** + 5 actions | "Prepare my interview for this candidate", "What should I verify in this CV?", "Compare the candidates", "What is this team working on?"                                                                      |
| Any MCP client  | `rovo:mcp` **Ribby hiring**                       | The same tools for Claude, Cursor or any agent (enabled by a site admin)                                                                                                                                      |
| Jira search     | issue property `ribby-score`                      | `issue.property[ribby-score].value` for JQL and dashboards                                                                                                                                                    |

The Ribby desktop app (Electron) is the optional live copilot beside a video call; everything
else happens inside Jira, Confluence and Rovo.

## Architecture

```
Jira / Confluence / Rovo  ──UI Kit + resolvers──▶  Forge functions  ──Forge Remote (FIT-signed)──▶  Ribby engine
   work items, pages,          (this folder)          Jira/Confluence REST as the user,              prep, assessment agents,
   Teamwork Graph                                     Teamwork Graph, Forge KVS                      score, reports, live copilot
```

- **Identity and tenancy:** every call to Ribby carries a Forge Invocation Token. Ribby creates one
  private workspace per Atlassian installation and one member per Atlassian account, so users never
  sign up twice. See `docs/codegeist/forge-bridge-api.md`.
- **Permissions:** Jira and Confluence are read **as the user** (`asUser`), so Ribby only sees what
  the person in front of it can see. Triggers run as the app.
- **Storage:** Forge KVS keeps settings and the role index only. Candidates stay in Jira; Ribby
  keeps the analysis in its row-level-secured Postgres.

## Develop and deploy

Prerequisites: Node 24.22 or newer (the Forge CLI needs it), an Atlassian developer site (free at https://go.atlassian.com/cloud-dev),
and the Forge CLI (`npm install -g @forge/cli`).

```sh
cd forge
npm install
forge login                       # your Atlassian account and API token
export RIBBY_REMOTE_BASE_URL=https://ribby.example.com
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

## Try the fictional scenario

1. In Jira administration, open **Ribby → Get started** and connect the site. Choose a dedicated
   Jira project and enter a Confluence parent page you can edit under **Try a fictional hiring
   scenario**. Confirm the project is for fictional data and create the demo.
2. Review and publish the drafted rubric. Open the first fictional candidate, then open **Ribby
   interview copilot**. Prepare an interview and inspect the CV and team source excerpts behind
   its questions.
3. In the sample Confluence decision, change one constraint used by the question, refresh the role
   context, and request a question revision from Jira. Review the old and proposed excerpts.
   Apply or dismiss the proposal while the round is still scheduled.
4. Expand the browser sample interview for the seeded Jira candidate. Run the assessment, review
   transcript evidence, confirm or revise the ratings, and approve before publishing to the role
   in Confluence. Editing and assessing the sample again creates a separate interview.
5. To explore a gap in the assessment, schedule another round and use **Prepare follow-up
   questions** on an unassessed competency in the prior scorecard.
6. If Rovo is available on your site, ask **Ribby Hiring Copilot** which candidate claim you should
   verify and why it matters for the role. Inspect the linked evidence.

For a larger CLI fixture, see `scripts/seed-demo-site.ts`. It creates the fictional Northwind role,
team sources, and four candidate issues from existing Jira projects and a Confluence space.
