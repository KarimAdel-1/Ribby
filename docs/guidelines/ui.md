---
inclusion: fileMatch
fileMatchPattern: "apps/web/src/**/*.tsx"
---

# Web UI: the screens already exist, wire them up

The product UI under `/app/<workspace>` was designed and built **before** the backend, from the references in `designs/` (TalentsPro layout for 1–4 and the webp, Sakrome candidate profile for 5–6). Every screen now loads real workspace data; when a spec adds data, **connect the existing screens to it; don't redesign or rebuild them.**

## Where things are

| Screen            | Route (`apps/web/src/app/app/[workspace]/…`) | Main components (`components/app/…`)                                      |
| ----------------- | -------------------------------------------- | ------------------------------------------------------------------------- |
| Dashboard         | `page.tsx`                                   | `ask-copilot`, `widgets` (Schedule, PipelineMix, GaugeCard)               |
| Candidates        | `candidates/page.tsx`                        | `candidates-table` (tabs, search, drawer)                                 |
| Candidate profile | `candidates/[candidateId]/page.tsx`          | `stage-stepper`, `score-ring`                                             |
| Roles             | `roles/page.tsx`                             | `roles-grid`                                                              |
| Interviews        | `interviews/page.tsx`                        | `interview-board`, `widgets` (DesktopAppCard)                             |
| Reports           | `reports/page.tsx`                           | `reports-list`                                                            |
| Report review     | `reports/[reportId]/page.tsx`                | `report-review` (answer verdicts, ratings, live confirmed score, approve) |
| Ask Copilot       | `assistant/page.tsx`                         | `assistant` (answers from the workspace's data, ADR-034)                  |
| Settings          | `settings/**`                                | real data already (members, audit log)                                    |

Shared building blocks live in `components/app/kit.tsx` (`Panel`, `PanelHeader`, `RoundButton`, `BigStat`, `PageIntro`, `Columns`, `Pill`, `ScoreChip`, `StageChip`, …). Reuse them.

## Screen data

- Screens load their data in server components and pass plain view objects to client components. The view types live in `apps/web/src/lib/views/` (`roles`, `candidates`, `interviews`, `profile`, `assessments`, `score`).
- The score shown is `computeScore` (spec 03): the AI's ratings count straight away and a person can change any of them (ADR-030); `not_assessed` is excluded; coverage under the threshold shows "Insufficient evidence", never a low number.

## Visual rules (product owner's standing decisions)

- Brand: **Ribby**. Mark = the blue frog (`#1868db`, white eyes; SVG masters and the hopping loader in `docs/brand/`), via `components/logo.tsx` (`@/assets/ribby-mark-128.png`, a 128 px copy of the transparent master `ribby-mark.png`; images aren't optimized at runtime, so pre-size any new image, ADR-021). The wordmark is live text for now; don't use the raster wordmark.
- Frosted white panels (`rounded-[24px] border-white/90 bg-white/70 backdrop-blur-xl`) on the flat `canvas`; **no shadows**, no page frame, no background glow behind the app or its top bar.
- One palette with the public site: ink primary buttons, `accent` (violet) for highlights. No orange accent.
- Gradients are rare: the aurora (`bg-aurora`, yellow → pink → violet) is only for the Copilot mark/surfaces (Ask Copilot, assistant) and the soft section backgrounds behind marketing mockups. Progress bars, gauges, score bars, step and timeline lines are **solid ink**. No gradient borders, glows or gradient fills inside cards.
- Marketing mockups (`components/landing/dashboard-preview.tsx`, `components/marketing/animated/*`, `landing/copilot-story.tsx`, `landing/team-cards.tsx`, `marketing/product-visuals.tsx`) mirror the real /app UI. Build them from `components/marketing/animated/app-mock.tsx`, which re-exports the app's own `Pill`, `ScoreRing` and `Avatar` and adds `MockPanel`, `LevelPicker` and `MockButton`. When a screen changes, update its mockup.
- Animations are always on (`MotionConfig reducedMotion="never"`); use Motion (`motion/react`) in the product UI. GSAP + Lenis are for the public site only.
- No step numbering in UI copy. No "illustrative data" disclaimers.
- Overlays (drawers, modals) inside frosted panels must render through `createPortal(…, document.body)`: `backdrop-filter` makes the panel the containing block for `position: fixed`.
- Grid children that can overflow need `grid-cols-[minmax(0,1fr)]` / `min-w-0`.
- Phones (< 768 px): navigation is the bottom `MobileTabBar` (Copilot centred; Roles lives in the account menu). In `<Columns>`, lift the important rail items under the intro with `<Priority rank>` and hide redundant ones with `desktopOnly`. Wide tables become card lists; primary actions on long pages are pinned above the tab bar (see `report-review`). Inputs use 16 px text on phones (no iOS zoom).
- Check every screen at 1440 px and 390 px (`tests/e2e/capture-phone.mjs` shows the real phone viewport): `node tests/e2e/capture-app.mjs <outDir> [baseUrl] [width]` (signs in as the seed owner).
