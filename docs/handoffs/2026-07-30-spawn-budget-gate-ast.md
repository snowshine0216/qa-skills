# Handoff — the gate can see now; what it still cannot

PR: https://github.com/xuyin_mstr/qa-skills/pull/500 (branch `claude/qbt-ratchet-next`)
Closes prompt 1 of `docs/handoffs/2026-07-30-next-prompts.md`.

## The one number that matters

On identical source — `runStageRetry`'s `SEVEN_SPAWN` test with its budget dropped back to the
default — the **old** gate reported **0 findings** and the new one reports
`7 spawn(s) totalling 210000ms against a 30000ms test budget`. Seven is what the instrumented
runtime probe measured last session; the gate now derives it statically, through two
`describe`-scoped helpers inside a literal-bound loop. That A/B is the regression test for this
whole change, and it is worth re-running by hand before trusting any future edit to
`lib/spawnBudget/*`.

## What actually changed, and one correction to the prior framing

Rebuilt on acorn's **parser** (`lib/spawnBudget/{ast,values,structure,loops,spawnCost,rule,parens}.mjs`)
rather than its tokenizer. That was not a style preference: a token stream cannot distinguish a
helper *definition* from a helper *call*, cannot tell which `describe` a helper belongs to, and
stopped an `it.each([...])(...)` block at the close of the **table**. Every one of the prompt's
five asks fell out of having a tree, and three regex hazards the old module carried (parens in
strings, `it(` inside a template literal, comment text that reads like code) stopped existing.

**Correction worth carrying forward:** the prompt said to "decide deliberately what the gate does
about loops — the honest options are (a) UNCHECKABLE or (b) count the body once and say so." Both
were wrong for the dominant case. `runStageRetry:568` is `for (let i = 0; i < 3; i++)` — a
**static** bound, so the gate resolves the exact trip count and neither option was needed.
Uncheckable is the fallback for `while`, `for-in`, and a non-literal `for-of`, never the default.

## The rule

`sum <= budget` accepted `sum == budget`. Now `sum + SETUP_HEADROOM_MS (5000) <= budget`. Flat,
not a multiplier, because setup cost does not scale with spawn count — a 7-spawn test does not
write 7x the fixture files. 5000 is the measured p90 child duration under 3x load (4.91s).

**The cost was 325 in-scope findings and 44 out-of-scope, every one of them budgeted at exactly
the sum.** 150 were absorbed systemically by raising `testTimeout` 30000 -> 35000 in all three
vitest configs — 35000 *is* one standard spawn (`MAX_ATTEMPTS x 15000`) plus the headroom. That
was the decisive call: without it, every future one-spawn test would need a hand-declared budget
forever. The rest went by raising 39 named consts and 62 inline literals, mechanically, from the
gate's own arithmetic. **No spawn timeout was lowered** — raising a test budget cannot make a
passing test fail; lowering a child's bound can.

## Two defects the gate found without being asked

1. `objectsManifestEmitter.test.mjs` had a duplicate mid-file `import { mkdirSync }`.
   `node --check` calls it a **SyntaxError**; only esbuild's tolerance let the suite run. A gate
   that reports a parse failure loudly instead of returning "no offenders" is why this surfaced.
2. Nothing pinned `DEFAULT_TEST_TIMEOUT_MS` to the `vitest.config.js` value it mirrors. Moving
   the config would have silently miscalculated every undeclared budget in the repo, in whichever
   direction it moved. Now asserted against all three configs — the same reasoning that made
   `MAX_ATTEMPTS` an import rather than a copy.

## Deliberately NOT fixed

**Nine pre-existing over-budget inversions** in `qa-plan-orchestrator`, enumerated in
`test-support/spawnBudgetExemptions.json`. Each was already over budget under the OLD
`sum <= budget` rule — the old gate missed them only because every one reaches its children
through a helper. They need a runtime spawn count per skill before a number can be set: the
honest fix for the 3x `costTrackerHook.smoke` test may be lowering its spawn timeouts, not
declaring a 110000ms budget. **The gate fails on a STALE exemption**, so that file cannot rot or
quietly widen — rename a test or fix its arithmetic and the gate tells you to delete the entry.

