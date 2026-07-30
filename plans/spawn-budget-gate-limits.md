# Plan: teach the spawn-budget gate helpers, hooks, and headroom

Source: `docs/handoffs/2026-07-30-next-prompts.md` prompt 1 (the highest-value one).
Background: `docs/handoffs/2026-07-29-spawn-budget-inversions.md`.

## Context

`lib/spawnTimeoutBudget.mjs` (199 lines) enforces `sum(spawn timeout x attempts) <= test budget`
across every `.test.mjs` in the repo, from `lib/tests/spawn-timeout-budget.test.mjs:24`. It was
green the entire time 16 real budget inversions existed in its own verify scope, one of which was
caught timing out at 30877ms.

Verified first-hand before planning:

- **`it.each([...])(name, fn)` is silently unmatched.** `testBlocks` (`lib/spawnTimeoutBudget.mjs:104`)
  stops the block at the close of the *first* paren group, so the body is `it.each([1,2])` and the
  spawns in `fn` are never scanned. Proven: the curried form returns `[]` where the identical plain
  `it()` returns a finding. The module's KNOWN LIMITS #3 claims this form *is* handled — the
  documentation is wrong, which is worse than an admitted gap.
- **Loop bounds in the dominant real case are static.** `runStageRetry.test.mjs:568` is
  `for (let i = 0; i < 3; i++)` around two describe-scoped helpers that each spawn once, plus one
  spawn after the loop: 3x2+1 = 7. A resolvable literal bound gives the exact count, so "loops are
  uncheckable" is not forced on us.
- **Both hoisted-options sites are `const opts = { ... timeout: N }` inside the `it()` body**
  (`batch/dispatchBatch.test.mjs:845`, `runShDryRun.test.mjs:108`), not module-level. The first
  carries a comment saying the gate cannot check it.
- **The headroom rule costs 150 findings across 42 files** — measured by running the current
  (still under-counting) analysis with `total + 5000 <= budget`. **143 of the 150 are inside the
  `skills/qa-browser-test lib test-support` verify scope**; 7 are outside it.
- `lib/` is not under the qbt/qpo ratchet (`test-support/qpo-ratchet/scopes.mjs:14,33`), and no gate
  enforces module size there — CLAUDE.md's 200-line/50-line rules apply by convention only.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Loop policy | Resolve a **static** iteration count (`for (let i = 0; i < N; i++)`, `for (const x of [a,b,c])`, `[a,b].forEach`) and multiply; report **UNCHECKABLE** when the count is not resolvable | Always report loop-containing tests UNCHECKABLE (a) or count the body once (b) | Low — one function; (b) is explicitly the silent under-count that let all 16 through, so it is rejected outright |
