# qa-plan-orchestrator eval redesign

**Date:** 2026-04-22
**Status:** Approved design, awaiting implementation plan
**Owner:** QA tooling

## Purpose

Replace the existing `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/` eval
with a rigidly harness-conformant evaluation that:

1. Consists of exactly two fixtures — `BCFR-3801` (non-user-facing) and
   `BCIN-976` (user-facing) — each pinned to a hand-authored golden reference
   plan in `~/Downloads/qa-plan-bcfr-3801.md` and `~/Downloads/qa-plan-bcin-976.md`.
2. Measures coverage parity against the golden plans with a hybrid evaluator:
   deterministic top- and sub-level category gate, plus an observability-only
   LLM judge for leaf-scenario semantic coverage.
3. Excludes internal `Defect` issues from Jira context **only during eval
   fixture generation**, never in real-user orchestrator runs.
4. Follows the `lib/eval-harness/` contracts rigidly — no custom CLI,
   aggregator, dashboard, retry loop, or failure-report machinery in the
   benchmark tree.

## Scope & non-goals

**In scope**

- New fixtures: `fixtures/BCFR-3801/`, `fixtures/BCIN-976/` (replacing the
  current `BCIN-7289`, `NUF-0001`, `EDGE-0001`, `NEG-0001`).
- New per-phase evaluator `perPhase/coverageMatch.mjs` (deterministic hard
  gate) invoked from phase 6.
- New LLM grader prompt `perPhase/graderPrompts/coverage_leaf.md` dispatched
  via existing `lib/llmGrader.mjs`.
- New harness guardrail `no_defect_issues_in_context` attached to
  phase 3 (fails if any fixture's `jira_related_issues_<KEY>.md` contains an
  `issuetype: Defect` entry).
- Eval-only defect filter wired into the Jira related-issues code path,
  gated by `EVAL_FIXTURE_MODE=1` (set only by `scripts/generate-fixture.sh`).
- Rewrite of `adapter.mjs`, `cases.json`, `package.json`, `README.md`.
- Deletion of bespoke retry/dashboard/aggregator modules that duplicate
  harness functionality.

**Out of scope**

- No changes to the production orchestrator phases 3–7 prompts or logic.
- No retry loop: every stage stays `retryable: false`, `maxRounds: 1`.
- No custom CLI / dashboard / aggregator — the harness CLI
  (`lib/eval-harness/run-eval.mjs`) plus `reporter.mjs` is the single entry
  and output path.
- No change to non-eval callers of the orchestrator's Jira code path.

## Architecture

### Data flow

```
fixture (frozen phase 0-2 context + expected/golden_qa_plan.md)
  │
  ▼
harness runBatch ─► runCase ─► per-stage runStage
                                   │
   ┌───────────────────────────────┼────────────────────────────────┐
   │                               │                                │
phase3 evaluator           phases 4a/4b/5a/5b/6/7          phase6 coverageMatch
  + no_defect guardrail     live-LLM validators              (NEW hard gate)
                                                            + leaf-coverage judge
                                                              (NEW soft score)
  │                               │                                │
  └──────────────────────────────▼────────────────────────────────┘
                          harness reporter → JSON/MD/HTML
```

### Directory layout (target end state)

```
benchmarks/qa-plan-v2/
├── adapter.mjs                         # defineAdapter spec only
├── cases.json                          # 2 cases
├── package.json                        # npm test, npm run eval → harness CLI
├── README.md                           # harness-only workflow
├── fixtures/
│   ├── BCFR-3801/                      # non_user_facing
│   │   ├── task.json
│   │   ├── run.json
│   │   ├── evidence_manifest.json
│   │   ├── context/
│   │   │   ├── jira_issue_BCFR-3801.md
│   │   │   ├── jira_related_issues_BCFR-3801.md   # Defect-free
│   │   │   ├── confluence_design_BCFR-3801.md
│   │   │   └── ...(other phase 0-2 artifacts)
│   │   └── expected/
│   │       ├── golden_qa_plan.md       # copied from ~/Downloads/qa-plan-bcfr-3801.md
│   │       └── label_map.json          # optional override of default alias table
│   └── BCIN-976/                       # user_facing — same layout
├── perPhase/
│   ├── index.mjs
│   ├── phase3.mjs ... phase7.mjs
│   ├── coverageMatch.mjs               # NEW
│   ├── graderPrompts/
│   │   └── coverage_leaf.md            # NEW
│   ├── shared/
│   │   └── readArtifact.mjs
│   └── test/
│       ├── coverageMatch.test.mjs      # NEW
│       └── fixtures/
│           └── (small synthetic fixtures for unit tests)
└── lib/
    ├── guardrails.mjs                  # + no_defect_issues_in_context
    ├── llmGrader.mjs
    └── tests/
        ├── noDefectGuardrail.test.mjs  # NEW
        └── defectFilter.test.mjs       # NEW (asserts env-gated filter)
```

