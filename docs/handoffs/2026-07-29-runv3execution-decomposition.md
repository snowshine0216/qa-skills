# Handoff — `runV3Execution` decomposition, and what is left

## Goal

Bring `skills/qa-browser-test/scripts/lib/coverage-contract/v3ExecutionDispatch.mjs`'s only
baselined function, `runV3Execution`, under the qa-browser-test line-count ratchet. This is the
**thirteenth** function-level decomposition, after `runTestPlan` (#460), `parseArgs` (#461) and
`runProfileCollection` (#479).

Read `docs/handoffs/2026-07-29-runprofilecollection-decomposition.md` first — its contention
finding (a probe verdict is only trustworthy at `flake=0`) governs every round here.

## Branch + PR

Branch `claude/qbt-ratchet-v3exec-9c4d27`, cut from merged `main` at `7a81e2a8`. Worktree
`.claude/worktrees/qa-browser-ratchet-runreview-fe0422` **reused**.

| PR | What | State |
| --- | --- | --- |
| [#484](https://github.com/xuyin_mstr/qa-skills/pull/484) | **`runV3Execution`** — 59 → 35 lines across 3 collaborators | open |

## Done (with evidence)

- [x] **`runV3Execution`: 59 → 35 AST lines; the module 135 → 117.** Baseline entry pruned
      (**5 pure deletions, 0 additions**); orphaned `assignments.json` entry removed via
      `validateAssignments(...).assignedButNotAViolation`. **`relocated` is now 1 path.**
- [x] **Three collaborators, all under `coverage-contract/`**: `v3AttemptCounter` (24),
      `v3RunnableSelection` (39), `v3CompletionGates` (36). No function exceeds 12 lines.
      `oversizedFunctions` 37 → 36; `oversizedModules` unchanged at 44; cycles still 2;
      `reverseDeps` and `unresolvableDynamic` both empty.
- [x] **5 new tests.** Pre-split round 6/6 matching; post-split round re-probed the new layout.
      Every revert re-read and confirmed byte-identical against `git show HEAD:<path>`.
- [x] **No comment citations broke.** `executionStage.mjs` imports `runV3Execution` by an
      unchanged name; the two comments naming `v3ExecutionDispatch.mjs`
      (`v2SchedulerSideEffects.mjs:4,11`, `scenarioRunner.mjs:4`) name the module, which still
      exists. **No line-neutrality proof is claimed, because no comment was edited.**

## The findings this pass produced

### 1. Five of six failure paths were asserted nowhere

`runV3Execution` had **no test file of its own**. Of its six throws, only "run-accounting gates
failed" was asserted anywhere in the repo (by `pipeline/gateWaiverStage.test.mjs`). The paused
diagnosis, the retry-cap message, the manual-gate message, the stuck-dependency message and the
`GATE WAIVED` log line were all unpinned.

That matters more than a usual coverage gap: **each throw is an operator-facing diagnosis of a
stuck run**, and which one fires is the whole instruction to the operator. A reworded or lost
message degrades to "the run failed" with nothing to catch it. Probing confirmed three of the new
tests (V1 paused, V4/V5 scenarioFilter, V5 the unit-naming in the retry message) are the only
coverage those facts have.

### 2. The attempt counter was written out twice, verbatim

The same closure — `events.filter(e => e.kind === 'scenario_start' && e.stage === 'execution' &&
e.scenario_id === id).length` — appeared in **both** `runV3Execution` (enforcing the retry cap) and
`v3DispatchEntries` (stamping the generation onto the prompt). Two copies of a counter that must
agree is precisely the shape that drifts: a cap counting one thing while the generation counts
another mis-books the retry budget with nothing failing. Now one shared pure function
(`v3AttemptCounter.mjs`), pinned by probe X06.

### 3. A dead import fell out of the move

`MAX_SPAWN_ATTEMPTS` was imported by `v3ExecutionDispatch.mjs` solely for the retry comparison and
the exhausted message, both of which moved to `v3RunnableSelection.mjs`. The import was left
dangling by the split and removed — checked by grep rather than assumed.

## Remaining (ordered)

- [ ] **The `relocated` batch — 1 path left**:
      - `pipeline/knowledgeSaveStage.mjs :: runKnowledgeSave` — 52 (mod 64)

      Not baselined, so exactly one function entry to prune. **Finishing it empties the batch.**
- [ ] **The contended `(bash)` suites now number FIVE.** `batch/{commit,dispatch,prep}Batch`,
      `runStageEnsureLanesAuthed`, and now `run-artifacts/migrateObjectsArtifact` (18/18 in
      isolation, 2 failures under load with 16 concurrent vitest processes). Serialising them or
      raising their timeout would make every probe round on this repo trustworthy by default.
      Needs an owner.
- [ ] **Should `--object-result-path` be removed?** (#461.) Parsed, read by nothing.
- [ ] **The 51 `deferred` paths** and **the 2 baselined cycles.** Frozen.
- [ ] The open product questions from #448 / #450 / #452 / #453 / #455.
- [ ] **BCIN-8194 Phases 5, 6, 7.**

## Next command to run

```
npx vitest run skills/qa-browser-test lib test-support
```

Two real failures in `lib/tests/qaSkillDocumentationDiagrams.test.mjs` are pre-existing — do not
fix them. Any `(bash)` failure from the five contended suites is contention; re-run that file
alone before believing it.
