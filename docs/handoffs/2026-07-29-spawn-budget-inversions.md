# Handoff — the residual 3x tail: measured, and mostly not what the last handoff thought

## What this closes

Every unbounded `spawnResilient` child in the verify scope is now **measured and bounded**, and
every budget inversion those bounds implied is fixed. But the headline is a correction:

**The tail was never mainly about unbounded spawns (the gate's limit #4). It was about spawns
reached through a HELPER (limit #1), which the previous handoff never named as the mechanism.**

The one failure that survived a nine-run proof was
`runStageRetry.test.mjs :: three real dispatches charge attempts 1,2,3` — a test whose spawns
all carry a perfectly good `timeout: 15000`, and which is therefore invisible to both the
previous session's hand audit and this one's first scan. It makes **7** of them inside a loop,
through two `describe`-scoped helpers: **7 x MAX_ATTEMPTS x 15000 = 210000ms against the
30000ms default budget.** A 7x inversion. It timed out at 30877ms.

## The measurements (all first-hand, none inherited)

`spawnResilient` was temporarily instrumented to record every child's duration and call site.

| | idle | under 3x load | amplification |
| --- | --- | --- | --- |
| slowest unbounded child (`seedIngestion` init) | 1.45s | **13.56s** | ~9x |
| `migrateProgressArtifact` | 0.95s | 13.20s | ~14x |
| all 417 loaded samples — p50 / p90 / p99 | — | 1.04s / 4.91s / 10.27s | — |
| samples above 15s | — | **0 of 417** | — |
| `cp -R` / `git` execs (`createStrategyTestRepoFixture`) | 3.6s total | 7.6s total | **~2x** |

Two things follow, and the second corrected a wrong assumption mid-task:

1. **No child is inherently slow.** The previous handoff's warning that "`findingsSync` ran 113s
   and `strategy-test-run` 68s under 2x load — those are genuinely slow, so their bounds must be
   generous" mis-attributes those numbers: they are whole-**file** wall times, not child
   durations. The slowest single child in either file is ~1.5s idle. Bounds did not need to be
   generous; they needed to be *correct*.
2. **`cp`/`git` amplify ~2x, node startups ~9-14x.** I initially sized the fixture hook budget
   assuming ~10x on its `cp -R`/`git` execs and would have set it 3-4x too high. Measuring
   moved it from a guessed 180000 to a derived 80000. Amplification is a property of *exec
   count*, not of wall time — consistent with the previous session's finding that a fork is
   nearly free while an exec costs ~0.25s.

**Bound chosen: 30000.** 2.2x the measured worst case (13.56s), 2.9x p99, and no sample of 417
came within 15s. Budgets are then `spawns x MAX_ATTEMPTS x 30000`, per the rule
`test-support/spawnResilient.mjs` states.

## What changed

### 1. All 53 unbounded `spawnResilient` sites bounded (17 files)

Every one had been timed first. The 19 unbounded `execFileSync` sites were **left alone on
purpose** — the probe never covered them, and a guessed bound is a new flake. They are `git`/
`grep`-class children that the load data suggests are cheap, but suggestion is not measurement.

### 2. Twenty budget inversions fixed, found by RUNTIME counting

Static analysis is not sufficient here and this is worth internalising: it cannot count a loop.
`runStageRetry:568` reads as 3 spawns in the source and executes 7.

So the count came from an instrumented full-suite run that recorded, per spawn, the stack frames
inside a `.test.mjs`. The outermost such frame lands in the `it()` body, which resolves helpers,
loops and hoisted options **by execution**. That found 16 real inversions in scope, including
**two the static pass had gotten wrong in this very change** (`findingsSync:493` reaches a
fourth spawn through a helper; `sessionGuardLaneCollision` was fine but for a different reason
than the static pass believed).

The technique has one trap, and it produced 5 false positives before being caught: an `it()`
inside a `for` loop generates N tests that all share one source line, so a naive tally merges
them. `mainGuardSymlink.test.mjs:138` looked like a 43-spawn test at 43x; it is 43 separate
one-spawn tests, each exactly at budget. **Check whether an `it()` is loop-generated before
believing a per-line tally.**

### 3. Hooks: a structural blind spot, not a fifth "limit"

`lib/spawnTimeoutBudget.mjs` documents four limits. There is a fifth that it does not mention,
because it sits outside the model entirely: **the gate reads `it()` bodies, so a `beforeEach` /
`beforeAll` is invisible to it.** Hooks have their own budget (`hookTimeout`, 30000).

Found and fixed:

- `bcin8194Compat.e2e.test.mjs` — a `beforeAll` issuing 4 spawns: **240000 against 30000**.
  Pre-existing, nothing to do with this change, and a plausible reason that file appeared in the
  previous session's tail list despite all its spawns already being bounded.
- `runStageKnowledgeSave.test.mjs` — the most expensive hook in the repo. It runs
  **13 children per TEST** (not per file): `createStrategyTestRepoFixture` issues 8 unbounded
  execs including `cp -R` of `bin` and `lib`, this file adds 4 more including `cp -R` of two
  `scripts` trees, then `git add .` + `git commit`. Budgeted at a measured 80000.
- Two `findingsSync` `beforeEach` hooks that bounding itself pushed into inversion.

## Numbers on the shipped tree

- `npx vitest run skills/qa-browser-test lib test-support` — **7,369 total, 0 failed** (the tree
  grew from 7,254 when `origin/main` moved to #493 mid-session).
- At **6x concurrency, 6 runs: 0 budget-timeout failures**, 21 total (all contention/other).
- `npm run ratchet:qbt` exits 0; the budget gate's own 29 tests pass; **93 bats tests pass**.
- 0 unbounded `spawnResilient` sites remain in scope; 19 `execFileSync` remain, deliberately.
- Runtime re-audit after the fixes: **0 genuine inversions**, 5 residual rows all confirmed by
  hand to be the loop-generated false positive above.

`origin/main` moved to **#493** during this session (8 commits, 15 new test files) and was merged
and re-verified. It moved twice in the previous session too. **Check it again before merging.**

## The proof — and why 3x was the wrong instrument

**3x concurrency no longer reproduces the tail on this machine.** The pre-change tree measured
**0, 0, 0** at 3 concurrent full-suite runs, identical to after; six more green 3x runs followed
on the merged tree. The previous handoff's 5,4,5,2,2,0 was real but measured on a busier host,
where failures tracked the load of *other* worktrees.

**6x concurrency does reproduce it** (6 simultaneous full-suite runs, 36 workers on 14 cores).
That made a real A/B possible: arms interleaved (`git stash` / `git stash pop`, alternating
which ran first) so CPU drift could not favour either, 12 runs per arm, classified by cause.

Normalised per 6 runs so the arms compare directly:

| arm | runs | total failed | **budget-timeout** | contention (`status:null`) | other |
| --- | --- | --- | --- | --- | --- |
| before | 12 (=59.5 / 6 runs) | 119 | **54 (=27)** | 45 | 20 |
| after | 12 (=41 / 6 runs) | 82 | **4 (=2)** | 53 | 25 |
| **after + the 4 gaps below** | **6** | **21** | **0** | 15 | 6 |

The middle column is the defect this work targets, and on the shipped tree it is **gone: 27 per
6 runs -> 0**, verified by a dedicated 6-run round at 6x after the final fixes. Total failures
fall from ~59.5 to 21 per 6 runs (~65%).

They fall by less than the budget column because contention dominates at 6x and **no budget
fixes a child that gets killed**. In the middle row contention nudged *up* (45 -> 53), which is
worth stating plainly and has a plausible mechanism: a test that used to die at its 30000 budget
now survives long enough to reach a child-kill instead. The failure moved, it did not multiply.

Under 3x the inversions are still provable without reproducing anything: a test making 7
children of 15000 each against a 30000 budget cannot survive its own worst case, on any host.

**Do not read a green load run as proof the class is gone — and do not assume your load level
is the right instrument.** Everything in the next section was found only because 6x was tried.

## Four gaps that only 6x exposed — three of them self-inflicted

1. **`it.each([...])(...)` was invisible to BOTH passes.** The transformer that added budgets
   matched plain `it(...)` calls; so did the runtime auditor. In an `it.each` spec the outer
   call's callee is itself a *CallExpression*, not an Identifier, so an `it`/`test` matcher skips
   it. Bounding the spawns in `markCheckCli.test.mjs` therefore moved three specs from
   "unbounded but passing" to `1 x MAX_ATTEMPTS x 30000 = 60000` against the 30000 default —
   a regression this change introduced, responsible for 4 of the 47 failures in the first 6x
   round. Note `lib/spawnTimeoutBudget.mjs` claims to handle this call form (its limit #3
   excludes only tagged-template tables), so it is worth confirming the gate really does.

2. **The async `spawn()` was never scanned at all.** The sweep's file filter matched
   `spawnSync|spawnResilient|execFileSync|execSync`, so `commitConcurrency.test.mjs` — named in
   the *previous* handoff's tail list — was never even opened. It is the only bare-`spawn()`
   call site in the tree, so the gap is contained, but it would have shipped silently.

3. **`sum == budget` passes the gate and is still wrong.** Every test in
   `runStageDispatchPreflight.test.mjs` makes one spawn: `1 x MAX_ATTEMPTS x 15000 = 30000`
   against the 30000 default. The gate's rule is `sum <= budget`, so this is compliant — while
   leaving the test **zero** budget for its own work, and `setup()` writes several fixture files
   before the spawn starts. Two of the four failed at 30006ms. The rule needs headroom, not just
   an inequality.

4. **The 8-exec fixture is called inside `it()` bodies too**, not only in hooks —
   `initEnvsSchema.test.mjs` does it twice. Its end-to-end test already carried a hand-set
   50000 and still failed at 44.5s, so someone had hit this before and patched one case.

## Remaining

- [ ] **The 19 unbounded `execFileSync` sites** (`repoFacts`, `stampProvenance`, `paths`,
      `source-hygiene`, `noBridgeSelector`, `testPathResolution`, `testFixtureIsolation`, the two
      ratchet gates) plus 6 `execFileP` sites in `strategy-test-run.test.mjs`. Measure before
      bounding — instrument `execFileSync` the way `spawnResilient` was instrumented here.
- [ ] **39 inversions OUTSIDE the verify scope**, found by the same runtime method and untouched:
      worst are `fix-script-failure/phase4.test.mjs` at **10x** (3 tests), `iteration-loop.test.mjs`
      at 3x, and 8 in `defects-analysis`. They belong to other suites' verification, but they are
      the same defect and they are real.
- [ ] **Teach the gate limits #1/#2 — and hooks.** This is the previous handoff's workstream #2,
      and this session is the argument for it: the gate was green the entire time all 16
      inversions existed. The runtime-frames technique used here is a *measurement* tool, not a
      gate; a gate needs the static resolution. Note it must also handle loop-generated `it()`s.
- [ ] **Load beyond 6x** — 6x is now measured (see the A/B table) and is the level at which this
      tree reproduces. The report that opened this work mentioned up to 16 simultaneous vitest
      processes, so there is headroom left. `MAX_ATTEMPTS` is still 2, and raising it to 3
      multiplies every budget by 1.5.
- [ ] **The contention residue at 6x** — 53 `status:null` failures per 12 runs remain, and no
      budget change can touch them: the child is killed, not slow. That is the `spawnResilient`
      retry cap and host saturation, a different lever from everything in this document.
- [ ] The 51 `deferred` ratchet paths, the 2 baselined cycles, the six product questions
      (#448, #450, #452, #453, #455, #461), BCIN-8194 Phases 5-7 — all untouched.

## How to re-run the measurement

The technique matters more than the numbers, because the numbers age. Temporarily add to
`test-support/spawnResilient.mjs`:

```js
const __probe = process.env.SPAWN_PROBE_DIR
const __frames = () => (new Error().stack ?? '').split('\n')
  .filter((l) => l.includes('.test.mjs:'))
  .map((l) => { const m = /([^()\s]+\.test\.mjs:\d+):\d+/.exec(l); return m ? m[1] : null })
  .filter(Boolean)
```

record `{ frames, ms, timeout }` per call, run the suite, then attribute each record to the
`it()` whose line range contains the **outermost** frame. Sum `timeout x MAX_ATTEMPTS` per test
and compare to the declared budget. **Revert the instrumentation before committing.**
