# Stage 2 implementation report — Tasks 2.1–2.3

## Status

Implemented complete Stage 2 scope for qa-browser-test: output-driven current-generation admission and mtime timing, silent-child stall/retry/exhaustion with slot-fill, the direct advance verb across legacy/v2 and v3 selection, and bounded Stage 5 object/file overlap with serial dependency/retry/matrix boundaries and default-account object sessions.

Commit: `b23a5b0100f9dafbb2be91e38e9d729eedcd2742` — `feat(qa-browser-test): add output-driven dispatch pools`

## Implementation summary

- Added output-only observation with exact 45-minute aging, structural result validation, and `missing|changing|invalid|valid|stalled` states.
- Threaded the admitted result path and its mtime through canonical promotion, terminal events, meta timing, and usage timing. Executor spans still win; fallback envelopes end at output mtime.
- Added resume-entry admission for current-generation attempt outputs before legacy reconciliation. Prepared-batch output paths preserve the byte-compatible serial canonical path, while an attempts tree fences stale canonical results from a newer generation.
- Added pure stall resolution and event-sequenced pool planning. Attempts 1/2 retry after verified session closure; attempt 3 writes the exact blocked `RETRY_EXHAUSTED` result at the stall instant and commits it.
- Added `advance-dispatch-pool`, a thin direct verb that observes output paths, commits valid work, closes/verifies stalled sessions, commits exhaustion, and invokes shared prep/dispatch slot-fill without waiting on child handles.
- Replaced the whole-wave in-flight refusal with event-derived active occupancy and free-slot selection. Legacy/v2 prep and v3 selection share `advanceDispatchPool`; retry starts after older terminal events remain active.
- Added Stage 5 planning for independent objects/files up to the lane cap, structured `depends_on`/parent blocking, matrix serialization, same-object retry serialization, and explicit `QA_BROWSER_PARALLEL=false` / lanes=1 serial compatibility.
- Added Stage 5 `oN` names, serial default-user authentication, verified closure helpers, and shared-base handling for the one-object/one-lane path. Stage 6 retains distinct-account `wN` sessions.
- Updated QBT orchestration prose and the qa-artifact-map Stage 5 projection. `SKILL.md` is 619 lines.

## Files changed

### Documentation and projection

- `skills/qa-browser-test/SKILL.md`
- `skills/qa-artifact-map/targets/qa-browser-test/stages.mjs`

### Production

- `skills/qa-browser-test/scripts/run.sh`
- `skills/qa-browser-test/scripts/lib/dispatch-control/{outputObservation,stallResolution,advanceDispatchPool,advanceDispatchPoolCli,resumeOutputAdmission}.mjs`
- `skills/qa-browser-test/scripts/lib/batch/{inFlightGuard,prepBatch,slotFillPlan}.mjs`
- `skills/qa-browser-test/scripts/lib/browser-session/{ensureLanesAuthed,sessionName,objectSessionAuth}.mjs`
- `skills/qa-browser-test/scripts/lib/coverage-contract/{v3ExecutionDispatch,v3PoolSelection}.mjs`
- `skills/qa-browser-test/scripts/lib/object-provisioning/{objectCreationStage,objectCreatorBootstrap,objectCreatorBuilder,objectSpawnManifest,objectDispatchPlan}.mjs`
- `skills/qa-browser-test/scripts/lib/pipeline/{cliFlagTable,directVerbs,stageEntryReconcile}.mjs`
- `skills/qa-browser-test/scripts/lib/unit-commit/{atomicUnitCommit,commitCanonicalResult,commitUnitEvents,currentGenerationFence,eventsLogger,reconciler,reconcileOnEntry,runStageMarkDispatched,runStageSubCommands}.mjs`

### Tests

- `skills/qa-browser-test/scripts/test/dispatch-control/{outputObservation,stallResolution,advanceDispatchPool,advanceDispatchPoolCli}.test.mjs`
- `skills/qa-browser-test/scripts/test/object-provisioning/objectDispatchPlan.test.mjs`
- `skills/qa-browser-test/scripts/test/browser-session/{objectSessionAuth,sessionName}.test.mjs`
- `skills/qa-browser-test/scripts/test/coverage-contract/v3PoolSelection.test.mjs`
- `skills/qa-browser-test/scripts/test/batch/{dispatchBatch,inFlightGuard,prepBatch}.test.mjs`
- `skills/qa-browser-test/scripts/test/{runStageObjectCreationManifest,runStageProfilesSnapshot}.test.mjs`
- `skills/qa-browser-test/scripts/test/pipeline/directVerbs.test.mjs`
- `skills/qa-browser-test/scripts/test/unit-commit/{atomicUnitCommit,reconciler}.test.mjs`

## TDD RED evidence

Every production slice began from a failing test. The relevant commands and intended failures were:

1. A1 command:
   `npx vitest run skills/qa-browser-test/scripts/test/dispatch-control/outputObservation.test.mjs skills/qa-browser-test/scripts/test/unit-commit/atomicUnitCommit.test.mjs skills/qa-browser-test/scripts/test/unit-commit/reconciler.test.mjs`
   RED: `outputObservation.mjs` was missing; fallback terminal/meta timing used late commit time (`2026-08-25T02:04:29Z`) instead of the expected mtime (`2026-08-25T09:17:30Z`); resume did not promote a valid current-generation attempt. Existing 138 tests passed.
2. A2 command:
   `npx vitest run skills/qa-browser-test/scripts/test/dispatch-control/stallResolution.test.mjs skills/qa-browser-test/scripts/test/dispatch-control/advanceDispatchPool.test.mjs skills/qa-browser-test/scripts/test/batch/inFlightGuard.test.mjs skills/qa-browser-test/scripts/test/batch/prepBatch.test.mjs`
   RED: `stallResolution.mjs` and `advanceDispatchPool.mjs` were missing; whole-wave `BATCH_IN_FLIGHT` prevented free-slot fill.
