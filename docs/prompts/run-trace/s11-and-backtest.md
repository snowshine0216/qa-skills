# S11 and the BACKTEST — the last two items of the run-trace plan

**Model: Opus for S11 §1, which decides where a test run is triggered and therefore what the ratchet
is worth. §2 and §3 are well-specified enough for Sonnet. The BACKTEST is supervised and is not a
session you queue.**

---

These are the only two items of [`plans/2026-07-26-run-trace-observability.md`](../../../plans/2026-07-26-run-trace-observability.md)
(revision 3) that have never had a prompt. Everything else in that plan is merged: S0–S7, S9-minimal,
S10, the pilot, the S9 leftovers ([PR #491](https://github.com/xuyin_mstr/qa-skills/pull/491)) and
the dashboard-enhancements pass ([PR #493](https://github.com/xuyin_mstr/qa-skills/pull/493), VERSION
`0.15.69.0`).

**Do §1 before the BACKTEST.** Everything else here is independent and can be done in any order, or
skipped.

## Read first

- [`plans/2026-07-26-run-trace-observability.md`](../../../plans/2026-07-26-run-trace-observability.md)
  § *S11* (line ~614) and § *BACKTEST* (line ~622) — four sentences each; this file is the rest.
- [`leftovers-after-dashboard-enhancements.md`](leftovers-after-dashboard-enhancements.md) — its §1
  and §2 are open and are **worth more than anything here**. If you only have one session, spend it
  on that file's §1.
- [`tools/run-dashboard/README.md`](../../../tools/run-dashboard/README.md) — what the dashboard now
  shows, which is how you will read the backtest's output.

## Work location

Cut a worktree from `origin/main`. A fresh worktree has no `node_modules` and every suite fails
without it:

```bash
ln -s /Users/xuyin/Documents/Repository/qa-skills/node_modules node_modules
```

Node 22+ via nvm. Use `git -C <worktree>` and absolute paths for **every** command — the shell
working directory silently resets to the main checkout.

---

## S11 §1 — Decide where tests run, before writing another ratchet

**The plan's framing is still exactly true, and it is the whole point of S11.** Blind spot 6:

> 417 qpo unit tests exist and this bug still shipped — and there is no CI to run them. The only
> workflow is `release.yml` on `v*` tags, with no test step. A ratchet test is only a mitigation if
> something runs it.

Verify it has not changed:

```bash
ls .github/workflows/                                  # release.yml, and nothing else
grep -l 'npm test\|vitest' .github/workflows/*         # no match
ls .husky .githooks 2>/dev/null                        # no hooks
```

```
release.yml
(no match)
(no such directories)
```

So the repo has ~15,000 tests and **nothing automatically runs any of them.** That is the finding.
Adding a sixth ratchet before fixing it adds a check nobody runs.

**The decision is between three, and the plan deliberately did not make it:**

| Where | Cost | What it actually catches |
|---|---|---|
| `run.sh` preflight | pays on every skill invocation, and the skills are the hot path | only what a skill run touches; a library change ships unchecked |
| git pre-push hook | free, local, **trivially bypassed** with `--no-verify` and invisible when it is | most accidental breakage; nothing from a machine without the hook installed |
| a real CI job | needs the workflow written; runs on someone else's machine | everything, including the load-flakiness listed under Landmines |

**Recommendation, and say so out loud in the PR rather than quietly picking:** CI, scoped narrowly at
first. The full `npm test` takes ~18 min on a loaded host and its subprocess suites are load-flaky by
construction (see Landmines), so a job that runs everything will be red often enough to be ignored —
which is worse than no job.

**Pick the scope on the measurement, not on the directory name.** Measured on this tree:

| Scope | Files | Tests | Wall clock | Flakes seen |
|---|---|---|---|---|
| `npm test` (everything) | 1261 | ~14,900 | ~18 min loaded | 25 files under load, 2 real |
| `lib/ tools/` | 163 | 2359 | **~250 s** | 2 (`resolveRunDirCli`, `findingsSync` — both spawn subprocesses) |
| `lib/run-trace/tests/ tools/run-dashboard/tests/` | 46 | 887 | **~67 s** | 0 across many runs |

The obvious-looking scope — "just `lib/` and `tools/`" — is **not** flake-free. Flakiness here is a
property of *spawning subprocesses under load*, not of a directory, so the selector that actually
holds is "suites that do not shell out". The third row is that set today, and it is where a first CI
job should start.

**Do NOT** put the full suite in CI on the first pass, and do not assume a directory is clean because
it sounds like library code. A red-by-default job trains people to ignore it, and that is harder to
undo than not having one.

**Verify:** the chosen trigger **demonstrably fires** — push a branch with a deliberately broken
assertion and show it caught, then remove it · the job's wall-clock is stated in the PR · if you
chose a hook, state in the PR that `--no-verify` bypasses it silently.

## S11 §2 — The trace ratchet, once §1 gives it a trigger

**What it must assert:** every `dispatchPhase` branch and every spawn site emits a trace record.
Since #493 the record set is **six** kinds, not five — `stage, step, io, llm, gate, invocation` — and
`invocation` is emitted from `beginPhaseTrace` / `beginStageTrace`, so a new dispatch branch that
skips the trace bracket now loses parameters as well as lifecycle.

**Infrastructure already exists.** `test-support/qpo-ratchet/` is a full AST-based ratchet with
`--scope qpo | qbt`, a baseline, pruning, and a gate test per scope. A `trace` scope is a third entry
in `scopes.mjs`, not a new tool. Read `qbt-ratchet/baseline.json` and
`test-support/tests/qbtRatchetGate.test.mjs` for the shape.

**Verify:** the ratchet **demonstrably fails when a trace call is removed** — delete one
`appendTrace` call, show it red, restore it, show it green. That specific demonstration is the plan's
own wording and it is the only evidence the ratchet works.

## S11 §3 — One eval-harness case, and a correction worth carrying

**`lib/eval-harness/` exists and is substantial.** Four handoffs and the first draft of
`leftovers-after-dashboard-enhancements.md` recorded blind spot 8 as *"no `lib/eval-harness`
consumer exists"*, which reads as "the harness does not exist". It does:

```bash
ls lib/eval-harness/                    # judge, metrics, gates, guardrails, runCase,
                                        # runBatch, reporter, cost, adapter, schema — each tested
grep -rl 'annotation\|run-trace\|run_report\|trace.jsonl' lib/eval-harness/    # nothing
```

What is missing is **wiring**, not the harness. Outside its own directory the only files mentioning
it are docs, plans and the CHANGELOG — no production code imports it.

The plan asks for one case: **retrieval self-citation** (S10 finding #8). Two things now make that
cheaper than when it was written — the `invocation` record carries the resolved parameters a phase
ran with, and the annotation log carries an operator's own verdict in a closed
`note | error | blocker` vocabulary, which is labelled data a judge can score against.

**Do NOT** wire annotations into the harness's gates on this pass. One case, scored, reported. The
gate question ("should a run fail because someone annotated it") is a policy decision nobody has
made, and answering it silently inside an eval case is the wrong place to make it.

## BACKTEST — the stratified 5

**Its blocker is gone.** `leftovers-after-s9.md` said to fix the completeness false positive first,
or the zero-point cohort would be established against a gate known to over-report. #491 did that.

Re-run five features chosen for variance across feature type (parity-port / new-surface /
enhancement) and size (37–190 scenarios). Candidates from the plan: `BCIN-8171`, `BCIN-8038`,
`BCVE-8234`, `BCED-4819`, `BCIN-8337`.

**Nothing was discarded by the reorder.** `qa-plan-orchestrator/BCIN-8171` run
`20260729T032131Z-ea228563` is on disk, `in_progress`, paused at phase 2.5, and resumable. Look at it
in the dashboard before deciding whether to resume or restart.

**Three things changed under it since the plan was written, and all three help:**

1. **`--request-file` exists.** Pass the operator's verbatim request on every backtest run. It is
   the one field that says why a run exists, and a cohort whose runs cannot state their own ask is
   much harder to read a year later. Note the behavioural consequence documented in the v0.15.69.0
   CHANGELOG entry: with a prompt present, `parseRawRequestText` seeds `seed_confluence_url` and
   `supporting_issue_keys` from it, so **either pass it on all five or none** — mixing would
   stratify the cohort on the instrumentation instead of on the feature.
2. **`--reuse-evidence-from` exists** and is what the backtest wants: re-fetching measures the
   fetchers rather than the pipeline. GitHub change impact, sibling retrieval and wiki retrieval are
   always re-run.
3. **The dashboard now aggregates by feature key**, so each backtest feature is one row carrying both
   its plan run and any browser run against it.

**Cost, stated plainly:** ~10 h across 6 supervised sessions including the pilot already done. The
pipeline halts at every `SPAWN_MANIFEST` waiting for a dispatch. This is a session you sit with, not
a job you queue, and it is the single most expensive item left in the plan.

**Verify:** five runs finalized at ONE version with `version_drifted: false` · all five admitted to
the metrics population (`runTrace.mjs index`) · the cohort key is shared — if it is not, the runs
spanned a VERSION bump and the cohort is not a cohort · screenshot the L0 board filtered to the five.

## Landmines that have cost real time

- **Known-red on main, NOT yours:** `runPhase2_5` matching-digest and `featureKeyedBacklink` fail
  deterministically. Many more suites are **load-flaky**, and the set is wider than the skills tree:
  qa-plan-gap-miner `run.*`, defects-analysis `orchestrate.integration`, various qa-browser-test
  `runStage*`, and — measured while writing this file — `lib/run-trace/tests/resolveRunDirCli` and
  `lib/strategy-test/tests/findingsSync`. Under a full `npm test` on a busy host, 25 files failed;
  run alone the gap-miner suite is 146/146 in 24 s against 133 s shared. **Every one of them spawns a
  subprocess.** This is the single most important fact for S11 §1: a CI job running the full suite —
  or even all of `lib/` — will be red for reasons that are not regressions. Prove any suspected
  regression against a **detached worktree at your branch point**, never `git stash`.
- **Touching any `skills/qa-browser-test/` file can make a qbt ratchet baseline entry compliant**,
  failing `qbtRatchetGate.test.mjs` with *"baseline.json has already-compliant entries"*. The fix is
  what its own message prints: `npm run ratchet:qbt -- --update`.
- **`skills/qa-browser-test/SKILL.md` has a 620-line ratchet** and is at the ceiling. Adding
  documentation there means finding a line to give back.
- **The Edit/Write tools convert a typed ``\u0000`` escape into a literal NUL byte**, which
  `lib/tests/source-hygiene.test.mjs` rejects. This has now fired **three times**, twice while
  writing the warning about it. Build such strings programmatically
  (`String.fromCharCode(92) + "u0000"`) instead of typing them.
- **`lib/run-trace/dashboard/viewModel.mjs` is inside the purity gate**, transitively — no `node:fs`,
  `process.env`, `Date.now()` or `new Date()` in it or anything it imports.
- **`viewModel.mjs` is where main conflicts.** #493 hit one there against a guard main landed in the
  same function. Resolve by keeping both rather than taking a side.
- **Another session works in the main checkout**, and `main` moves several times a day. Do not commit
  there, do not reset it. Expect `VERSION` and `CHANGELOG.md` conflicts and rebump past whatever
  version they took.
- **`knowledge/raw/.gitignore` is `*`** — anything collected there is untracked and dies with a
  worktree. Rescue with `rsync -a --ignore-existing` before removing one.

## Ship

End with `/ship`.
