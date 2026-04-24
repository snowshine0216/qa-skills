# Eval Harness — Design & Implementation Plan

> Generic, parallel, multi-skill evaluation harness for qa-skills. First consumers:
> `qa-plan-orchestrator` and `qa-browser-test`. Built on the playbook in
> <https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents>.

## 1. Why this exists

The existing `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/` harness is solid
but skill-specific, sequential, observability-only on a critical axis, and seeded
with a single user-facing fixture (BCIN-7289). Three concrete limitations:

1. **Final-draft-only gating.** Per-phase validators for phase 3/4a/4b/5a/5b run
   but never fail the case. Only the four final validators on phase 6 output block
   the case verdict.
2. **First-pass quality invisible.** `round1_ok`, `rescue`, `exhausted` already
   exist inside `benchmark.json.round_headlines`, but the top-line `pass_rate`
   metric treats a round-3 rescue identically to a clean round-1 pass.
3. **Serial per-case execution.** `run-eval.mjs` iterates `cases.json` with
   `for (const caseDef of cases)`; one failing case blocks the next's wall-clock
   progress and carries side-effects across runs if fixtures aren't isolated.

Plus: `qa-browser-test` has no eval harness at all (only
`wikiRetrieval.bced4945.eval.test.mjs`), and the qa-plan-orchestrator fixture set
is a single user-facing ticket — no non-UF, no negative, no edge coverage.

## 2. Non-goals

- Not rewriting `run-eval.mjs`. The v2 harness stays usable.
- Not building a model-agnostic benchmark DB. Reports go to `eval_report.{json,md,html}` — all three formats are implemented.
- Not replacing cost-tracker. `lib/cost-tracker` already does tokens + cost;
  the harness consumes its output.

## 3. Architecture

### Library layout

```
lib/eval-harness/
├── index.mjs           # public exports
├── schema.mjs          # JSON schemas for CaseDef, Adapter, StageResult, CaseReport
├── adapter.mjs         # defineAdapter(…) validator + lookup
├── isolation.mjs       # allocIsolatedRunDir, sanitizeEnv, cleanupRunDir
├── guardrails.mjs      # runGuardrails(stageId, runDir, specs) — code-based
├── judge.mjs           # runJudges(stageId, runDir, rubrics) — decomposed LLM-as-judge
├── gates.mjs           # evaluateGates(stageResults, policy) — hard/soft policy
├── metrics.mjs         # firstPassQuality, qualityScore, passAtK, passCaretK, aggregateCost
├── runCase.mjs         # runCase(adapter, caseDef, opts) — single case end-to-end
├── runBatch.mjs        # runBatch(adapter, cases, opts) — parallel + isolated
├── reporter.mjs        # writeReport(results, outDir) — JSON + MD + HTML
└── tests/
    ├── schema.test.mjs
    ├── adapter.test.mjs
    ├── isolation.test.mjs
    ├── guardrails.test.mjs
    ├── judge.test.mjs
    ├── gates.test.mjs
    ├── metrics.test.mjs
    ├── runCase.test.mjs
    ├── runBatch.test.mjs
    └── reporter.test.mjs
```

### Types (conceptual — enforced by `schema.mjs`)

