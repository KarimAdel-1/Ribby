# Implementation Plan: Ribby for Jira, Confluence and Rovo (Forge app)

Each task ends with its verification step. Tests never call Forge LLMs or a live site: the model, Forge SQL and the queue are replaced through `useLlm`, `useDb` and `setScheduler`.

- [x] 1. App skeleton and manifest
  - [x] 1.1 Register the app, Node 24 runtime, Jira required and Confluence optional; scopes for Jira, Confluence, Teamwork Graph and app storage
  - [x] 1.2 One Custom UI resource (`ui/dist`) for every module; `ui/src/main.tsx` picks the screen from the module type
  - Status: done (16 Dec 2026). Deployed to a development site.
  - Verify: `forge lint`, `npm run typecheck`
  - _Requirements: 1.1, 9.5, 12.1_

- [x] 2. Forge SQL schema and migrations
  - [x] 2.1 Nine tables (`migrations.ts` v001–v009) with portable SQL: no foreign keys, no AUTO_INCREMENT, ISO dates as text
  - [x] 2.2 Install and upgrade trigger → `ribby-migrations` queue → `migrationRunner`; `ensureSchema()` at every entry point
  - [x] 2.3 `db.ts`: one `query`/`exec` interface and `upsert`, so tests run on a local SQL engine
  - Verify: `npm test` (`engine.test.ts`)
  - _Requirements: 1.2, 1.3_

- [x] 3. Get started and settings
  - [x] 3.1 Admin page: connect the site, choose the hiring project, Teamwork Graph query key (KVS)
  - [x] 3.2 Fictional demo scenario. Jira admins only, in a project they confirm holds fictional data: a Confluence role and design decision, a Jira work item, two fictional candidates with CVs and a sample transcript
  - _Requirements: 1.4, 1.5, 12.4_

- [x] 4. Roles from Confluence
  - [x] 4.1 **Use as Ribby role** content action and page picker in Jira (CQL search as the user)
  - [x] 4.2 `storageToText` and `parseRequirements`: requirements from headings and bullets in code; draft rubric; publish by a person
  - [x] 4.3 **Ribby role** macro: rubric, team context status, pipeline
  - Verify: `npm test` (`role.test.ts`, `text.test.ts`)
  - _Requirements: 2.1–2.5_

- [x] 5. Candidates from Jira
  - [x] 5.1 Add candidate (work item in the hiring project), role link as the `ribby-role` issue property
  - [x] 5.2 Issue created/updated trigger: sync on create, attachment, summary or description; follow status changes as stages
  - [x] 5.3 CV to text in Forge: PDF (unpdf), DOCX (fflate), TXT; a new CV clears the old analysis and plan
  - [x] 5.4 `ribby-score` issue property for JQL
  - Verify: `npm test` (`cv-text.test.ts`, `engine.test.ts`)
  - _Requirements: 3.1–3.6_

- [x] 6. Team context
  - [x] 6.1 Recent Jira work (60 days, up to 30), recent Confluence pages (up to 15), people on that work; as the user
  - [x] 6.2 Teamwork Graph: persisted Cypher query for the team assigned to a work item; connected, empty, unavailable or unconfigured
  - [x] 6.3 `orderTeamContext`: interleave the sources, cap at 50; readable-only filter before prep; context fingerprint on the plan
  - Verify: `npm test` (`team-context.test.ts`, `evidence.test.ts`)
  - _Requirements: 4.1–4.5_

- [x] 7. Interview preparation on Forge LLMs
  - [x] 7.1 `llm.ts`: Forge LLMs (`claude`), `askJson` with one repair retry, no candidate text in logs
  - [x] 7.2 `ribby-jobs` queue and `run-job` consumer (900 s); jobs end as done or failed
  - [x] 7.3 `runPrep`: CV against requirements with grounded quotes, up to four claims to verify, five to seven cited questions; uncited or protected-trait items dropped
  - Verify: `npm test` (`pipeline.test.ts` with a fake model: invented quotes are dropped, uncited questions are dropped, a failed job ends as failed)
  - _Requirements: 5.1–5.6_

