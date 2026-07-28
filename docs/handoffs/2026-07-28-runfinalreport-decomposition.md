# Handoff — `runFinalReport` decomposition (COMPLETE), and what is left of the ratchet project

## Goal

Bring `skills/qa-browser-test/scripts/lib/run-reporting/finalReportStage.mjs`'s only baselined
function, `runFinalReport`, under the qa-browser-test line-count ratchet. This is the **seventh**
function-level decomposition in the project after `runExecution` (#442), `commitUnitLocked` (#444),
`runObjectCreation` (#445), `stageDispatch main` (#446), `runReview` (#448) and `runInit` (#450).
**It is done.**

Read `docs/handoffs/2026-07-28-runinit-decomposition.md`,
`docs/handoffs/2026-07-28-runreview-decomposition.md` and
`docs/handoffs/2026-07-28-runstage-decomposition-complete.md` first for the project's full history
and its (still entirely valid) gotcha register. Everything below is additive.

## Branch + PR

Branch `claude/qbt-ratchet-runfinalreport-92cfce`, off merged `main` at `42a64432` (#450). The
worktree at `.claude/worktrees/qa-browser-ratchet-runreview-fe0422` was **reused**, not recreated.

| PR | What | State |
| --- | --- | --- |
| [#452](https://github.com/xuyin_mstr/qa-skills/pull/452) | **`runFinalReport`** — 154 → 40 lines across 5 collaborators | open |

**`origin/main` moved again while this was open — [#451](https://github.com/xuyin_mstr/qa-skills/pull/451)
(run-trace B1–B4 + X1) landed.** The pre-PR check caught it, exactly as the #450 handoff prescribed.
Unlike #449 it did **not** collide: no basename overlap and no file-level overlap. But it touches
three modules this driver calls — `pipeline/stageDispatch.mjs` (the sole importer of
`runFinalReport`), `browser-session/sharedSession.mjs` and `run-reporting/runUsageAggregator.mjs` —
so it was merged and everything re-verified rather than assumed safe. The merge was clean, and the
**30 probes were re-run from scratch against the merged tree** (identical result).

## Environment

Node 22+ via nvm (repo runs v25.8.1). No CI — the vitest suite is the only gate.

```
npx vitest run skills/qa-browser-test lib test-support
npm run ratchet:qbt
```

**Run `npm install` after merging main.** #451 added `exceljs` and `jszip` as runtime dependencies.
A stale `node_modules` makes `lib/run-trace/tests/exportWorkbook.test.mjs` fail at the **suite**
level with `Cannot find package 'exceljs'` — which looks exactly like a regression and is not one.

## Done (with evidence)

- [x] **`runFinalReport`: 154 → 40 AST lines; `finalReportStage.mjs` 186 → 72.** The single
      `oversizedFunctions` baseline entry pruned (**5 pure deletions, 0 additions** — nothing
      raised) and the orphaned `assignments.json` entry hand-deleted, computed via
      `validateAssignments(...).assignedButNotAViolation`, never grepped. `relocated` is now
      **7** paths; `deferred` untouched at **51**.
- [x] **Five collaborators, all under `run-reporting/`**: `finalReportScenarios` (80),
      `finalReportCoverage` (38), `finalReportSnapshots` (26), `finalReportPromptInput` (39),
      `finalReportDispatch` (50). No function over **21** lines, so the split absorbed no new
      violation. `oversizedFunctions` 43 → 42; `oversizedModules` unchanged at 44.
- [x] **`reverseDeps` stayed `[]`**, `unresolvableDynamic` stayed `[]`, cycles stayed **2** (both
      `object-provisioning/`, unchanged). Verified from `deriveFindings(...)` before committing,
      and again after merging #451.
- [x] **74 new tests**, all proven to bite: **30 probes → 28 BIT**, plus a comment-only **CONTROL
      probe** and an **equivalence probe** that both correctly came back `NO_BITE`, and **30/30**
      files re-read after `git checkout --` and confirmed byte-identical to `git show HEAD:<path>`.
      Re-run in full after the #451 merge with an identical result.
- [x] **Three comment edits, all line-neutral and comment-only** (`+2 -2`, `+2 -2`, `+1 -1`),
      proven with `git diff --numstat` plus a filter asserting every changed line begins with `//`.
- [x] **Suite**: 6581 → **6655** pre-merge (exactly the 74 new cases, same 2 failures / 2 files).
      Post-merge: **6813 total / 6807 passed / 2 failed in 1 file** — see the baseline note below.
      `ratchet:qbt` and `ratchet:qpo` both exit 0.

## The finding this pass produced: fix A1 was pinned nowhere

**Probe P08 — deleting `resolvePlannedScenarios` from `collectScenarioTally` — did not bite.**

`runStageFinalReport.test.mjs`'s "totals derive from the manifest browser-unit count, not the
truncated `task.scenarios` length" is the only test that claims to pin fix A1 (Task 2). It drives
the whole stage as a **subprocess**, and `pipeline/stageEntryReconcile.mjs`'s `reconcileBeforeStage`
runs `reconcileFromDisk` on entry to **every stage except `init` and `reconcile`** — including
`final_report`. `reconciler.mjs` already materializes `task.scenarios` against the frozen manifest
(`materializeAndQuarantine` → `materializeProjection`). So by the time `runFinalReport` reads
`task.scenarios`, the projection is **already** manifest-complete, `resolvePlannedScenarios` is a
no-op on that path, and the test passes for the wrong reason. It stayed green with the call deleted.

Reproduced directly before believing it: the same fixture produces `Total: 3` and a synthesized
`unit-C` **with and without** the call.

This is **pre-existing** — the inline `runFinalReport` called it the same way — but the extraction
is what made the seam reachable. `collectScenarioTally` can now be called directly, with no
reconcile in the way, so three new cases pin it for real (truncated-projection total, the
synthesized dropped unit, and v1 staying unchanged). P08 bites after that.

**Generalisable lesson: a subprocess test that drives a whole stage cannot pin a defence-in-depth
layer that an earlier stage-entry step already satisfies.** Any other "belt and braces" guard in a
stage handler is likely in the same position. Probe it before trusting the test that names it.

## Gotchas & landmines (new — the #446/#448/#450 registers still apply in full)

### The clean baseline is now ONE failing file, not two

The #450 handoff's "TWO failing files" is no longer true. #451 added
`skills/qa-browser-test/scripts/test/fixtures/unit-grain/BCIN-8194/*` and updated
`bcin8194Compat.e2e.test.mjs`, which **fixed** the suite-level ENOENT that file had been failing
with. The remaining pre-existing failure is `lib/tests/qaSkillDocumentationDiagrams.test.mjs`
(2 assertions). Post-merge clean baseline: **6813 total / 6807 passed / 2 failed / 1 failed suite /
4 pending**. Still establish it with `--reporter=json` and read `numFailedTestSuites` — a
dependency-resolution failure (see the `npm install` note above) contributes zero failed *tests*
and is invisible in the summary line.

### `withRunDir(async fn)` must `await`, or the temp dir is deleted before the body runs

The first RED run failed four ordering assertions for a reason that had nothing to do with the
code: the harness helper was

```js
function withRunDir(fn) {
  const runDir = mkdtempSync(...)
  try { return fn(runDir) } finally { rmSync(runDir, { recursive: true, force: true }) }
}
```

With an `async fn`, `try/finally` around a **non-awaited** promise runs `finally` immediately, so
the run dir is gone before the body's first `await` resumes. The symptom is maximally misleading —
every guard that depends on a file's existence silently takes the other branch, so
`in_progress` + `final_report.md` looked like it dispatched instead of resuming. `async
function withRunDir(fn) { ... return await fn(runDir) ... }` fixes it. Worth checking in any
existing helper of this shape.

### Decomposing this function

- **The three "ordering" facts here had no test at all before this pass**, only the layout of a
  154-line function. They are now `test/run-reporting/finalReportStageOrdering.test.mjs`, which
  **passes against the pre-decomposition code as well** — it is a characterization test written
  before the split, not a description of the new shape. That is what makes it evidence.
- **Snapshot materialization writes to `<runDir>/derived/`, not the run-dir root**, so reordering
  it relative to the `readdir(runDir)` that feeds `buildFindingsSectionForReport` is *provably*
  harmless (the legacy back-compat path only matches `scenario_meta_*.json` / `object_meta_*.json`).
  The original relative order was preserved anyway — the reasoning is documented rather than relied
  on, because nothing pins it.
- **`gateWaivers` is read unconditionally, outside the `if (coverageManifest)` block.** Folding it
  into `loadCoverageStatus` therefore required returning it from the early-return branch too.
  Probe **P09** (gating it on the manifest) bites.
- **Feeding the coverage wiring `allScenarioResults` instead of `scenarioResults` is a no-op today**
  — synthesized entries carry no `check_results`, so `flattenCheckResults` yields the same array.
  Probe **P29** is that equivalence, deliberately expected to `NO_BITE`. Passing `scenarioResults`
  is still the right call (it does not depend on the synthesized shape), but it is not observable,
  so do not expect a test to defend it.

### Comments and citations

Five production files carried sole-caller claims pointing at `runFinalReport`. Applying #448's rule
**per claim**, three broke and two survived — and the two that survived did so because the driver
still calls their helper directly, which was a deliberate design constraint, not luck:

- **BROKE — `review/reviewArtifacts.mjs:8-9`** and **`review/reviewDispatch.mjs:11-12`**, both
  "`materializeReviewResultSnapshot`'s only caller is `finalReportStage.mjs`'s `runFinalReport`".
  The split moves that call into `finalReportSnapshots.mjs`. Both now name the new caller.
- **BROKE — `review/reviewSpawnBudget.mjs:17`**, a per-stage call-site list. It named
  `finalReportStage.mjs` **twice** (a pre-existing duplication) and the counting has moved to
  `finalReportDispatch.mjs`. Corrected and de-duplicated in one line-neutral edit; every remaining
  entry re-verified against a live `kind === 'spawn'` call site.
- **SURVIVED — `unit-commit/findingsSummary.mjs:4-5`** and
  **`object-provisioning/objectCreationStage.mjs:8`**. `buildFindingsSectionForReport` is still
  called directly from `runFinalReport`, so "these helpers serve `runFinalReport`" stays true.
- **Pre-existing staleness left alone**: `findingsSummary.mjs:5` says `runExecution` moved to
  `pipeline/executionStage.mjs`, but `hasAnyScenarioResult` is imported by
  `pipeline/executionStatePreparation.mjs` and `findJustCompletedZeroFindingsScenario` by
  `pipeline/executionStageLifecycle.mjs` — drift from the #442 `runExecution` decomposition, not
  from this pass. Not touched; unrelated churn in a PR about `runFinalReport`.

## Remaining (ordered)

- [ ] **The rest of the `relocated` batch — now 7 paths.** Read from `assignments.json`, not
      inferred:
      - `coverage-contract/manifestGeneration.mjs`
      - `coverage-contract/v3ExecutionDispatch.mjs`
      - `environment/profileCollectionStage.mjs`
      - `object-provisioning/dependencyClassificationStage.mjs`
      - `pipeline/cliArgs.mjs`
      - `pipeline/knowledgeSaveStage.mjs`
      - `test-plan/testPlanStage.mjs`

      Take the next largest by function size, computed from `deriveFindings(...)` — **not** from
      module size and **not** from `--report`, which carries no per-function data. Note that
      `dependencyClassificationStage.mjs` and `testPlanStage.mjs` both own a per-stage spawn
      counter that `review/reviewSpawnBudget.mjs:16-17`'s list now names; decomposing either one
      puts that comment back in play.
- [ ] **The other oversized modules** in the `deferred` batch (51 paths). Out of this project's
      scope — frozen so they cannot grow. Largest: `progressApprovalStage.mjs` 730,
      `progressStore.mjs` 629, `dispatchBatch.mjs` 603, `scenarioRunner.mjs` 592,
      `testPlanBuilder.mjs` 546. `unit-commit/reconciler.mjs :: reconcileFromDisk` (195) is still
      the largest single function in the skill and is `deferred`.
- [ ] **The 2 baselined cycles.** Unchanged by any of this work.
- [ ] **Should the exhaustion prompt consume reviewer spawn budget?** (#448.) Product decision.
- [ ] **Should Stage 1 reject an empty-string `run_dir`?** (#450.) Product decision.
- [ ] **Is fix A1 inside `runFinalReport` worth keeping now that the reconcile guarantees it?**
      New, from this pass. It is genuinely redundant on the full-pipeline path. Keeping it is
      cheap and it is now tested; removing it would be a behavior decision about whether
      `runFinalReport` may ever be called without a preceding reconcile. Needs an owner.
- [ ] **BCIN-8194 Phases 5, 6, 7** — unrelated, still gated on their own open questions.

## Harness

The #446/#448/#450 harness transfers directly and was reused verbatim in shape: three outcomes
(`BIT` / `NO_BITE` / `UNRECOGNIZED`), parse the **default** reporter's `Tests` line, ignore the exit
code, re-read every file after revert and compare against `git show HEAD:<path>`, and always include
one comment-only control. `ANCHOR_MISSING` (with a hit count) and `DIRTY_BEFORE` earned their keep
again.

One addition worth carrying forward: an explicit **`expect`** field per probe (`BIT` / `NO_BITE`)
and a **`kind`** label (`mutation` / `control` / `equivalence`), rather than a single `control`
boolean. It lets a probe that is *expected* not to bite — because the change is provably
equivalent, like P29 — be recorded as a deliberate finding instead of showing up as a failure.

**Commit the new modules BEFORE mutating** — `git checkout --` cannot restore an untracked file.

## Next command to run

```
npx vitest run skills/qa-browser-test lib test-support
```

Expect **2 failed / 6,807 passed** across **1** failing file. Re-measure rather than trusting the
number: 6,409 → 6,433 → 6,486 → 6,579 → 6,807 across the last five passes, because unrelated PRs
land between decompositions. **Five** failing files means you are in the main checkout hitting
`LEFTOVER_INBOX` (`skills/strategy-test/drafts/inbox.md`, the user's untracked drafts). Use a
worktree; do not delete that file.
