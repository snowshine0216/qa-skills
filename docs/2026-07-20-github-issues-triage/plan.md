# Plan: Resolve the six open GitHub issues (five stale, one real)

Status: Implemented (Part A2 + Part B) — see "Implementation record" at the end
Date: 2026-07-20

## Context

Six issues are open on `xuyin_mstr/qa-skills`. Verification against `main` at
`a9985b0f` shows **five of the six were already fixed by PR #369** (commit
`a7183597`, "Capability-fetch lane retrieves grounded evidence for BCIN-8194"),
merged 2026-07-18T01:42Z — roughly 3.5 hours after the issues were filed
(2026-07-17T22:08Z). PR #369 was the reachability plan that swept up the
known-issues backlog from PR #361; it fixed them but never closed the issues.

Each "already fixed" verdict below was confirmed by reading current source and,
where applicable, re-running the exact invocation the issue reported as failing.

| Issue | Verdict | Evidence |
|---|---|---|
| #362 `--resume` inert in capability halts | **Fixed** | `runPhase2_5.mjs:368-371` `spineReresolveNextAction()` now says "delete `<spinePath>`… Re-running with --resume alone re-reads the same invalid spine". Used at `:176` and `:405`. Halt-follow tests `runPhase2_5.test.mjs:349` (`prov-remedy`) and `:890` (`c-remedy`) perform the printed remedy and assert the halt clears. |
| #363 unactionable budget remedy | **Fixed** | `ensureCapabilityEvidence.mjs:396-420` splits the single throw into `CAPABILITY_FETCH_NO_GROUNDING_EVIDENCE` (`:417`, carrying a `failures` array of receipt `tool`/`status`/`reason`/`http_status`) vs a genuine `CAPABILITY_FETCH_PROMPT_BUDGET_EXHAUSTED` (`:410`). Remedy at `:434-448` names source-level actions and states "Do NOT hand-edit the manifest or artifacts; they are machine-owned receipts." Tests `ensureCapabilityEvidence.test.mjs:784,806`. |
| #364 allowlisted→allowlisted redirect refused | **Fixed** | `capabilityFetchRunner.mjs:429-435` adds `allowOriginSuffixes: allowAllOrigins ? [] : allowOrigins`, threading the full configured allowlist into the per-hop guard. Matcher `capabilityHttpFetch.mjs:69-75` is dot-boundary anchored (`host === s \|\| host.endsWith('.' + s)`), so `evil-microstrategy.com` is still refused. Final hop re-validated (`runFetchChain` re-enters at `:308`), pinned by `capabilityHttpFetch.test.mjs:153` (`evilWasFetched === false`). |
| #365 test doubles path from skill dir | **Fixed** | `refine.spineResolve.test.mjs:18-21` now resolves via `import.meta.url`. Re-ran the exact reported-failing invocation (`cd skills/qa-plan-orchestrator && npx vitest run scripts/test/refine.spineResolve.test.mjs`): **11/11 passed**, where the issue reported 9/9 failing. |
| #366 canary skips, ignores `.env` | **Fixed** | `canary-capability-fetch.mjs:210` `loadCanaryEnv()` = `mergeConfig(processEnv, loadDotenv())`, called in the main guard at `:214`. `lib/env.mjs:7-15` puts dotenv in `base` and real env in `overrides`, so `.env` merges **under** `process.env` as the issue required. Tests `canaryCapabilityFetch.test.mjs:78-92` cover all three precedence cases. |
| #374 `npm test` flakes | **REAL — open** | See below. |

### What #374 actually is

The issue frames #374 as flaky gap-miner tests blocking a green gate. Investigation
confirms that, and surfaces **three distinct defects**, only one of which the issue
names — plus one consequence more severe than the flakiness itself.

**D1 — `npm test` silently skips three gates.** `package.json` `test` is:
```
npm run test:vitest && npm run test:isolation && npm run test:bash && npm run test:bash:cleanup
```
A measured full run produced `802/802 files, 8536/8536 tests passed` yet **exited 1**
on a single unhandled `[vitest-worker]: Timeout calling "onTaskUpdate"`. The `&&`
short-circuit meant the isolation gate, the bats suite, and stray-cleanup **never ran**
(verified absent from the log). So a genuine isolation-gate regression can hide behind
a red that everyone has learned to read as "the known flake."