3. A3 command:
   `npx vitest run skills/qa-browser-test/scripts/test/object-provisioning/objectDispatchPlan.test.mjs skills/qa-browser-test/scripts/test/browser-session/objectSessionAuth.test.mjs skills/qa-browser-test/scripts/test/browser-session/sessionName.test.mjs skills/qa-browser-test/scripts/test/runStageObjectCreationManifest.test.mjs`
   RED: planning/auth modules and `oN` naming were absent; creators shared the base session and no dependency-aware lane plan existed (51 existing tests passed). Closure-specific tests separately failed because closure APIs were absent.
4. Direct-verb and v3 REDs: focused direct-pool tests failed on the missing on-disk adapter and missing `run.sh` routing; v3 pool tests failed on the missing shared selection seam (2 failures).
5. Documentation RED: line-count gate reported `SKILL.md` at 625 lines, above the 620-line cap.
6. Structural REDs: `npm run ratchet:qbt` reported prep/reconciler growth, a 51-line atomic function, and an import cycle during iteration. After the object-pool integration it also reported `planObjectDispatch` at 53 lines and unassigned; helpers were extracted until the ratchet passed.
7. Serial compatibility RED:
   A3 command above reported 4 failures / 64 passes: one-object manifests and one-lane auth/closure used `o1` instead of the shared base, and a retry launched beside an active sibling.
8. Current-generation canonical fence RED:
   `npx vitest run skills/qa-browser-test/scripts/test/unit-commit/reconciler.test.mjs -t "does not reuse a prior canonical"`
   RED: meta and terminal reconciliation were created from an older canonical result while generation 2's fenced output was missing.
9. Retry lifecycle RED:
   `npx vitest run skills/qa-browser-test/scripts/test/dispatch-control/advanceDispatchPool.test.mjs -t "newer retry start"`
   RED: active was `[]` after attempt 1 ended and attempt 2 started; expected `['a']`.
10. Serial lane-cap REDs:
    `npx vitest run skills/qa-browser-test/scripts/test/object-provisioning/objectDispatchPlan.test.mjs` failed because `resolveObjectLaneLimit` was absent; `npx vitest run skills/qa-browser-test/scripts/test/coverage-contract/v3PoolSelection.test.mjs -t "serial v3 path"` failed because `resolveV3LaneLimit` was absent.
11. Exhaustion timestamp RED:
    `npx vitest run skills/qa-browser-test/scripts/test/dispatch-control/advanceDispatchPoolCli.test.mjs -t "stall instant"`
    RED: the synthetic attempt-3 result had the late filesystem-write mtime instead of `2026-08-25T10:00:00.000Z`.
12. First full-suite command: `npm test`.
    RED: Vitest reported 4 failures / 22,441 passes / 12 skips: the new smoke test's 60-second child timeout exceeded its test budget; the serial re-prep fixture was not admitted; and two tests loaded newly-added REDs before their production changes (newer retry lifecycle and v3 serial limit). Isolation, 164 Bats tests, and cleanup all passed. Each failure was reproduced in isolation and fixed before the final full run.
13. Stage 5 production-I/O wiring RED:
    `npx vitest run skills/qa-browser-test/scripts/test/object-provisioning/objectDispatchPlan.test.mjs skills/qa-browser-test/scripts/test/runStageObjectCreationManifest.test.mjs -t "newly filled slot|emits independent strategy|finishes as completed"`
    RED: authentication and completion closure spies were never called, and a free slot had no lane assignment. The follow-up auth RED showed no newly-free-lane filtering and failed authentication resolved instead of rejecting. Production now authenticates before manifest emission, records the session on `object_start`, reuses only unoccupied `oN` lanes, verifies retry closure, and closes sessions at completion.
14. Minimal-fixture import RED:
    `npx vitest run skills/qa-browser-test/scripts/test/runStageKnowledgeSave.test.mjs`
    RED: 3/4 tests failed because eager Stage 5 authentication imports pulled `strategy-object-inventory` into an unrelated minimal knowledge-save fixture. The one-session implementation now lazy-loads the Stage 6 authenticator only when Stage 5 actually authenticates; the same suite passes 4/4.

## GREEN and verification evidence

- A1: `npx vitest run ...outputObservation... ...atomicUnitCommit... ...reconciler...` — 3 files, 147 tests passed.
- A2: `npx vitest run ...stallResolution... ...advanceDispatchPool... ...inFlightGuard... ...prepBatch...` — 4 files, 61 tests passed.
- A3: `npx vitest run ...objectDispatchPlan... ...objectSessionAuth... ...sessionName... ...runStageObjectCreationManifest...` — 4 files, 72 tests passed.
- Stage 5 related regressions: profile snapshot, findings prompt, completion, CLI args, event logging, and dispatch marking focused suites — 6 files, 123 tests passed.
- Direct/v3/safety integration: `npx vitest run ...advanceDispatchPoolCli... ...v3PoolSelection... ...directVerbs... lib/tests/spawn-timeout-budget.test.mjs lib/tests/unbounded-exec.test.mjs` — 5 files, 26 tests passed.
- Documentation: `npx vitest run skills/qa-browser-test/scripts/test/skillMdContent.test.mjs skills/qa-browser-test/scripts/test/skillMdLineCount.test.mjs` — 2 files, 41 tests passed.
- Structure: `npm run ratchet:qbt` — `OK — no ratchet regressions, all violations assigned.`
- Drift projection: `npx vitest run skills/qa-artifact-map/scripts/test/targets/qaBrowserTest.test.mjs` — 1 file, 15 tests passed.
- Full repository suite: `npm test` — all 4 gates passed: Vitest 1,951 files passed / 1 skipped and 22,449 tests passed / 12 skipped; isolation gate 12 suites passed; Bats 164 tests passed; cleanup 13 checks passed.
- Diff hygiene: `git diff --check` — exit 0.

## E1 synthetic eyeball artifact

Path: `.superpowers/sdd/2026-08-24-qbt-improvement-clusters/task-2-e1/`

