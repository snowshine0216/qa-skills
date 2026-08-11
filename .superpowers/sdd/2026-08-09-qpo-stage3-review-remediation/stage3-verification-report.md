# Stage 3 repository-gate repair verification

## Scope

Restored the two Stage 3 gate regressions without changing campaign behavior.
The pre-existing Task 7 report and Stage 3 handoff were not modified by this repair.

## RED evidence

`npx vitest run lib/tests/unbounded-exec.test.mjs test-support/tests/qpoRatchetGate.test.mjs test-support/tests/qpoRatchetCloseBatch.test.mjs` reported 5 failures:

- `exactAttemptReader.test.mjs:26` called `spawnSync` without a timeout.
- `spawnAgents.mjs` was 203 lines, producing the new oversized-module regression and an unassigned violation; this caused the remaining ratchet and close-batch failures.

## Implementation

- Imported the measured `NODE_TIMEOUT_MS` contract from `test-support/childTimeouts.mjs` and passed it to the exact-attempt fixture's Node subprocess.
- Extracted exact relay-identity validation and relay manifest construction to `scripts/lib/spawn/relayManifest.mjs`. The helper accepts explicit `realpath` and environment dependencies for focused testing.
- Kept `spawnAgents.mjs` responsible for orchestration and trace flow; it is now 189 lines. Existing production relay tests remain unchanged and pass.

## Focused GREEN evidence

`npx vitest run skills/qa-plan-orchestrator/scripts/test/spawn/relayManifest.test.mjs skills/qa-plan-orchestrator/scripts/test/spawnAgents.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/exactAttemptReader.test.mjs`

- 3 files passed, 60 tests passed.

`npx vitest run lib/tests/unbounded-exec.test.mjs test-support/tests/qpoRatchetGate.test.mjs test-support/tests/qpoRatchetCloseBatch.test.mjs`

- 3 files passed, 32 tests passed.

## Campaign and documentation result

`npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test lib/tests/qaSkillDocumentationBenchmark.test.mjs`

- 37 files passed, 383 tests passed.

## Full suite result

`npm test` passed. The aggregate `test-all.sh` summary reported all four gates passing:

- JavaScript (vitest)
- Isolation gate
- Bash (bats)
- Bash (cleanup-strays)

Two initial overlapping invocations were intentionally terminated because they contended for the same Vitest workers. The clean single rerun above is the recorded result. During that run, the spawn-timeout-budget gate initially exposed the exact-attempt test-budget arithmetic; after its 65,000 ms per-test budgets were added, the focused budget gate plus exact-attempt suite passed 42 tests, then the clean full suite passed.

## Diff hygiene

`git diff --check` passed after the final implementation changes.

## Files

- `skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/exactAttemptReader.test.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/spawnAgents.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/spawn/relayManifest.mjs`
- `skills/qa-plan-orchestrator/scripts/test/spawn/relayManifest.test.mjs`
- `.superpowers/sdd/2026-08-09-qpo-stage3-review-remediation/stage3-verification-report.md`

## Self-review

- The fixture subprocess uses the existing measured Node-child timeout; no new duration or allowlist exception was introduced.
- Relay identity validation, canonical run-path lookup, manifest fields, and failure-to-empty behavior are preserved and directly covered by the extracted-helper test plus existing end-to-end relay tests.
- Exact-attempt and campaign behavior remain covered by their existing real subprocess/campaign tests.
- No live inputs, credentials, Task 7 report edits, or Stage 3 handoff edits were introduced.

## Commit

`c0394088088d12f0d2fd7774a0de940418263da8` — `fix: restore stage 3 repository gates`