**D2 — `run.missingFindings.test.mjs` AC-D-2 has an inverted timeout budget.**
`:58-73` issues **three sequential `spawnSync` calls each with `timeout: 30000`**
inside a single vitest test governed by `testTimeout: 30000` (`vitest.config.js:21`).
Worst case 90s against a 30s budget — it must fail once spawns slow, regardless of
load. This is a load-independent arithmetic bug, not a flake.

**D3 — `run.sh` pays nvm to print a heredoc.** `skills/qa-plan-gap-miner/scripts/run.sh`
sources nvm at `:5-7` but the `--help` early-exit is at `:31-33`, *after* it, and never
invokes node. Measured: `bash run.sh --help` = 0.38–0.40s, of which nvm is 0.36–0.38s.
Reordering was simulated: **0.38s → 0.04s (~10x), output byte-identical**. 16 `run.sh`
files across the repo source nvm; 113 `spawnSync('bash', …)` call-sites exist.

**Scope correction:** gap-miner is not the worst offender. By suite wall-time the top
costs are `strategy-knowledge/scripts/test/run-sh.test.mjs` (114.8s),
`defects-analysis/…/orchestrate.integration.test.mjs` (92.0s),
`fix-script-failure/…/iteration-loop.test.mjs` (63.4s). gap-miner's heaviest file is
9th. A gap-miner-only fix will not stabilise `npm test`.

**Not viable:** the `onTaskUpdate` timeout is **not configurable** — vitest 3.2.4
vendors birpc with `DEFAULT_TIMEOUT = 6e4` hardcoded; no `rpcTimeout` option exists.
**No test CI exists**: `.github/workflows/` holds only `release.yml`, tag-triggered,
running zero tests.