- `test.log` records the generator and inspection output.
- `pool-decision.json` shows `active-sibling` remains active while `next-unit` launches into the free slot and `exhausted-unit` is returned as blocked.
- `run/events.jsonl` plus per-unit `result.json`, `meta.json`, and `usage.json` show:
  - valid-output terminal and meta completion: `2026-08-25T09:17:30.000Z`, exactly the output mtime;
  - valid-output usage envelope: 1,050,000 ms from dispatch to mtime;
  - exhausted-unit terminal: blocked with `RETRY_EXHAUSTED`, never fail/out_of_scope;
  - exhausted-unit stall envelope: 2,700,000 ms (45 minutes).

## Self-review

- Confirmed current-generation fencing at both admission and legacy reconciliation; a prior canonical result cannot satisfy a newer missing attempt output.
- Confirmed lifecycle reducers are event-ordered, so a newer retry start supersedes an older end and remains active.
- Confirmed exactly one terminal commit path: the observer plans actions; `commitUnit` remains the terminal event/meta/usage owner.
- Confirmed stall aging reads only `output_path` stat data; no screenshot or scratch path participates.
- Confirmed `closeAndVerifyGone` gates retry/exhaustion handling before a new generation is prepared.
- Confirmed `MAX_SPAWN_ATTEMPTS=3` semantics and the exact synthetic result text/status.
- Confirmed Stage 5 matrix/dependency/same-object retry boundaries, default-user serialized authentication, `oN` naming, and serial base compatibility; Stage 6 `wN` behavior remains separate.
- Confirmed no runtime dependency, secret, QPO behavior, GitHub Action, or Stage 3/4 behavior was added.
- Confirmed every new/modified production module remains below 200 lines, new functions remain within 50 lines, `SKILL.md` is 619 lines, and the QBT ratchet passes.

## Concerns

None known within Stage 2 scope. The I-Server login wall remains deliberately out of scope per the binding decision.

## Fix round 1

### Changes

- Added a durable stage-dispatch ledger and shared recorded-output lifecycle boundary for Stage 5 and the separate v3 Stage 6 path. Each record freezes unit id, generation, exact output path, session, and parallel mode before the spawn manifest is handed off.
- Routed `advance-dispatch-pool` through Stage 5 and v3 lifecycle adapters even when no legacy prepared batch exists. Valid current-generation output commits immediately; 45-minute stalls close and verify the recorded session, append the attempt-stalled event, and re-enter the owning stage so a retry or free-slot manifest is emitted. Attempt 3 writes and commits `blocked` / `RETRY_EXHAUSTED`.
- Added the same lifecycle call at Stage 5/v3 resume entry as a crash-recovery backstop. Canonical Stage 5 object/file outputs are fenced by dispatch time so a prior generation's unchanged file cannot satisfy a new start.
- Preserved standalone-file output shape: success is observed at `target_path` and committed only to the object manifest/event journal; exhaustion records a blocked manifest/event outcome without writing JSON to the raw data target and without creating object meta.
- Added the orchestrator-owned exhausted-object shape (`object_name`, `status: blocked`, `status_reason.code: RETRY_EXHAUSTED`) and treated it as terminal for dependency and completion accounting. Ordinary object results claiming bare `blocked` remain rejected.
- Threaded one authoritative completion instant through terminal event, meta, and usage: parseable executor `completed_at` wins; otherwise the admitted output mtime or stall instant wins.
- Replaced v3's all-time ended set with an event-ordered last-lifecycle reducer, so a later retry start remains active after an older end/stall.
- Assigned `oN` only to strategy-object launches. Standalone files still occupy global concurrency slots but never consume browser-session lane numbers.
- Stage 5 completion now closes the exact distinct sessions recorded on strategy-object starts and throws `SESSION_NOT_GONE` on any `ok:false` or `gone:false` result.
- Updated the standalone protocol to book `request.generation`; `SKILL.md` remains 619 lines. The independent full-suite hygiene finding was fixed by routing both new manifest readers through the repository's sole `dispatchOf` dual-read boundary.

### Files changed

- Lifecycle/ledger: `scripts/lib/dispatch-control/{stageDispatchLedger,recordedStageLifecycle,objectDispatchLifecycle,v3DispatchLifecycle,stagePoolResume}.mjs`, plus `advanceDispatchPoolCli.mjs` and `outputObservation.mjs`.
- Stage 5: `scripts/lib/object-provisioning/{objectCreationStage,objectDispatchPlan,objectPendingSelection,objectSpawnManifest,objectsManifest,standaloneFileCreatorBuilder}.mjs` and `scripts/lib/browser-session/objectSessionAuth.mjs`.
- v3: `scripts/lib/coverage-contract/{v3ExecutionDispatch,v3PoolSelection}.mjs`.
- Commit/timing: `scripts/lib/unit-commit/{atomicUnitCommit,commitResultValidation,reconciler}.mjs`.
- Documentation: `skills/qa-browser-test/SKILL.md`.
- Tests: `scripts/test/dispatch-control/{stageDispatchLifecycle,advanceDispatchPoolCli}.test.mjs`, `scripts/test/unit-commit/atomicUnitCommit.test.mjs`, `scripts/test/coverage-contract/v3PoolSelection.test.mjs`, `scripts/test/object-provisioning/{objectDispatchPlan,objectsManifest}.test.mjs`, `scripts/test/browser-session/objectSessionAuth.test.mjs`, and `scripts/test/runStageObjectCreationManifest.test.mjs`.

### TDD RED evidence

