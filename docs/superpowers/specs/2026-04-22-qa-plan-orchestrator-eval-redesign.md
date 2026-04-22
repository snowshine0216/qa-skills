# qa-plan-orchestrator eval redesign

**Date:** 2026-04-22  
**Status:** Approved design, awaiting implementation plan  
**Owner:** QA tooling

## Purpose

Replace the existing `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/` eval
with a harness-conformant design that supports both:

1. **Live sequential eval** — `adapter.runStage` actually invokes the real phase
   implementation for phases 3–7, so the benchmark still proves end-to-end
   pipeline truth.
2. **Phase-matrix eval** — each phase has a fixture-backed input snapshot and a
   phase-specific expected output, so cases can run in parallel without relying
   on previous phases to execute in the same run.
3. Exactly two ticket baselines — `BCFR-3801` (non-user-facing) and
   `BCIN-976` (user-facing) — each pinned to a hand-authored golden final plan
   in `~/Downloads/qa-plan-bcfr-3801.md` and
   `~/Downloads/qa-plan-bcin-976.md`.
4. Eval-only exclusion of internal Jira `Defect` issues **during fixture
   generation only**, never during real-user orchestrator runs.
5. Shared-harness reporting as the single final output path, with one targeted
   shared-library extension for per-phase aggregation.

## Recommended execution model

Use a **hybrid** design with two benchmark modes:

| Mode | Goal | Case granularity | Parallelism | Recommendation |
|---|---|---|---|---|
| **Phase-matrix eval** | Fast regression detection with deterministic, fixture-backed expected outputs | one case per `ticket x phase` | high | **Default** |
| **Live sequential eval** | Truth-check that the real phase runner still works end-to-end | one case per ticket | low | **Companion smoke / truth run** |

Why this hybrid is recommended:

- It satisfies the requirement that `adapter.runStage` must actually execute
  phases in at least one benchmark path.
- It gives true **phase-level parallelism** without pretending dependent phases
  can safely run concurrently inside a single run directory.
- It keeps fixture-backed regression runs deterministic and cheap, while
  retaining a live path for catching orchestration or prompt-wiring regressions.

## Scope & non-goals

**In scope**

- Two canonical ticket baselines: `BCFR-3801`, `BCIN-976`.
- A **fixture lifecycle contract** that generates:
  - one canonical baseline fixture per ticket,
  - one phase fixture per ticket for each of `phase3`, `phase4a`, `phase4b`,
    `phase5a`, `phase5b`, `phase6`, `phase7`,
  - one expected-output snapshot per phase fixture.
- A **live adapter** whose `runStage` actually invokes phase execution.
- A **phase-fixture adapter** whose `runStage` executes exactly one phase
  against a per-phase fixture and compares it with that phase's expected output.
- Deterministic phase-6 coverage parity logic (`coverageMatch`) used for
  hard-gating.
- Observability-only LLM leaf-coverage judging for phase 6.
- Eval-only `Defect` filtering during fixture generation.
- A report contract that aggregates results by **phase** across cases.
- A corrected migration surface: update
  `skills/qa-plan-orchestrator/package.json`, not a non-existent
  benchmark-local `package.json`.

**Out of scope**

- No changes to the production orchestrator prompts for phases 3–7.
- No fixture regeneration on every eval run.
- No true concurrent execution of dependent phases inside one run directory.
- No custom benchmark-local dashboard or aggregator.
- No shared-harness gate-engine rewrite in this iteration. New hard gates use
  the current guardrail-based contract.

## Parallelism scope

Be explicit about the three parallelism layers:

1. **Shared harness case parallelism**  
   Already supported by `lib/eval-harness/runBatch.mjs`. This remains the
   mechanism for running multiple cases concurrently.

2. **Phase parallelism (new)**  
   Delivered by the **phase-matrix** mode: each `ticket x phase` fixture becomes
   an independent case, so `phase3`, `phase4a`, `phase4b`, `phase5a`,
   `phase5b`, `phase6`, and `phase7` can all be scheduled in parallel across
   cases.

