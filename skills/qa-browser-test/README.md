# qa-browser-test

Approval-gated browser execution of a promoted QA plan.

**Agent contract:** [`SKILL.md`](SKILL.md) (do not copy it here).
**Checkpoint authoring and compatibility:** [checkpoint presentation](reference/checkpoint-presentation.md).
**Lifecycle:** [`docs/qa-plan-testing-lifecycle.md`](../../docs/qa-plan-testing-lifecycle.md).

## In the five-skill graph

Consumes `qa_plan_final.md` (and optional `qa_execution_contract.json` /
`objects_to_create.json`) from
[`qa-plan-orchestrator`](../qa-plan-orchestrator/README.md). Drives
MicroStrategy surfaces through [`strategy-test`](../strategy-test/README.md)
(lazy topic load). Writes durable unit results and knowledge-feedback probes
back toward [`strategy-knowledge`](../strategy-knowledge/SKILL.md).

## Run

From the repo root, in this checkout:

```bash
bash skills/qa-browser-test/scripts/run.sh \
  --qa-plan output/qa-plan-orchestrator/BCIN-1234/qa_plan_final.md \
  --request-file /tmp/operator-request.txt \
  --library-url https://example/MicroStrategyLibrary \
  --library-user mstr1:123456
bash skills/qa-browser-test/scripts/run.sh --resume BCIN-1234
```

Needs `@playwright/cli` and this repo’s Library credentials. Stage 9 GitHub
filing is off by default.

Each `SPAWN_MANIFEST:` is dispatched by the parent. On Grok, children inherit
the parent model and thinking effort
([`docs/reference/grok-subagent-dispatch.md`](../../docs/reference/grok-subagent-dispatch.md)).
Never paraphrase `args.task`.

## Benchmarks and dashboards

- Deterministic T1: `node skills/qa-browser-test/benchmarks/t1.mjs`
- Live eval only if `QA_BROWSER_EVAL_LIVE=1`. T2 is blocked
  (`docs/2026-06-11-qa-browser-phase2-oracle/SKIPPED.md`).
- Error analysis: `node tools/run-dashboard/server.mjs` → http://127.0.0.1:4317
- Flags: [`reference/cli-flags.md`](reference/cli-flags.md)
