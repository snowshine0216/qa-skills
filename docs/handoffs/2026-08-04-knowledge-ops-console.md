# Handoff — Knowledge Ops Console

## Goal

Replace the release-oriented knowledge dashboard with the accepted five-destination Knowledge Ops Console, following `docs/superpowers/plans/2026-08-04-knowledge-ops-console-implementation.md` and proving all 72 Playwright contract points.

## Stage status

- Plan: `docs/superpowers/plans/2026-08-04-knowledge-ops-console-implementation.md`
- Just closed: **Stage 2 — Repository inventory, system policy, focused details, and exact references** (PR #635, squash `bdbda352`).
- Just closed: **Stage 3 — Consolidated governance and reversible change requests** (PR #636, squash `cba9767e`).
- Just closed: **Stage 4 — Combined all-source Sync and item-level diagnosis** (PR #637, squash `51418ef3`).
- Just closed: **Stage 5 — Explicit evaluation suites, dossiers, and disabled drafts** (PR #638, squash `a34efbb2`).
- Closed: **Stage 6 — Arbitrary retrieval, required feedback, and unified Activity** (PR #639, squash `fa3ccbe5`).
- Closed: **Stage 7 — full cross-browser parity and release evidence** (PR #640).
- Integration branch: `main` (worktree kept at `/Users/xuyin/.codex/worktrees/2372/qa-skills`)

## Branch + PR

- Branch: `codex/knowledge-ops-design-source-s7`
- PR: https://github.com/xuyin_mstr/qa-skills/pull/640

## Environment & ports

- Dashboard: `http://127.0.0.1:4319/` for a normal launch; isolated tests use ephemeral localhost ports.
- Oracle and production fixtures are tracked beneath `tools/knowledge-dashboard/test/fixtures/knowledge-ops/` and create temporary mutable roots.
- Browser evidence belongs under `output/playwright/knowledge-ops/v1/` and stays untracked.
- No external network or credentials are required for the Stage 1 fixture journeys.

## Done (with evidence)

- [x] Design contract and interactive HTML oracle committed — evidence: design version `2026-08-04-v1` and PR #633.
- [x] Clean-clone deterministic harness and legacy evaluation isolation — evidence: 8 focused fixture/oracle tests and 17/17 legacy Playwright tests.
- [x] Terminal lease ordering and transient-release handling — evidence: 12 registry tests and 20/20 immediate sync-to-evaluation sequences.
- [x] Stage 0 release gate — evidence: 17,639 Vitest tests, 12 isolation suites, 151 Bats tests, and 13 cleanup assertions passed.
- [x] Desktop/mobile oracle evidence inspected — evidence: `output/playwright/knowledge-ops/v1/oracle/stage-0-inventory-{desktop,mobile}.png`.
- [x] Stage 1 shell/theme/Help contract — evidence: 29 state/theme tests and 14/14 MX-01/MX-04 Playwright executions.
- [x] Pixel parity and headed interaction acceptance — evidence: oracle thresholds pass; normal typing remains ordered; console errors/warnings are zero.
- [x] Stage 1 release gate — evidence: 17,643 Vitest tests, 12 isolation suites, 151 Bats tests, and 13 cleanup assertions passed for `0.16.13.0`.
- [x] Stage 2 inventory/reference contract — evidence: 30 unit tests and 36/36 MX-01/MX-05 Playwright executions.
- [x] Stage 2 release gate — evidence: 17,652 Vitest tests, 12 isolation suites, 151 Bats tests, and 13 cleanup assertions passed for `0.16.14.0`.
- [x] Stage 4 all-source Sync contract — evidence: 12 focused API tests, 12/12 browser executions, and all four repository gates passed for `0.16.16.0`.
- [x] Stage 5 Evaluation contract — evidence: 26 focused catalog/API tests, 16 browser executions, and all four repository gates passed for `0.16.17.0`.
- [x] Stage 6 Retrieval/Activity contract — evidence: 18 focused logic/API tests, 16 browser executions, and all four repository gates passed for `0.16.18.0`.
- [x] Stage 7 parity contract — evidence: 648/648 matrix executions, 20/20 accessibility states, zero retries, and verified manifests for `0.16.19.0`.

## Remaining (ordered)

- [x] Ship and merge the final Stage 7 PR.

## Deviations

- The approved plan originally named an intermediate integration branch. The user explicitly directed every completed stage to ship through a PR and merge to `main`, so Stage 0 and all later stages use `main` as the integration target.
- Stage 0 added deterministic generation of a 33-case legacy evaluation run because the existing browser suite depended on ignored operator output; this is within the clean-clone milestone and removed the final plan gap.

## Awaiting human confirmation

- none

## Gotchas & landmines

- The committed HTML is the visual/interaction oracle and must not be copied into production or changed without the design-version drift procedure.
- Do not let Playwright mutate the operator's canonical `output/`; use `createKnowledgeOpsFixture()` and temporary `stateRoot` values.
- A terminal sync/evaluation event must remain later than successful shared-lease release; tests intentionally pin this ordering.
- `main` is checked out in `/Users/xuyin/Documents/Repository/qa-skills`, so server-side PR merge commands should run outside the linked worktree if `gh` tries to check out `main` locally.

## Next command to run

```bash
git fetch origin main && git log -1 --oneline origin/main
```
