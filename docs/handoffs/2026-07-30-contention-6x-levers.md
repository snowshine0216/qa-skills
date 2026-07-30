# The 6x contention residue, re-measured — and why no lever moved

Closes prompt 4 of `docs/handoffs/2026-07-30-after-skills-exec-bounds.md` as an
**investigation**. No production code changed. The two levers that prompt named are
answered: one is structurally incapable of touching the residue, the other has an
effect smaller than this host's noise floor. A third lever, better supported than
either, is identified and left scoped for the next session.

Read `docs/handoffs/2026-07-30-skills-exec-bounds.md` first for the bounding work
this measures on top of.

---

## The headline

**The 31-failure residue is gone, and not because of anything in this session.**

| tree | arm | failed / total |
| --- | --- | --- |
| pre-#510, unbounded | 6x | 52 / 454 |
| post-#510, bounded | 6x | 31 / 454 |
| **post-#514/#515/#520 (this session)** | **6x** | **5, 5, 6, 11 / 458** |

The prompt said to treat 31 as "a starting hypothesis, not a fact about your tree",
and it was right. The most plausible cause is #520, which cut the two costliest
files from 528 -> 449 and 311 -> 229 child processes. That was a cost change; it
bought a reliability change nobody predicted.

**Do not read 31 -> ~7 as a 4x improvement.** The arms below show this metric has a
within-arm range of 6 to 11 on an unchanged tree. The honest statement is that the
residue is now single-digit and its shape has changed, not that it improved by a
specific factor.

---

## Load conditions, reported because they are the main threat to every number here

This host runs other Claude sessions' vitest suites concurrently and unpredictably.

- 14 cores. Session-start load average **7.31**, with **9 vitest processes already
  running from other sessions**. The host is never idle.
- Idle-ish baseline of the target scope: 59 files / 458 tests / **0 failures** /
  206.91s, load 7.50 -> 10.92.
- During arms: load average **5.7 - 10.3**, 160-190 worktree processes at
  `maxWorkers=6` and 60-95 at `maxWorkers=3`.
