# Spec — qa-browser-test Phase 1, Plan B: parallel-safety contracts

> **Provenance.** Authored by the autodev orchestrator (spec mode) from the user's invocation
> scope + the two design sources below. This is the "user-provided spec" for spec-mode purposes;
> grill is pre-completed (⏭️) and will not run. `writing-plans` consumes this verbatim.
>
> **Design sources (read both before planning):**
> - Sibling-plans summary: `docs/superpowers/plans/2026-06-10-qa-browser-test-phase1-defect-detection.md:732-733` (Plan B line)
> - R4 design detail: `docs/superpowers/specs/2026-06-10-qa-browser-test-parallel-exploratory-design.md` — **§6.2 Fenced recovery**, **§6.3 Single-writer commit + per-scenario ownership**, §4 Principles (2,5,8,9), §7 Phase-1 step-1 (C-Iso + C-Fence), §8 Fallback, §9 Scope, §10 Risks, §13 validation (parallel-equivalence gate).

## 1. Goal

Make the qa-browser-test run-directory bookkeeping **safe for concurrent (multi-lane) scenario
execution** — *without* introducing the scheduler/sessions that drive concurrency (that is Plan C).
Plan B lands the four **parallel-safety contracts** as correctness/identity/locking primitives that
are (a) **back-compatible with today's serial executor** and (b) the foundation Plan C wires into a
real round-robin, per-lane run.

The single behavioral north star (from §13): **the same 72-scenario run must produce identical
verdicts whether executed 1-lane or N-lane, and a forced lane-kill must recover the same verdict.**
Plan B makes that *possible* by removing every shared-mutable-state and last-writer-wins hazard in
the commit/finding path.

## 2. The four contracts (scope)

### C1 — Per-scenario artifact ownership under `attempts/<gen>/`
Each (re)dispatch of a scenario owns an isolated **staging** directory
`scenarios/<id>/attempts/<gen>/` (and the object equivalent) into which the subagent writes
`result.json`, `findings.jsonl`, `product_defects.jsonl`, and `screenshots/`. The lock-guarded
committer **promotes only the current generation's attempt** to the canonical
`scenarios/<id>/result.json`. Canonical artifacts are immutable until the committer promotes
(Principle 8). Each lane/attempt pins `QA_BROWSER_SCREENSHOT_DIR` to **its own attempt dir** so
screenshots never land in a sibling's space or the repo root.

- **Today:** `commitUnit` (`skills/qa-browser-test/scripts/lib/atomicUnitCommit.mjs:23`) reads
  `scenarios/<id>/result.json` directly; the subagent writes there directly; there is no attempt
  dir and no generation.
- **Change:** introduce `attempts/<gen>/` staging path helpers (extend `unitContainer.mjs`);
  `commitUnit` reads the current-generation attempt and **fenced-promotes** it to canonical;
  screenshot handling reads from the attempt dir.
- **Back-compat:** `generation` defaults to `1`; a run with no `attempts/` dir (legacy / current
  serial flow) must still commit by falling back to the canonical path. The N=1, gen=1 path must be
  behaviorally identical to today.

### C2 — `finding_id` identity + lockstep re-key (keep `captured_at` as the sort key) + back-fill
Today findings are identified by `captured_at` (a timestamp), which is **not unique** under
parallelism (two lanes can capture in the same millisecond; back-filled findings share stamps).
Introduce a unique **`finding_id = <unit_id>:<gen>:<seq>`** assigned by the committer, and re-key
every identity consumer from `captured_at` → `finding_id` **in lockstep**, while **keeping
`captured_at` as the chronological sort key** in `consolidator.groupAndSort` (finding_id is not
chronological).

Re-key sites (all four must move together — a partial re-key corrupts sync/promotion bookkeeping):
- `lib/strategy-test/findingSchema.mjs` — **stop stripping unknown fields**
  (`validateFindingPayload` currently copies only the 8 required fields, dropping everything else,
  `:26-35`); allow/carry `finding_id` (+ severity passthrough). `captured_at` stays required.
- `lib/strategy-test/consolidator.mjs` — **return contract** re-key: `promotedFindings`
  (currently an array of `captured_at`, `:138`) and `skippedFindings`
  (`{captured_at, reason}`, `:114,:126`) become keyed by `finding_id`. **`groupAndSort` keeps
  `captured_at` as the sort comparator (`:36-44`) — do not change the sort.**
- `lib/strategy-test/findingsSync.mjs` — `markSynced`/`markPromoted` match on `finding_id`
  instead of `captured_at` (`:35-59`); `buildSyncReport` candidate/skipped keys + `syncFindings`
  `unsyncedAts`/`already_promoted` re-key (`:77-130`).
- `lib/strategy-test/sessionRunner.mjs` — `finalizeRun`'s `markPromoted(runDir, plan.promotedFindings)`
  call site (`:409`) moves in lockstep (it passes the now-`finding_id` array into the now-`finding_id`
  matcher; `captureFinding` at `:132` writes per-unit and carries `finding_id`).
