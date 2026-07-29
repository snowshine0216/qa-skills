# Next-session prompts — copy one verbatim

Each prompt is self-contained: it assumes zero memory and names the files, the measurements,
and the traps. Ranked by value.

Background for all of them: `docs/handoffs/2026-07-29-spawn-budget-inversions.md`.
It supersedes the limit-#4 framing in `2026-07-29-next-prompts.md` prompt 1, which is now done.

---

## 1. Teach the gate limits #1, #2 — and hooks (the highest-value one)

> `lib/spawnTimeoutBudget.mjs` was GREEN the entire time 16 real budget inversions existed in
> its own verify scope, one of which was caught timing out at 30877ms in a nine-run load proof.
> Read `docs/handoffs/2026-07-29-spawn-budget-inversions.md` first.
>
> The gate documents four limits. Fix #1 and #2, and add the fifth it does NOT document:
>   #1 — spawns reached through a HELPER are not credited. This is the DOMINANT one: helpers
>        may be module-level OR `describe`-scoped, and the miss is not marginal —
>        `runStageRetry.test.mjs` reaches 7 spawns through two describe-scoped helpers.
>   #2 — a hoisted options object (`spawnResilient(cmd, args, opts)`) is not followed.
>   NEW — a HOOK (`beforeEach`/`beforeAll`) is invisible: the gate models `it()` bodies only.
>        Hooks have their own budget (vitest.config.mjs `hookTimeout`, 30000). Two real hook
>        inversions were found this way, one of them 240000-against-30000 and pre-existing.
>
> ALSO FIX THE RULE ITSELF. The gate asserts `sum(spawn budgets) <= test budget`. That
> inequality is too weak: every test in `runStageDispatchPreflight.test.mjs` makes one spawn at
> `1 x MAX_ATTEMPTS x 15000 = 30000` against the 30000 default, which SATISFIES the rule and
> still leaves the test zero budget for its own setup. Two of the four failed at 30006ms under
> 6x load. Require headroom (a margin, or a multiplier), not just `<=`.
>
> TRAP THAT COST A FULL WRONG PASS: static analysis CANNOT COUNT A LOOP.
> `runStageRetry.test.mjs:568` reads as 3 spawns and executes 7. Decide deliberately what the
> gate does about loops — the honest options are (a) report a loop-containing test as
> UNCHECKABLE rather than under-counting it, or (b) count the loop body once and say so. Do
> NOT silently under-count; that is the failure mode that let all 16 through.
>
> SECOND TRAP: an `it()` inside a `for` loop generates N tests that all share ONE source line.
> A per-line tally merges them and invents inversions that are not real —
> `mainGuardSymlink.test.mjs:138` looks like a 43-spawn test at 43x and is actually 43
> one-spawn tests, each exactly at budget. This produced 5 false positives before it was caught.
>
> THIRD TRAP — verify the gate really handles `it.each([...])(name, fn)`. Its limit #3 claims
> only tagged-template tables are unmatched, but in that call form the outer call's callee is
> itself a CallExpression, not an Identifier, and BOTH passes written in the previous session
> skipped it. That blind spot let a self-inflicted 60000-against-30000 inversion into
> `markCheckCli.test.mjs` and it was caught only by a 6x load run. Write the fixture first.
>
> FOURTH — the spawn family must include the ASYNC `spawn()`. The previous sweep's file filter
> was `spawnSync|spawnResilient|execFileSync|execSync`, so `commitConcurrency.test.mjs` was
> never opened. It is the only bare-`spawn()` site today, which is exactly why a gate should
> cover it rather than a grep.
>
> `numericConstants()` anchors on `\s*$`, so `const X = 60000 // why` is UNRESOLVABLE and the
> gate silently falls back to the 30000 default. Comments go ABOVE the declaration.
>
> TDD. Extend `lib/tests/spawn-timeout-budget.unit.test.mjs` (fixtures) first, then
> `lib/tests/spawn-timeout-budget.test.mjs` (scans the real tree). Keep modules under 200 lines
> and functions under 50 — COMMENTS COUNT. Check `test-support/qbt-ratchet/baseline.json`
> before adding to any existing module.
>
> VERIFY: `npx vitest run skills/qa-browser-test lib test-support` and `npm run ratchet:qbt`
> both clean. The gate must find ZERO inversions in scope on the current tree — that is the
> regression test for this work, because the tree is now actually correct.