- [x] 8. Interview step
  - [x] 8.1 Schedule; upload `.vtt`, `.srt`, `.docx` or `.txt`, or paste; read in the browser; confirm who the candidate is
  - [x] 8.2 Fictional sample transcript for demo candidates
  - Verify: `npm test` (`transcript.test.ts`)
  - _Requirements: 6.1, 6.2, 6.4_

- [x] 9. Review, score and report
  - [x] 9.1 `runAssessment`: candidate lines only, quoted and labelled passages, `proposeLevel` in code; never "below"
  - [x] 9.2 Confirm or change each rating with a reason; Accept all only for opened evidence; approve only when all are confirmed
  - [x] 9.3 Score with the spec 03 formula (`scoring.ts`, parity test with `packages/shared`); draft marker
  - [x] 9.4 Publish the approved report to Confluence under the role, idempotent by title
  - Verify: `npm test` (`scoring.test.ts`, `pipeline.test.ts`, `engine.test.ts`)
  - _Requirements: 7.1–7.6, 8.1–8.4_

- [x] 10. The Ribby app in Jira
  - [x] 10.1 Global page: dashboard, candidates, roles, interviews, reports, candidate detail with the five steps, comparison of 2–5 candidates
  - [x] 10.2 Issue panel: pick the role, or the summary with "Open in Ribby"
  - [x] 10.3 The web app's design, icons and layout down to phone width; mock bridge preview for work without a site
  - Verify: `cd ui && npx vite --mode preview --port 5181`; `tests/e2e/capture-forge.mjs` (the README screenshots)
  - _Requirements: 9.1–9.6_

- [x] 11. Rovo agent and MCP
  - [x] 11.1 **Ribby Hiring Copilot** prompt (`prompts/hiring-copilot.md`) with the rules people decide, cite, no ranking, no protected traits
  - [x] 11.2 Five actions on the shared use cases; default to the open work item; guidance on errors
  - [x] 11.3 `rovo:mcp` with the four read actions
  - _Requirements: 10.1–10.5_

- [x] 12. Live interview through Forge Remote
  - [x] 12.1 `remotes: ribby` with a FIT-signed `invokeRemote`; idempotent install, role and candidate sync, rubric publish, start or reuse interview; `ribby://` link signed in as the person who clicked (desktop side: commit "open a live interview from Jira already signed in")
  - [x] 12.2 `liveStatus`: poll while the panel is open; import the transcript once into the Review step
  - [x] 12.3 Friendly fallback to transcript upload when the service is unreachable
  - [ ] 12.4 Host the Ribby service at a stable HTTPS address for judging, and run a full live interview from Jira on it
  - _Requirements: 11.1–11.5_

- [x] 13. Team-question updates and follow-up questions
  - [x] 13.1 `runTeamQuestionProposal`: one question rewritten from the current team context, stored as `plan.proposal`; Apply marks the plan current again
  - [x] 13.2 `runFollowUp`: two or three cited questions for a competency the interview didn't assess, appended without duplicates; refused for an assessed one
  - [x] 13.3 Both are checked before queueing; a failed run leaves the plan ready; the citation check is shared (`citedItems`)
  - [x] 13.4 UI: **Propose an update** in the "Team context changed" notice; **Prepare follow-up questions** on a not-assessed rating
  - Verify: `npm test` (`pipeline.test.ts`: proposal stored without changing the plan, then applied; an uncited proposal is dropped; follow-ups keep only cited, lawful questions; follow-ups refused for an assessed competency)
  - _Requirements: 5.7–5.9_

- [x] 14. Rovo metadata and the skill file
  - [x] 14.1 `app.rovo` in the manifest (tag `ribby`, description, keywords)
  - [x] 14.2 `forge/skills/ribby-hiring/SKILL.md` for third-party agents using the MCP tools
  - Verify: `forge lint`
  - _Requirements: 10.6, 10.7_

- [ ] 15. Not planned on Forge: scanned CVs (OCR). Forge LLMs is text-only; the panel says the CV has no readable text

## Verification log

- 17 Dec 2026, `forge/`:
  - `npm test`: 9 files, 65 tests passed;
  - `npm run typecheck` (backend and UI): clean;
  - `forge lint` (Forge CLI 16.1.0 on Node 24.24): 0 errors, 0 warnings. One approval note: the next deploy is a major version upgrade over the current development deployment.
