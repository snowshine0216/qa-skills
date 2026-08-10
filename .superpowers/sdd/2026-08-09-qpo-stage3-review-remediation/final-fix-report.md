# Stage 3 final consolidated fix wave

## Scope and evidence

This wave began at `2de9be9a2c68a18d151c534823a3c06eec4a4f3c`. The existing
Task 7 report and frozen-backtest handoff were preserved unchanged.

### RED evidence

The focused RED command was:

```sh
npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/inputMaterialization.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/eventStore.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignRecovery.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/relayClaim.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/reportRepository.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignCliProcess.test.mjs
```

It failed as intended with six direct regressions: receipt/knowledge were not
attempt-local (F1); projection durability lacked an fsync/publish barrier
(F2); `qpo_running` could not resume after authorization (F3); a claim before
its index was lost (F6); trial identities were counted rather than required
(F8); and production semantic pauses hid `SPAWN_MANIFEST` paths (F7).

### Finding disposition

| Finding | Implementation and GREEN evidence |
|---|---|
| F1 | `inputMaterialization.mjs` now copies the parent receipt and every knowledge file under `approved-inputs`; `productionQpoRuntime.mjs` binds materialized manifest/receipt/knowledge paths into QPO/workspace calls. The focused suite passed 94/94. |
| F2 | `productionRuntime.mjs` injects `open`, `copyFile`, `truncate`, file sync, and directory sync. `eventStore.mjs` syncs the journal before projection publication and republishes a repaired torn-tail projection through a synced temporary and parent directory. Focused suite passed 94/94. |
| F3 | `qpo_resume_authorized` is durable and `qpo_running` is a legal same-attempt resume state; persisted workspace paths are canonicalized when present and checked under campaign output. The focused hard-kill-style recovery regression passed. |
| F4 | `productionQpoBinding.mjs` conditionally rederives and create-or-verifies a binding only when a destination exists with an absent receipt; ordinary corrupt bindings remain fail-closed. Existing binding suite passed 37/37. |
| F5 | `ownerLock.mjs` verifies the quarantined owner against the inspected immutable record and restores/refuses a changed owner; stale-owner paths retry rather than blindly evicting a successor. |
| F6 | `relayClaim.mjs` uses the injected immutable publisher when supplied and adopts a deterministic claim orphan before repairing its index; production relay locks now use real `kill(pid, 0)` local liveness. Focused relay recovery passed. |
| F7 | Evaluation pauses lift durable semantic manifest paths to top-level `relay_claims`, so the existing CLI printer emits `SPAWN_MANIFEST`; README now directs `EVALUATION_PAUSED` recovery to `evaluate`, not `resume`. Production process integration passed. |
| F8 | `repetitionStatus` records `required_trials` and requires the exact contiguous configured IDs, so trials 2/3 cannot substitute for missing trial 1. Focused repository test passed. |
| F9 | Task 9/A8 and the coverage map now name a production-boundary no-live plus SIGKILL/restart acceptance gate rather than a fixture-tripwire claim. |

## GREEN and repository verification

- Focused F1/F2/F3/F6/F7/F8 suite: 6 files, 94/94 passed.
- Complete campaign/docs suite: `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test lib/tests/qaSkillDocumentationBenchmark.test.mjs` — 37 files, 388/388 passed.
- A2: `PLAN_QUALITY_FIXTURES_DIR=... npm run eval:plan-quality -- verify --campaign golden-backtest-v1 --inputs-only` — `INPUTS_VALID`.
- A3: `npm run eval:plan-quality -- run --campaign golden-backtest-v1` — exit 1 with the required `--case`, `--lane`, `--trial`, and `--attempt` error.
- A7: `campaignFlow.test.mjs` — 2/2 passed.
- Existing fixture tripwire subset: `campaignFlow.test.mjs -t "production non-live tripwires"` — 1 passed, 1 skipped.
- Repository gate: `npm test` exited 0.

## Residual risk / blocking self-review

The corrected A8 plan requires a separate real production-runtime test file
with seven injected throwing live boundaries and three controlled SIGKILL/
restart process cases. That implementation was not added in this wave; the
existing tripwire remains fixture-based. Therefore this report deliberately
does **not** claim A8 or the complete Stage 3 acceptance gate is satisfied.
F3’s new recovery regression is an in-process controlled resume test, not the
required hard-kill/process-restart proof. A follow-up is required before the
stage can be considered merge-ready.

