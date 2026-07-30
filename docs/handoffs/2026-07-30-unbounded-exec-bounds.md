# Handoff — the unbounded exec sites, measured and bounded (prompt 3)

Closes prompt 3 of `docs/handoffs/2026-07-30-next-prompts.md`. Builds on
`docs/handoffs/2026-07-30-spawn-budget-gate-ast.md` (PR #500).

## The measurement, which is the whole point

An instrumented probe timed **every** `execFileSync` and `execFile` child in
`lib/` + `test-support/`, at three load levels. 385 idle samples, 389 at 3x, 384 at 6x.

| child class | idle max | 3x max | **6x max** | 6x p99 | amplification |
| --- | --- | --- | --- | --- | --- |
| `git` (382 samples) | 901ms | 1184ms | **1494ms** | 1266ms | **~2x** |
| node startup (1 site, 2 samples) | 720ms | 540ms | **9634ms** | — | **13.4x** |

**Two bounds, because one number provably does not fit both.** This is the prompt's
prior confirmed by first-hand measurement on this tree, and it is the single most
load-bearing fact here:

- **`git` children -> 4000ms.** 2.7x the 6x worst case, 3.2x p99. Catches a *wedged*
  git, never a merely slow one.
- **The node child -> 30000ms.** 3.1x its measured 9634ms. Same number the repo
  already uses for node children measured at 13.6s — but now *derived* rather than
  copied. Copying 30000 onto the git sites would have been 20x their worst case;
  copying 4000 onto the node site would have failed at 9.6s under load.

The node site is `test-support/tests/testPathResolution.test.mjs:41`, a
`process.execPath --input-type=module -e` startup. It is the ONLY non-git child in
scope, and it has only two samples — the 13.4x is a real observation, not a stable
distribution. Treat 30000 as the conservative reading of a thin sample.

## What changed

**52 sites bounded, 0 unbounded exec calls left in `lib/` or `test-support/`:**

- 19 `execFileSync` — `run-trace/{repoFacts 5, stampProvenance 5, paths 1}`,
  `lib/tests/{source-hygiene 2, spawn-timeout-budget 2, noBridgeSelector 1}`,
  `test-support/tests/{testPathResolution 2, testFixtureIsolation 1}`
- **33** `execFileP`, not the 6 the prompt named. `promisify(execFile)` +
  `initRepoFixture` is a five-file pattern in `lib/strategy-test/tests/`
  (`gitStaging` 8, `sessionRunner` 7, `findingsSync` 6, `sessionRunnerAggFail` 6,
  `strategy-test-run` 6). Bounding one of five would have left the identical defect
  in four siblings in the same directory. Scope widened deliberately.

**The bound is declared per file, not imported.** That is forced: the gate resolves
constants only within the file it reads, so an imported bound reads as unresolvable
and takes the whole file out of coverage. Worth fixing one day; it is the
`IMPORTED-HELPER` limit wearing a different hat.

## Two gate changes this forced

1. **`execFileP` was invisible to the gate.** `const execFileP = promisify(execFile)`
   starts a child under a name the spawn-family table never knew, so bounding those
   33 calls would have bought real protection and **no checkable arithmetic** — the
   next edit re-inverts them silently, which is exactly the failure mode the gate
   exists to stop. The gate now resolves `promisify(execFile)` / `util.promisify(exec)`
   aliases.
2. **A local declaration now shadows a family name.**
   `run-reporting/finalReportDispatch.test.mjs` declares
   `const spawn = (stage) => ({ kind: 'spawn', stage })` — a pure event factory. The
   family table would have read that as `child_process.spawn`. It never produced a
   finding only because the factory takes no `timeout`; one added option would have
   invented one. JS scoping already says the local wins, and the gate now agrees.

## Four budgets the bounds newly inverted

Exactly what the prompt predicted. Every one was raised to `sum + SETUP_HEADROOM_MS`;
**no measured bound was lowered to make a budget fit.**

- `findingsSync` two `beforeEach` hooks: 65000 -> **89000** (1 CLI spawn x 2 attempts
  x 30000 + 6 git x 4000 + 5000)
- `findingsSync` "applied_files in the JSON payload": 245000 -> **269000** (10 children)
- `testPathResolution` "resolves identical roots...": default -> **65000** (2 node children)

Two const NAMES became lies and were renamed, because a name that undercounts is how
the next reader gets misled:
`ONE_SPAWN_HOOK_BUDGET_MS` -> `SEVEN_CHILD_HOOK_BUDGET_MS`,
`FOUR_SPAWN_BUDGET_MS` -> `TEN_CHILD_BUDGET_MS`. Both counted only the CLI spawns,
because the git children had no declared bound to count.

## A correction to the previous handoff

`docs/handoffs/2026-07-30-spawn-budget-gate-ast.md` said bounding these sites would
"unblock most of prompt 2". **That was wrong in scope.** Prompt 3's site list is
entirely inside `lib/` and `test-support/`; prompt 2's 39 inversions live in
`skills/` files that share none of it. Finishing prompt 3 does not move prompt 2.

**What actually gates prompt 2: the 256 unbounded exec calls still under `skills/`
and `bin/`.** Worst offenders: `fix-script-failure/phase4.test.mjs` (24 — the 10x
inversion prompt 2 names), `bin/qa-skills.test.mjs` (22),
`defects-analysis/phase1.test.mjs` (17), `qa-plan-orchestrator/refine.runSmoke` (10).
Prompt 2's numbers came from assuming a 30000ms bound on children that declare none,
so the static gate cannot see them until they carry one. Bound those, per skill,
using the method below — and note the 4000/30000 split will matter there far more
than it did here, because most of those children are `bash` and `node`, not `git`.

## How to re-run the measurement

The technique outlives the numbers. `child_process` has no shared wrapper for the
exec family, so instrument it from a vitest setupFile — patching the CJS export IS
visible to `import { execFileSync } from 'node:child_process'` (verified, not assumed).

Two traps that each cost a wrong measurement:

1. **`execFile` ships a `util.promisify.custom` implementation.** Copying the symbols
   onto your wrapper makes `promisify(execFile)` return the ORIGINAL, and you capture
   **zero** async samples while everything looks fine. Wrap the custom implementation
   itself and return its own promise object, so `{ stdout, stderr }` and `.child` both
   survive.
2. **Capture stack frames at CALL time, not at completion.** For the async form the
   stack has unwound into a microtask by then and no `.test.mjs` frame remains — which
   silently dropped all 297 execFileP samples out of the attribution on the first pass.

Then: idle run, 3x run, 6x run (5 background full suites + the instrumented target
suite). **6x is the instrument that matters** — the node child looked *cheaper* than
idle at 3x (540ms) and blew out to 9634ms only at 6x. A 3x-only measurement would have
bounded it at ~2000 and shipped a guaranteed flake.

Revert the instrumentation before committing.

## Numbers on the shipped tree

- `npx vitest run skills/qa-browser-test lib test-support` — **7440 passed, 0 failed**
- `npm run ratchet:qbt` — **exit 0**
- gate: **0 findings in the verify scope**; the 9 pre-existing exempted
  `qa-plan-orchestrator` inversions are unchanged
- 77 gate tests (9 new fixtures: 4 for the promisified alias, 2 for local shadowing)
- 93 bats; isolation gate green
- `qa-plan-gap-miner` narrow run: **1** failure, down from the 2-failure baseline.
  **Run it with nothing else running** — with bats and the isolation gate immediately
  before it showed 4, and the extras are the load-sensitive gap-miner cluster
  (prompt 4's contention class), not a regression. That trap caught me once here.

`origin/main` moved to **#503** mid-session, the third session in a row it has moved;
merged and re-verified (it brought 15 changed test files, 10 of them new in
`lib/run-trace/tests/` — the gate stayed at 0 findings in scope and none of them
arrived unbounded). **Check it again before merging.**

Two things that merge settled, both previously listed as open:

- **The two pre-existing hard failures are FIXED upstream** by `8b6cfffa test(qa-plan-orchestrator):
  fix two tests that merged RED, neither of which was a product bug` — `runPhase2_5`
  "(a) matching digest" and `featureKeyedBacklink` "links to
  [[capability-matrix-advanced-sort]]". Nothing left to diagnose there.
- **`run.help` "zero args exits 1 with stderr error" is the one real residue**, and it
  is characterized now rather than guessed: it passes **3/3 in isolation** and fails at
  **10006ms** under load, i.e. `bash run.sh` with no arguments occasionally exceeds the
  **10000ms bound the spawn itself declares**. That is a too-tight bound in a `skills/`
  file, not contention alone — and it is a live example of why the 256 remaining sites
  need measuring rather than a number picked by eye.

## Remaining

- [ ] **Prompt 2, now correctly scoped:** bound the 256 `skills/`+`bin/` exec sites,
      then re-read the gate. That is the real prerequisite.
- [ ] **Prompt 4 — contention at 6x.** The gap-miner cluster is a cheap reproduction.
- [ ] **Prompt 5** (`createStrategyTestRepoFixture`, 13 children per test), **prompt 6**
      (#448, #450, #452, #453, #455, #461).
- [ ] Let the gate resolve an IMPORTED numeric const, so a measured bound can live in
      one shared module instead of being restated per file.
- [ ] The 51 `deferred` ratchet paths, the 2 baselined cycles, BCIN-8194 Phases 5-7.
- [ ] **`skills/qa-plan-gap-miner/scripts/test/run.help.test.mjs`'s 10000ms spawn bound**
      is too tight for `run.sh` with no arguments under load. Measure it and raise it;
      it is the smallest instance of the 256-site problem.
