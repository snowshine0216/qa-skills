# QPO dynamic coverage-boilerplate v5

This benchmark tests one candidate workflow for BCIN-8194: typed six-source analysis, coverage-boilerplate drafting, and review/refactor only when deterministic gates require them. It does not alter the production QA-plan template or production phase graph.

## Fixed experiment contract

- Feature: `BCIN-8194`
- Intake families: Jira, Confluence, GitHub/PR, Figma, wiki, and XF
- Frozen source SHA-256: `494820dc299a3c01c3e8eb83c2763b0c89fc02c98fb65b392d1132f45ebe00d0`
- Coverage-boilerplate SHA-256: `7900a598e3ad481ff778be8ead61808513fa5a460f6db3741b28cf2ab1f8e3a2`
- Call budget: four; `analyze` and `draft` mandatory, `review` and `refactor` conditional
- Pilot target: at most eight missing control scenarios and at least 60% weighted semantic retention
- Official score status: `unscored` until the BCIN-8194 golden obligations receive human approval

## Pilot lifecycle

Run from the repository root. Each `next` command emits the exact manifest to execute. Write the agent result to its declared `output_path`, persist runtime usage JSON when available, then complete that action. If runtime counters are unavailable, the harness estimates tokens from the persisted prompt and output and labels them `estimated`.

```sh
node skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/run.mjs prepare \
  --source-run-dir /Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator/BCIN-8194/runs/20260804T150842Z-d00df121 \
  --trial-id v5-pilot-1

node skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/run.mjs next --trial-id v5-pilot-1
node skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/run.mjs complete --trial-id v5-pilot-1 --action analyze
node skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/run.mjs next --trial-id v5-pilot-1
node skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/run.mjs complete --trial-id v5-pilot-1 --action draft
node skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/run.mjs verify --trial-id v5-pilot-1
```

Continue `next`/`complete` only when the router selects `review` or `refactor`. The fifth completion is refused.

## Semantic comparison

Semantic adjudication is external to drafting so the candidate cannot read the control. Create `semantic_verdicts.json` in the run directory only after generation. It must contain exactly one row per normalized control scenario:

```json
[
  { "reference_id": "S001", "verdict": "full", "candidate_refs": ["candidate scenario title"], "reason": "semantic match" }
]
```

Allowed verdicts are `full`, `partial`, `missing`, and `skipped`. Duplicate, missing, unknown, and non-executable control rows are rejected. Then run:

```sh
node skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/run.mjs compare --trial-id v5-pilot-1
```

When qa-plan-gap-miner produced the adjudication, bind its normalized output directly:

```sh
node skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/run.mjs compare \
  --trial-id v5-pilot-1 \
  --gap-comparison-path output/qa-plan-gap-miner/compare/<comparison>/plan_comparison.json
```

Repeat IDs are `v5-repeat-1`, `v5-repeat-2`, and `v5-repeat-3`. Repeats begin only after the pilot passes the structural and semantic target.

After all three repeat comparisons pass independently, calculate the cohort gate and its median/range metrics:

```sh
node skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/run.mjs compare \
  --cohort v5-repeat-1,v5-repeat-2,v5-repeat-3
```

The cohort command fails if any repeat fails verification or the semantic target, changes source/template identity, exceeds four calls, or leaves a completed call token-unmeasured. It reports medians and ranges for semantic verdicts, weighted retention, wall time, calls, and token totals without converting estimated usage into exact usage.

## Observability

Run directories live under `output/qa-plan-orchestrator-dynamic-template-v5/BCIN-8194/runs/`. Each one contains `run.json`, `task.json`, `trace.jsonl`, `cost_events.jsonl`, `run_report.json`, prompts, manifests, outputs, usage sidecars, deterministic validation, and semantic comparison artifacts. The dashboard at [http://127.0.0.1:4317/](http://127.0.0.1:4317/) registers the five benchmark stages and reads those files directly.
