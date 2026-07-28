# Handoff — runStage.mjs decomposition (COMPLETE) and its follow-ups (COMPLETE)

## Goal

Decompose `skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs` — the CLI entrypoint for the
13-stage qa-browser-test pipeline — and put the skill under a line-count ratchet so it cannot drift
again. **This is done and merged, and so are all four follow-ups it left behind** (D1, the
comment-reconciliation pass, the vacuous boundary test, and `runExecution`). This handoff exists for
the work that is still genuinely open, and for the gotchas a later session will otherwise rediscover.

## Branch + PR

All merged into `main`. No open branches; all worktrees removed. #432–#442 landed at `c552fff9`;
#444 (`commitUnitLocked`) landed on top of `77c9afd4`; #445 (`runObjectCreation`) on top of
`b6a85c47`; #446 (`stageDispatch main`) on top of `e51f1288`.

| PR | What | Merged |
| --- | --- | --- |
| [#432](https://github.com/xuyin_mstr/qa-skills/pull/432) | Slice 0 — scope descriptor for `test-support/qpo-ratchet/`, seeded qa-browser-test baseline, enforcing gate | 2026-07-28 |
| [#433](https://github.com/xuyin_mstr/qa-skills/pull/433) | 8 dead imports out of `runStage.mjs` | 2026-07-28 |
| [#436](https://github.com/xuyin_mstr/qa-skills/pull/436) | Slices 1–8 — the decomposition itself, 34 new modules | 2026-07-28 |
| [#438](https://github.com/xuyin_mstr/qa-skills/pull/438) | **D1** — main guard onto `lib/isMainModule.mjs` + `ENTRY_POINTS` entry | 2026-07-28 |
| [#439](https://github.com/xuyin_mstr/qa-skills/pull/439) | **D3–D10** — the comment-reconciliation pass, 63 files, comments only | 2026-07-28 |
| [#441](https://github.com/xuyin_mstr/qa-skills/pull/441) | **The vacuous boundary test** — repointed at `review/`, made allowlist-independent | 2026-07-28 |
| [#442](https://github.com/xuyin_mstr/qa-skills/pull/442) | **`runExecution`** — 565 → 46 lines across 8 collaborators | 2026-07-28 |
| [#444](https://github.com/xuyin_mstr/qa-skills/pull/444) | **`commitUnitLocked`** — 274 → 33 lines across 8 collaborators | 2026-07-28 |
| [#445](https://github.com/xuyin_mstr/qa-skills/pull/445) | **`runObjectCreation`** — 268 → 44 lines across 7 collaborators | 2026-07-28 |
| [#446](https://github.com/xuyin_mstr/qa-skills/pull/446) | **`stageDispatch main`** — 195 → 45 lines across 7 collaborators | 2026-07-28 |

Design: `docs/superpowers/specs/2026-07-27-runstage-decomposition-design.md`
Plan: `docs/superpowers/plans/2026-07-27-runstage-decomposition.md` (corrected mid-execution)
Project record: `docs/2026-07-27-qa-browser-test-runstage-decomposition/{progress.md,discovered-defects.md}`

## Environment

Node 22+ via nvm (repo runs v25.8.1). No CI — the vitest suite is the only gate. Everything is
offline; nothing contacts MSTR.

```
npx vitest run skills/qa-browser-test lib test-support
npm run ratchet:qbt          # qa-browser-test size + dependency gate
npm run ratchet:qpo          # qa-plan-orchestrator, unchanged by this work
```

## Done (with evidence)

- [x] **`runStage.mjs`: 3,744 → 67 lines**, across 8 slices into **34 new modules**.
- [x] **The one rule held.** Pure structural movement only — moved bodies byte-identical modulo
      import lines. Verified by two independent mechanical passes: all **66** top-level functions
      present byte-identically modulo added `export`, **zero** invented declarations across all 34
      modules, and across **3,673 relocated lines** exactly **three** differing non-comment
      non-import lines, all permitted import rewrites.
- [x] **`runStage.mjs` never moved.** `run.sh` invokes it by literal path at 8 sites.
- [x] **Dispatch intact.** All 13 stages and all 14 bypass verbs dispatch to real logic.
- [x] **The `runStage ↔ prepBatch ↔ dispatchBatch` cycle is gone** (Slice 1); domain→entrypoint
      reverse dependencies have been **0** ever since.
- [x] **The ratchet bites.** Proven by mutate-observe-revert in Slice 0, independently reproduced by
      the reviewer across six regression classes.
- [x] **D1 — main-guard gap closed** (#438). The guard was **not** broken: it already realpath'd
      `argv[1]` rather than comparing raw strings, and answered a bare invocation with usage + exit 1
      through the literal path, the repo's `.claude/skills/` symlink, and a tmpdir repo-level symlink
      alike. What it lacked was a *test*. Now on `lib/isMainModule.mjs` and listed in
      `mainGuardSymlink.test.mjs`'s `ENTRY_POINTS`. Proven to bite by mutate-observe-revert: the naive
      `` `file://${process.argv[1]}` `` form makes the symlinked invocation exit 0 with empty output.
- [x] **D3–D10 — comment reconciliation closed** (#439). **63 files, comments only**, mechanically
      verified (filtering the diff to non-comment lines yields nothing). D5/D6 item 2 stays retracted.
- [x] **The vacuous boundary test closed** (#441). `repositoryBoundary.test.mjs`'s case scanning
      `pipeline/runStage.mjs` passed because nothing remained to scan. Repointed at the whole
      `review/` tree **minus** the allowlist-owning `shardedReviewStage.mjs`. Proven vacuous *before*
      the fix and biting *after*, by mutate-observe-revert: reverting `reviewStage.mjs`'s
      `legacyReviewResultFile(opts.runDir)` to `join(opts.runDir, 'review_result.md')` left the OLD
      case green (4 passed, only the main scan red), and additionally allowlisting the file made
      **all 5** pass with the literal live in production. The new case fails on the regression **and
      still fails** once the file is allowlisted.
- [x] **`runExecution` decomposed** (#442). **565 → 46** AST lines; `executionStage.mjs` **612 → 112**.
      Eight collaborators: `executionStatePreparation`, `executionStageLifecycle`,
      `consumeScenarioResults`, `executionScenarioRebuild`, `executionBatchSelection`,
      `executionDispatchManifest`, `legacyProgressProjection`, `legacyProgressInit`. All nine modules
      under 200 lines with **zero** over-50 functions among them, so the split absorbed no new
      violation. Both baseline entries pruned (**9 pure deletions**, nothing raised). Five
      simplifications, each pinned by one of **21 new tests**, all proven to bite by
      mutate-observe-revert (4 mutations → 5 failures across the 4 targeted describes).
- [x] **`commitUnitLocked` decomposed** (#444). **274 → 33** AST lines; `atomicUnitCommit.mjs`
      **481 → 122**. Eight collaborators: `commitResultValidation` (the pure validation block that
      sat above the function — its four call sites are all inside `commitUnitLocked`, none in
      `commitCheckLocked`, so it travelled with it), `commitCanonicalResult`,
      `commitResultProjection`, `commitObjectManifestSync`, `findingsRecords`,
      `commitFindingsPhase`, `commitUnitEvents`, `unitMetaBuilder`; plus an additive
      `unitRelativePaths()` on `unitContainer.mjs`. All eight ≤152 lines with **no function over
      37**, so the split absorbed no new violation. Both baseline entries pruned (**9 pure
      deletions**), the orphaned `assignments.json` entry hand-deleted. Five simplifications, each
      pinned by one of **56 new tests**, all proven to bite by mutate-observe-revert (9 probes → 15
      failures). Nine comments in eight other files reconciled, every edit line-neutral.
- [x] **Suite on merged `main`**: 2 failed / **6,265** passed / 4 skipped. Both failures are
      pre-existing and unrelated (`lib/tests/qaSkillDocumentationDiagrams.test.mjs`, the
      `qa-skill-enhancements-docs` workstream). Passing count 6,187 → 6,188 (#438's `ENTRY_POINTS`
      case) → 6,209 (#442's 21 cases) → 6,265 (#444's 56 cases) → 6,339 (#445's 74 cases) →
      **6,409** (#446's 70 cases). `npm run ratchet:qbt` and
      `ratchet:qpo` both exit 0.

## Remaining (ordered)

- [x] **`commitUnitLocked` decomposed** (#444). **274 → 33** AST lines; `atomicUnitCommit.mjs`
      **481 → 122**. Eight collaborators: `commitResultValidation`, `commitCanonicalResult`,
      `commitResultProjection`, `commitObjectManifestSync`, `findingsRecords`,
      `commitFindingsPhase`, `commitUnitEvents`, `unitMetaBuilder`, plus an additive
      `unitRelativePaths` on `unitContainer.mjs`. Both baseline entries pruned (9 pure deletions)
      and the orphaned `assignments.json` entry hand-deleted. **56 new tests**, all proven to bite
      by mutate-observe-revert.

      **Correction to the batch labels below:** `atomicUnitCommit.mjs` was in the **`deferred`**
      batch, not `relocated` — this bullet previously conflated "largest functions in the skill"
      with "the relocated batch". The two are different sets. Of the large functions listed here,
      only `runObjectCreation`, `main`, `runReview` and `runInit` are actually `relocated`;
      `commitUnitLocked` and `reconcileFromDisk` are `deferred`.
- [x] **`runObjectCreation` decomposed** (#445).
      **268 → 44** AST lines; `objectCreationStage.mjs` **371 → 67**. Seven collaborators:
      `objectStageCompletion` (the handoff warnings + the non-dispatching exit — **three** call
      sites re-spelled it verbatim), `objectMatrixDispatch`, `objectProfileMerge`,
      `objectFreshnessReconcile`, `objectPendingSelection`, `zeroFindingsPrompt`,
      `objectSpawnManifest`. All seven ≤93 lines with **no function over 36**, so the split
      absorbed no new violation. Both baseline entries pruned (**9 pure deletions**), the orphaned
      `assignments.json` entry hand-deleted. Five simplifications, each pinned by one of **74 new
      tests**, all proven to bite by mutate-observe-revert (16 probes → 26 failures). Nine comments
      across eleven other files reconciled, every edit line-neutral. Suite: 2 failed / **6,339**
      passed (6,265 + exactly the 74 new cases).

- [x] **`stageDispatch main` decomposed** (#446). **195 → 45** AST lines; `stageDispatch.mjs`
      **239 → 109**. Seven collaborators: `profileRegistryVerbs`, `directVerbs` (all fourteen
      verbs served before the state machine, as two module-scope tables), `stageStateSeed`
      (pure), `stageEntryReconcile`, `stageResumeGuards` (pure), `stageOptsBuilder` (pure),
      `stageHandlerRun`; plus two additive exports beside the code they belong to —
      `defaultProfileRegistryPath()` on `environment/profileRegistry.mjs` and `isSpawnSignal()`
      on `pipeline/spawnSignal.mjs`. All seven ≤140 lines with **no function over 15**, so the
      split absorbed no new violation. Both baseline entries pruned (**9 pure deletions**), the
      orphaned `assignments.json` entry hand-deleted. **70 new tests**, all proven to bite by
      mutate-observe-revert (25 probes → 39 failures, plus a comment-only control that correctly
      did NOT bite). Twelve comments across nine other files reconciled, every edit line-neutral
      and comment-only. `reverseDeps` stayed **[]**.

- [ ] **The rest of the `relocated` batch — now 10 paths.** These are violations a structural
      move carried forward rather than introduced or absolved. The largest functions left in the
      skill, read from `assignments.json` rather than inferred:
      - `unit-commit/reconciler.mjs :: reconcileFromDisk` — **195** (module **406**, `deferred`),
        now the largest function in the skill outright
      - `review/reviewStage.mjs :: runReview` (176, module **216**, `relocated`),
        `pipeline/initStage.mjs :: runInit` (169, module 185, `relocated`),
        `run-reporting/finalReportStage.mjs :: runFinalReport` (154, module 186, `relocated`)

      **Next target: `review/reviewStage.mjs :: runReview`** — the largest remaining
      `relocated` one, and the only one of the three whose MODULE is also over threshold
      (**216**), so like #444/#445/#446 expect to prune BOTH baseline entries and hand-delete
      the `assignments.json` entry. 216 − 176 = 40, so the module clears 200 comfortably.
      Note `reviewStage.mjs` is the file `repositoryBoundary.test.mjs` scans (#441 repointed
      that case at the whole `review/` tree **minus** the allowlist-owning
      `shardedReviewStage.mjs`) — a decomposition that moves the `legacyReviewResultFile`
      call into a new module moves it out of that scan's reach unless the new module is under
      `review/` too. Keep it there.

      **`runExecution` (#442), `commitUnitLocked` (#444), `runObjectCreation` (#445) and
      `stageDispatch main` (#446) are the worked examples** — read one before starting another;
      the shape (call-graph recon first, leaf modules first, thin driver last, pure seams pinned
      by new tests) transfers directly.
- [ ] **The other oversized modules** in the `deferred` batch (now 51 paths). Untouched and out of
      this project's scope — frozen so they cannot grow. Largest: `progressApprovalStage.mjs` 730,
      `progressStore.mjs` 629, `dispatchBatch.mjs` 603, `scenarioRunner.mjs` 592,
      `testPlanBuilder.mjs` 546.
- [ ] **The 2 baselined cycles.** Unchanged by any of this work.
- [ ] **BCIN-8194 Phases 5, 6, 7** — unrelated to this work, still gated on their own open questions.
      See `docs/handoffs/2026-07-27-bcin-8194-improvement-fixes.md`.

## Gotchas & landmines

### Ratchet mechanics

- **Thresholds are 200 lines per module and 50 per function** (`ratchet.mjs:24`,
  `inventory.mjs:22`). `scripts/test/` and `*.test.mjs` are OUTSIDE the scope
  (`scope.mjs:27,30`), so a test-only change never moves a baseline.
- **The ratchet counts COMMENT lines, in both module and function budgets.** A pure comment edit can
  trip it. #439's first draft tripped **15 module and 4 function regressions** purely by rewrapping
  comments. Every rewrite was compacted to be line-neutral rather than raising a baseline entry —
  D2 records the one hand-raise this project allowed, and there must not be a second.
- **The gate test lives at `test-support/tests/qbtRatchetGate.test.mjs`** — NOT under
  `test-support/qpo-ratchet/tests/`, where the modules it imports live. `vitest run` on the wrong
  path answers `No test files found, exiting with code 1`, which reads like a failure rather than a
  typo.
- **Dropping BELOW a threshold is not free — you must prune.** `qbtRatchetGate.test.mjs:57` fails on
  stale baseline entries ("everything that reached compliance has been pruned"). `npm run ratchet:qbt`
  alone still exits 0, so the CLI will not tell you. Fix with `npm run ratchet:qbt -- --update`, then
  **read the diff**: a legitimate prune is deletions only. #442's was 9 deletions, nothing raised.
- **`assignments.json` does NOT self-prune, and nothing catches it.** `assignedButNotAViolation` is
  computed (`ratchet.mjs:196-198`) but excluded from `ok`, and `reportFormat.mjs` never prints it.
  When a path stops being a violation, delete its assignment by hand — #442 had to.
- **`--close-batch slice-N` is vacuous for an empty batch.** `slice-8` reports "fully compliant"
  because success removed `runStage.mjs` from the violation set, leaving zero paths to measure. The
  real proof is that the path **appears nowhere in `baseline.json`**.
- **A module that shrinks but stays over threshold is NOT stale, and its baseline keeps the OLD
  number.** `diffSized` pairs it and only flags `grown`. #444 took `atomicUnitCommit.mjs` from 481
  to 122 — had it landed at 240 instead, nothing would have needed pruning and `baseline.json`
  would still read `481`, i.e. 241 lines of unearned slack. Only crossing the threshold makes an
  entry stale. Budget for the threshold, not for "smaller than before".
- **Read the batch labels out of `assignments.json`; do not infer them from function size.**
  `relocated` and `deferred` are assigned per PATH and have nothing to do with which functions are
  biggest. This handoff itself got that wrong for `atomicUnitCommit.mjs` (called it `relocated`; it
  was `deferred`), and the error survived into the next session's brief.
- **Compute the orphan set, don't grep for it.** `validateAssignments(assignments,
  computeViolationPaths(findings)).assignedButNotAViolation` is the authoritative answer. Building
  `findings` outside the gate test needs its exact four-step harness — note `buildImportGraph`
  takes the file list as its **second** argument (`buildImportGraph(root, files, scope)`); calling
  it `(root, scope)` fails with a bare `files is not iterable`.

### Decomposing a function (the #442 shape)

- **Run a call-graph recon before cutting.** Plan symbol groupings derived from a declaration map are
  wrong wherever it matters: three of Slice 1–8's groupings put functions with the wrong caller, and
  three had unlisted module-local dependencies (`spawnSignal`, `assertV3RolloutMode`,
  `closeOnceIfNeeded`) whose naive import-back would have re-created the cycle Slice 1 removed.
- **But brand-new modules cannot form a cycle.** The Slice 1–8 hazard was specific to extracting
  *module-local helpers* and importing them back into a file the extraction still depends on. When
  nothing existing imports the new module, no cycle is possible — #442 added 8 modules with zero
  cycle risk. Directory-level back edges (`coverage-contract/eligibility.mjs` →
  `scenario-execution/scenarioRunner.mjs`) are **not** cycles: `findCycles` works at file granularity.
- **`reverseDeps` only tracks `scope.entrypoints`** — for qbt that is `pipeline/runStage.mjs` alone.
  A domain module importing `pipeline/spawnSignal.mjs` is fine and long-established
  (`review/reviewStage.mjs` already does it).
- **Preserve order where order is load-bearing**, and say so in the code. In `runExecution` that
  meant: the v2 manifest guard before `reconcileProgress` (itself a write); both dispatch fail-fast
  guards before the legacy progress file is created; each manifest built before its debug entry; and
  `planEndOfRunScratchGc` reading the PRE-staged run's `preflight` while `finishStageWithEvent` gets
  `stagedRun`.
- **A refactor's payoff is the new pure seams — test them.** #442's five simplifications were
  invisible to the 13 subprocess-level suites (all 114 passed on the first run, before and after).
  They are only pinned because 21 unit tests were written against the extracted pure functions and
  each was proven to bite.
- **Keep dynamic `import()` specifiers inline literals.** Hoisting one to a const drops the edge from
  the import graph and trips `unresolvableDynamic`.
- **A comment ABOVE a function costs the module but not the function.** Function spans are AST
  `endLine - startLine + 1`, so only comments *inside* the braces count against the 50. Lifting a
  long rationale block from the first lines of a body to just above the declaration is a
  content-preserving way to buy function budget — #444 moved `commitUnitLocked`'s 15-line v2-guard
  rationale out that way. The module budget still pays, so only do it where the module has room.
- **Grep for exported-but-never-called pure helpers before writing a new one.** `findingId.mjs` had
  exported `needsBackfill` since it was written and **nothing ever called it** — `commitUnitLocked`
  restated the predicate inline, and slightly wrong (it never back-filled an empty-string id). An
  unreferenced export next to the code you are cutting is usually the seam somebody already found.
- **Prove comment edits are line-neutral mechanically.** `git diff --numstat` per file: every
  comment-only file must read `+N -N`. Eyeballing a rewrap is exactly how #439's first draft tripped
  15 module and 4 function regressions. Filter the same diff to non-comment lines to prove it is
  comment-ONLY — `git diff -U0 | grep '^[+-]' | grep -v '^[+-]\s*//'` must come back empty.
- **Turning an `if (x === 'a')` chain into a lookup table changes behavior unless you guard it.**
  An object literal inherits `Object.prototype`, so `TABLE[key]` answers `constructor`,
  `toString`, `valueOf` and `hasOwnProperty` with an inherited function — truthy, so an
  "unknown key" branch is skipped and the inherited function gets CALLED. #446 found this already
  live in `STAGE_HANDLERS[opts.stage]`: `runStage.mjs constructor <dir>` invoked
  `Object(state, stageOpts)`, which returns `state`, which was then saved — the run exited 0
  having silently done nothing. `Object.hasOwn(TABLE, key)` is the fix; a test over the
  `Object.prototype` member names is the pin.

### Tests that cannot fail

- **A pin routed through an allowlist-aware helper is not independent of that allowlist.** #441's
  case called `scanFileText`, which consults `ALLOWLIST` — so allowlisting the scanned file silenced
  the pin *and* the main scan together. Use `findMatches` directly for a pin, and **assert the file
  you mean to guard is actually in the scanned set**, so a rename fails loudly instead of quietly
  measuring an empty set.
- **Prove a boundary test bites BEFORE and AFTER.** Re-introduce the exact regression it exists to
  catch, watch the old form pass and the new form fail, then revert. A boundary test that could not
  fail is what created that item.
- **`vitest --reporter=basic` does not exist in vitest 4** — it dies with `ERR_LOAD_URL` while
  loading a reporter module of that name. In an automated mutate-observe-revert harness this is
  silent: no `Tests N failed | M passed` line is ever printed, so every probe reports as "did not
  bite" and a fully-working pin set looks like 0/16. Parse the DEFAULT reporter's summary, and make
  an unrecognised summary a distinct outcome from "all passed" so the two can never be confused.
- **Have the harness re-read the file after `git checkout --` and assert byte-identity**, rather
  than trusting the revert. It costs one `readFileSync` and turns "I reverted it" into evidence.
  It also only works if the target file is COMMITTED first — `git checkout --` cannot restore an
  untracked new module, and `git stash` is forbidden here.
- **Give the harness a comment-only CONTROL probe that must NOT bite.** Every probe biting proves
  the pins work; it does not prove the harness can report "did not bite" at all. #446 ran one
  control edit (rewriting a header comment) alongside the real probes and confirmed it came back
  `NO_BITE` — which is what makes the other 25 `BIT` results signal rather than a stuck reporter.
- **A falsy-check pin needs a genuinely falsy value, and `'0'` is not one.** #446 wrote
  `isUnresumableRun(stateWith('0'))` to pin that `dir == null || dir === ''` is not `!dir` — but
  `'0'` is a non-empty string and therefore truthy, so the case passed under BOTH spellings. It
  was the one probe of 25 that did not bite, and the comment above it claimed a rationale ("a run
  dir named '0' is a real path") that does not hold. Numeric `0` and `false` distinguish; strings
  never do. If a pin's whole point is a falsy-vs-absent distinction, check that the fixture value
  is actually falsy before believing the test.

### Comments and citations

- **An identifier grep cannot find a stale comment written in prose.** The D3–D9 audits grepped
  `runStage\.mjs` or a moved symbol's name and found **17 files**. Re-running those *plus* a prose
  sweep found **63**. The sweep that works: for every comment containing `above`/`below`,
  mechanically check whether each identifier it names is actually declared **or** imported in that
  same file; plus grep the phrasings that name no identifier at all — `only caller is`, `sole
  caller`, `<X> stage`, `stays at the ... edge`.
- **A possessive without the extension escapes the sweep.** #445 found
  `componentReadiness.mjs:147` still reading *"shared by runStage's isPending"* — stale since
  Slice 2 moved `isPending` out, and it survived #439's 63-file pass because that pass grepped
  `runStage\.mjs` and this comment says `runStage's`. Add the bare-module-name possessive
  (`runStage's`, `objectCreationStage's`) to the prose sweep, not just the `.mjs` form.
- **Cite file+symbol, never a line number.** Every stale line-number citation the register recorded
  (D3's `:1088`/`:1102`, D5's `(2860)`/`(2200, 2479)`, D7's `~runStage.mjs:2337`) was already stale
  *before* the slice that noticed it. #439 removed them rather than updating them.
- **A "provenance" mention of `runStage.mjs` is usually correct; a "containment" mention is usually
  not.** *"Relocated verbatim from runStage.mjs"*, *"drives runStage.mjs via spawnSync"* are still
  true. *"runStage.mjs's runExecution"* is not.

### Environment

- **`LEFTOVER_INBOX` makes three test files fail in the main checkout, and it is not a regression.**
  `skills/strategy-test/drafts/*` is **gitignored** (`.gitignore:88`) and `inbox.md` is untracked. The
  main checkout has ~1,655 lines of accumulated knowledge-capture notes; `bin/strategy-test-run begin`
  refuses to start with `{"ok":false,"error_code":"LEFTOVER_INBOX"}`, failing
  `seedIngestion.integration.test.mjs`, `runShDryRun.test.mjs` and `lib/strategy-test/tests/findingsSync.test.mjs`.
  Fresh worktrees have only `.gitkeep` and pass. **Do not delete that file** — it is the user's
  drafts. To get a clean run, use a fresh worktree.
- **`git stash` writes to a REPO-GLOBAL stack shared by every worktree** — not per-worktree. This repo
  carries 27 entries from other workstreams. Never stash in a shared worktree; commit instead. Verify
  with `git stash list --date=iso` that the newest entry predates today, not just that the count is
  unchanged — a push+pop pair leaves the count identical.
- **`gh pr merge --delete-branch` fails when a worktree still holds the branch**, with
  `fatal: 'main' is already used by worktree at ...`. **The merge itself still succeeds** — only the
  local cleanup fails. Confirm with `gh pr view <N> --json state,mergedAt` before assuming otherwise,
  then `git worktree remove` and `git branch -D` by hand.

## Next command to run

```
npx vitest run skills/qa-browser-test lib test-support
```

Expect 2 failed / **6,409** passed — the two pre-existing `qaSkillDocumentationDiagrams` ones, in a
single file. If you see five failing files instead, you are in the main checkout and hitting
`LEFTOVER_INBOX`; use a fresh worktree.
