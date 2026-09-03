# Clarification recall campaign v1

Frozen, env-gated evaluation of whether analysis *proposes* labeled blocking
clarification items (recall) without asking exploratory, documentation, or
feasibility rows (precision). Distinct scoring identity from the always-on
contract suite and from `plan-quality/golden-backtest-v1`.

```bash
npm run eval:clarification-recall
CLARIFICATION_RECALL_CORPUS_GATE=1 npx vitest run \
  skills/qa-plan-orchestrator/scripts/test/benchmarks/clarificationRecall.test.mjs
```

## Roles

| Key | Role | Scored |
| --- | --- | --- |
| BCED-5432 | training (parity-port) | yes |
| BCVE-6124 | training (net-new) | yes |
| BCED-5250 | training (enhancement) | yes |
| BCIN-9016 | sealed holdout | evaluator-only labels |
| BCFR-4963 | canary | visible, unscored |

## Planner-visible allowlist

`frozen-inputs/<KEY>/inputs/` may contain only:

- `feature.json`
- `jira.md`
- `confluence.md`
- `spine.json`
- optional `github_diff.md`

Forbidden: knowledge snapshots, `qa_plan_final.md`, sealed labels, post-cutoff
defect keys. Holdout `inputs/` must not contain sealed tokens.

No script may write `cases.json` or `sealed/classification.json`.