3. **Not supported / not recommended**  
   Running `phase4a`, `phase4b`, `phase5a`, etc. concurrently inside the same
   live case is explicitly out of scope because those phases are data-dependent
   in production. The design avoids fake concurrency by lifting them into
   independently fixture-backed cases.

## Fixture prerequisites and lifecycle

### Canonical baseline requirement

Every ticket fixture pack starts from **one approved canonical sequential run**
that reaches phase 7 successfully. That baseline run is the source of truth for:

- phase 0–2 context,
- phase-specific inputs,
- phase-specific expected outputs,
- the final `qa_plan_final.md`,
- the hand-authored golden reference plan alignment.

### Generate-once, refresh-on-change policy

Fixture generation is **not** part of normal eval execution.

Recommended lifecycle:

1. Generate the canonical ticket fixture pack once.
2. Commit it.
3. Re-generate only when one of the following happens:
   - a phase input contract changes,
   - a phase output contract changes,
   - the golden final plan is intentionally updated,
   - the fixture staleness/hash check reports drift.

This keeps eval deterministic, fast, and parallelizable.

### Required generated assets by phase

For each ticket, fixture generation must materialize the following:

| Phase fixture | Input snapshot must contain | Expected snapshot must contain |
|---|---|---|
| `phase3` | canonical phase-2-complete run state | `context/coverage_ledger_<KEY>.md` and optional `.json` |
| `phase4a` | everything needed to invoke phase 4a without re-running phase 3 in the same case | `drafts/qa_plan_phase4a_r1.md` |
| `phase4b` | phase-4b-ready run state | `drafts/qa_plan_phase4b_r1.md` |
| `phase5a` | phase-5a-ready run state | `context/review_delta_<KEY>.md`, `context/review_notes_<KEY>.md` |
| `phase5b` | phase-5b-ready run state | `context/checkpoint_audit_<KEY>.md`, `context/checkpoint_delta_<KEY>.md` |
| `phase6` | phase-6-ready run state | `drafts/qa_plan_phase6_r1.md`, plus `expected/golden_qa_plan.md` and optional `label_map.json` |
| `phase7` | phase-7-ready run state | `qa_plan_final.md`, `context/finalization_record_<KEY>.md`, `context/final_plan_summary_<KEY>.md` |

The expected outputs are derived from the canonical sequential run; for phase 6
and phase 7 they are additionally anchored to the hand-authored golden final
plan.

### Target directory layout

```text
benchmarks/qa-plan-v2/
├── adapter.live.mjs
├── adapter.phase-fixture.mjs
├── cases.live.json
├── cases.phase-matrix.json
├── README.md
├── test/
│   ├── adapter.live.test.mjs
│   └── adapter.phase-fixture.test.mjs
├── fixtures/
│   ├── BCFR-3801/
│   │   ├── baseline/
│   │   │   ├── task.json
│   │   │   ├── run.json
│   │   │   ├── evidence_manifest.json
│   │   │   ├── context/
│   │   │   └── expected/
│   │   │       ├── golden_qa_plan.md
│   │   │       └── label_map.json
│   │   └── phases/
│   │       ├── phase3/
│   │       │   ├── input/
│   │       │   ├── expected/
│   │       │   └── fixture_manifest.json
│   │       ├── phase4a/
│   │       ├── phase4b/
│   │       ├── phase5a/
│   │       ├── phase5b/
│   │       ├── phase6/
│   │       └── phase7/
│   └── BCIN-976/
│       └── ...
├── perPhase/
│   ├── index.mjs
│   ├── phase3.mjs ... phase7.mjs
│   ├── coverageMatch.mjs
│   ├── graderPrompts/
│   │   └── coverage_leaf.md
│   └── test/
│       ├── coverageMatch.test.mjs
│       └── fixtures/
└── lib/
    ├── guardrails.mjs
    ├── llmGrader.mjs
    └── tests/
        ├── noDefectGuardrail.test.mjs
        └── defectFilter.test.mjs
```

