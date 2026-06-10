Verdict: PASS

Subagent: sonnet
Source: Fallback used: direct entry-point exercise (Skill verify unavailable — pure-logic module with no runnable app surface)
Entry point exercised: vitest sweep (18 test files, 231 tests) + /tmp/plan-b-smoke.mjs direct module invocation

Observed behavior:

  - Fenced-promote: stale-generation (presentGenerations:[1], current:2) → {promote:false,reason:'current_generation_absent'}; current gen (presentGenerations:[1,2], current:2) → {promote:true,generation:2}. Proven by `unitContainer.test.mjs` (14 tests) + smoke script `selectPromotableAttempt` section.

  - Back-compat (generation=1/no-attempts): `atomicUnitCommit.test.mjs` 37 tests pass including legacy-path tests; `unitContainer.test.mjs` covers attemptDir gen=1 path. Serial commit path unchanged.

  - Unique finding_id = <unit_id>:<gen>:<seq>: smoke script → `scenario-01:1:0` and `scenario-01:1:1` are distinct; `generation:0` throws "Invalid generation". `findingId.test.mjs` (7 tests) covers seq uniqueness and AF-* namespace separation.

  - consolidator.groupAndSort keeps captured_at as sort key: `consolidator.test.mjs` (16 tests) pass; sort behavior unchanged per test assertions.

  - markSynced/markPromoted/syncFindings/buildSyncReport on finding_id; no double-promote on shared captured_at: `findingsSync.test.mjs` (25 tests) pass, including re-run/duplicate captured_at scenario.

  - Back-fill stamps finding_id on pre-existing records; no AF-* collision: `findingBackfill.test.mjs` (4 tests) pass; id format `<unit>:<gen>:<seq>` is structurally distinct from `AF-*`.

  - close+verify-gone: classifyVerifyGone({session:'qa-r-w1', listStdout:'qa-r-w10\n'}) → {gone:true} (word-boundary correct). `laneRecovery.test.mjs` (7 tests) pass; never references kill-all.

  - commitUnit + events.jsonl append both acquire .commit.lock; released on error path; stale lock reclaimable: `commitLock.test.mjs` (13 tests including fault-injection/reclaim paths) + `eventsLogger.test.mjs` (20 tests) pass. Smoke script confirmed live foreign-host holder (2 min mtime, 35 min maxAge) → {stale:false,reason:'held'} (F2: not stolen).

  - F2 fix verified: same-host dead pid 999999999 with fresh mtime (5s) → {stale:true,reason:'dead_pid'} (dead-pid check fires BEFORE age check as required).

  - Concurrency stress test (C4): `commitConcurrency.test.mjs` (2 tests, 316ms) — test 1: two in-process concurrent commits on distinct scenarios produce events.jsonl with both scenario_end events and no lost updates, .commit.lock absent after completion. Test 2: two SEPARATE Node processes genuinely overlapping on the lockfile both exit 0 and events.jsonl contains both scenario-c and scenario-d scenario_end events with no corruption.

  - findings_captured derived from per-scenario file (not shared before/after delta): `atomicUnitCommit.test.mjs` covers findings_captured path; `reconciler.test.mjs` (15 tests) pass.

  - Plan A no-regression (errorSignal, productDefect, defectFingerprint, errorChannel, productDefectStore): all 5 suites pass (30 tests total).

  - Full sweep: 18 test files, 231 tests, 0 failures.

Failures: none