```js
// CaseDef — one row in cases.json
{ id: 'BCIN-7289', fixture: 'fixtures/BCIN-7289', tags: ['user_facing'], expected_verdict: 'pass' }

// SkillAdapter — each skill exports one
{
  name: 'qa-plan-orchestrator',
  version: '1.0.0',

  // Ordered stages the adapter will drive
  stages: [
    { id: 'phase_3_coverage_mapping',  retryable: true,  maxRounds: 3 },
    { id: 'phase_4a_subcategory_draft', retryable: true,  maxRounds: 3 },
    { id: 'phase_6_quality_refactor',   retryable: true,  maxRounds: 3 },
    // …
  ],

  // Called once per case before any stage runs
  async loadCase({ caseDef, fixtureDir, runDir }) { /* stage fixture into runDir */ },

  // Runs one stage (usually a subprocess). Returns StageResult.
  async runStage({ stageId, runDir, featureId, round, ctx }) {
    return {
      stageId,
      ok, durationMs,
      tokens: { input, output, total, cache_read, cache_creation },
      toolCalls: [{ tool, params, ok }],        // optional
      turns: 4,                                  // optional
      artifacts: ['context/coverage_ledger_BCIN-7289.md'],
      raw: { /* stderr snippets, exit code */ }
    }
  },

  // Code-based guardrails per stage. Each returns { id, ok, failure? }
  guardrails: {
    phase_3_coverage_mapping: [
      { id: 'ledger_exists',         check: ctx => fileExists(ctx) },
      { id: 'all_sections_present',  check: ctx => requiredSections(ctx) },
      { id: 'no_orphan_features',    check: ctx => orphanCheck(ctx) },
    ]
  },

  // LLM-as-judge rubrics per stage. Decomposed: one call per dimension.
  // Each stage value is { rubrics: [...] } — NOT a plain array.
  // runCase spreads the stage value into runJudges({ stageId, runDir, mode, ...stageValue })
  // so the rubrics key must be present for runJudges to pick it up.
  judges: {
    phase_4a_subcategory_draft: {
      rubrics: [
        { dimension: 'scenario_concreteness', rubricPath: 'rubrics/concreteness.md', weight: 0.4 },
        { dimension: 'coverage_breadth',      rubricPath: 'rubrics/breadth.md',      weight: 0.3 },
        { dimension: 'edge_case_depth',       rubricPath: 'rubrics/edge.md',         weight: 0.3 },
      ]
    }
  },

  // Gate policy — which guardrails block the case verdict.
  // This is the fix for limitation #1. Per-phase failures become hard gates.
  gates: {
    phase_3_coverage_mapping: ['ledger_exists', 'all_sections_present'],
    phase_4a_subcategory_draft: [],     // observability only
    phase_6_quality_refactor: ['xmind_hierarchy', 'executable_steps', 'final_layering', 'e2e_minimum'],
  }
}

// StageResult — one per stage per round
{ stageId, round, ok, durationMs, tokens, toolCalls, turns, artifacts,
  guardrails: [{ id, ok, failure? }], judge: { scores: {...}, overall: 0.82 } }

// CaseReport — one per case
{ caseId, verdict: 'pass'|'fail'|'error', reason?: 'hard_gate'|'exhausted'|'error',
  stages: [StageResult], metrics: {
    first_pass_quality: 0.83,    // NEW — top-line
    quality_score: 0.92,          // clean=1.0, rescue=0.5, exhausted=0
    overall_judge: 0.78,
    total_cost_usd: 0.42,
    total_duration_ms: 312000,
    total_tokens: { input, output, total },
  } }

// BatchReport
{ adapter: 'qa-plan-orchestrator', cases: [CaseReport],
  aggregate: { pass_rate, first_pass_quality_mean, quality_score_mean, overall_judge,
               rescued_count, exhausted_count, cost_mean, p95_latency_ms,
               judge_mean_by_dimension: {...}, suite_breakdown: {...} } }
```

### Limitation fixes — mapped

| Limitation | Where fixed |
|------------|-------------|
| Per-phase failures → hard gates | `gates.mjs` + adapter `gates` field. Default adapters promote selected validators (ledger_exists, all_sections_present, final 4). |
| First-pass quality top-line | `metrics.firstPassQuality(stages)` — appears as headline in all reports. Case-level `quality_score` penalizes rescues (0.5x) and exhaustion (0.0x) so round-3 rescues are not equivalent to clean passes. |
| Parallel + isolated cases | `runBatch` uses a p-limit pool (concurrency = `os.cpus().length - 1`, env-overridable). `isolation.allocIsolatedRunDir` creates a per-case tmpdir under `output/eval-harness/<adapter>/<runId>/<caseId>/`, copies fixture, sanitizes env. |
| Fixture coverage | Add 3 synthetic qa-plan-orchestrator fixtures (`non_user_facing_api`, `sparse_context_edge`, `no_test_surface_negative`), plus 1 qa-browser-test skeleton fixture. |