- **CPU was 42-64% IDLE throughout every arm.** At "6x" this host is *not*
  CPU-saturated. That complicates the CPU-starvation framing in
  `test-support/childTimeouts.mjs`, which attributes the bash class's 8.3x
  amplification to "CPU starvation being measured". Whatever starves these
  children at 6x, a busy-CPU model does not fully explain it — the machine has
  idle cores while children are dying at their bounds. **Unresolved, and worth its
  own session** (fd exhaustion, process-table pressure, APFS/IO serialisation and
  vitest's own worker RPC are all untested candidates).

---

## Method

Same recipe and same 58-file scope as #510's A/B, so the numbers are comparable:
target `skills/defects-analysis skills/fix-script-failure bin`, five concurrent
full-suite load generators plus the target = 6x.

What was done differently, because of the noise warning:

1. **Interleaved A,B,A,B**, never A-then-B, so ambient drift hits both arms.
2. **Load sampled every 15-20s** through every arm and recorded at each arm's start
   and end, alongside CPU idle and process counts.
3. **Load generators restart on exit**, so load cannot decay mid-arm.
4. **Teardown walks our own recorded pids** (`kill_tree`), never `pkill -f vitest`
   — other sessions' suites are on this host and killing them would both corrupt
   their work and change our own load mid-arm.
5. **The lever was a CLI flag** (`--maxWorkers=N`) applied to generators AND target,
   so no source edit was needed between arms and interleaving cost nothing.
6. **Nothing was `tail`-truncated.** #510's honest-gap note records that its
   baseline failure identities were lost that way; full logs were kept here.

Harness and raw logs are not committed (scratchpad). The reproducible parts are
this document's numbers and the two deterministic checks below, which need no host.

---

## Lever 1 — `MAX_ATTEMPTS`: ruled out, deterministically, with no wall clock

Two independent facts, neither of which depends on load.

### (a) It cannot reach the residue at all

The 58-file scope where the residue lives contains **zero `spawnResilient` calls**:

| call family | sites in target scope |
| --- | --- |
| `spawnSync` | 151 |
| `execSync` | 1 |
| `execFileSync` | 0 |
| **`spawnResilient`** | **0** |

`lib/spawnBudget/spawnCost.mjs`'s `SPAWN_CALL_ATTEMPTS` multiplies **only**
`spawnResilient` by `MAX_ATTEMPTS`; `spawnSync`, `execFileSync`, `execSync` and
`spawn` are all literal 1. So the retry cap governs no child in this scope.

Verified beyond grep by an independent pass: no aliased import of `spawnResilient`
exists anywhere in the repo, exactly one `export` of it exists (the definition, so
no barrel re-export), and a **transitive import trace to depth 6 out of all 55
target-scope test files reaches 94 distinct modules, none of which contains the
string**. The only `test-support/` module reachable from the scope is
`childTimeouts.mjs`.

**One indirect path does exist and should not be hidden:** `MAX_ATTEMPTS` also
justifies the global `testTimeout: 35000` in all three vitest configs (documented
there as `MAX_ATTEMPTS x 15000 + 5000`). Raising it therefore moves the default
budget for every test in the repo, including this scope. That strengthens the cost
argument below rather than weakening it — but it changes no *retry* behaviour here.

### (b) Raising it is a 380-finding repo-wide budget change

Run the repo's own gate (`budgetFindings` over all 1289 test files) with
`MAX_ATTEMPTS` patched:

| `MAX_ATTEMPTS` | findings | files |
| --- | --- | --- |
| 2 (today) | **0** | 0 |
| 3 | **380** | 70 |

Worst concentrations: `migrateProgressArtifact` 21, `enforceDispatchGate` 16,
`runStageRetry` 15, `runStageBlockedPersistence` 14, `runStageExecutionParallel` 14.
Every finding is a declared budget that must rise 50%.

That is precisely the mechanism the previous handoff identified as making
contention **worse**: "raising budgets lets tests survive longer, which puts more
work in flight and raises contention". So raising `MAX_ATTEMPTS` is not merely
useless against this residue — it pushes the one knob already known to aggravate it.

**Not moved.**

---

## Lever 2 — `maxWorkers`: measured, and the noise floor exceeds the effect

`maxWorkers: 6` sits in all three vitest configs. Worth knowing before treating it
as a tuned value: per `TODOS.md`, it was a **migration** of the legacy
`poolOptions.threads.maxThreads` during the vitest 3->4 upgrade. It was never
derived against this host's 14 cores.

Interleaved A(6) / B(3) / A(6) / B(3), lever applied to generators and target:

| arm | maxWorkers | failed / 458 | files failed | elapsed | load start -> end |
| --- | --- | --- | --- | --- | --- |
| A1 | 6 | 6 | 4 | 528s | 7.92 -> 7.75 |
| B1 | 3 | 5 | 2 | 629s | 6.41 -> 10.32 |
| A2 | 6 | **11** | 7 | 472s | 9.59 -> 7.63 |
| B2 | 3 | 5 | 3 | 526s | 7.01 -> 5.67 |

Means: **mw6 = 8.5 failures / 500s**, **mw3 = 5.0 failures / 578s**.

It is tempting to read that as "halving workers cuts failures 41% for 16% wall
clock". **That reading is not defensible, and this is the whole point:**

- **Within-arm range on an unchanged tree is 6 -> 11 failures** (A1 vs A2), a
  spread of 5.
- **Between-arm difference of means is 3.5.**

The noise is larger than the signal. With n=2 per arm, `maxWorkers=3` cannot be
distinguished from `maxWorkers=6` on failure count. What *is* consistent is the
cost: mw3 was slower in both pairs (+19%, +15%).

The mw3 arms being 5 and 5 is suggestive and may well be real. It is not
established, and establishing it needs more replicates than one session on a shared
host can honestly produce.

**Not moved.** A config change that slows every single-suite run by ~16% needs
better evidence than this, and adaptive capping needs *this* question answered
first — there is no point making a nondeterministic version of a knob whose
deterministic version shows no measurable benefit.

### On adaptive worker capping specifically

Left unimplemented deliberately. Beyond the above, it conflicts with how this repo
works: every budget in the tree is derived from a measured, fixed worker count. A
worker count that varies with `os.loadavg()` at config time makes the same command
behave differently run to run, which is the property the whole budget model depends
on not having. macOS `loadavg` is also a 1-minute average, so a run starting 10s
after five others reads a stale low value and caps nothing.

The honest shape for the real problem — N agents each running a full suite on one
host — is a **cross-process semaphore**, not a per-process worker cap. Each vitest
process still believes it owns the machine; that is the actual defect, and no value
of `maxWorkers` fixes it.

---

## The failure shapes on the current tree

All 27 failures across the four arms are the `#374` shape:
`expect(result.status).toBe(0)` -> `AssertionError: expected null to be +0`.
**Zero arithmetic (vitest-budget) failures.** The prompt's expectation holds.

But the residue is not one population. It is a deterministic core plus a lottery:

| file | arms it failed in | which tests |
| --- | --- | --- |
| `defects-analysis/orchestrate.integration.test.mjs` | **4 / 4** | the **same 3 tests every time** |
| `defects-analysis/phase1.test.mjs` | **4 / 4** | **5 different tests**, rotating |
| `fix-script-failure/iteration-loop.test.mjs` | 3 / 4 | 2 tests, rotating |
| `fix-script-failure/learnings-replay.test.mjs` | 2 / 4 | 1 test |
| `defects-analysis/phase3.test.mjs` | 1 / 4 | 1 test |
| `fix-script-failure/phase2.test.mjs` | 1 / 4 | 1 test |
| `fix-script-failure/phase4.test.mjs` | 1 / 4 | 1 test |

Two distinct problems, and they want different fixes:

- **`orchestrate.integration.test.mjs` is not flaky — it simply cannot pass at 6x.**
  The same 3 tests fail in 4/4 arms at 120004-120007ms, i.e. every one is
  `ORCHESTRATOR_TIMEOUT_MS` firing exactly. It is already flagged in
  `childTimeouts.mjs` and `TODOS.md` as a cost problem a bound cannot fix, and #520
  reduced it without rescuing it. Retrying, reordering or re-bounding will not help;
  only making the test need fewer children will.
- **Everything else is a lottery** — the file that fails is fairly stable, the test
  that loses is not. `phase1.test.mjs` failed in every arm with a different victim
  each time. That is contention, and counting failures cannot distinguish "we fixed
  it" from "a different test drew the short straw".

**Measure this class by file, not by test, and never by a single run.**

---

## Lever 3 (new, and better supported than either named lever) — the retry policy

Found by instrumenting `spawnResilient` to record every attempt's cause and whether
the retry rescued it, across all four arms' load generators (the full suite, which
is where all 271 real `spawnResilient` call sites live). Probe reverted before commit.