## Architecture

### Data flow — live sequential eval

```text
baseline fixture
  -> allocIsolatedRunDir
  -> adapter.live.runStage(stageId)
  -> invoke real phase implementation
  -> produced artifacts in runDir
  -> guardrails + evaluation helpers
  -> shared harness report
```

### Data flow — phase-matrix eval

```text
phase fixture (input + expected)
  -> allocIsolatedRunDir
  -> adapter.phase-fixture.runStage(phase_under_test)
  -> hydrate input snapshot
  -> invoke one real phase
  -> compare produced artifacts with expected snapshot
  -> stage.evaluation payload
  -> shared reporter phase_breakdown
```

## Component specifications

### 1. Fixture generation — baseline + per-phase materialization

Driven by `skills/qa-plan-orchestrator/scripts/generate-fixture.sh <KEY>`.

The script must:

1. Start from an existing successful canonical run (or fail loudly).
2. Export:

| Variable | Value | Consumed by |
|---|---|---|
| `EVAL_FIXTURE_MODE` | `1` | Jira related-issues code path |
| `EVAL_EXCLUDE_ISSUE_TYPES` | `Defect` | same |

3. Snapshot the baseline fixture.
4. Copy `~/Downloads/qa-plan-<key-lowercase>.md` to
   `fixtures/<KEY>/baseline/expected/golden_qa_plan.md`.
5. Materialize `fixtures/<KEY>/phases/<phase>/input` and `expected` for every
   phase `phase3..phase7`.
6. Emit `fixture_manifest.json` per phase, including:
   - `feature_id`,
   - `phase_id`,
   - source run path,
   - generated timestamp,
   - `generator_code_hash`,
   - expected artifact list.

**Idempotence.** Given the same canonical run and the same goldens, re-running
the generator produces byte-for-byte identical fixture outputs.

### 2. Eval-only defect filter

The defect filter remains fixture-generation-only and must never change
production behavior.

**Exact insertion point.** Apply the filter in
`scripts/lib/runPhase.mjs:spawnPhase1Agents()` immediately **after**
`runSourceFamilyAgents(agents)` returns and **before**:

- the missing-artifact scan,
- `saveState(freshState)`,
- `postValidatePhase1(state)`.

In practice, the implementation post-processes the already-written
`runDir/context/jira_related_issues_<KEY>.md` artifact in that function, so the
filtered artifact is what later phases and fixture generation snapshot.

```js
if (process.env.EVAL_FIXTURE_MODE === '1') {
  const excluded = (process.env.EVAL_EXCLUDE_ISSUE_TYPES || 'Defect')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  issues = issues.filter((issue) => !excluded.includes(issue.fields?.issuetype?.name))
}
```

Normal `bash scripts/run.sh <KEY>` runs with `EVAL_FIXTURE_MODE` unset, so the
filter is inert in real usage.

### 3. Live phase execution contract (`adapter.live.mjs`)

The live adapter is the benchmark path that proves the actual phase runner still
works.

**Core rule:** `adapter.runStage` must invoke the real phase implementation. It
must not just inspect pre-existing artifacts and declare success.

Recommended shape:

```js
runStage({ stageId, runDir, caseCtx, env }) => {
  // 1. call the real phase runner
  // 2. wait for produced artifacts
  // 3. run guardrails/evaluation against those artifacts
  // 4. return { ok, durationMs, evaluation, judge? }
}
```

Recommended implementation detail:

- Add a skill-specific helper `scripts/lib/evalPhaseRunner.mjs` that the
  adapter calls to execute one phase in-process or as a subprocess.
- `evalPhaseRunner.mjs` may wrap existing `runPhase.mjs` internals, but the
  benchmark contract should target the new helper explicitly rather than leave
  the choice open.
- The helper belongs to **this skill**, not `lib/eval-harness/`.

