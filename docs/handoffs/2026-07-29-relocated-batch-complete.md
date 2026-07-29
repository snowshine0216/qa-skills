# Handoff — the `relocated` batch is COMPLETE

## What this closes

`runKnowledgeSave` was the last of the five `relocated` paths. **Zero paths remain assigned to
`relocated`**, zero orphans, `deferred` untouched at **51**. This is the fourteenth function-level
decomposition in the project.

| # | PR | Function | Lines | State |
| --- | --- | --- | --- | --- |
| 10 | [#460](https://github.com/xuyin_mstr/qa-skills/pull/460) | `runTestPlan` | 119 → 26 | merged |
| 11 | [#461](https://github.com/xuyin_mstr/qa-skills/pull/461) | `parseArgs` | 77 → 28 | merged |
| 12 | [#479](https://github.com/xuyin_mstr/qa-skills/pull/479) | `runProfileCollection` | 72 → 35 | merged |
| 13 | [#484](https://github.com/xuyin_mstr/qa-skills/pull/484) | `runV3Execution` | 59 → 35 | merged |
| 14 | [#485](https://github.com/xuyin_mstr/qa-skills/pull/485) | `runKnowledgeSave` | 52 → 38 | open |

Across the batch: `oversizedFunctions` **40 → 35**, `oversizedModules` unchanged at **44**, cycles
still **2**, `reverseDeps` and `unresolvableDynamic` empty throughout. Every baseline prune was
**5 pure deletions, 0 additions** — nothing was ever raised.

## This PR (`runKnowledgeSave`)

- **52 → 38 AST lines**; `knowledgeSaveStage.mjs` 64 → 70 (far under 200, not baselined).
- One collaborator — `knowledgeFinalizeOutcome` (51): `classifyFinalizeResult`,
  `unusableBindingReason` — plus three local transition helpers. The skip/complete blocks had been
  written out **five times** between them.
- **10 new tests** (5 stage-ordering + 5 for the pure finalize classifier). All pre-split probes
  resolved as declared; the post-split round re-probed the new layout at `flake=0`.
- **No comment citations broke.**

## Findings worth carrying forward

### 1. The harness's BIT rule was unsound, and it cost real answers

The rule every earlier pass used — "BIT if the failure count rose" — is wrong on a machine with
concurrent worktrees. It produced two *opposite-direction* wrong verdicts in #479 alone. The fix is
two-part and both halves are load-bearing:

1. **Classify by failing-test IDENTITY**, filtering the five contended `run.sh … (bash)` suites.
2. **Treat any probe with a nonzero flake count as provisional.** The allowlist only catches the
   files that fail *most* readily; under enough load ordinary files time out too.

Contended set (all pass in isolation, all fail under load): `batch/{commit,dispatch,prep}Batch`,
`runStageEnsureLanesAuthed`, `run-artifacts/migrateObjectsArtifact`.

### 2. Never touch the repo AT ALL while a probe round is in flight

I broke this three times, and the damage escalated each time:

- Running the suite during a round produced a spurious failure in my own test, which I nearly
  reported as a regression.
- **Building a staged module by reading the source during a round baked a live mutation into it.**
  The staged `knowledgeSaveStage.mjs` silently lost `skipped_reason`, and three tests caught it.
  The fix is to read from `git show HEAD:<path>`, never the working tree.

- **Worst: `git add -A` for an unrelated docs commit STAGED AND COMMITTED a live mutation.**
  `classifyFinalizeResult`'s non-zero-status branch shipped as `if (false)` in commit `0650bcb5`.
  Caught by the harness's `RESTORE-FAILED` check, reverted in `8f2c77a6`, verified byte-identical
  to the pre-contamination version, and the whole commit audited with `git show --name-only` —
  exactly one production line was affected.

A 10-minute foreground timeout also killed a round mid-mutation and left the file dirty; the
byte-identity check against `git show HEAD:` is what caught that one.

**The rule is absolute: while a round is in flight, do not read, write, or `git add` anything in
the repo. Run rounds in the background and wait.** All three incidents were caught by harness
invariants — byte-identity, `RESTORE-FAILED`, `ANCHOR_MISSING` — not by noticing. That is the
argument for keeping those checks despite their per-probe cost.

### 3. `ANCHOR_MISSING` with a hit count earned its keep

A re-probe anchor written as `split('\n')` inside a JS template literal contains a real newline and
matches nothing. Reported as `ANCHOR_MISSING(hits=0)` rather than folded into `NO_BITE` — which
would have read as "this guard is unpinned" when it had never been tested. Build anchors with
`String.raw`.

### 4. A mutation that does not bite is sometimes an equivalence, not a hole

Three times this batch: `parseArgs`'s `startIdx` skip, `runProfileCollection`'s `??` empty-objects
fallback, and the `coverageManifest?.` optional chain. Each was **verified** (exhaustively, or by
calling the callee both ways) and then **preserved** — removing defensive depth is a behaviour
decision, not a refactor's. Recorded as equivalence probes rather than claimed.

### 5. A test whose NAME says one thing while its FIXTURE exercises another — again

`runStageKnowledgeSave.test.mjs`'s **"marks stage skipped with reason when finalize fails
(non-fatal)"** corrupts `run_state.json` to invalid JSON. That makes `assertStrategyTestRunUsable`
throw, so the run takes the **Phase 1c binding branch** and never reaches the finalize classifier
at all. Its name says finalize; its fixture discriminates the binding guard.

Consequence: the real "finalize failed" handling — non-zero exit, the 200-char reason cap, the
retry line, a spawn ENOENT with `null` status — was pinned by **nothing**. Found by probing
(`NO_BITE` at `flake=0`, so not contention), then confirmed by reading the fixture. Five unit tests
now cover `classifyFinalizeResult` directly, which is cheap because it is pure.

This is the third distinct instance of #455's lesson in this batch. **A test's name is not
coverage, and neither is a plausible-looking fixture** — check that the fixture would actually fail
if the behaviour it claims were violated.

### 6. What was unpinned

- `parseArgs` had **no test at all**; seven behaviours had zero coverage, including
  `--profiles-list` being valueless (without which `--profiles-list --profile chrome` silently ate
  `--profile`).
- `runV3Execution` had **no test file**; five of six failure paths were asserted nowhere. Each is
  an operator-facing *diagnosis* — which one fires is the whole instruction for unsticking a run.
- `runProfileCollection` looked well-tested but **eight of eleven** behaviours bit only because of
  the new file.
- `runTestPlan`'s v1 rewrite-prompt branch was unpinned — a review rewrite could silently lose its
  feedback with the suite green.
- The `Object.hasOwn` guard on `parseArgs`'s **flag** table (not the obvious stage table) was
  load-bearing and unpinned: without it a bare `constructor` token throws a TypeError.
- A duplicated attempt-counter closure in `v3ExecutionDispatch` — two copies of a counter that must
  agree, the shape that drifts into a mis-booked retry budget.

## Remaining (nothing in `relocated`)

- [ ] **Serialise or extend the timeout on the five contended `(bash)` suites.** They make every
      probe round on this repo unreliable by default. The single highest-value follow-up.
- [ ] **Should `--object-result-path` be removed?** Parsed into `opts.objectResultPath`, read by
      nothing in the repo, undocumented. Preserved deliberately; removing it is a CLI-contract
      change needing an owner.
- [ ] **The 51 `deferred` paths.** Frozen. Largest: `progressApprovalStage.mjs` 730,
      `progressStore.mjs` 629, `dispatchBatch.mjs` 603, `scenarioRunner.mjs` 592,
      `testPlanBuilder.mjs` 546; `unit-commit/reconciler.mjs :: reconcileFromDisk` (195) is still
      the largest single function in the skill.
- [ ] **The 2 baselined cycles.**
- [ ] The open product questions from #448 / #450 / #452 / #453 / #455 — none resolved by this
      batch, and #452's fix-A1 question was explicitly left untouched as instructed.
- [ ] **BCIN-8194 Phases 5, 6, 7.**

## Next command to run

```
npx vitest run skills/qa-browser-test lib test-support
```

**7,022 tests, ZERO failures** with the five contended `(bash)` suites excluded — the two
long-standing `lib/tests/qaSkillDocumentationDiagrams.test.mjs` failures were fixed on `main`
during this batch, so the suite is now fully green. Any `(bash)` failure from the five contended
suites is contention; re-run that file alone before believing it. `npm run ratchet:qbt` must exit 0.
