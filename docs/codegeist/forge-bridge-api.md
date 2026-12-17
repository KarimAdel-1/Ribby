# Ribby × Atlassian: Forge bridge API (contract)

Codegeist 2026 entry. The Atlassian side (the Forge app in `forge/`) is the product people use:
candidates are **Jira work items**, roles and rubrics are **Confluence pages**, the hiring copilot
is a **Rovo agent**. Data, preparation, assessment and reports run on Forge itself (Forge SQL and
Forge LLMs).

The Forge app calls this API for one thing only: the live interview in Ribby desktop
(`forge/src/backend/live.ts`). "Run it live" first makes sure the service has the installation,
the role and the candidate with the CV (`POST /install`, `POST /roles/sync`, `POST /candidates/sync`
and the rubric publish), then calls `POST /candidates/:issueId/live`, and polls
`GET /candidates/:issueId/live` until the transcript is ready. The other endpoints below are still
served by the Ribby web app (`apps/web`), but the Forge app doesn't use them.

## Transport and auth

- Forge calls Ribby through **Forge Remote** (`remotes: [{ key: ribby, baseUrl: <RIBBY_URL> }]`,
  `invokeRemote`/endpoint from resolvers). Every request carries a **Forge Invocation Token
  (FIT)** in `Authorization: Bearer <jwt>`.
- Ribby verifies the FIT (signature against Atlassian's JWKS, `aud` = the Forge app id from env
  `ATLASSIAN_FORGE_APP_ID`, expiry) and reads from it: the installation id, cloud id and the
  acting user's Atlassian account id. Nothing identifying the tenant or the user is trusted from
  the body.
- Local and test only: when `ATLASSIAN_BRIDGE_DEV_SECRET` is set **and** `NODE_ENV !== "production"`,
  `x-ribby-dev-secret: <secret>` plus `x-ribby-dev-installation`, `x-ribby-dev-cloud`,
  `x-ribby-dev-account` headers stand in for the FIT.
- Base path: `/api/atlassian/v1`. JSON in and out. Errors use Ribby's normal
  `{ error: { code, message } }` shape.

## Tenancy

- One Atlassian installation = one Ribby workspace, created on first call (`POST /install`, also
  implicit on any call). Workspace name: the site host, e.g. `acme.atlassian.net`.
- One Atlassian account = one Ribby user and membership in that workspace, created on first sight.
  The first account becomes `owner`; later accounts get the role with the permissions a recruiter
  needs. The display name is sent in the body as a hint only (`actor.displayName`).
- Links between Atlassian objects and Ribby rows are stored per installation:
  Confluence page id ↔ role, Jira issue id ↔ candidate + application.

## Endpoints

| Method & path                                | Body                                                                                                                    | Returns                                                                                                                                     |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /install`                              | `{ siteUrl, actor? }`                                                                                                   | `{ workspaceId, ribbyUrl }`                                                                                                                 |
| `POST /roles/sync`                           | `{ pageId, title, url, bodyText, actor? }` (Confluence page, storage format converted to plain text by Forge)           | `{ roleId, requirementCount, rubricStatus }`, creates or updates the role; drafts a rubric when it has none                                 |
| `GET /roles/:pageId`                         |                                                                                                                         | `{ role: { title, url, requirements[], competencies[] }, teamContext: { count, updatedAt } }`                                               |
| `POST /roles/:pageId/team-context`           | `{ items: [{ kind: "issue"\|"page"\|"goal"\|"person"\|"team", title, url, excerpt }] }` (max 50, excerpt ≤ 1,500 chars) | `{ stored }`. Stored as role knowledge so prep and copilot questions cite the team's real work                                              |
| `GET /roles/:pageId/pipeline`                |                                                                                                                         | `{ candidates: [{ issueId, issueKey, name, stage, score: { value, coverage } \| null, prep: status, report: status }] }`                    |
| `POST /roles/:pageId/compare`                | `{ issueIds: [] }` (2–6)                                                                                                | `{ status, summary? : { text, differences[] }, grid: [...] }` (names no winner)                                                             |
| `POST /candidates/sync`                      | `{ issueId, issueKey, url, name, email?, rolePageId, statusName, cv?: { fileName, contentType, base64 } }`              | `{ applicationId, cvStatus }`, creates or updates candidate + application, uploads CV, queues CV analysis                                   |
| `GET /candidates/:issueId/brief`             |                                                                                                                         | see "Brief" below                                                                                                                           |
| `POST /candidates/:issueId/prepare`          |                                                                                                                         | `{ status }`, queues the interview plan                                                                                                     |
| `POST /candidates/:issueId/stage`            | `{ statusName }`                                                                                                        | `{ stage }`, maps a Jira status to the pipeline stage with the same or nearest name; a person moved the issue, the AI never does            |
| `POST /candidates/:issueId/interviews`       | `{ startsAt, durationMinutes, interviewerAccountId? }`                                                                  | `{ interviewId, desktopUrl }`                                                                                                               |
| `POST /candidates/:issueId/live`             | `{ interviewId? }` (reuse an interview that has no transcript yet)                                                      | `{ interviewId, desktopUrl }`; `desktopUrl` is a `ribby://` link carrying a one-time sign-in code for Ribby desktop                         |
| `GET /candidates/:issueId/live?interviewId=` |                                                                                                                         | `{ status: "none" \| "live" \| "failed" }`, or `{ status: "ended", sessionId, transcript, lines }` with "Interviewer:" / "Candidate:" lines |
| `GET /candidates/:issueId/report`            |                                                                                                                         | `{ status, approved, markdown, score }` for publishing to Confluence                                                                        |

