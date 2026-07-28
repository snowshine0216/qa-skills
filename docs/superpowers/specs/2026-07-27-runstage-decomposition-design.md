# Design — decomposing `qa-browser-test`'s `runStage.mjs`

**Date:** 2026-07-27
**Subject:** `skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs` (3,744 lines)
**Status:** approved, pending implementation plan
**Measured against:** `origin/main` @ `e1ba0190`, worktree
`.claude/worktrees/runstage-decomp`, branch `claude/qa-browser-runstage-decomp-plan`

---

## Problem

`runStage.mjs` is the CLI entrypoint for `qa-browser-test`'s 13-stage pipeline. It has grown to
3,744 lines holding 68 top-level declarations, of which **14 functions exceed 50 lines** when
measured on a real AST:

| Function | Lines | Function | Lines |
| --- | ---: | --- | ---: |
| `runExecution` | 565 | `runTestPlan` | 119 |
| `runObjectCreation` | 268 | `generateCoverageExecutionManifest` | 119 |
| `main` | 195 | `buildEligibilityInputs` | 78 |
| `runReview` | 176 | `parseArgs` | 77 |
| `runInit` | 169 | `runProfileCollection` | 72 |
| `runFinalReport` | 154 | `runV3Execution` | 59 |
| `runDependencyClassification` | 125 | `runKnowledgeSave` | 52 |

It drifted this far because the repository's only line-count ratchet
(`test-support/qpo-ratchet/`, `OVERSIZED_MODULE_LINES = 200`) is scoped to
`skills/qa-plan-orchestrator/scripts` alone. Nothing has ever measured this skill.

The drift is not only cosmetic. Running the qpo ratchet's own measurement machinery against
`skills/qa-browser-test/scripts` (temporary clone, `PRODUCTION_ROOT` and `CENTRAL_ENTRYPOINTS`
repointed; clone removed after measuring) reports, across 153 production files:

| Finding | Count |
| --- | ---: |
| Modules over 200 lines | 46 |
| Functions over 50 lines | 49 (**14 in `runStage.mjs`**) |
| Import cycles | **3** |
| Domain → entrypoint reverse dependencies | **2** |
| Facade-routed imports | 8 |
| Unresolvable dynamic imports | 0 |
| Distinct violation paths | 52 |

One of those cycles is `runStage.mjs ↔ prepBatch.mjs ↔ dispatchBatch.mjs`, and both reverse
dependencies are its two halves. That is a genuine architectural defect, invisible today only
because no gate looks here.

## Constraints

1. **The path `skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs` must never move.**
   `scripts/run.sh` invokes it by literal path at **8** `node` call sites (lines 160, 212, 244,
   270, 295, 537, 546, 551). Per the qpo decomposition project's own defect D1, a stale
   `${SCRIPT_DIR}/…/*.mjs` path in a shell script is a **silent no-op that exits 0**, not an
   error — the worst available failure mode.
2. **No behavior changes.** Pure structural extraction only, never mixed with a fix.
3. **The Phase 3a test suite is the safety net** and must stay green throughout.
4. **The machine is shared.** Multiple worktree sessions run vitest concurrently; a timeout may
   originate in another session. Check `ps aux | grep vitest` before treating one as a regression.

## Coupling surface — what actually depends on this file

Deliberately measured rather than assumed, because "205 files reference `runStage`" overstates the
risk by an order of magnitude.

| Kind of coupling | Count | Broken by moving code out? |
| --- | ---: | --- |
| Files mentioning the string `runStage` anywhere | 205 | No |
| Files that **ESM-import** it | 17 (2 production, 15 test) | Only if an export moves |
| Named exports consumed **anywhere** | 20 | Only the ones that move |
| Named exports consumed by **production** code | **3** | Slice 1 relocates all three |
| `node …/runStage.mjs` call sites in `run.sh` | 8 | No — path is stable |
| Test files referencing the path | 63 | No — path is stable |
| `SKILL.md` mentions | 6 | No — path is stable |

The three production-consumed exports are `buildEligibilityInputs`, `buildExecutionRequests` and
`readProgressTextOrNull`, all imported by `lib/batch/prepBatch.mjs` and `lib/batch/dispatchBatch.mjs`
— which `main()` in turn dynamically imports. That is the cycle.

## Precedent

`docs/2026-07-19-qa-plan-orchestrator-module-decomposition/` records a completed nine-batch
decomposition of the sibling skill's `runPhase.mjs`. Its outcome and its rules are the model here:

- `runPhase.mjs` was hollowed to **55 lines** and **stayed at its path**, explicitly because
  `run.sh:170` invokes it by literal path.
