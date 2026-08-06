# Phase 5a review-seed paired experiment

Immutable pre-phase-5a fixtures × two counterbalanced control/treatment
repetitions. Dispatch uses orchestrator spawn manifests only (no agent CLI
shell-outs).

## Commands

Requires `PHASE5A_EXPERIMENT_MODEL` (attested cohort; `unspecified` fails verify)
and `--source-root` or `config.json` `source_root` / per-run `path` (no hardcoded
machine paths).

```bash
node skills/qa-plan-orchestrator/benchmarks/phase5a-review-seed/run.mjs prepare \
  --experiment-id bcin-8194-phase5a-seed-20260806 \
  --source-root /path/to/repo-with-archived-runs

node skills/qa-plan-orchestrator/benchmarks/phase5a-review-seed/run.mjs next \
  --experiment-id bcin-8194-phase5a-seed-20260806

node skills/qa-plan-orchestrator/benchmarks/phase5a-review-seed/run.mjs complete \
  --experiment-id bcin-8194-phase5a-seed-20260806

node skills/qa-plan-orchestrator/benchmarks/phase5a-review-seed/run.mjs report \
  --experiment-id bcin-8194-phase5a-seed-20260806

node skills/qa-plan-orchestrator/benchmarks/phase5a-review-seed/run.mjs verify \
  --experiment-id bcin-8194-phase5a-seed-20260806
```

Repeat `next` (and `complete` after each outer-agent fill) until
`EXPERIMENT_COMPLETE`. Fixtures and run outputs stay under gitignored
`output/eval-harness/phase5a-review-seed/`.

## Gates

- All four treatments avoid `validation-failed`
- Aggregate treatment/control tokens and wall time ≤ 0.80
- Every pair ≤ 1.05 on tokens and time
- Blind grader actionability/citation ≥ 4 and not >0.5 below paired control
- `tokens_total = input + output` (cache diagnostic only)

Production `FQPO_PHASE5A_REVIEW_SEED` unset default flips to true only after
`verify` exits 0.
