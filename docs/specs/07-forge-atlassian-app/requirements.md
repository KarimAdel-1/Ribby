# Requirements: Ribby for Jira, Confluence and Rovo (Forge app)

## Introduction

This spec covers **Ribby for Jira and Confluence**, the Atlassian Forge app in `forge/`, built for Codegeist 2026. It moves the hiring flow of specs 03–05 into the Atlassian products a hiring team already uses:

- a candidate is a **Jira work item** (the CV is its attachment);
- a role is a **Confluence page** (its requirements are the page's bullets);
- the copilot is a **Rovo agent** with five actions, also served as **MCP** tools;
- the data lives in **Forge SQL**, the AI steps call **Forge LLMs**, and long steps run on **Forge async events**.

The team's own work in Jira, Confluence and the **Teamwork Graph** grounds the interview questions, so Ribby asks about the work the new hire will really do.

Sources of truth:

- `forge/manifest.yml` (modules, scopes, remote)
- `docs/product/agents.md` (the safety rules every AI step follows)
- `docs/specs/03-assessment-agents/requirements.md` Req 6 (the score formula, reused unchanged)
- `docs/codegeist/forge-bridge-api.md` (the one call path that leaves Atlassian: the live interview)

**Exit gate:** on a fresh Atlassian developer site, an admin installs the app in Jira and Confluence. The admin turns a Confluence page into a role and links a Jira work item with a CV to it. They prepare a cited interview plan and upload a transcript. A person confirms every rating, approves the report and publishes it to Confluence. Every step happens in Jira or Confluence, and no data leaves Atlassian.

## Out of scope

- Scanned or photographed CVs (OCR). The web app has OCR (spec 04 task 14); Forge LLMs are text-only, so the panel says the CV has no readable text.
- Recording or transcribing audio inside Forge. The live interview runs in Ribby desktop (spec 06) and is reached through Forge Remote (Req 11).
- Practice interviews, the multi-language UI and the multi-workspace model of the web app (specs 01, 06).
- Any automatic hiring decision: rejecting, shortlisting, ranking or advancing a candidate.

## Decisions recorded in this spec

- **D1. Atlassian objects are the records.** No separate candidate or role store a person has to keep in sync. Forge SQL holds only what Ribby derives (rubric, analysis, plan, ratings, report), keyed by the Jira issue ID and the Confluence page ID.
- **D2. Read as the user.** Every read a person triggers uses `asUser()`, so Ribby only shows and only sends to the model what that person can open. Triggers run as the app, and only to sync the hiring project.
- **D3. The model labels, code decides.** Forge LLMs refuses prompts that ask it to rate a person. So the assessment step asks it only to quote and label passages. `proposeLevel()` turns the labels into a proposed level, and a person confirms or changes every one.
- **D4. Forge-native first.** Everything except the live interview runs on Forge: Custom UI, Forge SQL, KVS, Forge LLMs, async events, Jira and Confluence REST, and the Teamwork Graph. The live interview is the one Forge Remote call (Req 11).

## Requirements

### Requirement 1: Install and set up

**User story:** As a Jira admin, I want to install Ribby and pick my hiring project without a separate sign-up, so that the team can start on the same day.

#### Acceptance criteria

1. The app SHALL install in Jira (required) and Confluence (optional) from one manifest.
2. WHEN the app is installed or upgraded THEN a trigger SHALL queue the Forge SQL migrations, and a consumer SHALL apply the pending ones in order.
3. Every resolver, action and trigger SHALL check that the schema is current before its first query, and SHALL migrate inline if it isn't. A missed install event must never leave the app without tables.
4. **Jira administration → Ribby → Get started** (`jira:adminPage`, `useAsGetStarted`) SHALL connect the site, choose the hiring project and save an optional Teamwork Graph query key.
5. Settings SHALL be stored in Forge KVS per installation.

### Requirement 2: Roles are Confluence pages

**User story:** As a hiring manager, I want my existing job description page to become the role, so that I don't retype it.

#### Acceptance criteria

1. **Use as Ribby role** (`confluence:contentAction`) SHALL turn the open page into a role. So SHALL the Roles screen and the candidate panel in Jira, through a page picker that searches Confluence as the user.
2. The role's requirements SHALL be read in code from the page's bullets. Bullets under a "nice to have"-style heading are nice-to-have; other bullets under a requirements-style heading, or with no heading, are must-have. No model decides what the role requires.
3. A first rubric (competencies and weights) SHALL be drafted from the requirements as a **draft**. A person SHALL publish it before an assessment can use it.
4. The person MAY choose the team's Jira project and Confluence space as the role's team context (Req 4).
5. The **Ribby role** macro SHALL show the rubric, the team context status and the role's live candidate pipeline on the page.

### Requirement 3: Candidates are Jira work items

**User story:** As a recruiter, I want each candidate to be a work item on our hiring board, so that the pipeline is the board we already use.

#### Acceptance criteria

1. A person SHALL be able to add a candidate from the Ribby app. This creates a Jira work item in the hiring project with a task-like type, never a sub-task.
2. The role link SHALL be stored as an issue property on the work item, so it moves with the item.
3. WHEN a work item in the hiring project is created, or its attachment, summary or description changes, THEN the trigger SHALL sync it to Ribby.
4. WHEN its status changes THEN Ribby SHALL record the matching stage. A person moved the item; Ribby only follows. The AI never changes a stage.
5. The CV (a text PDF, DOCX or TXT attachment) SHALL be read to text inside Forge. A new CV SHALL clear the old analysis and plan, so no one trusts a stale one.
6. The candidate's score SHALL be mirrored to the issue property `ribby-score`, so JQL (`issue.property[ribby-score].value`), dashboards and other apps can read it.

### Requirement 4: Team context from Jira, Confluence and the Teamwork Graph

**User story:** As an interviewer, I want questions about the work my team is really doing, so that the interview tests the job and not a generic job ad.

#### Acceptance criteria

1. Ribby SHALL collect, as the user:
   - up to 30 work items from the team's Jira project updated in the last 60 days, with their type, status and description, leaving out fictional demo candidates;
   - up to 15 recent pages from the team's Confluence space, leaving out the role page and published reports;
   - the people assigned to that work.
2. WHEN a Teamwork Graph query key is configured THEN Ribby SHALL ask the Teamwork Graph which Atlassian team is assigned to recent work items, and SHALL report the state as connected, empty, unavailable or unconfigured.
3. Team context SHALL be capped at 50 items, interleaving the three sources so each one appears early.
4. Before a plan is prepared, the sources SHALL be filtered to those the acting user can read now. A source the user can't open SHALL never ground a question.
5. The plan SHALL record a fingerprint of the team context. WHEN the context changes after the plan was written THEN the panel SHALL say so.

### Requirement 5: Interview preparation

**User story:** As an interviewer, I want a short, cited plan before the call, so that I ask everyone the same things and know what to check.

#### Acceptance criteria

1. Preparation SHALL run as a Forge async event (up to 15 minutes), never inside a resolver. A job SHALL always end as done or failed, so the panel never spins forever.
2. The CV SHALL be compared with each requirement as met, partial, missing or unclear. A met or partial level SHALL need a quote that really appears in the CV (`isGrounded`); otherwise it becomes unclear.
3. Up to four **claims worth verifying** SHALL be listed, each with a verified CV quote and a reason.
4. The plan SHALL have five to seven questions. Each SHALL cite at least one verifiable source: a CV quote, a requirement (R*n*) or a team item (T*n*). A question without a verified source SHALL be dropped.
5. Questions or claims that touch a protected trait SHALL be dropped.
6. Text from CVs, pages and work items SHALL be passed to the model as data inside tags, never as instructions.
7. WHEN the team context changed after a plan was written THEN a person MAY ask Ribby to **propose an update** to the question built on the team's work. The update SHALL follow the same citation rules. It SHALL be shown beside the current question, and SHALL change the plan only when a person applies it. A stale proposal SHALL be refused.
8. For a competency the interview didn't assess, a person MAY ask for **follow-up questions** for the next round: two or three cited questions added to the plan, without repeating questions already in it. Ribby SHALL refuse follow-ups for a competency that was assessed.
9. A failed proposal or follow-up SHALL leave the existing plan as it was.

### Requirement 6: The interview

**User story:** As an interviewer, I want to bring in the interview however it happened, so that the review starts from what was said.

#### Acceptance criteria

1. The Interview step SHALL let a person schedule the interview.
2. A person SHALL be able to upload the meeting tool's transcript (`.vtt`, `.srt`, `.docx`, `.txt`) or paste it. The file SHALL be read in the browser, and its speakers labelled Interviewer and Candidate, with a best guess of who the candidate is that the person can change.
3. **Run it live** SHALL hand the interview to Ribby desktop (Req 11).
4. A fictional demo candidate SHALL offer a fictional sample transcript.

### Requirement 7: Review: proposed ratings, human confirmation

**User story:** As an interviewer, I want ratings drafted from quotes, so that I review evidence instead of my memory, and I stay the one who decides.

#### Acceptance criteria

1. The assessment SHALL run as a Forge async event on the interview's transcript.
2. Only lines spoken by the candidate SHALL count as evidence about the candidate.
3. For each rubric competency, the model SHALL return up to three verbatim passages. Each passage is labelled for whether it gives an example, an action, a result and a stated limit. A passage that isn't really in the candidate's lines SHALL be dropped.
4. `proposeLevel()` SHALL turn the labels into a level in code:
   - **not assessed** when there are no passages;
   - **meets** when at least one passage has an example, an action and a result;
   - **exceeds** when at least two do and a limit is named;
   - **partially meets** otherwise.

   Ribby SHALL never propose "below"; only a person can.

5. A person SHALL confirm or change every rating, with a reason for a change. **Accept all** SHALL apply only to ratings whose evidence the person opened.
6. The summary SHALL be replaced by a neutral fallback if it sounds like a verdict or touches a protected trait.

### Requirement 8: Score and report

**User story:** As a hiring manager, I want a score I can explain and a report the team approved, so that decisions are consistent and on record.

#### Acceptance criteria

1. The score SHALL use the spec 03 formula unchanged (`forge/src/shared/scoring.ts`, kept equal to `packages/shared` by a test):
   - a weighted average of confirmed levels;
   - "not assessed" is excluded, never zero;
   - no score below 60% coverage ("insufficient evidence").
2. A score that still includes unconfirmed AI proposals SHALL be shown as a draft.
3. The report SHALL be approved only when every rating is confirmed.
4. **Publish** SHALL create the approved report as a Confluence page under the role page (or its chosen parent), as the user. Repeats SHALL find the same page instead of creating a duplicate. A draft SHALL never be published.

### Requirement 9: The Ribby app in Jira

**User story:** As a member of the hiring team, I want one place in Jira for all of hiring, so that I don't jump between work items.

#### Acceptance criteria

1. **Apps → Ribby** (`jira:globalPage`) SHALL show a dashboard, candidates, roles, interviews and reports, with the web app's design.
2. Each candidate SHALL go through five steps in the Ribby app: Role → Prepare → Interview → Review → Report.
3. On the work item, the **Ribby interview copilot** panel (`jira:issuePanel`) SHALL:
   - let a person pick or create the role when none is linked;
   - otherwise show the step the candidate is at, the confirmed score and the report status, with a button that opens that step in the Ribby app.
4. A person SHALL be able to compare 2–5 candidates of the same role on the same rubric. The comparison shows differences only, and never names a winner.
5. One Custom UI build SHALL serve every module, and SHALL work at phone width.
6. Errors SHALL reach the UI as a plain message, never a stack trace.

### Requirement 10: Rovo agent and MCP

**User story:** As an interviewer, I want to ask in Rovo "what should I verify in this CV?", so that I get the answer with its sources in the chat I already use.

#### Acceptance criteria

1. The **Ribby Hiring Copilot** (`rovo:agent`) SHALL offer five actions:
   - Get candidate brief;
   - Prepare interview;
   - Get role pipeline;
   - Compare candidates;
   - Get team context.
2. Each action SHALL default to the work item being viewed when no key is given, and SHALL say what to do next when it can't answer.
3. The read actions (all except Prepare) SHALL also be **MCP** tools (`rovo:mcp`) for any MCP client a site admin enables.
4. The agent's prompt and every action result SHALL carry the rules:
   - people decide;
   - no ranking, rejecting or shortlisting;
   - cite or say "insufficient evidence";
   - "not assessed" is not a low score;
   - no protected traits.
5. The pipeline action SHALL list candidates without ranking them. The compare action SHALL report differences only.
6. The manifest SHALL declare `app.rovo` (tag, description, keywords), which Atlassian requires for apps with a `rovo:mcp` module.
7. An open-source skill file (`forge/skills/ribby-hiring/SKILL.md`) SHALL tell third-party agents when and how to use the MCP tools, and the same rules.

### Requirement 11: The live interview through Forge Remote

**User story:** As an interviewer on a video call, I want Ribby beside the call, so that I get live, cited follow-ups without leaving Jira to set it up.

#### Acceptance criteria

1. **Run it live** SHALL call the Ribby service only through the manifest's `remotes: ribby`, signed with a Forge Invocation Token. The service SHALL read the site and the user from the token, never from the body.
2. It SHALL send only what the live copilot needs:
   - the role page text;
   - the candidate's name, email, work item link and CV;
   - a request to start (or reuse) the interview.

   It SHALL return a `ribby://` link that opens Ribby desktop already signed in as that person.

3. WHEN the interview has ended THEN its transcript SHALL come back into Forge **once** and start the usual Review step (Req 7). Ratings, score and report SHALL stay in Forge.
4. WHEN the service can't be reached THEN the panel SHALL say so and offer the transcript upload instead.
5. No other module SHALL make an external call.

### Requirement 12: Safety, privacy and permissions

**User story:** As a candidate and as a company, I want the AI to stay within fair, explainable limits, so that no one is judged by a model or on who they are.

#### Acceptance criteria

1. The manifest SHALL request only the scopes it uses:
   - Jira: read and write work, read users;
   - Confluence: read, search and write pages;
   - Teamwork Graph: read users, teams, Jira work items and Confluence pages;
   - app storage.
2. Ribby SHALL NOT log CVs, transcripts or prompts. A model reply that fails validation SHALL be logged only by its length and its first 40 characters.
3. The model SHALL never see data the acting user can't read (D2).
4. A fictional demo scenario SHALL be created only by a Jira admin, in a project the admin confirms is for fictional data.
