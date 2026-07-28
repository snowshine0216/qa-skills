# qa-browser-test runStage.mjs decomposition — discovered defects

Defects noticed while establishing the ratchet baseline over
qa-browser-test, but deliberately not fixed in this slice — each deserves
its own PR and its own reviewer, and fixing them here would blur a
structural-movement-only slice with behavior changes.

## STATUS (2026-07-28) — every entry in this register is now CLOSED or ruled on

- **D1** — fixed in its own PR: `runStage.mjs` now uses `lib/isMainModule.mjs` and is
  listed in `test-support/tests/mainGuardSymlink.test.mjs`'s `ENTRY_POINTS`.
- **D3–D10** — closed by the single mechanical comment-reconciliation pass those entries
  repeatedly asked for. **63 files, comments only** (mechanically verified: zero
  non-comment lines in the diff).
- **The vacuous boundary test** (the one thing that pass deliberately deferred, recorded
  below) — closed in its own PR, [#441](https://github.com/xuyin_mstr/qa-skills/pull/441).
- **D2** stands as recorded — a ruled-on deviation, not a defect to fix.
- **D5 item 2 / D6 item 2 remain retracted.** Re-read at HEAD during the pass; the
  `objectCreationStage.mjs` sentence parses exactly as the retraction says and was left
  untouched. The register was right to retract, and right to warn the pass not to
  "correct" it.

**D10's methodological warning was correct, and understated.** The identifier-and-filename
greps the D3–D9 audits used found 17 files. Re-running them alongside a prose sweep — a
mechanical check of every `above`/`below` positional claim against whether its referent is
actually declared *or* imported in that same file, plus every "only caller is" phrasing —
found the true scope to be **63 files**. The register named roughly a quarter of it.

Three classes the register never reached, all found by the prose sweep:

1. **Positional claims whose referent moved to a sibling module** — `reviewStage.mjs`'s
   "runObjectCreation stage handlers above", `reviewDispatch.mjs`'s
   "loadPendingRewriteRequests, above", `executionRequests.mjs`'s "buildEligibilityInputs
   (above)", `coverageGate.mjs`'s "routeShardedGateViolation path below",
   `unitScheduling.mjs`'s "hasReopenableBlockedUnit below".
2. **Whole `runStage.mjs`-attribution clusters in files no D entry listed** —
   `gateRouter.mjs` (5 sites), `scheduler.mjs`, `retryClassifier.mjs`,
   `objectRequirements.mjs`, `scratchLifecycle.mjs`, `v3ObjectReconcile.mjs`,
   `laneScheduler.mjs`, `atomicUnitCommit.mjs`, and ~20 test files.
3. **One out-of-family find** — `coverageValidator.mjs:9` named
   `formatFixtureLine`/`formatDependsOnLine` as living "below" in that file and attributed
   them to `testPlanBuilder.mjs`. Both wrong, and unrelated to this decomposition (the
   renderers live in `test-plan/progressScaffold.mjs`; the local functions are named
   `expectedFixtureLine`/`expectedDependsOnLine`). Predates the project by months.

**Where line numbers appeared in a citation, the pass removed them rather than updating
them.** Every stale line-number citation the register recorded (D3's `:1088`/`:1102`,
D5's `(2860)`/`(2200, 2479)`, D7's `~runStage.mjs:2337`) was stale *before* the slice that
noticed it. A file-plus-symbol reference survives a move; a line number does not.

### One thing this pass deliberately did NOT fix — since CLOSED by #441

`test/run-artifacts/repositoryBoundary.test.mjs`'s "runStage.mjs no longer contains any
quoted legacy-artifact path directive of its own" case was **vacuous**: it scanned
`pipeline/runStage.mjs`, which the decomposition reduced to header + imports + main guard,
so it passed because there was no code left to scan, not because the Task 14 relocation
held. The v1 review branch it was written to guard lives in `review/reviewStage.mjs`.
Repointing it is a *test* change, and folding that into a comments-only pass would have
broken the same never-mix rule this register exists to enforce, so the comment stated the
vacuity in place and the fix took its own PR.

**Closed by [#441](https://github.com/xuyin_mstr/qa-skills/pull/441).** The case now scans
the whole `review/` tree minus `shardedReviewStage.mjs`, the module that legitimately owns
both literals. Two things beyond the repoint, so the replacement could not inherit the same
defect: it scans via `findMatches` directly rather than `scanFileText` (which consults
`ALLOWLIST`, so allowlisting a scanned file used to silence this pin *and* the main scan
together), and it asserts `reviewStage.mjs` is in the scanned set, so a rename fails loudly
instead of quietly measuring an empty set.

Proven by mutate-observe-revert on both sides of the fix. With `reviewStage.mjs`'s
`legacyReviewResultFile(opts.runDir)` reverted to `join(opts.runDir, 'review_result.md')`,
the OLD case **passed** (4 passed, only the main scan red) — the vacuity reproduced — and
additionally allowlisting the file made **all 5** pass with the literal live in production.
The new case fails on that regression, and **still** fails once the file is allowlisted.
Both probes reverted; production left byte-identical.

## D1

**D1 — `runStage.mjs` hand-rolls its main guard and is unguarded against the symlink failure mode.**
`skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs:3621-3626` compares `import.meta.url` against `realpathSync(process.argv[1])` locally instead of using the shared `lib/isMainModule.mjs`, and the file is **absent** from `test-support/tests/mainGuardSymlink.test.mjs`'s hand-maintained `ENTRY_POINTS` list. That list exists precisely to catch entrypoints that silently exit 0 when reached through this repo's `.claude/skills/<name> → skills/<name>` symlink. Not fixed here: this project is structural-movement-only. Fixing it is a one-line import swap plus one `ENTRY_POINTS` entry, and deserves its own PR and its own reviewer.

## D2

**D2 — Slice 1's `batch/dispatchBatch.mjs` and `batch/prepBatch.mjs` baseline `oversizedModules` counts were hand-raised, not pruned.** This is a recorded, deliberate deviation from the ratchet's normal operating mode, ruled on explicitly by the repository owner — not a bug, and not something absorbed silently.

**What was edited.** `test-support/qbt-ratchet/baseline.json`'s `oversizedModules` entries for `skills/qa-browser-test/scripts/lib/batch/dispatchBatch.mjs` (601 -> 603 lines) and `skills/qa-browser-test/scripts/lib/batch/prepBatch.mjs` (220 -> 222 lines) were hand-edited upward by 2 lines each, in the same commit that broke the `runStage <-> prepBatch <-> dispatchBatch` cycle.

**Why the growth was unavoidable.** Cycle-breaking required repointing one import line — `import { buildEligibilityInputs, buildExecutionRequests, readProgressTextOrNull } from '../pipeline/runStage.mjs'` — to the three symbols' three separate new physical homes (`coverage-contract/eligibilityInputs.mjs`, `scenario-execution/executionRequests.mjs`, `progress-tracking/progressRead.mjs`). Three symbols now genuinely live in three different domains; there is no fourth module that already legitimately re-exports all three, and inventing one purely to keep this import a single line would create exactly the kind of facade-routed re-export the ratchet's own `facadeRoutedImports` check separately flags and discourages. The honest fix is three import lines, which is 2 lines longer than the one it replaced.

**What invariant this breaches.** The `ratchet.mjs` comment at the top of the module states the design intent directly: "a baseline entry can only ever leave the baseline..., never grow silently." `--update` enforces this by refusing to write when the current tree has *any* live regression, including a grown-but-still-oversized module — it only prunes entries that have resolved to compliance. Hand-raising a recorded count is exactly the operation `--update` is built to refuse. This was done anyway, once, by hand.

**Why it cannot recur across Slices 2-8.** Checked, not assumed: after Slice 1, zero production modules import `runStage.mjs` — the remaining 14 importers of `skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs` are all test files, which `isProductionModule` (the ratchet's own production/test partition) excludes from scope by construction. Slices 2-8 all move code *out of* `runStage.mjs` into new homes; `runStage.mjs` itself only ever shrinks from here, and its only remaining importers are tests. Slice 1 — repointing two *other* already-oversized production modules' imports away from `runStage.mjs` — was the one and only slice where an already-oversized production module could gain lines from this decomposition. No future slice repoints a production module's import of `runStage.mjs`, because none remain.

**Disposition.** The repository owner reviewed this exact deviation and ruled explicitly: keep the `601 -> 603` and `220 -> 222` edits as a one-off, on the record here.

## D3

**D3 — `test/reviewExhaustionCleanup.test.mjs`'s docblock cites `runStage.mjs` line numbers for constructs that no longer live there.** Lines 21-22 read: "execution actually reaches the unlink at runStage.mjs:1088 instead of short-circuiting at the ... guard at line 1102." Both references were already stale at the pre-Slice-3 base (the file has moved substantially across Slices 1-2 without this comment being updated) — Slice 3 makes it doubly wrong, because after this slice `runStage.mjs` contains neither construct at all: the `unlink` call now lives in `skills/qa-browser-test/scripts/lib/review/reviewExhaustionHandlers.mjs` (inside `handleReviewExhausted`, line 107) and the `if (task.stages.review.status === 'completed') return state` short-circuit guard now lives in `skills/qa-browser-test/scripts/lib/review/reviewStage.mjs` (inside `runReview`, line 43). Not fixed here: this is a comment-only correction inside a test file, and Slice 3 is structural-movement-only — editing test prose (even a docblock) beyond the one permitted import repoint is out of scope for this slice. The test's actual assertions are unaffected and still pass; only the line-number citations in its explanatory comment are wrong.

## D4

**D4 — Slice 5 left five stale forward/reverse references across four files, all naming moved coverage-contract-v2 functions as if they still lived in (or still stood above/below content in) `runStage.mjs`.** Every one of these was accurate before Slice 5 and false after it, and none was fixed — each is a comment-only correction outside the one permitted edit class for a structural-movement slice (adding `export`, rewriting import statements). All five deserve fixing in a single follow-up pass rather than being rediscovered one at a time; none should be fixed piecemeal, because a partial fix would leave the remaining ones looking like they were the only ones missed.

1. **`runStage.mjs`, the "Coverage-contract v2: immutable manifest generation" section-overview comment (lines 266-284) — "see `assertManifestNotStale` below."** This comment introduces the whole coverage-contract-v2 section, not any single function's own leading comment, so Slice 5's reconnaissance correctly scoped it out of `assertManifestNotStale`'s own contiguous-comment move (that move is `isCoverageContractV2` through `assertManifestNotStale`, old lines 296-469). `assertManifestNotStale` genuinely was "below" it before this slice; it now lives in `skills/qa-browser-test/scripts/lib/coverage-contract/manifestGeneration.mjs`. The section this comment introduces (`isCoverageContractV2`, `resolveExecutionContractForRun`, `generateCoverageExecutionManifest`, `assertManifestNotStale`) has left the file entirely; the comment now sits directly above three unrelated Slice-7 functions (`isUnitEligibleInRun`, `emitExpansionForTerminalFailures`, `applyV2SchedulerSideEffects`) it was never about.
2. **`runStage.mjs:275`** — "must hard-fail through the `validateFixtureCoverage` gate below, not silently degrade to the v1 path." `validateFixtureCoverage` is no longer imported into or referenced anywhere in this file; its only call site (inside `generateCoverageExecutionManifest`) and its import both left with Slice 5. There is no "below" to point to.
3. **`runStage.mjs:595`** — "matching the freeze-time identity contract (`generateCoverageExecutionManifest`, above)." This sits inside a still-resident function (part of the execution/progress-reconciliation stage, untouched by Slice 5) and is **outside** the section-overview comment block in item 1 above — a separate site, not covered by fixing item 1. `generateCoverageExecutionManifest` is no longer "above" it, or anywhere in this file.
4. **`coverage-contract/manifestBuilder.mjs:207`** — "(see runStage.mjs's `generateCoverageExecutionManifest` / `assertManifestNotStale`, which picks `buildManifestLegacy` for exactly that case)." Both named functions now live in `coverage-contract/manifestGeneration.mjs`, a sibling module to `manifestBuilder.mjs` itself, not in `runStage.mjs`.
5. **`coverage-contract/v2ManifestGuard.mjs:82`** (docblock) — "Full staleness/content-hash freshness checking is NOT this function's job — that stays runStage.mjs's (`generateCoverageExecutionManifest` / the stale-manifest guard around it)." Same misattribution as item 4.
6. **`coverage-contract/manifestSchemaVersion.mjs:8`** — "Callers (runStage.mjs's `generateCoverageExecutionManifest`) use this to pick which builder can safely re-derive an on-disk manifest for a resume hash comparison." Same misattribution.

Items 4-6 are the same class D3 records for a test file (`reviewExhaustionCleanup.test.mjs`), except all three here are **production** modules, not test files. None of the five/six sites were touched — Slice 5's only permitted edits were adding `export` to `runTestPlan` and rewriting import statements; a comment fix, however small, is outside that class. Fixing the set is a handful of one-line/one-reference edits (repoint each mention to `coverage-contract/manifestGeneration.mjs`, or generalize items 1-3 to stop citing a specific file) and deserves its own PR and its own reviewer, per this file's existing house rule (see D1-D3).

## D5

**D5 — Slice 6 makes one Slice-2 module header comment false: it claimed `runFinalReport` "stays in `runStage.mjs`", and it no longer does.** Same class as D4 (a comment that was accurate when written and is now false because the function it names moved), except the stale comment here predates Slice 5 *and* Slice 6 — it was written in Slice 2 and was already carrying a stale line-number citation before this slice touched anything.

1. **`skills/qa-browser-test/scripts/lib/unit-commit/findingsSummary.mjs:4-5`** — "These three helpers serve `runFinalReport` (2860) and `runExecution` (2200, 2479), which both stay in `runStage.mjs`." The `(2860)`/`(2200, 2479)` line-number citations were already stale before Slice 6 (the file has moved substantially across Slices 1-5 without this comment being updated, the same shape D3 records for a test file). Slice 6 makes the claim doubly wrong for half of it: `runFinalReport` now lives in `skills/qa-browser-test/scripts/lib/run-reporting/finalReportStage.mjs`, not `runStage.mjs`. `runExecution` genuinely does still stay in `runStage.mjs` — only the `runFinalReport` half of the sentence is now false.
2. **RETRACTED — `skills/qa-browser-test/scripts/lib/object-provisioning/objectCreationStage.mjs:8` was never a defect.** (Caught in the final whole-branch review; false positive, not fixed because there is nothing to fix.) The struck item read: "...`findJustCompletedZeroFindingsScenario`), which serve `runFinalReport` and `runExecution` and stayed behind (see `unit-commit/findingsSummary.mjs`)." — and claimed this was "same misattribution" as item 1. It is not. This entry misparsed the sentence: the subject of "stayed behind" is the three named **helpers** (`buildFindingsSectionForReport`, `hasAnyScenarioResult`, `findJustCompletedZeroFindingsScenario`), not the two consumer functions in the relative clause ("which serve `runFinalReport` and `runExecution`"). "Stayed behind" cannot mean "stayed in `runStage.mjs`" — the same sentence's own parenthetical, "(see `unit-commit/findingsSummary.mjs`)", sends the reader to exactly the file Slice 2 relocated these three helpers into. The clause means "did not travel into `objectCreationStage.mjs`" (unlike the four object-creation functions this header comment otherwise describes) — true when Slice 2 wrote it and still true at HEAD: the three helpers live in `unit-commit/findingsSummary.mjs`, `runFinalReport` (now in `run-reporting/finalReportStage.mjs`) still imports and calls `buildFindingsSectionForReport` from there, and `runExecution` (now in `pipeline/executionStage.mjs`) still imports and calls `hasAnyScenarioResult`/`findJustCompletedZeroFindingsScenario` from there. The sentence needs no correction. Recorded here so the eventual mechanical follow-up pass does not "correct" correct prose.

Not fixed here: item 1 is a comment-only correction in a file this slice did not otherwise touch, outside the one permitted edit class for a structural-movement slice (adding `export`, rewriting import statements). Found via a full-repo grep for each moved symbol's name (`grep -rn '\bsymbol\b'`) as part of this slice's import-dead-code audit. Deserves fixing in the same follow-up pass as D4.

## D6

**D6 — Slice 7b (Task 12b) makes D5 item 1's comment doubly wrong: the `runExecution` half, true when D5 was written, is now also false.** D5 recorded that `runFinalReport` had left `runStage.mjs` while `runExecution` genuinely still stayed — "only the `runFinalReport` half of the sentence is now false." Slice 7b moves `runExecution` itself into `skills/qa-browser-test/scripts/lib/pipeline/executionStage.mjs`, so as of this slice **both** named functions in that one comment are wrong, not one:

1. **`skills/qa-browser-test/scripts/lib/unit-commit/findingsSummary.mjs:4-5`** — "These three helpers serve `runFinalReport` (2860) and `runExecution` (2200, 2479), which both stay in `runStage.mjs`." Neither function stays in `runStage.mjs` as of this slice; `runFinalReport` lives in `run-reporting/finalReportStage.mjs` (per D5) and `runExecution` now lives in `pipeline/executionStage.mjs`.
2. **RETRACTED — `skills/qa-browser-test/scripts/lib/object-provisioning/objectCreationStage.mjs:8` was never a defect, for the same reason D5 item 2 was retracted.** (Caught in the final whole-branch review, alongside D5's retraction; false positive, not fixed because there is nothing to fix.) This entry's original item read: "...which serve `runFinalReport` and `runExecution` and stayed behind (see `unit-commit/findingsSummary.mjs`)," and claimed the escalation "neither function 'stayed behind' in `runStage.mjs` any longer." That repeats D5 item 2's misparse: "stayed behind" describes the three helpers, not `runFinalReport`/`runExecution`, and the sentence remains accurate at HEAD regardless of which file currently houses either consumer function — see D5's retraction for the full parse.

Not fixed here, for the same reason D5 gives: item 1 is a comment-only correction in a file this slice did not otherwise touch, outside the one permitted edit class for a structural-movement slice. Deserves fixing in the same follow-up pass as D4/D5 — by the time that pass happens, it should re-check the sentence fresh rather than trust either this entry's or D5's characterization, in case a later slice moves `runExecution` or `runFinalReport` again.

## D7

**D7 — Slice 7b makes seven more production comments false: each attributes `runExecution` (or "the execution seam") to `runStage.mjs`, and none of them do anymore.** Found by a repo-wide `grep -rn "runStage.mjs" skills/qa-browser-test/scripts/lib | grep -i 'runExecution\|execution'` as part of this slice's import-dead-code audit — the same method D4/D5/D6 used, widened to catch attribution comments outside the two files D5/D6 already cover.

Every quote below is the complete sentence (or, where noted, the complete
sentence plus an explicit trailing marker) containing the stale
attribution — not a fragment cut mid-sentence — after a prior draft of
this entry quoted `scenarioRunner.mjs` as if "I/O handled by the caller
(`runStage.mjs`)." were a complete, period-terminated sentence when the
source actually continues "— with one sanctioned exception:". Each line
range below is the full span the quote is drawn from.

1. **`skills/qa-browser-test/scripts/lib/unit-commit/reconciler.mjs:362-364`** — "the caller (`runStage.mjs`'s `runExecution`), which DOES see `test_progress.md`'s marker, owns the typed `V2_MANIFEST_REQUIRED` decision for that case." `runExecution` now lives in `pipeline/executionStage.mjs`.
2. **`skills/qa-browser-test/scripts/lib/coverage-contract/eligibility.mjs:1-2`** — "ONE shared eligibility predicate for serial AND parallel scenario selection (`runStage.mjs`'s `runExecution`)." Same misattribution.
3. **`skills/qa-browser-test/scripts/lib/coverage-contract/v2ManifestGuard.mjs:14-17`** — "This module owns the one shared check every call site (`runStage.mjs`'s `runExecution`, `progressReconciler.mjs`'s `reconcileProgress`, `unit-commit/reconciler.mjs`'s `reconcileFromDisk`) uses so none of them reimplements signal detection or the validity contract." Same misattribution (the other two named call sites are unaffected).
4. **`skills/qa-browser-test/scripts/lib/coverage-contract/v2ManifestGuard.mjs:68-69`** — "Used where a single call site owns the entire 'any v2 signal at all' check (`runStage.mjs`'s `runExecution`)." Same misattribution.
5. **`skills/qa-browser-test/scripts/lib/unit-commit/quarantineStore.mjs:37-39`** — "the materializeProjection → quarantine-if-any pattern repeated at three call sites (`runStage.mjs`'s freeze + execution seams, `reconciler.mjs`'s scenario fold) — extracted into one shared helper." The "execution" half of "freeze + execution seams" no longer lives in `runStage.mjs`; the "freeze" half is a pre-existing D4-class staleness (the freeze call site left in Slice 5).
6. **`skills/qa-browser-test/scripts/lib/scenario-execution/scenarioRunner.mjs:3-4`** — "Pure functions handle sorting, filtering, and prompt building. I/O handled by the caller (`runStage.mjs`) — with one sanctioned exception:" (quoted in full through the colon; the next two lines go on to name `loadExecBriefing()` as that exception — only the "I/O handled by the caller (`runStage.mjs`)" clause is stale). This module's I/O-performing callers are now `pipeline/executionStage.mjs` (`buildExecutionPlan`, `buildScenarioManifest`, `buildScenarioBatchManifest`, `filterByIds`, `loadExecBriefing`) and `coverage-contract/v3ExecutionDispatch.mjs` (`buildScenarioPrompt`, `buildScenarioManifest`, `buildScenarioBatchManifest`) — neither is `runStage.mjs`.
7. **`skills/qa-browser-test/scripts/lib/batch/prepBatch.mjs:55-56`** — "Mirrors `runExecution`'s own `hasProgress`/no-progress split (`runStage.mjs`) MINUS the task.json-repair half (`reconcileScenariosWithTask` / `materializeAndQuarantine`):" (quoted in full through the colon). Same misattribution.

A close relative, **not** added as a new item because it was already wrong before this slice (D3-class pre-existing staleness, now compounded rather than newly broken): **`skills/qa-browser-test/scripts/lib/batch/prepBatch.mjs:25-26`** — "the SAME second reconcile `runExecution` itself performs (`~runStage.mjs:2337`, unconditionally whenever progress exists) before it ever derives scenarios/builds prompts." The `:2337` line number was already stale before this slice (`runStage.mjs` has shrunk across every prior slice without this citation being updated); after this slice the file half of the citation is wrong too, not just the line number.

Not fixed here, same reasoning as D4/D5/D6: comment-only corrections in files this slice did not otherwise touch, outside the one permitted edit class for a structural-movement slice. Deserves fixing in the same follow-up pass as D4/D5/D6 — all four entries name the same underlying problem (this decomposition has no mechanism that keeps a "where does X live" comment in sync with X's actual current file) and are better fixed together than piecemeal.

## D8

**D8 — Slice 8 (Task 13) drops five non-contiguous comment blocks that had no "stay in place" option left, because `runStage.mjs`'s terminal state permits nothing beyond header + imports + main guard.** Every prior slice in this project applied the same contiguous-leading-comment move rule Slice 7b stated explicitly ("a comment moves with its function only if no blank line separates them; otherwise it stays exactly where it was") and simply left the non-contiguous loser in `runStage.mjs`, because the file still had a body for it to sit in. Slice 8 is the first slice where that is not true.

**Correction to this entry's first version:** that version treated "the rule's consequent (stay in place) is impossible" as meaning "therefore delete" for all five, and it was wrong to. When a rule's consequent becomes impossible, the rule falls silent — it does not silently re-target to deletion. Deletion is exactly as much an invented disposition as relocation would have been for a comment the rule no longer covers; it only looked like the null action because four of the five happen to lose nothing by disappearing. Four are genuinely content-free (three organizational banners, one already-inert per D4), so deleting them costs nothing regardless of which disposition is "correct." The fifth was not content-free, and originally being deleted anyway on a false consistency argument ("the same class of edit" as the other four) was the mistake: losing a design rationale and losing a section divider are not the same class of loss just because the same rule failed to cover both.

1. **`// --- Stage implementations ---`** (old line 153) — a bare section banner, separated from `runProfileCollection` by a blank line. Deleted. Purely organizational; no information lost.
2. **The "Coverage-contract v2: immutable manifest generation (Task 3, ADR 0024)" block** (old lines 228-246) — already recorded as stale and orphaned by D4 item 1 (its subject, `assertManifestNotStale` and siblings, left in Slice 5). Deleted. This slice does not create the staleness; it removes the by-then-inert text D4 could only flag. Its content demonstrably survives anyway, in substance, in `coverage-contract/manifestGeneration.mjs`'s own header (see D9's new fifth site for the one place that header is itself now wrong).
3. **The "user_plan_approval (Task 16, Increment 3 ...)" block** (old lines 248-254) — **relocated, not deleted.** Moved into `pipeline/userPlanApprovalStage.mjs`'s header comment, directly above `runUserPlanApprovalStage`, since authoring a destination module's header is a different act from moving a function body and does not touch the one rule (every other new module in this slice, and every prior slice, added its own header the same way). Separation from the function by a blank line in the original file governs whether a comment travels *with the function as part of the same edit*, not whether its content may be *authored into* the destination module's own header — conflating the two was this entry's original error.

   **The relocated text was also corrected, not reproduced verbatim, because it was not "still fully accurate" as this entry originally claimed.** Two specific claims in the original wording were false, and both were false *before* Slice 8 — this slice did not create them, only inherited and (in the first draft of this entry) repeated one of them uncritically:
   - It claimed "the ENTIRE dispatch/resume/digest-binding/feedback-routing state machine lives in pipeline/progressApprovalStage.mjs." False: per `runUserPlanApprovalStage`'s own body (byte-identical since Slice 8, and before it), `coverage_contract_version === 3` manifests route to `v3ApprovalStage.mjs` instead. The state machine is split across the two, not wholly owned by either.
   - It claimed the wiring was "`user_plan_approval: runProgressApprovalStage`." False at the base commit already: `STAGE_HANDLERS` (now in `pipeline/stageDispatch.mjs`) reads `user_plan_approval: runUserPlanApprovalStage` — the wrapper itself, not the v2 delegate it calls.

   The relocated header now states the delegation pattern and the reason for it (mirrors `runTestPlan`/`runReview`'s own delegation), with both specifics corrected: the v2/v3 split, and the actual `STAGE_HANDLERS` entry name.
4. **`// --- Main dispatch ---`** (old line 266) — a bare section banner, separated from `STAGE_HANDLERS` by a blank line. Deleted. Purely organizational; no information lost.
5. **The "Post-dispatch helpers: scenario metadata write + verification (Block 1 / 3)" banner** (old lines 522-524) — separated from `writeScenarioMeta`'s JSDoc by a blank line. Deleted. Purely organizational (the three JSDoc blocks it introduced all moved to `unit-commit/legacyMeta.mjs` intact); no substantive information lost.

This entry is now a pointer, not a tombstone: item 3's content is not lost, it lives at `pipeline/userPlanApprovalStage.mjs`'s header, corrected. Items 1/2/4/5 remain genuinely deleted, and correctly so — nothing in the correction above changes their disposition, since none of them had surviving content to relocate.

## D9

**D9 — Slice 8 makes six comments false, in four production files and two test files, all naming `runStage.mjs` for `STAGE_HANDLERS`, `main`, `user_plan_approval`, or a since-deleted section comment — none of which are accurate any longer.** Items 1-4 were found by the same `grep -rn "runStage.mjs"` audit method D4-D7 used, widened this time to also match the specific symbol names this slice moved (`STAGE_HANDLERS`, `main()`, `user_plan_approval`) across `skills/qa-browser-test/scripts/lib` and `skills/qa-browser-test/scripts/test`. Items 5 and 6 were added afterward, on reviewer correction: item 5 because the original pass under-read a comment block its own grep had already matched, item 6 because it is a pre-existing (Slice 3) inaccuracy the reviewer caught independently — both are folded in here rather than tracked as a separate entry.

Production files (same class as D4 items 4-6 and D7):

1. **`skills/qa-browser-test/scripts/lib/pipeline/executionStage.mjs:7`** — "Its only surviving caller is `runStage.mjs`'s `STAGE_HANDLERS` dispatch table, which imports it back." Written by Slice 7b, accurate at the time. `STAGE_HANDLERS` now lives in `pipeline/stageDispatch.mjs`.
2. **`skills/qa-browser-test/scripts/lib/batch/prepBatch.mjs:16`** — "the SAME disk-is-source-of-truth reconciliation every other stage already runs before it reads task.json (`runStage.mjs`'s `main()`)". `main` now lives in `pipeline/stageDispatch.mjs`. This file already carries two D7-class staleness sites (D7 item 7 and the close relative D7 records but does not number); this is a third, distinct site in the same file.

Test files (same class as D3 and D4 item 1's test-docblock counterpart):

3. **`skills/qa-browser-test/scripts/test/runStageInitStrategyTest.test.mjs:79`** — "the error message reaches process.stderr via the `main()` catch in `runStage.mjs`". `main` now lives in `pipeline/stageDispatch.mjs`.
4. **`skills/qa-browser-test/scripts/test/runStageUserPlanApproval.test.mjs:2`** (docblock) — "Integration tests for the user_plan_approval stage in `runStage.mjs`." `runUserPlanApprovalStage` now lives in `pipeline/userPlanApprovalStage.mjs`.

Two more sites, added on review — one a production file and the worst-shaped site in this entire family, one a pre-existing inaccuracy in the file this slice's own edits were most careful about:

5. **`skills/qa-browser-test/scripts/lib/coverage-contract/manifestGeneration.mjs:5-9`** — "The 'Coverage-contract v2: immutable manifest generation' section-overview comment that used to sit above these four in `runStage.mjs` **stayed behind at its original location** — it introduces the whole section, not any one function's own contiguous leading comment block." This was true from Slice 5 (when it was written) through the start of Slice 8. Slice 8 deletes exactly that comment (D8 item 2), so this file now actively asserts the survival of text this same project just destroyed — not merely stale, but affirmatively contradicted by a change in the same project. Missed by this entry's own D9 audit despite the audit's grep hitting this exact file: `manifestGeneration.mjs` matches `runStage.mjs` on **both** line 3 ("Relocated verbatim from `runStage.mjs`: ...", still accurate) and line 7 (the stale "stayed behind" claim, in the sentence immediately following). The first match read fine, and the check stopped there instead of reading the rest of the same comment block — a real blind spot, not a false negative in the grep itself. The eventual reconciliation pass should read every full comment block a `runStage.mjs` grep hit lands inside, not just the first sentence containing the match.
6. **`skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs:25-26`** — the `export { runReview }` re-export comment claims "reviewExhaustionCleanup.test.mjs and review/reviewExhaustion.test.mjs **both** resolve it off `runStage.mjs`'s own module namespace." Only `reviewExhaustionCleanup.test.mjs:180,204` does (via dynamic `import('../lib/pipeline/runStage.mjs')`); `test/review/reviewExhaustion.test.mjs:27` imports `runReview` directly from `../../lib/review/reviewStage.mjs` and never touches `runStage.mjs`'s namespace. Written in Slice 3, not by Slice 8 — but it is the justification for the one export `runStage.mjs` still carries after this slice, so its accuracy matters more than an ordinary stale comment would.

Not fixed here, same reasoning as D4-D7: comment-only corrections in files this slice did not otherwise touch at all (`executionStage.mjs`, `prepBatch.mjs`, and `manifestGeneration.mjs` are each read by this slice's audit but not edited by it), outside the one permitted edit class for a structural-movement slice. `skills/qa-browser-test/scripts/test/runStageScenarioMeta.test.mjs:2` is the same shape again but already covered above in the "Repointed importers" discussion elsewhere in this project's `progress.md` — not duplicated here. Deserves fixing in the same follow-up pass as D4-D7 — **updated at the final whole-branch review (see D10): six separate entries (D4, D5/D6, D7, D9, D10) now name the identical underlying problem across 17 distinct files** (counted directly: D4's 4, D5/D6's 1 — down from the 2 originally claimed, since D5/D6 item 2 was retracted as a false positive during the same final review, see D5's correction — D7's 5 new, D9's 4 new, D10's 3 new; D10's fourth site, `pipeline/executionStage.mjs`, was already counted under D9 and adds no new file), which is itself the strongest argument for fixing them together with a single mechanical pass rather than six more one-off touches.

## D10

**D10 — the final whole-branch review found four more stale-comment sites every prior D-family audit missed, one of them wrong since the slice that wrote it.** All four survived D3 through D9 because those audits searched for the literal string `runStage.mjs` or for specific moved symbol names (`grep -rn "runStage\.mjs"` / `grep -rn '\bsymbolName\b'`) — none of these four sites is reachable that way. See the methodological-gap note below the numbered list; it is the reusable part of this entry.

1. **`skills/qa-browser-test/scripts/lib/coverage-contract/v3RolloutGuard.mjs:9-10`** — "`runStage.mjs` itself still calls this directly at its own two remaining v3-execution call sites (Slice 7 territory) and imports it back from here." At HEAD, `runStage.mjs` neither calls nor imports `assertV3RolloutMode`: a grep of `skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs` for `v3RolloutGuard`/`assertV3RolloutMode` returns nothing. The real call sites are `pipeline/userPlanApprovalStage.mjs:32`, `pipeline/executionStage.mjs:72`, and `review/reviewStage.mjs:51` — three, not the "two" the comment claims, and none of them `runStage.mjs`. This is the worst-shaped of the four: the surrounding paragraph exists specifically to explain the entrypoint reverse-dependency rule this module's own hoisting was designed to avoid, and it now asserts exactly the import edge that rule exists to prevent.
2. **`skills/qa-browser-test/scripts/lib/review/reviewArtifacts.mjs:8-9`** and **`skills/qa-browser-test/scripts/lib/review/reviewDispatch.mjs:11-12`** — both say `materializeReviewResultSnapshot`'s "only caller is `runStage.mjs`'s knowledge-save stage, not the review stage." Its only caller at HEAD is `run-reporting/finalReportStage.mjs:147`, inside `runFinalReport`. Checked the base commit (`e1ba0190`, before Slice 3 touched anything): the call site was already inside `runFinalReport` there too (line 3308) — `runKnowledgeSave` is a wholly separate function (line 3135) and the two never overlapped. **This was already wrong when Slice 3 wrote both comments**, not made wrong by some later slice moving something out from under it: wrong stage then, wrong file now.
3. **`skills/qa-browser-test/scripts/lib/pipeline/executionStage.mjs:150`** — "see `isSchedulingBlocked`/`SCHEDULING_BLOCK_CODES` above." Both names were established as `coverage-contract/unitScheduling.mjs` exports in Slice 1. Re-derived rather than assumed identical for both names, and the two turned out not to be: `isSchedulingBlocked` genuinely is still available "above" in this file — imported at line 36 (`from '../coverage-contract/unitScheduling.mjs'`) and used at lines 152, 160, 170, and 473 — so half the comment survives, by the accident of the import, not because a local definition still sits earlier in the file the way "above" originally meant. `SCHEDULING_BLOCK_CODES` has no such accident: it is not imported, defined, or referenced anywhere else in this file. The comment's "above" is unconditionally false for one of its two named symbols and only accidentally true, in a sense the author did not intend, for the other.

**The methodological gap — the reusable part of this entry.** Every D-family audit so far (D3-D9) found its sites via an identifier-or-filename grep: `runStage\.mjs` as a literal string, or a specific moved symbol's own name. None of these three sites is reachable that way. Item 1 never names `runStage.mjs` inside its own stale sentence (only in the module's own Slice-3 provenance line, which is accurate and not part of the claim). Item 2's two copies say "knowledge-save stage" in prose, never `runKnowledgeSave`. Item 3 says "above" — a positional claim with no identifier to grep at all. A comment describing a caller, a stage, or a position in prose instead of quoting the actual binding is invisible to an identifier-based audit by construction — that is why these three sites (four counting both `reviewArtifacts.mjs` and `reviewDispatch.mjs`) survived eight rounds of slice-close audits plus the D4-D9 sweeps. **The single mechanical follow-up pass D4/D5/D6/D7/D9 already call for needs to grep prose descriptions too — stage names, "above"/"below" positional claims, and "only caller is X" phrasing — not just identifiers and the literal `runStage.mjs` string.**

Not fixed here, same reasoning as D4-D9: comment-only corrections in files not otherwise touched by this review pass, outside the one permitted edit class for a structural-movement slice. Found during the final whole-branch review, after all eight slices closed — the last opportunity before the follow-up pass, and the reason this entry states the methodological gap explicitly rather than only adding three more sites silently.