- **Back-fill:** a one-pass migration stamps `finding_id` onto any pre-existing finding records that
  lack it, so re-keyed matchers don't silently drop legacy rows. The id namespace must **not collide
  with QPO's `AF-*` finding ids** (namespace the qa-browser ids distinctly).
- `findings_captured` is counted from the **per-scenario** file, never a shared delta
  (today `atomicUnitCommit.mjs:124` derives it from `findingsAfter - findingsBefore` against a
  shared strategy-test file; `findingsTracker.mjs` reads the shared file).

### C3 — Fenced recovery (`close` + verify, generation)
Recovery is **fenced and actor-aware** (Principle 8). On a dispatch timeout the orchestrator:
1. runs `playwright-cli -s=<lane> close` **then `playwright-cli list` to assert the session is gone**
   (`kill` does not exist; `kill-all` is **forbidden** — it would nuke sibling lanes),
2. increments `generation`, and
3. redispatches into a fresh `attempts/<gen>/`.

**Fenced promote:** only the current-generation attempt is promoted to canonical
`scenarios/<id>/result.json`; stale-generation attempts are never promoted (so a slow zombie from a
prior generation can't corrupt the canonical record). Liveness is **orchestrator-observed** (dispatch
wall-time + subagent return/timeout) — **no subagent heartbeat**.

Plan B delivers this as a **standalone, unit-testable recovery primitive** (a `close`+verify-gone
helper with injectable exec, plus generation increment + fenced-promote logic in the commit path).
Plan C calls it from the real scheduler. No canonical object is ever saved by a scenario, so
redispatch cannot corrupt shared state.

### C4 — `flock` single-writer commit
**Single-writer bookkeeping enforced by an OS lock, not orchestrator discipline** (Principle 9).
`commitUnit` acquires an exclusive lock on `<runDir>/.commit.lock` around the **whole** commit
(append `scenario_end`/`object_end`, `reconcileFromDisk`, `aggregateRunUsage`, screenshot handling,
findings/defects merge, fenced promote). The `mark-scenario-dispatched` `events.jsonl` append takes
**the same lock** (today `eventsLogger.appendEvent` is a racy read-modify-write, `:30-35`).
`task.json`/`run.json` writes become atomic (already use `writeJsonAtomic`; verify atomicity holds
and is lock-guarded where they participate in the commit).

- The lock must be a real **inter-process** exclusive lock (survives across the separate subagent /
  CLI processes), released on success **and on error/throw**, with a stale-lock reclaim so a crashed
  committer doesn't deadlock the run.
- **O(N²) note (carry forward, do not fix here):** each commit is O(N) (`reconcileFromDisk` reads all
  scenarios; `aggregateRunUsage` reads all sidecars). At N=72 the serial section is ~1–3% of
  wall-clock — acceptable for Phase 1. Document that `commitUnit` must be made incremental **before**
  raising the lane cap or N≫72; do not make it incremental in Plan B.

## 3. Acceptance criteria

Functional:
- [ ] A scenario subagent writes only to `scenarios/<id>/attempts/<gen>/`; `commitUnit` promotes the
      current generation to `scenarios/<id>/result.json`. A **stale-generation** attempt present on
      disk is **not** promoted (fenced-promote unit test).
- [ ] `generation` defaults to 1; a legacy run dir with **no** `attempts/` produces the **same**
      committed `meta.json`/`result.json`/`run_usage.json` as before (back-compat regression test).
- [ ] Every committed finding carries a unique `finding_id = <unit_id>:<gen>:<seq>`; two findings
      with identical `captured_at` get **distinct** ids and are both retained.
- [ ] `consolidator.groupAndSort` still orders within a destination by `captured_at` (then
      fingerprint) — **unchanged** sort behavior, proven by an explicit test.
- [ ] `markSynced`/`markPromoted`/`syncFindings`/`buildSyncReport` operate on `finding_id`; a re-run
      does not double-promote and does not drop findings that share a `captured_at`.
- [ ] Back-fill stamps `finding_id` on pre-existing records lacking it; ids do not collide with
      `AF-*`.
- [ ] `close`+verify-gone helper: returns success only after `playwright-cli list` confirms the
      session is absent; **never** calls `kill-all`; reports (does not silently swallow) a session
      that won't close.
- [ ] `commitUnit` and the `events.jsonl` append both acquire `<runDir>/.commit.lock`; the lock is
      released on the error path (a thrown commit still frees the lock); a stale lock is reclaimable.
- [ ] Concurrency stress test: ≥2 concurrent `commitUnit` calls on distinct scenarios in one run dir
      produce a consistent `reconcile`/`run_usage`/`events.jsonl` with **no lost updates** (the
      failure mode this plan exists to prevent).
- [ ] `findings_captured` is derived from the per-scenario file, not a shared before/after delta.

Quality / process:
- [ ] TDD throughout (red → green → refactor); pure logic unit-tested with real values; lock and
      `close`+verify covered by tests with injected exec / real temp dirs (`mkdtempSync`); a
      subprocess smoke test exercises any new CLI entry path.
- [ ] Functional-core/imperative-shell style per repo CLAUDE.md: pure transforms (id minting,
      re-key maps, promote selection) separated from I/O (lock, fs, exec).