Recommended helper interface:

```js
runEvalPhase({ phaseId, featureId, runDir, env, dryRun }) => Promise<{
  ok: boolean,
  durationMs: number,
  producedArtifacts: string[],
  error?: string,
}>
```

The live adapter keeps the real ordered stage list:

- `phase_3_coverage_mapping`
- `phase_4a_subcategory_draft`
- `phase_4b_category_layering`
- `phase_5a_refinement`
- `phase_5b_refinement`
- `phase_6_quality_refactor`
- `phase_7_finalize`

**Namespace note.** The live adapter uses harness stage IDs such as
`phase_3_coverage_mapping`; the phase-matrix adapter uses logical `phaseId`
values such as `phase3`. The spec treats:

- `stageId` = harness execution stage name
- `phaseId` = logical qa-plan phase identifier used in fixtures, case defs, and
  `evaluation.phaseId`

### 4. Phase-matrix execution contract (`adapter.phase-fixture.mjs`)

The phase-matrix adapter is the default regression path and is what enables true
phase-parallel execution.

Recommended design:

- Each case is one `ticket x phase`.
- The adapter exposes a single stage, e.g. `phase_under_test`.
- `loadCase` returns:
  - `featureId`,
  - `phaseId`,
  - `fixtureDir`,
  - `expectedDir`,
  - thresholds.
- `runStage`:
  1. hydrates the phase input fixture into `runDir`,
  2. invokes the real phase implementation once,
  3. compares produced artifacts against that phase's expected outputs,
  4. returns `evaluation.phaseId = caseCtx.phaseId`.

Hydration is a **recursive file copy** from `fixtureDir/input/` into the
isolated `runDir`. Do not symlink and do not mutate the source fixture tree.

This avoids fake dependency skipping. Every phase case is independent because
its fixture already contains the exact input state for that phase.

The existing `perPhase/phase3.mjs ... phase7.mjs` modules are preserved as the
benchmark's phase evaluators. They continue to return the standard evaluation
shape:

```js
{ phase, missing, quantitative, validators, artifact_paths, notes }
```

Both adapters attach that structure to `stage.evaluation`.

### 5. `coverageMatch.mjs` — deterministic comparison helper

`coverageMatch.mjs` remains the deterministic phase-6 comparison engine, but in
this redesign it is treated as a **shared helper used by guardrails**, not as a
hard-gate validator floating outside the current harness contract.

**Pure helper contract**

```js
computeCoverageMatch({ goldenPlan, generatedPlan, labelMap, thresholds }) => {
  quantitative: {
    top_level_matched,
    top_level_expected,
    top_level_ratio,
    sub_level_matched,
    sub_level_expected,
    sub_level_ratio,
    unmapped_reference_labels,
  },
  validators: [
    { name: 'coverage_match_top', ok, failures },
    { name: 'coverage_match_sub', ok, failures },
  ],
}
```

The alias-table behavior and `label_map.json` override remain as in the earlier
draft, reproduced here so the planner does not need another document.

```js
const DEFAULT_ALIASES = {
  'E2E': 'EndToEnd',
  'End-to-End': 'EndToEnd',
  'EndToEnd': 'EndToEnd',
  'ACC': 'Core Functional Flows',
  'FUN': 'Core Functional Flows',
  'Core Functional Flows': 'Core Functional Flows',
  'Error Handling': 'Error Handling / Recovery',
  'Error Handling / Recovery': 'Error Handling / Recovery',
  'Regression': 'Regression / Known Risks',
  'Regression / Known Risks': 'Regression / Known Risks',
  'Compatibility': 'Compatibility',
  'Upgrade and Compatibility': 'Compatibility',
  'Upgrade': 'Upgrade',
  'Security': 'Security',
  'i18n': 'i18n',
  'i18N': 'i18n',
  'Accessibility': 'Accessibility',
  'Performance': 'Performance / Resilience',
  'Performance / Resilience': 'Performance / Resilience',
  'Stability': 'Performance / Resilience',
  'Platform': 'Platform',
  'Platform certification': 'Platform',
}
```