1. Required finding matrix:
   `npx vitest run skills/qa-browser-test/scripts/test/dispatch-control/stageDispatchLifecycle.test.mjs skills/qa-browser-test/scripts/test/unit-commit/atomicUnitCommit.test.mjs skills/qa-browser-test/scripts/test/coverage-contract/v3PoolSelection.test.mjs skills/qa-browser-test/scripts/test/object-provisioning/objectDispatchPlan.test.mjs skills/qa-browser-test/scripts/test/browser-session/objectSessionAuth.test.mjs skills/qa-browser-test/scripts/test/runStageObjectCreationManifest.test.mjs`
   RED: lifecycle suite could not import the absent Stage 5/v3 adapters; executor terminal timestamp was output mtime (`09:17:30`) instead of executor completion (`09:10:00`); v3 launched above the cap after start-1/end-1/start-2; a file plus object received `{fixture.csv:1, report:2}` instead of `{report:1}`; completion closure resolved despite `ok:false/gone:false`; Stage 5 omitted the exact used-session list. Result: 6 test files failed, with 5 explicit failures / 144 passes plus the missing-module suite.
2. Direct owner/redispatch seam:
   `npx vitest run skills/qa-browser-test/scripts/test/dispatch-control/advanceDispatchPoolCli.test.mjs -t "routes an on-disk poll"`
   RED: the direct verb called the prepared-batch path when no prepared batch existed, then—after initial routing—did not invoke the owning stage to emit the retry/free-slot manifest.
3. First full repository run after the feature fixes:
   `npm test`
   RED: exactly 1 Vitest failure / 22,462 passes / 12 skips. `dispatchEnvelopeHygiene.test.mjs` identified direct reads of the retired `openclaw` alias in the two new ledger writers. Isolation (12), Bats (164), and cleanup (13) passed. Root-cause comparison found the canonical `lib/dispatchEnvelope.mjs` `dispatchOf` helper; both readers were changed to that sole allowed boundary.

### GREEN and final verification

- Required-finding focused matrix: same six-file RED command — 6 files, 155 tests passed; after the exhausted-object commit regression was added, `atomicUnitCommit.test.mjs` is 96 tests.
- A1: `npx vitest run ...outputObservation... ...atomicUnitCommit... ...reconciler...` — 3 files, 148 tests passed.
- A2 plus new adapters: `npx vitest run ...stallResolution... ...advanceDispatchPool... ...advanceDispatchPoolCli... ...stageDispatchLifecycle... ...inFlightGuard... ...prepBatch...` — 6 files, 72 tests passed.
- A3: `npx vitest run ...objectDispatchPlan... ...objectSessionAuth... ...sessionName... ...runStageObjectCreationManifest...` — 4 files, 75 tests passed.
- Documentation: `npx vitest run skills/qa-browser-test/scripts/test/skillMdContent.test.mjs skills/qa-browser-test/scripts/test/skillMdLineCount.test.mjs` — 2 files, 41 tests passed; line count 619.
- v3/Stage 5/CLI/minimal-fixture regressions: 11 files, 204 tests passed, including `v3ExecutionDispatchOrdering`, `v3ExecutionRuntime`, `runStageExecutionParallel`, `runStageKnowledgeSave`, standalone builder, object manifest/pending selection, CLI args, and dispatch marking.
- Hygiene root-cause fix: `npx vitest run lib/tests/dispatchEnvelopeHygiene.test.mjs ...runStageObjectCreationManifest... ...v3ExecutionDispatchOrdering... ...runStageExecutionParallel...` — 4 files, 54 tests passed.
- Structure: `npm run ratchet:qbt` — `OK — no ratchet regressions, all violations assigned.`
- Diff hygiene: `git diff --check` — exit 0.
- Final full repository suite: `npm test` — all 4 gates passed: Vitest 1,952 files passed / 1 skipped and 22,463 tests passed / 12 skipped; isolation gate 12 suites passed; Bats 164 passed; cleanup 13 passed.

### Self-review

- Confirmed both Stage 5 and v3 store the exact dispatch output/session before launch, so later manifest overwrites cannot erase the lifecycle owner for an active generation.
- Confirmed the direct verb and resume-entry backstop share the same adapters; valid output, retry, and exhaustion are idempotent because terminal/stalled events remove that generation from the active reducer.
- Confirmed strategy-object exhaustion uses the one object commit owner, while standalone completion/exhaustion uses a manifest/event-only owner and never creates `objects/<file>/meta.json` or overwrites `target_path` with JSON.
- Confirmed canonical Stage 5 retries reject pre-dispatch mtimes, verified closure precedes the stalled event and redispatch, and v3 attempt paths remain generation-fenced.
- Confirmed executor completion, output mtime fallback, and stall instant each feed the same terminal/meta/usage completion value in their respective cases.
- Confirmed file work consumes global concurrency capacity but not `oN`; exact used sessions are deduplicated and every completion close is fail-closed.
- Confirmed no Stage 3/4 or QPO behavior, runtime dependency, GitHub Action, axios usage, secret, or Minor CLI-help expansion was added. All production modules remain below 200 lines, functions remain within 50 lines, and the QBT ratchet passes.

### Concerns

None known within the reviewed Stage 2 scope. The binding I-Server login wall remains deliberately out of scope.

### Fix commit

`768ca206b` — `fix(qa-browser-test): recover stage dispatch pools`

## Fix round 2

### Changes

- Fixed staggered Stage 5 slot-fill so an active standalone file consumes global concurrency without being mistaken for an occupied browser lane. A browser object launched beside that file receives `o1`; after the file completes, the next browser object receives `o2` while the first remains active. The base session remains byte-compatible for a genuinely serial one-object launch.
- Scoped recorded lifecycle occupancy by normalized stage, object/scenario unit family, and unit id. An `object_end` or `object_attempt_stalled` event can no longer remove a same-id v3 scenario start, and the Stage 5/v3 adapters independently observe only their matching lifecycle.

### Files changed

- Production: `skills/qa-browser-test/scripts/lib/object-provisioning/objectDispatchPlan.mjs`
- Production: `skills/qa-browser-test/scripts/lib/dispatch-control/recordedStageLifecycle.mjs`
- Tests: `skills/qa-browser-test/scripts/test/object-provisioning/objectDispatchPlan.test.mjs`
- Tests: `skills/qa-browser-test/scripts/test/dispatch-control/stageDispatchLifecycle.test.mjs`

