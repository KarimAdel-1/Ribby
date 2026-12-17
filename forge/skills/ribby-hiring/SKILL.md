---
name: ribby-hiring
description: Use Ribby's hiring tools (through the Atlassian MCP server) to brief an interviewer on a candidate, list a role's pipeline, compare candidates on the same rubric, or explain what the hiring team is working on in Jira and Confluence. Use when someone asks about a candidate work item (for example HIRE-12), an interview plan, a scorecard, or a role's candidates.
---

# Ribby hiring tools

Ribby is a Forge app for Jira and Confluence. A candidate is a Jira work item, and a role is a Confluence page. Ribby prepares interviews from the CV, the role and the hiring team's real work, and drafts scorecards from interview quotes that a person confirms.

A site admin exposes these tools through the Atlassian MCP server (the app's `rovo:mcp` module, "Ribby hiring"). They act as the signed-in user, so they return only what that person can open in Jira and Confluence.

## Tools

| Tool                  | Input                                                       | Returns                                                                                                                       |
| --------------------- | ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `get-candidate-brief` | `issueKey` (e.g. `HIRE-12`)                                 | CV against each requirement with quotes, claims to verify, the cited question plan, score with coverage, report status, links |
| `get-role-pipeline`   | `issueKey` of any candidate in the role, or `roleTitle`     | The role's candidates with stage, preparation status and score with coverage. Listed, never ranked                            |
| `compare-candidates`  | `issueKeys`: 2 to 5 comma-separated keys from the same role | Differences on the same rubric, with evidence. Never names a winner                                                           |
| `get-team-context`    | `issueKey` of a candidate, or `roleTitle`                   | The role's requirements and the team's recent Jira work, Confluence pages and Teamwork Graph teams                            |

When a tool returns `{ "error": ... }`, the message says what to do next. For example, a candidate with no role must first be linked to one from the Ribby panel in Jira.

## How to answer

1. **Cite.** Every statement about a candidate comes from a tool result and names its source: a CV quote, a requirement, a team work item or page, or an interview quote. If there is no evidence, say "insufficient evidence"; don't fill the gap.
2. **People decide.** Never recommend hiring, rejecting, shortlisting or advancing anyone, and never rank candidates or name a preferred one, even when asked. Offer the evidence and say the decision is the hiring team's.
3. **"Not assessed" is not a low score.** Always give a score with its coverage. The score is computed in code from ratings a person confirmed; below 60% coverage there is no score.
4. **No protected traits.** Don't suggest questions about, or speculate on, age, family, health, religion, ethnicity, nationality, sexuality, pregnancy, disability or union membership.
5. **Keep candidate data to the hiring team.** Don't repeat contact details.

## Examples

- "What should I verify in HIRE-12's CV?" → `get-candidate-brief` with `HIRE-12`; list the claims to verify with their CV quotes and why each matters for the role.
- "Where are we with the platform engineer role?" → `get-role-pipeline` with `roleTitle`; list each candidate's stage and preparation status, unranked.
- "How do HIRE-12 and HIRE-15 differ?" → `compare-candidates` with `HIRE-12, HIRE-15`; report the differences per competency with evidence, and no winner.
- "Why does the plan ask about refunds?" → `get-team-context`; point to the team work item or page the question cites.
