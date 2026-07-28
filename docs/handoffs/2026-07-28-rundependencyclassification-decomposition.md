# Handoff — `runDependencyClassification` decomposition (COMPLETE), and what is left

## Goal

Bring `skills/qa-browser-test/scripts/lib/object-provisioning/dependencyClassificationStage.mjs`'s
only baselined function, `runDependencyClassification`, under the qa-browser-test line-count
ratchet. This is the **eighth** function-level decomposition in the project, after `runExecution`
(#442), `commitUnitLocked` (#444), `runObjectCreation` (#445), `stageDispatch main` (#446),
`runReview` (#448), `runInit` (#450) and `runFinalReport` (#452). **It is done.**

Read `docs/handoffs/2026-07-28-runfinalreport-decomposition.md` first for the immediately prior
pass, and the `runinit` / `runreview` / `runstage-decomposition-complete` handoffs for the project's
full history and its still-valid gotcha register. Everything below is additive.

## Branch + PR

Branch `claude/qbt-ratchet-rundepclassify-7a3e21`, off merged `main` at `110e7a96` (#452). The
worktree at `.claude/worktrees/qa-browser-ratchet-runreview-fe0422` was **reused**, not recreated.

| PR | What | State |
| --- | --- | --- |
| [#453](https://github.com/xuyin_mstr/qa-skills/pull/453) | **`runDependencyClassification`** — 125 → 16 lines across 4 collaborators | **merged** into `main` |

**`origin/main` did NOT move during this pass** — it was still `110e7a96` when the PR was opened,
checked immediately beforehand rather than only at branch time. No merge was needed, so the probe
results do describe the shipped tree. Do not skip that check next time just because it was a no-op
here: it mattered in #450 (collision with #449) and again in #451/#452.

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

- [x] **`runDependencyClassification`: 125 → 16 AST lines; the module 148 → 32.** The single
      `oversizedFunctions` baseline entry pruned (**5 pure deletions, 0 additions** — nothing
      raised) and the orphaned `assignments.json` entry hand-deleted, computed via
      `validateAssignments(...).assignedButNotAViolation`, never grepped and never inferred from
      module size. `relocated` is now **6** paths; `deferred` untouched at **51**.
- [x] **Four collaborators, all under `object-provisioning/`**: `depClassifierSpawnBudget` (59,
      pure), `depClassifierResume` (92), `depClassifierDispatch` (77), `depClassifierSeedAudit`
      (55). **No function in any of them exceeds 50 lines**, so the split absorbed no new
      violation. `oversizedFunctions` 42 → 41; `oversizedModules` unchanged at 44.
- [x] **`reverseDeps` stayed `[]`**, `unresolvableDynamic` stayed `[]`, cycles stayed **2** (both
      `object-provisioning/`, unchanged). Verified from `deriveFindings(...)` before committing.
      No new module imports `pipeline/runStage.mjs` — the only `runStage` mentions are prose.
- [x] **34 new tests**, all proven to bite: **19 probes → 15 BIT**, plus a comment-only **CONTROL**
      and **two equivalence probes** that correctly came back `NO_BITE`, and the two Q17/Q18
      findings below (mismatched, then fixed, then re-probed to BIT). Every probe re-read its file
      after `git checkout --` and confirmed byte-identical to `git show HEAD:<path>`.
- [x] **Four comment edits, all line-neutral and comment-only** (`+3 -3`, `+1 -1`, `+1 -1`,
      `+2 -2`), proven with `git diff --numstat` plus a filter asserting every changed line begins
      with `//`.
- [x] **Suite**: **6813 → 6847 total** (exactly the 34 new cases), same 2 failures in the same 1
      file, `numFailedTestSuites` 1 both before and after. `ratchet:qbt` and `ratchet:qpo` both
      exit 0.

## The finding this pass produced: BOTH driver guards were unpinned

**Probes Q17 and Q18 did not bite.** Deleting `if (status === 'completed') return state`, and
widening `if (status === 'in_progress')` to `if (true)`, each left all 581 object-provisioning
tests green.

This is #452's lesson recurring with a *different* cause, which is why it generalises further than
"the stage-entry reconcile already did it":

- `pipeline/stageResumeGuards.mjs`'s `isCompletedShortCircuit` keys off `isRunCompleted(task)` —
  the **run's** status. The handler's own guard covers a different and reachable case: this
  **stage** is completed while the run continues. Nothing was masking it; no test constructed it.
- The `in_progress` gate only shows itself when a `pending` stage has resume-shaped artifacts
  already on disk. Without the gate, a pending stage promotes someone else's staged classifier
  output and **completes without ever dispatching a classifier**. No subprocess fixture builds that
  state.

Three new in-process tests (`dependencyClassificationStageGuards.test.mjs`) pin both; Q17 and Q18
bite after that.

**Generalised: a stage handler's own early returns are frequently invisible to the suite that
drives the stage, because the dispatcher's fixtures only ever construct the happy path into it.**
The #452 form (an earlier stage-entry step satisfies the guard) is one instance; "no fixture ever
builds the discriminating state" is the other. Probe every early return in a stage handler.

## Gotchas & landmines (new — the #446/#448/#450/#452 registers still apply in full)

### TWO GATES ADDED BY #451, which the merged #452 handoff predates

1. **`trace/stageDeclaredIo.mjs` is a live per-stage declared-I/O registry** (`STAGE_IO`, guarded
   by `Object.hasOwn`) with a completeness gate that turns "declared but absent" into a violation.
   It is keyed by **stage name, not module**, so moving code between modules does not break the
   entry — but the citation comment beside it goes stale, and a decomposition must not stop
   `context/qa_plan_input.md` and `context/environment.json` from being read. This pass moved both
   reads into `depClassifierDispatch.mjs`'s `readDepClassifierInputs` and asserts the pairing
   **against `declaredStageIo()` itself** rather than restating the paths by hand.
2. **`trace/silentFailureInventory.test.mjs` scans EVERY `.mjs`** under
   `skills/qa-browser-test/scripts/lib/` for three swallow shapes — an empty/comment-only catch, a
   catch whose body is exactly `return null`, and a catch whose statements are all `console` calls
   — and fails when the set changes. A new module containing `catch { return null }` trips it:
   convert it, or add an `ACCEPTED` entry **with a reason**. Promise-style `.catch(() => null)` is
   **not** matched. `depClassifierSeedAudit.mjs`'s catch returns
   `{ preserved: false, message: err.message }`, so it matches no shape and needed no entry.

### zsh does not word-split unquoted parameters

`F="a.mjs b.mjs"; git diff -- $F` looks for **one** path containing a space and silently reports
nothing — which reads exactly like "no changes", i.e. like a passing line-neutrality proof. Pass
the paths as explicit arguments (or use an array). Cost two wasted verification rounds here.

### `cd` inside a compound command did not persist

An early `cd .../scripts/lib` stuck for later calls, so repo-relative paths matched nothing. Use
`git -C <abs-repo>` for every proof command rather than relying on the working directory.

### Decomposing this function

- **The six "ordering" facts here had no test at all before this pass**, only the layout of a
  125-line function. They are now `test/object-provisioning/dependencyClassificationStageOrdering.test.mjs`,
  which **passes against the pre-decomposition code as well** — a characterization test written
  before the split, not a description of the new shape. Seven pre-split probes confirmed all six
  bite (and a comment-only control does not) *before* anything was touched.
- **The dropped-seed fall-through also reaches the missing-output branch**, so with `DEBUG_MODE`
  on, `debug.md` gets **two** problem entries and the second says the manifest is missing when it
  is present. Long-standing, characterized as **O3**, and deliberately **preserved** — changing it
  is a behavior decision, not a refactor. Flagged below as an open question.
- **`promoteClassifierOutput` is called only from this stage** — the entry reconcile does *not*
  pre-empt it (checked before writing the O4 test, precisely because of #452's P08).
- **Two provably-equivalent simplifications, both left in place and both recorded as equivalence
  probes rather than claimed as improvements**: dropping `existsSync` from `readNormalizedSeed`
  (Q12 — `readJson`'s ENOENT fallback already answers `null`), and dropping the `!seed` guard from
  `writeSeedAuditReport` (Q13 — `buildAuditReport` returns `null` on a null seed anyway). Both
  `NO_BITE` by design.
- **The seed file was read twice** (once to check preservation, once to build the report) and is
  now read once. Equivalent: `readJson`'s fallback is ENOENT-only either way, so a
  corrupt-but-present seed still propagates its `SyntaxError`. Pinned by a unit test.

### Comments and citations

All **four** scouted claims broke — applying #448's rule per claim, this time none survived:

- **BROKE — `object-provisioning/seedAwarePrompt.mjs:4-6`**: `buildStage2SeedAwarePrompt` and
  `assertSeedEntriesPreserved` are now called from `depClassifierDispatch.mjs` and
  `depClassifierSeedAudit.mjs` respectively. Both call sites re-verified live.
- **BROKE — `review/reviewSpawnBudget.mjs:17` AND `run-reporting/finalReportDispatch.mjs:5`**,
  which both carry the per-stage spawn-counter call-site list. Counting moved to
  `depClassifierSpawnBudget.mjs`, invalidating both at once. **Every remaining entry in each list
  was re-verified against a live `kind === 'spawn'` call site**, not against the old list.
  `pipeline/progressPlanningStage.mjs:227` stays correctly excluded from both — it counts per
  **shard** (`unit_id === shardId`), not per stage.
- **BROKE — `trace/stageDeclaredIo.mjs:34-35`**, the citation beside the live
  `dependency_classification` I/O entry. It now names `readDepClassifierInputs`.

## Remaining (ordered)

- [ ] **The rest of the `relocated` batch — now 6 paths**, largest oversized function first,
      measured from `deriveFindings(...)` (not module size, not `--report`, which carries no
      per-function data):
      - `coverage-contract/manifestGeneration.mjs :: generateCoverageExecutionManifest` — 119 (mod **198**)
      - `test-plan/testPlanStage.mjs :: runTestPlan` — 119 (mod 170)
      - `pipeline/cliArgs.mjs :: parseArgs` — 77 (mod 83)
      - `environment/profileCollectionStage.mjs :: runProfileCollection` — 72 (mod 87)
      - `coverage-contract/v3ExecutionDispatch.mjs :: runV3Execution` — 59 (mod 135)
      - `pipeline/knowledgeSaveStage.mjs :: runKnowledgeSave` — 52 (mod 64)

      None of these modules is baselined, so each is exactly one function entry to prune.
      **`manifestGeneration.mjs` at 198 lines is 2 from the module limit** — a decomposition that
      leaves lines behind there trips `grownModules`. Measure before and after.
      `testPlanStage.mjs` owns a per-stage spawn counter that both call-site lists above now name,
      so decomposing it puts those two comments back in play — same as this pass.
- [ ] **The other oversized modules** in the `deferred` batch (51 paths). Out of scope — frozen so
      they cannot grow. Largest: `progressApprovalStage.mjs` 730, `progressStore.mjs` 629,
      `dispatchBatch.mjs` 603, `scenarioRunner.mjs` 592, `testPlanBuilder.mjs` 546.
      `unit-commit/reconciler.mjs :: reconcileFromDisk` (195) is still the largest single function
      in the skill and is `deferred`.
- [ ] **The 2 baselined cycles.** Unchanged by any of this work.
- [ ] **Should the exhaustion prompt consume reviewer spawn budget?** (#448.) Product decision.
- [ ] **Should Stage 1 reject an empty-string `run_dir`?** (#450.) Product decision.
- [ ] **Is fix A1 inside `runFinalReport` worth keeping now that the reconcile guarantees it?**
      (#452.) Needs an owner.
- [ ] **Should the dropped-seed fall-through still report "output missing"?** New, from this pass.
      With a seed drop below the cap, `debug.md` records a second problem entry claiming
      `objects_to_create.json` is absent while it is present and readable. It is debug-only and
      costs nothing, but it is misleading to an operator reading the log. Characterized as O3 and
      preserved; changing it is a behavior decision. Needs an owner.
- [ ] **BCIN-8194 Phases 5, 6, 7** — unrelated, still gated on their own open questions.

## Harness

The #446/#448/#450/#452 harness transfers directly: three outcomes (`BIT` / `NO_BITE` /
`UNRECOGNIZED`), plus `ANCHOR_MISSING` **with a hit count** (so an anchor matching twice fails as
loudly as one matching zero times) and `DIRTY_BEFORE`; parse the **default** reporter's `Tests`
line (vitest 4 has no `--reporter=basic` — `ERR_LOAD_URL`, no summary line); ignore the exit code;
re-read every file after revert and compare against `git show HEAD:<path>`; always include one
comment-only control. The per-probe **`expect`** field (`BIT` / `NO_BITE`) and **`kind`** label
(`mutation` / `control` / `equivalence`) earned their keep again — Q12 and Q13 are recorded as
deliberate equivalence findings rather than failures, and Q17/Q18's mismatch is what surfaced the
unpinned guards instead of being lost in a pass/fail tally.

**Commit new modules BEFORE mutating** — `git checkout --` cannot restore an untracked file.

Keep any ratchet compose-script **outside the repo** so `listProductionModules` can never pick it
up. `buildInventory` is in `inventory.mjs` (returns `{generatedFrom, modules, totals}` — pass
`.modules` to `deriveFindings`), `listProductionModules` is in `scope.mjs`, and `buildImportGraph`
needs the scope as its third argument. Redirect `--report` to a file — it exceeds a 64 KiB pipe
buffer.

## Next command to run

```
npx vitest run skills/qa-browser-test lib test-support
```

Expect **2 failed tests across 1 failing file**
(`lib/tests/qaSkillDocumentationDiagrams.test.mjs`, pre-existing — do not fix it), out of
**6,847 total**. Establish it with `--reporter=json --outputFile=<path>` and gate on
**`numFailedTestSuites`**, not the summary line — a dependency-resolution failure contributes zero
failed *tests* and is invisible in the summary.

**Anchor on `numTotalTests` and `numFailedTestSuites`, NOT on `numPassedTests`.** New this pass:
`numPassedTests` is not stable across runs of the *same tree*. This pass measured the
pre-decomposition baseline at **6,813 total / 6,798 passed / 11 pending**, while the #452 handoff
records **6,807 passed / 4 pending** for that identical commit. The totals agree exactly; the
9-test difference is entirely pending-count drift, so a passed-count comparison invents a
regression that is not there. Total-count progression across the last six passes, for scale only:
6,409 → 6,433 → 6,486 → 6,579 → 6,813 → 6,847, rising because unrelated PRs land between
decompositions — always re-measure rather than trusting any of these numbers.

**Five** failing files means you are in the main checkout hitting `LEFTOVER_INBOX`
(`skills/strategy-test/drafts/inbox.md`, the user's untracked drafts). Use a worktree; do not
delete that file.
