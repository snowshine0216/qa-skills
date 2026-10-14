# Stage 2 FI2 regression test ownership amendment

Status: **proposed; not approved**. Date: 2026-09-24. This adds exactly four existing test/fixture files to the FI2 writable scope in the approved final integration amendment. It does not change that amendment, its ownership index, any production owner, or the original Stage 2 approval hashes.

## Context

The FI2 budget implementer ran adjacent regression tests after named RED/GREEN. `actionBudgetAuthority.test.mjs` has two cases that call production `reserveActionBudget` with caller `plannedUsage`/`clock` and only a minimal `run.json`. The approved FI2 contract requires production reservation to ignore those injected values and read committed measured planned authority. `atomicUnitCommit.test.mjs` has one same-generation recovery case that prewrites a digestless `scenario_end`; the approved FI2 contract requires an exact digest-bearing terminal event before a new planned active receipt, and fails closed on a conflicting digestless same-key event. The FI2 publication implementer then ran strict-publication adjacency: one `charterDispatchPrompt.test.mjs` case publishes a v2 charter without an operator lease, and the shared `fixtures/charterTerminalLifecycleFixture.mjs` does the same for one lifecycle, three terminal-replay, five termination and seventeen termination-settlement cases. All 26 failures were `EXPLORATION_LEASE_ASSIGNMENT_REQUIRED`. These four existing paths are outside the exact approved FI2 writable index. `actionBudget.test.mjs`, `charterLifecycle.test.mjs` and `charterCheckpoint.test.mjs` are already owned by original/approved S2.2 scope and need no new path.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Budget fixture | Create a committed opt-in policy/manifest and exact planned result/event/receipt source; pass intentionally conflicting caller usage and clock | Keep a caller-injected usage shortcut | Low: test setup only; shortcut would mask the approved production boundary |
| Digestless event recovery | Change the legacy same-key test to assert fail-closed with no new planned receipt; add exact digest-bearing crash-repair case in the approved new `plannedActiveReceipt.test.mjs` | Reallow digestless new receipt publication | Low: one expectation; alternative breaks FI2 authority |
| Charter fixture | Issue an operator lease receipt from exact committed bindings/evidence and pass its digest into each affected publication fixture | Restore a caller-lease publisher bypass | Low: fixture setup; alternative breaks FI2 publication authority |
| Ownership | Permit edits to the four exact test/fixture paths below only | Treat audit inventory as writable | None for runtime, high for G1 auditability |

## Assumptions and open questions

- The production behavior in the approved final integration amendment remains authoritative. No open behavior decision is introduced.
- Fixture setup stays isolated to temporary run directories and does not mutate primary benchmark evidence or foreign QPO paths.

## Out of scope

Production code, other tests, baseline changes, planned verdicts, Stage 3, evidence acceptance, shipping and integration.

## Numbered work item

1. **FI2-T — migrate adjacent regression expectations** (R3/R4/R5). Exact newly writable paths: `skills/qa-browser-test/scripts/test/exploration/actionBudgetAuthority.test.mjs`, `skills/qa-browser-test/scripts/test/unit-commit/atomicUnitCommit.test.mjs`, `skills/qa-browser-test/scripts/test/exploration/charterDispatchPrompt.test.mjs`, and `skills/qa-browser-test/scripts/test/exploration/fixtures/charterTerminalLifecycleFixture.mjs`. RED: run the listed suites on current FI2 implementation and record the two reservation-fixture failures, one digestless-event expectation failure and 26 `EXPLORATION_LEASE_ASSIGNMENT_REQUIRED` fixture failures with nonzero discovered test counts. GREEN: rewrite all three budget run fixtures (first, void, blocked) with committed measured authority, while passing caller `plannedUsage` deliberately different from the measured 3,600 seconds and `clock:()=>0`; assert `planned_active_seconds` equals the durable receipt and `reserved_at` is current host time, not epoch. Change the digestless same-key test to expect rejection/no new receipt, and add any positive exact digest-bearing recovery assertion to the already approved `plannedActiveReceipt.test.mjs`. In the two charter fixture paths, create a confined operator evidence file and committed prerequisite scope with `fixture_id` and account lease requirement, issue `assignExplorationLease`, then build the **local** proposal scope and `fixture_lease` from that assignment's exact `lease_id`, fixture ID, account and reset epoch before publication; replace the static fixture `lease-9` for these two local proposals only. Pass `leaseAssignmentDigest` into publication and assert the v2 frozen auxiliary body carries it. Keep no new planned unit/check/credit. Run all listed suites to exit 0. Depends on FI2 budget, lease and publication code; rollback reverts only these four test/fixture edits if FI2 is rolled back.

## Verification

| ID | Literal command | Pass condition |
|---|---|---|
| FI2-T-A1 | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/exploration/actionBudgetAuthority.test.mjs skills/qa-browser-test/scripts/test/unit-commit/atomicUnitCommit.test.mjs skills/qa-browser-test/scripts/test/unit-commit/plannedActiveReceipt.test.mjs skills/qa-browser-test/scripts/test/exploration/charterDispatchPrompt.test.mjs skills/qa-browser-test/scripts/test/exploration/charterLifecycle.test.mjs skills/qa-browser-test/scripts/test/exploration/charterTerminalOutcomeReplay.test.mjs skills/qa-browser-test/scripts/test/exploration/charterTermination.test.mjs skills/qa-browser-test/scripts/test/exploration/charterTerminationSettlement.test.mjs` | Nonzero discovered tests; all pass after exact fixture/expectation migration; no new planned credit |
| FI2-T-A2 | `npm run ratchet:qbt` | Exit 0; no new size/cycle/facade violation |
| FI2-T-A3 | `git diff --check` | Exit 0 |

Eyeball: none; these are test fixtures/expectations with no visual or operator judgment. Coverage map: measured two-phase reservation and digestless fail-closed behavior are proven by FI2-T-A1; source layout and diff hygiene by FI2-T-A2/A3.

## Review and approval boundary

This test-only path addition requires independent cold and cross-stage review, then scoped user approval because the Stage-2-only G1 exception binds writable files to the approved index. Implementers must not edit these four paths before that approval. This amendment does not accept its future GREEN results.