## Component specifications

### 1. Fixture generation — eval-only defect filter

Driven by `skills/qa-plan-orchestrator/scripts/generate-fixture.sh <KEY>`.

**Env vars the script sets:**

| Variable | Value | Consumed by |
|---|---|---|
| `EVAL_FIXTURE_MODE` | `1` | Jira related-issues code path |
| `EVAL_EXCLUDE_ISSUE_TYPES` | `Defect` | same |

**Filter shim** (added to whatever file pulls linked/related Jira issues — confirmed during implementation, expected to be `scripts/lib/spawnAgents.mjs` or the source-family agent prompt):

```js
if (process.env.EVAL_FIXTURE_MODE === '1') {
  const excluded = (process.env.EVAL_EXCLUDE_ISSUE_TYPES || 'Defect')
    .split(',').map(s => s.trim()).filter(Boolean)
  issues = issues.filter(i => !excluded.includes(i.fields?.issuetype?.name))
}
```

**Idempotence.** The filter is a pure post-fetch transform; re-running
`generate-fixture.sh` produces the same fixture byte-for-byte given stable
Jira/Confluence state.

**Generate-fixture.sh changes:**

1. Before invoking the orchestrator, export `EVAL_FIXTURE_MODE=1` and
   `EVAL_EXCLUDE_ISSUE_TYPES=Defect`.
2. After snapshotting context/, copy `~/Downloads/qa-plan-<key-lowercase>.md`
   to `fixtures/<KEY>/expected/golden_qa_plan.md`. Fail if the downloads
   file is missing.
3. Existing `evidence_manifest.json` generation picks up the new
   `expected/golden_qa_plan.md` automatically (recursive file walk).

**Not touched.** Normal `bash scripts/run.sh <KEY>` runs with
`EVAL_FIXTURE_MODE` unset → filter inactive → production behaviour unchanged.

### 2. `perPhase/coverageMatch.mjs` — deterministic gate

**Contract.**

```js
evaluate({ runDir, featureId, task, caseCtx }) → {
  phase: 'phase6',
  missing: boolean,
  quantitative: {
    top_level_matched: number,
    top_level_expected: number,
    top_level_ratio: number,
    sub_level_matched: number,
    sub_level_expected: number,
    sub_level_ratio: number,
    unmapped_reference_labels: string[],  // advisory
  },
  validators: [
    { name: 'coverage_match_top',  ok, failures },
    { name: 'coverage_match_sub',  ok, failures },
  ],
  notes: [],
  artifact_paths: [goldenPath, draftPath],
}
```

**Steps.**

1. Read generated plan: `findLatestDraft(runDir, 'phase6')` →
   `drafts/qa_plan_phase6_r<latest>.md`. If missing, return `missing: true`.
2. Read golden: `${caseCtx.fixtureDir}/expected/golden_qa_plan.md`. If
   missing, fail with a clear failure message.
3. Parse both into indented bullet trees using `bulletLines` and
   `bulletIndent` from `scripts/lib/qaPlanValidators.mjs` (already exported;
   reuse, do not duplicate).
4. Extract the top-level labels (indent 0) and immediate sub-level labels
   (indent 1) of the golden tree. Extract the same from the generated tree.
5. Canonicalize each label via the static alias table, with the per-fixture
   override merged on top.
