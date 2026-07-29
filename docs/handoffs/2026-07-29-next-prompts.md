# Next-session prompts — copy one verbatim

Every prompt below is self-contained: it assumes zero memory of this session and names the
files, the measurements, and the traps. Ranked by value.

Background for all of them: `docs/handoffs/2026-07-29-spawn-contention-fixed.md` (PR #490,
merged as `f9a165c4`).

---

## 1. Close the residual 3x tail — the direct continuation

> Continue the spawn-contention work. Read `docs/handoffs/2026-07-29-spawn-contention-fixed.md`
> first — PR #490 is merged, so `main` already has it.
>
> STATE: at 3x concurrency the suite now fails 0-5 times per run, down from 11/18/22 before.
> Across 21 load runs the five originally-contended `(bash)` suites failed ZERO times. The
> residual is CONTENTION, not arithmetic, and that is checkable: 18 failures over 6 runs spread
> across 10 DIFFERENT files, a different test each time. A failure that moves between files is
> contention; one that stays put is a budget.
>
> SCOPE: the remaining tail lives in the suites whose spawns still declare NO `timeout` at all,
> so neither `lib/spawnTimeoutBudget.mjs` (its documented limit #4) nor the hand audit can check
> them:
>   skills/qa-browser-test/scripts/test/seedIngestion.integration.test.mjs
>   skills/qa-browser-test/scripts/test/scenario-execution/markCheckCli.test.mjs
>   skills/qa-browser-test/scripts/test/runStageProfiles.test.mjs
>   skills/qa-browser-test/scripts/test/commitConcurrency.test.mjs
>   skills/qa-browser-test/scripts/test/reproReportStage.smoke.test.mjs
>   skills/qa-browser-test/scripts/test/bcin8194Compat.e2e.test.mjs
>   skills/qa-browser-test/scripts/test/browser-session/*.test.mjs
>   lib/strategy-test/tests/{findingsSync,strategy-test-run}.test.mjs
>   lib/run-trace/tests/{resolveRunDirCli,runTraceCli}.test.mjs
>
> MEASURE EACH CHILD BEFORE BOUNDING IT. A guessed bound is a new flake, which is why I left
> these unbounded rather than sweeping them. The precedent to copy is
> `test-support/tests/npmPrefixIsolation.test.mjs`: its children were timed at 4.2s/5.4s/8.2s
> IDLE, then bounded at 45000 with a declared `1 x MAX_ATTEMPTS x 45000` budget. Note
> `findingsSync` ran 113s and `strategy-test-run` 68s under 2x load — those are genuinely slow,
> not stuck, so their bounds must be generous or they will regress.
>
> TRAP: `numericConstants()` in lib/spawnTimeoutBudget.mjs anchors on `\s*$`, so
> `const X = 60000 // why` is UNRESOLVABLE and the gate silently falls back to the 30000
> default. Comments go ABOVE the declaration. This cost me a full wrong round.
>
> PROVE IT: 3 rounds x 3 concurrent full-suite runs with `--reporter=json`, classified by
> failing-test IDENTITY, never by count. A single green run proves nothing — six consecutive
> green runs last session became a 0-5 tail the moment 20 new tests merged in. Re-measure.
>
> VERIFY: `npx vitest run skills/qa-browser-test lib test-support` (7,254 tests, 0 failed on a
> quiet machine) and `npm run ratchet:qbt` must exit 0.

---

## 2. Teach the budget gate its own blind spots

> `lib/spawnTimeoutBudget.mjs` documents four known limits and they are all live — I found 68
> real under-budgeted tests it could not see, using a throwaway script.
>
> Limit #1: spawns reached through a MODULE-LEVEL HELPER are not credited.
> Limit #2: a HOISTED options object (`spawnResilient(cmd, args, opts)`) is not followed.
> Limit #4: a spawn with NO `timeout` is unbounded and not modelled at all.
>
> Make the gate cover #1 and #2. Resolve module-level helper functions/arrow-consts to the
> timeout of the spawn they make, and resolve `const opts = { ..., timeout: X }` at the call
> site. #4 is a policy question, not a parsing one — surface unbounded spawns as a separate
> reported category rather than folding them into the inversion list.
>
> There is a working reference implementation of the #1/#2 resolution logic described in
> `docs/handoffs/2026-07-29-spawn-contention-fixed.md` finding 2; it was deliberately kept
> OUTSIDE the repo so `listProductionModules` could not pick it up. Rebuild it as a proper
> tested module under `lib/`, TDD, and keep it under the 200-line/50-line thresholds (comments
> count). Check `test-support/qbt-ratchet/baseline.json` before adding to any existing module.
>
> The gate's existing tests are `lib/tests/spawn-timeout-budget.test.mjs` (scans the real tree)
> and `lib/tests/spawn-timeout-budget.unit.test.mjs` (fixtures). Extend the unit file first.

---

## 3. Revisit runShDryRun's 3-minute ceiling

> `skills/qa-browser-test/scripts/test/runShDryRun.test.mjs` declares a 90000ms spawn timeout,
> which after PR #490's `spawnResilient` adoption implies a 180000ms test budget (one test is at
> 240000). That is arithmetically correct but means a genuinely hung child stalls the suite for
> three to four minutes.
>
> The 90000 was sized when `run.sh`'s prologue cost four external execs; #490 cut it to one, and
> the interleaved A/B measured the usage path's worst case dropping 2.30s -> 0.82s under 3x
> load. So the bound is probably now far too generous.
>
> MEASURE the actual dry-run child (idle, and under 3 concurrent full-suite runs), then lower
> both the spawn timeout and the budget to fit, keeping `sum(spawns x MAX_ATTEMPTS x timeout) <=
> test budget` so `lib/tests/spawn-timeout-budget.test.mjs` stays green. Do not lower it on
> reasoning alone — measure.

---

## 4. Unfreeze the `deferred` batch (the big one — your call)

> The qa-browser-test ratchet has 51 paths assigned `deferred` and they have been frozen through
> fourteen function-level decompositions. `relocated` is empty. Current baseline:
> oversizedModules 43, oversizedFunctions 35, cycles 2, reverseDeps [], unresolvableDynamic [].
>
> Largest single functions: `reconcileFromDisk` (195), `buildObjectCreatorPrompt` (138),
> `buildFinalReportPrompt` (137), `dispatchBatch` (136), `parseQaPlan` (130).
> Largest modules: `progressApprovalStage.mjs` (730), `progressStore.mjs` (629),
> `dispatchBatch.mjs` (603), `scenarioRunner.mjs` (592), `testPlanBuilder.mjs` (546).
>
> Pick ONE and decompose it, following the method in
> `docs/handoffs/2026-07-29-relocated-batch-complete.md`: declare `expect` (BIT|NO_BITE) and
> `kind` (mutation|control|equivalence) on every probe BEFORE running it, include a comment-only
> CONTROL that must not bite, decide BIT by failing-test IDENTITY and never by count, and treat
> any probe with a nonzero flake count as PROVISIONAL.
>
> Probe rounds are now far more trustworthy than they were — PR #490 fixed the contention that
> made every round unreliable — but the identity filter and the flake=0 re-check are still the
> rule, not an optimisation.
>
> Thresholds: 200 lines/module, 50/function, COMMENT lines count toward both. Do NOT raise a
> baseline entry; prune with `npm run ratchet:qbt -- --update` and prove the diff is pure
> deletions.

---

## 5. The six product questions that need an owner, not a refactor

> These came out of the `relocated` batch and none is a code problem — each is a decision:
>
> - #448 — should the review-exhaustion prompt consume reviewer spawn budget?
> - #450 — should Stage 1 reject an empty-string `run_dir`?
> - #452 — is fix A1 inside `runFinalReport` worth keeping?
> - #453 — should the dropped-seed fall-through still report "output missing"?
> - #455 — should `executionContractV3.test.mjs`'s "mode off never reads the sidecar" fixture be
>   strengthened from `{ garbage: true }` to unparseable JSON?
> - #461 — should `--object-result-path` be removed? It is parsed into `opts.objectResultPath`,
>   read by NOTHING in the repo, and absent from `reference/cli-flags.md`. It was preserved
>   deliberately because removing a CLI option is a contract change.
>
> Answer them as product decisions, then implement whatever falls out.

---

## Also still open

- **The 2 baselined cycles.**
- **BCIN-8194 Phases 5, 6, 7.**
- **Load beyond 3x is unmeasured.** The original report mentioned up to 16 simultaneous vitest
  processes. `MAX_ATTEMPTS` is only 2; raising it to 3 multiplies every budget by 1.5 (60+
  re-raises) and changes a helper shared with qa-plan-orchestrator — its own pass.