### Brief

```json
{
  "candidate": { "name": "", "headline": "", "issueKey": "" },
  "role": { "title": "", "pageId": "", "url": "" },
  "stage": "",
  "cvAnalysis": {
    "status": "none|queued|running|ready|failed",
    "matches": [{ "requirement": "", "level": "met|partial|missing|unclear", "evidence": "" }],
    "claimsToVerify": [{ "claim": "", "why": "" }]
  },
  "plan": {
    "status": "none|queued|running|ready|failed",
    "items": [
      {
        "question": "",
        "reason": "",
        "competency": "",
        "sources": [{ "kind": "cv|requirement|team", "label": "", "url": "" }]
      }
    ]
  },
  "interviews": [{ "id": "", "startsAt": "", "status": "" }],
  "score": {
    "value": 0,
    "coverage": 0,
    "breakdown": [{ "competency": "", "weight": 0, "rating": 0, "assessed": true }]
  },
  "report": { "status": "none|draft|approved", "summary": "" },
  "links": { "ribby": "", "desktop": "", "practice": "" }
}
```

Rules from the product (unchanged): AI drafts, people decide; every AI item cites a source or
says "insufficient evidence"; "not assessed" is never a zero; the score is deterministic code.

## Implementation notes

Where the server (`apps/web/src/app/api/atlassian/v1`, `apps/web/src/server/atlassian`) differs
from or adds to the contract above:

- **Token.** Verified with `jose` against `https://forge.cdn.prod.atlassian-dev.net/.well-known/jwks.json`
  (RS256, `iss` = `forge/invocation-token`, `aud` and `app.id` = `ATLASSIAN_FORGE_APP_ID`, which may
  be the app ARI or its bare UUID). Claims read: `app.installationId`, `context.cloudId`,
  `context.siteUrl` (optional, https only) and `principal`. Without `ATLASSIAN_FORGE_APP_ID` every
  token is refused.
- **Calls without a user.** A token with no `principal` (Forge triggers) is accepted only by
  `POST /candidates/sync` and `POST /candidates/:issueId/stage`. It acts as the installation's
  "Ribby for Jira" user (created once, always `recruiter`, never owner) and each such call also
  writes an `atlassian.app_call` audit event. Before a person has opened Ribby on the site (no
  workspace yet) such calls get `409 CONFLICT`. Every other route answers `401` without a user.
  With the dev headers, leaving out `x-ribby-dev-account` makes an app call.
- **Roles.** The account whose call creates the workspace is `owner`; later accounts are
  `recruiter`. A membership an owner removed in Ribby stays removed (`403`).
- **`POST /candidates/sync`** never changes the pipeline stage (`statusName` is accepted and
  ignored); stage changes go through `POST /candidates/:issueId/stage` only. The role page must
  have been synced first (`404` otherwise). The same CV bytes are stored once. Body limit is about
  13.5 MB (a 10 MB CV in base64); Forge's own payload limits may be lower.
- **`POST /roles/sync`** `rubricStatus` is one of `published | draft | drafting | none` (`none`
  when AI is off or the drafter couldn't start). When the parser finds no requirement headings
  the role's existing requirements are kept and the drafter works from the page text.
- **`POST /roles/:pageId/compare`** accepts 2–5 work items, not 6: Ribby's comparison grid holds
  five. Every candidate needs a confirmed score (`400` otherwise). `summary` is
  `{ text, differences: [{ competency, text, missing[] }] }`; `grid` rows are
  `{ issueId, issueKey, name, score: { value, coverage }, ratings: [{ competency, weight, level, rating, assessed }] }`.
- **`POST /candidates/:issueId/prepare`** returns `{ status, target }`, `target` being
  `interview_plan` (the next scheduled interview) or `cv_analysis` (no interview yet).
- **`POST /candidates/:issueId/interviews`** uses the workspace's first round type and needs a
  rubric a person has published (`409 NO_PUBLISHED_RUBRIC`); `interviewerAccountId` must be an
  account that has used Ribby on this site (`404` otherwise).
- **Brief.** `score` is `null` when there is no confirmed score (never 0); breakdown lines that
  weren't assessed have `rating: null, assessed: false`. Rubric competencies cited by a plan item
  appear as `requirement` sources. `team` sources are the team-context items the question writer
  cited (see "Team context in prep"); items without one (written by people, or before the role
  had team context) get up to two full-text matches instead.
  `report.summary` is the latest report's summary; `report.status` is `approved` once any version
  was approved. `links.desktop` is `ribby://interview/<id>?workspace=<id>` for the interview to
  prepare for, else `ribby://open`.
- **Team context** is stored as one knowledge document per role (kind `other`, chunks indexed for
  full-text search, no embeddings). `teamContext.updatedAt` is `null` before the first upload.
- **Team context in prep.** The interview-prep question writer (prompt
  `interview.prep.questions` v3) reads the role's first 12 team-context items (500 characters
  each in the prompt, as untrusted data) and may cite one as a `team` source with a quote. Code
  keeps such a source only when the chunk belongs to that role's team-context document and the
  quote is found in its stored text; the stored quote is the exact stored wording. Team context
  never makes a question job-related on its own: every question still has a requirement or
  competency target, and a question citing only team context also cites its target. Key points
  and the CV coverage step don't read team context (coverage is about CV evidence only). Plan
  items store these as `kb_chunk` sources, which the web prep page and the desktop briefing show
  as "Team context".