## 4. Anthropic-playbook alignment

- **Grade outcomes, not paths.** Guardrails check artifacts; `toolCalls` is logged for
  transcripts but not gated on order.
- **Code-based + model-based graders.** Both run every case. Code-based gate. LLM-as-judge
  observes + scores.
- **Decomposed rubrics.** Each dimension is an independent LLM call, not one aggregate.
- **Escape hatch.** Every judge rubric includes an explicit `"unknown"` option.
- **Environment isolation.** Clean tmpdir per case. No shared state between cases.
- **pass@k and pass^k.** `metrics.passAtK` and `metrics.passCaretK` compute both from
  the per-case verdicts when `N_TRIALS > 1`.
- **Transcript review.** Every case writes `<runDir>/eval/transcript.json` (stage-by-stage
  tool calls + durations) plus `artifacts` links — reviewable without re-running.
- **Regression vs capability.** `cases.json` has a `suite` tag: `regression | capability`.
  Reporter splits the headline metric by suite.

## 5. Adapter integration

### qa-plan-orchestrator adapter

- Lives at `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/adapter.mjs`.
- Reuses existing `perPhase/phase*.mjs` evaluators for guardrails (wrapped: convert
  `validators` array into `{ id, ok, failure }` records).
- Reuses existing `spawnLlmGrader` for judges (normalize its 1-5 rubric scores into
  the harness's 0-1 judge scale and derive `overall`).
- Reuses existing fixture staging (copies `fixtures/<id>` into runDir).
- New gate policy declares per-phase hard gates.
- `benchmarks/qa-plan-v2/run-eval.mjs` stays as-is; new entrypoint
  `benchmarks/qa-plan-v2/run-eval-harness.mjs` drives via `lib/eval-harness/runBatch`.

### qa-browser-test adapter

- Lives at `skills/qa-browser-test/benchmarks/adapter.mjs` (directory is new).
- Stages: `stage_2_knowledge_retrieval`, `stage_3_dependency_classification`,
  `stage_4_test_plan_creation`, `stage_5_test_plan_review`, `stage_10_report_generation`
  (skip orchestrator-driven stages 6/7/11 for automated eval — they require browser + user).
- Initial guardrails: `objects_to_create.json is valid`, `test_progress.md has all scenarios`,
  `final_report.md structure`.
- Initial judge dimensions: `test_plan_specificity`, `review_coverage`, `summary_faithfulness`.
- First fixture: derived from existing `wikiRetrieval.bced4945.eval.test.mjs` data.

## 6. Fixture expansion (qa-plan-orchestrator)

> **Retired (v0.11.1.0):** `NUF-0001`, `EDGE-0001`, and `NEG-0001` were created as
> planned and then retired. They depended on guardrails (`xmind_hierarchy`,
> `executable_steps`, `final_layering`, `e2e_minimum`) that were removed during the
> phase6 evaluator simplification. The active fixture set is `BCIN-7289`,
> `BCFR-3801`, and `BCIN-976` (see `cases.json`).

Originally planned fixtures:

| New fixture | Suite | Purpose |
|-------------|-------|---------|
| `NUF-0001` (non-user-facing API) | capability | Backend-only feature — no UI scenarios. Stresses `Compatibility` / `Permissions` layers over `User Journeys`. |
| `EDGE-0001` (sparse context) | capability | Only Jira summary + 1 Confluence page. Stresses phase 3 graceful degradation. |
| `NEG-0001` (no test surface) | regression | Ticket whose scope is purely docs — expected verdict `fail` on `e2e_minimum`. Proves negative gate. |

Each fixture ships:
- `task.json` with `current_phase: phase_2_artifact_index`
- `evidence_manifest.json` (pins generator hash)
- `context/*.md` (synthetic but realistic)
- `expected/` optional golden draft

## 7. Execution plan (implementation order)

1. **Design doc** — this file. ✅
2. **Scaffold** `lib/eval-harness/` + type fixtures.
3. **TDD pure modules in parallel** (no I/O, trivially testable): `schema`, `guardrails`, `gates`, `metrics`, `adapter`, `judge` (stub mode only). Dispatch 2–3 subagents.
4. **Orchestration**: `isolation`, `runCase`, `runBatch` (I/O-at-edges, small integration tests).
5. **Reporter**: `reporter` (pure given results; snapshot test for HTML).
6. **Adapter A**: qa-plan-orchestrator adapter (thin wrapper over existing `perPhase/*`).
7. **Adapter B**: qa-browser-test adapter skeleton (stages 2–5, 10).
8. **Fixtures**: 3 new synthetic qa-plan-orchestrator cases + 1 qa-browser-test.
9. **Top-level**: `npm run eval -- --adapter qa-plan-orchestrator` + `docs/eval-harness.md` README.
10. **Verify**: `npm test` green; dry-run eval shows headline metrics.

## 8. Risks & mitigations

- **LLM calls in tests** → judge has `stub` bridge; default in tests. Manifest bridge only with `ENABLE_LLM_GRADER=true`.
- **Long-running case bleeding state** → isolation module creates fresh runDir per case; concurrency pool bounds wall-clock fan-out.
- **Adapter drift from core** → `adapter.mjs` exports `validateAdapter(spec)` + runs in every test.
- **Existing v2 breakage** → new adapter is additive; old `run-eval.mjs` untouched. Migration is opt-in.

## 9. Top-line metrics (what dashboards show first)

```
adapter: qa-plan-orchestrator
cases: 4 (3 capability + 1 regression)
┌─────────────────────────────────┬─────────┐
│ pass_rate                       │ 75.0%   │
│ first_pass_quality (ROUND-1)    │ 66.7%   │  ← NEW top-line
│ quality_score (weighted)        │ 81.3%   │
│ overall_judge                   │ 0.78    │
│ cost_mean                       │ $0.42   │
│ p95_latency                     │ 312s    │
│ rescued_count                   │ 1       │
│ exhausted_count                 │ 0       │
└─────────────────────────────────┴─────────┘
```

## 10. Open items (follow-ups, not MVP blockers)

- Token capture from `claude` / `orchestrator` bridges (today: spawn_meta side-car hook exists, bridges don't emit yet).
- Judge calibration harness (human-label N cases, measure judge agreement).
- CI integration (GitHub Action running `npm run eval` on nightly + PR).
- Dashboard HTML polish (current v2 dashboard can be embedded initially).
- pass^k for multi-trial runs (today: N_TRIALS=1; need per-trial re-runner).

---

## Appendix A — schema contract (informal)

```
StageResult := {
  stageId: string,
  round: integer ≥ 1,
  ok: boolean,
  durationMs: integer ≥ 0,
  tokens?: { input, output, total, cache_read, cache_creation },
  toolCalls?: [{ tool, params, ok, durationMs }],
  turns?: integer ≥ 0,
  artifacts?: [string (path)],
  guardrails: [{ id, ok, failure?: string }],
  judge?: { scores: { [dim]: number 0..1 | 'unknown' }, overall: number 0..1, rationale: string }
}
```

## Appendix B — test matrix per module

| Module | Happy | Empty input | Invalid schema | Partial failure | Concurrency |
|--------|-------|-------------|----------------|-----------------|-------------|
| schema | ✓ | ✓ | ✓ | — | — |
| adapter | ✓ | — | ✓ | — | — |
| guardrails | ✓ | ✓ | — | ✓ | — |
| judge | ✓ (stub) | ✓ | — | ✓ (unknown) | — |
| gates | ✓ | ✓ | — | ✓ | — |
| metrics | ✓ | ✓ | — | — | — |
| isolation | ✓ | — | — | ✓ (cleanup) | ✓ |
| runCase | ✓ | — | — | ✓ | — |
| runBatch | ✓ | ✓ | — | ✓ | ✓ |
| reporter | ✓ | ✓ | — | — | — |