| arm | calls | attempt 1 failed | rescued by attempt 2 | rescue rate |
| --- | --- | --- | --- | --- |
| A1 | 570 | 39 (6.8%) | 4 | 10.3% |
| A2 | 543 | 39 (7.2%) | 3 | 7.7% |
| B1 | 310 | 34 (11.0%) | 0 | 0.0% |
| B2 | 66 | 35 (53.0%) | 0 | 0.0% |
| **total** | **1489** | **147** | **7** | **4.8%** |

Two findings, and the second is the important one:

**1. The retry almost never works under load.** 4.8% of retries rescue the call.
The other 95.2% re-run a full bound on an already-saturated host and fail again.
For a `BASH_TIMEOUT_MS` child that is a wasted 60 seconds per doomed retry — on the
order of 140 x 60s of host CPU across these four arms, to rescue 7 calls. A retry
with no backoff, issued at the exact moment the host is proven too slow, is close to
the worst possible time to issue it.

**2. Every single failure was `our-timeout`. Not one external-signal kill.**
287 failure events across 1489 calls: `our-timeout=287`, `external-signal=0`.

That matters because `spawnResilient` was built for the *other* cause. Its own
header documents two `status: null` cases and says both "are transient under load
and both are worth one retry". On today's tree the second case did not occur once.
The bounding work (#510/#514) is the plausible reason: when every site was
unbounded, a starved child ran until something external killed it; now it hits its
own declared bound first. **The helper is calibrated for a failure mode the bounding
work converted into a different one.**

### Why this was not changed here

The obvious move — stop retrying `our-timeout`, keep retrying `external-signal` —
is not free, and this session did not earn it:

- It would have lost the 7 rescues that did happen.
- It needs its own interleaved A/B, on a metric that is not failure count (see the
  lottery above).
- It changes behaviour for 78 test files.

It does **not** require a budget change, which is the one thing in its favour: the
gate must still model the worst case as `MAX_ATTEMPTS x timeout` regardless.

This is the best-supported lever in this document and the right target for the next
session.

---

## A measurement blocker the next session must fix first

**The target scope cannot classify its own failures.** Its 151 raw `spawnSync`
sites assert `expect(result.status).toBe(0)`, so every one of the 27 failures above
printed exactly:

```
AssertionError: expected null to be +0
```

No arm's log contains `ETIMEDOUT`, `SIGTERM` or `SIGKILL` — not because those did
not happen, but because a bare `.toBe(0)` never asks. `spawnResilient.mjs`'s
`describeSpawn` exists precisely to name which of the two causes occurred, and its
header says the bare assertion "is what made #374 read as an unexplained flake".
The 55 files with the worst contention are the ones not using it.

So this document's claim that the residue is `our-timeout` shaped is **measured for
`spawnResilient` sites and inferred for the target scope**. Closing that gap is
cheap in risk and high in value, and it is a prerequisite for evaluating lever 3:

- Do **not** convert these sites to `spawnResilient` — that multiplies their budget
  model by `MAX_ATTEMPTS` and re-creates the 380-finding problem.
- Add a **non-retrying assertion helper** (`expectSpawnOk(result)`) that reuses
  `describeSpawn` for its failure message. No new children, no budget change, and
  every future contention failure explains itself.

---

## What the next session should pick up

1. **Add the diagnosing assertion helper** to the target scope's raw `spawnSync`
   sites. Prerequisite for everything else here. No budget impact.
2. **Then** A/B the retry policy (lever 3), measuring by failing FILE across >= 5
   replicates per arm, not by failing test in one run.
3. **`orchestrate.integration.test.mjs` needs fewer children, not a better knob.**
   It fails 3/3 of its heavy tests in 4/4 arms at exactly its bound. Per `TODOS.md`,
   **303 of that file's 449 child processes are `jq`** — a production refactor
   doing each phase's JSON work in one node pass is the next order-of-magnitude win
   and would likely retire this file's failures outright.
4. **Explain the idle CPU.** 42-64% idle while children die at their bounds is not
   the CPU-starvation story the bounds were derived under. If that story is wrong,
   `BASH_TIMEOUT_MS`'s 8.3x amplification may have a different cause and a
   different fix.
5. **Do not re-litigate `MAX_ATTEMPTS` or `maxWorkers`** without new evidence. Both
   are answered above — the first structurally, the second to the limit of what this
   host can support.

## What did NOT change

No production file was modified. `test-support/spawnBudgetExemptions.json` is still
empty, `test-support/unboundedExecAllowlist.json` still has its single entry, and
the temporary `spawnResilient` instrumentation was reverted before commit.

## Verification

| check | result |
| --- | --- |
| `npx vitest run lib test-support` | **207 files / 3023 tests pass** |
| `npm run ratchet:qbt` | **exit 0** |
| budget gate + unbounded-exec gate, repo-wide | **0 findings** |
| `spawnBudgetExemptions.json` | **still empty** |

`origin/main` moved mid-session for the **fifth consecutive session** (#521, #523,
#524 landed during this work, one of them — #523 — touching the bounding work
itself). It was merged and both gates re-run on the merged tree: still 207 files /
3023 tests and ratchet exit 0, now over **1297** tracked test files rather than the
1289 the `MAX_ATTEMPTS` experiment above was run against. The merge added 10 test
files and broke neither gate.

That five-for-five record is itself worth acting on rather than noting again: the
reason prompt 2 of the previous handoff exists is that one of these merges silently
broke an invariant, and the only reason this one did not is that #515's gate now
catches it.