---

## 2. The 39 inversions outside the verify scope

> The runtime-measurement method in `docs/handoffs/2026-07-29-spawn-budget-inversions.md` found
> 55 budget inversions repo-wide. 16 were in the `skills/qa-browser-test lib test-support`
> verify scope and are FIXED. **39 are not, and are untouched.** They are the same defect:
> `sum(spawns x MAX_ATTEMPTS x timeout)` exceeding the test's own vitest budget, so the test
> cannot survive its own worst case at any load.
>
> Worst first:
>   skills/fix-script-failure/scripts/test/phase4.test.mjs — 3 tests at 10x, 9x (10 spawns
>     against a 30000 default)
>   skills/fix-script-failure/scripts/test/iteration-loop.test.mjs — 3x and 2x
>   skills/qa-plan-orchestrator/scripts/test/trace/llmTrace.test.mjs — 4x
>   skills/qa-plan-orchestrator/scripts/test/cost/costTrackerHook.smoke.test.mjs — 3.5x
>   skills/defects-analysis/scripts/test/{phase1,phase2,phase4,phase_gap_bundle}.test.mjs — 8 at 2x
>   plus qa-summary, strategy-knowledge, strategy-object-inventory
>
> MEASURE, do not trust the static count — it under-counts loops (see prompt 1's trap). Rebuild
> the runtime probe from the recipe at the bottom of the handoff, run the suite for the skill
> you are fixing, and set each budget from the OBSERVED spawn count. Revert the instrumentation
> before committing.
>
> Each skill has its own verification; `npx vitest run skills/<name>` is the floor. NOTE: three
> tests already fail on a clean tree in `qa-plan-orchestrator` / `qa-plan-gap-miner` and are
> unrelated to this — confirm against `git stash` before blaming your change.

---

## 3. Measure and bound the 19 remaining unbounded `execFileSync` sites

> These were deliberately left unbounded because the probe used in
> `docs/handoffs/2026-07-29-spawn-budget-inversions.md` instrumented `spawnResilient` only, and
> a guessed bound is a new flake. They are all `git`/`grep`-class children:
>   lib/run-trace/tests/{repoFacts (5), stampProvenance (5), paths (1)}.test.mjs
>   lib/tests/{source-hygiene (2), spawn-timeout-budget (2), noBridgeSelector (1)}.test.mjs
>   test-support/tests/{testPathResolution (2), testFixtureIsolation (1)}.test.mjs
>   plus 6 `execFileP` (promisified execFile) calls in lib/strategy-test/tests/strategy-test-run.test.mjs
>
> Instrument `execFileSync` the way `spawnResilient` was instrumented (recipe at the bottom of
> the handoff), run idle AND under 3 concurrent full-suite runs, then bound from the measurement.
>
> USEFUL PRIOR: `cp`/`git` execs amplify only ~2x under 3x load (max 1.4s per exec measured),
> whereas node startups amplify 9-14x. So these bounds should come out MUCH tighter than the
> 30000 used for node children — do not copy that number across without measuring.
>
> `lib/run-trace/tests/{paths,repoFacts,stampProvenance}.test.mjs` put 5-6 of these in a single
> HOOK, whose budget is `hookTimeout` (30000) and which no gate checks. Budget the hooks too.

---

## 4. The contention residue at 6x — the part no budget can fix

> Read the A/B table in `docs/handoffs/2026-07-29-spawn-budget-inversions.md` first. At 6x
> concurrency (6 simultaneous full-suite runs, 36 workers on 14 cores) the ARITHMETIC failures
> are essentially gone — 54 -> 4 across 12 runs per arm. What remains is **53 `status:null`
> failures per 12 runs**, i.e. the child was KILLED, not slow. No timeout and no budget can
> touch that class; they are a different lever entirely.
>
> Note the direction of travel honestly: contention went slightly UP (45 -> 53) as budgets went
> up, with a plausible mechanism — a test that used to die at its 30000 budget now survives long
> enough to reach a child-kill instead. The failure moved rather than multiplied. Confirm or
> refute that before treating it as a regression.
>
> The levers worth evaluating, none a drive-by:
>   - `MAX_ATTEMPTS` in `test-support/spawnResilient.mjs` is 2. Raising it to 3 multiplies EVERY
>     declared budget by 1.5 (60+ re-raises) and changes a helper shared with qa-plan-orchestrator.
>   - `maxWorkers: 6` in `vitest.config.mjs` against 14 cores means 3 concurrent runs already
>     oversubscribe the host; 6 runs is 36 workers. Whether the repo should cap this adaptively
>     is a real question.
>   - 3x NO LONGER reproduces anything here (0,0,0 both arms), so use 6x. The report that opened
>     this work mentioned up to 16 simultaneous vitest processes — still unexplored.
>
> Method: interleave the arms (`git stash` / `git stash pop`, alternating which runs first) so
> CPU drift cannot favour one, and classify by CAUSE (`expected null to be +0` = contention,
> vitest timeout = arithmetic) as well as by failing-test identity. Counting failures alone
> hides which of the two you actually moved.

---

## 5. `createStrategyTestRepoFixture` runs 13 children per TEST

> `skills/qa-browser-test/scripts/test/testHelpers.mjs`'s `createStrategyTestRepoFixture` issues
> 8 unbounded execs — `git init`, 3x `git config`, `cp -R` of `bin` AND `lib` (2.2MB), `git add .`,
> `git commit` — and it is called from a `beforeEach`, so it runs once PER TEST, not per file.
> `runStageKnowledgeSave.test.mjs` adds 4 more (`cp -R` of two `scripts` trees totalling 6.7MB,
> `git add`, `git commit`) plus a CLI spawn: 13 children per test.
>
> Measured at 3.6s idle / 7.6s max under 3 concurrent full-suite runs, so it is not currently
> breaking anything and its hook is now budgeted at a measured 80000. This is a COST and design
> question, not a correctness one: 5 test files use the fixture
> (runStageInitStrategyTest, runStageKnowledgeSave, runStageRetrySkipped, initEnvsSchema x2).
>
> Worth asking whether `beforeAll` + per-test temp dirs, or a cached fixture template copied with
> `cp -Rc` / APFS clone, gets the same isolation for a fraction of the cost. Do not change test
> semantics to make it faster without proving isolation still holds.

---

## 6. The six product questions that need an owner, not a refactor

> Unchanged from `2026-07-29-next-prompts.md` — none has been touched:
>
> - #448 — should the review-exhaustion prompt consume reviewer spawn budget?
> - #450 — should Stage 1 reject an empty-string `run_dir`?
> - #452 — is fix A1 inside `runFinalReport` worth keeping?
> - #453 — should the dropped-seed fall-through still report "output missing"?
> - #455 — should `executionContractV3.test.mjs`'s "mode off never reads the sidecar" fixture be
>   strengthened from `{ garbage: true }` to unparseable JSON?
> - #461 — should `--object-result-path` be removed? Parsed into `opts.objectResultPath`, read by
>   NOTHING, absent from `reference/cli-flags.md`. Preserved deliberately because removing a CLI
>   option is a contract change.

---

## Also still open

- **The 51 `deferred` ratchet paths** (frozen; largest `progressApprovalStage.mjs` 730,
  `progressStore.mjs` 629, `dispatchBatch.mjs` 603; `reconcileFromDisk` 195 the largest function).
  Method: `docs/handoffs/2026-07-29-relocated-batch-complete.md`.
- **The 2 baselined cycles.**
- **BCIN-8194 Phases 5, 6, 7.**
- **Three pre-existing failures on a clean tree** in `qa-plan-orchestrator` /
  `qa-plan-gap-miner` (`run.help`, `runPhase2_5`, `featureKeyedBacklink`) — outside the
  qa-browser-test verify scope, never diagnosed.
