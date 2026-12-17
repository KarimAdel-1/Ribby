<div align="center">

<img src="apps/web/src/assets/ribby-mark.png" alt="Ribby" width="88" />

# Ribby

**The interview copilot for fair, evidence-based hiring, inside Jira, Confluence and Rovo.**

Ribby prepares every interview from the CV, the role and the hiring team's real work. It drafts ratings from what the candidate said, with quotes. People confirm every rating and approve every report.

[![License: MIT](https://img.shields.io/badge/license-MIT-0d0d10.svg)](LICENSE)
![Node 24](https://img.shields.io/badge/node-24-0d0d10.svg)
![Atlassian Forge](https://img.shields.io/badge/Atlassian-Forge-1868db.svg)

Codegeist 2026 · Apps for Business Teams

[Codegeist guide](docs/codegeist/README.md) · [Forge app](forge/README.md) · [Forge app spec](docs/specs/07-forge-atlassian-app/requirements.md) · [All specs](docs/specs/README.md) · [Architecture decisions](docs/architecture/decisions.md) · [Screenshots](docs/media/README.md)

</div>

<br />

![Ribby in Jira: a candidate's five steps](docs/media/jira-candidate.png)

## Why Ribby

Most interviews are run from memory and judged by gut feeling. Candidates for the same role are asked different things, and hiring teams end up comparing impressions instead of evidence. Generic recruiting tools see a CV and a job ad, but they don't know the team.

Ribby lives where the team already works. Candidates are **Jira work items**, roles are **Confluence pages**, and the **Ribby Hiring Copilot** is a **Rovo agent**. Because it can read the team's recent Jira work and Confluence pages (as the person using it, nothing more), it asks about the work the new hire will actually do.

- **Before:** the CV is checked against the role's requirements, claims worth probing are flagged, and a question plan covers every competency. Every item cites the CV, the role or the team's work.
- **During:** upload the call's transcript, or run the interview live with Ribby desktop beside the video call: live transcript, coverage, cited follow-up suggestions.
- **After:** each competency gets a proposed rating with quotes. Missing evidence is labelled _not assessed_, never guessed. A person confirms the ratings, approves the report and publishes it to Confluence.

> **AI drafts; people decide.** Ribby never rejects, shortlists, ranks or hires anyone on its own. Scores are computed in code, only from ratings a person has confirmed.

![The five steps of a hire](docs/media/hiring-flow.png)

## Ribby in Jira and Confluence

<table>
  <tr>
    <td width="50%"><img src="docs/media/jira-dashboard.png" alt="Ribby in Jira: dashboard" /></td>
    <td width="50%"><img src="docs/media/jira-candidates.png" alt="Candidates, each one a Jira work item" /></td>
  </tr>
  <tr>
    <td><img src="docs/media/jira-interviews.png" alt="Interviews: upload a transcript or run it live" /></td>
    <td><img src="docs/media/jira-reports.png" alt="Reports drafted from interviews, approved by people" /></td>
  </tr>
  <tr>
    <td><img src="docs/media/jira-roles.png" alt="Roles and their rubrics" /></td>
    <td><img src="docs/media/confluence-role-card.png" alt="The Ribby role macro on a Confluence page" /></td>
  </tr>
</table>

| Where          | What                                                                                                            |
| -------------- | --------------------------------------------------------------------------------------------------------------- |
| Jira           | **Apps → Ribby**: dashboard, candidates, roles, interviews and reports                                          |
| Jira work item | **Ribby interview copilot** panel: Role → Prepare → Interview → Review → Report                                 |
| Confluence     | **Use as Ribby role** turns a job description into a rubric; the **Ribby role** macro shows rubric and pipeline |
| Rovo           | **Ribby Hiring Copilot** with 5 actions ("Prepare my interview for this candidate", "Compare the candidates"…)  |
| MCP            | **Ribby hiring** tools for any MCP client, enabled by a site admin                                              |
| JQL            | `issue.property[ribby-score].value` on every scored candidate                                                   |

Every Jira, Confluence, Rovo, Teamwork Graph and Forge feature Ribby uses, with links to the code: [docs/codegeist/README.md](docs/codegeist/README.md). Requirements, design and tasks: [spec 07](docs/specs/07-forge-atlassian-app/requirements.md).

It works at phone width too:

<p>
  <img src="docs/media/jira-phone-dashboard.png" alt="Ribby in Jira on a phone: dashboard" width="260" />
  &nbsp;
  <img src="docs/media/jira-phone-candidate.png" alt="Ribby in Jira on a phone: a candidate" width="260" />
</p>

## Architecture

![Architecture: Jira, Confluence and Rovo; Ribby on Forge; the optional live interview](docs/media/architecture.png)

Everything except the live interview runs on Atlassian. The Forge app (`forge/`) uses Custom UI, Forge functions, **Forge SQL** for data, **Forge LLMs** for the AI steps (run as async jobs), and KVS for settings. Jira and Confluence are read as the user, so Ribby sees only what that person can see.

The **live interview** is the one part that can't run on Forge, because audio is captured and transcribed on the interviewer's computer. "Run it live" calls the Ribby service through **Forge Remote** with a signed Forge Invocation Token. The service opens **Ribby desktop** through a `ribby://` link, already signed in. When the interview ends, the transcript comes back to the Review step in Jira. No desktop? Upload the call's transcript (.vtt, .srt, .txt or .docx) instead.

```mermaid
flowchart LR
  subgraph Atlassian["Atlassian Cloud"]
    jira["Jira · Confluence · Rovo"]
    subgraph Forge["Ribby on Forge"]
      ui["Custom UI"]
      fn["Forge functions<br/>resolvers, triggers, Rovo actions"]
      llm["Forge LLMs<br/>async jobs"]
      sql[("Forge SQL")]
    end
  end
  subgraph Live["Live interview · optional"]
    svc["Ribby service<br/>Next.js, realtime, worker, PostgreSQL"]
    desk["Ribby desktop<br/>Electron"]
  end
  jira <--> ui --> fn
  fn <--> llm
  fn <--> sql
  fn -- "Forge Remote · signed token" --> svc
  svc -- "ribby:// link" --> desk
  desk -- "audio · suggestions" --> svc
  svc -- "transcript" --> fn
```

![The live interview, step by step](docs/media/live-interview.png)

| Layer          | Technology                                                                                                          |
| -------------- | ------------------------------------------------------------------------------------------------------------------- |
| Forge app      | Forge Custom UI (React 19, Vite, Tailwind 4), Forge SQL, Forge LLMs, async events, KVS, Rovo agent and actions, MCP |
| Ribby service  | Next.js 16 (App Router), React 19, Tailwind 4, Better Auth, Drizzle, PostgreSQL 17 with row-level security          |
| AI (service)   | Configurable model tiers, multi-agent workflows (LangGraph), hybrid retrieval, evaluation harness, fake provider    |
| Live           | Electron desktop app, WebSocket realtime server, streaming speech-to-text, SeaweedFS (S3 API) for encrypted uploads |
| Repo & quality | pnpm + Turborepo, TypeScript strict, Vitest (unit, integration on real PostgreSQL, property tests), Playwright      |

## Ribby desktop and the Ribby service

People use Ribby in Jira, Confluence and Rovo; there is no Ribby account to create. The one part that runs outside Atlassian is the live interview. **Run it live** on a candidate opens Ribby desktop beside any video call or in the room, already signed in as the person who clicked. Opened on its own, the app signs in with the person's Atlassian account (**Sign in with Atlassian**, OAuth 2.0 3LO, `read:me` only). It has a consent gate, separate mic and system-audio channels, and a window hidden from screen sharing where the system allows it. When the interview ends, the transcript comes back to the candidate's work item for review.

The Ribby service behind it (Next.js, PostgreSQL, a worker and a realtime server) started as a standalone web app, which is still in this repository. In production (`RIBBY_JIRA_ONLY=true`, the default) its web pages redirect to Jira; only the public site, the Forge Remote API and the desktop app's endpoints stay open.

<table>
  <tr>
    <td width="50%"><img src="docs/media/spec-06-desktop-sign-in.png" alt="Ribby desktop: Sign in with Atlassian" /></td>
    <td width="50%"><img src="docs/media/spec-06-desktop-briefing.png" alt="Ribby desktop: the candidate's briefing and question plan" /></td>
  </tr>
</table>

<p align="center">
  <img src="docs/media/spec-06-desktop-live-fixture.png" alt="Ribby desktop: live transcript, suggestions, coverage" height="380" />
  &nbsp;
  <img src="docs/media/spec-06-desktop-compact.png" alt="Ribby desktop: compact window beside the call" height="380" />
</p>

## Status

| Module                     | What it does                                                                                                | Status                        |
| -------------------------- | ----------------------------------------------------------------------------------------------------------- | ----------------------------- |
| **Forge app**              | Jira global page and issue panel, Confluence role, Rovo agent and actions, MCP, admin Get started           | ✅ Built                      |
| **Roles & candidates**     | Pipeline per role, CV extraction you can check, rubrics with weighted competencies                          | ✅ Built                      |
| **Interview preparation**  | CV against requirements, claims to verify, a question plan per competency, every item cited                 | ✅ Built                      |
| **Ratings & reports**      | Proposed levels with quotes, human confirmation, explainable score, approval, PDF and Confluence publishing | ✅ Built                      |
| **Comparison**             | 2–5 candidates on the same rubric, differences only, no winner                                              | ✅ Built                      |
| **Live copilot**           | Live transcript, coverage, cited follow-up suggestions, safety filter on every suggestion                   | ✅ Built · 🔧 final checks    |
| **Practice interview**     | A voice interview with a simulated candidate, with the same copilot beside it                               | ✅ Built (standalone web app) |
| **Desktop app (Electron)** | Run it live from Jira, Sign in with Atlassian, consent gate, capture, live copilot, encrypted upload        | ✅ Built · 🔧 publishing next |
| **Workspaces & access**    | One workspace per Atlassian site, roles from the Jira bridge, row-level security, audit log                 | ✅ Built                      |

## Getting started

### The Forge app (Jira, Confluence, Rovo)

Prerequisites: Node 24.22 or newer (the Forge CLI needs it), an Atlassian developer site (free at https://go.atlassian.com/cloud-dev) and the Forge CLI (`npm install -g @forge/cli`).

```bash
cd forge
npm install
forge login
forge register                    # only for a new app without an app ID
forge deploy                      # builds the Custom UI first
forge install --product jira      # then again with --product confluence, same site
```

Set `RIBBY_REMOTE_BASE_URL` (the Ribby service's public HTTPS origin) in the shell before any Forge CLI command: the manifest's remote needs it, and only the live interview calls it. Then open **Jira administration → Ribby → Get started**, connect the site and create the fictional hiring scenario. Full guide, the Teamwork Graph setup and the demo walkthrough: [forge/README.md](forge/README.md).

To see the Jira screens without a site: `cd forge/ui && npx vite --mode preview --port 5181`, then open `http://127.0.0.1:5181/?module=jira:globalPage&path=/` (fictional data on a mock bridge).

### The Ribby service (web app, worker, realtime) and desktop app

#### Prerequisites

- **Node.js 24** (see `.nvmrc`)
- **pnpm 12** (`corepack enable` picks the version from `package.json`)
- **PostgreSQL and object storage:** either Docker, or no Docker at all:
  - PostgreSQL: `pnpm db:local` runs an embedded server (binaries come with `pnpm install`).
  - Storage: download the SeaweedFS release for your OS from [github.com/seaweedfs/seaweedfs/releases](https://github.com/seaweedfs/seaweedfs/releases) (we use 4.53) and put `weed`/`weed.exe` in `.tools/seaweedfs/` (git-ignored). The storage integration tests use it too, and skip with a warning if it's missing.

#### Run it locally

```bash
pnpm install
cp .env.example .env          # then set BETTER_AUTH_SECRET (instructions in the file)

# Services: pick one
docker compose up -d          # PostgreSQL + pgvector on 5433, SeaweedFS (S3 API) on 8333, private bucket
# or, without Docker, in two terminals:
pnpm db:local                 # embedded PostgreSQL on 5433, migrated (keeps running; Ctrl+C to stop)
pnpm storage:local            # SeaweedFS S3 API on 8333 (keeps running)
pnpm storage:init             # once: create the private bucket

pnpm db:migrate               # apply migrations (db:local already does this)
pnpm db:seed                  # demo workspaces and accounts
pnpm dev                      # web :3000, worker health :4100, realtime :4200
```

Open http://localhost:3000 for the website, then sign in and go to `/app`. PostgreSQL runs on port **5433** so it doesn't clash with a local installation on 5432.

#### Try it without an API key (fake mode)

Set `AI_FAKE=1` (in `.env`, or run `pnpm dev:e2e:fake`) and every AI feature answers from a built-in fake provider: interview plans, the live copilot's suggestions with sources and key points, coverage, the clarification question when a candidate contradicts their CV, term explanations, and the practice candidate's answers. Nothing is sent to a paid provider, the answers are the same on every run, and the services refuse to start with `AI_FAKE` in production. With an `OPENAI_API_KEY` and no `AI_FAKE`, the real models are used.

#### The desktop app

```bash
pnpm --filter @ii/desktop start   # builds and opens the app; in development it uses http://localhost:3000
```

Sign in from the app (it opens the browser), pick an interview under **Today**, run the audio check, confirm the candidate's consent and start. The app's window is hidden from screen sharing. After **End**, the recording uploads (encrypted on disk until then) and the session appears on the interview's page in the dashboard.

Health checks: `GET /api/health` and `/api/ready` on the web app, `/health` and `/ready` on the worker (`:4100`) and realtime (`:4200`). Readiness reports only check names and pass/fail. In development the first request to each page compiles it, which can take a minute on slow disks; the realtime service waits up to 30 s for the web app's session check in development (3 s in production, `REALTIME_SESSION_CHECK_TIMEOUT_MS` to override) and refuses the socket on timeout.

**Slow dev server?** `next dev` needs plenty of free memory and a fast disk. On a machine with little free RAM, or with the repo on a hard disk, close memory-heavy apps or move the repo to an SSD. Excluding the repo folder from antivirus scanning, or using a Windows Dev Drive, also helps ([Next.js guide](https://nextjs.org/docs/app/guides/local-development)).

#### Demo accounts (local only)

`pnpm db:seed` creates two workspaces with one verified account per role. The password for all of them is `demo-password-2026` (set `DEMO_PASSWORD` to change it; the seed refuses to run in production).

| Workspace            | Owner                         | Recruiter                         | Hiring manager                         | Interviewer                         |
| -------------------- | ----------------------------- | --------------------------------- | -------------------------------------- | ----------------------------------- |
| Northwind Recruiting | `owner@northwind.example.com` | `recruiter@northwind.example.com` | `hiring-manager@northwind.example.com` | `interviewer@northwind.example.com` |
| Contoso Talent       | `owner@contoso.example.com`   | `recruiter@contoso.example.com`   | `hiring-manager@contoso.example.com`   | `interviewer@contoso.example.com`   |

#### Emails in development

With `EMAIL_PROVIDER=outbox` (the default), verification, password-reset and invitation emails are saved to `apps/web/.outbox/` and listed at http://localhost:3000/dev/outbox. Production uses Resend and refuses to start without it.

#### Commands

| Command                 | What it does                                                                    |
| ----------------------- | ------------------------------------------------------------------------------- |
| `pnpm dev`              | Web app, worker and realtime server in development mode                         |
| `pnpm dev:web`          | Web app only                                                                    |
| `pnpm lint`             | ESLint across all packages                                                      |
| `pnpm typecheck`        | TypeScript (strict) across all packages                                         |
| `pnpm test`             | Unit tests (including fast-check property tests)                                |
| `pnpm test:integration` | Integration tests against throwaway PostgreSQL and SeaweedFS (no Docker)        |
| `pnpm dev:e2e`          | `pnpm dev` tuned for E2E runs (Turbopack's persistent dev cache off)            |
| `pnpm test:e2e`         | Playwright smoke + keyboard tests against a running `pnpm dev:e2e`              |
| `pnpm dev:e2e:fake`     | `pnpm dev:e2e` with `AI_FAKE=1` (web, worker and realtime)                      |
| `pnpm test:e2e:fake`    | The `@fake` Playwright tests (practice interview) against `pnpm dev:e2e:fake`   |
| `pnpm licenses:check`   | Fails on production dependencies outside the licence allow-list (ADR-014)       |
| `pnpm db:bootstrap`     | Create database, roles and schema on an empty server (`DATABASE_SUPERUSER_URL`) |
| `pnpm build`            | Production build                                                                |
| `pnpm format`           | Prettier                                                                        |

Tests can only reach loopback: a Vitest setup file blocks every other connection, so no test can call a paid provider by accident. For `pnpm test:e2e` on Windows, `PW_CHANNEL=msedge` uses the installed Edge.

Visual checks (Playwright, Microsoft Edge) live in [`tests/e2e/`](tests/e2e/). For example, `node e2e/capture-app.mjs <outDir>` captures every product screen, `node e2e/capture-phone.mjs <outDir>` captures them at phone size, and `node e2e/capture-forge.mjs <outDir>` captures the Jira app from its preview. [docs/media](docs/media/README.md) lists every screenshot and the script that makes it.

Desktop app tests: `pnpm --filter @ii/desktop test` (unit) and `pnpm --filter @ii/desktop test:e2e` (Electron, against a local stub server). On Windows, run them from a terminal where `ELECTRON_RUN_AS_NODE` is not set.

CI (`.github/workflows/ci.yml`) runs the static checks, unit tests and licence check; the integration tests on PostgreSQL and SeaweedFS containers; the Playwright smoke test; and the fake-mode E2E run.

## Repository layout

```
forge/            The Forge app: manifest, backend (resolvers, jobs, Forge SQL), Custom UI (ui/), Rovo prompts
apps/
  web/            Next.js app: public website + product under /app/<workspace>
  worker/         Background jobs (pg-boss on PostgreSQL) + health server
  realtime/       WebSocket server: live copilot and practice sessions (session-checked) + health
  desktop/        Electron app: briefing, consent, capture, live copilot, encrypted upload
packages/
  ai/             AI gateway, agents, workflows (LangGraph), prompts, fake provider
  database/       Drizzle schema, migrations, row-level security, repositories, test harness
  shared/         Roles, permissions, domain errors, health server, test network guard
  validation/     Zod schemas (environment, API, realtime and desktop messages)
  storage/        Private object storage: workspace-scoped keys, short-lived signed URLs
  ui/             Shared React components, including the live copilot panels
infra/            Database and object-storage bootstrap, Docker deploy, CI licence check, hooks
docs/             Product spec, architecture decisions, specs, Codegeist notes, screenshots and diagrams
tests/e2e/        Playwright smoke, keyboard and visual checks
.github/          CI workflow
```

## Security and privacy

- **Atlassian permissions:** the Forge app reads Jira and Confluence as the user, so Ribby never shows what that person can't see. Calls to the Ribby service carry a Forge Invocation Token the service verifies against the app ID.
- **Tenant isolation in the Ribby service, in three layers:** every handler checks membership and permission; repositories only accept a workspace-bound scope; PostgreSQL row-level security enforces it in the database (the app connects as a role that owns no tables). Details in [tenant isolation](docs/architecture/tenant-isolation.md).
- **Private files:** objects live under `workspaces/<id>/…` and are reached only through signed URLs that expire within 15 minutes; a workspace can't sign another workspace's key.
- **Consent first:** nothing is recorded or transcribed until the interviewer confirms the candidate was informed and agreed.
- **Job-related only:** suggestions about protected topics (age, health, family, religion…) are blocked, and blocked whenever the safety check fails.
- **No hidden scoring:** no emotion, personality or voice analysis. Every rating cites what the candidate said.
- **Grounded evidence:** a quote is shown only if code finds it in the source (CV, role, transcript); invented evidence never reaches the screen.
- **Your data stays yours:** candidate data is never used to train models.

## License

[MIT](LICENSE) © 2026 [KarimAdel-1](https://github.com/KarimAdel-1)
