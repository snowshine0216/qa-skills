# qa-plan-orchestrator Eval Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the current four-case eval with the reviewed migration-first phase-matrix benchmark: repo-local goldens, canonical-run-derived fixtures, shared harness reporting, and an agent-driven 14-case orchestrator.

**Architecture:** Keep the shared eval harness and current qa-plan-orchestrator phase code, but add one canonical phase-matrix source of truth, one fixture-snapshot pipeline, and one single-case runner that the outer orchestrator can fan out across 14 cases. Repo-local goldens and `run.json` provenance become the stable fixture contract, while `SUBAGENT_RUNTIME=claude` is the only authoritative benchmark path and `SUBAGENT_RUNTIME=copilot` stays smoke-only with an explicit non-authoritative banner.

**Tech Stack:** Node.js ESM, Vitest, native `fs/promises`, existing `lib/eval-harness/*`, existing `skills/qa-plan-orchestrator/scripts/lib/*`, existing spawn-manifest bridge.

---

## Notes for the executor

- All paths are relative to `/Users/xuyin/Documents/Repository/qa-skills/.claude/worktrees/brave-nightingale-c0806a/`.
- This plan follows the accepted `/plan-eng-review` decisions, not stale spec text. In particular:
  - Goldens live in the repo, not `~/Downloads`.
  - `run.json` must record canonical-run provenance and `generate-fixture.sh` must validate it.
  - `SUBAGENT_RUNTIME=claude` is the only authoritative benchmark runtime.
  - `SUBAGENT_RUNTIME=copilot` is smoke-only; its report must say so and `eval_model` is configured-only metadata there.
  - `timeout_derived_case_count` stays deleted.
- Reuse `skills/qa-plan-orchestrator/scripts/lib/evalFixtures.mjs` and sibling Node helpers; do not rebuild copy/hash logic in bash.
- `allocIsolatedRunDir` already lives in `lib/eval-harness/isolation.mjs`. Do not invent a new file for it.
- The repo-root `.gitignore` swallows `skills/*/scripts/**`. Any new files under `skills/qa-plan-orchestrator/scripts/**` or `skills/qa-plan-orchestrator/scripts/test/**` must be staged with `git add -f`.
- Use repo-root commands unless a step explicitly `cd`s into the skill directory.
- Leave legacy eval entrypoints in place until the new orchestrator path is green; rewire the package script first, then delete dead code in a separate cleanup.

## Progress snapshot

- [x] **Task 1 complete:** canonical phase matrix source of truth shipped in:
  - `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/phaseMatrix.mjs`
  - `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/phaseMatrix.test.mjs`
- [x] Task 1 review loop complete:
  - spec review passed
  - code-quality review passed after helper coverage + freeze-hardening follow-ups
- [ ] Task 2 not started in code
- [ ] Task 3 not started in code
- [ ] Task 4 not started in code
- [ ] Task 5 not started in code
- [ ] Task 6 not started in code
- [ ] Task 7 not started in code

Task 1 commits already on branch:

- `f174150` — `feat(qpo-eval): add canonical phase matrix`
- `0ce51fb` — `test(qpo-eval): cover phase matrix helpers`
- `e1e1bdb` — `test(qpo-eval): verify phase matrix immutability`
- `d09d1f8` — `test(qpo-eval): cover all baseline ticket freezes`

## Target file structure

```text
.github/
└── agents/
    └── qa-plan-eval-case-runner.agent.md

lib/eval-harness/
├── runCase.mjs
├── runBatch.mjs
├── metrics.mjs
├── reporter.mjs
└── tests/
    ├── runCase.test.mjs
    ├── runBatch.test.mjs
    ├── metrics.test.mjs
    └── reporter.test.mjs

skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/
├── README.md
├── adapter.mjs
├── cases.json
├── goldens/
│   ├── BCFR-3801.md
│   └── BCIN-976.md
├── lib/
│   └── phaseMatrix.mjs
└── test/
    ├── adapter.test.mjs
    ├── phaseMatrix.test.mjs
    ├── runEval.orchestratorIntegration.test.mjs
    └── orchestratorParallelism.test.mjs

skills/qa-plan-orchestrator/scripts/
├── checkFixtureStaleness.mjs
├── generate-fixture.sh
├── run-eval-orchestrator.mjs
├── lib/
│   ├── costTrackerHook.mjs
│   ├── evalFixtures.mjs
│   ├── evalPhaseRunner.mjs
│   ├── generateFixture.mjs
│   ├── runPhase.mjs
│   ├── spawnAgents.mjs
│   └── workflowState.mjs
└── test/
    ├── checkFixtureStaleness.test.mjs
    ├── evalFixtures.test.mjs
    ├── evalPhaseRunner.test.mjs
    ├── generateFixture.test.mjs
    ├── runPhase.test.mjs
    └── workflowState.test.mjs

Jenkinsfile
skills/qa-plan-orchestrator/package.json
```

