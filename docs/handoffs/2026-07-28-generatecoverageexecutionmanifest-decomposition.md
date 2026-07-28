# Handoff — `generateCoverageExecutionManifest` decomposition (COMPLETE), and what is left

## Goal

Bring `skills/qa-browser-test/scripts/lib/coverage-contract/manifestGeneration.mjs`'s only
baselined function, `generateCoverageExecutionManifest`, under the qa-browser-test line-count
ratchet. This is the **ninth** function-level decomposition in the project, after `runExecution`
(#442), `commitUnitLocked` (#444), `runObjectCreation` (#445), `stageDispatch main` (#446),
`runReview` (#448), `runInit` (#450), `runFinalReport` (#452) and `runDependencyClassification`
(#453). **It is done.**

Read `docs/handoffs/2026-07-28-rundependencyclassification-decomposition.md` first for the
immediately prior pass, and the `runinit` / `runreview` / `runstage-decomposition-complete`
handoffs for the project's full history and its still-valid gotcha register. Everything below is
additive.

## Branch + PR

Branch `claude/qbt-ratchet-manifestgen-8c41d2`. The worktree at
`.claude/worktrees/qa-browser-ratchet-runreview-fe0422` was **reused**, not recreated.

| PR | What | State |
| --- | --- | --- |
| [#455](https://github.com/xuyin_mstr/qa-skills/pull/455) | **`generateCoverageExecutionManifest`** — 119 → 27 lines across 4 collaborators | **merged** into `main` |

`origin/main` was `6ba32ad4` when the PR was opened and still `6ba32ad4` when it was merged, so the
probe results describe the shipped tree exactly.

**The worktree at `.claude/worktrees/qa-browser-ratchet-runreview-fe0422` is PRESERVED** — do not
recreate it. After the merge it was left clean on a fresh branch cut from merged `main`, ready for
the next target (see "Remaining" below).

**`origin/main` MOVED MID-SESSION and the move was invisible at branch time.** The branch started
off `b259bfb7` (#453). Partway through the first probe run, `git log origin/main` reported
`6ba32ad4` (#454, the BCIN-8194 gating backtest) — **without this session running `git fetch`**.
Worktrees share the main repo's ref store, so another workstream's fetch updated `origin/main`
underneath this one. #454 touches only `qa-plan-orchestrator`, no qa-browser-test file, but the
in-flight probe run was **killed and restarted after merging** rather than finished, because a
pre-merge probe result does not describe the shipped tree. Budget for that: it cost one full
20-minute probe cycle.

**Check `origin/main` immediately before opening the PR — and do not assume "I have not fetched"
means "it has not moved."**

## Environment

Node 22+ via nvm (repo runs v25.8.1). No CI — the vitest suite is the only gate.

```
npx vitest run skills/qa-browser-test lib test-support
npm run ratchet:qbt
```

**Run `npm install` after merging main** (#451's `exceljs`/`jszip`; a stale `node_modules` fails
`lib/run-trace/tests/exportWorkbook.test.mjs` at the **suite** level and looks like a regression).

## Done (with evidence)

- [x] **`generateCoverageExecutionManifest`: 119 → 27 AST lines; the module 198 → 75.** The single
      `oversizedFunctions` baseline entry pruned (**5 pure deletions, 0 additions** — nothing
      raised) and the orphaned `assignments.json` entry hand-deleted, computed via
      `validateAssignments(...).assignedButNotAViolation`, never grepped. `relocated` is now
      **5** paths; `deferred` untouched at **51**.
- [x] **The 198-line module was the tightest margin in the batch — 2 lines from the limit.** It
      ended at **75**, so `grownModules` was never in play. Measured before and after, not assumed.
- [x] **Four collaborators, all under `coverage-contract/`**: `manifestStaleGuard` (28),
      `manifestV3Dispatch` (59), `manifestResumeGuards` (51), `manifestPersist` (61). **No function
      in any of them exceeds 50 lines**, so the split absorbed no new violation.
      `oversizedFunctions` 41 → 40; `oversizedModules` unchanged at 44.
- [x] **`reverseDeps` stayed `[]`**, `unresolvableDynamic` stayed `[]`, cycles stayed **2**.
      Verified from `deriveFindings(...)` before committing. No new module imports
      `pipeline/runStage.mjs`.
- [x] **Zero import-line changes anywhere.** `assertManifestNotStale` was module-private (nothing
      imported it), and all seven importers of `manifestGeneration.mjs` use only
      `generateCoverageExecutionManifest`, `isCoverageContractV2`, or
      `resolveExecutionContractForRun` — the last preserved as a one-line re-export.
- [x] **20 new tests**, all proven to bite: **45 probes across three rounds** — 20 pre-split
      (20/20 matched), 22 post-split (21/22), 3 re-probes (3/3), plus a 5-probe blindness round.
      Three comment-only **CONTROL** probes, all silent; **three equivalence probes** correctly
      `NO_BITE`. Every probe re-read its file after `git checkout --` and confirmed byte-identity
      against `git show HEAD:<path>`.
- [x] **Seven comment edits, all line-neutral and comment-only** (`+1 -1` ×4, `+2 -2` ×3), proven
      with `git diff --numstat` **plus** a filter asserting every changed line begins with `//`
      or `*`.
- [x] **Suite**: **6858 → 6878 total** (exactly the 20 new cases), same 2 failures in the same 1
      file, `numFailedTestSuites` 1 before and after. `ratchet:qbt` and `ratchet:qpo` both exit 0.

## The findings this pass produced

### 1. The v3 `off` rollback position was unpinned — and an existing test's NAME hid it

**Probe P13 did not bite.** Deleting `if (mode === 'off') return {...}` from
`resolveExecutionContractForRun` left all 4,449 qa-browser-test tests green.

There *is* a test named **"mode off never reads the sidecar"**
(`executionContractV3.test.mjs`). It writes `{ garbage: true }` as the sidecar and asserts the
decision is `{ mode: 'off', execute: 'legacy', contract: null }`. But `{ garbage: true }` is
**valid JSON** — `readJson` parses it happily, and `consumeExecutionContract` under mode `off`
answers `legacy` regardless. The assertion holds whether or not the file was ever opened. The test
name states the invariant; the fixture cannot discriminate it.

The discriminator is an **unparseable** sidecar: `readJson`'s fallback is ENOENT-only, so a
corrupt-but-present file propagates a `SyntaxError`. Three new tests pin it — `off` survives a
corrupt sidecar, `enforce` throws `SyntaxError` on the same file (which is what proves the first
assertion is not vacuous), and the whole-stage entry point inherits the property. P13 bites in
**both** directions afterwards (`if (false)` → 2 failures, `if (true)` → 30).

**Generalised, and this sharpens the standing finding: a test's NAME is not coverage.** #452 and
#453 found guards unpinned because no fixture built the discriminating state. This is the same
blindness wearing a disguise — a fixture that *looks* adversarial ("garbage") but is well-formed
along the only axis that matters. When a test claims a negative ("never reads", "does not write"),
check that its fixture would actually fail if the negative were violated.

### 2. My own expectation was wrong twice, and the `expect` field is what caught it

The blindness round re-ran three v3-resume probes with the new characterization file **excluded**.
I predicted all three were unpinned. Result: **B06 NO_BITE** (the staleness comparison genuinely
was unpinned — my test is what pins it), but **B04 and B05 BIT** — the `existingV3` reuse guard and
the integrity assert were *already* covered by the existing suite. A sanity probe (B08) still bit
with the file excluded, proving the exclusion had not simply disabled everything.

Only **one** of the three facts was a real gap. Without a declared `expect`, "3 probes, 3 BIT"
would have been written up as "three unpinned guards found" — a claim two-thirds false.

### 3. A pre-existing stale citation, found by re-verifying entries I had not broken

`quarantineStore.mjs`'s shared call-site list names three sites. This pass broke one (the freeze
seam moved to `manifestPersist.mjs`). Re-verifying the other two against live
`materializeAndQuarantine(` call sites — per #453's rule — showed the second entry,
`pipeline/executionStage.mjs`, has not called it since **#442** moved the call to
`scenario-execution/executionScenarioRebuild.mjs`. It survived four subsequent passes. Fixed in
both copies of the list (production comment and test comment).

## Gotchas & landmines (new — the #446/#448/#450/#452/#453 registers still apply in full)

### `origin/main` can move without you fetching

Worktrees share the main repo's `.git` refs. Another session's `git fetch` updates *your*
`origin/main`. The only safe protocol is to re-read it immediately before opening the PR, which is
what the existing instruction says — but the reason is not "you might have fetched", it is "someone
else might have".

### The QBT scope's assignments file is NOT next to the ratchet code

`buildInventory`/`deriveFindings`/`validateAssignments` live in `test-support/qpo-ratchet/`, and so
does a `assignments.json` — **the qa-plan-orchestrator one**. The QBT assignments are at
`test-support/qbt-ratchet/assignments.json`. A compose script that loads the file sitting beside
the code reports every *qpo* path as orphaned and the real qbt orphan as absent. This produced a
confidently wrong "no orphans" reading until the paths in the output were actually read.

### `stageDeclaredIo` did not apply here — confirmed, not assumed

`STAGE_IO` has exactly three keys (`init`, `dependency_classification`, `final_report`) and
`declaredStageIo` returns `[]` for anything else, so the completeness gate cannot fire for a stage
with no entry. `test_plan`/`coverage` have none. Checked before concluding the target was
unaffected.

### `silentFailureInventory` needed no entry

None of the four new modules contains a `catch` at all — the moved code has no try/catch — so no
swallow shape and no `ACCEPTED` entry. Verified by the suite passing, not by inspection alone.

### `repositoryBoundary` was never in play

Its `LEGACY_NAMES` set is only `test_progress.md`, `objects_to_create.json`, `review_result.md`.
New module basenames are irrelevant to it. The `test_progress.md` mentions carried into
`manifestPersist.mjs` are inside `//` line comments, which `isPathDirective` deliberately exempts.

### Decomposing this function

- **`assertManifestNotStale` had to be extracted FIRST, into its own module.** Both the v3 dispatch
  and the legacy resume re-derivation need it. Leaving it in `manifestGeneration.mjs` would have
  forced the two extracted collaborators to import the driver that calls them — a cycle, and cycles
  are a ratchet finding with exactly 2 baselined.
- **The v3 branch became a tri-state**, `null` (fall through to legacy — both `off` and `shadow`,
  the latter after writing its comparison sidecar) vs `{ manifest }` (`enforce` owns the run).
  Inverting `if (consumption.contract)` to an early `return null` is behavior-preserving; probed.
- **The doc comment for `generateCoverageExecutionManifest` was sitting above
  `resolveExecutionContractForRun`**, a pre-existing misplacement. Moving the latter out let the
  comment land above the function it actually describes.
- **`carried_results.json` is unreachable from this call site**, because `carryForwardResults` is
  called with a literal `[]` and filters it. Recorded as equivalence probes (Q13/Q19 pre-split,
  P16 post-split — all `NO_BITE` by design) and **preserved**, not deleted: it is defensive depth,
  and removing it is a behavior decision, not a refactor.

### Comments and citations

**Seven claims broke; five other claims were checked and survived.** Applying #448's rule per
claim, and grepping the verb rather than the symbol:

- **BROKE** — `manifestSchemaVersion.mjs:8`, `v2ManifestGuard.mjs:85`, `manifestBuilder.mjs:207-208`,
  `progressReconciler.mjs:194`, `quarantineStore.mjs:38-39`, `quarantineStore.test.mjs:75-76`,
  `manifestSchemaCompat.test.mjs:4`.
- **SURVIVED** — `progressPlanningStage.mjs:79` and **`:85`, the live ERROR STRING**. The export
  keeps its name, so the user-facing text stays accurate. Worth noting: **no test asserts that
  string** (grepped both `must generate it` and `before dispatching this stage`), so a rename would
  have changed operator-visible text with nothing to catch it. Another reason the export was not
  renamed.
- **SURVIVED** — `testPlanStage.mjs:55` and `:85`. Both describe consequences of *calling*
  `generateCoverageExecutionManifest`, which are unchanged. **#452's open question about fix A1 was
  not touched**, as instructed.
- **SURVIVED** — `bcin8194Compat.e2e.test.mjs:78` and `helpers/frozenFixtureDrift.mjs:23`, which
  name the function and its module (both unchanged) and the v3 branch it takes (still true).

## Remaining (ordered)

- [ ] **The rest of the `relocated` batch — now 5 paths**, largest oversized function first,
      measured from `deriveFindings(...)`:
      - `test-plan/testPlanStage.mjs :: runTestPlan` — 119 (mod 170)
      - `pipeline/cliArgs.mjs :: parseArgs` — 77 (mod 83)
      - `environment/profileCollectionStage.mjs :: runProfileCollection` — 72 (mod 87)
      - `coverage-contract/v3ExecutionDispatch.mjs :: runV3Execution` — 59 (mod 135)
      - `pipeline/knowledgeSaveStage.mjs :: runKnowledgeSave` — 52 (mod 64)

      None of these modules is baselined, so each is exactly one function entry to prune.
      **`testPlanStage.mjs` is next and it is this target's sole production caller.** Its two
      comments at `:55` and `:85` survived this pass unchanged and are back in play immediately;
      `:85` is the "Fix A1 (Task 2)" fresh-freeze comment that touches #452's open question — still
      not to be resolved by a refactor. It also owns a per-stage spawn counter that the call-site
      lists in `review/reviewSpawnBudget.mjs:17` and `run-reporting/finalReportDispatch.mjs:5`
      name, so decomposing it puts those two comments back in play as well (see #453).
- [ ] **The other oversized modules** in the `deferred` batch (51 paths). Out of scope — frozen.
      Largest: `progressApprovalStage.mjs` 730, `progressStore.mjs` 629, `dispatchBatch.mjs` 603,
      `scenarioRunner.mjs` 592, `testPlanBuilder.mjs` 546. `unit-commit/reconciler.mjs ::
      reconcileFromDisk` (195) is still the largest single function in the skill and is `deferred`.
- [ ] **The 2 baselined cycles.** Unchanged by any of this work.
- [ ] **Should `executionContractV3.test.mjs`'s "mode off never reads the sidecar" fixture be
      strengthened?** New, from this pass. Its `{ garbage: true }` sidecar cannot discriminate the
      invariant its name states. This pass added correct coverage **alongside** it rather than
      editing a test it does not own; the weak fixture is still there and still misleadingly named.
      A one-line fixture change would fix it. Needs an owner.
- [ ] **Should the exhaustion prompt consume reviewer spawn budget?** (#448.) Product decision.
- [ ] **Should Stage 1 reject an empty-string `run_dir`?** (#450.) Product decision.
- [ ] **Is fix A1 inside `runFinalReport` worth keeping now that the reconcile guarantees it?**
      (#452.) Needs an owner.
- [ ] **Should the dropped-seed fall-through still report "output missing"?** (#453.) Needs an owner.
- [ ] **BCIN-8194 Phases 5, 6, 7** — unrelated, still gated on their own open questions.

## Harness

The #446/#448/#450/#452/#453 harness transfers directly: three outcomes (`BIT` / `NO_BITE` /
`UNRECOGNIZED`), plus `ANCHOR_MISSING` **with a hit count** and `DIRTY_BEFORE`; parse the
**default** reporter's `Tests` line (vitest 4 has no `--reporter=basic`); ignore the exit code;
re-read every file after revert and compare against `git show HEAD:<path>`; always include one
comment-only control. The per-probe **`expect`** field and **`kind`** label earned their keep more
than ever this pass — see finding 2, where they are the only reason a two-thirds-false claim was
not written up as a discovery.

**Commit new modules BEFORE mutating** — `git checkout --` cannot restore an untracked file.

**Do not create new `lib/` modules while a probe run is in flight.** `silentFailureInventory` and
`repositoryBoundary` both scan every `.mjs` under the skill's `lib/`, so a new file appearing
mid-run can change the failure count and register a spurious BIT on an unrelated probe. Staging new
modules outside the repo and copying them in after the run is the way.

Keep any ratchet compose-script **outside the repo** so `listProductionModules` cannot pick it up.
`buildInventory` is in `inventory.mjs` (returns `{generatedFrom, modules, totals}` — pass
`.modules` to `deriveFindings`), `listProductionModules` is in `scope.mjs`, `buildImportGraph`
needs the scope as its third argument, and **`validateAssignments` must be fed
`test-support/qbt-ratchet/assignments.json`, not the qpo file beside the code.** Redirect
`--report` to a file — it exceeds a 64 KiB pipe buffer.

The full qa-browser-test suite runs in **~55s**, so probing against the whole skill (rather than a
hand-picked subset) is affordable and much more honest. A 22-probe round is ~20 minutes.

## Next command to run

```
npx vitest run skills/qa-browser-test lib test-support
```

Expect **2 failed tests across 1 failing file**
(`lib/tests/qaSkillDocumentationDiagrams.test.mjs`, pre-existing — do not fix it), out of
**6,878 total**. Establish it with `--reporter=json --outputFile=<path>` and gate on
**`numTotalTests` and `numFailedTestSuites`**, NOT `numPassedTests`, which drifts with a variable
pending count.

Total-count progression across the last seven passes, for scale only: 6,409 → 6,433 → 6,486 →
6,579 → 6,813 → 6,847 → 6,878, rising because unrelated PRs land between decompositions — always
re-measure rather than trusting any of these numbers. Note the qa-browser-test-only count is
**4,452**; the `lib test-support` remainder moves independently when unrelated PRs land (#454 added
qa-plan-orchestrator tests that this command does not even run).

**Five** failing files means you are in the main checkout hitting `LEFTOVER_INBOX`
(`skills/strategy-test/drafts/inbox.md`, the user's untracked drafts). Use a worktree; do not
delete that file.