Host used for measurement: 14 CPUs, load 3.69→18.52 peak, full `npm test` 116s.
The issue's load-132 conditions were not reproduced, so D1/D2 are demonstrable at
*ordinary* load; only the signal-kill needs saturation.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Close #362–#366 rather than re-verify each by live run | Close with source+test citations; re-ran only #365's reported invocation | Full live capability-fetch canary against Tavily/Confluence per issue | Low — reopen if a live run contradicts. Live runs cost billed API calls and the corporate split-horizon DNS makes #363/#364's original repro unavailable anyway |
| Fix ordering for #374: D2 → D3 → D1 → retry | Correctness bug first, then cheap 10x win, then policy | Do D1 first (biggest consequence) | Low. D1 is a policy call needing operator input; D2/D3 are unambiguous and unblock evidence |
| `--help`-before-nvm scope | All 16 `run.sh` files | Only gap-miner's | Low per file, but 16 files needs a bats test asserting help-without-nvm; reverting is a single revert commit |
| Whether retry-on-`status===null` ships at all | Deferred to last, likely dropped | Ship it as the primary fix (the issue's direction 1) | Low — but shipping it first would mask D2 and make the real bug unobservable |
| `npm test` unhandled-error policy | **OPEN — see Q1** | — | Medium: changing the chain's semantics changes what "green" means repo-wide |

## Assumptions & open questions

All four blocking questions were resolved by the operator on 2026-07-20:

**Q1 — `npm test` unhandled-error policy. RESOLVED: aggregate exit codes.**
Restructure the chain so all four gates always run and their exit codes are
aggregated. Rejected `dangerouslyIgnoreUnhandledErrors` because it masks genuine
unhandled rejections — a real safety loss. This fixes the silent gate-skip without
blinding the suite.

**Q2 — nvm cost ceiling. RESOLVED: reorder only.**
Move `--help` above the nvm source; do **not** add an `.nvmrc`-satisfied skip. nvm
stays authoritative for every real invocation, and tests keep running under the pinned
node. Consequence accepted: this speeds only the help path, so AC-D-2 and the slow
suites still pay ~0.38s per spawn. Their cost is addressed by B1's budget fix, not by
making spawns cheaper.

**Q3 — CI. RESOLVED: out of scope.**
Issue direction 4 (a quiet CI runner as the reference for green) is deferred. It would
not fix D1 or D2, and this repo has deliberately had no test CI.

**Q4 — issue closure. RESOLVED: the operator closes them.**
This plan does **not** post to the tracker. Part A1 produces evidence blocks as a local
artifact (`issue-closure-evidence.md`) for the operator to paste; no `gh issue close`
is run by the agent.

**Assumed (not resolved by question):** #374's closure also unblocks the one-line
`plan.md` → `Completed` change for the drift remediation, and thereby Plan 2 (module
decomposition), per `TODOS.md`. This plan does *not* mark those complete — that is a
follow-up commit once a green run exists.

## Steps

### Part A — close the stale issues (no code)

- **A1.** Produce `issue-closure-evidence.md` in this directory: one paste-ready block
  per issue (#362–#366) citing the fixing commit `a7183597` (PR #369), the specific
  source anchors from the table above, and the covering test. **The operator posts and
  closes** (Q4); the agent runs no `gh issue close`.
- **A2.** Amend `docs/adr/0025-…md:331`, which still records the superseded operator
  decision to "instrument and document only; do not change the redirect-confinement
  policy" for #364. PR #369 reversed that without updating the ADR. Add an amendment
  noting the reversal and the dot-boundary containment argument, so a future reader
  does not re-file #364. *(This is the only file A touches.)*

### Part B — #374

- **B1 (D2, correctness).** Fix the AC-D-2 timeout inversion in
  `skills/qa-plan-gap-miner/scripts/test/run.missingFindings.test.mjs:58-73`. Make the
  vitest budget exceed the sum of spawn budgets — either raise the `it` timeout above
  3×spawn, or lower each `spawnSync` timeout so the sum fits under 30s. Prefer the
  latter (keeps the suite fast, keeps a real hang detectable). Audit the sibling
  spawn-heavy tests for the same inversion.
- **B2 (D3, cheap win).** Move the `--help`/`-h` early-exit **above** the nvm source in
  all 16 nvm-sourcing `run.sh` files. Add a bats test asserting `--help` succeeds with
  `NVM_DIR` pointed at an empty dir (proves no nvm dependency on that path). Per Q2,
  **no** `.nvmrc`-satisfied skip — nvm stays authoritative for real invocations.
- **B3 (D1, policy).** Per Q1, restructure `package.json` `test` to run all four gates
  unconditionally and aggregate their exit codes, so no gate can be silently skipped.
  Keep the aggregate non-zero if any gate fails. Add a check asserting all four report.
- **B4 (retry, conditional).** Only if B1–B3 leave `status === null` failures on a
  saturated host: treat signal-kill as a retryable spawn condition in a shared test
  helper — not per-file. Re-measure before writing this; it may prove unnecessary.

## Verification

- **A1:** `gh issue list --state open` returns only #374 (plus anything filed since).
- **A2:** `grep -n 'instrument and document only' docs/adr/0025-*.md` shows the
  amendment adjacent to the superseded text.
- **B1:** `npx vitest run skills/qa-plan-gap-miner/scripts/test/run.missingFindings.test.mjs`
  passes; and the arithmetic is asserted — sum of spawn timeouts < the test's timeout,
  read from the file, not asserted by comment.
- **B2:** `time bash skills/qa-plan-gap-miner/scripts/run.sh --help` under 0.10s (from a
  measured 0.38s baseline); `diff` of help output against the pre-change output is
  empty; the new bats test passes with `NVM_DIR=/tmp/empty`.
- **B3:** force a non-zero `test:vitest` (e.g. a deliberately failing throwaway test) and
  confirm the remaining three gates still execute and report — the exact failure mode
  D1 describes. Revert the throwaway.
- **B4:** three consecutive full `npm test` runs exit 0 with all four gates reporting.
  Record the host load per run, since the claim is load-conditional.

No step is "done" on a passing read-through; each names an executed command above.

## Out of scope

- Adding test CI (Q3) — deliberately deferred.
- The pre-existing subdomain breadth of the capability allowlist (any `*.strategy.com`
  is admitted; subdomain-takeover exposure). Unchanged by #364's fix and not a
  regression — worth its own issue, not this plan.
- The root `vitest.config.js` `setupFiles` being CWD-relative, which is why only 3 of
  ~20 skills can be run from their own directory at all. Surfaced while verifying #365;
  a real usability gap, but a separate issue.
- `skills/qa-plan-gap-miner/vitest.config.js` drifting from root (no `maxThreads` cap,
  omits `npm-prefix-isolation.mjs`). Noted; separate.
- Marking the drift-remediation `plan.md` `Completed` and unlocking Plan 2 — follow-up
  once B verifies green.
- Optimising the genuinely slow suites (`strategy-knowledge` 114.8s et al.). B2 helps
  incidentally; a real optimisation pass is separate.

---

## Implementation record (2026-07-20)

### Deviations from the plan, and why

**B1 grew from a one-file patch into a repo-wide gate.** The plan said "fix AC-D-2, audit the
siblings." The audit found the inversion was a *class*, not an instance — 6 tests across 3 files,
including three in `runShDryRun.test.mjs` with a **single** 60s spawn against a 30s budget. So the
audit shipped as a permanent gate (`lib/tests/spawn-timeout-budget.test.mjs`) over the arithmetic in
`lib/spawnTimeoutBudget.mjs`, rather than as a one-off script. This matches ADR 0025's "that trace
should be a test, not a comment".

**The gate's own parser was wrong twice**, both times in ways a green gate would have hidden:
1. It ignored `10_000` numeric separators, silently skipping a large slice of the repo. Caught only
   because the unresolved-value branch printed them.
2. It read only the trailing-argument test budget, so vitest's equally-valid
   `it(name, { timeout: 70_000 }, fn)` form was reported as an inversion — 2 false positives in
   `runShLifecycle.test.mjs` that were **not** bugs.
Both are now pinned by 14 unit tests in `lib/tests/spawn-timeout-budget.unit.test.mjs`. A gate whose
parser is untested is a gate that lies in both directions.

**B2's file count dropped from 16 to 5.** 16 `run.sh` files source nvm, but only 7 answer `--help`
in bash at all, and 2 of those (`fix-tracker`, `strategy-object-inventory`) answer it by invoking
`node cli.mjs` — they genuinely need nvm and were correctly left alone. The remaining 8 have no bash
`--help` handler to hoist.

**B2 hoisted above the `source` lines, not just above nvm.** Intended as "skip nvm"; the stronger
invariant is that `--help` depends on nothing but bash. This turned out to matter — see the
unplanned fix below.

### Unplanned fix: `daily-update --help` was broken in any linked worktree

`bash skills/daily-update/scripts/run.sh --help` exited **1 with zero output**. Its `lib/common.sh`
resolves config eagerly at source time; with neither `<worktree>/.env` nor `~/.qa-skills/.env`
present, `daily_update_env_file` yields empty and `set -e` aborts the script before `usage()` is ever
reached. This is the bash-side twin of #366 — no main-worktree-root fallback, which `lib/env.mjs:65-67`
does provide for Node. Hoisting the usage heredoc above the `source` lines fixes it as a side effect:
`--help` now exits 0 with 566 bytes. The underlying bash env-resolution gap is **not** fixed and is
listed as a follow-up below.

### Measured results

| Check | Before | After |
|---|---|---|
| `run.sh --help` (5 scripts) | ~0.38s, nvm sourced | ~0.02s, **0** nvm trace hits (~19x) |
| `strategy-knowledge --help` | 0.394s | 0.009s (~44x) |
| `daily-update --help` | exit 1, 0 bytes | exit 0, 566 bytes |
| Help output fidelity | — | byte-identical on 4/5 (`diff` clean); 5th was the broken one |
| Timeout inversions repo-wide | 6 | 0 |
| Gates run when vitest fails | 1 of 4 | **4 of 4**, each reported |

### Verification actually executed

- `lib/tests/spawn-timeout-budget.test.mjs` — RED first (6 offenders listed), GREEN after fixes.
- `lib/tests/spawn-timeout-budget.unit.test.mjs` — 14 tests.
- `tests/bash/run-sh-help-no-nvm.bats` — 2 tests. **Negative control run**: `fix-tracker` (excluded
  by design) shows 2 nvm trace hits, so the "never sources nvm" assertion demonstrably has teeth.
- Touched suites: `qa-plan-gap-miner` + `strategy-knowledge/run-sh` — 25 files / 161 tests pass.
- **B3 forced-failure probe**: a deliberately failing throwaway test made `test:vitest` exit 1; the
  isolation gate, bats, and cleanup **all still ran and reported**, with overall exit 1. Probe deleted.

### Follow-ups this surfaced (not fixed here)

- `daily-update`'s bash env resolution has no main-worktree-root fallback, so **any** invocation that
  is not `--help` still fails in a linked worktree. The bash twin of #366.
- The root `vitest.config.js` `setupFiles` are CWD-relative, so only the 3 skills with their own
  vitest config can be run from their own directory.
- `skills/qa-plan-gap-miner/vitest.config.js` drifts from root (no `maxThreads`, omits
  `npm-prefix-isolation.mjs`).
- The `onTaskUpdate` RPC timeout itself is unfixed and unfixable by config (vitest 3.2.4 hardcodes
  `DEFAULT_TIMEOUT = 6e4` in vendored birpc). B3 removes its power to skip gates; it can still make a
  run red at 0 failures.

### Final verification — three full `npm test` runs

| Run | Test files | Tests | Unhandled errors | Gates run | Exit |
|---|---|---|---|---|---|
| 1 (before contract-test repair) | 2 failed / 802 passed | 2 failed / 8549 passed | 1 | 4 of 4 | 1 |
| 2 (after repair, before retry) | 1 failed / 803 passed | 2 failed / 8552 passed | 1 | 4 of 4 | 1 |
| 3 (final) | **805 passed (805)** | **8567 passed (8567)** | 2 | 4 of 4 | 1 |

Run 3: **zero test failures**, all four gates ran and three passed. `run.help.test.mjs` and
`run.missingFindings.test.mjs` — the two tests #374 was filed about — both pass (the latter in 19.3s
against its 75s budget). Duration 108s.

**Two contract tests failed in runs 1–2 and were repaired, not relaxed** — both were correct, and
both caught a real weakening my own changes introduced:
- `npmPrefixIsolation.test.mjs` exists to prove the `npm_config_prefix` guard is **non-vacuous** by
  showing an nvm-sourcing entrypoint really dies (exit 11). Hoisting `--help` above nvm made
  `--help` immune — so the control itself went vacuous. Repointed at a non-help argument (the
  cheapest path that still reaches nvm, verified exit 11), plus a new negative control asserting the
  same path exits non-11 *without* the variable, plus a new test pinning `--help`'s immunity.
- `testRootIsolationGate.test.mjs` asserts the isolation gate is wired into `npm test`. Moving the
  wiring into `test-all.sh` broke the literal assertion; it now follows the indirection and
  additionally asserts **all four** gates are present in whatever `npm test` resolves to.

### Honest residual: `npm test` still exits 1 at zero test failures

Run 3 exited 1 solely because of 2 × `[vitest-worker]: Timeout calling "onTaskUpdate"`. This is the
third defect (D1's root cause) and it is **not fixable from this repo**: vitest 3.2.4 vendors birpc
with `DEFAULT_TIMEOUT = 6e4` hardcoded and exposes no `rpcTimeout` option. The operator explicitly
rejected `dangerouslyIgnoreUnhandledErrors` (Q1) because it would also swallow genuine unhandled
rejections, so it was not applied.

What this work **did** fix is the dangerous half: that error can no longer cause the isolation gate,
bats suite, or stray-cleanup to be silently skipped. The gate summary now proves all four ran. What
remains is a cosmetic-but-real red: a run where everything passes still reports failure.

Open options, none applied: pin/upgrade vitest to a version exposing an RPC timeout knob; reduce
worker concurrency further (6→4 was already tried and did nothing); or accept the red and gate on
the printed summary rather than the exit code. **A fully green `npm test` exit code is therefore
NOT yet achieved**, so the Plan 1 closure that #374 gates remains blocked — on a genuinely narrower
cause than when #374 was filed.