- [ ] Full repo suite stays green (`npm test`), and the touched module suites pass in isolation.
- [ ] No regression to Plan A's merged C-Cap modules (`errorSignal`, `productDefect`,
      `defectFingerprint`, `errorChannel`, `productDefectStore`).

## 4. Constraints & key decisions for the plan phase

1. **`flock` portability.** The design says "flock", but the dev platform is macOS (darwin) which
   ships **no `flock(1)`**, and Node's `fs` exposes no `flock()` syscall. The plan must choose a
   portable **inter-process** exclusive lock and justify it. Recommended default: an `O_EXCL`
   lockfile mutex (`fs.open(lockPath, 'wx')`) with bounded retry/backoff + stale-lock reclaim (PID +
   mtime), implemented as a small reusable helper with NO new npm dependency, matching the repo's
   minimal-deps / native-`fetch` posture. (A vendored `proper-lockfile`-style mkdir mutex is an
   acceptable alternative if justified — but prefer zero new deps.) Whatever is chosen, it must be
   the **same** lock object for `commitUnit` and the `events.jsonl` append.
2. **Lockstep re-key is atomic across the four sites.** Do not land a partial re-key — `findingSchema`
   passthrough, `consolidator` return contract, `findingsSync` matchers, and `sessionRunner.finalizeRun`
   call site move in one coherent change set (may be multiple commits, but the suite must be green at
   each, and no commit may leave a mixed `captured_at`/`finding_id` matcher).
3. **`captured_at` stays the sort key.** Re-keying identity must not change chronological ordering.
   This is an explicit, separately-tested invariant.
4. **Back-compat first.** Generation=1 / no-`attempts` / single-attempt must reproduce today's
   outputs exactly. The current executor is serial (Plan A merged, parallel is Plan C) — Plan B must
   not break the serial path.
5. **Cross-skill blast radius.** Four of the touched files live in `lib/strategy-test/` (shared with
   other consumers). Re-keying their public contracts requires updating **all** callers + their tests
   (`consolidator.test.mjs`, `findingsSync.test.mjs`, `sessionRunner.test.mjs`, `findingSchema.test.mjs`,
   plus any qa-browser-test consumers of these return shapes). Inventory callers before changing a
   signature.
6. **Screenshot dir pinning** belongs to C1 (per-attempt ownership). The "disable the repo-root
   cross-lane sweep under parallel" behavior (`screenshotAuditor.mjs:130-132`) may be added **behind a
   parallel flag that defaults off**, since "parallel" is Plan C's switch — do not change serial
   sweep behavior in Plan B.

## 5. Non-goals (explicitly Plan C / D / Phase 2 — do NOT touch)

- **Per-lane sessions, Stage-5.5 preflight, round-robin scheduler, `--lanes N`** → Plan C (§6.1).
  Plan B provides the recovery/lock primitives the scheduler *will* call; it does **not** add the
  scheduler or open multiple browsers.
- **The live capability adapter / `ErrorSignal` from real `playwright-cli console`+`network`** →
  Plan C (and the verification amendments). Plan B is **independent of the verification findings**.
- **MSTR T1 trace capture** → out (time-sensitive capture task, not a contract).
- **C3 detection logic wiring, C2 adversarial probes in the executor prompt** → Plan C.
- **C1 invariant oracle, in-place persistence probe (scratch Save-As)** → Phase 2 (§6.7, §6.8).
- **Eval harness / benchmarks adapter** → Plan D.
- **Making `commitUnit` incremental** → deferred (carry the O(N²) note forward only).
- **`subObjectV1` chapter-ordering drop** and **`parseTestProgress` generation parsing** → these are
  scheduler concerns; leave for Plan C unless a primitive here strictly requires a read-only touch.

## 6. Files in scope (expected; planner confirms exact set)

qa-browser-test (`skills/qa-browser-test/scripts/lib/`):
- `atomicUnitCommit.mjs` — flock wrap + generation + fenced promote + per-attempt read.
- `eventsLogger.mjs` — `appendEvent` under the shared lock (kill the racy read-modify-write).
- `unitContainer.mjs` — `attempts/<gen>/` path helpers.
- `reconciler.mjs`, `runUsageAggregator.mjs`, `findingsTracker.mjs` — consume per-attempt /
  per-scenario inputs; `findings_captured` from per-scenario file.
- `screenshotAuditor.mjs` — per-attempt screenshot dir; flag-gated sweep disable (default off).
- `sessionName.mjs` — lane-aware session naming **only if** the `close`+verify helper needs it
  (otherwise leave to Plan C).
- **New:** a single-writer lock helper + a `close`+verify-gone recovery helper (location TBD by
  planner: `skills/qa-browser-test/scripts/lib/` or `lib/` if reused).

strategy-test (`lib/strategy-test/`):
- `findingSchema.mjs`, `consolidator.mjs`, `findingsSync.mjs`, `sessionRunner.mjs` — the four
  re-key sites + back-fill.
- `bin/strategy-test-run` — only if a captureFinding/finalize signature it forwards changes.

Tests mirror each touched source file under the repo's `test`/`tests` conventions.