## F9 continuation — real production A8 and SIGKILL recovery

### Slice A — additive production-boundary contract

RED: `campaignProductionSafety.test.mjs` initially failed 8/8 because the
production constructor did not expose a production boundary contract. The
seven no-live cases now construct `createProductionRuntime` with one throwing
adapter at a time, after controlled local inputs have reached a durable QPO
binding. Each executes real production `evaluate` and observes
`EVALUATION_PAUSED`; the throwing Jira, GitHub, Confluence, Figma, research,
QPO, or semantic adapter remains uncalled. GREEN command:

```sh
npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignProductionSafety.test.mjs -t "controlled approved inputs"
```

Result: 7 passed, 1 skipped. The remaining skipped test is the mandatory
child-process SIGKILL/restart harness and remains the continuation blocker.

### B1 diagnostic evidence

Command: `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignProductionSafety.test.mjs -t "after attempt_started"`.

The child exited with code 1 before `after-started.qpo-entered`. Its stderr
reported `CAMPAIGN_RUNTIME: input materialization approved manifest contains
an unsafe source coordinate` at `inputMaterialization.mjs:35`, before the QPO
boundary. Root-cause hypothesis: the temporary production manifest encodes the
fixture files as absolute `source_path` values, while the production
materializer requires every manifest family source to be contained below the
manifest directory. The controlled seed must copy/link frozen files below its
own source root and use relative source paths; production validation should
remain unchanged.

After the seed-only containment correction, B1 reached the controlled QPO
boundary but the child exited with code 13 and stderr `Detected unsettled
top-level await` at `await runtime.execute([])`. New root-cause hypothesis:
the test boundary's `new Promise(() => {})` does not retain a Node event-loop
handle, so Node terminates an unsettled top-level await before the parent can
SIGKILL it. This is a harness liveness defect, not a production failure.

### B1 GREEN

The child blocker now retains an interval only in first-phase checkpoint
execution. `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignProductionSafety.test.mjs -t "after attempt_started"`
passed: 1 passed, 7 skipped. The parent observed `qpo-entered` and durable
`attempt_started`, sent real `SIGKILL`, then a fresh live-runtime child resumed
the same identity to durable `qpo_paused` without a second start event.

### B2 GREEN

The parent now derives the operator decision receipt from the prime attempt's
durable projection (`qpo_run_id` and `lastEventId`) and creates the temporary
root canonically before any persisted paths are formed. The B2 command
`npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignProductionSafety.test.mjs -t "after qpo_resume_authorized"`
passed: 1 passed, 8 skipped. It recorded durable `qpo_resume_authorized` and
workspace state, killed the live production child, then reused that same
attempt to a recoverable pause.

### B3.1 GREEN — durable binding reaches disposal

The B3 real-runtime terminal fixture first exposed three production-proof
defects under the intended RED: trace LLM rows were mapped as `agentType`
rather than the receipt validator's required `agentName`; discovery and
binding used divergent source/receipt views; and discovery used the raw input
materializer result while binding used a normalized materialization proof.
The production path now preserves the attempt-local materialized receipt,
uses one seven-source object for discovery and binding, and reuses the exact
normalized materialization proof object in both publications. The child trace
now maps its validated `agentName` without relaxing receipt validation.

`npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignProductionSafety.test.mjs -t "after durable qpo_bound"`
passed: 1 passed, 9 skipped. The real production binding and immutable
verification completed, then the injected disposal boundary wrote its durable
`dispose-entered` marker and remained live for the parent SIGKILL harness.
Restart assertions are intentionally not part of B3.1 and remain pending.

### B3.2 GREEN — SIGKILL during disposal recovers without QPO rerun

RED: the completed B3 acceptance assertion initially found the workspace still
present after restart (`promise resolved "undefined" instead of rejecting` on
the expected workspace-path absence). The child harness had only marked
restart disposal; it did not perform the controlled disposal operation.