6. Compute `top_level_matched/expected` and `sub_level_matched/expected`.
   A label is "matched" if its canonical form appears anywhere in the
   generated canonical set (top-level compared at indent 0 only,
   sub-level compared at indent 1 only within the same top-level parent).
7. Labels that do not map to anything in `CANONICAL_TOP_LAYERS`
   (e.g. `Exploratory Testing`, `Shift-Right Monitoring`) are recorded in
   `unmapped_reference_labels` and **excluded from the denominator** — they
   do not fail the gate.
8. `ok` for `coverage_match_top` = `top_level_ratio >= thresholds.top_level_min`.
   `ok` for `coverage_match_sub` = `sub_level_ratio >= thresholds.sub_level_min`.
   Thresholds read from `caseCtx.thresholds` (from `cases.json`), defaulting
   to `{ top_level_min: 1.0, sub_level_min: 0.8 }`.

**Alias table (inlined in module).**

```js
const DEFAULT_ALIASES = {
  'E2E':                         'EndToEnd',
  'End-to-End':                  'EndToEnd',
  'EndToEnd':                    'EndToEnd',
  'ACC':                         'Core Functional Flows',
  'FUN':                         'Core Functional Flows',
  'Core Functional Flows':       'Core Functional Flows',
  'Error Handling':              'Error Handling / Recovery',
  'Error Handling / Recovery':   'Error Handling / Recovery',
  'Regression':                  'Regression / Known Risks',
  'Regression / Known Risks':    'Regression / Known Risks',
  'Compatibility':               'Compatibility',
  'Upgrade and Compatibility':   'Compatibility',   // plus 'Upgrade' flagged separately
  'Upgrade':                     'Upgrade',
  'Security':                    'Security',
  'i18n':                        'i18n',
  'i18N':                        'i18n',
  'Accessibility':               'Accessibility',
  'Performance':                 'Performance / Resilience',
  'Performance / Resilience':    'Performance / Resilience',
  'Stability':                   'Performance / Resilience',
  'Platform':                    'Platform',
  'Platform certification':      'Platform',
}
```

**Per-fixture override.** If `fixtures/<KEY>/expected/label_map.json` exists,
its entries shallow-merge on top of `DEFAULT_ALIASES`. Unit tests cover both
the default path and the override path.

**Purity.** Pure function — no I/O beyond the two file reads which happen in
the caller (phase6 evaluator), then the parsed trees are passed into
`computeCoverageRatios()` which is fully pure and independently testable.

### 3. LLM leaf-coverage judge (observability)

**Prompt location.** `perPhase/graderPrompts/coverage_leaf.md`.

**Input assembly.** Before dispatch, the adapter's `runStage` slices both
plans into leaf-scenario arrays (bullet lines with the deepest indent level
per branch) and passes them as two lists into the grader prompt — the grader
never sees the full plans, only the comparison slices.

**Rubric.** One 1–5 dimension named `leaf_semantic_coverage`:

> **5** — every reference leaf is semantically covered by at least one
> generated leaf (paraphrases/expansions are OK).
> **4** — ≥ 80% reference leaves covered.
> **3** — ≥ 60% covered.
> **2** — ≥ 40% covered.
> **1** — < 40% covered.

**Wiring.** Declared in `adapter.judges.phase_6_quality_refactor.rubrics =
['leaf_semantic_coverage']`. Normalized via existing
`bridgeGraderResult`/`normalizeGraderScore` (divide by 5) into
`stage.judge.scores.leaf_semantic_coverage` (0–1).

**Non-blocking.** Not registered in `adapter.gates.phase_6_quality_refactor`.
Appears in the JSON/MD/HTML reports as an observability metric.

**Toggle.** Disabled by default (`ENABLE_LLM_GRADER` unset → harness runs
`judgeMode: 'stub'` → the grader writes the prompt-only artifact under
`runDir/eval/grader_phase6_prompt.txt`, no LLM call).

### 4. `no_defect_issues_in_context` guardrail

Added to `lib/guardrails.mjs` and registered in
`adapter.guardrails.phase_3_coverage_mapping` **and**
`adapter.gates.phase_3_coverage_mapping`.