- Logic moved into domain directories; six new domains emerged during the work.
- `baseline.json` is now **empty in every category** — every grandfathered violation genuinely fixed.
- Behavioral defects found en route were recorded in `discovered-defects.md` and **left unfixed**,
  preserving the structural-only rule.

`qa-browser-test` starts from a better position: `scripts/lib/` already has 15 domain directories
(`coverage-contract/`, `unit-commit/`, `batch/`, `scenario-execution/`, `review/`,
`object-provisioning/`, `progress-tracking/`, `run-reporting/`, …). `runStage.mjs` is the outlier
that never got decomposed. `main()` also already lazy-imports six sub-command modules
(`runStageSubCommands.mjs`, `prepBatch.mjs`, `dispatchBatch.mjs`, `commitBatch.mjs`,
`v3AdminCli.mjs`, `ensureLanesAuthed.mjs`), so extraction is an established pattern in this very
file, not a new one.

## Approved decisions

| Decision | Chosen | Rejected |
| --- | --- | --- |
| Scope | `runStage.mjs` only; the other 45 oversized modules are baselined, not fixed | Also fixing the 2 object-provisioning cycles; a full 46-module decomposition |
| Ratchet | Parameterize `test-support/qpo-ratchet/` in place with a scope descriptor | Rename to `module-ratchet/`; fork a separate `qbt-ratchet/` |
| First slice | Break the cycle, then `runObjectCreation` | `runObjectCreation` first; `runExecution` first |

---

## Architecture

`runStage.mjs` becomes a thin CLI entrypoint — parse argv, resolve a handler, load state, call it,
save state — at its current, permanent path. Every stage handler and every helper moves into a
domain directory under `scripts/lib/`. Consumers that spawn it by path are untouched by
construction; the 17 ESM importers follow the exports to their new physical homes.

### Slice 0 — extend the ratchet

Three constants are the entire scope-coupling of the existing ratchet, verified by repointing them
and getting correct qa-browser-test measurements out the other side:

- `test-support/qpo-ratchet/scope.mjs:10` — `PRODUCTION_ROOT`
- `test-support/qpo-ratchet/graphAnalysis.mjs:14` — `CENTRAL_ENTRYPOINTS`
- `test-support/qpo-ratchet/cli.mjs:56-57` — `BASELINE_RELATIVE_PATH`, `ASSIGNMENTS_RELATIVE_PATH`

Everything else (`measure`, `parse`, `inventory`, `importGraph`, `facadeImportAnalysis`,
`batchClosure`, `baselinePruning`, `reportFormat`, `ratchet`) is already scope-agnostic.

Introduce a scopes registry; make those three modules take a scope descriptor whose **default is
today's qpo values**, so the 12 existing `test-support/tests/qpo*.test.mjs` files, both npm scripts,
`CHANGELOG.md` and the seven qpo decomposition docs all stay valid without edits. Add for
qa-browser-test: its own
`baseline.json` + `assignments.json`, an `npm run ratchet:qbt` (+ `:close`), and a second gate test
mirroring `test-support/tests/qpoRatchetGate.test.mjs`.

The gate test is what makes the ratchet **enforcing rather than descriptive** — it runs inside the
ordinary `npx vitest run`, so no separate CI wiring is required (this repo has no CI; the test
suite is the only gate).

The initial qa-browser-test baseline records reality unchanged: 46 oversized modules, 49 oversized
functions, 3 cycles, 2 reverse dependencies, 8 facade-routed imports, 52 violation paths. Those 45
other modules are **frozen, not fixed** — they cannot grow, and they are out of scope.

Slice 0 must also **prove the gate bites**: mutate a file so a module grows, observe red, revert.
A gate nobody has watched fail is a gate nobody can rely on. This mirrors the mutation discipline
the qpo project applied to its own ratchet and `pruneBaseline`.

### Slice 1 — break the cycle

Four new modules, all pure relocation:

| New module | Receives |
| --- | --- |
| `lib/progress-tracking/progressRead.mjs` | `readProgressOrNull`, `readProgressTextOrNull`, `resolveProgressPath` |
| `lib/pipeline/stageLimits.mjs` | `MAX_SPAWN_ATTEMPTS` |
| `lib/coverage-contract/unitScheduling.mjs` | `SCHEDULING_BLOCK_CODES`, `isSchedulingBlocked`, `statusForScheduling`, `isObjectEntryReady`, `buildDependencyView`, `computeSetupBlockedUnits`, `buildEligibilityInputs`, `persistBlockedReasons`, `hasReopenableBlockedUnit` |
| `lib/scenario-execution/executionRequests.mjs` | `buildExecutionRequests` |

