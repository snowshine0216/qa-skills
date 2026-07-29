# Handoff — the load-sensitive `spawnSync` failures, diagnosed and fixed

## What this closes

The five contended `(bash)` suites are **green across nine full-suite runs at a load level
that previously broke them**. The `relocated` batch stays empty; `deferred` stays frozen at 51.

The headline is that **the timeout was never the lever, and the five files were never the
population.**

## The diagnosis (measure first — the obvious lever was the wrong one)

Two concurrent full-suite runs reproduced *nothing* (0 failures, twice). Three did. At 3x,
sampling from a plain shell — not from inside vitest — gave the answer:

| what | under 3x load | idle | amplification |
| --- | --- | --- | --- |
| bare `bash -c exit` | **0.25s** | ~0.005s | **50x** |
| `git rev-parse` alone | 0.20s | 0.01s | 20x |
| EIGHT `$(cd X && pwd)` subshells | 0.26s | — | ~= one bash |
| `source lib/common.sh` | 1.05s | 0.03s | 35x |
| `run.sh ensure-lanes-authed` (usage error) | **1.46s** | 0.05s | **29x** |
| `node runStage.mjs` (usage error) | **0.33s** | 0.22s | **1.5x** |

Read together those rows say something non-obvious: **a subshell FORK is nearly free, while
every EXEC of an external binary costs ~0.25s.** Eight forks cost the same as one bash; but
`source common.sh` — three execs — cost four times a bare bash.

`run.sh`'s prologue exec'd **four** externals (`dirname` x3 + `git`) to do string surgery bash
does natively. So a usage error that costs 50ms idle cost ~1.5s loaded, while the node CLI —
which execs **one** process and does strictly more work — barely moved.

That is the whole mechanism. It also explains why the failures tracked the load of OTHER
worktrees rather than anything in this repo, and why `spawnSync` returned `status: null` with
EMPTY stderr — the shape that reads as "the error message vanished".

## What changed

### 1. Cut the exec count in the bash entrypoint (root cause)

`run.sh`, `lib/common.sh`, and `lib/run-trace/mainRoot.sh` replace `$(dirname X)` with
`${X%/*}`, guarded for the two shapes where they differ (no slash -> `.`, root child -> `/`).
Usage-error path: **4 external execs -> 1**.

Interleaved A/B (alternating old/new so CPU drift cannot favour an arm), old tree materialised
from `git show HEAD:` into a scratch git repo outside the worktree, under 3 concurrent runs:

| | median | max |
| --- | --- | --- |
| OLD (4 execs) | 1.38s | **2.30s** |
| NEW (1 exec) | **0.72s** | **0.82s** |

Half the median, and the worst case improved 2.8x. The **tail** is what blows a fixed timeout,
and the tail is what improved most (old max/median 1.67, new 1.14).

`git` stays: it resolves the MAIN worktree root, which is a correctness rule with a history of
biting twice, pinned by `tests/run_trace_main_root.sh`. Making it lazy would have meant
changing what that test asserts — deliberately not done.

### 2. Adopt this repo's own answer, repo-wide (the real scope)

