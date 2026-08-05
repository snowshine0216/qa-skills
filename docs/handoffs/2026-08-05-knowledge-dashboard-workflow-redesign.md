# Knowledge Dashboard Workflow Redesign Handoff

## Goal

Implement the approved five-stage workflow redesign in
`docs/superpowers/specs/2026-08-05-knowledge-inventory-dashboard-workflow-redesign.md`
using
`docs/superpowers/plans/2026-08-05-knowledge-inventory-dashboard-workflow-redesign.md`.
Each stage is delivered in a separate pull request to `main`, with automated,
interaction, and curated visual evidence preserved before merge.

## Stage status

- Baseline documentation PR: #643, merged to `main` as
  `ec4866928a65b1a4bc15b3a3b87ebbf332f3f33d`.
- Current stage: Stage 1 — Inventory draft and feedback workflow.
- Current branch: `codex/knowledge-dashboard-inventory-s1`.
- Stage 1 base SHA: `ec4866928a65b1a4bc15b3a3b87ebbf332f3f33d`.
- Next stages: Stage 2 evaluation domain; Stage 3 replay and promotion;
  Stage 4 Golden Plans; Stage 5 guarded apply and release verification.
- Integration branch: `main`, by explicit user instruction.
- Worktree retained at `/Users/xuyin/.codex/worktrees/9e4c/qa-skills`.

## Environment and durable paths

- Runtime: Node.js 25.8.1; repository minimum is Node.js 22.
- Dependencies are installed in the retained worktree.
- Dashboard URL: `http://127.0.0.1:4319/`.
- Mutable dashboard workflow state remains under the configured state root.
- Working Playwright evidence:
  `output/playwright/knowledge-dashboard-workflow/stage-<N>/`.
- Curated tracked evidence:
  `docs/stage-evidence/knowledge-dashboard-workflow-s<N>/`.
- SDD recovery ledger:
  `.superpowers/sdd/2026-08-05-knowledge-inventory-dashboard-workflow-redesign/progress.md`.

## Completed

- The specification and implementation plan were reviewed, committed, pushed,
  and merged through PR #643.
- Baseline full repository verification passed at the Stage 1 base: 1,517 test
  files passed with 1 skipped; 17,854 tests passed with 12 skipped; 12
  isolation suites, 151 Bats checks, and 13 cleanup checks passed.
- Stage 1 Task 0 initialized this handoff before the first red test.
- Stage 1 Task 4 review round 4 now commits async success against post-await
  state, clears artifact/support-owned errors when retries start, and preserves
  newer modal and legacy-preview feedback intent when an older request settles.
- Stage 1 Task 4 review round 5 removes the reproduced 390×844 artifact-dialog
  overflow: long proposal IDs wrap, all three tabs remain visible, and the
  Review & feedback control is reachable without horizontal scrolling.

## Remaining Stage 1 tasks

1. Share the proposal publication resolver and prove byte parity.
2. Display `draft` and make feedback eligibility explicit for every status.
3. Add exact proposal preview plus idempotent universal feedback APIs.
4. Replace the artifact modal workflow and remove Summary.
5. Capture, inspect, curate, and checksum browser evidence.
6. Run the Stage 1 blocking gate, review the whole branch, ship the PR, merge
   it, and attach post-merge smoke evidence to the PR.

## Deviations and decisions

- The generic stage template's integration-branch topology is superseded by the
  user's direct-to-`main` delivery instruction.
- No implementation deviation is currently recorded.

## Awaiting human input

None. The user approved the mockups, the promotion path, staged PRs, direct
merge to `main`, and continuous execution without intermediate stops.

## Gotchas

- Local branch `main` is checked out in another worktree. Base new stage
  branches on `origin/main`; a successful GitHub merge may still be followed by
  a local cleanup error from `gh`.
- Browser contract `.mjs` files run with Vitest; real `.browser.test.mjs` specs
  run with Playwright.
- `output/` is ignored. Curated screenshots and their manifest must be copied
  under `docs/stage-evidence/` before the stage commit.
- Candidate fallback is allowed only for `ENOENT` and `ENOTDIR`; confinement and
  non-missing read errors must fail closed.

## Command ledger

| Stage/task | Phase | Command | Result |
|---|---|---|---|
| Baseline | verify | `npm test` | PASS — 17,854 tests passed, 12 skipped; all auxiliary gates passed |
| Stage 1 Task 4 review round 4 | red | `npx vitest run tools/knowledge-dashboard/test/operationControllers.test.mjs tools/knowledge-dashboard/test/artifactModalController.test.mjs` | EXPECTED FAIL — 5 new race/lifecycle tests failed; 11 passed |
| Stage 1 Task 4 review round 4 | green | `npx vitest run tools/knowledge-dashboard/test/operationControllers.test.mjs tools/knowledge-dashboard/test/artifactModalController.test.mjs` | PASS — 2 files, 16 tests |
| Stage 1 Task 4 review round 4 | browser target | `npx playwright test tools/knowledge-dashboard/test/browser/dashboard.browser.test.mjs --grep 'artifact feedback keeps a newer edit\|older retrieval completion' --workers=1` | PASS — 2 tests |
| Stage 1 Task 4 review round 4 | browser matrix | `npx playwright test tools/knowledge-dashboard/test/browser/dashboard.browser.test.mjs tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs tools/knowledge-dashboard/test/browser/finalReview.browser.test.mjs --workers=1` | PASS — 702 tests, zero retries |
| Stage 1 Task 4 review round 4 | full verify | `npm test` | PASS — 1,523 Vitest files and 17,989 tests; 12 isolation suites; 153 Bats checks; 13 cleanup checks |
| Stage 1 Task 4 review round 5 | red | `npx playwright test tools/knowledge-dashboard/test/browser/dashboard.browser.test.mjs --grep 'narrow long proposal' --workers=1` | EXPECTED FAIL — document fit, but dialog/title/tablist/last-tab geometry overflowed |
| Stage 1 Task 4 review round 5 | green | `npx playwright test tools/knowledge-dashboard/test/browser/dashboard.browser.test.mjs --grep 'narrow long proposal' --workers=1` | PASS — 1 test |
| Stage 1 Task 4 review round 5 | visual/interaction | Playwright CLI headed, 390×844, light theme, exact `proposal:2dad…c9e2` | PASS — title wrapped to three lines; all tabs visible; Review & feedback opened; inspected `output/playwright/knowledge-dashboard-workflow/round-5/` screenshots |
| Stage 1 Task 4 review round 5 | browser matrix | `npx playwright test tools/knowledge-dashboard/test/browser/dashboard.browser.test.mjs tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs tools/knowledge-dashboard/test/browser/finalReview.browser.test.mjs --workers=1` | PASS — 703 tests, zero retries |
| Stage 1 Task 4 review round 5 | full verify | `npm test` | PASS — 1,523 Vitest files and 17,989 tests; 12 isolation suites; 153 Bats checks; 13 cleanup checks |

## Next command

Generate the Stage 1 Task 1 SDD brief and dispatch its test-first implementer.