### TDD RED evidence

Before either production edit, ran:

`npx vitest run skills/qa-browser-test/scripts/test/object-provisioning/objectDispatchPlan.test.mjs skills/qa-browser-test/scripts/test/dispatch-control/stageDispatchLifecycle.test.mjs`

Result: exit 1; 2 files failed, 2 focused tests failed, 18 tests passed.

- Staggered lane regression: expected `{'report-a': 1}` for active `fixture.csv` plus pending `report-a/report-b`, received `{}`.
- Lifecycle collision regression: expected v3 `retries` to contain `['shared-id']` after a same-id object attempt ended, received `[]`.

These were the intended failures: the planner classified a sessionless active file as an unknown browser occupant, and the lifecycle reducer keyed both event families solely by id.

### GREEN and final verification

- Focused defects: same two-file command — 2 files, 20 tests passed.
- A1: `npx vitest run skills/qa-browser-test/scripts/test/dispatch-control/outputObservation.test.mjs skills/qa-browser-test/scripts/test/unit-commit/atomicUnitCommit.test.mjs skills/qa-browser-test/scripts/test/unit-commit/reconciler.test.mjs` — 3 files, 149 tests passed.
- A2: `npx vitest run skills/qa-browser-test/scripts/test/dispatch-control/stallResolution.test.mjs skills/qa-browser-test/scripts/test/dispatch-control/advanceDispatchPool.test.mjs skills/qa-browser-test/scripts/test/batch/inFlightGuard.test.mjs skills/qa-browser-test/scripts/test/batch/prepBatch.test.mjs` — 4 files, 61 tests passed.
- A3: `npx vitest run skills/qa-browser-test/scripts/test/object-provisioning/objectDispatchPlan.test.mjs skills/qa-browser-test/scripts/test/browser-session/objectSessionAuth.test.mjs skills/qa-browser-test/scripts/test/browser-session/sessionName.test.mjs skills/qa-browser-test/scripts/test/runStageObjectCreationManifest.test.mjs` — 4 files, 76 tests passed.
- A4 documentation: `npx vitest run skills/qa-browser-test/scripts/test/skillMdContent.test.mjs skills/qa-browser-test/scripts/test/skillMdLineCount.test.mjs` — 2 files, 41 tests passed.
- Structure: `npm run ratchet:qbt` — `OK — no ratchet regressions, all violations assigned.`
- Diff hygiene: `git diff --check` — exit 0.
- First and only full repository run: `npm test` — exit 0; Vitest 1,952 files passed / 1 skipped and 22,465 tests passed / 12 skipped; isolation 12 suites passed; Bats 164 passed; cleanup 13 passed. The first full-suite outcome was GREEN, so no rerun occurred.

### Self-review

- Confirmed standalone work still counts toward the global lane cap but never owns an `oN` session; only active entries with a recorded session consume browser lanes.
- Confirmed the legacy serial path still returns no lane assignment for one browser launch with no other active or launched work, preserving the shared base session behavior for `QA_BROWSER_LANES=1` and one-object compatibility.
- Confirmed a base-session browser start is treated fail-closed as a browser occupant because it has a recorded session but no `oN` suffix; later work does not overlap it.
- Confirmed ledger `execution_v3` normalizes to journal stage `execution`, while object/standalone records normalize to the object family under `object_creation`.
- Confirmed start/end/stalled events delete only an exact stage + unit-family + id + attempt match. Same-id object and scenario attempts cannot swallow each other.
- Confirmed scope stayed within the two Important findings; no deferred CLI-help, Stage 3/4, QPO, dependency, or documentation behavior was changed. Production modules remain 101 and 90 lines and all functions remain below 50 lines.

### Concerns

None known within Fix round 2 scope.

## Fix round 3

### Changes

- Made explicit Stage 5 `oN` assignments authoritative at the authentication boundary. When the planner assigns lane 1 during staggered slot-fill, `buildObjectAuthPlan` now authenticates the exact `qa-<run>-o1` session emitted in the creator manifest even though the batch contains only one browser object.
- Preserved true serial compatibility by leaving `laneNumbers` absent when the planner made no explicit assignment. A single serial object still authenticates and launches on the shared `qa-<run>` base session.
- Changed stage-pool resume from object-first early return to deterministic object-then-v3 processing. State reloads before each independent handler, so state saved or spawned by Stage 5 is visible before v3 resumes. A simultaneous result preserves legacy `manifest_path` as the first object manifest and additionally returns ordered `manifest_paths` for both manifests.

### Files changed

- Production: `skills/qa-browser-test/scripts/lib/browser-session/objectSessionAuth.mjs`
- Production: `skills/qa-browser-test/scripts/lib/object-provisioning/objectSpawnManifest.mjs`
- Production: `skills/qa-browser-test/scripts/lib/dispatch-control/stagePoolResume.mjs`
- Tests: `skills/qa-browser-test/scripts/test/runStageObjectCreationManifest.test.mjs`
- Tests: `skills/qa-browser-test/scripts/test/dispatch-control/advanceDispatchPoolCli.test.mjs`

### TDD RED evidence

1. Before the primary production edits, ran:

   `npx vitest run skills/qa-browser-test/scripts/test/runStageObjectCreationManifest.test.mjs skills/qa-browser-test/scripts/test/dispatch-control/advanceDispatchPoolCli.test.mjs`

   Result: exit 1; 2 files failed, 2 focused tests failed, 35 tests passed.

   - Auth/manifest integration expected authenticated `qa-stag-...-o1`, matching the emitted creator request, but received shared base `qa-stag-...`.
   - Simultaneous resume expected calls `['object_creation', 'execution_v3']`, but received `[]` because `stagePoolResume` ignored the injected handlers and returned after its built-in object handler.

