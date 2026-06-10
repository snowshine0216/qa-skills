Verdict: FAIL (ship-time review — pre-push; routed to fix before PR opens)

Source: /ship steps 8+9 — pr-review-toolkit:code-reviewer + silent-failure-hunter + adversarial (3 parallel subagents)
Diff reviewed: `git diff autodev/qa-browser-parallel-safety-feature...HEAD`

The review found blockers in the commit lock (C4) that defeat its purpose under the very
concurrency it exists to enable, plus a data-loss path and a false-confidence test. Per
references/ship.md ("/ship review can demand fixes before push"), the PR is NOT opened yet —
these route through a fix round, then re-review, then push + open PR, then the clean verdict is
captured into 001-review.md.

## Consolidated findings (deduped across 3 reviewers)

### Blocker / latent — MUST fix before push

- **F1 — Lock escape on `open()` success + `writeFile()` failure.** (code-reviewer P0, silent-failure-hunter P0, adversarial #1)
  In `withCommitLock`, if `open(lockPath,'wx')` succeeds (lockfile created) but `fh.writeFile(...)`
  throws a non-EEXIST error (ENOSPC/EIO), `catch` re-throws → exits the `while` loop → **bypasses the
  `try/finally`** → leaked fd + stranded lockfile (recoverable only via stale-reclaim).
  Fix: wrap open+writeFile so a writeFile failure closes+unlinks the just-created lock before rethrowing.

- **F2 — Stale-reclaim `maxAge` (60s) << legitimate critical-section worst case (`runFindingsSync` 30 min).** (adversarial #2, amplified)
  `commitUnitLocked` runs `runFindingsSync` (spawnSync, `SYNC_FINDINGS_TIMEOUT_MS = 30*60*1000`) **inside the lock**.
  `DEFAULT_MAX_AGE_MS = 60_000`, `DEFAULT_TIMEOUT_MS = 30_000`. So a healthy committer holding the lock
  during a slow sync (>60s) has its **live** lock judged `expired` and **stolen** by another committer →
  two writers in the critical section (lost updates / corruption); waiters also hit LOCK_TIMEOUT (30s).
  This breaks the C4 single-writer guarantee for the parallel use case it exists to provide.
  Fix: raise `DEFAULT_MAX_AGE_MS` + `DEFAULT_TIMEOUT_MS` to comfortably exceed the in-lock subprocess
  ceiling (≥ findingsSync timeout + margin), keeping fast same-host dead-pid reclaim for genuine crashes.
  Document the invariant: lock maxAge ≥ the longest in-critical-section subprocess timeout.

- **F3 — `tryReclaim` swallows non-ENOENT `stat`/`unlink` errors.** (silent-failure-hunter P0 ×2)
  On EACCES/EIO/EROFS (e.g. an NFS run dir flipping read-only — the exact shared-FS scenario this lock
  targets), reclaim silently no-ops and the loop spins to LOCK_TIMEOUT with zero diagnostic.
  Fix: treat ENOENT as "gone" (benign); log + surface other errors instead of swallowing.

- **F4 — `finally` `close`/`unlink` failures swallowed with no logging.** (silent-failure-hunter P0)
  A stranded lock leaves no operator diagnostic. Fix: log close/unlink failures in `finally` before
  continuing (must NOT rethrow from finally).

- **F5 — `findings.jsonl` finding_id stamp write is non-atomic.** (adversarial #3, silent-failure-hunter P1)
  `commitUnitLocked` stamps finding_id and writes with `writeFile` (not the codebase's atomic
  temp+rename). A crash mid-write truncates the file; the next read's per-line `JSON.parse` catch
  silently drops the malformed lines → lost findings. Fix: use the atomic writer (writeJsonAtomic/writeTextAtomic style).

- **F6 — Inter-process concurrency test is actually sequential.** (adversarial #4)
  `commitConcurrency.test.mjs` launches the two subprocesses with `spawnSync` back-to-back; `spawnSync`
  blocks, so process 2 starts only after process 1 exits. The "two separate processes concurrently"
  test proves nothing about true inter-process contention → the spec §3 "no lost updates under
  concurrency" acceptance criterion is unproven. Fix: launch both with async `spawn` (start both, then
  await) so they genuinely overlap, and assert both scenario_end events survive.

### Should fix — cheap robustness / spec conformance

- **F7 — `mintFindingId` does not validate `generation`** → `generation:0` yields `scenario-01:0:0`
  silently (violates the gen≥1 contract; reachable when no `attempts/` dir so `assertGeneration` isn't hit). (adversarial #5)
  Fix: validate generation is a positive integer (reuse `assertGeneration` or inline).
- **F8 — `findingsSynced = sync.syncedFiles` when `!sync.ok`** → undefined silently lands in meta. (silent-failure-hunter P1)
  Fix: `sync.syncedFiles ?? []`.
- **F9 — per-line `JSON.parse` drop in commitUnit is silent** → log a warn (with unitId + truncated
  line) for each dropped malformed finding so data loss is visible. (silent-failure-hunter P1)

### Deferred (true nits — not fixed this round)
- Other `appendEvent` wrappers (appendStartEvent/appendProgressEvent/appendSpawnEvent/…) don't accept
  `opts` (code-reviewer P1). Not called under the lock today; a Plan-C consistency improvement. OPTIONAL.
- Gratuitous `sleep(retryMs)` after a successful reclaim (code-reviewer P1) — micro-perf only. SKIP.

## Reviewer convergence note
F1 was independently found by all 3 reviewers. F2 (the C4-defeating one) by the adversarial pass and
confirmed against code (`SYNC_FINDINGS_TIMEOUT_MS` vs `DEFAULT_MAX_AGE_MS`). All findings verified
against actual source, not summaries.
