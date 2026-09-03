# qa-plan-orchestrator

Evidence-led QA test plan generator for a Jira feature ticket.

**Agent contract:** [`SKILL.md`](SKILL.md) (do not copy it here).
**Lifecycle:** [`docs/qa-plan-testing-lifecycle.md`](../../docs/qa-plan-testing-lifecycle.md).

## In the five-skill graph

Gathers Jira / Confluence / GitHub / Figma evidence, resolves a coverage spine,
drafts scenarios, reviews, and promotes `qa_plan_final.md`. Reads and writes
[`strategy-knowledge`](../strategy-knowledge/SKILL.md). Downstream:
[`qa-browser-test`](../qa-browser-test/README.md) executes the plan;
[`qa-plan-gap-miner`](../qa-plan-gap-miner/SKILL.md) compares or mines gaps.

Eight numbered phases (0–7). The `generator` stamp selects the executed sequence: `simplified` (default) runs Dynamic-template-v5 generate after 2.5 and the clarification gate, then 4.5 / 5b / 7; `comprehensive` keeps the fifteen Current QPO steps (clarification immediately after 2.5; only 4c is conditional).

## Run

From the repo root, in this checkout:

```bash
bash skills/qa-plan-orchestrator/scripts/run.sh BCIN-1234 --request-file /tmp/operator-request.txt
bash skills/qa-plan-orchestrator/scripts/run.sh BCIN-1234 --resume
```

`--generator simplified|comprehensive` (env: `FQPO_GENERATOR`) selects the plan
generator. Unset means `simplified` (Dynamic-template-v5). `comprehensive` is
the Current QPO pipeline. A fresh run stamps CLI if present, else env, else
`simplified`, except first-entry `comprehensive` which needs CLI
`--generator comprehensive` and a non-empty `PLAN_QUALITY_ORCHESTRATOR_RECEIPT`.
Env-only `FQPO_GENERATOR=comprehensive` is refused. `--resume` and `--refine`
keep a present stamp; omit is fine; a disagreeing flag is refused. Unstamped
`--resume` in the shared prefix infers `simplified`; later-phase unstamped
`--resume` needs a new run. Unstamped finalized `--refine` infers `simplified`.

Needs `jira` on PATH (`jira-run.sh`) for Phase 1, plus this repo’s `.env`
(`JIRA_BASE_URL`, `JIRA_API_TOKEN`, `JIRA_EMAIL`). See the root README Jira
read path.

Each `SPAWN_MANIFEST:` is dispatched by the parent. On Grok, children inherit
the parent model and thinking effort
([`docs/reference/grok-subagent-dispatch.md`](../../docs/reference/grok-subagent-dispatch.md)).
Claude/Copilot honor the role pin (`haiku`/`sonnet`/`opus`). Codex uses
`.codex/agents/*.toml`.

## Benchmarks and dashboards

- Operator manual: [`docs/BENCHMARKS.md`](docs/BENCHMARKS.md)
- Map: [`docs/benchmark-map.html`](docs/benchmark-map.html)
- Offline: `npm run eval:sibling-retrieval`, `eval:defect-recall`,
  `eval:execution-contract-shadow`, and the other `eval:*` scripts in the root
  README. Then `npm run check:fixtures`.
- Error analysis: `node tools/run-dashboard/server.mjs` → http://127.0.0.1:4317