2. Self-review exposed a separate serial compatibility branch before commit. Added its integration test before correcting `objectSpawnManifest`, then ran:

   `npx vitest run skills/qa-browser-test/scripts/test/runStageObjectCreationManifest.test.mjs -t "authenticates the shared base session emitted for one truly serial object"`

   Result: exit 1; 1 test failed / 31 skipped. The emitted session was shared base `qa-stag-...`, but authentication selected `qa-stag-...-o1`. The intended failure proved the call boundary was converting “no explicit assignment” into `[1]`.

### GREEN and verification

- Primary focused GREEN: same two-file command — 2 files, 37 tests passed.
- Final focused GREEN after the serial compatibility correction: same two-file command — 2 files, 38 tests passed.
- A1: `npx vitest run skills/qa-browser-test/scripts/test/dispatch-control/outputObservation.test.mjs skills/qa-browser-test/scripts/test/unit-commit/atomicUnitCommit.test.mjs skills/qa-browser-test/scripts/test/unit-commit/reconciler.test.mjs` — 3 files, 149 tests passed.
- A2: `npx vitest run skills/qa-browser-test/scripts/test/dispatch-control/stallResolution.test.mjs skills/qa-browser-test/scripts/test/dispatch-control/advanceDispatchPool.test.mjs skills/qa-browser-test/scripts/test/batch/inFlightGuard.test.mjs skills/qa-browser-test/scripts/test/batch/prepBatch.test.mjs` — 4 files, 61 tests passed.
- A3 before self-review correction: exact A3 command — 4 files, 77 tests passed. Final A3 after the correction — 4 files, 78 tests passed.
- A4 documentation: `npx vitest run skills/qa-browser-test/scripts/test/skillMdContent.test.mjs skills/qa-browser-test/scripts/test/skillMdLineCount.test.mjs` — 2 files, 41 tests passed.
- Structure before and after final correction: `npm run ratchet:qbt` — `OK — no ratchet regressions, all violations assigned.`
- Diff hygiene before and after final correction: `git diff --check` — exit 0.
- First and only full repository command: `npm test` — exit 0; Vitest 1,952 files passed / 1 skipped and 22,467 tests passed / 12 skipped; isolation 12 suites passed; Bats 164 passed; cleanup 13 passed. No second full run was started. This run preceded the final three-line `objectSpawnManifest` compatibility correction and its one additional integration test; the affected final tree was then reverified by the 38-test focused suite, final A3 (78), ratchet, and diff check.

### Self-review

- Confirmed explicit `[1]` and `[2]` lane lists map directly to `o1`/`o2`, independent of `laneCount`; sparse free-lane authentication remains exact.
- Confirmed absence of `laneNumbers` is semantically distinct from explicit lane 1, preserving shared-base authentication and manifest emission for a genuinely serial object.
- Confirmed the integration tests invoke the real `authenticateObjectSessions`/`buildObjectAuthPlan` boundary and compare its target to the actual written manifest, rather than asserting only on a planner mock.
- Confirmed simultaneous outcomes invoke both handlers exactly once in deterministic object-then-v3 order and return both manifest paths while retaining the old singular first path for compatibility.
- Confirmed state is reloaded between handlers, and a non-spawn handler still saves through the existing `runHandler` boundary. Non-SpawnSignal errors remain fail-fast, preserving existing error semantics.
- Confirmed scope stayed within the two integration findings; deferred CLI help, Stage 3/4, QPO, dependencies, and orchestration prose were not changed. Production modules remain below 200 lines and functions remain below 50 lines.

### Concerns

No known functional concerns. Per the explicit one-full-run constraint, the final narrow serial-compatibility correction is covered by focused/A3/ratchet verification rather than a second `npm test`.

## Fix round 4

### Changes

- Fixed staggered coverage-contract v3 slot fill by joining active `scenario_start` attempts to the existing Stage dispatch ledger before allocating a replacement. Active `wN` identities remain frozen, only unoccupied lane sessions are assigned, and a missing recorded active-session assignment fails closed instead of improvising a lane.
- Kept a one-request staggered replacement lane-parallel. Its prompt, request environment, attempt-fenced output path, manifest lane metadata, and newly recorded dispatch all carry the same free `wN` session; the shared base remains reserved for a genuinely serial pool with no active sibling.
- Extended v3 inventory preparation to authenticate the exact sparse free lane while including active plus newly launched units in account selection. A staggered fill refuses serial/shared-session fallback or an inventory lane set that cannot authenticate the chosen `wN`.
- Added dispatch-time mtime fencing to generic resume output admission. A valid canonical object result older than the active generation's start remains uncommitted, while the same canonical path is admitted after a real post-dispatch filesystem update.
- Corrected the pre-existing current-generation attempt fixture to give its real file mtime (`09:05`) the semantics its synthetic dispatch event (`09:00`) already claimed.

### Files changed

- Production: `skills/qa-browser-test/scripts/lib/coverage-contract/v3ExecutionDispatch.mjs`
- Production: `skills/qa-browser-test/scripts/lib/coverage-contract/v3InventoryLaneDispatch.mjs`
- Production: `skills/qa-browser-test/scripts/lib/coverage-contract/v3PoolSelection.mjs`
- Production: `skills/qa-browser-test/scripts/lib/dispatch-control/resumeOutputAdmission.mjs`
- Tests: `skills/qa-browser-test/scripts/test/coverage-contract/v3StaggeredSlotFill.test.mjs`
- Tests: `skills/qa-browser-test/scripts/test/coverage-contract/v3InventoryLaneDispatch.test.mjs`
- Tests: `skills/qa-browser-test/scripts/test/unit-commit/reconciler.test.mjs`

### TDD RED evidence

1. Actual emitted v3 manifest/session regression, before any P0-A production edit:

   `npx vitest run skills/qa-browser-test/scripts/test/coverage-contract/v3StaggeredSlotFill.test.mjs`

   The test-only fixture was first tightened through three setup failures without touching production: the temporary run basename exceeded the 17-character macOS session budget; the direct state fixture omitted `taskPath`/`runPath`; and a serial request was incorrectly assumed to expose top-level `scenario_id`. After those fixture corrections, the intended RED was exit 1 / 1 failed: the correct replacement scenario was selected, but `emitted.parallel` was `undefined` instead of `true`, proving the emitter had rebound the one-unit batch to the shared base rather than the free recorded lane.