## Task list

### Task 1: Canonical phase-matrix source of truth

- [x] Create `benchmarks/qa-plan-v2/lib/phaseMatrix.mjs`.
- [x] Create `benchmarks/qa-plan-v2/test/phaseMatrix.test.mjs`.
- [x] Freeze the canonical ticket and phase metadata.
- [x] Keep `expected_verdict` in snake_case to match the existing eval-harness schema.

Validation already completed:

```bash
npm run test:vitest -- skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/phaseMatrix.test.mjs
```

### Task 2: Preserve case metadata and raw evaluator payloads in the shared harness

**Files:**
- Modify: `lib/eval-harness/runCase.mjs`
- Modify: `lib/eval-harness/runBatch.mjs`
- Modify: `lib/eval-harness/tests/runCase.test.mjs`
- Modify: `lib/eval-harness/tests/runBatch.test.mjs`

- [ ] Add failing tests that prove case-level `featureId`, `phaseId`, and `expectedDir` survive from `caseDef` into `result.json`.
- [ ] Add failing tests that prove raw `evaluation` and `model` payloads survive even when a phase returns structured metadata.
- [ ] Update `runCase.mjs` to resolve logical case metadata once, preserve it in the result object, and avoid collapsing the raw evaluator payload.
- [ ] Update `runBatch.mjs` to aggregate and emit the richer case objects without stripping fields.
- [ ] Re-run the targeted Vitest files, then the repo test suite.

Targeted loop:

```bash
npm run test:vitest -- lib/eval-harness/tests/runCase.test.mjs lib/eval-harness/tests/runBatch.test.mjs
```

Expected end state:

- Every case result carries `featureId`, `phaseId`, and `expectedDir`.
- `evaluation` stays the raw adapter/evaluator output shape.
- `model` stays attached for downstream authority reporting.

### Task 3: Phase-aware aggregate metrics and non-authoritative report rendering

**Files:**
- Modify: `lib/eval-harness/metrics.mjs`
- Modify: `lib/eval-harness/reporter.mjs`
- Modify: `lib/eval-harness/tests/metrics.test.mjs`
- Modify: `lib/eval-harness/tests/reporter.test.mjs`

- [ ] Add failing metrics tests for `phase_breakdown` with exactly seven keys.
- [ ] Add failing reporter tests for the non-authoritative Copilot banner and phase breakdown table rendering.
- [ ] Implement `phase_breakdown` aggregation over durations, case elapsed, token coverage, cost, validators, and guardrails.
- [ ] Render an explicit authority banner in Markdown/HTML when `aggregate.authoritative === false`.
- [ ] Keep top-line metrics intact while adding the phase table.

Targeted loop:

```bash
npm run test:vitest -- lib/eval-harness/tests/metrics.test.mjs lib/eval-harness/tests/reporter.test.mjs
```

Expected end state:

- Reports expose a seven-key `phase_breakdown`.
- Copilot-path reports clearly warn they are non-authoritative.
- Claude-path reports remain authoritative and comparable.

### Task 4: Canonical-run provenance in `run.json` and eval-only defect filtering

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/workflowState.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/test/workflowState.test.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/test/runPhase.test.mjs`

- [ ] Add failing tests for `run.json` provenance defaults and persistence.
- [ ] Add failing tests that show production runs still include `Defect` issues when `EVAL_FIXTURE_MODE` is unset.
- [ ] Persist `eval_fixture_provenance` in `run.json` via `saveState()`.
- [ ] Initialize `blocking_issues`, `advisories`, and `bypass_audit_log` defensively in the run state.
- [ ] Filter `Defect` only in eval-fixture mode, not in production.

Targeted loop:

```bash
npm run test:vitest -- skills/qa-plan-orchestrator/scripts/test/workflowState.test.mjs skills/qa-plan-orchestrator/scripts/test/runPhase.test.mjs
```

Expected end state:

- Canonical fixture provenance is durable and machine-readable.
- Eval fixtures exclude defect noise only in the benchmark path.
- Production behavior remains unchanged.

### Task 5: Repo-local goldens, fixture packs, and staleness enforcement

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/evalFixtures.mjs`
- Create: `skills/qa-plan-orchestrator/scripts/lib/generateFixture.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/generate-fixture.sh`
- Modify: `skills/qa-plan-orchestrator/scripts/checkFixtureStaleness.mjs`
- Modify/Create tests under `skills/qa-plan-orchestrator/scripts/test/`
- Create committed goldens under `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/goldens/`