**Contract** (matches existing guardrail shape):

```js
{
  id: 'no_defect_issues_in_context',
  check: ({ runDir, featureId }) => {
    const path = `${runDir}/context/jira_related_issues_${featureId}.md`
    const content = readIfExists(path)
    if (!content) return { ok: true }            // no file → nothing to assert
    const offenders = findDefectTypeLines(content)
    return {
      ok: offenders.length === 0,
      failures: offenders.map(l => `Defect-type issue present in related-issues: ${l}`),
    }
  },
}
```

**Parsing heuristic.** Scan for lines matching
`/(^|\|)\s*Defect\s*(\||$)/i` inside markdown tables, and for bullet lines
containing `issuetype: Defect`. The helper is pure, unit-tested, and
conservative (false positives acceptable; false negatives not).

### 5. Adapter spec (`adapter.mjs`)

```js
export const adapter = defineAdapter({
  name: 'qa-plan-orchestrator',
  version: '3.0.0',
  stages: [
    { id: 'phase_3_coverage_mapping',   retryable: false, maxRounds: 1 },
    { id: 'phase_4a_subcategory_draft', retryable: false, maxRounds: 1 },
    { id: 'phase_4b_category_layering', retryable: false, maxRounds: 1 },
    { id: 'phase_5a_refinement',        retryable: false, maxRounds: 1 },
    { id: 'phase_5b_refinement',        retryable: false, maxRounds: 1 },
    { id: 'phase_6_quality_refactor',   retryable: false, maxRounds: 1 },
    { id: 'phase_7_finalize',           retryable: false, maxRounds: 1 },
  ],
  loadCase: async ({ caseDef, fixtureDir }) => ({
    featureId: caseDef.id,
    fixtureDir,
    thresholds: caseDef.thresholds ?? {},
  }),
  runStage,                              // same shape as today, picks evaluator by stage
  guardrails: {
    phase_3_coverage_mapping: [
      'ledger_exists',
      'all_sections_present',
      'no_defect_issues_in_context',
    ],
  },
  judges: {
    phase_6_quality_refactor: { rubrics: ['leaf_semantic_coverage'] },
  },
  gates: {
    phase_3_coverage_mapping: ['ledger_exists', 'all_sections_present', 'no_defect_issues_in_context'],
    phase_6_quality_refactor: [
      'xmind_hierarchy', 'executable_steps', 'final_layering', 'e2e_minimum',
      'coverage_match_top', 'coverage_match_sub',
    ],
  },
})
```

### 6. `cases.json`

```json
{
  "cases": [
    {
      "id": "BCFR-3801",
      "fixture": "skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/fixtures/BCFR-3801",
      "suite": "regression",
      "expected_verdict": "pass",
      "tags": ["regression", "non_user_facing"],
      "thresholds": { "top_level_min": 1.0, "sub_level_min": 0.8 }
    },
    {
      "id": "BCIN-976",
      "fixture": "skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/fixtures/BCIN-976",
      "suite": "regression",
      "expected_verdict": "pass",
      "tags": ["regression", "user_facing"],
      "thresholds": { "top_level_min": 1.0, "sub_level_min": 0.8 }
    }
  ]
}
```

### 7. `package.json`

```json
{
  "scripts": {
    "test": "vitest run",
    "eval": "node ../../lib/eval-harness/run-eval.mjs --adapter qa-plan-orchestrator",
    "eval:case": "node ../../lib/eval-harness/run-eval.mjs --adapter qa-plan-orchestrator --case"
  }
}
```

## Deletions (rigid refactor)