| Headroom shape | Flat `SETUP_HEADROOM_MS = 5000`, i.e. `sum + 5000 <= budget`. Anchored on measurement: p90 loaded child duration is 4.91s, so a test gets one p90-child of slack for its own non-spawn work | A multiplier (`sum * 1.2 <= budget`) | Low as a rule; the 150 budget edits it implies are the real cost. A multiplier scales with spawn count, but setup cost does not — a 7-spawn test does not do 7x the fixture writing |
| Out-of-scope findings | **Enumerated exemption file** `test-support/spawnBudgetExemptions.json`, keyed by file path -> list of test names, with a stale-entry check so it self-cleans | Fix all 39+ out-of-scope inversions now | Medium. Prompt 2 reserves that work and requires *runtime measurement* per skill, because the honest fix for `fix-script-failure/phase4.test.mjs` at 10x may be lowering spawn timeouts, not declaring a 605000ms test budget |
| Cross-file helpers | **Not followed.** A helper imported from a non-test module (`testHelpers.mjs`'s `createStrategyTestRepoFixture`) stays invisible; documented as a limit | Resolve imports | Medium-high. **The original reason no longer holds and the decision survives it anyway.** It said following them "buys ~nothing today" because their execs were unbounded and unmodelled; since 2026-07-30 that helper bounds every exec at `SMALL_BINARY_TIMEOUT_MS`, so following it would now buy real arithmetic. It is still not followed because closing it means resolving specifiers, per-module constant scopes, recursion and cycles across `spawnBudget/structure.mjs` + `values.mjs`, and the residual miss is one bounded `cp` per fixture call |
| How to satisfy the headroom rule | **Raise test budgets** by the headroom, never lower spawn timeouts | Lower spawn timeouts to fit | Low, and raising a timeout cannot make a passing test fail, whereas lowering a spawn bound can |
| Module layout | Split into `lib/spawnBudget/{tokens,values,blocks,spawnCost,rule}.mjs` with `lib/spawnTimeoutBudget.mjs` kept as the facade (its two importers keep working unchanged) | Grow the single 199-line module | Low |

## Assumptions & open questions

- "go with the fix" = prompt 1, the one the handoff ranks first and labels "the highest-value one".
- The exemption file is a **temporary ratchet**, not an amnesty: prompt 2 burns it down.
- Assumed: raising ~150 declared test budgets by 5000ms is acceptable churn. It only affects
  failure-path wall time, never a passing run.
- Not blocking: whether `SETUP_HEADROOM_MS` should be 5000 or larger. 5000 has a measured anchor;
  if a test still fails at its budget under 6x load the number is one constant to change.

## Steps

1. **Fixtures first (red).** Extend `lib/tests/spawn-timeout-budget.unit.test.mjs` with failing
   fixtures for: curried `it.each([...])(...)`; a module-level helper; a `describe`-scoped helper;
   a helper calling a helper; a hoisted options object; `beforeEach`/`beforeAll` hooks against
   `hookTimeout`; a static loop; an unresolvable loop -> UNCHECKABLE; `for (…) { it(…) }` **not**
   treated as a loop-multiplied test (trap 2); bare async `spawn()`; `const X = 60000 // why`
   resolving instead of silently defaulting; and the headroom rule at `sum == budget`.
2. **Split the module** into `lib/spawnBudget/*` behind the existing facade. No behaviour change in
   this step; `npx vitest run lib/tests/spawn-timeout-budget` stays green.
3. **Implement (green)**, in this order so each fixture group turns green on its own commit-sized
   change: curried `it.each` -> hoisted options -> static-loop multiplier -> helper expansion
   (transitive, cycle-guarded, describe-scope chain) -> hooks -> trailing-comment consts ->
   headroom rule.
4. **Run the repo-wide gate and classify every finding.** Expect three buckets: real in-scope
   inversions the new analysis exposes, the 143 in-scope headroom bumps, and out-of-scope findings.
5. **Fix every in-scope finding** by raising the declared budget (bumping the per-file
   `*_BUDGET_MS` const where one exists, so one edit covers many tests).
6. **Write `test-support/spawnBudgetExemptions.json`** for out-of-scope findings only, each with the
   measured multiplier in a comment field, plus the stale-entry assertion in the gate.
7. **Correct the KNOWN LIMITS block** in the facade: delete the false #3 claim, record what is now
   handled, and name the surviving limits (cross-file helpers, tagged-template `it.each`, unbounded
   spawns).
8. Update `TODOS.md` and write the handoff.

## Verification

- `npx vitest run lib/tests/spawn-timeout-budget.unit.test.mjs` — every new fixture passes, and the
  two traps are pinned as *non*-findings.
- `npx vitest run skills/qa-browser-test lib test-support` — 0 failed. This is the regression test
  for the whole change: the gate runs inside it, so an unexempted finding anywhere fails the run.
- `npm run ratchet:qbt` — exits 0.
- A deliberate regression check: re-inject the `runStageRetry.test.mjs` 7-spawn inversion (drop its
  budget back to the default) and confirm the gate now **fails**, then revert. The previous gate was
  green on exactly that input, so this is the proof it learned something.
- `bash test-all.sh` bats suite still passes (93 tests).

## Out of scope

- The 39 out-of-scope inversions (prompt 2) — enumerated in the exemption file, not fixed.
- The 19 unbounded `execFileSync` sites (prompt 3) — the gate still does not model an *absent*
  timeout.
- The 6x contention residue (prompt 4), the `createStrategyTestRepoFixture` cost question (prompt 5),
  and the six product questions (prompt 6).
- Raising `MAX_ATTEMPTS`, or changing `maxWorkers`.