If `fixtures/<KEY>/baseline/expected/label_map.json` exists, its string-to-string
entries shallow-merge on top of `DEFAULT_ALIASES`.

### 6. LLM leaf-coverage judge (observability only)

Prompt location: `perPhase/graderPrompts/coverage_leaf.md`.

The grader receives only pre-sliced leaf scenario arrays, not the full plans.

**Rubric:** one 1–5 dimension named `leaf_semantic_coverage`.

This remains **non-blocking** and is surfaced only as an observability metric.

### 7. `no_defect_issues_in_context` guardrail

Keep the earlier `no_defect_issues_in_context` design and attach it to the
phase-3 live/phase-fixture paths.

Contract shape remains:

```js
{
  id: 'no_defect_issues_in_context',
  check: ({ runDir, featureId }) => ({ ok, failure? })
}
```

Parsing stays conservative:

- markdown-table `Defect` rows,
- bullet lines containing `issuetype: Defect`.

## Gating contract

### Recommendation

**Recommend moving `coverage_match_top` and `coverage_match_sub` into
guardrails now**, backed by `coverageMatch.mjs`.

This matches the current shared harness contract, which hard-gates on
guardrails rather than on arbitrary evaluator validators.

### Recommended option — guardrail-backed hard gates

**Pros**

- No shared-harness gate-engine change.
- Lowest-risk migration.
- Works immediately with `adapter.gates`.
- Keeps the benchmark harness-conformant.

**Cons**

- Some rich comparison logic lives in guardrails rather than purely in
  evaluator validators.
- The same logical comparison may need to be exposed in both evaluation output
  and guardrail output.

### Alternative — extend shared harness to gate on evaluator validators

**Pros**

- Cleaner abstraction long-term.
- Lets adapters declare hard gates directly on `evaluation.validators`.
- Potentially useful for other benchmark adapters later.

**Cons**

- Shared-library schema/runtime change.
- Larger test and migration surface.
- Not required to deliver this redesign.

### Decision

Do **not** extend the shared gate engine in this iteration. Implement
`coverage_match_top` and `coverage_match_sub` as guardrails in
`benchmarks/qa-plan-v2/lib/guardrails.mjs`, backed by the pure
`coverageMatch.mjs` helper.

## Report contract

### Recommendation

**Recommend a shared-harness extension here.** Final reporting needs to
aggregate results by phase across many cases, and that belongs in the shared
report path rather than in a benchmark-local sidecar.

### Proposed shared contract

`adapter.runStage` may return:

```js
{
  ok,
  durationMs,
  evaluation: {
    phaseId,
    validators,
    quantitative,
    artifact_paths,
    notes,
  },
  judge,
}
```

The shared harness then:

1. Stores `raw.evaluation` as `stage.evaluation` in `runCase`.
2. Aggregates `aggregate.phase_breakdown[phaseId]` in `metrics.mjs`.
3. Renders a **Per-Phase Breakdown** section in `reporter.mjs` for JSON, MD,
   and HTML.

Recommended `phase_breakdown` fields:

```js
phase_breakdown: {
  phase3: {
    case_count,
    pass_rate,
    mean_duration_ms,
    validator_pass_rate: {
      coverage_match_top,
      coverage_match_sub,
      ...
    }
  },
  ...
}
```

### Recommended option — shared reporter extension

**Pros**

- Final report truly aggregates each phase.
- Reusable by other adapters.
- Preserves the “shared harness reporter is the output path” rule.

**Cons**

- Real shared-library change.
- Needs tests in `lib/eval-harness`.

### Alternative — skill-local summary sidecar

**Pros**

- Smaller immediate blast radius.

**Cons**

- Reintroduces benchmark-local reporting logic.
- Conflicts with the goal of deleting custom aggregators/dashboards.

### Decision

