# Eval Harness — README

## What is it?

The eval harness is a generic, parallel evaluation framework for qa-skills. It fixes three key limitations of the legacy `qa-plan-v2` benchmark:

1. **Final-draft gating only** → Now per-phase hard gates block early
2. **Invisible first-pass quality** → Now tracked as a headline metric
3. **Serial, non-isolated case execution** → Now parallel with per-case tmpdir isolation

One adapter is fully wired today: `qa-plan-orchestrator`.

`qa-browser-test` is included as an eval scaffold: it has real fixture loading,
guardrails, cases, and judge rubrics, but its benchmark adapter still uses stubbed
stage execution rather than invoking the live stage subprocesses.

## Quick start

```bash
# Repo shortcut: qa-plan-orchestrator's public eval wrapper
npm run eval

# Generic harness CLI with explicit adapter + custom case set
node lib/eval-harness/run-eval.mjs --adapter qa-plan-orchestrator --cases ./my-cases.json

# Generic harness CLI with concurrency limit
node lib/eval-harness/run-eval.mjs --adapter qa-plan-orchestrator --concurrency 4

# Generic harness CLI: remove per-case run directories after completion
node lib/eval-harness/run-eval.mjs --adapter qa-plan-orchestrator --cleanup

# Show generic harness options
node lib/eval-harness/run-eval.mjs --help
```

`npm run eval` is no longer the generic harness entrypoint. It now routes to the
qa-plan-orchestrator wrapper in `skills/qa-plan-orchestrator/scripts/run-eval-orchestrator.mjs`.
Use `node lib/eval-harness/run-eval.mjs` when you need harness-level flags such as
`--adapter`, `--concurrency`, or `--cleanup`.

Output is written to `output/eval-harness/<adapter>/<runId>/`:
- `eval_report.json` — structured results + metrics
- `eval_report.md` — human-readable summary
- `eval_report.html` — interactive dashboard

## Adapters

### qa-plan-orchestrator

Plugs the qa-plan orchestrator skill into the harness.

- **Location**: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/adapter.mjs`
- **Default cases**: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/cases.json`
- **Stages**: phase_3, phase_4a, phase_4b, phase_5a, phase_5b, phase_6, phase_7
- **Guardrails**: coverage ledger validation (phase 3), final draft validators (phase 6)
- **Judges**: custom rubrics per stage (LLM-as-judge)

### qa-browser-test

Scaffold adapter for fixture-backed qa-browser-test eval coverage.

- **Location**: `skills/qa-browser-test/benchmarks/adapter.mjs`
- **Default cases**: `skills/qa-browser-test/benchmarks/cases.json`
- **Stages**: stage_2_knowledge_retrieval, stage_3_dependency_classification, stage_4_test_plan_creation, stage_5_test_plan_review, stage_10_report_generation
- **Guardrails**: JSON validity, structure checks
- **Judges**: test plan specificity, review coverage, summary faithfulness
- **Current limitation**: `runStage()` is still stubbed, so this adapter validates prepared fixture artifacts rather than driving the live qa-browser-test pipeline end-to-end.

## Adding a new fixture

To add a test case to a skill's benchmark suite:

### Step 1: Create the fixture directory

```bash
mkdir -p skills/<skill>/benchmarks/qa-plan-v2/fixtures/<CASE-ID>
```

### Step 2: Populate fixture files

- **`task.json`** — Jira ticket metadata and run metadata
  ```json
  { "key": "CASE-ID", "current_phase": "phase_2_artifact_index", … }
  ```

- **`evidence_manifest.json`** — Records fixture integrity metadata. Use the same schema as the checked-in fixture manifests: include a top-level `generator_code_hash`, a `generated_at` timestamp, and per-file `sha256` values for the fixture contents. SHA256 values may be left empty (`""`) for synthetic fixtures.
  ```json
  {
    "generated_at": "2026-04-21T00:00:00Z",
    "generator_code_hash": "synthetic",
    "files": {
      "task.json": { "sha256": "" },
      "context/jira_issue_CASE-ID.md": { "sha256": "" }
    }
  }
  ```

- **`context/`** — Markdown documents (Confluence pages, Jira descriptions, etc.)
  - `confluence_design_CASE-ID.md`
  - `confluence_requirements_CASE-ID.md`
  - `jira_issue_CASE-ID.md`

