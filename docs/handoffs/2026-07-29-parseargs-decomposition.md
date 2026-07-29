# Handoff — `parseArgs` decomposition, and what is left

## Goal

Bring `skills/qa-browser-test/scripts/lib/pipeline/cliArgs.mjs`'s only baselined function,
`parseArgs`, under the qa-browser-test line-count ratchet. This is the **eleventh**
function-level decomposition in the project, after `runTestPlan` (#460).

Read `docs/handoffs/2026-07-29-runtestplan-decomposition.md` first — its finding 1 (the probe
harness's BIT rule) changed how every round in this pass was classified, and its register still
applies in full.

## Branch + PR

Branch `claude/qbt-ratchet-cliargs-7d3a91`, cut from merged `main` at `05c482c7`. The worktree at
`.claude/worktrees/qa-browser-ratchet-runreview-fe0422` was **reused**, not recreated.

| PR | What | State |
| --- | --- | --- |
| [#461](https://github.com/xuyin_mstr/qa-skills/pull/461) | **`parseArgs`** — 77 → 28 lines across 3 collaborators | open |

`origin/main` moved **twice** during this batch — to `6d4d983d` during #460 and to `b1e2b602`
(#458) during this one. Both were merged and the post-split round re-run against the merged tree.

## Environment

Node 22+ via nvm (repo runs v25.8.1). No CI — the vitest suite is the only gate.

```
npx vitest run skills/qa-browser-test lib test-support
npm run ratchet:qbt
```

## Done (with evidence)

- [x] **`parseArgs`: 77 → 28 AST lines; the module 83 → 43.** The single `oversizedFunctions`
      baseline entry pruned (**5 pure deletions, 0 additions** — nothing raised) and the orphaned
      `assignments.json` entry removed, computed via
      `validateAssignments(...).assignedButNotAViolation`, never grepped. `relocated` is now
      **3** paths; `deferred` untouched at **51**.
- [x] **Three collaborators, all under `pipeline/`**: `cliPositionals` (33), `cliFlagTable` (75),
      `cliRemovedFlags` (40). **No function in any of them exceeds 8 lines.**
      `oversizedFunctions` 39 → 38; `oversizedModules` unchanged at 44.
- [x] **`reverseDeps` stayed `[]`**, `unresolvableDynamic` stayed `[]`, cycles stayed **2**.
- [x] **35 new tests** (`parseArgs` had none). **57 probes across four rounds** — 16 against the
      new file alone (fast, since `parseArgs` is pure), 16 as a blindness round with that file
      excluded, 19 post-split, 3 re-probes, plus a merged-tree re-run. Every revert re-read and
      confirmed byte-identical against `git show HEAD:<path>`.
- [x] **No comment citations broke.** The only external reference is `stageDispatch.mjs`'s
      `import { parseArgs } from './cliArgs.mjs'`, whose module path and export name are both
      unchanged; `runStage.mjs:4-5`'s note that the script rejects `--env-url` describes the CLI
      contract, not a location, and survives. **No line-neutrality proof is claimed, because no
      comment was edited.**
- [x] **Suite**: **6,896 → 6,938 total** after merging `origin/main` twice, 2 failures in the same
      1 pre-existing file (`lib/tests/qaSkillDocumentationDiagrams.test.mjs`),
      `numFailedTestSuites` 1, confirmed across two consecutive full runs. Both ratchets exit 0.

## The findings this pass produced

### 1. `parseArgs` had no test at all, and seven of its behaviours were entirely unpinned

It was reached only through subprocess `runStage.mjs` runs, which exercise a handful of flags and
none of the value coercions. The blindness round (whole skill, new file excluded) found **seven
facts with zero coverage**:

- the looks-like-a-flag guard on the positional — a verb invoked with flags only would otherwise
  swallow its first flag as the positional
- `--scenario-timeout`'s `|| 10` fallback
- the `Number(x) || 0` fallback shared by `--wiki-articles` / `--lessons-in` / `--lessons-out`
- **`--profiles-list` being valueless** — without it, `--profiles-list --profile chrome` silently
  eats `--profile`
- both halves of the `SCENARIO_FILTER` fallback (that it applies at all, and that the flag outranks it)
- the dead `--object-result-path` branch

**Two of sixteen predictions were wrong, in opposite directions.** I expected `--fallback-used`'s
exact-`'true'` comparison to be unpinned; it is covered by `runStageWriteMetaFindings`. I expected
`--profiles-list` to be covered; it was not. The declared `expect` field is the only reason
either was reported correctly.

Worth recording what *is* well fenced: the #374 raw-`--attempt` invariant bit with four real
failures from `runStageMarkDispatched`, whose tests are literally named "rejects `--attempt 0`
instead of coercing it to 1".

### 2. `--object-result-path` is dead, and was preserved rather than removed

`opts.objectResultPath` is read by **nothing** in the repo — not production, tests, `run.sh`,
`bin/`, and it is not in `reference/cli-flags.md`. Kept, because dropping a CLI option changes the
tool's contract and that is a behaviour decision rather than a refactor's to make (the call #455
made for `carried_results.json`). `cliArgs.test.mjs`'s C14 and a comment on the table entry record
it as **deliberately** dead rather than accidentally unreferenced. Removing it needs an owner.

### 3. The `Object.hasOwn` guard on the FLAG table is load-bearing — and was unpinned

The stage-keyed positional table is the obvious #446 site, and C4 pins it. The **flag** table is
the non-obvious one, and post-split probing found the guard there unpinned. Dropping it makes a
bare `constructor` / `toString` / `valueOf` / `hasOwnProperty` token resolve to an inherited
function whose `.coerce` is `undefined`, so the parser throws
`TypeError: spec.coerce is not a function` on input the pre-decomposition if/else chain simply
ignored. Verified directly against the real table before asserting it. Pinned by C13b.

### 4. The `startIdx` skip is inert, and is recorded as an equivalence rather than claimed

Starting the flag loop at `0` instead of skipping the claimed positional changes nothing: a
positional is claimed only when it does **not** start with `--`, and every flag the table knows
does. Checked exhaustively against the real table (no claimable positional is also a known flag)
rather than argued. Recorded as an equivalence probe expecting `NO_BITE`; the skip is left in
place as self-documenting defence, not deleted.

## Gotchas & landmines

### There are THREE `parseArgs` in this skill

`pipeline/cliArgs.mjs`, `trace/runReportCli.mjs:44`, and `refreshCoverageContractFixtures.mjs:52`.
The only pre-existing test naming `parseArgs` covers the **second** one. Grep by path, never by
symbol, or you will conclude this function was tested when it was not.

### A 30-branch if/else chain over exact string equality is table-equivalent

Every comparison was `rest[i] === '--flag'` against a distinct literal, so at most one branch could
match a token and the chain's ORDER was never behaviour. That is what makes the table a
refactor rather than a rewrite — recorded as equivalence probe C17, not asserted.

### The flaky-`(bash)` set has a third member

#460 identified `runStageEnsureLanesAuthed` + `batch/{commit,dispatch,prep}Batch`. This pass also
saw `unit-commit/commitLock.test.mjs` fail once and pass on the next two runs. Same cause (CPU
contention from concurrent worktrees). Always re-run before believing a new failing file.

## Remaining (ordered)

- [ ] **The rest of the `relocated` batch — now 3 paths**, largest oversized function first:
      - `environment/profileCollectionStage.mjs :: runProfileCollection` — 72 (mod 87)
      - `coverage-contract/v3ExecutionDispatch.mjs :: runV3Execution` — 59 (mod 135)
      - `pipeline/knowledgeSaveStage.mjs :: runKnowledgeSave` — 52 (mod 64)

      None of these modules is baselined, so each is exactly one function entry to prune.
- [ ] **Should `--object-result-path` be removed?** New, from this pass. Parsed, documented
      nowhere, read by nothing. Needs an owner — it is a CLI-contract change, not a refactor.
- [ ] **Should the four (now five) `(bash)` suites get a longer timeout or serialised execution?**
      (#460.) They make every probe round on this repo unreliable by default.
- [ ] **The 51 `deferred` paths** and **the 2 baselined cycles.** Out of scope — frozen.
- [ ] The open product questions from #448 / #450 / #452 / #453 / #455, all still needing owners.
- [ ] **BCIN-8194 Phases 5, 6, 7** — unrelated.

## Harness

As #460 left it, with its correction intact: **decide BIT by failing-test IDENTITY, never by
count.** New this pass — when the function under test is pure, run the probe against the new test
file alone first (seconds instead of a minute), then use the slow whole-skill run only for the
blindness round that actually needs it.

## Next command to run

```
npx vitest run skills/qa-browser-test lib test-support
```

Expect **2 failed tests across 1 failing file** (`lib/tests/qaSkillDocumentationDiagrams.test.mjs`,
pre-existing — do not fix it), out of **6,938 total**. Gate on `numTotalTests` and
`numFailedTestSuites`, NOT `numPassedTests`.