Extend the shared harness for `stage.evaluation` and `aggregate.phase_breakdown`
instead of adding a benchmark-local summary layer.

## Adapter and cases files

### `cases.live.json`

Two cases only, one per ticket baseline:

```json
{
  "cases": [
    {
      "id": "BCFR-3801-live",
      "feature_id": "BCFR-3801",
      "fixture": "skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/fixtures/BCFR-3801/baseline",
      "suite": "truth",
      "expected_verdict": "pass",
      "tags": ["truth", "non_user_facing"]
    },
    {
      "id": "BCIN-976-live",
      "feature_id": "BCIN-976",
      "fixture": "skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/fixtures/BCIN-976/baseline",
      "suite": "truth",
      "expected_verdict": "pass",
      "tags": ["truth", "user_facing"]
    }
  ]
}
```

### `cases.phase-matrix.json`

One case per `ticket x phase`:

```json
{
  "cases": [
    {
      "id": "BCFR-3801-phase3",
      "feature_id": "BCFR-3801",
      "phase_id": "phase3",
      "fixture": "skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/fixtures/BCFR-3801/phases/phase3",
      "suite": "phase-matrix",
      "expected_verdict": "pass",
      "tags": ["phase-matrix", "phase3", "non_user_facing"]
    }
  ]
}
```

In the final implementation, `cases.phase-matrix.json` contains 14 cases:
2 tickets x 7 phases.

Case ID convention is fixed: `<FEATURE_ID>-<phaseId>`, for example:

- `BCFR-3801-phase3`
- `BCFR-3801-phase4a`
- `BCFR-3801-phase4b`
- `BCFR-3801-phase5a`
- `BCFR-3801-phase5b`
- `BCFR-3801-phase6`
- `BCFR-3801-phase7`
- `BCIN-976-phase3`
- `BCIN-976-phase4a`
- `BCIN-976-phase4b`
- `BCIN-976-phase5a`
- `BCIN-976-phase5b`
- `BCIN-976-phase6`
- `BCIN-976-phase7`

## Fixture staleness contract (`scripts/checkFixtureStaleness.mjs`)

The redesigned benchmark continues to use `check:fixtures`, but its contract
must expand from a single validator/fixture pair to the new baseline + phase
fixture pack.

### Inputs

- `.fixture-baseline.json`
- the committed fixture tree under `benchmarks/qa-plan-v2/fixtures/`
- the source files that materially affect fixture generation or evaluation:
  - `scripts/generate-fixture.sh`
  - `scripts/lib/evalPhaseRunner.mjs`
  - `scripts/lib/qaPlanValidators.mjs`
  - `benchmarks/qa-plan-v2/perPhase/coverageMatch.mjs`

### Seed mode

`node scripts/checkFixtureStaleness.mjs --seed` writes `.fixture-baseline.json`
with:

```json
{
  "schema_version": 2,
  "baseline_commit": "<git-sha>",
  "source_hashes": {
    "scripts/generate-fixture.sh": "<sha256>",
    "scripts/lib/evalPhaseRunner.mjs": "<sha256>",
    "scripts/lib/qaPlanValidators.mjs": "<sha256>",
    "benchmarks/qa-plan-v2/perPhase/coverageMatch.mjs": "<sha256>"
  },
  "fixture_hashes": {
    "BCFR-3801/baseline": "<sha256>",
    "BCFR-3801/phases/phase3": "<sha256>",
    "BCFR-3801/phases/phase4a": "<sha256>"
  }
}
```

`fixture_hashes` are directory-content hashes computed from the recursive file
list plus file contents, excluding transient eval output.

### Check mode

Normal execution:

- **PASS (exit 0)** when tracked source hashes are unchanged, or when tracked
  source hashes changed **and** the fixture hashes changed in a coordinated
  update.
- **FAIL (exit 1)** when tracked source hashes changed but the committed fixture
  hashes did not.