GREEN: the restart disposal dependency now removes the exact canonical
attempt workspace before recording `restart-disposed`. The restart QPO
dependency writes `forbidden-qpo-rerun` and throws `A8_QPO_RERUN_FORBIDDEN`
if production recovery ever reaches it. The parent records the single durable
`qpo_bound` binding digest and immutable binding bytes, SIGKILLs the blocked
first child, then launches a fresh production `resume` child. It proves one
`qpo_bound`, one `qpo_completed` with the same digest, unchanged binding
bytes, absent rerun marker, and absent workspace.

`npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignProductionSafety.test.mjs -t "after durable qpo_bound"`
passed: 1 passed, 9 skipped.

### Slice A strengthened — front-door no-live coverage

The seven no-live checks now use the production operation where each boundary
could be reached, with explicit call counters in addition to throwing
adapters. Jira, GitHub, Confluence, Figma, and research each execute live-mode
`prepare` over the controlled, production-valid lock and return
`INPUTS_PREPARED` with zero calls. The QPO case creates a real durable bound
checkpoint, kills the controlled first child, then executes a new live-mode
`resume`; it returns `QPO_TRIAL_COMPLETE` with the same binding digest and
zero QPO calls. Semantic executes live-mode `evaluate` over the fixture-seeded
completed binding and returns `EVALUATION_PAUSED` with zero semantic calls.

`npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignProductionSafety.test.mjs -t "keeps"`
passed: 7 passed, 3 skipped.

`npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignProductionSafety.test.mjs`
passed: 10 passed.

## Final verification — fresh continuation evidence

| Gate | Command | Result |
|---|---|---|
| Focused changed runtime | `npx vitest run ...campaignProductionSafety.test.mjs ...productionQpoRuntime.test.mjs ...productionQpoBinding.test.mjs ...campaignRecovery.test.mjs ...inputMaterialization.test.mjs` | 5 files, 71 passed |
| A1 | `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test` | 37 files, 391 passed |
| A2 | `PLAN_QUALITY_FIXTURES_DIR=skills/qa-plan-orchestrator/benchmarks/plan-quality/test/fixtures/campaign npm run eval:plan-quality -- verify --campaign golden-backtest-v1 --inputs-only` | exit 0, `INPUTS_VALID` |
| A3 | `npm run eval:plan-quality -- run --campaign golden-backtest-v1` | exit 1; stderr names `--case`, `--lane`, `--trial`, and `--attempt` |
| A4 | `npx vitest run lib/tests/qaSkillDocumentationBenchmark.test.mjs` | 1 file, 7 passed |
| A7 | `npx vitest run .../campaignFlow.test.mjs` | 1 file, 2 passed |
| A8 | `npx vitest run .../campaignProductionSafety.test.mjs` | 1 file, 10 passed |
| Campaign/docs | `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test lib/tests/qaSkillDocumentationBenchmark.test.mjs` | 38 files, 398 passed |
| A6 | `git diff --check` | exit 0 |

The first full repository run intentionally records one RED: the new parent
child `spawn()` lacked a measurable native timeout, so
`unbounded-exec.test.mjs` rejected it (1 failed; all other 19,669 Vitest tests
and the isolation/Bats/cleanup gates passed). The minimal correction adds the
existing `NODE_TIMEOUT_MS` and a `SIGKILL` fallback to that spawn while parent
checkpoint kills remain real SIGKILLs. Its focused guard plus A8 command passed
17/17. The required fresh post-fix `npm test` then exited 0: 1,664 Vitest files
passed (19,670 tests; 12 skipped), isolation passed, Bats passed 164/164
(2 skipped), and cleanup passed 13/13.

### F1–F9 self-review

F1 uses an attempt-local receipt in QPO binding and reuses the exact durable
source set; F2/F3 recovery remains event-store driven and the three process
SIGKILL windows exercise durable replay; F4–F8 retain their earlier focused
coverage in A1/campaign/docs; F9 now uses production runtime construction,
seven zero-call throwing boundary probes, and all three restart windows. No
temporary verifier instrumentation, preserved diagnostic roots, credentials,
network access, or live-service calls remain. Residual risk is limited to the
controlled test adapters standing in for external services; production paths
continue to fail closed when those boundaries are reached.
