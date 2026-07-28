# Handoff — `runInit` decomposition (COMPLETE), and what is left of the ratchet project

## Goal

Bring `skills/qa-browser-test/scripts/lib/pipeline/initStage.mjs` under the qa-browser-test
line-count ratchet by decomposing its only oversized function, `runInit`. This is the sixth
function-level decomposition in the project after `runExecution` (#442), `commitUnitLocked` (#444),
`runObjectCreation` (#445), `stageDispatch main` (#446) and `runReview` (#448). **It is done.**

Read `docs/handoffs/2026-07-28-runreview-decomposition.md` and
`docs/handoffs/2026-07-28-runstage-decomposition-complete.md` first for the project's full history
and its (still entirely valid) gotcha register. Everything below is additive.

## Branch + PR

Branch `claude/qbt-ratchet-runinit-a71c33`, off merged `main` at `9f1b523a` (#448). The worktree at
`.claude/worktrees/qa-browser-ratchet-runreview-fe0422` was **reused**, not recreated.

| PR | What | State |
| --- | --- | --- |
| [#450](https://github.com/xuyin_mstr/qa-skills/pull/450) | **`runInit`** — 169 → ~31 lines across 5 collaborators | merged |

**#450 collided with [#449](https://github.com/xuyin_mstr/qa-skills/pull/449) and had to be
reconciled, not fast-forwarded.** #449 landed while this was open and *also* created
`pipeline/strategyTestBegin.mjs` — an add/add conflict on two files plus a content conflict on
`initStage.mjs`. It carried a real behavior change (Decision 5 of
`plans/2026-07-28-run-trace-qa-browser-test.md`): the strategy-test tree now folds **under** the
qa-browser-test run dir via `resolveStrategyTestRunsRoot`, and `--runs-root` is **always** passed
rather than only when `QA_STRATEGY_TEST_RUNS_ROOT` is set.

The resolution kept **both sides' substance**:

- **#449's behavior wins unchanged.** This branch's conditional `--runs-root` was dropped outright,
  not merged — letting the child fall back to its own default is exactly the shared-flat-tree bug
  the fold-in exists to kill.
- **This branch's decomposition and pure seams are kept.** `buildBeginArgs` and
  `interpretBeginResult` are exported and pure, and `interpretBeginResult` covers all four failure
  branches that #449's inline version could not test.
- **`beginStrategyTestRun` keeps #449's signature** (`{runDir, featureKey, env}` →
  `{runDir, repoRoot}`), so `bindStrategyTestRun` stays at the driver's call site and #449's
  Phase-1c comment — which now also explains why the fold-in makes that `resolve()` a no-op for new
  runs — stays with the code it explains.
- **Test files unioned**: #449's four `resolveStrategyTestRunsRoot` cases verbatim; this branch's
  `buildBeginArgs` block rewritten for the new signature, plus a case asserting `--runs-root` is
  present on *every* path.

The reconciled code was **re-probed from scratch** — the pre-merge 22/22 no longer described the
shipped tree. **13/13** behaved as expected (12 BIT + CONTROL `NO_BITE`, 13/13 byte-identical after
revert), and five of those probes exist specifically to pin #449's fold-in: reverting the runs root
to the flat tree, treating an empty override as set, dropping `--runs-root`, un-keying the run from
the feature key, and beginning the run outside the run dir all bite.

**Lesson for the next pass: check `origin/main` immediately before opening the PR, not only at
branch time.** This project's decompositions are slow enough that a sibling PR can land on the same
file — and #449 picked the same module name for the same extraction, which no rebase-time check
would have predicted.

## Environment

Node 22+ via nvm (repo runs v25.8.1). No CI — the vitest suite is the only gate.

```
npx vitest run skills/qa-browser-test lib test-support
npm run ratchet:qbt
```

## Done (with evidence)

- [x] **`runInit`: 169 → 22 AST lines; `initStage.mjs` 185 → 43.** The single `oversizedFunctions`
      baseline entry pruned (**5 pure deletions, 0 additions** — nothing raised) and the orphaned
      `assignments.json` entry hand-deleted, computed via
      `validateAssignments(...).assignedButNotAViolation`, never grepped.
- [x] **Five collaborators, all under `pipeline/`**: `initSeedLock` (54), `initSeedValidation` (43,
      import-free), `initSeedIngestion` (76), `initScaffold` (56), `strategyTestBegin` (71). All
      ≤ 76 lines with **no function over 50**, so the split absorbed no new violation.
- [x] **`reverseDeps` stayed `[]`**, `unresolvableDynamic` stayed `[]`, cycles stayed **2** (both
      `object-provisioning/`, unchanged). Verified from `deriveFindings(...)` before committing.
- [x] **87 new tests**, all proven to bite by mutate-observe-revert: **22 probes → 22 BIT**, plus a
      comment-only **CONTROL probe that correctly came back `NO_BITE`**, and **23/23** files re-read
      after `git checkout --` and confirmed byte-identical to `git show HEAD:<path>`.
- [x] **No comment edits were needed anywhere else.** The `+N -N` line-neutrality proof is therefore
      vacuous this time and was **not** performed — there was nothing to prove it on. See
      "Comments and citations" below for why the surface was genuinely empty.
- [x] **Suite**: 6488 → **6575** total pre-merge (exactly the 87 new cases), and **6581 total /
      6579 passed** after merging `main`; the same 2 pre-existing failures across the same 2 files
      throughout. `ratchet:qbt` and `ratchet:qpo` both exit 0.

## The four hazards, and how each was cleared

1. **The seed lock guard must stay ahead of the completed short-circuit.** It does, and the ordering
   is now pinned by `test/pipeline/initStageOrdering.test.mjs` rather than only described by a
   comment. Probe **P20** (hoisting the short-circuit above `enforceSeedLock`) fails **5** tests.
   Probe **P22** (merely dropping the `await`) fails 3 — so the pin catches the subtle form too.
2. **The four `spawnSync` failure branches.** Extracted into pure `interpretBeginResult`, which is
   the best seam in the function: only the non-zero-exit branch was arrangeable from a subprocess
   test, so the other three had **no coverage at all** while this lived inline. The 30-minute
   timeout is preserved and pinned as `BEGIN_TIMEOUT_MS`. A new ordering fact fell out: SIGTERM must
   be tested **before** status, because a killed child also has a non-zero status — probe **P05**
   confirms reversing them loses the "still running" warning.
3. **The BCIN-8194 comment travelled with its code.** `beginStrategyTestRun` owns both the spawn and
   the `bindStrategyTestRun` call, so the Phase-1c absolute-run-dir rationale sits directly above
   the line it explains rather than being stranded in the driver.
4. **Reverse dependencies.** As predicted, much lighter than #448: `runInit` is imported only by
   `pipeline/stageDispatch.mjs:15`. No new module imports `pipeline/runStage.mjs`; `reverseDeps`
   verified `[]` before the commit.

## Gotchas & landmines (new — the #446/#448 registers still apply in full)

### The suite baseline is TWO failing files, not one

Previous handoffs said "2 failed, in a single file". That is wrong in a worktree. The second file is
`skills/qa-browser-test/scripts/test/bcin8194Compat.e2e.test.mjs`, which fails at the **suite**
level (zero assertion results) with
`ENOENT ... /qa-skills/output/qa-browser-test/BCIN-8194/task.json` — an absolute path into the
**main checkout's** `output/`, which a worktree does not have. Because a suite-level failure
contributes zero failed *tests*, the `Tests` summary line still reads `2 failed` and the second file
is invisible unless you read `numFailedTestSuites`. It is pre-existing and unrelated to ratchet work.

**Practical consequence: the default reporter is not enough to establish a baseline.** Use
`--reporter=json --outputFile=<path>` and compare `numTotalTests` / `numPassedTests` /
`numFailedTestSuites`, not the summary line. (It is also how you get the failing-file list at all —
this repo's non-TTY runs print only the last error block, so `2 failed | 429 passed (431)` arrives
with nothing naming the 2.)

### The ratchet `--report` has no per-function data

`cli.mjs --scope qbt --report` emits `{generatedFrom, modules, totals}`; each module record carries
`path/lines/sideEffects/exports/internalImports/importedBindings` and **no `functions`**. Function
sizes, `reverseDeps`, `cycles`, `unresolvableDynamic` and `assignedButNotAViolation` all come from
`deriveFindings(...)` / `validateAssignments(...)` in `ratchet.mjs`. If you compose those by hand:
`buildInventory` is in `inventory.mjs` but **`listProductionModules` is in `scope.mjs`**. Redirect
`--report` to a file — it exceeds a 64 KiB pipe buffer and truncates mid-string into a parser.

### `repositoryBoundary.test.mjs` tolerates legacy names in COMMENTS, by design

`isPathDirective` returns `false` inside a line comment, and otherwise requires the literal to be
quote-delimited or preceded by `/`. So production prose may name `objects_to_create.json` in order to
explain why a module uses `objects_to_create.seed.json` instead — `initSeedLock.mjs` does exactly
that. This is the **opposite** of CLAUDE.md's spawn-bridge rule, where a comment naming the removed
machinery IS a violation. Do not generalize either rule to the other.

### Decomposing this function

- **Two of the three "ordering" facts here were undocumented before this pass.** The seed-lock one
  had a comment; the SIGTERM-before-status one and the lock-check-before-sidecar-repair one had
  nothing. Both are now tests (**P05**, **P11**). When extracting a linear block into a function,
  the *sequence* of its guards is usually load-bearing and usually unpinned — check each one.
- **Stage 1 accepts an EMPTY-STRING `run_dir`.** The payload guard is
  `!payload?.ok || typeof payload.run_dir !== 'string'` — a **type** check, so `""` passes, gets
  `resolve()`d against `repoRoot`, and only fails later at `assertStrategyTestRunUsable`. Pinned
  as-is in `strategyTestBegin.test.mjs` and **documented, not endorsed**: tightening it is a
  behavior change, not a cleanup, and belongs in its own PR.
- **`ingestSeed` returns the caller's task by IDENTITY on both no-op paths.** That is what lets the
  driver carry one task value through either branch. Probe **P17** (returning `{ ...task }` instead)
  bites — the identity assertion is deliberate, not incidental.

### Comments and citations

The prose surface really was as small as #448 predicted, and **nothing needed editing**:

- `object-provisioning/seedAwarePrompt.mjs:6` ("not from `initStage.mjs`'s `runInit`, despite the
  declaration proximity") is made **more** true by the decomposition, not less.
- `runStageInitStrategyTest.test.mjs:90`'s name, "`runInit` seeds `run_usage.json`", stays true at
  the behavior level — `runInit` still causes it, now via `writeRunScaffold`.
- `runInitStage` in `seedIngestion.integration.test.mjs` is a test-local subprocess helper, not a
  reference to production.
- `docs/2026-07-27-qa-browser-test-runstage-decomposition/progress.md` describes Slice 4's state in
  the past tense. It was **last touched during the runStage slices** and none of #442/#444/#445/#446/
  #448 updated it — it is a frozen historical record. Leave it that way.

## Remaining (ordered)

- [ ] **The rest of the `relocated` batch — now 8 paths.** Read from `assignments.json`, not
      inferred. The largest functions left in the skill:
      - `unit-commit/reconciler.mjs :: reconcileFromDisk` — **195** (module **406**, `deferred`);
        the largest function in the skill outright
      - `run-reporting/finalReportStage.mjs :: runFinalReport` — **154** (module **186**,
        `relocated`)
      - `object-provisioning/objectCreatorBuilder.mjs :: buildObjectCreatorPrompt` — **138**
        (module **362**, `deferred`)

      **Next target: `run-reporting/finalReportStage.mjs :: runFinalReport`** — the largest
      remaining `relocated` one, and structurally the twin of this pass. All facts below read from
      `baseline.json` / `assignments.json` / the ratchet report, not inferred:
      - `runFinalReport` is **154** AST lines and is the module's **only** baselined function.
      - The **module is 186, already under 200**, so there is **no** `oversizedModules` entry and
        exactly **ONE** baseline entry to prune — the function. As with `initStage.mjs`, the
        `assignments.json` entry then becomes orphaned and **must be hand-deleted**; compute it with
        `validateAssignments(...).assignedButNotAViolation`.
      - `finalReportStage.mjs` exports **only** `runFinalReport`, imported **only** by
        `pipeline/stageDispatch.mjs:21`. No entrypoint re-export to preserve. New modules still must
        not import `pipeline/runStage.mjs` — check `reverseDeps` before committing.
      - **The comment surface is the real difference, and it is much bigger than this pass's.** At
        least four production files carry sole-caller claims pointing AT `runFinalReport`:
        `review/reviewDispatch.mjs:11-12` and `review/reviewArtifacts.mjs:8-9` (both "its only
        caller is `finalReportStage.mjs`'s `runFinalReport`, not the review stage"),
        `review/reviewSpawnBudget.mjs:17` (a call-site list naming `finalReportStage.mjs` twice),
        `unit-commit/findingsSummary.mjs:4-5` and
        `object-provisioning/objectCreationStage.mjs:8`. Apply #448's rule **per claim**: a
        decomposition that keeps the delegation keeps the sole-caller claim, so most of these will
        survive — but the ones that name the module as *the* caller of a helper the split moves into
        a collaborator will not. Grep for the verb, not just the symbol.
- [ ] **The other oversized modules** in the `deferred` batch (51 paths). Out of this project's
      scope — frozen so they cannot grow. Largest: `progressApprovalStage.mjs` 730,
      `progressStore.mjs` 629, `dispatchBatch.mjs` 603, `scenarioRunner.mjs` 592,
      `testPlanBuilder.mjs` 546.
- [ ] **The 2 baselined cycles.** Unchanged by any of this work.
- [ ] **Should the exhaustion prompt consume reviewer spawn budget?** (#448's open question.) Needs
      a product decision, not a refactor.
- [ ] **Should Stage 1 reject an empty-string `run_dir`?** New, from this pass. Same shape: a
      behavior change needing an owner, not a refactor.
- [ ] **BCIN-8194 Phases 5, 6, 7** — unrelated, still gated on their own open questions. See
      `docs/handoffs/2026-07-27-bcin-8194-improvement-fixes.md`.

## Harness

The #446/#448 harness transfers directly and was reused verbatim in shape: three outcomes
(`BIT` / `NO_BITE` / `UNRECOGNIZED`), parse the **default** reporter's `Tests` line, ignore the exit
code, re-read every file after revert and compare against `git show HEAD:<path>`, and always include
one comment-only control. Two guards earned their keep again: `ANCHOR_MISSING` (with a hit count, so
a search string matching twice is caught as loudly as one matching zero times) and `DIRTY_BEFORE`.

**Commit the new modules BEFORE mutating** — `git checkout --` cannot restore an untracked file, and
without the commit the revert step silently leaves every new module deleted.

## Next command to run

```
npx vitest run skills/qa-browser-test lib test-support
```

Expect **2 failed / 6,579 passed** across **2** failing files (see the baseline gotcha above).
**Five** failing files means you are in the main checkout hitting `LEFTOVER_INBOX`
(`skills/strategy-test/drafts/inbox.md`, the user's untracked drafts). Use a worktree; do not delete
that file.

Re-measure rather than trusting the number: it was 6,409 three handoffs ago, 6,433 two ago, 6,486 at
the start of this session and 6,579 at its end, because unrelated PRs land between decompositions.