- **USAGE / INFRA ERROR (exit 2)** for malformed baseline JSON, missing tracked
  files, or unsupported CLI arguments.

This makes the “generate once, refresh on change” policy enforceable.

## Migration surface

### Correct package surface

The package scripts to change live in:

- `skills/qa-plan-orchestrator/package.json`

There is **no** existing benchmark-local `benchmarks/qa-plan-v2/package.json`.
Do not design around one unless you intentionally create it.

### Recommended package scripts

Recommended root skill scripts:

```json
{
  "scripts": {
    "test": "vitest run",
    "eval": "node ../../lib/eval-harness/run-eval.mjs --adapter-path benchmarks/qa-plan-v2/adapter.phase-fixture.mjs --cases benchmarks/qa-plan-v2/cases.phase-matrix.json",
    "eval:live": "node ../../lib/eval-harness/run-eval.mjs --adapter-path benchmarks/qa-plan-v2/adapter.live.mjs --cases benchmarks/qa-plan-v2/cases.live.json --concurrency 1",
    "check:fixtures": "node scripts/checkFixtureStaleness.mjs"
  }
}
```

If `--adapter-path` is rejected during implementation, the fallback is a
minimal pass-through wrapper script. That fallback is acceptable only if it
contains **no benchmark logic** beyond forwarding to the shared harness.

## Shared-library vs skill-specific changes

### Shared library changes (`lib/eval-harness/`)

| File | Change |
|---|---|
| `run-eval.mjs` | Add `--adapter-path` support so benchmark-local adapters can be used without hardcoding a central map. |
| `runCase.mjs` | Preserve `raw.evaluation` as `stage.evaluation`. |
| `metrics.mjs` | Aggregate `phase_breakdown`. |
| `reporter.mjs` | Render per-phase aggregate sections in JSON/MD/HTML. |
| tests under `lib/eval-harness/tests/` | Cover adapter-path loading, stage.evaluation propagation, and phase_breakdown rendering. |

### Skill-specific changes (`skills/qa-plan-orchestrator/`)

| File / area | Change |
|---|---|
| `benchmarks/qa-plan-v2/adapter.live.mjs` | New live sequential adapter. |
| `benchmarks/qa-plan-v2/adapter.phase-fixture.mjs` | New phase-matrix adapter. |
| `benchmarks/qa-plan-v2/cases.live.json` | Two live truth cases. |
| `benchmarks/qa-plan-v2/cases.phase-matrix.json` | 14 phase-parallel cases. |
| `benchmarks/qa-plan-v2/README.md` | Document live-vs-phase-matrix workflows. |
| `benchmarks/qa-plan-v2/lib/guardrails.mjs` | Add `coverage_match_top`, `coverage_match_sub`, and `no_defect_issues_in_context`. |
| `benchmarks/qa-plan-v2/perPhase/coverageMatch.mjs` | Pure comparison helper. |
| `benchmarks/qa-plan-v2/perPhase/*` | Keep phase evaluators for detailed evaluation payloads. |
| `scripts/generate-fixture.sh` | Generate baseline + per-phase fixture packs and expected outputs. |
| `scripts/lib/evalPhaseRunner.mjs` or `runPhase.mjs` | Expose phase execution for benchmark invocation. |
| `skills/qa-plan-orchestrator/package.json` | Rewire `eval` and `eval:live`. |

## Deletions / retirements

| File | Reason |
|---|---|
| `benchmarks/qa-plan-v2/run-eval.mjs` | Replaced by shared harness CLI usage. |
| `benchmarks/qa-plan-v2/run-eval-harness.mjs` | Replaced by shared harness CLI usage unless kept as a pure fallback wrapper. |
| `benchmarks/qa-plan-v2/aggregate.mjs` | Shared reporter becomes the only reporting path. |
| `benchmarks/qa-plan-v2/dashboard.mjs` | Shared reporter HTML replaces it. |
| `benchmarks/qa-plan-v2/lib/roundLoop.mjs`, `retryConfig.mjs`, `phaseRetryConfig.mjs`, `feedbackFile.mjs` | Retry/failure-loop machinery is not part of the redesigned benchmark. |
| `benchmarks/qa-plan-v2/lib/enhancementHints.mjs`, `failureReport.mjs`, `interactiveDebugger.mjs`, `comprehensiveAnalyzer.mjs` | Out of scope for the harness-conformant redesign. |
| old fixtures `BCIN-7289`, `NUF-0001`, `EDGE-0001`, `NEG-0001` | Replaced by the two ticket baselines plus per-phase fixture packs. |

