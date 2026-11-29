# SPEC: New feature test — show work before it is approved (Stage column)

Status: implemented (owner chose option a, 2026-11-29: scorecard-only, no skill changes)

## Problem
A qa-test-plan plan still in owner review (BCFR-6864, BCIN-10748, 2026-11-28) is collected
(`plan-scenario` rows, status `active`) but the New feature test → By feature table shows it with
every cell "—" and sorts it to row ~41 of 84 (rows sort by counted units). It looks missing.
qa-test-run runs carry `runState` that the table never shows. A qa-test-explore run is invisible
until its `explore_run` record is written at the end of the run.

## Decisions
- D1 One entry per feature, updated in place: the existing stable row ids (plan folder, run folder,
  explore run folder) are revised by each collect, so a later stage replaces the earlier one.
- D2 Stage is display only. No metric unit changes: an unapproved plan stays out of Plan recall
  (already `planApproved && inApproved`), a run row is never a unit, an explore-run row is never a unit.
- D3 Cost while not closed: the plan cost cell (and AI time with no record) says "pending" (its `plan_round` record is written at the
  owner-review close); the run cost cell says "pending" while the run is running or paused with no record.
  No skill writes anything new (option b rejected: shared record schema change).
- D4 Default order: latest activity first (newest row date of the feature's plan, run, explore, author and
  task-metric rows), then units, then key. A header sort still wins.

## Behaviour
1. `GET /api/features` → each feature has `stage: { plan, run, explore }` and `lastActivity` (ISO day | null).
   - plan: the newest plan folder's `{ state, label, folder }`; state `approved` | `in-progress` | `abandoned`;
     label = the plan's raw status (`skeleton`, `in-review`, …). Any approved folder wins.
   - run: the newest run's `{ state, label, run }`; state `finished` | `in-progress` (running, paused) | `unknown`.
   - explore: the newest explore run's `{ state, label, run }`; state `triaged` | `in-progress`
     (running, awaiting triage) | `stopped` (stopped, invalid, incomplete).
2. New lane `explore-run` (skills source, receipt `qa-test-explore`): one row per
   `output/qa-test-explore/<key>/<runId>/` holding `summary.json` or a `receipts/` stamp. State:
   no summary and no ended stamp → running; no summary, stamp ended → incomplete; summary status `ok` →
   triaged when `triage.json` exists, else awaiting triage; `stopped` / `invalid` as is.
   Read-only, size-capped, no symlinks followed. A deleted folder's row retires with the family.
3. The By feature table gets a Stage column (chips: Plan skeleton, Run paused, Explore awaiting triage …)
   and a Last activity column; default order per D4.

## Out of scope
Skill changes to qa-test-plan / qa-test-run / qa-test-explore; provisional cost records; new metrics.

## Acceptance
- BCFR-6864 and BCIN-10748 show "Plan skeleton", Plan cost "pending", Last activity 2026-11-28, and sit
  at the top of the default order after a refresh.
- Plan recall, plan.approved and Spend values are unchanged by this change (same API numbers before/after).
- Unit tests (RED first) for the stage model, the explore reader, the API fields and the table HTML;
  Playwright desktop + mobile screenshots of the tab under `output/playwright/`.

## Verification (2026-11-29)
- RED → GREEN: featureStage (11), exploreRun (8), featureStageView (9), API stage tests (4); pinned lane / receipt / column lists updated.
- `npx vitest run skills/harness-scorecard lib/scorecard-ledger lib/tests`: 4519 passed, 1 skipped.
- Real data (preview copy of the primary ledger + skill outputs, skills-only collect): BCFR-6864 and BCIN-10748 are rows 1-2,
  "Plan · skeleton", Last activity 2026-11-28, Plan cost "pending"; New feature test metric values identical with and without
  the explore-run rows. Playwright desktop 1440×900 and mobile 390×844 (no page-wide horizontal scroll, 0 console errors):
  `output/playwright/nft-stage-desktop.png`, `output/playwright/nft-stage-mobile.png`.
