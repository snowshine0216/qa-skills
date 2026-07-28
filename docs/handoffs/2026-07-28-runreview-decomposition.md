# Handoff — `runReview` decomposition (COMPLETE), and what is left of the ratchet project

## Goal

Bring `skills/qa-browser-test/scripts/lib/review/reviewStage.mjs` under the qa-browser-test
line-count ratchet by decomposing its only oversized function, `runReview`. This is the fifth
function-level decomposition in the project after `runExecution` (#442), `commitUnitLocked` (#444),
`runObjectCreation` (#445) and `stageDispatch main` (#446). **It is done.** This handoff records
the result, the four hazards it had to clear, and the gotchas the next target will otherwise
rediscover.

Read `docs/handoffs/2026-07-28-runstage-decomposition-complete.md` first for the project's full
history and its (still entirely valid) gotcha register. Everything below is additive to it.

## Branch + PR

Branch `claude/qa-browser-ratchet-runreview-fe0422`, off `main` at `f3235d17` (#447 merged; the
brief's `7c6f3441` was one merge stale). **Merged and cleaned up** — local and remote branch both
deleted; the worktree at `.claude/worktrees/qa-browser-ratchet-runreview-fe0422` was **reused**
rather than removed, and now holds `claude/qbt-ratchet-runinit-a71c33` off the merged `main`.

| PR | What | Merged |
| --- | --- | --- |
| [#448](https://github.com/xuyin_mstr/qa-skills/pull/448) | **`runReview`** — 176 → 41 lines across 6 collaborators | 2026-07-28, merge commit `9f1b523a` |

## Environment

Node 22+ via nvm (repo runs v25.8.1). No CI — the vitest suite is the only gate.

```
npx vitest run skills/qa-browser-test lib test-support
npm run ratchet:qbt
```

## Done (with evidence)

- [x] **`runReview`: 176 → 41 AST lines; `reviewStage.mjs` 216 → 89.** Both baseline entries pruned
      (**9 pure deletions**, nothing raised) and the orphaned `assignments.json` entry hand-deleted,
      computed via `validateAssignments(...).assignedButNotAViolation` rather than grepped.
- [x] **Six collaborators, all under `review/`** so `repositoryBoundary.test.mjs`'s tree scan still
      reaches them: `reviewScoring` (pure), `reviewV3Completion`, `reviewResume`,
      `reviewRewriteReset`, `reviewSpawnBudget`, `reviewSpawnDispatch`. All ≤ 94 lines with **no
      function over 41**, so the split absorbed no new violation.
- [x] **`reverseDeps` stayed `[]`.** `runStage.mjs`'s line-16 import and line-25 re-export of
      `runReview` are untouched; no new module imports the entrypoint back. No new cycles, no
      `unresolvableDynamic`. The 2 baselined cycles (both `object-provisioning/`) are unchanged.
- [x] **One behavior change, deliberate and pinned.** The review-loop debug entry's
      `failingCriteria` now uses the same rubric-based selection `buildRewriteFeedback` and
      `extractFailingFindings` use. It previously iterated the scores the reviewer *happened to
      report*, so it silently disagreed with the feedback the planner received in both directions —
      a rubric the reviewer **omitted** (scores 0, the strongest failure signal) never appeared, and
      an id the reviewer **invented** did.
- [x] **59 new tests**, all proven to bite by mutate-observe-revert: **22 probes → 22 BIT**, plus a
      comment-only **CONTROL probe that correctly came back `NO_BITE`**, and **23/23** target files
      re-read after `git checkout --` and confirmed byte-identical to their committed blobs.
- [x] **Eight comments across seven other files reconciled.** The six comment-only files are each
      `+N -N` per `git diff --numstat` and contain no non-comment change (proven by filtering the
      diff). `repositoryBoundary.test.mjs` and `reviewExhaustion.mjs` also carry real code changes
      and are therefore excluded from the comment-only proof by construction.
- [x] **Suite**: 2 failed / **6,494** passed / 4 skipped, in a single file — the pre-existing
      `lib/tests/qaSkillDocumentationDiagrams.test.mjs` pair. Total cases 6,441 → 6,500, exactly the
      59 new ones. `npm run ratchet:qbt` and `ratchet:qpo` both exit 0.

## The four hazards, and how each was cleared

1. **The `runStage.mjs` re-export.** Cleared by not touching it. `reviewStage.mjs` still declares
   and exports `runReview`; the six new modules are leaves that only `reviewStage.mjs` (and each
   other, one way) import. Verified by `deriveFindings(...).reverseDeps === []` before committing,
   not by inspection.
2. **Keep new modules under `review/`.** All six are. The anti-vacuity guard in
   `repositoryBoundary.test.mjs` was **strengthened, not just preserved**: it now asserts all three
   successors are in the scanned set. The v1 branch's legacy-artifact exposure moved to
   `reviewResume.mjs` (reads the reviewer's output) and `reviewSpawnDispatch.mjs` (targets it on
   dispatch), so naming only `reviewStage.mjs` would have let a later move of either one out of
   `review/` pass unnoticed. Probe **P18** (embedding `` `${opts.runDir}/review_result.md` `` in
   `reviewResume.mjs` instead of calling `legacyReviewResultFile`) confirms the scan reaches the new
   modules.
3. **`v3RolloutGuard.mjs`'s two-file-cycle note.** Read before touching. The v3 call site moved to
   the new `reviewV3Completion.mjs`, which imports the guard exactly as `reviewStage.mjs` did — the
   guard still imports nothing back, so the cycle it exists to prevent is still prevented. Its
   header's call-site list was updated to name the new module.
4. **The comment surface.** Bigger than any previous target, and most of it turned out to be
   **correct**. See below.

## Gotchas & landmines (new — the #446 register still applies in full)

### Ratchet mechanics

- **Adding an export to a module can be a ratchet regression, and the obvious home is often the
  wrong one.** The shared `PASSING_SCORE` / `failingRubricIds` seam belongs conceptually in
  `reviewRubrics.mjs` — which is **already baselined at 257** and may not grow. Adding ~25 lines
  there tripped `grownModules` immediately. The fix was a new import-free `reviewScoring.mjs` that
  `reviewRubrics.mjs` imports, which also removed the cycle risk: `failingRubricIds` takes its
  rubric list as an **argument** rather than defaulting to `buildRubrics()`, because that default
  would have been the back edge. **Before adding an export to an existing module, check whether that
  module is in `baseline.json`.**
- **Never start a "baseline" suite run and then edit files.** The baseline run launched here was
  contaminated mid-flight by the first `reviewRubrics.mjs` edit and reported 4 failures, 2 of which
  were the edit's own ratchet-gate failures. It was still useful — it is how the growth was caught —
  but it is not a baseline. Snapshot the suite before touching anything, or don't call it a
  baseline.
- The handoff's expected `6,409` was stale by the time this ran: #447 landed 32 more cases, so the
  real pre-change count was **6,441 total / 6,433 passed**. Re-measure rather than trusting the
  previous handoff's number.

### Decomposing this function

- **A parameter can be structurally dead at its only production call site, and that is worth a test
  rather than a deletion.** `handleReviewExhausted`'s `gateOk` is computed as `gate ? gate.ok :
  true`, and at that point in `runReview` `gate` is provably either `null` or `ok` — the failing-gate
  branch returned ~50 lines earlier. So `gateOk` is always `true` in production, and
  `decideReviewExhaustion`'s non-waivability refusal is unreachable *there*. It is still correct
  defense-in-depth and was **left alone**; what was added is
  `test/review/reviewStageOrdering.test.mjs`, which pins the *ordering* that makes it so.
  The sharp assertion is that `review_exhaustion_result.json` is **still on disk** afterwards:
  `handleReviewExhausted` unlinks it, so the file surviving is direct evidence the exhaustion flow
  was never reached — which `reviewExhaustion.test.mjs`'s existing "no waiver is written" assertions
  cannot distinguish from "reached and refused".
- **`readJson`'s fallback is ENOENT-only.** A corrupt-but-present manifest propagates a
  `SyntaxError`; it does not read as "no manifest". A test asserting the opposite was written here
  and the suite corrected it. That behavior is right — answering "no manifest" for a corrupt one
  would route a broken run into the v1 loop with no coverage contract at all.
- **`debugAppend` is a no-op unless `DEBUG_MODE === 'true'`, and it writes `debug.md`** (not
  `debug_log.md`). Any test observing what a function *records* must set the env var and read the
  right filename, or it silently asserts against a file that was never written.
- **The review stage is the only stage with two spawn-event emitters under one stage name.**
  `reviewExhaustionHandlers.mjs`'s `promptReviewExhaustion` appends `stage: 'review'` with
  `subagent: 'orchestrator'`, so an operator prompt **consumes reviewer retry budget**
  (`MAX_SPAWN_ATTEMPTS`). Every sibling stage counts the same way but has only one emitter. This was
  **preserved, not fixed** — tightening a retry budget is a product decision, not a refactor — and is
  now pinned by an explicit test in `reviewSpawnBudget.test.mjs` so it reads as a decision. **If
  someone wants it narrowed to `subagent === 'qa-test-reviewer'`, that test is the one to change,
  and the change needs a product owner.**

### Comments and citations

- **Most `runReview` mentions in this neighbourhood survived the decomposition, because the driver
  kept the calls.** Of the sites the brief flagged, the ones asserting *"`runReview` is the sole
  caller of X"* (`shardedGateRouting.mjs`, `reviewDispatch.mjs`, `coverageGate.mjs` ×2,
  `reviewArtifacts.mjs`, `userPlanApprovalStage.mjs`, `gateRouter.mjs`) all stayed **true** —
  `runReview` still makes those calls directly. The provenance/containment test from the #439 pass
  is the right one, but apply it per-claim: a decomposition that keeps the delegation keeps the
  sole-caller claim.
- **What actually went stale was narrower and different in kind:** claims about which module does
  the *I/O* (`reviewExhaustion.mjs`'s header — and it had been wrong since Slice 3, naming
  `runReview` where `reviewExhaustionHandlers.mjs` had owned it all along), claims listing *call
  sites* (`v3RolloutGuard.mjs`), and claims naming the *dispatcher* or the *path resolver*
  (`agentTestReviewerQualitativeOnlyClause.test.mjs`, `repositoryBoundary.test.mjs`,
  `shardedReviewStage.mjs`). **Grep for the verb, not just the symbol** — "wires", "dispatches",
  "calls this", "the three call sites are".
- The `if (task.stages.review.status === 'completed') return state` short-circuit at the top of
  `runReview` is cited by **two** test files as the thing they must avoid tripping. It stayed at the
  top; if a future decomposition moves it, both citations break.

### Harness

- The #446 harness shape transfers directly and is worth keeping: three outcomes
  (`BIT` / `NO_BITE` / `UNRECOGNIZED`), parse the **default** reporter's `Tests` line, ignore the
  exit code (a crash and a failure both exit non-zero), re-read every file after revert and compare
  against `git show HEAD:<path>`, and always include one comment-only control. The control is what
  makes 22/22 signal rather than a stuck reporter. Two extra guards earned their keep here:
  `ANCHOR_MISSING` (the mutation string no longer matches, so the probe measured nothing) and
  `DIRTY_BEFORE` (the working tree already differed from `HEAD`).

## Remaining (ordered)

- [ ] **The rest of the `relocated` batch — now 9 paths.** Read from `assignments.json`, not
      inferred. The largest functions left in the skill:
      - `unit-commit/reconciler.mjs :: reconcileFromDisk` — **195** (module **406**, `deferred`);
        the largest function in the skill outright
      - `pipeline/initStage.mjs :: runInit` — **169** (module **185**, `relocated`)
      - `run-reporting/finalReportStage.mjs :: runFinalReport` — **154** (module **186**,
        `relocated`)

      **Next target: `pipeline/initStage.mjs :: runInit`** — the largest remaining `relocated` one.
      All facts below read from `baseline.json` / `assignments.json` on merged `main` (`9f1b523a`),
      not inferred:
      - `runInit` is **169** AST lines and is `initStage.mjs`'s **only** function over 50 (the one
        other is a 1-line anonymous arrow).
      - The **module is 185, already under 200**, so it has **no** `oversizedModules` entry. There
        is exactly **ONE** baseline entry to prune — the function.
      - The `assignments.json` entry **must still be hand-deleted.** An earlier draft of this
        handoff said it "stays"; that was **wrong**. `computeViolationPaths`
        (`ratchet.mjs:174-177`) unions `oversizedModules` and `oversizedFunctions`, so
        `initStage.mjs` is a violation *solely* because of `runInit` — the moment `runInit`
        complies the path leaves the violation set and the assignment is orphaned. Compute it with
        `validateAssignments(...).assignedButNotAViolation`; never assume from the module size.
      - **The reverse-dependency hazard is much lighter than #448's.** `runInit` is imported only
        by `pipeline/stageDispatch.mjs` (line 15, into `STAGE_HANDLERS`). `runStage.mjs` neither
        imports nor re-exports it, so there is no entrypoint re-export to preserve. New modules
        still must not import `pipeline/runStage.mjs`; check `reverseDeps` before committing.
      - **No `review/`-style tree-scan hazard.** `initStage.mjs` contains no legacy-artifact
        literal at all, and `repositoryBoundary.test.mjs`'s main case already scans every `.mjs`
        under `lib/`, so new modules under `pipeline/` are covered with no extra wiring.
      - **The comment surface is small** — one production site elsewhere,
        `object-provisioning/seedAwarePrompt.mjs:6` ("not from initStage.mjs's runInit, despite the
        declaration proximity…"), which a decomposition makes *more* true, not less. Note
        `runInitStage` in `seedIngestion.integration.test.mjs` is a test-local subprocess helper,
        not a reference to production. Still run the prose sweep (`initStage's`, `runInit's`).

      `reviewStage.mjs`'s decomposition (#448) is the freshest worked example; #442/#444/#445/#446
      are the others. The harness at
      `docs/handoffs/2026-07-28-runreview-decomposition.md` § Harness transfers directly.
- [ ] **The other oversized modules** in the `deferred` batch (51 paths). Out of this project's
      scope — frozen so they cannot grow. Largest: `progressApprovalStage.mjs` 730,
      `progressStore.mjs` 629, `dispatchBatch.mjs` 603, `scenarioRunner.mjs` 592,
      `testPlanBuilder.mjs` 546.
- [ ] **The 2 baselined cycles.** Unchanged by any of this work.
- [ ] **Should the exhaustion prompt consume reviewer spawn budget?** See the gotcha above. Needs a
      product decision, not a refactor.
- [ ] **BCIN-8194 Phases 5, 6, 7** — unrelated, still gated on their own open questions. See
      `docs/handoffs/2026-07-27-bcin-8194-improvement-fixes.md`.

## Next command to run

```
npx vitest run skills/qa-browser-test lib test-support
```

Expect **2 failed / 6,494 passed / 4 skipped** — the two pre-existing `qaSkillDocumentationDiagrams`
ones, in a single file. **Five** failing files means you are in the main checkout hitting
`LEFTOVER_INBOX` (`skills/strategy-test/drafts/inbox.md`, the user's untracked drafts). Use a
worktree; do not delete that file.

Re-measure rather than trusting that number: it was 6,409 in the previous handoff and 6,433 by the
time this session started, because unrelated PRs land between decompositions.