`batch/prepBatch.mjs`, `batch/dispatchBatch.mjs` and `runStage.mjs` then all import *downward* into
these four; none imports another. The `runStage ↔ prepBatch ↔ dispatchBatch` cycle and both reverse
dependencies disappear, and `npm run ratchet:qbt -- --update` prunes them from the baseline — the
second, independent proof that the new gate is live and correctly wired.

This mirrors qpo batch 6, which created `draftPaths/` for exactly this purpose: to break a
`runPhase4_5.mjs → runPhase.mjs` reverse dependency that was holding an 8-module cycle together.

### Slices 2–8 — the remaining stage handlers

One PR per slice, ordered by descending entanglement-adjusted risk. "Safety net" counts test files
that drive the stage through a real subprocess.

| # | Extraction | Target | AST lines | Safety net |
| ---: | --- | --- | ---: | --- |
| 2 | `runObjectCreation` + `buildFindingsSectionForReport`, `collectZeroFindingObjectEntries`, `hasAnyScenarioResult`, `findJustCompletedZeroFindingsScenario`, `warnIncompleteObjectsAtHandoff` | `object-provisioning/objectCreationStage.mjs` | 268 | 1 subprocess file + 3 direct importers |
| 3 | `runReview` + `runCoverageGate`, `handleGateViolation`, `routeShardedGateViolation`, `stopOnUnroutableGateViolation`, `promptReviewExhaustion`, `grantReviewExhaustionBatch`, `grantReviewExhaustionWaiver`, `handleReviewExhausted`, `dispatchShardedReview` | `review/reviewStage.mjs` | 176 + ~230 | 3 files |
| 4 | `runInit` + `buildStage2SeedAwarePrompt`, `assertSeedEntriesPreserved`; `runDependencyClassification` | `pipeline/initStage.mjs`; `object-provisioning/dependencyClassificationStage.mjs` | 169 + 125 | 3 + 3 files |
| 5 | `runTestPlan`; `generateCoverageExecutionManifest` + `isCoverageContractV2`, `resolveExecutionContractForRun`, `assertManifestNotStale`, `loadPendingRewriteRequests` | `test-plan/testPlanStage.mjs`; `coverage-contract/manifestGeneration.mjs` | 119 + 119 | 3 files + 5 importers |
| 6 | `runFinalReport`, `runKnowledgeSave`, `runReproReport`, `runSuggestionGeneration`, `runGithubIssues`, `maybeWriteDerivedRunUsage`, `materializeReviewResultSnapshot` | `run-reporting/reportingStages.mjs` | 154 + 52 + 3 stubs | 2 + 2 + 1 files |
| 7 | `runExecution`, `runV3Execution`, `v3DispatchEntries`, `emitV3ExecutionManifest`, `assertV3RolloutMode`, `applyV2SchedulerSideEffects`, `emitExpansionForTerminalFailures`, `isUnitEligibleInRun` | `pipeline/executionStage.mjs` + sub-modules | **565** + 59 | **13 files** |
| 8 | `parseArgs`; `main`'s `STAGE_HANDLERS` + verb dispatch; `writeScenarioMeta`, `writeObjectMeta`, `verifyScenarioMeta`; `closeSharedSession`, `closeOnceIfNeeded`, `runProfileCollection`, `shouldRetrySkipped`, `liftSkippedToPending`, `spawnSignal` | `pipeline/cliArgs.mjs`, `pipeline/stageDispatch.mjs`, `unit-commit/*`, `browser-session/*` | 195 + 77 + rest | broad |

`runExecution` is deliberately **late, not early**. It is the most entangled function in the file —
v3 execution runtime, scheduler side-effects, lane assignment, gate waivers, v1/v2/v3 branching —
and by slice 7 the ratchet has six slices of demonstrated behavior behind it. Its 13-file subprocess
safety net is the best of any stage, but coverage is not a substitute for a proven instrument.

Slice 7 may need to split into two PRs. 565 lines is larger than any single extraction the qpo
project attempted, and the plan should treat splitting as expected rather than exceptional.

## Data flow

Unchanged. This is the point. `run.sh` → `node runStage.mjs <stage> <runDir>` → `loadState` →
`reconcileFromDisk` → handler → `saveState`, with `SPAWN_MANIFEST:` emitted on the `SpawnSignal`
path. Slices move *where a function is declared*, never *when it is called or what it returns*.

## Error handling

Also unchanged, and that is a hard requirement: `main()`'s `SpawnSignal` catch, the `LEGACY_LAYOUT`
exit-2 branch, the `strategy_test_run_dir == null` resume guard, the `isRunCompleted` short-circuit
with its `POST_COMPLETION_STAGES` bypass, and the `debugAppend`-then-rethrow tail all keep their
exact current semantics and ordering. Slice 8 relocates the dispatch table around them without
reordering them.

