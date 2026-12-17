# Specs

Each spec has three documents:

- `requirements.md`: user stories and acceptance criteria;
- `design.md`: how it is built;
- `tasks.md`: the implementation plan, with what was run to verify each task.

Ribby has two parts:

- **The Atlassian app** (`forge/`): Ribby inside Jira, Confluence and Rovo, built on Forge for Codegeist 2026. Spec 07.
- **The Ribby service and desktop app** (`apps/`, `packages/`): the web app, worker, realtime copilot and Electron app. Specs 01–06, written first. From Jira, the service powers the live interview.

| Spec                                                                                 | What it covers                                                                                                                | In Jira, Confluence and Rovo                                                                                                                                                  |
| ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [07 Forge app for Jira, Confluence and Rovo](07-forge-atlassian-app/requirements.md) | Candidates as Jira work items, roles as Confluence pages, the Rovo agent and MCP tools, Forge SQL, Forge LLMs, Teamwork Graph | **This is the Atlassian app.** Start here                                                                                                                                     |
| [01 Foundation](01-foundation/requirements.md)                                       | Monorepo, database with row-level security, sign-in, workspaces, audit log, storage, CI                                       | The service behind the live interview. Forge Remote calls are checked against the app's Forge Invocation Token, and each Atlassian site gets its own workspace                |
| [02 AI engine](02-ai-engine/requirements.md)                                         | Model gateway, budgets, safety layer, RAG, evaluation harness                                                                 | Runs the live copilot. The Forge app uses Forge LLMs instead and follows the same rules: untrusted text is data, quotes are checked against their source, no protected traits |
| [03 Assessment agents](03-assessment-agents/requirements.md)                         | Proposed ratings with quotes, human confirmation, the explainable score, reports                                              | The score formula is reused unchanged in `forge/src/shared/scoring.ts` (a test keeps the two equal). Approved reports are published to Confluence (spec 07 Req 7–8)           |
| [04 Roles and candidates](04-roles-and-candidates/requirements.md)                   | Roles, requirements, rubrics, candidates, CVs, the pipeline                                                                   | In the Forge app a role is a Confluence page and a candidate is a Jira work item; the pipeline follows the Jira status (spec 07 Req 2–3)                                      |
| [05 Interview prep](05-interview-prep/requirements.md)                               | CV against requirements, claims to verify, the cited question plan                                                            | The Forge prep job does the same on Forge LLMs and adds the hiring team's Jira work, Confluence pages and Teamwork Graph teams as sources (spec 07 Req 4–5)                   |
| [06 Desktop app and live copilot](06-desktop-live-copilot/requirements.md)           | Electron app, audio capture, live transcript, cited follow-ups, practice interviews                                           | **Run it live** on a Jira candidate opens Ribby desktop through Forge Remote, already signed in, and the transcript comes back to Jira for review (spec 07 Req 11)            |

Product context: [docs/product/spec.md](../product/spec.md). Architecture decisions: [docs/architecture/decisions.md](../architecture/decisions.md). The one API the Forge app calls: [docs/codegeist/forge-bridge-api.md](../codegeist/forge-bridge-api.md).