- **Rubric on the role card.** `GET /roles/:pageId` also returns
  `rubric: { status, competencies: [{ name, weight, description }] }` for the latest rubric
  version: `drafting` while the AI drafter runs, `draft` when the latest version can be published,
  `published`, or `none`. `weight` is the competency's default weight.
- **`POST /roles/:pageId/rubric/publish`** publishes the latest draft with the web app's own
  service and rules (latest, unlocked, at least one competency; `roles.manage`). Calling it when
  the latest version is already published changes nothing; with no rubric at all it's `409`.
  Returns `{ rubric }` as above.
- **Review in Jira.** `GET /candidates/:issueId/assessment`,
  `POST /candidates/:issueId/assessment/ratings/:ratingId`,
  `POST /candidates/:issueId/assessment/ratings/accept-all` and
  `POST /candidates/:issueId/report/approve` act on the current assessment of the candidate's
  latest reported interview, through the web app's assessment services: the same reviewer checks
  (`assessments.review`; interviewers only for interviews they're assigned to), the same "a changed
  level needs a reason" rule, and the same freeze once approved. None accepts an app call.
  - `status` is `none | queued | running | failed | needs_review | approved`. `rating` is the
    level's points (25, 50, 75, 100) or `null` for not assessed; it is not a score. `level` is the
    level that counts. As in the web app (ADR-030) the AI's level counts straight away;
    `confirmed` is `true` once a person has confirmed or changed it. `reason` is the person's reason for a change, else the
    AI's rationale. `evidence[].source` is `transcript` or `cv`.
  - Rating body: `{}` confirms the proposal; `{ rating, reason }` changes it (`rating: null`
    means not assessed; other numbers are `400`). Opening is recorded with the confirmation.
  - Accept all keeps the web app's rule that every rating was opened first (FR-611). Its optional
    body `{ opened: [ratingId] }` lists the ratings the panel showed opened; they are recorded
    before accepting. Without it, unopened ratings give `409 RATINGS_NOT_OPENED`. It then confirms,
    as the acting person, every rating no person has acted on, at its proposed level (the web
    app's accept-all has nothing to fill since ADR-030, so this is where the sign-off is
    recorded).
  - Approve's optional body `{ revision }` refuses a report changed since the panel loaded it
    (`409`); without it the current revision is approved. As in the web app, approval doesn't wait
    for people to confirm each rating (ADR-030); approving freezes the review.
  - Hiring managers see nothing here until a report is approved, as in the web app.
  - Every success returns the assessment view again.
- **Web links.** Users created for Atlassian accounts have no Ribby password, and in production
  (`RIBBY_JIRA_ONLY=true`) the web app redirects to `/jira`, so `links.ribby` isn't shown in Jira.
  Every step above is done from Jira and Confluence.
- **Signing in Ribby desktop.** Two ways, both ending in the same desktop code exchange
  (`/api/v1/desktop/auth/exchange`, PKCE, single use, 60 s):
  - **Run it live** (`POST /candidates/:issueId/live`) mints the code for the person who clicked
    and puts it, with its verifier, in the `ribby://` link.
  - **Sign in with Atlassian** in the app: `/desktop/sign-in` redirects to
    `/desktop/atlassian/start`, which seals the app's PKCE challenge and state in a 10-minute
    HMAC cookie and sends the browser to Atlassian's consent screen (OAuth 2.0 3LO, `read:me`).
    `/desktop/atlassian/callback` exchanges the code on the server, reads `/me`, maps the account
    to the same Ribby user this bridge creates (`atlassian:<accountId>`), and returns the code
    through `ribby://auth`. An account that never opened Ribby in Jira is asked to do that first.
    The Atlassian token is used once and not stored.