## The prompt-2 list is smaller than it looked, and here is why

Prompt 2 lists 39 out-of-scope inversions from the runtime probe. The static gate finds **nine**.
That is not a regression in either measurement — the probe assumed a 30000 bound on spawns that
declare **no timeout at all**, and an unbounded spawn is `UNBOUNDED-SPAWN`, which this gate does
not model. `fix-script-failure/phase4.test.mjs` contains exactly one occurrence of the string
`timeout` in the whole file. So **prompt 2 is mostly blocked behind prompt 3**: bound those sites
first, and the inversions become visible to the gate instead of needing a probe re-run.

## Limits now carry NAMES

`IMPORTED-HELPER`, `TAGGED-TEMPLATE-EACH`, `UNBOUNDED-SPAWN`, `ARRAY-METHOD-ITERATION`,
`HELPER-RECURSION`, `CONSTANT-SCOPE`. The old list was numbered; three numbers became obsolete and
every `limit #1` / `limit #4` citation in the repo had to be hand-corrected. Worse, those
citations had gone **stale in the dangerous direction** — comments in 26 files asserted the gate
could not see things it now sees ("the gate cannot check this test and silently reads it as
unbudgeted"), which is exactly the comment rot that lets a defect class hide. All corrected.
Use the names in new comments.

## Numbers on the shipped tree

- `npx vitest run skills/qa-browser-test lib test-support` — **7434 passed, 0 failed**
- `npm run ratchet:qbt` — **exit 0**
- gate: **zero unexempted findings** across 1262 test files, and byte-identical across two runs
- 71 gate tests (65 unit fixtures; every trap the prompt named has one, including the two that
  must NOT fire: a loop-GENERATED `it()` is not loop-multiplied, and a helper defined inside the
  body that calls it is not double-counted)
- `qa-plan-orchestrator` + `qa-plan-gap-miner` — 5341 passed, 9 failed, **all nine reproduced on a
  clean tree at HEAD under the same command**. Do not skip the matched A/B here: a NARROW run
  passes seven of them on both trees, so a small-scope comparison would have blamed this change.
  They are `SPAWN_TIMEOUT_MS`-elapsed failures under 536-file load — prompt 4's contention class.
- 93 bats; isolation gate green

`origin/main` moved to **#498** mid-session (it also moved in each of the two previous sessions —
**check it again before merging**). That merge brought `1bac84a7 chore(ratchet): reconcile the qbt
baseline`, which independently fixed a ratchet drift this session had found red at HEAD: PR #491
grew `reconciler.mjs` (406->411) and `progressReconciler.mjs` (243->246) past their baselines
without updating them, so `ratchet:qbt` had been exiting 1 on main since that merge.

## Remaining, unchanged

- [ ] **Prompt 3 — the 19 unbounded `execFileSync` sites** plus 6 `execFileP`. Now the highest
      leverage item, because it also unblocks most of prompt 2 (see above).
- [ ] **Prompt 2 — the nine exempted inversions.** Needs measurement, not a static bump.
- [ ] **Prompt 4 — contention at 6x.** The `qa-plan-gap-miner` cluster above is a live, cheap
      reproduction of it: seven tests that pass narrow and fail under a 536-file run, all failing
      on the child's own bound rather than the test budget.
- [ ] **Prompt 5** (`createStrategyTestRepoFixture`, 13 children per test), **prompt 6** (the six
      product questions #448/#450/#452/#453/#455/#461).
- [ ] The 51 `deferred` ratchet paths, the 2 baselined cycles, BCIN-8194 Phases 5-7.
- [ ] **Two pre-existing hard failures** on a clean tree: `runPhase2_5` "(a) matching digest" and
      `featureKeyedBacklink` "links to [[capability-matrix-advanced-sort]]". Never diagnosed. The
      third one the earlier handoff named (`run.help`) is load-sensitive, not a hard failure.
