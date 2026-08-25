# Plan: Pool-managed serial generation fencing

## Context

Stage 2's output observer now rejects a canonical result whose mtime predates the
current dispatch. Adversarial review found a remaining race: a late generation-1
child can overwrite the shared canonical result after generation 2 starts, making
the write appear current. Pool-managed serial requests currently choose canonical
output in `prepBatch.mjs`, `dispatchBatch.mjs`, and `scenarioRunner.mjs`, while the
existing atomic commit path already validates and promotes generation-specific
attempt output.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Pool-managed serial output layout | Every generation, including generation 1, writes under `attempts/<generation>/`; serial still uses the base session/account and one slot | Fence retries only; keep generation 1 canonical | Medium. Mixed layouts retain a reconciliation window where a late generation-1 canonical file can be ingested between retries |
| Legacy direct/manual serial compatibility | Add an explicit `attemptScoped` manifest option; leave callers that do not opt in on canonical output | Change every serial `write-meta` workflow | Low. The explicit option isolates the new invariant to managed pools |
| Prepared batch compatibility | Bump the layout version and fail closed on older active records | Silently reinterpret v1 records | Low. Re-preparing is required, but no in-flight shared-canonical child can be made safe retroactively |
| Commit layout detection | Use one exact attempt-path predicate shared by batch, resume, and v3 lifecycle callers | Infer fencing from lane mode or a path substring | Low. Exact identity prevents lane concurrency and output ownership from drifting together again |

## Assumptions & open questions

- User confirmation to close Stage 2 authorizes fixing landing blockers, but this
  cross-module persisted-layout decision requires explicit approval before code changes.
- Pool-managed serial execution must remain single-account, single-session, and
  single-slot; attempt-scoped output must not imply parallel execution.
- Open questions: none after approval of the chosen layout and fail-closed version bump.

## Out of scope

- Terminating detached child processes; the lifecycle retains no process handle.
- Changing the scenario result document schema or requiring executors to self-report a generation.
- Fixing the adversarial review's nonblocking P1 crash-window, concurrent-orchestrator ledger, generic blocked-status, or Unicode-alias risks in this Stage 2 landing.

## Steps

1. Add RED tests proving a late generation-1 writer cannot satisfy a serial generation-2 request and that managed serial manifests keep the base session while using attempt output.
2. Separate output scoping from lane parallelism in scenario manifest construction with an explicit `attemptScoped` option.
3. Make prepared-batch serial and serial-fallback requests attempt-scoped; bump and validate the prepared-batch layout version.
4. Validate and commit by exact output layout in dispatch, commit, advance/resume, and v3 lifecycle paths while preserving serial lane/account semantics.
5. Re-run focused suites, Stage 2 A1-A4, adversarial review, ratchet/diff checks, and the complete repository suite.

## Verification

### Automated checks (blocking)

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Output admission and canonical promotion | `npx vitest run skills/qa-browser-test/scripts/test/dispatch-control/outputObservation.test.mjs skills/qa-browser-test/scripts/test/unit-commit/atomicUnitCommit.test.mjs skills/qa-browser-test/scripts/test/unit-commit/reconciler.test.mjs` | Exit 0; 0 failures |
| A2 | Stall/slot-fill and serial generation ownership | `npx vitest run skills/qa-browser-test/scripts/test/dispatch-control/stallResolution.test.mjs skills/qa-browser-test/scripts/test/dispatch-control/advanceDispatchPool.test.mjs skills/qa-browser-test/scripts/test/dispatch-control/advanceDispatchPoolCli.test.mjs skills/qa-browser-test/scripts/test/batch/inFlightGuard.test.mjs skills/qa-browser-test/scripts/test/batch/prepBatch.test.mjs skills/qa-browser-test/scripts/test/batch/dispatchBatch.test.mjs skills/qa-browser-test/scripts/test/batch/commitBatch.test.mjs` | Exit 0; late generation output is never committed as current |
| A3 | v3 and serial-session behavior | `npx vitest run skills/qa-browser-test/scripts/test/coverage-contract/v3StaggeredSlotFill.test.mjs skills/qa-browser-test/scripts/test/dispatch-control/stageDispatchLifecycle.test.mjs skills/qa-browser-test/scripts/test/scenario-execution/scenarioRunner.test.mjs skills/qa-browser-test/scripts/test/scenarioRunnerV2.test.mjs` | Exit 0; attempt output changes without extra lanes/sessions/accounts |
| A4 | Repository gates | `npm run ratchet:qbt && git diff --check && npm test` | Exit 0; all gates pass |

### Eyeball checks (human, evidence pre-captured)

Eyeball: none — this is an internal persisted-path and admission invariant; deterministic
filesystem/event tests cover the observable behavior more precisely than visual inspection.

