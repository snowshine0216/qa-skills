# Stage 1 planning readiness review

Date: 2026-09-22. Plan revision: 1. Baseline: `a9a7a72ee05e1e8a026d2962d01e27929b0fd1fb`. These reviews concern the implementation draft; no product implementation or stage acceptance is asserted.

Reviewed artifacts: `stage-1-plan.md`, `stage-1-contracts.md`, `stage-1-work-items.json`, shared `contracts.md` and approved overall `plan.md`. Overall design approval is from the user; Stage 1 draft approval remains pending.

## Structural check

```bash
node /Users/xuyin/.agents/skills/implementation-plan/scripts/check-readiness.mjs docs/plans/qa-browser-adaptive-execution/stage-1-work-items.json --root /Users/xuyin/.codex/worktrees/e05d/qa-skills
```

Result: `ready:true`, `issues:[]`, `semanticReviewRequired:true`, `reviewItems:[]`. The index contains exactly S1.1, S1.2 and S1.3. Proposed tests are explicitly proposed; structural success is not test success or implementation approval. G1 is retained as an unresolved research/workflow prerequisite, so structural readiness does not mean dispatch readiness.

## Current behavior and baseline verification

An independent source audit inspected S1.1/S1.2 runtime consumers and confirmed the managed worktree and primary checkout share HEAD. It compared 1,411 files under QBT scripts/shared lib plus package/config files before running existing tests in the primary checkout, where dependencies are installed.

Command, from `/Users/xuyin/Documents/Repository/qa-skills`:

```bash
node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/unit-commit/runStageMarkDispatched.test.mjs skills/qa-browser-test/scripts/test/unit-commit/markDispatchCorrelation.test.mjs skills/qa-browser-test/scripts/test/batch/dispatchBatch.test.mjs skills/qa-browser-test/scripts/test/coverage-contract/v3ExecutionRuntime.test.mjs skills/qa-browser-test/scripts/test/coverage-contract/v3ExecutionDispatchOrdering.test.mjs skills/qa-browser-test/scripts/test/pipeline/directVerbs.test.mjs
```

Result: **6 files, 114 tests passed**, 11.23 seconds. This establishes baseline behavior only. The changed implementation must later be tested in its own checkout.

Audit additions included CLI flag registration, generation/kind switches, auxiliary restart/output admission, usage collaborators, commit-lock claim forwarding, uncertain booked actor handling and the existing `advance-dispatch-pool` tick entry. Parent source inspection additionally found status-side reconciliation/writes and whole-detail rendering that would discard annotation state on refresh. The draft now owns and tests these seams.

## Independent cold implementer review

Reviewer: `/root/s1_cold_review`, independent of plan author and cross-stage reviewer. It traced the public protocol, lifecycle, version adapters, recovery, rollback and test discovery.

| ID | Items | Finding and source evidence | Authority | Disposition and resolution evidence |
|---|---|---|---|---|
| CI-1 | S1.1, S1.2 | `atomicUnitCommit.mjs` calls `commitFindingsPhase.mjs:syncSharedStore`, which invokes the 30-minute synchronous `findingsSyncRunner.mjs` under commit lock; pool advance can also hold the dispatch lock. Splitting auth/close alone cannot satisfy the active tick contract. | Approved runtime contract §2: short ordered locks and meaningful control cadence | Resolved in draft: explicit asynchronous post-commit sync intent queue, preserved canonical findings/metadata fencing, warning-only failures and restart/uncertain process handling. Plan's findings boundary; focused Lock and crash contract; exact owners and `findingsSyncIsolation.test.mjs` in S1.2 index. Verification suspends sync and proves checkpoint ingestion/refused matching booking before sync finishes. |
| G1 | All S1 | Current closure executable is CDT-bound; overall plan approval is not an approved QBT hook/packet. | Repository workflow owner/user | **open-material**. The draft proposes a scoped QBT workflow exception as one option; no exception granted. |

The reviewer found the remaining public command, generation, auxiliary container, version adapter, selective recovery, rollback and browser discovery contracts concrete enough for planning. Focused re-review confirmed CI-1 material-resolved at planning level: concrete ownership, asynchronous execution, identity fencing, restart semantics and public-path regression are now specified. Implementation remains pending.

## Independent cross-stage contract review

Reviewer: `/root/s1_cross_review`, independent of plan author and cold reviewer. It reconciled Stage 1 with S2/S3 and actual prompt consumers/test configuration.

| ID | Items | Finding and source evidence | Authority | Disposition and resolution evidence |
|---|---|---|---|---|
| S1-X1 | S1.1/S1.2; S3 boundary | Existing executor roles require scenario result/screenshot paths; reusing that role for auxiliary work while deferring all role changes to S3 gives conflicting instructions. `.codex/agents/qa-scenario-executor.toml:29,52` and mirrored `.claude`/`.github` roles. | Approved dedicated auxiliary container/result authority | Resolved in draft: minimal kind discriminator/output/screenshot selection moves into S1.1, all three role files owned, shared protocol contract test required. Comprehensive instruction/rollout work remains S3. See child integration step and auxiliary protocol section. |
| S1-X2 | S1.1; S2.1 handoff | `scenarioRunner.mjs:buildScenarioPrompt` calls argumentless `executionInstructionsBlock`; classic `executionRequests.mjs` and `v3DispatchEntries.mjs` need explicit active-policy/attempt option plumbing. | Pure builder/exact ownership contract | Resolved nonmaterial precision finding: all three callers owned by S1.1; policy/attempt data explicitly injected. S2 retains C1–C3 parity changes; no such behavior is pulled into S1. |
| G1 | All S1 | Required closure route is unresolved. | Repository workflow owner/user | **open-material**, same prerequisite as cold review. |

The reviewer found identity, recovery, budgets, S2 auxiliary extension and rollback consistent. Vitest excludes browser files; Playwright's existing `compatibility` project discovers the proposed dashboard browser test. Focused re-review confirmed S1-X1 and S1-X2 resolved at planning level. Its final nonmaterial suggestion is applied: A9 and the protocol test identities explicitly assert auxiliary/planned output and screenshot rules across all three runtime role files. The reviewer also confirmed findings-sync separation fits the approved short-lock contract.

## Final disposition

The draft is ready for user review with **G1 explicitly blocking implementation**. No reviewer or readiness checker can approve a workflow exception. The user's review should include the narrow S1 instruction/role additions and the findings-sync separation required to make the original Stage 1 runtime contract executable.

Mutable checker output and artifact digests: primary `output/qa-browser-test-enhancement/BCIN-9446/runs/20260922-stage-1/reports/planning/`. Handoff: `docs/handoffs/2026-09-22-qa-browser-adaptive-execution-plan.md`.