## Testing strategy

### Unit (deterministic, no network)

- `perPhase/test/coverageMatch.test.mjs`
  - alias table,
  - threshold math,
  - `label_map.json` override,
  - unmapped labels,
  - missing golden / generated artifacts.
- `test/adapter.live.test.mjs`
  - `runStage` invokes `scripts/lib/evalPhaseRunner.mjs`,
  - live stage namespaces stay aligned with harness stage IDs.
- `test/adapter.phase-fixture.test.mjs`
  - phase fixture hydration,
  - expected artifact comparison,
  - `evaluation.phaseId` matches the case's logical phase ID.
- `lib/tests/defectFilter.test.mjs`
  - `EVAL_FIXTURE_MODE=1` strips `Defect`,
  - unset mode is a no-op.
- `lib/tests/noDefectGuardrail.test.mjs`
  - passes on clean related-issues content,
  - fails on synthetic `Defect` lines.
- adapter tests
  - `adapter.live` invokes the real phase runner,
  - `adapter.phase-fixture` hydrates fixture input and compares against expected.
- shared harness tests
  - `--adapter-path`,
  - `stage.evaluation` propagation,
  - `phase_breakdown` aggregation/reporting.

### Integration / smoke

- `npm run eval -- --judge-mode stub`
  - phase-matrix run,
  - high concurrency,
  - all phase cases pass.
- `npm run eval:live -- --judge-mode stub`
  - two live cases,
  - real phase execution,
  - all live gates pass.
- `bash scripts/generate-fixture.sh BCFR-3801`
  - baseline + per-phase fixtures regenerated,
  - no fixture generation occurs during normal eval runs.

### Regression signal

The final shared report must expose:

- case-level verdicts,
- per-phase breakdown across all phase cases,
- guardrail pass/fail,
- phase-level quantitative metrics,
- observability-only leaf coverage scores when enabled.

## Risks & open questions

1. **Exact insertion point for Jira related-issues filtering**  
   Resolved: `scripts/lib/runPhase.mjs:spawnPhase1Agents()` after
   `runSourceFamilyAgents()` returns and before post-validation snapshots.
2. **Shared `--adapter-path` addition**  
   If rejected, a thin pass-through wrapper is the fallback.
3. **Report schema churn**  
   `stage.evaluation` and `phase_breakdown` touch shared harness contracts and
   must be versioned carefully in tests.
4. **Phase fixture drift**  
   If a canonical run changes but fixtures are not refreshed, phase-matrix eval
   becomes misleading; the staleness check must remain strict.
5. **Alias-table completeness**  
   The default phase-6 label aliases may need local overrides over time.

## Success criteria

- `generate-fixture.sh` produces:
  - one baseline fixture pack per ticket,
  - seven per-phase fixtures per ticket,
  - expected outputs for every phase.
- `npm run eval` does **not** regenerate fixtures; it consumes committed
  fixtures only.
- `npm run eval:live` proves `adapter.runStage` executes real phases 3–7.
- `coverage_match_top` and `coverage_match_sub` hard-gate through guardrails.
- The shared JSON/MD/HTML report includes `phase_breakdown`.
- `skills/qa-plan-orchestrator/package.json` is the script surface that changes.
- Production `bash scripts/run.sh <KEY>` still includes `Defect` issues when
  `EVAL_FIXTURE_MODE` is unset.