- [ ] Add failing tests for repo-local golden lookup and phase-pack snapshot paths.
- [ ] Add failing subprocess coverage for `generate-fixture.sh` rejecting missing provenance.
- [ ] Move fixture generation logic into Node helpers and keep bash as a thin wrapper.
- [ ] Expand staleness checking to cover goldens, manifests, and phase packs.
- [ ] Add or wire `npm run check:fixtures`.

Targeted loop:

```bash
npm run test:vitest -- skills/qa-plan-orchestrator/scripts/test/evalFixtures.test.mjs skills/qa-plan-orchestrator/scripts/test/generateFixture.test.mjs skills/qa-plan-orchestrator/scripts/test/checkFixtureStaleness.test.mjs
```

Expected end state:

- Fixture generation snapshots repo-local goldens and all seven phase packs.
- Missing provenance fails loudly.
- Fixture drift is testable and CI-enforced.

### Task 6: Single-case eval runner plus 14-case adapter/cases

**Files:**
- Modify: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/adapter.mjs`
- Modify: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/cases.json`
- Create: `skills/qa-plan-orchestrator/scripts/lib/evalPhaseRunner.mjs`
- Modify/Create tests:
  - `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/adapter.test.mjs`
  - `skills/qa-plan-orchestrator/scripts/test/evalPhaseRunner.test.mjs`

- [ ] Add failing tests that load the canonical 14-case matrix from `cases.json`.
- [ ] Add failing tests for the single-case runner writing one `result.json`.
- [ ] Rewrite the adapter to load one logical phase case at a time and call `runPhase`.
- [ ] Make the runner allocate an isolated run dir, execute exactly one phase case, and write the shared harness output.

Targeted loop:

```bash
npm run test:vitest -- skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/adapter.test.mjs skills/qa-plan-orchestrator/scripts/test/evalPhaseRunner.test.mjs
```

Expected end state:

- `cases.json` enumerates the 14 canonical phase cases.
- One runner invocation produces one shared-harness-compatible case result.
- Adapter and runner agree on fixture, expected, and phase metadata.

### Task 7: Outer orchestrator, agent wiring, package surface, and CI gate

**Files:**
- Create/modify: `.github/agents/qa-plan-eval-case-runner.agent.md`
- Modify: `skills/qa-plan-orchestrator/scripts/lib/spawnAgents.mjs`
- Modify/Create: `skills/qa-plan-orchestrator/scripts/run-eval-orchestrator.mjs`
- Modify/Create tests:
  - `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/runEval.orchestratorIntegration.test.mjs`
  - `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/orchestratorParallelism.test.mjs`
- Modify: `skills/qa-plan-orchestrator/package.json`
- Modify: `Jenkinsfile`
- Modify docs that describe `npm run eval`

- [ ] Add failing tests for the authoritative/runtime split and narrow parallelism guard.
- [ ] Reuse the shared manifest helper for the 14-case fan-out.
- [ ] Materialize or dispatch all 14 cases, wait for all results, and write the aggregate report.
- [ ] Treat Claude runs as authoritative and Copilot runs as smoke-only with `eval_model_source: configured-only`.
- [ ] Rewire `npm run eval` to the new orchestrator and add a concrete `npm run check:fixtures` gate in Jenkins.

Targeted loop:

```bash
npm run test:vitest -- skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/runEval.orchestratorIntegration.test.mjs skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/orchestratorParallelism.test.mjs
```

Expected end state:

- `npm run eval` fans out 14 cases through the spawn bridge.
- Copilot runs are clearly non-authoritative.
- Jenkins enforces fixture freshness with `npm run check:fixtures`.

## Final verification gate

Run after each task’s targeted loop, then again at the end:

```bash
npm test
```

Optional focused commands that the final implementation must make meaningful:

```bash
npm run check:fixtures
npm run eval
```
