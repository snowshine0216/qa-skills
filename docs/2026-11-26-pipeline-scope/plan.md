# Plan: pipeline scope, task-metrics contract, scorecard by pipeline

Spec: [`SPEC.md`](SPEC.md) (draft rev 1). Tasks: [`todo.md`](todo.md). Branch: `claude/scorecard-pipeline-metrics-contract-c93991`.
Base test command: `npx vitest run lib/task-metrics lib/qa-review skills/automation-review skills/jenkins skills/harness-scorecard skills/defect-verify lib/tests`.

## Architecture decisions

- **The contract lives in `lib/`.** Two or more skills use it, so `lib/task-metrics/` holds the
  schema, the validator, the writer and the cost helper. The pure parts and the I/O parts sit in
  separate modules (`schema.mjs`, `validate.mjs`, `paths.mjs` | `writeIo.mjs`, `cost.mjs`).
- **The cost helper moves; it is not rewritten.** The pure costing in the scorecard's
  `readers/usage/runCostCore.mjs` moves to `lib/task-metrics/cost.mjs`, and the scorecard re-imports
  it. Its existing tests move with it, and that is the regression net.
- **Round selection is one pure module.** `adapters/wdio-jenkins/round.mjs` maps a snapshot plus the
  parent multijob builds (with their `MSTR_PLATFORM_VERSION`) to a round keyed
  `<pipeline>@<version>`. The I/O happens in `gather.mjs`, which makes one `status` call per
  multijob's largest build. `jenkinsIo` keeps only the version parameter. Multijobs are never cases. The fixtures are the five snapshots captured live on 2026-11-26, with
  secrets removed.
- **Profiles split without moving history.** `history.legacyProfiles` is read by `history.mjs`,
  `openCalls` and the clearance code, and filtered by case `source`. No folder moves.
- **The scorecard pipeline dimension** reads `facts.pipeline` and falls back to a view-to-pipeline
  map, so legacy rows split correctly.

## Dependency graph

```text
T1 contract lib ──► T2 cost helper move ──► T7 areview writes metrics ──► T9 backfill
                                       └──► T8 defect-verify writes metrics
T3 jenkins snapshot fields ──► T4 round.mjs ──► T5 gather/run uses rounds + pending ──► T6 schedule deadline
T10 profiles split + legacy history (needs T5 for round; independent of T1)
T10b credential store in .env (needs T3 for the parameter read; touches hand/ and qa-wdio-fix-jobs localRun)
T11 scorecard taskmetrics source (needs T1) ──► T12 pipeline dim + breakdown ──► T13 TC fail frequency ──► T14 UI
T15 docs: SKILL.md ×3, AGENTS.md, METRICS-CATALOG, grok-bot.md, adoption guard (after T7, T8, T12)
T16 live checks (after all)
```

## Phases and checkpoints

1. **Foundation** (T1, T2, T3): the contract validates the owner's example with attempts; the cost
   tests pass at their new location; the snapshot carries causes and `inQueue`.
   *Checkpoint:* the base test command is green.
2. **Rounds** (T4, T5, T6, T10): the five fixture views give the expected rounds, stragglers and
   pending jobs; the five profiles validate; history still finds `afternoon` calls.
   *Checkpoint:* `run --profile grid --dry-run --no-judge` live.
3. **Metrics writers** (T7, T8, T9): the self-tests write valid records; repair and retry rounds show
   as attempt 2.
4. **Scorecard** (T11–T14): cost equals the sum of the metrics files; every areview metric shows All
   plus five pipelines; the TC frequency table renders.
   *Checkpoint:* Playwright evidence for desktop and mobile.
5. **Docs and guard** (T15), then **verify** (T16) against SPEC success criteria 1–9.

## Parallelism

T1→T2 (contract) and T3→T4→T5 (rounds) touch disjoint files, so they can run in parallel. The
scorecard work (T11+) waits for T1. Implementer subagents get one task each. The coordinator
serializes commits.

## Risks

| Risk | Mitigation |
|---|---|
| Transcript-to-agent attribution misses subagents (output_file not found in the task) | unmatched cost goes to `review_run`; the totals stay exact; a test covers a missing match |
| A parent build outside the view is unreachable or deleted | that round is `pending: unknown-parent`, the jobs are reviewed as stragglers, and a warning is printed |
| Moving the cost helper changes the scorecard's numbers | the T0 baseline (current `status --metric` cost output) is saved and compared after T2 |
| Grid's 78 jobs make runs long | the existing judge clustering and `handCheck.maxCases`; record the run's elapsed time in the T16 evidence |
| Secrets in `status` output (build parameters) | `jenkinsIo` returns only `MSTR_PLATFORM_VERSION`; a test asserts that no other parameter key leaves it or reaches the run folder |
| The credential store corrupts the owner's `.env` | only the managed block is rewritten, atomic rename, lock, a test with a real temp `.env` that has lines before and after the block |
| A password reaches argv in the fix local run (visible to `ps` on this machine) | accepted: it is the operator's machine, and the value is never logged; recorded in the spec |
| A pipeline's multijobs disagree on the version (one still on yesterday's build) | the newest version forms the round; the older parent's children are stragglers, listed with their version |
