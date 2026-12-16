# Screenshots and diagrams

Every image here shows Ribby as it is now (16 Dec 2026), on synthetic seed data: the Northwind workspace from `pnpm db:seed` for the web app and the desktop app, and the mock bridge (`forge/ui/dev/mock-bridge.ts`) for the Jira app. Nothing shows a real candidate.

To make them again, run each script from `tests/` with the dev stack running (`pnpm dev:e2e:fake`, AI on the fake provider):

| Script                                                                                             | Makes                                                                                               |
| -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `node e2e/capture-readme.mjs <dir>`                                                                | `landing-dashboard`, `app-dashboard`, `app-report-review`, `app-candidate`, phone views             |
| `node e2e/capture-app.mjs <dir>` / `capture-phone.mjs`                                             | the signed-in screens at 1440 px and 390 px (spec 04 and 05 images)                                 |
| `node e2e/capture-practice.mjs`, `capture-session.mjs`, `capture-settings.mjs`, `capture-live.mjs` | spec 06 web images                                                                                  |
| `node e2e/capture-forge.mjs <dir>`                                                                 | the Jira and Confluence images, from the Forge UI preview (`npx vite --mode preview` in `forge/ui`) |
| `node e2e/capture-diagrams.mjs ../docs/media`                                                      | the three diagrams, from `docs/media/diagrams/*.html`                                               |
| `node e2e/capture-evidence.mjs <out.png> <title> <files…>`                                         | a rendering of repository files (the eval images)                                                   |
| `apps/desktop`: `npx playwright test -c playwright.config.ts capture smoke` with `SHOTS_DIR`       | the desktop app images                                                                              |

## Diagrams

| File                 | What it shows                                                                                                                         |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `architecture.png`   | Where each part runs: Jira, Confluence and Rovo; Ribby on Forge (Custom UI, functions, LLMs, SQL); the optional live interview        |
| `hiring-flow.png`    | The five steps of a hire (Role, Prepare, Interview, Review, Report), where each happens, and what AI drafts versus what people decide |
| `live-interview.png` | The live interview step by step, from "Run it live" in Jira to the transcript back on the Review step                                 |

## Jira and Confluence (Forge app)

| File                                                   | What it shows                                                                  |
| ------------------------------------------------------ | ------------------------------------------------------------------------------ |
| `jira-dashboard.png`                                   | The Ribby global page in Jira: pipeline, schedule, items waiting for a person  |
| `jira-candidates.png`                                  | Candidates (each one a Jira work item) with stage and score                    |
| `jira-candidate.png`                                   | One candidate: the five-step flow, CV against requirements, the interview plan |
| `jira-interviews.png`                                  | Interviews, with the live and transcript-upload paths                          |
| `jira-roles.png`                                       | Roles and their rubrics                                                        |
| `jira-reports.png`                                     | Reports drafted from interviews, approved by people                            |
| `jira-issue-panel.png`                                 | The Ribby panel on a candidate's work item                                     |
| `jira-phone-dashboard.png`, `jira-phone-candidate.png` | The Jira app at phone width                                                    |
| `confluence-role-card.png`                             | The Ribby role macro on a Confluence page                                      |

## Web app

| File                                                                               | What it shows                                                                              |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `landing-dashboard.png`                                                            | The public site's hero with the product preview                                            |
| `app-dashboard.png`                                                                | The signed-in dashboard at 1440 px                                                         |
| `app-report-review.png`                                                            | Reports: drafts and approved reports with their confirmed scores                           |
| `app-candidate.png`                                                                | A candidate profile: stage track, CV against the role's requirements                       |
| `app-phone.png`                                                                    | Dashboard, candidates and Ask Ribby at 390 px                                              |
| `spec-04-rubric-draft-with-ai.png`                                                 | A role's rubric tab with "Draft with AI"                                                   |
| `spec-04-candidate-profile-review.png`                                             | The candidate profile at 1440 px with the CV panel                                         |
| `spec-04-candidate-profile-phone.png`                                              | The same profile at 390 px                                                                 |
| `spec-05-prep-page.png`                                                            | The interview prep page: plan, CV coverage, claims to verify, questions with their sources |
| `spec-05-schedule-dialog.png`                                                      | "Schedule interview": round, duration, date in the viewer's time zone, interviewers        |
| `spec-05-prep-page-phone.png`                                                      | The prep page's questions at 390 px                                                        |
| `spec-06-practice-desktop-setup.png`                                               | Practice interview setup: role, simulated candidate, weak spots                            |
| `spec-06-practice-desktop-live.png`                                                | A typed practice: the candidate's answers, cited suggestions, coverage                     |
| `spec-06-practice-desktop-ended.png`                                               | The practice review after End                                                              |
| `spec-06-practice-phone-live.png`, `spec-06-practice-phone-suggestions.png`        | The practice at 390 px; a clash with the CV flagged neutrally                              |
| `spec-06-settings-recording-desktop.png`                                           | Settings → Recording & consent with the "transcribed, not recorded" wording                |
| `spec-06-interview-copy-notice-desktop.png`                                        | The interview page with "Copy notice line"                                                 |
| `spec-06-interview-session-desktop.png`                                            | The interview page after a session: record, consent, transcript with flags and notes       |
| `spec-06-board-review-phone.png`                                                   | The Interviews board at 390 px with the finished session under Awaiting review             |
| `spec-06-preview-desktop-live-1280.png`, `spec-06-preview-desktop-compact-420.png` | The live window preview, full and compact                                                  |

## Desktop app (Electron)

| File                               | What it shows                                                                    |
| ---------------------------------- | -------------------------------------------------------------------------------- |
| `spec-06-desktop-sign-in.png`      | Before sign-in: the system browser signs in, the app never sees the password     |
| `spec-06-desktop-today.png`        | Today's interviews                                                               |
| `spec-06-desktop-briefing.png`     | The briefing: plan questions with sources and key points, must-haves, the notice |
| `spec-06-desktop-setup.png`        | Setup: mode, audio check, consent script                                         |
| `spec-06-desktop-live-fixture.png` | The live view: transcript, suggestions, coverage                                 |
| `spec-06-desktop-compact.png`      | Compact mode (420 px, always on top)                                             |
| `spec-06-desktop-end-sync.png`     | End & sync: the upload confirmed and the local copy deleted                      |

## Evidence

| File                       | What it shows                                                      |
| -------------------------- | ------------------------------------------------------------------ |
| `eval-report-fixtures.png` | `pnpm eval --fixtures`: every suite against its committed baseline |
| `eval-baselines.png`       | The committed fixtures and live baselines of the safety classifier |