2. Sparse-lane authentication fail-closed regression, before the early-return correction:

   `npx vitest run skills/qa-browser-test/scripts/test/coverage-contract/v3InventoryLaneDispatch.test.mjs -t "refuses a staggered wN launch when inventory cannot authenticate that free lane"`

   RED: exit 1 / 1 failed / 2 skipped. Inventory exposed only one compatible account, but the staggered request for lane 2 resolved with `{ laneCount: 1, authentication: null }` instead of rejecting `unavailable authenticated lane`.

3. Canonical retry generation fence, before any P0-B production edit:

   `npx vitest run skills/qa-browser-test/scripts/test/unit-commit/reconciler.test.mjs -t "admits a canonical object retry only after its mtime crosses the active dispatch fence"`

   RED: exit 1 / 1 failed / 47 skipped. With canonical mtime `09:00` and generation-2 dispatch at `10:00`, generic admission returned `[{ kind: 'object', unitId: 'A', attempt: 2 }]` instead of `[]` and committed the prior generation before the retry wrote.

### GREEN and verification

- P0-A emitted-manifest regression: the same single-file command passed 1/1. The real manifest contains one replacement request on the unoccupied `w2`, remains `parallel: true`, records `lane_sessions: [w2]`, and real `lane_auth.json` evidence contains only authenticated lane 2.
- Sparse-lane fail-closed regression: the same targeted inventory command passed 1/1 with 2 skipped.
- P0-B canonical mtime regression: the same targeted reconciler command passed 1/1 with 47 skipped; the stale file remains uncommitted, then the `10:05` update is admitted as attempt 2 after the `10:00` dispatch.
- Affected integration/unit matrix: `npx vitest run skills/qa-browser-test/scripts/test/coverage-contract/v3StaggeredSlotFill.test.mjs skills/qa-browser-test/scripts/test/coverage-contract/v3InventoryLaneDispatch.test.mjs skills/qa-browser-test/scripts/test/coverage-contract/v3PoolSelection.test.mjs skills/qa-browser-test/scripts/test/coverage-contract/v3ExecutionDispatchOrdering.test.mjs skills/qa-browser-test/scripts/test/unit-commit/reconciler.test.mjs` — 5 files, 63 tests passed.
- A1: exact command — 3 files, 150 tests passed.
- A2: exact command — 4 files, 61 tests passed.
- A3: exact command — 4 files, 78 tests passed.
- A4 documentation: exact two-file Vitest command — 2 files, 41 tests passed.
- Structure: `npm run ratchet:qbt` — `OK — no ratchet regressions, all violations assigned.`
- First and only full repository command: `npm test` — exit 0; Vitest 1,953 files passed / 1 skipped and 22,471 tests passed / 12 skipped; isolation 12 suites passed; Bats 164 passed; cleanup 13 passed. No second full run was started.

### Self-review

- Confirmed capacity and identity come from one event/dispatch plan: event-ordered active starts still reduce pool capacity, while their exact generation-matched ledger records freeze occupied sessions. No new mutable lane store was introduced.
- Confirmed an active `w1` plus one free slot emits/authenticates `w2`; the manifest request environment and prompt share that literal session, and the new ledger row is written from the emitted request itself.
- Confirmed genuinely serial v3 dispatch remains on the shared base only when there is no active sibling and the pool is lane-limited/one-unit; staggered fallback to the shared base is rejected.
- Confirmed sparse inventory authentication receives the active and replacement unit requirements, authenticates only the assigned lane number, and fails closed before manifest emission when the lane is unavailable or authentication requests serial fallback.
- Confirmed generic admission uses the same `observeOutput` dispatch fence as recorded lifecycle admission. The comparison is strict `mtime < dispatch`, so a genuinely post-dispatch canonical write remains valid; attempt-fenced outputs receive the same defense in depth.
- Confirmed scope stayed within the two P0 blockers. No P1 observation, Minor CLI help, Stage 3/4, QPO, dependency, documentation, or runtime behavior was changed. Modified production modules are 63, 72, 196, and 69 lines; functions remain within the repository ratchet.

### Concerns

None known within Fix round 4 scope. The full suite preceded only this report's outcome substitution; no production or test file changed after the one full run.

## Fix round 5

### Changes

- Ordered staggered v3 inventory units by their recorded `wN` lane rather than by active-first lifecycle order. An active sibling on `w2` plus a replacement on free `w1` now presents the replacement as lane 1 and the active unit as lane 2, while the already-working active-`w1`/free-`w2` direction is unchanged.
- Made sparse inventory admission validate the exact lane-to-unit assignment, not only the numeric effective lane count. A selected free lane whose inventory assignment belongs to an active sibling now rejects before authentication or manifest emission, and a staggered selection cannot take the serial `laneCount: 1` early return.
- Required authentication evidence for every selected sparse lane. An empty or wrong-lane `parallel` response no longer passes through vacuous `every()` truth.
- Threaded the same explicit inventory root and lane-aligned runnable units into `ensureLanesAuthed`, so the login boundary cannot recompute a different active-first account mapping after the dispatch boundary validated the correct mapping.

### Files changed

- Production: `skills/qa-browser-test/scripts/lib/coverage-contract/v3PoolSelection.mjs`
- Production: `skills/qa-browser-test/scripts/lib/coverage-contract/v3InventoryLaneDispatch.mjs`
- Production: `skills/qa-browser-test/scripts/lib/browser-session/ensureLanesAuthed.mjs`
- Tests: `skills/qa-browser-test/scripts/test/coverage-contract/v3StaggeredSlotFill.test.mjs`
- Tests: `skills/qa-browser-test/scripts/test/coverage-contract/v3InventoryLaneDispatch.test.mjs`
- Tests: `skills/qa-browser-test/scripts/test/coverage-contract/v3PoolSelection.test.mjs`
- Tests: `skills/qa-browser-test/scripts/test/browser-session/ensureLanesAuthed.test.mjs`