One ordering constraint is load-bearing and must be carried into the plan verbatim: in
`runKnowledgeSave`, the idempotent-resume check runs **before** the strategy-test-run usability
assertion. Reversing them makes a legitimately finalized run get skipped instead of marked
completed. This was a real bug, caught by `runStageKnowledgeSave.test.mjs`, and is recorded in the
BCIN-8194 handoff's Deviations section. **Do not reorder these.**

## Testing

Per slice, all three, no exceptions:

1. `npx vitest run skills/qa-browser-test lib` at **2 failed / 5,862 passed / 4 skipped** or better.
   That is this session's measured baseline on a fresh worktree at `origin/main` (379 test files,
   70s). The two failures are pre-existing and unrelated —
   `lib/tests/qaSkillDocumentationDiagrams.test.mjs`, root-caused to commit `9a2e1b2b` in a separate
   `qa-skill-enhancements-docs` workstream, and explicitly out of scope per the BCIN-8194 handoff.
2. `npm run ratchet:qbt` exits 0 — no new violation, nothing grew, no new cycle or reverse
   dependency, every violation assigned to a slice.
3. `npm run ratchet:qbt:close slice-N` exits 0 — the **absolute** limits (module ≤ 200 lines, every
   function ≤ 50) for that slice's files, which the plain check deliberately does not enforce. The
   qpo project learned this the hard way: a function that shrank from 150 to 62 against a 50-line
   limit passes a regression check and fails a closure check.

Before trusting any timeout, run `ps aux | grep vitest` — another worktree session was running the
suite concurrently while this design was measured.

## Two rules that make the refactor safe

**Pure structural movement only.** A moved function body must be byte-identical modulo import lines.
Behavioral defects noticed en route are written to the project's `discovered-defects.md` and left
unfixed. One is already known and recorded here rather than fixed: `runStage.mjs` hand-rolls its
main guard with `realpathSync(process.argv[1])` (lines 3621-3626) instead of the shared
`lib/isMainModule.mjs`, and it is **absent from `test-support/tests/mainGuardSymlink.test.mjs`'s
hand-maintained `ENTRY_POINTS` list** — precisely the silent-exit-0 class of defect that list exists
to catch, in a file reached through this repo's `.claude/skills/<name> → skills/<name>` symlink.
Noted, not fixed, not in scope.

**Every slice needs a baseline hand-edit.** Moving a function changes its `path::name` baseline key,
so the ratchet reports it as a *new* violation and `--update` refuses to write. This is documented
behavior (`cli.mjs`'s usage text says so, and a qpo test pins that it says so), it is not a bug, and
it will be hit eight times. The plan must budget for it at every slice rather than treating the
first occurrence as a surprise.

## Project documentation

Following the qpo precedent, the work accretes a doc directory at
`docs/2026-07-27-qa-browser-test-runstage-decomposition/` holding `progress.md` (per-slice log) and
`discovered-defects.md` (behavioral defects found and deliberately not fixed). This design document
is the spec those two refer back to.

## Out of scope

- The other 45 oversized modules — baselined so they cannot grow, otherwise untouched.
- The two object-provisioning cycles (`advisoryClaims ↔ componentReadiness`; the four-module
  `objectsLayout`/`objectsRecovery`/`objectsRepository`/`objectsStore` SCC).
- The 8 facade-routed imports.
- Any behavioral fix, including the `isMainModule` gap recorded above.
- BCIN-8194 Phases 5, 6 and 7, each gated on its own open question in the improvement plan.

## Success criteria

- `skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs` still resolves at that exact path and
  every one of `run.sh`'s 8 call sites still works.
- It has no function over 50 lines, `--close-batch` proving it absolutely.
- It is at or under 200 lines — or, if the residual import block makes that unreachable, the final
  figure is recorded in `progress.md` with the reason, and the baseline carries the module as an
  explicit, justified entry rather than the plan quietly redefining success downward.
- The `runStage ↔ prepBatch ↔ dispatchBatch` cycle and both reverse dependencies are gone from the
  baseline by pruning, not by re-baselining.
- The test suite is no worse than 2 failed / 5,862 passed at every slice boundary.
- `npm run ratchet:qbt` is wired into the ordinary vitest run and has been observed failing on a
  deliberate mutation.

## Open uncertainties

Two, both stated rather than resolved:

1. **Whether `runStage.mjs` lands at ≤ 200 lines or merely close.** qpo's `runPhase.mjs` reached 55,
   but this file carries a 100-line import block that extraction shrinks by an amount that cannot be
   predicted precisely in advance.
2. **Whether slice 7 fits in one PR.** 565 lines exceeds anything the qpo project extracted in a
   single step.
