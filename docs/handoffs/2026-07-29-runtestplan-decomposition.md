# Handoff — `runTestPlan` decomposition, and what is left

## Goal

Bring `skills/qa-browser-test/scripts/lib/test-plan/testPlanStage.mjs`'s only baselined
function, `runTestPlan`, under the qa-browser-test line-count ratchet. This is the **tenth**
function-level decomposition in the project, after `runExecution` (#442), `commitUnitLocked`
(#444), `runObjectCreation` (#445), `stageDispatch main` (#446), `runReview` (#448), `runInit`
(#450), `runFinalReport` (#452), `runDependencyClassification` (#453) and
`generateCoverageExecutionManifest` (#455).

Read `docs/handoffs/2026-07-28-generatecoverageexecutionmanifest-decomposition.md` first for the
immediately prior pass, and the `runinit` / `runreview` / `runstage-decomposition-complete`
handoffs for the project's full history and its still-valid gotcha register. Everything below is
additive.

## Branch + PR

Branch `claude/qbt-ratchet-runtestplan-5b71c3`. The worktree at
`.claude/worktrees/qa-browser-ratchet-runreview-fe0422` was **reused**, not recreated.

| PR | What | State |
| --- | --- | --- |
| [#460](https://github.com/xuyin_mstr/qa-skills/pull/460) | **`runTestPlan`** — 119 → 26 lines across 5 collaborators | open |

`origin/main` was `c764bc6f` at branch time and **had moved to `6d4d983d` by the time the PR was
opened** — #456 (Stage 6 lane-dispatch fixes, which touch qa-browser-test production code) and
#457. It was merged and the whole 22-probe post-split round was **re-run against the merged tree**
rather than shipping pre-merge evidence. The re-check also surfaced a 13th broken citation. #455's
register entry holds exactly: this session did not fetch between branch time and that check.

## Environment

Node 22+ via nvm (repo runs v25.8.1). No CI — the vitest suite is the only gate.

```
npx vitest run skills/qa-browser-test lib test-support
npm run ratchet:qbt
```

**Run `npm install` after merging main** (#451's `exceljs`/`jszip`; a stale `node_modules` fails
`lib/run-trace/tests/exportWorkbook.test.mjs` at the **suite** level and looks like a regression).

## Done (with evidence)

- [x] **`runTestPlan`: 119 → 26 AST lines; the module 170 → 44.** The single `oversizedFunctions`
      baseline entry pruned (**5 pure deletions, 0 additions** — nothing raised) and the orphaned
      `assignments.json` entry hand-deleted, computed via
      `validateAssignments(...).assignedButNotAViolation`, never grepped. `relocated` is now
      **4** paths; `deferred` untouched at **51**.
- [x] **The module had 30 lines of headroom and ended at 44**, so `grownModules` was never in
      play. Measured before and after, not assumed.
- [x] **Five collaborators, all under `test-plan/`**: `testPlanRewriteRequests` (38),
      `testPlanV3Projection` (24), `testPlanV2Dispatch` (33), `testPlanSpawnBudget` (61),
      `testPlanV1Dispatch` (88). **No function in any of them exceeds 50**
      (largest: `dispatchV1Planner` at 35), so the split absorbed no new violation.
      `oversizedFunctions` 40 → 39; `oversizedModules` unchanged at 44.
- [x] **`reverseDeps` stayed `[]`**, `unresolvableDynamic` stayed `[]`, cycles stayed **2**.
      Verified from `deriveFindings(...)` before committing. No new module imports
      `pipeline/runStage.mjs`.
- [x] **`stageDispatch.mjs` is byte-unchanged** — `git diff` against it is empty, so the #446
      `Object.hasOwn` STAGE_HANDLERS table is untouched and `test_plan: runTestPlan` still wires
      the same exported name.
- [x] **13 new tests**, all proven to bite. **69 probes across five rounds** — 19 pre-split
      (round 1, discarded — see finding 1), 19 re-run with the corrected rule, 4 confirming the
      gap tests flip `NO_BITE → BIT`, 22 post-split, and 22 re-run post-merge. Every probe
      re-read its file after `git checkout --` and confirmed byte-identity against
      `git show HEAD:<path>`. **Both equivalence probes correctly `NO_BITE`**; the comment-only
      **CONTROL** silent in every round.
- [x] **13 comment citations repointed** across 13 files, every one line-neutral (`+N -N` equal
      per file) and comment-only (proven by filtering the diff to lines not starting with `//`
      or `*` — the result was empty).
- [x] **Suite**: **6,878 → 6,891** pre-merge (exactly the 13 new cases), then **6,896** after
      merging `origin/main`. Same 2 failures in the same 1 file
      (`lib/tests/qaSkillDocumentationDiagrams.test.mjs`, pre-existing), `numFailedTestSuites` 1
      — confirmed stable across two consecutive full runs, because a third failure on the first
      post-merge run was the known-flaky `runStageEnsureLanesAuthed` bash test. `ratchet:qbt` and
      `ratchet:qpo` both exit 0.

## The findings this pass produced

### 1. The probe harness's BIT rule was unsound on this machine, and it nearly shipped false claims

**This is the most important finding of the pass and it invalidated an entire probe round.**

Round 1 (19 probes) classified a probe as `BIT` when the suite's failure count rose above
baseline — the rule every prior pass used. It reported 17/19 matching. Two mismatches did not
survive scrutiny:

- Re-running **P18**, an equivalence probe I expected to be silent, failed a *different* test the
  second time (`dispatchBatch` then `runStageEnsureLanesAuthed`).
- Re-running **P16** produced 7 failures, **every one** a `run.sh … (bash)` subprocess test with
  no relationship to the mutated line.

An **unmutated** tree then produced **2 failures, then 0, then 0** — the same `(bash)` tests. The
cause was external and visible in `pgrep`: another worktree (`bcin8194-upstream-fixes`) was
concurrently running vitest over exactly `test/batch/` and `runStageEnsureLanesAuthed.test.mjs`.
Those tests shell out to `run.sh` under a 15s timeout and lose it under CPU contention.

**Round 1's verdicts were discarded rather than reported.** The harness now classifies by failing
test **identity**: a failure counts only if it is *not* both in one of the four contended files
*and* tagged `(bash)`. Deliberately narrow — the non-bash describes in those same files stay fully
counted, and the only `test_plan` those files mention is a literal stage name in a
`COMPLETED_STAGES` fixture array, so this cannot mask a `runTestPlan` regression.

Round 2 re-ran all 19 probes and told a materially different story: **P16 was NO_BITE after all**
(my original prediction had been right and round 1 had overruled it with noise), and **P13**
flipped from BIT to NO_BITE, exposing a real gap round 1 had hidden.

**Generalised: a failure count is not evidence; a failing test name is.** Every prior pass in this
project was one contended machine away from the same error, and the counts in those handoffs
should be read with that in mind.

### 2. Three genuinely unpinned facts, one of which contradicted my own expectation

With the corrected harness, three probes came back `real=0`:

- **The v1 rewrite-vs-fresh prompt selection.** Replacing `feedback ?` with `false` — so every v1
  run builds the fresh prompt and a review rewrite silently loses its feedback — left the whole
  suite green. The v2 sibling asserts the *negative* of this ("a stray `review_feedback.md` does
  not change the v2 wave dispatch"); nothing asserted the positive for v1. **I predicted `BIT`
  here** and was wrong.
- **The spawn counter's stage scoping.** Dropping `&& e.stage === 'test_plan'` changed no count,
  because no fixture mixed stages. Predicted correctly.
- **The exhausted-retry operator hint string.** Asserted by nothing. Predicted correctly.

All three now have tests (O10, O11, O12), and round 3 confirmed each flips `NO_BITE → BIT`,
caught by exactly the intended test, with the control silent.

### 3. Four guards the existing suite could not discriminate

Attributing round 2's failures by name showed these bit **only** because of this pass's new tests:
the `completed` short-circuit (both its existence and its identity return), the `freshTask ?` null
guard, the status-before-artifact ordering of the resume check, and the attempt-numbering in the
fall-through path. That is the standing finding landing for a fourth consecutive pass.

### 4. A fixture that could not discriminate its own claim — caught before it shipped

The first draft of **O5** wrote a `from-disk` sentinel into `task.json` and asserted the v2 branch
preferred it. It failed, and the reason is exactly #455's lesson: **the freeze rewrites `task.json`
mid-call**, so the sentinel is overwritten before the re-sync reads it, and the test would have
passed whether or not the re-sync existed. Replaced with the real discriminator — an **empty**
in-memory array, which only survives if the disk re-sync happens — plus a separate **O5b** for the
null arm.

## Gotchas & landmines (new — the #446/#448/#450/#452/#453/#455 registers still apply in full)

### Another worktree's test run will corrupt your probe results

Not merely slow them — *corrupt* them. See finding 1. Before trusting any probe round, `pgrep -fl
vitest` and check whether another worktree is running. Do not kill it; it belongs to another
workstream. Classify by failing-test identity instead.

### The three spawn-counter lists were all correct this time

#453's rule (re-verify **every** remaining entry, not just the one you broke) found a pre-existing
stale entry in #455. Applied again here against live `kind === 'spawn'` call sites: all three lists
checked out. `progressPlanningStage.mjs:227` remains correctly excluded — it counts per SHARD.

### `loadPendingRewriteRequests` had to move out, for #455's reason

The v2 arm consumes it, so leaving it in `testPlanStage.mjs` would have forced
`testPlanV2Dispatch.mjs` to import the driver that calls it — a cycle. Same shape as
`assertManifestNotStale` in #455.

### The `catch { /* … */ }` block-comment form is load-bearing for `silentFailureInventory`

`shapeOf` strips `//` comments but **not** `/* … */`, so the block comment survives as a
"statement" and the catch is classified `null` — not a swallow. Rewriting it as
`catch {\n  // no feedback\n}` would make it `EMPTY_OR_COMMENT_ONLY` and trip the gate. It was
moved verbatim into `testPlanV1Dispatch.mjs`.

### `repositoryBoundary` and `stageDeclaredIo` were both re-confirmed, not inherited

The two `test_progress.md` literals moved into `testPlanSpawnBudget.mjs` sit in template strings
preceded by a space (`Missing: test_progress.md`), so `isPathDirective` still answers false; a
third mention is in a JSDoc line, which `isLineComment` exempts. `STAGE_IO` still has exactly
three keys and no `test_plan` entry. Both verified on the shipped tree by running the gates.

### Comments and citations

**Twelve claims broke; two were checked and survived.** Applying #448's rule per claim, grepping
the verb rather than the symbol:

- **BROKE** — `progressApprovalStage.test.mjs:191` (found only on the post-merge re-check — it
  pairs `testPlanStage.mjs` with `runProgressPlanningStage`, whose caller is now
  `testPlanV2Dispatch.mjs`), `reviewSpawnBudget.mjs:16`, `finalReportDispatch.mjs:5`,
  `depClassifierSpawnBudget.mjs:18`, `reviewDispatch.mjs:25` and `:33`,
  `shardedGateRouting.mjs:36`, `coverageGate.mjs:57`, `progressPlanningStage.mjs:9` and `:78`,
  `progressApprovalStage.mjs:267`, `userPlanApprovalStage.mjs:13`,
  `repositoryBoundary.test.mjs:62` and `:69`, `reviewExhaustion.test.mjs:540`,
  `runStageTestPlanV2Dispatch.test.mjs:168`.
- **SURVIVED** — `runStageReviewLoop.test.mjs:195` names only the function, whose name is
  unchanged. `runStageTestPlanV2Dispatch.test.mjs:12` describes what routing *through*
  `runTestPlan` proves, which is still exactly what that test proves.
- **#452's open question about fix A1 was not touched**, as instructed. The Fix A1 comment moved
  verbatim with its code into `testPlanV2Dispatch.mjs`.
- `progressPlanningStage.mjs` (baselined at 349) and `progressApprovalStage.mjs` (baselined at
  730) are both **module**-baselined, so their edits had to be — and were — strictly line-neutral.

## Remaining (ordered)

- [ ] **The rest of the `relocated` batch — now 4 paths**, largest oversized function first,
      measured from `deriveFindings(...)`:
      - `pipeline/cliArgs.mjs :: parseArgs` — 77 (mod 83)
      - `environment/profileCollectionStage.mjs :: runProfileCollection` — 72 (mod 87)
      - `coverage-contract/v3ExecutionDispatch.mjs :: runV3Execution` — 59 (mod 135)
      - `pipeline/knowledgeSaveStage.mjs :: runKnowledgeSave` — 52 (mod 64)

      None of these modules is baselined, so each is exactly one function entry to prune.
      **`cliArgs.mjs` is next.** Note it is imported by `stageDispatch.mjs:13` and is the CLI
      argument parser, so its surface is wide — expect more comment citations than this pass had.
- [ ] **The other oversized modules** in the `deferred` batch (51 paths). Out of scope — frozen.
      Largest: `progressApprovalStage.mjs` 730, `progressStore.mjs` 629, `dispatchBatch.mjs` 603,
      `scenarioRunner.mjs` 592, `testPlanBuilder.mjs` 546. `unit-commit/reconciler.mjs ::
      reconcileFromDisk` (195) is still the largest single function in the skill and is `deferred`.
- [ ] **The 2 baselined cycles.** Unchanged by any of this work.
- [ ] **Should the four `(bash)` suites get a longer timeout or serialised execution?** New, from
      this pass. They fail under CPU contention from any concurrent worktree, which makes every
      probe round on this repo unreliable by default. Needs an owner; a timeout bump or
      `--no-file-parallelism` for those files would fix it.
- [ ] **Should `executionContractV3.test.mjs`'s "mode off never reads the sidecar" fixture be
      strengthened?** (#455.) Its `{ garbage: true }` sidecar cannot discriminate the invariant its
      name states. Still there, still misleadingly named. Needs an owner.
- [ ] **Should the exhaustion prompt consume reviewer spawn budget?** (#448.) Product decision.
- [ ] **Should Stage 1 reject an empty-string `run_dir`?** (#450.) Product decision.
- [ ] **Is fix A1 inside `runFinalReport` worth keeping now that the reconcile guarantees it?**
      (#452.) Needs an owner.
- [ ] **Should the dropped-seed fall-through still report "output missing"?** (#453.) Needs an owner.
- [ ] **BCIN-8194 Phases 5, 6, 7** — unrelated, still gated on their own open questions.

## Harness

The #446/#448/#450/#452/#453/#455 harness transfers, **with finding 1's correction applied**:
three outcomes (`BIT` / `NO_BITE` / `UNRECOGNIZED`), plus `ANCHOR_MISSING` **with a hit count** and
`DIRTY_BEFORE`; parse the **default** reporter (vitest 4 has no `--reporter=basic`); ignore the
exit code; re-read every file after revert and compare against `git show HEAD:<path>`; always
include one comment-only control; declare `expect` and `kind` per probe.

**New and non-negotiable: decide BIT by failing-test IDENTITY, never by count.** The harness lives
at `scratchpad/probe/harness.mjs` with the contended-file list and the reasoning inline.

**Commit new modules BEFORE mutating** — `git checkout --` cannot restore an untracked file.

**Do not create new `lib/` modules while a probe run is in flight.** Staging them outside the repo
and copying them in afterwards is the way; that is what was done here.

Keep any ratchet compose-script **outside the repo** so `listProductionModules` cannot pick it up.
`buildInventory` is in `inventory.mjs` (returns `{generatedFrom, modules, totals}` — pass
`.modules` to `deriveFindings`), `listProductionModules` is in `scope.mjs`, `buildImportGraph`
needs the scope as its third argument, and **`validateAssignments` must be fed
`test-support/qbt-ratchet/assignments.json`, not the qpo file beside the code.** Redirect
`--report` to a file — it exceeds a 64 KiB pipe buffer.

## Next command to run

```
npx vitest run skills/qa-browser-test lib test-support
```

Expect **2 failed tests across 1 failing file**
(`lib/tests/qaSkillDocumentationDiagrams.test.mjs`, pre-existing — do not fix it), out of
**6,896 total**. Establish it with `--reporter=json --outputFile=<path>` and gate on
**`numTotalTests` and `numFailedTestSuites`**, NOT `numPassedTests`, which drifts with a variable
pending count.

Total-count progression across the last eight passes, for scale only: 6,409 → 6,433 → 6,486 →
6,579 → 6,813 → 6,847 → 6,878 → 6,896, rising because unrelated PRs land between decompositions —
always re-measure rather than trusting any of these numbers. The qa-browser-test-only count is
**4,470**.

**Five** failing files means you are in the main checkout hitting `LEFTOVER_INBOX`
(`skills/strategy-test/drafts/inbox.md`, the user's untracked drafts). Use a worktree; do not
delete that file.