- **`expected/` (optional)** — Golden reference output. Evaluators read from `expectedDir` (the fixture's `expected/` directory) directly — no copy step needed. For the `qa-plan-orchestrator` phase6 evaluator:
  - `golden_qa_plan.md` — golden QA plan used by `coverage_match_top` and `coverage_match_sub` guardrails
  - `label_map.json` (optional) — fixture-level heading alias overrides, e.g. `{ "e2e": "end to end" }`

### Step 3: Register in cases.json

Add an entry to `skills/<skill>/benchmarks/qa-plan-v2/cases.json`:

```json
{
  "id": "CASE-ID",
  "fixture": "skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/fixtures/CASE-ID",
  "suite": "regression|capability",
  "expected_verdict": "pass|fail",
  "max_rounds": 2,
  "tags": ["user_facing", "sparse_context", …]
}
```

**`max_rounds` (optional):** Overrides the per-stage `maxRounds` value defined in the adapter for every retryable stage in this case. Useful for capping retry budgets on known-flaky fixtures or granting extra rounds to difficult cases without changing the adapter defaults. Non-retryable stages (`retryable: false`) are always capped at 1 round regardless of this field.

## Adding a new adapter

To plug a new skill into the harness:

### Step 1: Implement defineAdapter

Create `skills/<skill>/benchmarks/adapter.mjs`:

```javascript
import { defineAdapter } from '../../../lib/eval-harness/index.mjs'

export const defaultCasesPath = '…/cases.json'

export const adapter = defineAdapter({
  name: 'my-skill',
  version: '1.0.0',

  stages: [
    { id: 'stage_1', retryable: true, maxRounds: 3 },
    { id: 'stage_2', retryable: true, maxRounds: 3 },
  ],

  async loadCase({ caseDef, fixtureDir, runDir }) {
    // Copy fixture into runDir, set up any preconditions
  },

  async runStage({ stageId, runDir, featureId, round }) {
    // Execute one stage (typically spawns a subprocess)
    // Return { stageId, ok, durationMs, tokens, artifacts, guardrails, judge, … }
  },

  guardrails: {
    stage_1: [
      { id: 'output_exists', check: async ({ runDir }) => ({ ok: … }) },
    ],
  },

  judges: {
    stage_2: {
      rubrics: [
        { dimension: 'clarity', rubricPath: 'rubrics/clarity.md', weight: 0.5 },
      ],
    },
  },

  gates: {
    stage_1: ['output_exists'],  // Hard gates — block case if any fail
    stage_2: [],                  // Observability only
  },
})
```

### Step 2: Register in run-eval.mjs

Update `lib/eval-harness/run-eval.mjs` adapter map:

```javascript
const map = {
  'qa-plan-orchestrator': '…',
  'qa-browser-test': '…',
  'my-skill': join(REPO_ROOT, 'skills/my-skill/benchmarks/adapter.mjs'),
}
```

## Output format

Each run produces:

- **JSON** (`eval_report.json`) — full structured results
  - All case verdicts, stage-by-stage results
  - Metrics: pass_rate, first_pass_quality, quality_score, overall_judge, costs

- **Markdown** (`eval_report.md`) — human-readable summary
  - Aggregate metrics table
  - Per-case verdict summary
  - Cost breakdown

- **HTML** (`eval_report.html`) — interactive dashboard
  - Metric sparklines
  - Case-by-case detail view
  - Judge dimension heatmaps

## Environment variables

Control judge behavior and timeouts:

```bash
# Enable LLM-as-judge (default: stub mode for fast iteration)
ENABLE_LLM_GRADER=true npm run eval

# Judge bridge: 'copilot' | 'claude' (default: 'copilot')
LLM_GRADER_BRIDGE=claude npm run eval

# Judge timeout per dimension (ms, default: 60000)
LLM_GRADER_TIMEOUT_MS=120000 npm run eval
```

Stub mode uses synthetic scores for development.

If `ENABLE_LLM_GRADER=true` is set and `--judge-mode` is omitted, the CLI switches to
`dispatch` mode automatically so adapter-provided judge results are preserved. Pass
`--judge-mode stub` explicitly if you need to force stub mode while the env var is set.

Today, real judge output is fully wired for the `qa-plan-orchestrator` adapter. The
`qa-browser-test` adapter already defines rubric metadata, but its stage execution remains
fixture-backed until subprocess wiring is added.
