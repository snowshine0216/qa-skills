# Handoff — qa-browser-test Phase 1, after Plan B (parallel-safety contracts)

**For:** a fresh session continuing with **Plan C** (sessions + scheduler + executor wiring + live adapter)
and **Plan D** (eval harness). **Written:** 2026-06-10 (autodev spec-mode run close-out).

## ✅ STATUS: Plan B DONE and merged to the feature branch

- **Merged:** item 001 squash `f38c5988` via PR [#261](https://github.com/xuyin_mstr/qa-skills/pull/261) into
  `autodev/qa-browser-parallel-safety-feature`.
- **Final PR:** [#262](https://github.com/xuyin_mstr/qa-skills/pull/262) `autodev/qa-browser-parallel-safety-feature` → `main`
  (merge status recorded in `final-pr.md`).
- **Version:** 0.15.15.0. Full vitest suite green (4854/4854). Pre-existing `tests/bash/eks-env-doctor.bats`
  cases 4–5 fail on `main` too (eks-env skill, unrelated).
- Plan-A C-Cap pure logic (errorSignal/productDefect/defectFingerprint/errorChannel/productDefectStore)
  was merged earlier in v0.15.14.0 and is unregressed.

## What Plan B shipped (the primitives Plan C consumes)

| Primitive | Where | Plan C uses it for |
|-----------|-------|--------------------|
| `withCommitLock(runDir, fn, opts)` + pure `staleLockDecision` | `skills/qa-browser-test/scripts/lib/commitLock.mjs` | already wraps `commitUnit` + `eventsLogger.appendEvent` + `reconcileFromDisk`. **Invariant: lock `maxAge`/`timeout` (35 min) MUST stay ≥ the longest in-lock subprocess (`runFindingsSync` = 30 min). If Plan C adds anything slower inside the lock, raise both.** Non-reentrant — pass `{ locked: true }` to any append/reconcile reachable while the lock is held. |
| `attemptDir`/`attemptResultPath`/`attemptScreenshotsDir`/`assertGeneration`/`selectPromotableAttempt` | `skills/qa-browser-test/scripts/lib/unitContainer.mjs` | the scheduler writes each (re)dispatch to `scenarios/<id>/attempts/<gen>/`; `commitUnit` already promotes only the current generation. Pin `QA_BROWSER_SCREENSHOT_DIR` per lane to `attemptScreenshotsDir(...)`. |
| `closeAndVerifyGone({session, exec})` + pure `classifyVerifyGone` | `skills/qa-browser-test/scripts/lib/laneRecovery.mjs` | on dispatch timeout: call this (it runs `playwright-cli close` then `list` as the oracle, **never** `kill-all`), then increment `generation` and redispatch into a fresh `attempts/<gen>/`. Liveness is orchestrator-observed — no heartbeat. |
| `mintFindingId` / `backfillFindingIds` | `findingId.mjs` / `lib/strategy-test/findingBackfill.mjs` | identity is committer-assigned `<unit_id>:<gen>:<seq>`; back-fill is wired into `syncFindings` + `finalizeRun`. |
| `commitUnit({..., generation})` | `atomicUnitCommit.mjs` | accepts `generation` (default 1); counts `findings_captured` from the per-scenario file. |

## Plan C — sessions + scheduler + executor wiring (NOT started)
Scope (R4 spec §6.1 + the Plan C sibling line at `docs/superpowers/plans/2026-06-10-qa-browser-test-phase1-defect-detection.md:734`):
1. **Stage-5.5 lane preflight:** open N per-lane browsers `qa-<run>-w1..wN` (default 4, cap 5) on the one
   canonical `/edit`; verify N concurrent editors **and** 2 concurrent scratch Save-As. Fall back to fewer
   lanes/serial on failure (reported); if Save-As fails, disable the Phase-2 persistence probe.
2. **Per-lane sessions + round-robin scheduler** (`skills/ci-batch-report/scripts/sliding-semaphore.mjs`
   caps fan-out). **Keep** the prerequisite-capability gate (`subObjectV1.mjs:162-167`); drop only the
   chapter-asc *ordering* (`:157-161`). Wire `closeAndVerifyGone` + generation increment into redispatch.
3. **The live capability adapter** — the first task. Record real `playwright-cli console`/`network` JSON,
   then write the normalizer into `ErrorSignal`. **READ Plan A's verification first** (below) — the shape
   exists nowhere as JSON and the adapter must construct it.
4. **C3 + simple-C2 executor-prompt wiring** (live console/network read loop + undo/residual/config probes).
5. Disable the repo-root cross-lane screenshot sweep under parallel (flag-gated; `screenshotAuditor.mjs:130-132`).

### Plan C MUST absorb these Plan-A verification findings (already in `TODOS.md`)
From `docs/2026-06-10-qa-browser-defect-detection/HANDOFF-verification.md` + `verification/VERIFICATION-VERDICT.md`:
- `ErrorSignal` exists **only as a target** — `console`/`network` emit plain **text**, there is **no network
  log file**, `ts` is **absent**. Build the shape via the structured `run-code`/`page.on(...)` path, not text-parsing.
- **Nit #1 re-scoped:** connection-refused = `status: null` (NOT `0`); CLI `:0` is the source *lineNumber*.
- **Amendment A (P1):** cross-channel collapse needs status reconciliation (parse `status of (\d{3})` from console prose, or drop console resource-error dupes and trust the network channel).
- **Amendment B (P1/P2 security):** `redactEvidence` leaks the MSTR `?authToken=` URL query param — add a query-param rule before persisting evidence.
- Nits #3/#4/#5 (redact-object silent-skip, corrupt-JSONL abort, `channels` Set serialization) — all in `TODOS.md`.
- Item #5 (MSTR T1 trace capture) was blocked on a missing BCED report/build — time-sensitive (capture the 11 BCED-4819 positives on the defective build **before** the High fix PRs merge).

## Plan D — eval harness (NOT started)
Replace the stub `benchmarks/adapter.mjs`; state-sequenced T1 trace-replay over the Plan-A detection logic;
live-golden + holdout scaffolding. See R4 spec §6.10 + §13.

## Carry-forward / open nits (not blockers)
- **Make `commitUnit` incremental BEFORE raising the lane cap or N≫72** — it is O(N) per commit
  (`reconcileFromDisk` + `aggregateRunUsage` read all scenarios/sidecars); ~1–3% of wall-clock at N=72 (fine),
  but it must be incremental before the cap goes up (R4 §6.3).
- Other `eventsLogger` wrappers (`appendStartEvent`/`appendProgressEvent`/`appendSpawnEvent`/`appendObjectStartEvent`/
  `appendScenarioStartEvent`) don't accept `{ locked }`. None are called under the lock today, but if Plan C
  emits one while holding the lock it will self-deadlock — add the `opts` passthrough when wiring those paths.
- Optional: first qa-browser-test ADR capturing the commit-lock decision + the maxAge invariant (see `doc-sync.md`).

## Key files
- Run record: this dir (`MASTER-SPEC.md`, `items/001-spec.md`, `items/001-plan.md`, all verdict files, `PROGRESS.md` final block).
- Design source of truth: `docs/superpowers/specs/2026-06-10-qa-browser-test-parallel-exploratory-design.md` (§6.1 = Plan C, §6.10/§13 = Plan D).
- Plan A handoff/verification: `docs/2026-06-10-qa-browser-defect-detection/HANDOFF-verification.md`.

## How to start the next session
`/autodev` with: "Write and implement **Plan C** for qa-browser-test Phase 1 (sessions + scheduler + executor
wiring + live capability adapter)." Plan C is spec-shaped → spec mode. It should read this handoff, the R4 §6.1,
and Plan A's verification verdict first; do the **live adapter capture task first** (time-sensitive).

> Note: the repo-root `HANDOFF.md` is a **separate, stale** handoff (BCFR-3695 Stage-5 object creation, run
> "Downloads", dated 2026-04-25) — unrelated to Plan B/C/D and intentionally left untouched.
