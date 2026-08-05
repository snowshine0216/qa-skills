# QA-plan-orchestrator ablation v4

This benchmark compares exactly three BCIN-8194 planning arms against one frozen evidence pack:

- `control`: a byte-for-byte copy of the archived current QA-plan-orchestrator run, including its full trace and cost history.
- `template-only`: one direct planner call using the canonical template.
- `dynamic-lt5`: mandatory evidence analysis and drafting, followed by review/refactor only when deterministic gates require them. The hard budget is four calls.

The evidence snapshot must contain Jira, Confluence, GitHub/PR, Figma, wiki, and XF retrieval artifacts. Every run records `run.json.experiment` and ordinary run-trace rows so the dashboard can show arm identity, source digest, routing decisions, artifacts, calls, and errors.

BCIN-8194 remains `candidate / unscored` until a human adjudicates its obligation leaves. The smoke report must not announce a winning arm.

```bash
node skills/qa-plan-orchestrator/benchmarks/ablation-v4/run.mjs prepare \
  --source-run-dir /Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator/BCIN-8194/runs/20260804T150842Z-d00df121 \
  --trial-id <new-unique-trial-id>

node skills/qa-plan-orchestrator/benchmarks/ablation-v4/run.mjs next --run-dir <arm-run-dir>
node skills/qa-plan-orchestrator/benchmarks/ablation-v4/run.mjs complete --run-dir <arm-run-dir> --action <action>
node skills/qa-plan-orchestrator/benchmarks/ablation-v4/run.mjs score --run-dir <arm-run-dir>
node skills/qa-plan-orchestrator/benchmarks/ablation-v4/run.mjs compare --manifest-path <experiment-manifest-path>
node skills/qa-plan-orchestrator/benchmarks/ablation-v4/run.mjs verify --trial-id <trial-id>
```

`prepare` rejects an existing trial ID; it never appends into an earlier experiment. The dynamic analysis assigns stable `RISK-###` IDs and the draft must retain them, so workflow routing does not read or leak the golden.

By default `score` keeps every arm unscored. After a human approves every golden obligation, scoring requires both `--golden-path <approved-golden.json>` and an arm-specific `--coverage-path <human-coverage-mapping.json>`. The mapping must explicitly adjudicate every obligation and cite the plan scenario or traceability reference supporting each covered verdict. Every score stores both input digests; `compare` refuses mixed golden digests and never selects a hard-gate-failing arm. Only an all-scored, same-golden comparison can name a winner.
