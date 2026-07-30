# BACKTEST — the stratified 5, and what to do with the numbers

**Model: Opus, and SUPERVISED. This is not a session you queue.** The pipeline halts at every
`SPAWN_MANIFEST` waiting for the orchestrating agent to dispatch a subagent, so a run is a
conversation, not a job. Budget ~10 h across ~6 sittings including the pilot already done.

---

This is the **last open item of [`plans/2026-07-26-run-trace-observability.md`](../../../plans/2026-07-26-run-trace-observability.md)**.
Everything else in that plan has shipped. Its predecessor prompt,
[`after-s11-part1.md`](after-s11-part1.md), had four sections; **§1–§4 are all done** and merged as
[PR #504](https://github.com/xuyin_mstr/qa-skills/pull/504) at VERSION `0.15.73.0`. Do not re-read
that file's §1–§4 as work — read it only for its landmine list, which is still accurate and still
expensive to rediscover.

What changed under you since the backtest was first scoped, and all of it helps:

- **Tests now actually run before a push.** `.githooks/pre-push` executes the four CI-scope
  directories on every `git push`. Install it once on this machine: `npm run hooks:install`.
- **The trace ratchet exists and is green** (`npm run ratchet:trace`). If a backtest run makes it
  red, a spawn site lost its `runDir` or a dispatch escaped its bracket — that is a real finding
  about the pipeline, not ratchet noise.
- **The dashboard shows annotations across every run**, tags annotated runs, and orders newest-first.
  You will be looking at it constantly during this work; that is what the ordering change was for.

## Read first

- [`after-s11-part1.md`](after-s11-part1.md) — **the landmine list only.** `main` moves several times
  a day, the NUL-byte Edit/Write trap has now fired three times, `viewModel.mjs` is inside the purity
  gate and is where `main` conflicts.
- [`docs/handoffs/2026-07-30-after-s11-part1.md`](../../handoffs/2026-07-30-after-s11-part1.md) —
  what §1–§4 actually landed, with the evidence.
- `skills/qa-plan-orchestrator/SKILL.md` lines 64, 81, 87 — the exact contracts for
  `--reuse-evidence-from` and `--request-file`. Read them; both change what the cohort measures.

## Work location

Cut a worktree from `origin/main`. A fresh worktree has no `node_modules` and every suite fails
without it:

```bash
ln -s /Users/xuyin/Documents/Repository/qa-skills/node_modules node_modules
```

Node 22+ via nvm. Use `git -C <worktree>` and absolute paths for **every** command — the shell
working directory silently resets to the main checkout.

---

## The cohort

Five features, chosen for variance across feature type (parity-port / new-surface / enhancement) and
size (37–190 scenarios). What is on disk today, measured:

| Feature | Plan runs on disk | Note |
|---|---|---|
| `BCIN-8171` | 2 | one finalized 2026-07-14; **one paused and resumable** — see below |
| `BCIN-8038` | 1 | |
| `BCVE-8234` | 1 | |
| `BCED-4819` | 3 | |
| `BCIN-8337` | 5 | the most re-planned feature in the set |

**`BCIN-8171` run `20260729T032131Z-ea228563` is paused at `phase_2_artifact_index`,
`overall_status: in_progress`, `finalized_at: null`.** Open it in the dashboard **before** deciding
whether to resume or restart it. Resuming saves an hour; restarting gives the cohort a run whose
every phase executed under one VERSION. Decide on what the dashboard shows, not in advance.

## Three things that change what you measure

1. **`--request-file` — pass it on all five, or on none.** It captures the operator's verbatim
   request, and `parseRawRequestText` then seeds `seed_confluence_url` and `supporting_issue_keys`
   from it. That is a behavioural difference, not a metadata one: mixing stratifies the cohort on
   the instrumentation instead of on the feature. First capture wins, so a later invocation cannot
   replace it.
2. **`--reuse-evidence-from <run-id|latest>` is what the backtest wants.** Re-fetching jira,
   confluence and figma measures the fetchers, not the pipeline being calibrated. GitHub change
   impact, sibling retrieval and wiki retrieval are **always** re-run — the first moves between runs
   and feeds the phase-3 risk gate, and the other two are the thing being measured. The reuse is
   stamped into `run.json` and `run_report.json` (`evidence_reused_from`, `evidence_reuse`), so a
   cohort can never mistake a carried-forward run for a full one.
3. **The dashboard aggregates by feature key**, so each backtest feature is one row carrying both its
   plan run and any browser run against it. Start the board before the first run, not after:
   `node tools/run-dashboard/server.mjs` (port 4317, also a `.claude/launch.json` entry).

## Watch the VERSION churn — this is the real constraint

`main` took **7 commits during the ~1 h of #496**, two of them VERSION bumps. A five-run cohort at
ONE version is a genuine constraint on a tree moving this fast.

**Check `VERSION` between runs, not only at the end.** If it moves mid-cohort you have two runs that
cannot be compared, and you will not find out until the cohort key fails to match — after ten hours
of work. The cheap defence is a note of `cat VERSION` beside each run id as you go.

## Verify

Five runs finalized at ONE version with `version_drifted: false` · all five admitted to the metrics
population (`node lib/run-trace/cli/runTrace.mjs index`) · **the cohort key is shared** — if it is
not, the runs spanned a VERSION bump and the cohort is not a cohort · screenshot the L0 board
filtered to the five.

The board is now ordered newest-first, so the five will be at the top while the work is live. Use the
feature filter box (`?feature=BCIN-8`) rather than scanning.

## Annotate as you go — the store finally pays for itself

There is now a consolidated Annotations panel on L0 and a tag on every annotated run. During a
supervised ten-hour run you will notice things you will not remember at the end. Annotate them
against the run, with the closed `note | error | blocker` vocabulary, and the panel becomes the
session's own log — the one artifact of this backtest that survives it.

That log is also **labelled data**. `lib/eval-harness` now has a real consumer
(`npm run eval:self-citation`), and the plan's own note stands: an operator's verdict in a closed
vocabulary is what a judge can score against. Do not wire annotations into the harness's gates on
this pass — whether a run should fail because someone annotated it is still a policy nobody has made.

---

## Also open, and NOT part of the backtest

Recorded in `TODOS.md` under *"Surfaced by the after-S11 pass (v0.15.73.0)"*. None blocks the
backtest; all four are cheaper to fix than to rediscover.

1. **`skills/qa-plan-orchestrator/scripts/test/` is outside every automated scope.** Two tests merged
   red there and nothing noticed ([#502](https://github.com/xuyin_mstr/qa-skills/issues/502), fixed by
   #503 and closed). Neither the dormant CI job nor the pre-push hook runs that directory. Widening
   needs a measurement first — 462 files, many spawning subprocesses.
2. **`skills/qa-plan-gap-miner/scripts/test/` flakes under concurrent load** — four full-suite runs
   gave 0, 0, 4 and 7 failures, every one a timeout, all passing in 3 s run alone. Fix the timeouts
   or route those suites through `test-support/spawnResilient.mjs` **before** anyone proposes
   widening the hook scope.
3. **`/api/index` rebuilds the whole annotation digest per request.** Free at one annotation file;
   a full walk regardless. Relevant if the backtest generates hundreds of annotations — which it
   should.
4. **The dashboard page has no automated test.** 1700+ lines of rendering logic verified by looking
   at it. The column that landed off-screen during #504 was caught by eye, not by a test.

## Ship

End with `/ship`.

## Next command to run

```bash
node tools/run-dashboard/server.mjs
```

Then open `http://localhost:4317/?feature=BCIN-8171` and look at the paused run before deciding
anything.