### TDD RED evidence

1. Before any production edit, ran the actual emitted-manifest/inventory inverse regression:

   `npx vitest run skills/qa-browser-test/scripts/test/coverage-contract/v3StaggeredSlotFill.test.mjs -t "refuses a free w1 manifest when inventory only satisfies the active w2 unit"`

   RED: exit 1; 1 failed / 1 skipped. The received outcome was `{ message: "spawn", signal: "SpawnSignal", manifestExists: true, authenticationExists: false }`, rather than an unavailable-lane rejection with no manifest. This proved the unauthenticated/incompatible `w1` request was actually emitted.

2. Before production edit, ran the inverse pure lane-order regression:

   `npx vitest run skills/qa-browser-test/scripts/test/coverage-contract/v3PoolSelection.test.mjs -t "orders inventory units by their exact wN lane when the active unit occupies w2"`

   RED: exit 1; 1 failed / 4 skipped. `inventoryUnits` was `['active', 'replacement']` instead of lane-ordered `['replacement', 'active']`.

3. Before production edit, ran the exact lane-to-unit inventory regression:

   `npx vitest run skills/qa-browser-test/scripts/test/coverage-contract/v3InventoryLaneDispatch.test.mjs -t "rejects a free lane whose inventory assignment belongs to an active unit"`

   RED: exit 1; 1 failed / 3 skipped. Two active-compatible users made the numeric availability 2, so the request resolved and authenticated lane 1 for `active-user-1` instead of rejecting the replacement's unmatched lane.

4. Before production edit, ran the missing exact-authentication regression:

   `npx vitest run skills/qa-browser-test/scripts/test/coverage-contract/v3InventoryLaneDispatch.test.mjs -t "rejects when authentication omits the exact selected sparse lane"`

   RED: exit 1; 1 failed / 4 skipped. An empty `parallel` lane result resolved because the previous `every()` check was vacuously true.

5. Before production edit, ran the authentication recomputation regression:

   `npx vitest run skills/qa-browser-test/scripts/test/browser-session/ensureLanesAuthed.test.mjs -t "authenticates a sparse lane from the caller lane-aligned inventory units"`

   RED: exit 1; 1 failed / 27 skipped. Lane 1 authenticated `active-user` instead of the caller-aligned `replacement-user` because the explicit inventory root and runnable units were ignored.

### GREEN and verification

- Required inverse emitted-manifest regression: the same targeted command passed 1/1 with 1 skipped; the run rejects before `spawn_manifest_exec_batch.json` or `lane_auth.json` is written.
- Supporting lane selection/inventory/auth suite: `v3PoolSelection`, `v3InventoryLaneDispatch`, and `ensureLanesAuthed` — 3 files, 38 tests passed.
- Existing and inverse staggered integration: `v3StaggeredSlotFill.test.mjs` — 2/2 passed, preserving active-`w1`/free-`w2` while rejecting active-`w2`/unsupported-free-`w1`.
- Final affected matrix: `npx vitest run skills/qa-browser-test/scripts/test/coverage-contract/v3StaggeredSlotFill.test.mjs skills/qa-browser-test/scripts/test/coverage-contract/v3InventoryLaneDispatch.test.mjs skills/qa-browser-test/scripts/test/coverage-contract/v3PoolSelection.test.mjs skills/qa-browser-test/scripts/test/coverage-contract/v3ExecutionDispatchOrdering.test.mjs skills/qa-browser-test/scripts/test/unit-commit/reconciler.test.mjs` — 5 files, 67 tests passed.
- Exact authenticator boundary on the final production shape: targeted `ensureLanesAuthed` command — 1 passed / 27 skipped.
- A1: exact three-file command — 3 files, 150 tests passed.
- A2: exact four-file command — 4 files, 61 tests passed.
- A3: exact four-file command — 4 files, 78 tests passed.
- A4 documentation: exact two-file command — 2 files, 41 tests passed.
- Structure: `npm run ratchet:qbt` — `OK — no ratchet regressions, all violations assigned.`
- Diff hygiene: `git diff --check` — exit 0.
- First and only full repository command: `npm test` — exit 143 during the Vitest gate before Vitest printed test counts; the isolation, Bats, and cleanup gates were not reached. The run was not retried. Immediate read-only process inspection showed a concurrent shared-host command explicitly killing several full-suite/Vitest PIDs before starting a separate main-checkout Vitest run, so the termination is consistent with external process interference rather than a reported assertion failure. No production or test file changed after this single full-suite attempt; only this report was appended.

### Self-review

- Confirmed the lane menu is deterministic and every selected free lane is the earliest unoccupied lane, so sorting active plus replacement units by their literal session preserves `selectedUnits[lane - 1]` for every selected `wN` without mutable lane state.
- Confirmed active `w2` plus free `w1` produces inventory order replacement/active; active `w1` plus free `w2` remains active/replacement. The emitted prompt, request environment, manifest lane list, and dispatch ledger continue to use the exact same selected session.
- Confirmed inventory absence still permits the existing explicit-environment credential path; exact assignment validation applies when an inventory selection exists. When it exists, both lane number and `unit_id` must match before authentication.
- Confirmed a staggered request never uses the true-serial early return, serial/shared-base behavior with no active sibling remains unchanged, and incomplete authentication evidence fails closed.
- Confirmed the authentication boundary reuses the exact repository and runnable-unit ordering already validated by dispatch rather than rereading the full manifest in a different order.
- Confirmed no P1 observation, Minor CLI help, Stage 3/4, QPO, dependency, documentation contract, or unrelated runtime behavior changed. Production modules remain at 72, 88, and 200 lines; the QBT ratchet passes.

### Concerns

No known functional concern within Fix round 5. The only incomplete verification is the externally terminated first-and-only full repository run described above; all focused, affected-matrix, Stage 2, documentation, and structural gates completed successfully.