`test-support/spawnResilient.mjs` already existed. It was built for **exactly this defect**
(#374), qa-plan-orchestrator adopted it — and **not one qa-browser-test file ever did.**

62 test files moved from raw `spawnSync` to `spawnResilient`. It retries **only** when the
child produced no exit status, so a child that ran and exited non-zero is never retried into a
pass. Budgets resized to `spawns x MAX_ATTEMPTS x timeout`; `lib/spawnTimeoutBudget.mjs`
enforces that and named 17 inversions, which were fixed using the gate's own output as the spec.

New guard: `tests/bash/run-sh-usage-exec-budget.bats` — third in the family after the two
no-nvm guards, and like them it asserts on the **execution trace, not the clock**, because a
timing assertion on a shared host is the very flake it exists to prevent.

## Findings worth carrying forward

### 1. The five files were a SAMPLE, not the population

At 3x load the **pre-change** tree failed in **24 distinct files**, and **26 of ~30 failures
carried the identical `expected null to be +0`** signature — plus `expected '' to match /.../`,
the same thing seen through an empty-stderr assertion. One defect class, repo-wide.

Fixing only the five named files would have satisfied the letter of the request and left the
stated goal ("every probe round on this repo is unreliable by default") unmet. The five were
simply the files whose hard `spawnSync` timeouts sat closest to per-call cost.

### 2. The budget gate has two blind spots, and both were live

`lib/spawnTimeoutBudget.mjs` documents its limits honestly. Two of them matter here:

- **Limit #1 — helper-mediated spawns.** A test calling a module-level helper that spawns is
  not credited. `migrateObjectsArtifact.test.mjs`'s idempotency test ran 2 spawns against a
  default 30000 budget and the gate said nothing.
- **Limit #2 — hoisted options.** `spawnResilient(cmd, args, opts)` is not followed.
  `dispatchBatch.test.mjs`'s `.env` test hid two 15000 spawns behind a hoisted `opts`.

A per-call hand audit (in the scratchpad, rebuildable from this doc) found **68** cases the
gate could not see. Both are false NEGATIVES by design — but "the gate is green" is not the
same as "the budgets hold".

Also load-bearing and easy to miss: `numericConstants()` anchors on `\s*$`, so
`const X = 60000 // why` is **unresolvable** and the gate silently falls back to the 30000
default. Comments go ABOVE the declaration. This cost one wrong round.

### 3. Retrying a side-effecting CLI is not free

`spawnResilient` re-runs the child when attempt 1 produced no status. The batch verbs are
documented idempotent, so this is safe there — but a SIGTERM'd child can leave partial state,
and 3 of the 36 residual failures were `expected 1 to be +0`: a child that genuinely **ran and
exited non-zero**, which is what a retry-over-partial-state looks like. Worth watching.

### 4. The last consistent failure was a REAL inversion, not contention

After the repo-wide conversion one test still failed — but now in **5 of 6 runs**, which is a
diagnosable signal rather than noise. `npmPrefixIsolation.test.mjs` makes five spawns that
must **deliberately source nvm** to be non-vacuous, and sourcing nvm measures **4.2s / 5.4s /
8.2s on an IDLE host**. Five of those against the 30000ms default is an inversion before any
load is applied. The gate could not see it: those spawns declared **no `timeout` at all**,
its documented limit #4.

It is not a regression from the prologue change — that file exercises qa-plan-orchestrator's
`run.sh`, untouched here, and it passed in isolation throughout. Bounded at 45000 with a
declared 90000 budget, the suite went clean.

Worth keeping: a failure that moves between files is contention; a failure that stays put is
arithmetic. Both look identical in a single run.

### 5. Where it actually landed — including the part that is NOT finished

| tree | failures per full-suite run at 3x concurrency |
| --- | --- |
| before any change | 11, 18, 22 |
| after the repo-wide conversion | 1, 2, 3, 5, 6, 7, 6, 3, 3 |
| after the nvm-probe budget fix (7,234 tests) | **0, 0, 0, 0, 0, 0** |
| **after merging #488/#489 (7,254 tests) — SHIPPED** | 5, 4, 5, 2, 2, 0 |

Read the last two rows together, because the difference matters more than either alone.

**The scoped goal is met, hard.** Across all **21** load runs in this session the five
originally-named files failed **zero** times.

**The repo-wide goal is not.** Six consecutive fully-green runs were real — and they were real
about a tree that is no longer the tree. Merging 20 new tests from #488/#489 put a 0-5 tail
back. Suite-wide that is still a ~5x improvement on 11/18/22, but it is not zero, and claiming
otherwise on the strength of the green run would be precisely the error this whole session is
about.

The residual is contention, not arithmetic, and the distinction is checkable: 18 failures over
6 runs spread across **10 different files**, a different test each time. A failure that moves is
contention; one that stays put is a budget. (Signatures: 10 vitest test-timeouts, 8 the
`status: null` family.)

Where to go next is concrete. The files in that tail — `seedIngestion.integration`,
`markCheckCli`, `runStageProfiles`, `commitConcurrency`, `reproReportStage.smoke`,
`bcin8194Compat.e2e` — are the ones whose spawns declare **no `timeout` at all**. They were
deliberately left unbounded by this change (bounding a child whose real duration is unknown is
how you invent a flake), so neither the gate nor the hand audit can check them. Bounding them
needs each child measured first, exactly as was done for the nvm probes.

Do not take one green run as proof of anything; that is how this bug hid, and it nearly hid
again here. The reproduction recipe is at the bottom of this document.

## Numbers on the shipped tree

- `npx vitest run skills/qa-browser-test lib test-support` — **7,254 total, 0 failed** on a
  quiet machine. Under 3x concurrency, 0-5 (see the table above — not zero, and that is the
  honest number).
- `npm run ratchet:qbt` exits 0; `qbtRatchetGate.test.mjs` passes.
- oversizedModules **44 -> 43** (one pure prune, 0 additions — `v3ExecutionRuntime.mjs` reached
  compliance in #487), oversizedFunctions **35**, cycles **2**, reverseDeps and
  unresolvableDynamic empty.
- 93 bats tests pass; `tests/run_trace_main_root.sh` passes all 7 assertions.

`origin/main` moved **twice** during this session without this session fetching (#486, then
#487). Both were merged and everything re-verified after. Check it again immediately before any
merge.

## Remaining

- [ ] **The 0-5 residual tail at 3x** (see finding 5). Next step is to MEASURE each unbounded
      child in `seedIngestion.integration`, `markCheckCli`, `runStageProfiles`,
      `commitConcurrency`, `reproReportStage.smoke`, `bcin8194Compat.e2e`, then bound and
      budget them the way the nvm probes were. Measure first — a guessed bound is a new flake.
- [ ] **Load beyond 3x is unmeasured.** The handoff that opened this work reported up to 16
      simultaneous vitest processes. 3x is where the tree used to break reliably; 5x+ has not
      been tried, and `MAX_ATTEMPTS` is only 2. Raising it to 3 is a plausible lever but
      multiplies every budget by 1.5 (60+ re-raises) and changes a helper shared with
      qa-plan-orchestrator — its own pass, not a drive-by.
- [ ] **`runShDryRun.test.mjs`'s 90000 spawn timeout** now implies a 180000 test budget. That is
      a correct ceiling but a 3-minute stall if the child ever truly hangs. Worth asking whether
      90s is still the right bound now the prologue is 4x cheaper.
- [ ] **Teach the budget gate its own blind spots**, or at least ship the hand audit as a test.
      Right now the arithmetic is only checked where the gate can see it.
- [ ] The 51 `deferred` paths (frozen — largest: `progressApprovalStage.mjs` 730,
      `progressStore.mjs` 629, `dispatchBatch.mjs` 603, `scenarioRunner.mjs` 592,
      `testPlanBuilder.mjs` 546; `reconcileFromDisk` 195 is still the largest function).
- [ ] The 2 baselined cycles.
- [ ] The six open product questions (#448, #450, #452, #453, #455, #461) — none touched.
- [ ] BCIN-8194 Phases 5, 6, 7.

## How to re-run the load proof

Not a single run — that is exactly how this bug hid. Three concurrent full-suite runs, several
rounds, classified by failing-test IDENTITY and never by count:

```
for r in 1 2 3; do
  for i in 1 2 3; do
    npx vitest run --reporter=json --outputFile=/tmp/qbt-$r-$i.json \
      skills/qa-browser-test lib test-support &
  done; wait
done
```

Then diff the failing-test identities across runs. A file that fails in one run and passes in
the next is contention; a file that fails in all of them is a regression.