| File | Reason |
|---|---|
| `run-eval.mjs`, `run-eval-harness.mjs` | Harness CLI is the sole entry point. |
| `aggregate.mjs`, `dashboard.mjs` | `reporter.mjs` writes JSON/MD/HTML. |
| `lib/roundLoop.mjs`, `lib/perPhaseEval.mjs`, `lib/retryConfig.mjs`, `lib/phaseRetryConfig.mjs`, `lib/feedbackFile.mjs` | `stage.maxRounds`/`case.max_rounds` replace them. |
| `lib/enhancementHints.mjs`, `lib/failureReport.mjs`, `lib/comprehensiveAnalyzer.mjs`, `lib/interactiveDebugger.mjs` | Harness transcript + `stage.guardrails` + `validators[].failures[]` already capture this. |
| `lib/orchestratorBridge.mjs` | Orchestrator spawn is production-side, not an eval concern. |
| `PLAN_PER_PHASE_EVAL.md` | Stale design note. |
| `test/*.mjs` (adapter-level tests coupled to deleted modules) | Dead. |
| `fixtures/BCIN-7289/`, `fixtures/NUF-0001/`, `fixtures/EDGE-0001/`, `fixtures/NEG-0001/` | Replaced by the two new fixtures. |

## Testing strategy

### Unit (vitest — deterministic, no network)

- `perPhase/test/coverageMatch.test.mjs` — alias table; threshold math;
  per-fixture override; unmapped-label handling; missing golden file;
  missing generated draft.
- `lib/tests/defectFilter.test.mjs` — when `EVAL_FIXTURE_MODE=1`, filter
  strips `Defect`; when unset, filter is a no-op; comma-separated override
  works.
- `lib/tests/noDefectGuardrail.test.mjs` — passes on clean
  `jira_related_issues_*.md`; fails with a helpful message on a synthetic
  file containing a `Defect` line.
- Existing `perPhase/test/phase{3,4a,4b,5a,5b,6,7}.test.mjs` — re-pointed
  to synthetic fixtures under `perPhase/test/fixtures/` so they do not
  depend on the two real fixtures being present.

### Integration / smoke

- `node lib/eval-harness/run-eval.mjs --adapter qa-plan-orchestrator --judge-mode stub`
  on both fixtures. All gates must pass; exit code 0.
- With `ENABLE_LLM_GRADER=true LLM_GRADER_BRIDGE=stub` — the grader writes
  a prompt-only artifact for inspection; eval still exits 0.

### Regression signal

- Pass rate, per-stage first-pass-quality, and per-phase validator
  pass/fail are surfaced through the harness reporter's existing
  JSON/MD/HTML outputs. Per-phase `unmapped_reference_labels` noted in the
  report indicates which reference labels couldn't be matched (signal for
  alias-table tuning, not a failure).

## Risks & open questions

1. **Where exactly does the Jira related-issues walk happen?** The filter
   shim needs a concrete insertion point — likely
   `scripts/lib/spawnAgents.mjs` (it invokes the jira source-family agent),
   but the agent itself is a prompt. If the related-issues fetch is
   agent-side, the filter must apply to the resulting markdown — either
   post-process after the agent returns, or instruct the agent via the
   `EVAL_FIXTURE_MODE` env var reflected in prompt context. Implementation
   plan will pin this down.
2. **Alias-table completeness.** The default aliases cover the two current
   reference plans. A third future fixture may need new aliases; the
   per-fixture `expected/label_map.json` override keeps that local.
3. **LLM leaf judge cost.** Observability-only; runs once per case when
   `ENABLE_LLM_GRADER=true`. Token usage expected < 5k per call because the
   grader receives pre-sliced leaf lists, not full plans. No cost budget
   enforced — can be added later via harness `cost_usd` cap if needed.
4. **Existing phase-evaluator tests coupled to `BCIN-7289` fixture.** Needs
   deliberate unpinning (synthetic test fixtures under `perPhase/test/fixtures/`)
   before deletion of the real fixture, else the unit-test run breaks.

## Success criteria

- `npm test` (inside `skills/qa-plan-orchestrator/`) passes with only the
  new + refactored tests present.
- `npm run eval -- --judge-mode stub` exits 0 against both fixtures with
  all gates green.
- `rg --files` inside `benchmarks/qa-plan-v2/` shows none of the deleted
  files.
- Production `bash scripts/run.sh BCFR-3801` (or any non-eval ticket) still
  fetches Defect-type linked issues — i.e. the filter shim is demonstrably
  inert when `EVAL_FIXTURE_MODE` is unset.
