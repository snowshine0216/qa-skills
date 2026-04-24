# qa-plan-orchestrator eval redesign

**Date:** 2026-04-22  
**Status:** Approved design, awaiting implementation plan  
**Owner:** QA tooling

## Purpose

Replace the existing `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/` eval
with a harness-conformant design based on a single benchmark mode:

1. **Phase-matrix eval** is the only benchmark mode — each phase has a
   fixture-backed input snapshot and a phase-specific expected output, so cases
   can run in parallel without relying on previous phases to execute in the same
   run. Sequential production runs are fixture-generation prerequisites, not a
   second eval mode.
2. Exactly two ticket baselines — `BCFR-3801` (non-user-facing) and
   `BCIN-976` (user-facing) — each pinned to a hand-authored golden final plan
   in `~/Downloads/qa-plan-bcfr-3801.md` and
   `~/Downloads/qa-plan-bcin-976.md`.
3. Eval-only exclusion of internal Jira `Defect` issues **during fixture
   generation only**, never during real-user orchestrator runs.
4. Shared-harness reporting as the only reporting surface for stage, case, and
   phase outputs, with targeted shared-library extensions for per-phase
   aggregation and stage performance accounting.

## Terminology

- **Phase** — the primary unit of work in this design (`phase3`, `phase4a`,
  `phase4b`, `phase5a`, `phase5b`, `phase6`, `phase7`). All aggregation,
  reporting, and guardrail selection resolve by `phaseId`.
- **Harness stage** — used only when discussing shared eval-harness internals
  (the `runCase.mjs` stage object, `stageId` constant). The benchmark adapter
  exposes one constant harness stage name (`phase_under_test`); logical phase
  identity always comes from `evaluation.phaseId`, not from `stageId`.

## Recommended execution model

Use a **single** benchmark mode:

| Mode | Goal | Case granularity | Parallelism | Recommendation |
|---|---|---|---|---|
| **Phase-matrix eval** | Fast regression detection with deterministic, fixture-backed expected outputs and per-phase real execution | one case per `ticket x phase` | high | **Required** |

Why this design is recommended:

- It satisfies the requirement to run each stage in parallel by mapping each
  logical phase into an independent benchmark case.
- It gives each phase its own eval result, duration, token record, and cost
  record.
- It keeps the final benchmark output to one shared harness report rather than
  splitting review across multiple run modes.
- It avoids fake concurrency inside a single live feature pipeline, where later
  phases depend on artifacts produced by earlier phases.

Execution invariants:

- **Parallelism applies only across phase-matrix benchmark cases.**
- **Production orchestrator runs and canonical baseline fixture generation
  remain sequential**, but they are fixture-production workflows, not benchmark
  modes.
- **One shared harness report is the final aggregated benchmark artifact** for
  each eval run.
- The `npm run eval` entrypoint uses the **spawn bridge** to dispatch each case
  as an independent subagent — compatible with both Claude Code (Agent tool) and
  Copilot (`runSubagent`). All 14 cases fan out simultaneously without requiring
  a single-process semaphore or the Claude CLI's `--concurrency` flag. Subagent
  runtime is controlled by `SUBAGENT_RUNTIME` env var: `copilot` (default) or
  `claude`.
- **Execution context for `SUBAGENT_RUNTIME=claude`:** `run-eval-orchestrator.mjs`
  is not a standalone Node.js script on this path — it is invoked by a Claude Code
  agent operating under `SPAWN_BRIDGE=orchestrator`. The spawn bridge routes each
  `runSubagent()` call back to that outer Claude Code agent as an Agent tool call.
  Because the orchestrator collects all 14 case promises via `.map()` before
  awaiting any of them (i.e., all `runSubagent()` calls return promises in a single
  synchronous frame), the Claude Code agent sees all 14 Agent tool requests within
  the same response turn and dispatches them in parallel. No explicit batching or
  semaphore is needed — the parallelism emerges from the JavaScript event loop
  completing the `.map()` before any `await` yields control.
  **Hard guard — standalone invocation detection.** At startup,
  `run-eval-orchestrator.mjs` must check that `SPAWN_BRIDGE === 'orchestrator'`
  OR `SUBAGENT_RUNTIME === 'copilot'`. The Copilot path sets
  `SUBAGENT_RUNTIME=copilot` and may have `SPAWN_BRIDGE=copilot` — both are
  valid and must not be rejected. If neither condition holds (e.g., the script
  is invoked directly via `node scripts/run-eval-orchestrator.mjs` with no env
  vars), the orchestrator must print a clear error and exit before dispatching
  any subagent:
  ```
  Error: SPAWN_BRIDGE must be "orchestrator" (Claude path) or SUBAGENT_RUNTIME must be "copilot" (Copilot path).
  Run via a Claude Code agent (SPAWN_BRIDGE=orchestrator) or via the Copilot runner (SUBAGENT_RUNTIME=copilot).
  Direct node invocation produces serial execution and is not supported.
  ```
  This prevents silent serial degradation that would appear to succeed while
  violating the parallelism guarantee.
  **Claude Code concurrency ceiling:** Claude Code dispatches all Agent tool
  requests presented in a single response turn simultaneously. At 14 cases, this
  benchmark operates well within the observed parallel dispatch capacity. No
  additional semaphore or batching is needed. If future ticket baselines grow
  beyond ~30 cases, re-evaluate whether the outer agent's concurrency ceiling
  requires explicit batching.
  **Observable concurrency contract.** The claim that all 14 cases dispatch in
  parallel is based on observed Claude Code behaviour, not a documented platform
  guarantee. To make this verifiable and enforceable as a benchmark contract,
  the orchestrator must record concurrency evidence and the smoke test must
  assert it:
  1. **Record `dispatch_spread_ms`** — immediately after the synchronous `.map()`
     call returns and **before** `await Promise.allSettled(...)`, compute
     `max(dispatchTime values) - min(dispatchTime values)` and store it in the
     aggregate as `dispatch_spread_ms`. This computation must happen before the
     `await` because `dispatchTime` records are stale by the time settlement
     completes. Because all `dispatchTime` entries are recorded synchronously
     inside the `.map()` callback (no `await`), `dispatch_spread_ms` reflects
     only JavaScript event-loop jitter — it will be single-digit milliseconds for
     true parallel dispatch and grow linearly with case count for serial dispatch.
  2. **Emit a warning if spread is large.** After `.map()` completes, if
     `dispatch_spread_ms >= PARALLEL_DISPATCH_THRESHOLD_MS` (default: 2000 ms,
     overridable via env var), the orchestrator must print:
     ```
     [eval] WARNING: dispatch_spread_ms=<N> meets or exceeds threshold <T>ms.
     Cases may have been dispatched serially or with heavy throttling.
     Parallelism guarantee is not satisfied — benchmark results are not comparable to a parallel run.
     ```
     This is a warning, not an abort — the run completes and the report is
     generated, but the warning surfaces in both the console and the aggregate
     as `dispatch_serial_warning: true`.
  3. **Smoke test must verify concurrency.** The eval smoke test must assert
     `aggregate.dispatch_spread_ms < aggregate.parallel_dispatch_threshold_ms`
     and fail with a clear message if the threshold is exceeded. The test reads
     the threshold from `aggregate.parallel_dispatch_threshold_ms` (the stored
     JSON value) rather than from the `PARALLEL_DISPATCH_THRESHOLD_MS` env var
     so the assertion is stable regardless of whether the env var is set at
     test time. This converts "parallelism should happen" from an assumption
     into an enforceable regression signal: if the Claude Code dispatch model
     changes or a future code change accidentally introduces an `await` inside
     `.map()`, the smoke test catches it.
  These three fields must appear in the top-level `aggregate` JSON object:
  `dispatch_spread_ms` (number, milliseconds), `dispatch_serial_warning` (boolean),
  and `parallel_dispatch_threshold_ms` (number, the threshold used for the check).
- **Hard constraint — never `await` inside the `.map()` callback.** All fixture
  path validation and `dispatchTime` recording must run synchronously before or
  inside the `.map()` callback. Introducing any `await` inside `.map()` — even for
  logging or a single file check — silently collapses all 14 cases to serial
  dispatch, causing `dispatch_spread_ms` to spike and the smoke test to fail.
  Verify during code review that the `.map()` body contains no `await`.

## Scope & non-goals

**In scope**

- Two canonical ticket baselines: `BCFR-3801`, `BCIN-976`.
- A **fixture lifecycle contract** that generates:
  - one canonical baseline fixture per ticket,
  - one phase fixture per ticket for each of `phase3`, `phase4a`, `phase4b`,
    `phase5a`, `phase5b`, `phase6`, `phase7`,
  - one expected-output snapshot per phase fixture.
- A **single benchmark adapter** at `benchmarks/qa-plan-v2/adapter.mjs` whose
  `runStage` executes exactly one phase against a per-phase fixture and
  compares it with that phase's expected output.
- Deterministic phase-6 coverage parity logic (`coverageMatch`) used for
  hard-gating.
- Observability-only LLM leaf-coverage judging for phase 6.
- Eval-only `Defect` filtering during fixture generation.
- A report contract that records per-stage performance data, aggregates results
  by **phase** across phase-matrix cases, and exposes one final aggregated
  benchmark result in the shared report.
- A corrected migration surface: update
  `skills/qa-plan-orchestrator/package.json`, not a non-existent
  benchmark-local `package.json`.

**Out of scope**

- No separate live-truth benchmark mode or benchmark-suite runner.
- No changes to the production orchestrator prompts for phases 3–7.
- No fixture regeneration on every eval run.
- No true concurrent execution of dependent phases inside one run directory.
- No custom benchmark-local scoring engine or dashboard.
- No shared-harness gate-engine rewrite in this iteration. New hard gates use
  the current guardrail-based contract.
- No shared-harness `--adapter-path` addition. The existing adapter-name map is
  sufficient for this benchmark.
## Parallelism scope

Be explicit about the three execution layers:

1. **Spawn-bridge case parallelism**  
   Delivered by `scripts/run-eval-orchestrator.mjs`, which reads `cases.json`
   and dispatches each case as an independent subagent via the spawn bridge. In
   Claude Code the Agent tool is used; in Copilot, `runSubagent` with
   `.github/agents/qa-plan-eval-case-runner.agent.md`. This is the parallelism
   mechanism — not a Node.js semaphore within a single process.

2. **Phase-matrix case independence (new)**  
   Delivered by the **phase-matrix** fixture design: each `ticket x phase`
   fixture is a self-contained input snapshot, so `phase3`, `phase4a`,
   `phase4b`, `phase5a`, `phase5b`, `phase6`, and `phase7` can all be dispatched
   as independent subagents without any shared run-directory state.

3. **Sequential non-benchmark workflows**  
   The production orchestrator workflow and the canonical baseline run used to
   generate fixtures remain sequential for one feature. These workflows must
   preserve phase order because each later phase depends on artifacts created by
   earlier phases.

4. **Not supported / not recommended**  
   Running `phase4a`, `phase4b`, `phase5a`, etc. concurrently inside the same
   live feature pipeline is explicitly out of scope because those phases are
   data-dependent in production. The design avoids fake concurrency by lifting
   them into independently fixture-backed benchmark cases.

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
| `phase6` | phase-6-ready run state | `golden_qa_plan.md` (required), optional `label_map.json`. Note: `drafts/qa_plan_phase6_r1.md` is the artifact phase6 *produces* — it must not be placed in `expected/`. |
| `phase7` | phase-7-ready run state | `qa_plan_final.md`, `context/finalization_record_<KEY>.md`, `context/final_plan_summary_<KEY>.md` |

The expected outputs are derived from the canonical sequential run; for phase 6
and phase 7 they are additionally anchored to the hand-authored golden final
plan.

### Phase input file inclusion contract

Each phase `input/` directory must contain **only** the artifacts that were
present in the canonical run **at the moment that phase was about to start** —
i.e., the outputs of all prior phases and the base context, but no artifacts
produced by the phase under test or any later phase. This is what makes each
case self-contained and prevents the evaluator from trivially finding expected
artifacts that were pre-copied from the canonical run.

`generate-fixture.sh` must copy files from the canonical run directory according
to the following include lists. Any file in the canonical run directory that is
**not** listed for a given phase's input must be excluded. File name tokens
`<KEY>` expand to the ticket key (e.g. `BCFR-3801`).

| Phase directory | Files to include from the canonical run |
|---|---|
| `phase3/input/` | `task.json`, `run.json`, `evidence_manifest.json`, `context/jira_*.md` (all Jira context files: issue, related issues, PR, etc.), any other phase-0–2 context files (e.g. `context/feature_summary_<KEY>.md`). **Exclude** all phase-3+ output artifacts. |
| `phase3/expected/` | `context/coverage_ledger_<KEY>.md` (required), `context/coverage_ledger_<KEY>.json` (optional). |
| `phase4a/input/` | Everything in `phase3/input/` **plus** `context/coverage_ledger_<KEY>.md` and `context/coverage_ledger_<KEY>.json` (if present). |
| `phase4a/expected/` | `drafts/qa_plan_phase4a_r1.md` (required). |
| `phase4b/input/` | Everything in `phase4a/input/` **plus** `drafts/qa_plan_phase4a_r1.md`. |
| `phase4b/expected/` | `drafts/qa_plan_phase4b_r1.md` (required). |
| `phase5a/input/` | Everything in `phase4b/input/` **plus** `drafts/qa_plan_phase4b_r1.md`. |
| `phase5a/expected/` | `context/review_delta_<KEY>.md` and `context/review_notes_<KEY>.md` (both required). |
| `phase5b/input/` | Everything in `phase5a/input/` **plus** `context/review_delta_<KEY>.md` and `context/review_notes_<KEY>.md`. |
| `phase5b/expected/` | `context/checkpoint_audit_<KEY>.md` and `context/checkpoint_delta_<KEY>.md` (both required). |
| `phase6/input/` | Everything in `phase5b/input/` **plus** `context/checkpoint_audit_<KEY>.md` and `context/checkpoint_delta_<KEY>.md`. |
| `phase6/expected/` | `golden_qa_plan.md` (required — sourced from `~/Downloads/qa-plan-<key-lowercase>.md`, the same hand-authored file that "The script then:" step 2 copies to `fixtures/<KEY>/baseline/expected/golden_qa_plan.md`; NOT from the canonical run directory). Also copy `label_map.json` into `expected/` (not `input/`) if present in the canonical run — the phase-6 evaluator reads it from `caseCtx.expectedDir/label_map.json`, which resolves to this directory. |
| `phase7/input/` | Everything in `phase6/input/` **plus** `drafts/qa_plan_phase6_r1.md` (copied from `<source-run>/drafts/qa_plan_phase6_r1.md` — the artifact produced by the phase-6 canonical run, not from `phase6/expected/` which contains `golden_qa_plan.md`). |
| `phase7/expected/` | `qa_plan_final.md`, `context/finalization_record_<KEY>.md`, `context/final_plan_summary_<KEY>.md` (all required). |

**Verification:** After generating each phase `input/`, the script must assert
that no artifact from the phase's own `expected/` list is present in the
`input/` directory and fail loudly if one is found. This catches accidental
over-copying before the fixture is committed.

### Target directory layout

```text
benchmarks/qa-plan-v2/
├── adapter.mjs
├── cases.json
├── README.md
├── test/
│   ├── adapter.test.mjs
│   └── orchestratorParallelism.test.mjs
├── fixtures/
│   ├── BCFR-3801/
│   │   ├── baseline/
│   │   │   ├── task.json
│   │   │   ├── run.json
│   │   │   ├── evidence_manifest.json
│   │   │   ├── context/
│   │   │   └── expected/
│   │   │       └── golden_qa_plan.md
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
│   │       │   ├── input/
│   │       │   ├── expected/
│   │       │   │   ├── golden_qa_plan.md
│   │       │   │   └── label_map.json        (optional — copied if present in canonical run)
│   │       │   └── fixture_manifest.json
│   │       └── phase7/
│   └── BCIN-976/
│       └── ...
├── perPhase/
│   ├── index.mjs
│   ├── phase3.mjs
│   ├── phase4a.mjs
│   ├── phase4b.mjs
│   ├── phase5a.mjs
│   ├── phase5b.mjs
│   ├── phase6.mjs
│   ├── phase7.mjs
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

### Data flow — phase-matrix eval

```text
run-eval-orchestrator.mjs reads cases.json (14 cases)
  -> spawn bridge dispatches one subagent per case (all 14 in parallel)
  -> [each subagent] allocIsolatedRunDir copies phase input fixture into runDir
  -> [each subagent] adapter.loadCase derives featureId / phaseId / expectedDir
  -> [each subagent] adapter.runStage(phase_under_test)
       -> evalPhaseRunner invokes one real phase against hydrated runDir
       -> perPhase evaluator compares produced artifacts with expectedDir snapshot
       -> stage.evaluation payload keyed by phaseId
  -> [each subagent] writes result.json to output/<runId>/<caseId>/
  -> orchestrator collects all result.json files
  -> shared reporter generates phase_breakdown + per-stage performance report
```

## Component specifications

### 1. Fixture generation — baseline + per-phase materialization


Driven by:

```
bash skills/qa-plan-orchestrator/scripts/generate-fixture.sh --source-run <path> <KEY>
```

`--source-run <path>` is a **required** argument specifying the absolute path
to the already-completed canonical sequential run directory. There is no
deterministic lookup fallback — the script fails immediately with a usage error
if this argument is absent:

```
Usage: generate-fixture.sh --source-run <path> <KEY>
Error: --source-run is required. Produce the canonical run first:
  EVAL_FIXTURE_MODE=1 EVAL_EXCLUDE_ISSUE_TYPES=Defect bash skills/qa-plan-orchestrator/scripts/run.sh <KEY>
```

The script never re-invokes the phase LLMs. It only reads artifacts from the
supplied source-run directory. `EVAL_FIXTURE_MODE` and
`EVAL_EXCLUDE_ISSUE_TYPES` are **not** exported by `generate-fixture.sh`
itself — they are consumed by `runPhase.mjs` during the canonical run, which
must be produced separately by the caller before this script is invoked.

**Preconditions (verified at script startup against `--source-run <path>`, fail loudly if not met):**

1. The supplied `<path>` must be a completed canonical sequential run directory
   for `<KEY>`, produced with
   `EVAL_FIXTURE_MODE=1 EVAL_EXCLUDE_ISSUE_TYPES=Defect bash skills/qa-plan-orchestrator/scripts/run.sh <KEY>`.
   The script verifies this by:
   - Confirming `run.json` (or equivalent completion marker) is present at
     `<path>/run.json` and shows a successful run-to-phase-7 result.
   - If `<path>/context/jira_related_issues_<KEY>.md` exists, confirming it
     contains no lines matching the `Defect` issue type. A missing file is
     acceptable — it indicates the ticket has no related issues and is a valid
     canonical run state. An **empty file** (zero bytes or whitespace-only) is
     also acceptable and must be treated as Defect-free, not as a missing-file
     error. If the file exists, is non-empty, and Defect lines are present, the
     script fails with the message:
     `"Canonical run at <path> was not produced with EVAL_FIXTURE_MODE=1. Re-run: EVAL_FIXTURE_MODE=1 EVAL_EXCLUDE_ISSUE_TYPES=Defect bash skills/qa-plan-orchestrator/scripts/run.sh <KEY>"`
     **Limitation:** this check can only detect runs where Defect issues exist
     and were not filtered out. For tickets that have **no Defect issues at all**,
     the `jira_related_issues` file will be Defect-free regardless of whether
     `EVAL_FIXTURE_MODE=1` was set. In that case the precondition passes but
     cannot confirm the env var was used. The operator is responsible for
     verifying that canonical runs for Defect-free tickets were produced with
     `EVAL_FIXTURE_MODE=1` — the script cannot enforce this programmatically.
2. The hand-authored golden final plan `~/Downloads/qa-plan-<key-lowercase>.md`
   must exist and be non-empty.

The script then:

1. Snapshot the baseline fixture from the completed canonical run directory.
2. Copy `~/Downloads/qa-plan-<key-lowercase>.md` to
   `fixtures/<KEY>/baseline/expected/golden_qa_plan.md`.
3. Materialize `fixtures/<KEY>/phases/<phase>/input` and `expected` for every
   phase — `phase3`, `phase4a`, `phase4b`, `phase5a`, `phase5b`, `phase6`,
   `phase7` (7 phases total) — using the artifact inclusion contract in the
   "Phase input file inclusion contract" section above. Do not use a numeric
   range; the sub-variant suffixes (`4a`, `4b`, `5a`, `5b`) make a sequential
   range ambiguous and incorrect.
4. Emit `fixture_manifest.json` per phase, including:
   - `feature_id`,
   - `phase_id`,
   - `source_run` (the `--source-run <path>` argument passed to the script),
   - `generated_at` (ISO-8601 timestamp) — **informational/forensic only**.
     This field records when the fixture was generated for post-hoc audit but
     is **excluded from reproducibility and staleness checks**. The staleness
     checker (`checkFixtureStaleness.mjs`) does not read or hash
     `fixture_manifest.json`; it hashes only the phase input and expected
     artifact directories.
   - `generator_code_hash` (SHA-256 of `generate-fixture.sh` itself) —
     **informational/forensic only**. This field lets a reader inspect which
     version of the generator produced a committed fixture pack, but it is
     **not** read or validated by `checkFixtureStaleness.mjs`. The staleness
     checker independently hashes `generate-fixture.sh` in
     `.fixture-baseline.json` and compares against the current file. The two
     hash sources are intentionally separate: the manifest hash is frozen at
     generation time for post-hoc audit; the baseline hash is the live
     staleness signal.
   - `expected_artifacts` (array of strings) — the relative paths of all
     expected output files committed to `expected/` for this phase (e.g.
     `["golden_qa_plan.md"]` for phase6, or `["golden_qa_plan.md", "label_map.json"]`
     when label_map is present). Snake_case matches the rest of `fixture_manifest.json`.

**Idempotence.** Given the same `--source-run` path and the same golden files,
re-running the generator produces byte-for-byte identical fixture outputs (the
phase `input/` and `expected/` directories). The `generated_at` timestamp field
in `fixture_manifest.json` is the only value that varies between re-runs; it is
explicitly excluded from the reproducibility guarantee and from staleness checks.
This guarantee holds because the generator reads artifacts from the
already-completed canonical run directory — it never re-invokes the phase LLMs.
If the source-run directory is absent, incomplete, or fails the precondition
checks, the script must fail loudly rather than silently re-executing phases.

### 2. Eval-only defect filter

The defect filter remains fixture-generation-only and must never change
production behavior.

**Exact insertion point.** Apply the filter in
`scripts/lib/runPhase.mjs:spawnPhase1Agents()` immediately **after**
`runSourceFamilyAgents(agents)` returns and **before**:

- the missing-artifact scan,
- `saveState(freshState)`,
- `postValidatePhase1(state)`.

> **Implementation note.** `spawnPhase1Agents`, `runSourceFamilyAgents`, and
> `postValidatePhase1` are **existing production symbols** in
> `scripts/lib/runPhase.mjs`. "Phase 1" here refers to the Jira source-family
> agent collection step that precedes the phase3–phase7 benchmark phases; it is
> not a benchmark phase in its own right.

The filter is applied **in memory** on the `issues` array **before** `saveState`
writes the artifact, so the persisted `runDir/context/jira_related_issues_<KEY>.md`
is already filtered when later phases and fixture generation snapshot it.

```js
if (process.env.EVAL_FIXTURE_MODE === '1') {
  const excluded = (process.env.EVAL_EXCLUDE_ISSUE_TYPES || 'Defect')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  issues = issues.filter((issue) => !excluded.includes(issue.fields?.issuetype?.name))
}
```

Normal `bash skills/qa-plan-orchestrator/scripts/run.sh <KEY>` runs with `EVAL_FIXTURE_MODE` unset, so the
filter is inert in real usage.

### 3. Phase-matrix execution contract (`adapter.mjs`)

The benchmark adapter is the only benchmark path in this redesign and is what
enables true phase-parallel execution.

**Core rule:** `adapter.runStage` must invoke the real phase implementation for
the phase under test. It must not just inspect pre-existing artifacts and
declare success.

Recommended design:

- Each case is one `ticket x phase`.
- The adapter exposes a single stage, e.g. `phase_under_test`.
- `loadCase` returns:
  - `featureId`,
  - `phaseId`,
  - `expectedDir`,
  - thresholds.
- `caseDef.fixture` must point directly at
  `fixtures/<KEY>/phases/<phase>/input`. The sibling `expected/` directory is
  resolved by `loadCase` as `path.join(path.dirname(caseDef.fixture), 'expected')`
  (i.e. the `expected/` directory adjacent to `input/` within the same phase
  fixture pack). `loadCase` must assert this directory exists and fail loudly if
  not. It must not be copied into `runDir` because `allocIsolatedRunDir()`
  recursively copies the configured fixture path as-is.
- `runStage`:
  1. treats `runDir` as already hydrated by `allocIsolatedRunDir()` from the
     phase input fixture,
  2. invokes the real phase implementation once via `evalPhaseRunner`,
  3. calls the appropriate `perPhase/phase<N>.mjs` evaluator to compare produced
     artifacts against `caseCtx.expectedDir`,
  4. returns `evaluation.phaseId = caseCtx.phaseId`.

**`runStage.ok` composition rule.** `runStage.ok` is `true` only when both
conditions hold: `runEvalPhase` returned `ok: true` (the phase executed without
error) AND the perPhase evaluator returned `!missing && validators.every(v =>
v.ok)` (all produced artifacts match expected). A clean execution with
non-matching artifacts is still `ok: false`. **`missing` field type:** the
evaluator's `missing` is a `boolean` — `true` when a required expected artifact
is absent from `expectedDir`, preventing the evaluator from completing normally
(in this case `validators` may be `[]` even though artifact checks didn't run,
so `validators.every(v => v.ok)` would vacuously return `true` without the
`!missing` guard). The adapter must read `missing` from the raw evaluator result
to compute `runStage.ok` **before** dropping it when building `stage.evaluation`
(which uses `phaseId` instead and has no `missing` field).
**Scope of the `!missing` guard:** this formula applies only when `runEvalPhase`
returned `ok: true` and the perPhase evaluator ran. When `runEvalPhase` returns
`ok: false` (phase execution failed), the perPhase evaluator does **not** run and
`missing` has no defined value — in that case `runStage` returns `ok: false`
directly via the fallback shape (see "Fallback contract on phase execution
failure" below), without evaluating `!missing`.
**Guardrail results are NOT
included in `runStage.ok`** — they are applied in `runCase.mjs` after
`runStage` returns: `finalOk = runStage.ok && guardrails.every(g => g.ok)`.
Do not put guardrail logic inside `runStage`; doing so would double-apply it.

**Fallback contract on phase execution failure.** When `runEvalPhase`
returns `ok: false`, the perPhase evaluator does not run. `runStage` must still
return a fully-formed result so `phase_breakdown` aggregation in `metrics.mjs`
always finds `phaseId`, `durationMs`, `tokens`, `cost_usd`, and a validator
list. The `durationMs`, `tokens`, and `cost_usd` values from the failed
`runEvalPhase` call must be propagated as-is — they are populated by
`evalPhaseRunner.mjs` even when the phase process crashes or exits non-zero, and
their inclusion ensures failed cases are accounted for in per-phase performance
aggregation. The required fallback shape for the `runStage` return value is:

```js
{
  ok: false,
  durationMs:  runEvalResult.durationMs,   // from evalPhaseRunner, even on failure
  tokens:      runEvalResult.tokens,        // from evalPhaseRunner, even on failure
  cost_usd:    runEvalResult.cost_usd,      // from evalPhaseRunner, even on failure
  model:       runEvalResult.model ?? null,
  judge:       null,
  evaluation: {
    phaseId:        caseCtx.phaseId,
    validators:     [],
    quantitative:   null,
    artifact_paths: [],
    notes:          [`phase execution failed: ${runEvalResult.error ?? 'unknown error'}`],
  },
}
```

This ensures failed cases appear in `phase_breakdown` with `ok: false` and
zero validators rather than being silently dropped or causing an aggregation
crash.

> **Clarification — `runStage` fallback vs crash handler.** This fallback
> shape is returned by `runStage` and written into `result.json` via the
> normal `runCase` path. The returned `tokens` object is non-null (possibly
> all-zero) because `evalPhaseRunner` always returns a structured tokens
> object, never null. The `tokens: null` sentinel described elsewhere applies
> only when the outer agent `catch` block fires (e.g., `runCase` itself
> throws) — not when `runStage` returns `ok: false` cleanly.

Because the adapter uses one constant harness stage name, the logical phase
identity for reporting and aggregation must come from `evaluation.phaseId`, not
from `stageId`.

Because guardrails run **after `runStage` returns** but **before the stage
result is finalized and emitted by `runCase`** (i.e. before `raw.evaluation`
is stored on the emitted stage object), **guardrail selection resolves by
`caseCtx.phaseId`**, not by the constant harness `stageId`. There are no
adapter-level hard gates in this design — all blocking is done via guardrails
(see Gating contract). The shared harness gate engine is not extended in this
iteration.

**Shared harness context contract for this adapter**

When `runCase` invokes guardrails for the phase-matrix adapter, it must select
the guardrail spec list by `caseCtx.phaseId` and pass all three identities
explicitly:

```js
{
  runDir,
  caseId: caseDef.id,
  featureId: caseCtx.featureId,
  phaseId: caseCtx.phaseId,
  expectedDir: caseCtx.expectedDir,  // needed by coverage-match guardrails (phase6) to read golden_qa_plan.md and label_map.json
}
```

`featureId` here means the logical ticket key such as `BCFR-3801`, not the
synthetic case ID such as `BCFR-3801-phase3`. This is required so guardrails
that look up feature-keyed artifacts, including the defect-context check, do
not accidentally key off the case ID.

This distinction matters because the current shared harness executes guardrails
before it stores `raw.evaluation` on the emitted stage result. The benchmark
therefore cannot rely on `stage.evaluation.phaseId` for guardrail lookup.

**Required implementation boundary.**

`scripts/lib/evalPhaseRunner.mjs` is the **mandatory** execution boundary
between the adapter and phase execution. The adapter must always invoke it; no
adapter path may call `runPhase.mjs` directly, bypass it by invoking a phase
function in-process, or declare success by inspecting pre-existing artifacts
without executing the phase. The helper belongs to **this skill**, not
`lib/eval-harness/`.

Recommended helper interface:

> **Note on the `Promise` return type:** `runEvalPhase` is declared as returning
> a `Promise` for interface uniformity with async callers (the adapter can
> `await` it). Internally, the implementation uses **`spawnSync`** (synchronous,
> blocking) — so the Promise resolves immediately after `spawnSync` returns.
> The adapter must `await` the return value regardless. Do NOT use async
> `spawn` — the sync model is required (see Subprocess execution model below).

```js
runEvalPhase({ phaseId, featureId, runDir, env }) => Promise<{
  ok: boolean,
  durationMs: number | null,  // null when the process never started (ENOENT, OOM, spawn error);
                               // non-null for any run where the subprocess was launched,
                               // even if it exited non-zero or crashed mid-run.
                               // Follows the same null-exclusion rule as result.json durationMs:
                               // null values are excluded from per-phase timing aggregates.
  tokens: {
    input,
    output,
    total,
    cache_read,
    cache_creation,
  },
  // tokens is always a structured object, never null. When .agent_usage/ is
  // absent or empty (no direct SDK calls), all fields are 0. The tokens: null
  // sentinel appears only in the outer agent crash handler, never here.
  cost_usd: number,
  model: string | null,   // first non-null model from .agent_usage/ records; null if no records
  producedArtifacts: string[], // informational/debug only — not propagated to result.json.
                               // artifact_paths in result.json.evaluation comes from the
                               // perPhase evaluator, not from evalPhaseRunner.
  error?: string,
}>
```

**`durationMs` scope.** `durationMs` measures **only phase execution time** —
from the moment `runEvalPhase` spawns (or begins in-process execution of) the
phase, to the moment that execution returns or the subprocess exits. It
explicitly excludes:

- fixture hydration time (`allocIsolatedRunDir` runs before `runEvalPhase` is
  called),
- perPhase evaluator comparison time (runs after `runEvalPhase` returns),
- guardrail check time.

This gives a clean signal for "how long did the phase itself take". The
`result.json` top-level `durationMs` field reflects this same value. The full
case elapsed time (including fixture hydration, phase execution, evaluator, and
guardrail time) is recorded as `caseElapsedMs` in each `result.json`, measured
by the per-case subagent from subagent start through completion of `runCase`
(i.e., `Date.now() - caseStartMs` after `runCase` returns, before the write). For
timed-out cases where the subagent never writes `result.json`, the orchestrator
derives `caseElapsedMs = Date.now() - dispatchTime[caseId]` — this includes
spawn scheduling overhead and will therefore be slightly higher than a
self-reported value for equivalent work. These two measurement origins are
intentionally different; compare `caseElapsedMs` values only within the same
measurement path (normal vs timeout).

**Runtime requirement for token and cost data.** Official benchmark runs that
require meaningful token and cost measurements **must use
`SUBAGENT_RUNTIME=claude`**. On this path, the Agent tool response captures all
Claude API calls made during each subagent run, including nested spawn-bridge
sub-agents, so every `result.json` has non-zero `tokens.total`.

The Copilot path (`SUBAGENT_RUNTIME=copilot`) is available for plumbing and
debug checks — validating fixtures, testing parallelism, or confirming the
orchestrator wiring — but it is **non-authoritative for token and cost
metrics**. Because phases 3–6 dispatch exclusively via the spawn bridge and
phase 7 makes no LLM calls at all (pure file manipulation + notifications),
none of the 14 cases make direct Anthropic SDK calls. Therefore `tokens.total = 0`
for all 14 cases on this path (assuming no agent-level crashes — Copilot-path
crash cases write `tokens: null`, not structural zero), and
`aggregate.token_coverage = "none"`. Results from a
Copilot-path run must not be compared to Claude-path runs for token/cost
purposes.

**Enforcement — `authoritative` flag.** To prevent Copilot-path runs from
producing a normal-looking report that is then misused as a benchmark
comparison artifact, the orchestrator must write `authoritative: boolean` into
the top-level `aggregate` object:

- `authoritative: true` — set when `SUBAGENT_RUNTIME=claude`. Token/cost data
  is fully captured; the run may be used for benchmark comparison.
- `authoritative: false` — set when `SUBAGENT_RUNTIME` is anything other than
  `"claude"` (currently only `"copilot"`). Token/cost data is structurally
  present but not meaningful.

The implementation computes this as `aggregate.authoritative = (process.env.SUBAGENT_RUNTIME === 'claude')`. Among the currently supported runtimes this is equivalent to `token_coverage === 'full'`. If a future runtime achieves full token coverage, the implementation instruction must be updated rather than relying on the token_coverage equivalence.

The reporter must enforce visibility of this flag:

- When `authoritative: false`, the MD/HTML report **must** open with a
  prominently styled banner:
  ```
  ⚠ NON-AUTHORITATIVE RUN — token and cost figures are not meaningful on this path
  (SUBAGENT_RUNTIME=copilot, token_coverage=<computed — "none" or "partial">). Do not use this report for
  benchmark comparison. Re-run with SUBAGENT_RUNTIME=claude for authoritative data.
  ```
  In JSON output, `"authoritative": false` must be the first key of the
  `aggregate` object (not the file-level root) so it is the first field a reader
  sees when parsing the aggregate block. To guarantee key order, construct the
  aggregate object with `authoritative` first:
  `const aggregate = { authoritative: false, ...otherFields }`.
- When `authoritative: true`, no banner is shown and key order is not required.

This converts "non-authoritative" from a reporting footnote into a hard runtime
marker: a Copilot-path report is visually distinguishable from a Claude-path
report, and any automated system that ingests benchmark reports can gate on
`aggregate.authoritative` before comparing token/cost figures across runs.

**Token tracking — two-level design.**

> **Runtime caveat — Copilot path yields zero token data for all phases.**
> The pre-implementation audit (see "Token completeness assertions by runtime"
> below) confirmed that phases 3–6 exclusively use the spawn bridge and phase 7
> makes no LLM calls at all (pure file manipulation + notifications). As a result,
> none of the 14 cases make direct Anthropic SDK calls when `SUBAGENT_RUNTIME=copilot`,
> and `tokens.total = 0` for all 14 cases. Token cost tracking is only
> fully satisfied on the `SUBAGENT_RUNTIME=claude` path, where the Agent tool
> response captures all API calls regardless of whether they flow through the
> spawn bridge. If token cost visibility is required on the Copilot path, the
> phases would need to be refactored to make direct SDK calls — that is out of
> scope for this iteration. Consumers of the benchmark report must check
> `aggregate.token_coverage` before interpreting per-phase token and cost
> figures. The value is one of three states:
> - `"full"` — `SUBAGENT_RUNTIME=claude`; Agent tool usage covers all API calls
>   (including nested spawn-bridge agents). All token and cost fields are reliable.
> - `"partial"` — `SUBAGENT_RUNTIME=copilot` and at least one phase makes direct
>   SDK calls. Direct SDK calls are captured; spawn-bridge sub-calls are a gap.
> - `"none"` — `SUBAGENT_RUNTIME=copilot` and **no** phase makes direct SDK calls
>   (the current state for all 14 cases in this benchmark). All token and cost
>   fields are structural zeroes, not meaningful measurements. The MD/HTML report
>   must render all token/cost columns as `"N/A"` with a footnote explaining the
>   Copilot spawn-bridge gap (do not render `0` values, to prevent readers from
>   interpreting the zeroes as free execution).
>
> **Determination rules:**
>
> - `"full"`: `SUBAGENT_RUNTIME=claude`. All token data comes from the Agent tool response.
> - `"none"`: `SUBAGENT_RUNTIME=copilot` AND the audit table lists all phases as
>   `spawn-bridge` or `N/A` (no LLM calls at all). Determined **statically** (derived from the runtime env var and
>   the audit table embedded in this spec) — do not infer from observed zero token
>   sums, as that would be fragile if one phase gains a direct SDK call.
> - `"partial"`: `SUBAGENT_RUNTIME=copilot` AND at least one phase makes direct SDK
>   calls. Determined **statically** from the audit table (same mechanism as
>   `"none"`): if any phase is listed as `direct-sdk`, use `"partial"`.
>   Do not infer from observed `tokens.total > 0` — that is a diagnostic signal
>   for human verification only, not a programmatic determination rule. (If the
>   audit table says `spawn-bridge` but tokens are non-zero, flag the discrepancy
>   for audit-table update rather than silently changing the coverage value.)
>   Currently phases 3–6 are `spawn-bridge` and phase 7 is `N/A` (no LLM calls),
>   so `"partial"` does not occur, but the enum value is reserved and tests must cover it.

Token data in `result.json` is assembled from two complementary sources, one
per runtime path:

**Level 1 — Case-level tokens (primary, full-coverage).**

| Runtime | Source |
|---|---|
| `SUBAGENT_RUNTIME=claude` | The orchestrator reads the **Agent tool response's usage metadata** after each per-case Agent call settles. This usage object covers *all* Claude API calls made during the subagent run — including the phase subprocess, any nested spawn-bridge agents the phase dispatches, and any calls made by `runCase.mjs` or `evalPhaseRunner.mjs` themselves. The orchestrator writes this as `result.json.tokens` and derives `result.json.cost_usd` via `estimateCostUsd`. |
| `SUBAGENT_RUNTIME=copilot` | The eval case subagent (`qa-plan-eval-case-runner`) self-reports by running with `EVAL_USAGE_TRACKING=1` throughout its entire execution scope. Each direct SDK call made within the subagent (including those within `runPhase.mjs`) writes a sidecar record. After all phase processing completes, the agent sums the sidecar records and writes the aggregate as `result.json.tokens`. Spawn-bridge sub-calls dispatched *within* the phase remain a documented observability gap on this path. |

The `result.json.tokens` field represents case-level token usage under both
runtimes. The `SUBAGENT_RUNTIME=claude` path produces complete coverage;
the `SUBAGENT_RUNTIME=copilot` path covers direct SDK calls only.

**Level 2 — Phase-level tokens (supplementary, per-call breakdown).**

`evalPhaseRunner.mjs` is the **sole author** of `<runDir>/cost_report.json`.
It writes this file after the phase subprocess exits by aggregating all `*.json`
records from `<runDir>/.agent_usage/`. This file provides a per-call breakdown
for debugging and is independent of the case-level token tracking above.

`cost_report.json` format — a top-level object with a `coverage` field and a
`calls` array of one object per captured API call. Each record includes
`cost_usd` so the file is self-contained for post-hoc analysis without needing
to re-import the pricing table:

```json
{
  "coverage": "direct_sdk_only",
  "note": "Only direct Anthropic SDK calls within the phase subprocess are captured. Spawn-bridge sub-agents are not visible on this path.",
  "calls": [
    { "model": "claude-sonnet-4-6", "tokens": { "input": 1200, "output": 800, "total": 2000, "cache_read": 400, "cache_creation": 0 }, "cost_usd": 0.00182 },
    { "model": "claude-sonnet-4-6", "tokens": { "input": 900,  "output": 600, "total": 1500, "cache_read": 200, "cache_creation": 0 }, "cost_usd": 0.00130 }
  ]
}
```

When `.agent_usage/` is absent or empty (i.e., the phase made no direct SDK
calls, which is the current state for all 14 cases on the Copilot path),
`evalPhaseRunner.mjs` must still write `cost_report.json` with an explicit
`coverage: "none"` so a reader can distinguish "evaluated and zero" from
"file missing / phase crashed before reporting":

```json
{
  "coverage": "none",
  "note": "No direct Anthropic SDK calls detected in this phase. Any LLM calls flow through the spawn bridge (or this phase makes no LLM calls at all); cost_report.json reflects only direct SDK calls and does not capture spawn-bridge sub-agents.",
  "calls": []
}
```

Valid `coverage` values: `"direct_sdk_only"` (partial coverage, at least one
direct call captured), `"none"` (no calls captured — all spawn-bridge or zero
LLM activity).

`evalPhaseRunner.mjs` calls `estimateCostUsd(record.tokens, record.model)` for
each individual record before writing `cost_report.json`, so per-call costs are
captured at the time the pricing table is current.

This file does not pre-exist in the phase input fixture and must never be
copied in from the fixture tree.

**Subprocess execution model (required).** `evalPhaseRunner.mjs` must invoke
the phase as a **Node.js child process** using `spawnSync`, not as an
in-process function call and not as async `spawn`. Each case runs inside its
own dedicated subagent process with no concurrent work, so synchronous blocking
is correct and keeps the implementation simple. This is required for three reasons: (1) it
lets `EVAL_USAGE_TRACKING=1` propagate via the child process's `env`; (2) it
isolates phase crashes from the harness process; (3) it keeps the harness loop
sequential — no two phase invocations within the same subagent's `runDir`
race on `.agent_usage/` writes. Note that reason (3) operates at the
harness-invocation level; the unique-filename scheme (see below) separately
defends against concurrent writes by the phase process itself if it issues
parallel Claude API calls internally.

**Phase-side instrumentation.** `runPhase.mjs` (and any other module that
makes direct Claude API calls during phase execution) must check for
`EVAL_USAGE_TRACKING=1`. When set, it writes one JSON record per call to a
**uniquely-named temp file** under `<runDir>/.agent_usage/` immediately
after each Claude API response is received:

```js
if (process.env.EVAL_USAGE_TRACKING === '1') {
  const id = `${Date.now()}-${process.pid}-${Math.random().toString(36).slice(2)}`
  fs.mkdirSync(path.join(runDir, '.agent_usage'), { recursive: true })
  fs.writeFileSync(
    path.join(runDir, '.agent_usage', `${id}.json`),
    JSON.stringify({
      model: response.model,
      tokens: {
        input:          response.usage.input_tokens,
        output:         response.usage.output_tokens,
        total:          response.usage.input_tokens + response.usage.output_tokens,
        cache_read:     response.usage.cache_read_input_tokens    ?? 0,
        cache_creation: response.usage.cache_creation_input_tokens ?? 0,
      },
    }),
  )
}
```

Using per-call unique filenames (rather than appending to a shared
`agent_usage.jsonl`) eliminates concurrent-write corruption if the phase
ever makes parallel API calls. The `.agent_usage/` directory does not
pre-exist in the phase input fixture and must never be committed to the
fixture tree.

**`evalPhaseRunner`-side collection.** `evalPhaseRunner.mjs` sets
`EVAL_USAGE_TRACKING=1` in the child process env before spawning the phase
subprocess. After the subprocess exits it reads all `*.json` files in
`<runDir>/.agent_usage/`, sums the records, and writes the aggregate to
`cost_report.json`. It also returns the aggregated `tokens` object and the
first non-null `model` string found across all records (`null` if no records
exist). `estimateCostUsd` is called to derive `cost_usd`. These values
populate the phase-level portion of `result.json` for the Copilot runtime path;
for the Claude runtime path, the orchestrator overwrites `tokens` and `cost_usd`
from the Agent tool response after the subagent settles.

**`model` field.** `evalPhaseRunner` sets `model` to the first non-null model
string found across all `.agent_usage/` records. If `.agent_usage/` is absent
or contains no parseable records, `model` is `null`. The orchestrator
(`SUBAGENT_RUNTIME=claude`) overwrites `model` from the Agent tool response's
reported model. A null `model` in the final `result.json` indicates a
zero-direct-SDK-call phase running on the Copilot path; it contributes nothing
to the `models` array in `phase_breakdown`.

**Token completeness assertions by runtime.** The integration smoke test must
assert:

- `SUBAGENT_RUNTIME=claude`: **all 14 cases** must have non-zero `tokens.total`
  in `result.json`, because Agent tool usage is always populated by the runtime.
  A zero value on this path indicates the orchestrator is not reading the Agent
  tool response's usage field and is a wiring failure.
- `SUBAGENT_RUNTIME=copilot`: **at least the phases that make direct SDK calls**
  (i.e. phases where `runPhase.mjs` itself calls the Anthropic SDK rather than
  dispatching via spawn bridge) must have non-zero `tokens.total`. Phases that
  exclusively use spawn-bridge internally may legitimately report `tokens: 0` on
  this path; this should be documented per-phase rather than treated as a failure.

  **Required pre-implementation audit — hard gate for the smoke test.**
  This table must be filled in by reading `scripts/lib/runPhase.mjs` before any
  integration smoke test is written. The smoke test assertions for
  `SUBAGENT_RUNTIME=copilot` token completeness cannot be written correctly
  without it. **Do not write the smoke test until this table is complete and
  committed.** Fill in `direct` (the phase calls the Anthropic SDK directly) or
  `spawn-bridge` (the phase only dispatches via spawn-bridge and makes no direct
  SDK calls) based on actual code inspection:

  | Phase | Token source on Copilot path | Expected non-zero `tokens.total`? |
  |---|---|---|
  | phase3 | `spawn-bridge` — `runSpawnPhase` → `runSingleAgent` → spawn bridge; no direct SDK calls | no |
  | phase4a | `spawn-bridge` — same as phase3 | no |
  | phase4b | `spawn-bridge` — same as phase3 | no |
  | phase5a | `spawn-bridge` — `runSpawnPhase` → `buildSinglePhaseReviewAgent` → `runSingleAgent` → spawn bridge | no |
  | phase5b | `spawn-bridge` — same as phase5a | no |
  | phase6 | `spawn-bridge` — same as phase3 | no |
  | phase7 | `N/A` — `runPhase7` is pure file manipulation + notifications; zero LLM calls, no spawn-bridge dispatch | no |

  **Audit result:** phases 3–6 exclusively use the spawn bridge; phase 7 makes no
  LLM calls at all (pure file manipulation + notifications). None of the 14 cases
  make direct Anthropic SDK calls. Therefore `tokens.total` will legitimately be `0`
  for all 14 cases on the `SUBAGENT_RUNTIME=copilot` path. The smoke test must
  assert this as expected (not as a failure). The `SUBAGENT_RUNTIME=claude` path
  still requires all 14 cases to have non-zero `tokens.total` (Agent tool usage).

Hydration is the existing **recursive file copy** performed by
`allocIsolatedRunDir()` from `caseDef.fixture` into the isolated `runDir`. For
this benchmark that means `caseDef.fixture` must already be the phase `input/`
directory. Do not symlink and do not mutate the source fixture tree.

**Critical: copy semantics — named precondition P-COPY-SEMANTICS.**
`allocIsolatedRunDir(fixture)` creates a new isolated temp directory (`runDir`),
copies the **contents** of `fixture` into it, and returns the `runDir` path.
It must copy the contents of `fixture`, not the directory itself as a subdirectory.
After hydration, a file that lives at `fixture/context/foo.md` must be accessible
at `runDir/context/foo.md`, not at `runDir/input/context/foo.md`. All phase
evaluators and `evalPhaseRunner.mjs` assume artifacts are rooted at `runDir/`
directly. **Canonical call form:** `const runDir = await allocIsolatedRunDir(caseDef.fixture)` —
the function creates and returns the runDir; the caller does not supply a destination path.

**This is a hard prerequisite (P-COPY-SEMANTICS).** Before writing any phase
evaluator test or adapter code, an implementor must:
1. Read the existing `allocIsolatedRunDir` implementation in
   `lib/eval-harness/`.
2. Write (or confirm the existence of) a unit test that hydrates a fixture
   directory and asserts a nested file is readable at the root-relative path
   (e.g. `runDir/context/foo.md`). This test must pass before the adapter
   implementation proceeds.
3. If the current implementation copies the directory as a subdirectory (i.e.
   produces `runDir/input/context/foo.md`), fix it — and update all existing
   callers — **before** proceeding. A wrong copy semantic will silently break
   every phase evaluator with no diagnostic error message.

The shared-harness tests entry (see "Shared library changes" table) must
include a `P-COPY-SEMANTICS` test.

This avoids fake dependency skipping. Every phase case is independent because
its fixture already contains the exact input state for that phase.

The existing `perPhase/phase3.mjs ... phase7.mjs` modules are preserved as the
benchmark's phase evaluators. They continue to return the standard evaluation
shape:

```js
{ phase, missing, quantitative, validators, artifact_paths, notes }
```

where `phase` is a string equal to the `phaseId` passed into the evaluator
(e.g. `"phase3"`, `"phase4a"`).

The adapter **must not** attach this structure verbatim to `stage.evaluation`.
It must transform it first: rename `phase` → `phaseId` and drop `missing`
(which is internal to the evaluator and not part of the harness contract).
The resulting `stage.evaluation` shape is:

```js
{ phaseId, quantitative, validators, artifact_paths, notes }
```

**`perPhase/index.mjs` — routing contract (required).** The adapter must
resolve a phase evaluator by `phaseId` string without hardcoding a
`switch`/`if` ladder in `adapter.mjs`. `perPhase/index.mjs` provides this
routing and is the only import `adapter.mjs` needs for evaluator dispatch:

```js
// perPhase/index.mjs
import { evaluate as evaluatePhase3 } from './phase3.mjs'
import { evaluate as evaluatePhase4a } from './phase4a.mjs'
import { evaluate as evaluatePhase4b } from './phase4b.mjs'
import { evaluate as evaluatePhase5a } from './phase5a.mjs'
import { evaluate as evaluatePhase5b } from './phase5b.mjs'
import { evaluate as evaluatePhase6  } from './phase6.mjs'
import { evaluate as evaluatePhase7  } from './phase7.mjs'

const EVALUATORS = {
  phase3:  evaluatePhase3,
  phase4a: evaluatePhase4a,
  phase4b: evaluatePhase4b,
  phase5a: evaluatePhase5a,
  phase5b: evaluatePhase5b,
  phase6:  evaluatePhase6,
  phase7:  evaluatePhase7,
}

/**
 * Returns the phase evaluator function for the given phaseId.
 * Throws with a clear message if phaseId is not recognised — this is a
 * programming error (cases.json contains an unknown phase), not a runtime
 * failure.
 *
 * @param {string} phaseId — e.g. "phase3", "phase4a"
 * @returns {(ctx: { runDir, featureId, expectedDir }) => { phase, missing, quantitative, validators, artifact_paths, notes }}
 */
export function getEvaluator(phaseId) {
  const fn = EVALUATORS[phaseId]
  if (!fn) throw new Error(`perPhase/index: unknown phaseId "${phaseId}". Known: ${Object.keys(EVALUATORS).join(', ')}`)
  return fn
}
```

Each individual phase evaluator module exports a single named function
`evaluate({ runDir, featureId, expectedDir })` that returns the standard
evaluation shape `{ phase, missing, quantitative, validators, artifact_paths, notes }`.

**Per-phase validator definitions.** Each phase evaluator must populate
`validators` with at minimum the artifact-existence checks below. An artifact is
considered present if it exists in `runDir` and is non-empty (byte size > 0).
The `<KEY>` token is the feature ID (e.g. `BCFR-3801`).

| Phase | Validator name | Artifact checked |
|---|---|---|
| `phase3` | `ledger_exists` | `context/coverage_ledger_<KEY>.md` |
| `phase4a` | `draft_phase4a_exists` | `drafts/qa_plan_phase4a_r1.md` |
| `phase4b` | `draft_phase4b_exists` | `drafts/qa_plan_phase4b_r1.md` |
| `phase5a` | `review_delta_exists` | `context/review_delta_<KEY>.md` |
| `phase5a` | `review_notes_exists` | `context/review_notes_<KEY>.md` |
| `phase5b` | `checkpoint_audit_exists` | `context/checkpoint_audit_<KEY>.md` |
| `phase5b` | `checkpoint_delta_exists` | `context/checkpoint_delta_<KEY>.md` |
| `phase6` | `draft_phase6_exists` | `drafts/qa_plan_phase6_r1.md` (**in `runDir`**, not `expectedDir` — phase6 `expected/` contains `golden_qa_plan.md` (required) and optionally `label_map.json`) |
| `phase7` | `final_plan_exists` | `qa_plan_final.md` |
| `phase7` | `finalization_record_exists` | `context/finalization_record_<KEY>.md` |
| `phase7` | `final_plan_summary_exists` | `context/final_plan_summary_<KEY>.md` |

Phase 6 additionally hard-gates via `coverage_match_top` and `coverage_match_sub`
guardrails (see Gating contract). The phase-6 evaluator also calls
`computeCoverageMatch` independently to populate `evaluation.quantitative`
(coverage ratios and unmapped labels) for observability — this is a separate
call from the guardrail's own invocation. These are the only guardrail-backed
quantitative content checks in this iteration. Phases 3, 4a, and 4b also have
evaluator-level normalized content checks (coverage-category presence and
section-heading presence respectively); phases 5a, 5b, and 7 use artifact-existence
as their sole pass/fail signal. Extending other phases with guardrail-backed content
checks is out of scope for this iteration.

Each validator entry follows the standard shape:

```js
{ name: 'ledger_exists', ok: true | false, failures: string[] }
```

`failures` is an empty array on pass; on fail it contains a single human-readable
string describing the missing or empty artifact.

This ensures token and cost data for every subagent call within a phase is
captured and surfaced in the stage result, regardless of whether the phase
runs one agent or many.

### Per-phase comparison semantics

Each phase evaluator compares produced artifacts against `expectedDir` using
the mechanism appropriate to that phase. No phase compares artifacts
byte-for-byte. Artifacts that contain model-generated prose may vary in
whitespace, section ordering, or wording between runs; evaluators must
normalize before comparing. JSON artifacts must be compared structurally
(key-value equivalence after parsing), not byte-for-byte.

| Phase | Comparison mechanism |
|---|---|
| `phase3` | Coverage-ledger evaluator checks: assert the ledger document exists and is non-empty; check that all top-level coverage categories from `expectedDir/context/coverage_ledger_<KEY>.md` are present in the produced ledger. Do not compare prose verbatim. |
| `phase4a` | Normalized evaluator-based check: assert `drafts/qa_plan_phase4a_r1.md` exists and is non-empty. Section-heading presence check against `expectedDir` (all required H2/H3 headings must be present). |
| `phase4b` | Same as `phase4a`, applied to `drafts/qa_plan_phase4b_r1.md`. |
| `phase5a` | Normalized evaluator-based check: assert `context/review_delta_<KEY>.md` and `context/review_notes_<KEY>.md` exist and are non-empty. |
| `phase5b` | Normalized evaluator-based check: assert `context/checkpoint_audit_<KEY>.md` and `context/checkpoint_delta_<KEY>.md` exist and are non-empty. |
| `phase6` | `coverageMatch.mjs` plus structural validators: coverage parity check (top-level and sub-level ratios) against `expectedDir/golden_qa_plan.md`, using the alias table and optional `label_map.json`. No byte-for-byte prose comparison. |
| `phase7` | Normalized evaluator-based check: assert `qa_plan_final.md`, `context/finalization_record_<KEY>.md`, and `context/final_plan_summary_<KEY>.md` all exist and are non-empty. |

**JSON comparison rule.** Any JSON artifact (e.g. `coverage_ledger_<KEY>.json`)
must be compared by parsing both produced and expected files and checking
structural equivalence, not by string or byte comparison. Array ordering is
treated as significant only when the schema explicitly requires it.


### 4. `coverageMatch.mjs` — deterministic comparison helper

`coverageMatch.mjs` remains the deterministic phase-6 comparison engine. It is
called from **two independent sites** with distinct purposes:

1. **Phase-6 evaluator (`perPhase/phase6.mjs`) — observability.** The evaluator
   calls `computeCoverageMatch` and places the returned `quantitative` object
   into `evaluation.quantitative` in `result.json`. This makes per-case coverage
   ratios and unmapped labels visible in the report without affecting gating.
2. **Guardrails (`lib/guardrails.mjs`) — gating.** `guardrails.mjs` makes its
   own independent call to `computeCoverageMatch` and uses the returned
   `validators` array to gate the case. These results appear in `result.json`
   under `guardrails[]` and count toward `guardrail_pass_rate`, not toward
   `evaluation.validators` or `validator_pass_rate`.

In this redesign `coverageMatch.mjs` is treated as a **shared helper**, not as a
hard-gate validator floating outside the current harness contract.

**Cross-directory import note.** `coverageMatch.mjs` lives in `perPhase/` but is
imported by `lib/guardrails.mjs` — a cross-directory reference that violates the
usual convention where `lib/` is the source of shared helpers. This is an
acknowledged layering quirk. If the unusual import direction causes friction
during implementation, move `coverageMatch.mjs` to
`benchmarks/qa-plan-v2/lib/coverageMatch.mjs` and update all import paths; both
`perPhase/phase6.mjs` and `lib/guardrails.mjs` would then import from `lib/`.
Either layout is acceptable in this iteration — the file location is an
implementation detail as long as both call sites import from the same file.

**Default thresholds — single source of truth.** These values are exported from
`coverageMatch.mjs` and are the only definition; no other file may define or
override the default thresholds.

```js
// coverageMatch.mjs — canonical threshold defaults
export const DEFAULT_THRESHOLDS = {
  top_level: 1.0,  // exact parity: all top-level categories must be present
  sub_level: 1.0,  // exact parity: all sub-level scenarios must be present
}
```

`coverage_match_top` passes when `top_level_ratio >= thresholds.top_level`.
`coverage_match_sub` passes when `sub_level_ratio >= thresholds.sub_level`.
These are hard-gate thresholds; the guardrail fails the case if either ratio
falls below 1.0 under the defaults. Callers may pass a stricter or softer
`thresholds` override (e.g. for exploratory runs), but the committed
`cases.json` must not pass custom thresholds — default parity applies to all
official benchmark runs.

**Pure helper contract**

```js
computeCoverageMatch({ goldenPlan, generatedPlan, labelMap, thresholds = DEFAULT_THRESHOLDS }) => {
  quantitative: {
    top_level_matched,
    top_level_expected,
    top_level_ratio,
    sub_level_matched,
    sub_level_expected,
    sub_level_ratio,
    unmapped_reference_labels,
  },
  // NOTE: "validators" is a local helper field name only — these results are
  // consumed by guardrails.mjs and routed through the guardrail path, NOT through
  // evaluation.validators. They count toward guardrail_pass_rate, not validator_pass_rate.
  validators: [
    { name: 'coverage_match_top', ok, failures },
    { name: 'coverage_match_sub', ok, failures },
  ],
}
```

**Shape transformation — validators → guardrails.** `guardrails.mjs` maps the
`computeCoverageMatch` `validators` array to the `result.json` `guardrails` schema
(`{ id, ok, failure? }`) by: renaming `name` → `id`, and collapsing `failures[]`
to an optional singular `failure` string (e.g. `failures.join('; ') || undefined`).
The `failures` array is an intermediate helper field inside `computeCoverageMatch`;
the `result.json` guardrail entry uses only the `id`, `ok`, and optional `failure`.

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

If `caseCtx.expectedDir/label_map.json` exists for the phase-6 case, its
string-to-string entries shallow-merge on top of `DEFAULT_ALIASES`.


### 5. LLM leaf-coverage judge (observability only)

Prompt location: `perPhase/graderPrompts/coverage_leaf.md`.

The grader receives only pre-sliced leaf scenario arrays, not the full plans.

**Rubric:** one 1–5 dimension named `leaf_semantic_coverage`.

This remains **non-blocking** and is surfaced only as an observability metric.

### 6. `no_defect_issues_in_context` guardrail

Keep the earlier `no_defect_issues_in_context` design and attach it to the
phase-3 phase-matrix benchmark path.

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

**Pros**

- No broad shared-harness gate-engine rewrite.
- Lowest-risk migration.
- Works with a small phase-aware key resolution in the shared harness so this
  adapter can declare guardrails and gates by logical `phaseId`.
- Keeps the benchmark harness-conformant.

**Cons**

- Some rich comparison logic lives in guardrails rather than purely in
  evaluator validators.
- The same logical comparison may need to be exposed in both evaluation output
  and guardrail output.

### Decision

Do **not** extend the shared gate engine in this iteration. Implement
`coverage_match_top` and `coverage_match_sub` as guardrails in
`benchmarks/qa-plan-v2/lib/guardrails.mjs`, backed by the pure
`coverageMatch.mjs` helper.

**Existing gates removed.** The rewritten adapter uses a single constant harness
stage name (`phase_under_test`) and no longer has the old stageId-named gates.
The following gate names from the current adapter do not exist in the new design
and must not be carried over: `ledger_exists`, `all_sections_present` (phase 3);
`xmind_hierarchy`, `executable_steps`, `final_layering`, `e2e_minimum` (phase 6).
The complete new guardrail set is: `no_defect_issues_in_context` (phase 3 only),
`coverage_match_top` and `coverage_match_sub` (phase 6 only). All other phases
have no hard gates in this iteration.

## Report contract

### Recommendation

**Recommend a shared-harness extension here.** Final reporting needs to
aggregate results by phase across many cases, and that belongs in the shared
report path rather than in a benchmark-local sidecar.

### Proposed shared contract

`adapter.runStage` may return:

> **`ok` scope note:** The `ok` in this shape is `runStage.ok` — it reflects
> only phase execution and validator results. `runCase.mjs` overwrites `ok` to
> `runStage.ok && guardrails.every(g => g.ok)` before the subagent writes
> `result.json`. The `ok` in `result.json` therefore includes guardrail results;
> the `ok` here does not. Do not use this shape's `ok` as the final pass/fail.

```js
{
  ok,           // runStage-only: phase exec + validators. runCase overwrites before result.json write.
  durationMs,
  tokens: {
    input,
    output,
    total,
    cache_read,
    cache_creation,
  },
  cost_usd,
  model,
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

1. Returns a stage result that stores `raw.evaluation` verbatim; the subagent
   step-5 payload then promotes `evaluation.phaseId` to the top-level `phaseId`
   field of `result.json` (via the explicit `phaseId: '{{phaseId}}'` assignment).
2. Preserves `raw.tokens` and `raw.cost_usd` on each result record so every
   case writes down time cost, token cost, and dollar cost.
3. Aggregates `aggregate.phase_breakdown[phaseId]` in `metrics.mjs` by keying
   off the top-level `phaseId` field of each `result.json` element.
4. Renders a **Per-Phase Breakdown** section in `reporter.mjs` for JSON, MD,
   and HTML.

**Implementation dependency chain.** `phase_breakdown` requires all three
harness changes to be in place simultaneously: (1) the adapter returns
`evaluation.phaseId` in `runStage`; (2) the subagent step-5 payload promotes
`evaluation.phaseId` to the top-level `phaseId` field of `result.json`
(via `phaseId: '{{phaseId}}'`) while `runCase.mjs` preserves `raw.evaluation` verbatim;
(3) `metrics.mjs` reads the
top-level `phaseId` field of each result element to key `phase_breakdown`, and
asserts it matches `evaluation.phaseId`, logging a warning on divergence. If
any one change is missing, `phase_breakdown` will be empty or absent in the
final report.

Recommended `phase_breakdown` fields:

`pass_rate` formula: `(# cases in this phase where ok === true) / case_count`. A
phase whose `case_count` is 0 has `pass_rate: null`.

```js
phase_breakdown: {
  phase3: {
    case_count,
    timeout_case_count,         // number of timed-out cases in this phase (orchestrator-derived caseElapsedMs)
    self_reported_case_count,   // number of non-timeout cases where the subagent wrote result.json.
                                // This includes: (a) normal cases with non-null caseElapsedMs,
                                // (b) post-step-1 crash cases that computed elapsed via
                                // Date.now() - caseStartMs (non-null), and (c) pre-startup crash
                                // cases that wrote result.json with caseElapsedMs: null (import
                                // failures before caseStartMs was set). All three count here.
                                // ⚠ "Self-reported" refers to result.json authorship, NOT to
                                // meaningful caseElapsedMs data. Pre-startup crash cases are counted
                                // but contribute null to elapsed-time aggregates.
    timeout_derived_case_count, // same as timeout_case_count — separate field for clarity alongside
                                // self_reported_case_count when computing elapsed means per origin.
                                // Invariant: self_reported_case_count + timeout_derived_case_count === case_count
                                // This holds because every case either times out (orchestrator writes
                                // a timeout sentinel) or the subagent writes result.json (even for
                                // early crashes — the crash handler must always write result.json
                                // with caseElapsedMs: null when caseStartMs was not yet recorded).
                                // metrics.mjs excludes null caseElapsedMs from elapsed-time means.
    pass_rate,
    phase_execution_failure_count, // number of cases where ok === false AND
                                   // evaluation.validators.length === 0 AND error !== "timeout".
                                   // The ok === false guard excludes phases that succeeded with
                                   // zero validators by design (ok: true, validators: []).
                                   // The error !== "timeout" guard excludes timed-out cases,
                                   // which are already counted in timeout_case_count.
                                   // ⚠ Pre-startup crash cases (caseElapsedMs: null) satisfy all
                                   //   three conditions and are counted here AND in
                                   //   self_reported_case_count (crash handler writes ok: false,
                                   //   validators: [], error: <message>, not "timeout").
    duration_observed_count,     // number of cases with non-null durationMs (excludes timed-out cases
                                 // and agent-level crash cases — both write durationMs: null)
    total_duration_ms,           // sum of durationMs for duration_observed_count cases only (null cases excluded)
    mean_duration_ms,            // total_duration_ms / duration_observed_count; null when duration_observed_count === 0
    total_case_elapsed_ms,      // sum of non-null caseElapsedMs for cases in this phase (both origins);
                                // null values (pre-startup crashes) are excluded from the sum
    case_elapsed_observed_count, // number of cases with non-null caseElapsedMs. Computed directly
                                 // by counting non-null caseElapsedMs values across all result.json
                                 // files — NOT derived from self_reported_case_count.
                                 // Includes timeout cases (orchestrator-derived, always non-null)
                                 // and self-reported cases with non-null caseElapsedMs.
                                 // Excludes only pre-startup crash cases (caseElapsedMs: null).
                                 // In the common case (no pre-startup crashes) equals case_count.
    mean_case_elapsed_ms,       // total_case_elapsed_ms / case_elapsed_observed_count;
                                // null when case_elapsed_observed_count === 0.
                                // ⚠ Mixed-origin warning: when timeout_derived_case_count > 0, some
                                //   values are orchestrator-derived (includes spawn scheduling overhead)
                                //   while others are subagent self-reported. The mean spans both origins.
                                //   Use self_reported_case_count / timeout_derived_case_count to assess
                                //   comparability before drawing conclusions from mean_case_elapsed_ms.
    mean_self_reported_case_elapsed_ms,   // mean of non-null self-reported caseElapsedMs only;
                                          // pre-startup crash cases (caseElapsedMs: null) within the
                                          // self-reported cohort are excluded from both numerator and
                                          // denominator. null if no self-reported case has non-null elapsed.
                                          // ⚠ The denominator is NOT self_reported_case_count — it is the
                                          // count of self-reported cases with non-null caseElapsedMs
                                          // (i.e., self_reported_case_count minus pre-startup crashes).
    mean_timeout_derived_case_elapsed_ms, // mean of orchestrator-derived caseElapsedMs only (null if no timeouts)
                                          // These two per-origin means let readers compare like with like
                                          // without filtering raw result.json files manually.
    token_observed_count,        // number of cases with non-null tokens. Excludes:
                                 //   - timed-out cases (tokens: null, not patched)
                                 //   - Copilot-path agent-level crash cases (tokens: null, no patch loop)
                                 // Includes Claude-path crash cases (patch loop overwrites tokens with
                                 // Agent tool usage, making them non-null even for crashes)
    total_tokens: {              // summed from token_observed_count cases only (null cases excluded)
      input,
      output,
      total,
      cache_read,
      cache_creation,
    },
    mean_tokens_total,           // total_tokens.total / token_observed_count; null when token_observed_count === 0
    total_cost_usd,              // summed from token_observed_count cases only (null cases excluded)
    mean_cost_usd,               // total_cost_usd / token_observed_count; null when token_observed_count === 0
    models: string[],      // sorted unique list of model IDs seen across all result.json elements for this phase
    token_coverage: 'full' | 'partial' | 'none',
                                         // 'full'    — claude path (Agent tool, all API calls captured)
                                         // 'partial' — copilot path, at least one phase makes direct SDK calls
                                         // 'none'    — copilot path, no phases make direct SDK calls (current state
                                         //             for all 14 cases). All token/cost values are structural zeroes.
                                         // Note: token_coverage is a run-level characteristic (set by SUBAGENT_RUNTIME) and
                                         // will always be the same value for every phase in a single run. It is included
                                         // per-phase for query convenience when comparing individual phase breakdowns across
                                         // runs that used different runtimes. Derived from aggregate.token_coverage.
    validator_pass_rate: {
      ledger_exists,       // example: phase3 artifact validator
      ...                  // other artifact-existence validators per phase
    },
    guardrail_pass_rate: { // keyed by guardrail id; only populated for phases that declare guardrails
      coverage_match_top,  // phase6 only
      coverage_match_sub,  // phase6 only
      no_defect_issues_in_context, // phase3 only
      ...
    },
  },
  ...
}
```

**`models` field.** `metrics.mjs` collects the top-level `model` string from every
`result.json` element for a given phase and deduplicates them into a sorted array.
(In this single-stage-per-case benchmark, each `result.json` is the stage result —
there is no nested `stages[]` array.) This surfaces mixed-model phases (e.g. a
phase that used both Sonnet and Haiku in different cases) without requiring the
reader to inspect individual result files. A result with a missing or null `model`
contributes nothing to the array.

**`model: null` on the Copilot path is structural, not a bug.** When
`SUBAGENT_RUNTIME=copilot` and phases 3–6 use spawn-bridge only with phase 7
making no LLM calls (the current audit result), every `result.json` will have
`"model": null` and every
`phase_breakdown[phase].models` will be `[]`. This is expected and must not be
treated as a wiring failure. The MD/HTML report must display `"N/A"` rather
than an empty cell or `null` in the `Model` column for these cases, with a
footnote: `"Model is not captured on the Copilot path when phases exclusively
dispatch via spawn bridge (token_coverage: none)."` This prevents operators
from filing bugs against a correctly-functioning system.

**Unknown `phaseId` validation.** `metrics.mjs` must validate every incoming
`result.json`'s `phaseId` against the canonical phase set
`{ phase3, phase4a, phase4b, phase5a, phase5b, phase6, phase7 }` before
keying `phase_breakdown`. If a `result.json` contains an unrecognised `phaseId`
(e.g., `"phase4A"` vs `"phase4a"`, or a future phase not yet registered),
`metrics.mjs` must emit:
```
[eval][metrics] WARNING: result.json for case "<caseId>" has unknown phaseId "<value>".
It will not appear in phase_breakdown. Known phases: phase3, phase4a, phase4b, phase5a, phase5b, phase6, phase7.
```
After processing, if any expected phase key is absent from `phase_breakdown`
(i.e., no `result.json` with that `phaseId` was processed), `metrics.mjs` must
also warn:
```
[eval][metrics] WARNING: phase_breakdown missing expected phase(s): <list>.
Check that cases.json contains one case per phase and that phaseId values are lowercase.
```
These are warnings, not errors — the report is still generated with whatever
data is available.

**`phase_execution_failure_count` field.** Each `phase_breakdown[phase]` entry
must include a `phase_execution_failure_count` field: the number of cases where
`ok === false AND evaluation.validators.length === 0 AND error !== "timeout"`.
The three-part condition is necessary:
- `ok === false` — excludes phases that completed successfully with zero validators
  by design (a valid state where the evaluator returns `validators: []` and
  `ok: true`). Without this guard, zero-validator phases would be miscounted as
  failures.
- `evaluation.validators.length === 0` — identifies cases where the evaluator
  never ran (phase process itself failed before any evaluator was called).
- `error !== "timeout"` — excludes timed-out cases (already in `timeout_case_count`). When `phase_execution_failure_count === case_count - timeout_case_count`
(i.e., every non-timed-out case crashed), the reporter must render a note in
the phase breakdown row: `"⚠ all cases failed during phase execution — no
validator data"`. When `validator_pass_rate` is empty `{}` and
`phase_execution_failure_count === 0`, the reporter must render a note:
`"no validators defined for this phase"`.

**`validator_pass_rate` aggregation rule.** For each validator name that appears
in at least one case's `evaluation.validators` for a given phase, compute:

```
pass_rate = (# cases where validator.ok === true) / (# cases where validator was evaluated)
```

A case contributes to the denominator only if its `evaluation.validators`
contains an entry with that validator's `name`. Cases whose phase execution
failed (`validators: []` fallback shape) contribute neither to numerator nor
denominator — they are not counted as "validator evaluated" for any validator
name. This means `validator_pass_rate` reflects the quality of cases that
actually ran, not a penalty for pre-execution failures (which are already
captured by `pass_rate` and `phase_execution_failure_count`).

`validator_pass_rate` covers **evaluator validators only** (artifact-existence
checks from `perPhase/phase<N>.mjs`). It does not include guardrail results.

**`guardrail_pass_rate` aggregation rule.** For each guardrail `id` that appears
in at least one case's `result.json.guardrails[]` for a given phase, compute:

```
pass_rate = (# cases where guardrail.ok === true) / (# cases where guardrail was evaluated)
```

A case contributes to the denominator only if its `guardrails` array contains
an entry with that guardrail's `id`. Cases that write `guardrails: []` —
including timed-out cases (timeout sentinel) and agent-crash cases (catch block
in the subagent) — contribute neither to numerator nor denominator, because
guardrails never ran. When `guardrail_pass_rate` is empty `{}` for a phase
entirely due to crash or timeout paths, the reporter must render a note alongside
the `phase_execution_failure_count` note (e.g., `"guardrails not evaluated —
all cases failed before reaching guardrail check"`). This keeps
`guardrail_pass_rate` distinct from evaluator-validator quality.

**Top-level `aggregate` schema.** The final JSON report `aggregate` object must
include the following fields alongside `phase_breakdown`:

```js
aggregate: {
  total_cases:               14,       // total cases dispatched (computed from cases.json length at runtime)
  passed_cases:              12,       // direct count of result.json records where ok === true
                                       // (not derived from phase_breakdown; computed independently)
  failed_cases:               2,
  overall_pass_rate:          0.857,   // passed_cases / total_cases
  startedAt:  "2026-04-22T10:30:00.000Z",  // ISO-8601 timestamp of batchStartMs (before .map() / dispatch)
  endedAt:    "2026-04-22T10:30:45.320Z",  // ISO-8601 timestamp after Promise.allSettled resolved
                                            // total_wall_clock_ms === new Date(endedAt) - new Date(startedAt)
  total_wall_clock_ms:    45320,       // wall clock from orchestrator dispatch start
                                       // (batchStartMs, set immediately before .map())
                                       // to Promise.allSettled settlement (before report write);
                                       // provided by run-eval-orchestrator.mjs,
                                       // not derived from stage durations
  total_duration_ms:       198400,     // sum of non-null stage.durationMs values (phase exec only);
                                       // null (timed-out) cases are excluded — same null-exclusion
                                       // rule as phase_breakdown[phase].total_duration_ms, summed
                                       // across all phases
  total_case_elapsed_ms:   213800,     // sum of non-null caseElapsedMs values (full subagent time);
                                       // null values (pre-startup crashes) are excluded from the sum
  total_tokens: {
    input:          28400,
    output:          9800,
    total:          38200,
    cache_read:      6200,
    cache_creation:  1100,
  },
  total_cost_usd:             0.0481,
  token_coverage: "full",              // "full" | "partial" | "none" — see Token tracking section for definitions
  authoritative:    true,              // true = SUBAGENT_RUNTIME=claude (token/cost data valid for comparison)
                                       // false = SUBAGENT_RUNTIME=copilot (token/cost data is structural zeroes)
                                       // reporter shows a ⚠ banner and JSON puts this field first when false
  eval_model:       "claude-sonnet-4-6",  // model declared in .agent.md / SUBAGENT_RUNTIME config
  models: ["claude-sonnet-4-6"],           // sorted unique models observed across all result.json elements (run-wide)
  dispatch_spread_ms:               12,   // max(dispatchTime) - min(dispatchTime) across all cases; near-zero means parallel dispatch
  dispatch_serial_warning:       false,   // true if dispatch_spread_ms >= PARALLEL_DISPATCH_THRESHOLD_MS
  parallel_dispatch_threshold_ms: 2000,  // threshold used for dispatch_serial_warning (from env or default)
  phase_breakdown: { ... },                // per-phase details as above
}
```

The distinction between `total_wall_clock_ms` and `total_duration_ms` is
intentional: wall clock reflects the benefit of parallelism (all 14 cases run
concurrently), while summed stage duration shows the total compute budget
consumed. Both must appear in the MD/HTML report summary header.

**`total_wall_clock_ms` measurement boundary.** `total_wall_clock_ms` is
measured from orchestrator dispatch start to `Promise.allSettled` settlement —
it does **not** include the token-patch loop (`SUBAGENT_RUNTIME=claude`) or the
`generateReport` call. The actual user-visible time from `npm run eval` to report
file on disk will be slightly longer than this value. The report must note this
in a footer line, for example:
`"* Wall clock covers case dispatch through settlement. Token patching and report write are excluded."`.
This prevents readers from treating the wall-clock figure as total elapsed time.

**Naming convention:** `total_duration_ms` is the canonical name for the sum of
`stage.durationMs` values at every level — both in `aggregate` and in each
`phase_breakdown[phase]` entry. Use this name consistently in `metrics.mjs` and
`reporter.mjs` to avoid field-name confusion.

**`eval_model`.** The model used to run the eval case subagents. Population
priority (first wins):

1. `EVAL_MODEL` env var, if set — overrides both runtime paths.
2. `SUBAGENT_RUNTIME=copilot`: the `model:` frontmatter field from
   `.github/agents/qa-plan-eval-case-runner.agent.md` (e.g. `claude-sonnet-4-6`).
3. `SUBAGENT_RUNTIME=claude`: the model field from the Agent tool response for
   the first **fulfilled** case in `cases.json` index order after
   `Promise.allSettled` settles. Scan `agentSettled[0]`, `agentSettled[1]`, …
   until a `status === 'fulfilled'` entry is found. Using index order (not
   settlement order) avoids non-determinism. After finding the first fulfilled
   model, **scan all remaining fulfilled cases** and check whether any reports a
   different model ID. If mixed models are observed, emit:
   ```
   [eval] WARNING: eval_model set to "<first-model>" but <N> case(s) reported a different
   model. Set EVAL_MODEL env var explicitly to override auto-detection. Observed models: <list>.
   ```
   This surfaces mixed-model runs (e.g., from concurrent quota rebalancing) rather
   than silently attributing the wrong model to the entire benchmark.
   If no case fulfilled (all timed out), fall through to priority 4.
4. Default fallback: `null`. Emit a console warning: `"[eval] eval_model could not
   be determined — set EVAL_MODEL env var to record the dispatching model."`. Do
   **not** hardcode a model string here; a silent wrong value is harder to debug
   than an explicit null.

The `eval_model` field is distinct from `models` — `models` is derived from
observed `result.json.model` values and reflects what the phases actually used
(the inner LLM), while `eval_model` identifies the outer agent dispatcher model.
`eval_model` must appear in the MD/HTML report summary header; `models` (per-phase sorted unique observed model IDs) must appear in the phase breakdown table (one column per phase row), not the summary header. The aggregate-level `models` field in `aggregate` (the run-wide union across all phases) is JSON-only and is not separately rendered in the MD/HTML report — the per-phase breakdown table is the only rendered location for model visibility.

**`total_wall_clock_ms` reporter API.** Because this benchmark bypasses
`runBatch.mjs`, the orchestrator measures wall clock directly and passes it to
the shared reporter as an explicit parameter. The shared reporter's `generate`
(or equivalent entry-point) function must accept an optional
`totalWallClockMs?: number` argument:

```js
// In run-eval-orchestrator.mjs — canonical merged form (dispatchTime + wall clock):
const dispatchTime = {}  // caseId -> Date.now() at dispatch (used for caseElapsedMs on timeout)
// batchStartMs is set after fixture validation and mkdirSync pre-creation, immediately before .map().
// total_wall_clock_ms does NOT include fixture validation or directory pre-creation overhead.
const batchStartMs = Date.now()
const startedAt = new Date(batchStartMs).toISOString()  // ISO-8601; used in generateReport header
const agentPromises = cases.map((caseDef) => {
  dispatchTime[caseDef.id] = Date.now()
  return withTimeout(dispatch(caseDef), MAX_EVAL_CASE_TIMEOUT_MS, caseDef.id)
})
// Compute dispatch_spread_ms BEFORE await — dispatchTime entries are all recorded
// synchronously inside .map(), so all values are available now without waiting for settlement.
const dispatchTimes = Object.values(dispatchTime)
const dispatch_spread_ms = Math.max(...dispatchTimes) - Math.min(...dispatchTimes)
const agentSettled = await Promise.allSettled(agentPromises)
const totalWallClockMs = Date.now() - batchStartMs  // measured BEFORE patch loop and report write
const endedAt = new Date(batchStartMs + totalWallClockMs).toISOString()  // guarantees new Date(endedAt) - new Date(startedAt) === totalWallClockMs

// SUBAGENT_RUNTIME=claude only: patch result.json.tokens from Agent tool response.
// See the authoritative patch loop implementation in the
// "Token override for SUBAGENT_RUNTIME=claude" section below — that code block is the
// canonical contract. The loop here is intentionally omitted to avoid two
// diverging copies of the same logic.

// For each rejected (timed-out) case: write the timeout sentinel result.json using
// flag:'wx' before collectResults() is called. collectResults() throws a hard error
// if any case is missing its result.json, so this write must precede it.
// See "Timeout guard" and "Late-write guard" sections for the canonical sentinel shape.
// [omitted here to avoid duplication]

const results = collectResults(cases, runId)  // reads result.json files (now patched on claude path)
await generateReport({ results, runId, totalWallClockMs, eval_model, startedAt, endedAt })

// In reporter.mjs (shared):
export async function generateReport({ results, runId, totalWallClockMs, eval_model, startedAt, endedAt }) {
  // totalWallClockMs is used directly in aggregate.total_wall_clock_ms
  // when provided; falls back to runBatch.mjs timing when absent.
  // eval_model is orchestrator-computed (see eval_model priority spec) and used
  // only for report rendering; metrics.mjs does not derive it independently.
  // startedAt / endedAt are ISO-8601 timestamps for the report header "Started | Ended" columns.
}
```

**`generateReport` caller migration.** Adding `totalWallClockMs`, `eval_model`, `startedAt`, and `endedAt` to the
`generateReport` signature is a shared-library change. All existing callers of
`generateReport` in `lib/eval-harness/` must be updated to remain compatible.
All four parameters are optional (`totalWallClockMs?: number`, `eval_model?: string | null`, `startedAt?: string`, `endedAt?: string`) so callers that omit them
continue to compile and function correctly — but implementors must audit every
call site to confirm the new fields do not cause a destructuring mismatch.
Known callers to audit and update before shipping this change:

| File | Action |
|---|---|
| `lib/eval-harness/runBatch.mjs` | Add batch-level `totalWallClockMs` derived from batch start/end timing; pass it to `generateReport`. |
| `scripts/run-eval-orchestrator.mjs` | Pass the orchestrator-measured `totalWallClockMs` (already spec'd above). |
| Any existing benchmark `run-eval*.mjs` files that call `generateReport` directly | Audit each: if they produce a meaningful wall-clock figure, pass it; otherwise omit and accept the fallback. |

Run `grep -r "generateReport" lib/ skills/ --include="*.mjs" -l` to find all
call sites before implementation to ensure none are missed.

**`collectResults` contract.** `collectResults(cases, runId)` reads every
`result.json` in the run, preserving `cases` array order:

```js
function collectResults(cases, runId) {
  // Returns an array of parsed result.json objects, one per case, in cases[] order.
  // Throws with a clear message if any file is absent — absence indicates the
  // orchestrator's timeout write also failed, which is a hard invariant violation.
  // `outputDir` resolves to path.join(REPO_ROOT, 'output') where REPO_ROOT is the
  // git repository root (same resolution as fixture paths).
  return cases.map((caseDef) => {
    const p = path.join(outputDir, runId, caseDef.id, 'result.json')
    if (!fs.existsSync(p)) throw new Error(`result.json missing for case ${caseDef.id}: ${p}`)
    return JSON.parse(fs.readFileSync(p, 'utf8'))
  })
}
```

Preserving `cases[]` index order is required so `generateReport` consumers
(`metrics.mjs`, `reporter.mjs`) receive results in a deterministic, predictable
order. (The token patch loop indexes `agentSettled[i]` ↔ `cases[i]` via
`.map()` order — it runs **before** `collectResults` is called and does not
depend on `collectResults` order.)

**`generateReport` `results` element schema — canonical shape decision.** This benchmark bypasses
`runBatch.mjs`, so `metrics.mjs` and `reporter.mjs` receive **parsed
`result.json` objects** directly. Each element of `results` conforms to the
`result.json` schema defined in this spec: top-level fields `caseId`,
`featureId`, `phaseId`, `ok`, `durationMs`, `caseElapsedMs`, `tokens`,
`cost_usd`, `model`, `evaluation`, `guardrails`, `judge`, `error`.

**Design constraint — single-stage-per-case scope.** This benchmark is
explicitly designed with **one harness stage per case**: `adapter.runStage` is
called exactly once per case, and that single stage's performance data is
promoted directly to the `result.json` top-level fields. The `result.json`
schema does not contain a `stages` array — stage and case are the same record.

This single-stage-per-case design is what makes the `result.json` schema
directly usable as the canonical input to `metrics.mjs` and `reporter.mjs`
without an intermediate mapping layer. Adapters that produce **multiple stages
per case** (e.g., a benchmark that runs phases A, B, and C as three harness
stages within a single case) cannot use this path as-is: their stage-array
output does not map cleanly to a flat `result.json` without either losing
individual stage data or requiring a separate `stages` subfield that this spec
does not define. Multi-stage adapters are **explicitly out of scope** for the
`result.json`-as-canonical decision and must not be migrated under this spec
without a separate design covering the stage-array-to-result.json mapping.

**Decision: the `result.json` object shape is the canonical input to `metrics.mjs`
and `reporter.mjs` for this benchmark and any other single-stage-per-case
adapter.** `runBatch.mjs` must be updated (as part of this work) to emit its
in-memory case results in the same schema before passing them to `generateReport`,
but **only for single-stage adapters**. For multi-stage adapters, `runBatch.mjs`
must preserve the existing stage-array contract until a separate migration spec
is written. The migration surface in `runBatch.mjs` is limited to serializing
each single-stage in-memory result into the `result.json` schema before the
`generateReport` call. Existing multi-stage adapters and their tests must not
be modified as part of this work; the implementation guard is: if an adapter's
`case.stages.length > 1`, `runBatch.mjs` must use the existing stage-array
path and must not attempt to flatten it into the `result.json` schema.

When `metrics.mjs` aggregates `phase_breakdown`, it keys off the top-level
`phaseId` field (or equivalently `evaluation.phaseId` — they must always be
identical; `metrics.mjs` must assert they match and log a warning if they
diverge). When computing `total_case_elapsed_ms` per phase, it reads
`caseElapsedMs` from the top-level field of each element.

`runBatch.mjs` populates `total_wall_clock_ms` independently for adapters that
still use it. When the orchestrator supplies `totalWallClockMs`, the reporter
uses the provided value and must not re-compute it from stage durations.
This keeps the two timing semantics distinct at the API boundary.

Per-phase breakdown is computed from the phase-matrix cases in the single
benchmark run. Duration fields inside `phase_breakdown` are derived from the
top-level `durationMs` of each `result.json` (which equals the single stage's
duration for this benchmark), not from wall-clock batch elapsed time.

Per-case report rendering must expose, at minimum:

- `durationMs` (phase execution time — the single stage duration for this benchmark)
- `caseElapsedMs` (full subagent elapsed time)
- `tokens.total` and the token breakdown when available
- `cost_usd`
- `model`

**No separate stage table.** Because this benchmark has exactly one stage per
case, the Cases table serves as both the case-level and stage-level view.
A separate Stage table would be redundant and is not required. If a future
multi-stage adapter is added, a Stage detail table can be added then.

**Report header** must include `eval_model` alongside `startedAt` / `endedAt`
so readers know which model dispatched the eval cases.

MD/HTML column specs:

- **Report summary header**: `Eval Model | Token Coverage | Started | Ended | Wall Clock (ms) | Total Duration (ms) | Total Case Elapsed (ms) | Total Tokens | Total Cost (USD)`
- **Phase breakdown table**: `Phase | Cases | Pass Rate | Total Duration (ms) | Mean Duration (ms) | Total Case Elapsed (ms) | Mean Case Elapsed (ms) | Mean Self-Reported Elapsed (ms) | Mean Timeout-Derived Elapsed (ms) | Total Tokens | Total Cost (USD) | Models | Token Coverage | Validator Pass Rate (by name) | Guardrail Pass Rate (by id)`
- **Cases table** (flat, one row per case — provides per-ticket per-phase visibility without reading raw files; also serves as the stage-level view for this single-stage-per-case benchmark): `Case ID | Feature | Phase | Verdict | Duration (ms) | Case Elapsed (ms) | Tokens | Cost (USD) | Model`

### Recommended option — shared reporter extension

**Pros**

- Final report truly aggregates each phase.
- Final report records stage-by-stage performance data instead of dropping token
  and cost information.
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

### `cases.json`

One case per `ticket x phase`:

```json
{
  "cases": [
    {
      "id": "BCFR-3801-phase3",
      "featureId": "BCFR-3801",
      "phaseId": "phase3",
      "fixture": "skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/fixtures/BCFR-3801/phases/phase3/input",
      "expected_verdict": "pass",
      "tags": ["phase-matrix", "phase3", "non_user_facing"]
    }
  ]
}
```

`case.fixture` must always target the phase `input/` directory, never the
phase root. The adapter derives the sibling `expected/` directory separately so
expected artifacts are not copied into the isolated `runDir`.

**Field naming convention in `cases.json`:** `featureId` and `phaseId` are
camelCase to match the harness internal contract (the harness reads them
directly into JavaScript variables of the same names). `expected_verdict` and
`tags` are snake_case because they are benchmark-manifest-specific fields with
no counterpart in the harness contract. `fixture_manifest.json` (a separate
output artifact emitted by `generate-fixture.sh`) uses snake_case throughout
(`feature_id`, `phase_id`) because it is a static JSON file rather than a
harness input. Do not conflate `cases.json` field names with
`fixture_manifest.json` field names — they serve different consumers.

**Path resolution base.** All `fixture` paths in `cases.json` are relative to
the **repository root** (the directory containing the top-level `package.json`
or `.git/`). `run-eval-orchestrator.mjs` resolves them at startup via:

```js
const REPO_ROOT = execSync('git rev-parse --show-toplevel', { encoding: 'utf8' }).trim()
const absoluteFixture = path.resolve(REPO_ROOT, caseDef.fixture)
```

This makes `npm run eval` work correctly regardless of the `cwd` from which
it is invoked. The orchestrator substitutes `{{fixturePath}}` in the agent
prompt template with `absoluteFixture` (the resolved absolute path), not with
the relative path from `cases.json` — using a relative path would break path
resolution inside subagents that may run in a different working directory.

In the final implementation, `cases.json` contains 14 cases:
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

### `runId` generation

`runId` is a deterministic timestamp string generated once by
`run-eval-orchestrator.mjs` at startup:

```js
const runId = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
// e.g. "2026-04-22T14-30-05"
```

All 14 subagents receive `runId` as part of their case invocation context and
write their outputs under `output/<runId>/<caseId>/`.

### `result.json` schema

Each per-case subagent writes exactly one `result.json` to
`output/<runId>/<caseId>/result.json` before it resolves. A subagent that exits
with an error must still write a `result.json` with `ok: false` so the
orchestrator can build a complete report.

Required schema:

```json
{
  "caseId":        "BCFR-3801-phase3",
  "featureId":     "BCFR-3801",
  "phaseId":       "phase3",
  "ok":            true,
  "durationMs":    4210,
  "caseElapsedMs": 5890,
  "tokens": {
    "input":          1800,
    "output":         620,
    "total":          2420,
    "cache_read":     400,
    "cache_creation": 0
  },
  "cost_usd":    0.00312,
  "model":       "claude-sonnet-4-6",
  "evaluation": {
    "phaseId":        "phase3",
    "validators":     [{ "name": "ledger_exists", "ok": true, "failures": [] }],
    "quantitative":   null,
    "artifact_paths": ["context/coverage_ledger_BCFR-3801.md"],
    "notes":          []
  },
  "guardrails": [{ "id": "no_defect_issues_in_context", "ok": true }],
  "judge":       null,
  "error":       null
}
```

Fields:
- `ok` — `true` only when the phase executed without error, all validators
  passed, **and** all blocking guardrails passed. A phase execution error sets
  `ok: false` and populates `error`; a blocking guardrail failure also sets
  `ok: false` (the guardrail result appears in the `guardrails` array).
- `durationMs` — phase execution time only (see `durationMs` scope above).
- `caseElapsedMs` — full elapsed time for the subagent case. Includes fixture
  hydration (`allocIsolatedRunDir`), phase execution, perPhase evaluator, and
  guardrail time. Used for diagnosing slow cases where phase execution time alone
  is misleading. Must never be written as `0`; write the computed elapsed time
  even in error and crash paths. **Exception:** crashes before step 1 (e.g.
  import failures before `caseStartMs` is set) must write `null` because no
  start timestamp is available — see phase_breakdown schema for null-exclusion
  rules. In all other code paths this field is non-null.
  **Measurement origin differs by case outcome:**
  - *Normal case:* self-reported by the subagent as `Date.now() - caseStartMs`
    where `caseStartMs` is recorded at subagent startup. This excludes spawn
    scheduling and network overhead between `dispatchTime` and subagent start.
  - *Crash after step 1:* self-reported by the catch block as
    `Date.now() - caseStartMs` (caseStartMs already set).
  - *Crash before step 1:* written as `null` (caseStartMs not yet set).
  - *Timeout case:* derived by the orchestrator as
    `Date.now() - dispatchTime[caseId]` at the moment the timeout handler fires.
    This includes spawn scheduling overhead, so it is typically slightly larger
    than an equivalent self-reported value.
  Compare `caseElapsedMs` values only within the same measurement origin (normal
  vs timeout cases); the difference in origins is intentional and documented.
- `tokens` — case-level token usage. For `SUBAGENT_RUNTIME=claude`: written by
  the orchestrator from the Agent tool response (full coverage). For
  `SUBAGENT_RUNTIME=copilot`: taken from the `evalPhaseRunner` return value,
  which aggregates `.agent_usage/` sidecar records from the phase subprocess
  (direct SDK calls only); zero-valued if `.agent_usage/` was absent or empty.
  `cost_report.json` is a diagnostic artifact written by `evalPhaseRunner` for
  human inspection — it is **not** a programmatic source for `result.json.tokens`.
- `model` — model string from the phase execution; `null` if no SDK calls were
  captured. For `SUBAGENT_RUNTIME=claude`, set from the Agent tool response.
- `evaluation` — the full evaluation object returned by `runStage`; uses the
  fallback shape when the phase execution failed.
- `guardrails` — array of `{ id, ok, failure? }` objects for each guardrail
  evaluated for this case.
- `judge` — the raw judge payload returned by `runStage` (e.g. `{ leaf_semantic_coverage: <1–5> }`); `null` when no LLM grader ran (non-phase-6 cases or when the grader is disabled). The subagent must copy this field from the `runStage` return value into `result.json` so the orchestrator can include it in the final report. `reporter.mjs` renders it as an observability-only column (non-blocking).
- `error` — string describing the first fatal error, or `null`.

The orchestrator reads all `result.json` files only after `Promise.allSettled`
returns and passes the array directly to the shared reporter.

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
    "BCFR-3801/baseline":         "<sha256>",
    "BCFR-3801/phases/phase3":    "<sha256>",
    "BCFR-3801/phases/phase4a":   "<sha256>",
    "BCFR-3801/phases/phase4b":   "<sha256>",
    "BCFR-3801/phases/phase5a":   "<sha256>",
    "BCFR-3801/phases/phase5b":   "<sha256>",
    "BCFR-3801/phases/phase6":    "<sha256>",
    "BCFR-3801/phases/phase7":    "<sha256>",
    "BCIN-976/baseline":          "<sha256>",
    "BCIN-976/phases/phase3":     "<sha256>",
    "BCIN-976/phases/phase4a":    "<sha256>",
    "BCIN-976/phases/phase4b":    "<sha256>",
    "BCIN-976/phases/phase5a":    "<sha256>",
    "BCIN-976/phases/phase5b":    "<sha256>",
    "BCIN-976/phases/phase6":     "<sha256>",
    "BCIN-976/phases/phase7":     "<sha256>"
  }
}
```

`fixture_hashes` are directory-content hashes computed from the recursive file
list plus file contents, **excluding `fixture_manifest.json`** (whose
`generated_at` field changes on every regeneration) and excluding transient
eval output. The hash therefore reflects only the fixture artifact files that
affect evaluation results, not the generation metadata.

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
    "eval": "node scripts/run-eval-orchestrator.mjs",
    "check:fixtures": "node scripts/checkFixtureStaleness.mjs"
  }
}
```

`scripts/run-eval-orchestrator.mjs` reads `cases.json`, dispatches all 14 cases
as independent subagents via the spawn bridge (`SUBAGENT_RUNTIME=copilot` or
`claude`), **awaits all subagents to completion before collecting results**,
and calls the shared reporter. It contains no benchmark logic beyond
orchestration and result aggregation.

**Startup fixture validation.** Before dispatching any subagent, the
orchestrator must validate every `caseDef.fixture` path listed in `cases.json`.
For each entry it must verify that:

1. The directory exists.
2. The directory is non-empty (contains at least one file).

If any fixture path fails either check, the orchestrator must print a single
actionable error message and exit without dispatching any subagent. Recommended
message:

```
Error: fixture not found or empty: skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/fixtures/BCFR-3801/phases/phase3/input
Run 'bash skills/qa-plan-orchestrator/scripts/generate-fixture.sh --source-run <canonical-run-path> BCFR-3801' (run 'EVAL_FIXTURE_MODE=1 EVAL_EXCLUDE_ISSUE_TYPES=Defect bash skills/qa-plan-orchestrator/scripts/run.sh BCFR-3801' first to produce a canonical run if one does not exist).
```

This prevents burning subagent quota across all 14 cases when fixtures simply
haven't been generated yet.

**Output directory pre-creation.** After fixture validation passes and before
dispatching any subagent, the orchestrator must synchronously create all 14 case
output directories:

```js
for (const caseDef of cases) {
  fs.mkdirSync(path.join(outputDir, runId, caseDef.id), { recursive: true })
}
```

This ensures every subagent can write `result.json` unconditionally without
needing to create its own output path, and eliminates a race condition where the
orchestrator's timeout write (`flag: 'wx'`) would fail because the directory
did not yet exist.

**Await contract.** The orchestrator must not proceed to result collection until
every dispatched subagent has finished. The mechanism differs by runtime:

- **`SUBAGENT_RUNTIME=claude`** (Claude Code Agent tool): `run-eval-orchestrator.mjs`
  is executed by an outer Claude Code agent under `SPAWN_BRIDGE=orchestrator`. The
  orchestrator calls `runSubagent(caseDef)` (via the spawn bridge) for each of the
  14 cases inside a `.map()`, collecting all promises before any `await`. Because
  the entire `.map()` completes synchronously in one JavaScript frame, all 14
  Agent tool requests are visible to the Claude Code agent within the same response
  turn, which dispatches them in parallel. The orchestrator then awaits settlement:
  `await Promise.allSettled(agentPromises)`. Settlement happens when the last agent
  resolves or its timeout fires.
- **`SUBAGENT_RUNTIME=copilot`** (Copilot `runSubagent`): `runSubagent` is
  async and awaitable. Use the **split form** — `agentPromises = cases.map(c => { dispatchTime[c.id] = Date.now(); return withTimeout(runSubagent(...), MAX_EVAL_CASE_TIMEOUT_MS, c.id) })`, then compute `dispatch_spread_ms`, then `const agentSettled = await Promise.allSettled(agentPromises)`. Do NOT use the inlined form `Promise.allSettled(cases.map(...))` — that collapses the two steps and makes `dispatch_spread_ms` uncomputable before the `await`.

In both cases, each subagent writes its result to
`output/<runId>/<caseId>/result.json` before it resolves. The orchestrator
reads all `result.json` files only after `Promise.allSettled` returns. A
subagent that exits with an error must still produce a `result.json` with
`ok: false` so the orchestrator can aggregate a complete report rather than
silently dropping the failed case.

**Timeout guard.** Each subagent dispatch must carry a wall-clock deadline.
The default is `MAX_EVAL_CASE_TIMEOUT_MS` (default: 600 000 ms / 10 minutes),
overridable via the env var of the same name.

**Dispatch timestamp tracking.** Before dispatching each case, the orchestrator
records the epoch timestamp so it can compute accurate `caseElapsedMs` for
timed-out cases. `caseElapsedMs` is normally self-reported by the subagent, but
on timeout the subagent never writes `result.json`, so the orchestrator must
derive it:

```js
// Dispatch-tracking detail — see the canonical merged form in the totalWallClockMs
// section above, which shows dispatchTime recording + Promise.allSettled together.
// agentSettled[i] corresponds to cases[i] (Promise.allSettled preserves input order).
// ⚠ SIMPLIFIED FORM: this block inlines cases.map() into Promise.allSettled(), which
//   makes it impossible to compute dispatch_spread_ms before the await. The canonical
//   form (above) separates agentPromises = cases.map(...) from await Promise.allSettled(),
//   so dispatch_spread_ms can be computed between the two steps. Do not implement the
//   inlined form — use the canonical split form for implementation.
const dispatchTime = {}  // caseId -> Date.now() at dispatch
const batchStartMs = Date.now()
const agentSettled = await Promise.allSettled(cases.map((caseDef) => {
  dispatchTime[caseDef.id] = Date.now()
  return withTimeout(dispatch(caseDef), MAX_EVAL_CASE_TIMEOUT_MS, caseDef.id)
}))
```

On timeout, `caseElapsedMs = Date.now() - dispatchTime[caseId]` (measured at
the moment the timeout handler fires, not the maximum timeout value, since the
timer may fire slightly after the deadline).

The orchestrator wraps each case promise with a `Promise.race` against a
timeout rejection:

```js
const withTimeout = (p, ms, caseId) =>
  Promise.race([
    p,
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error(`case ${caseId} timed out after ${ms}ms`)), ms)
    ),
  ])
```

On timeout, the orchestrator writes an `ok: false` result.json for that
case rather than letting the batch stall indefinitely. `Promise.allSettled`
(not `Promise.all`) is used so that a single timeout does not reject the
entire batch — each settled promise is checked independently before report
generation.

**Late-write guard.** After `Promise.allSettled` returns, a timed-out case's
underlying Agent call may still be running and could eventually write its own
`result.json`. To prevent a late-arriving subagent from silently overwriting
the orchestrator's timeout record (and corrupting a report that has already
been generated), two rules apply:

1. **Orchestrator side:** write the timeout `result.json` using
   `fs.writeFile` with the `flag: 'wx'` option (create-exclusive). If the
   file already exists (e.g., the subagent raced and won), skip the
   orchestrator write for that case and read the subagent's file instead.
2. **Subagent side:** before writing `result.json`, the subagent must check
   whether the file already exists. If it does (written by the orchestrator
   as a timeout sentinel), the subagent must exit without overwriting it.

This write-once contract ensures that whichever writer arrives first owns the
record, and that `generateReport` always sees a consistent set of files.

The orchestrator has `caseDef` available at timeout time (it dispatched from
`cases.json`) and must write a fully-formed `result.json` so the timed-out
case still appears in `phase_breakdown` with `ok: false`. Required schema for
a timed-out case:

```json
{
  "caseId":      "BCFR-3801-phase3",
  "featureId":   "BCFR-3801",
  "phaseId":     "phase3",
  "ok":          false,
  "durationMs":  null,
  "caseElapsedMs": 120005,
  "tokens":      null,
  "cost_usd":    null,
  "model":       null,
  "evaluation": {
    "phaseId":        "phase3",
    "validators":     [],
    "quantitative":   null,
    "artifact_paths": [],
    "notes":          ["timed out after <N>ms"]
  },
  "guardrails":  [],
  "judge":       null,
  "error":       "timeout"
}
```

**Why `null` not `0` for `durationMs`, `tokens`, and `cost_usd`.** A timed-out
case may have burned real execution time, token budget, and dollar cost before
the timeout fired — the orchestrator simply has no way to observe those values.
Writing `0` would be incorrect data: it would drag `total_duration_ms`,
`total_tokens`, and `total_cost_usd` aggregates downward by a false zero rather
than by the true (unknown) value. `null` signals "unobserved / not applicable"
and triggers the exclusion rules below. `caseElapsedMs` is still populated with
the orchestrator-derived wall-clock elapsed time, because that value *is*
observed (the orchestrator started a timer at dispatch).

**`tokens: null` vs structural-zero tokens.** The rule depends on how the case
ended:

- **Timeout cases:** `tokens: null` (orchestrator writes the timeout sentinel
  before any token data is available).
- **Agent-level crashes (any exception caught by the subagent catch block) —
  Copilot path (`SUBAGENT_RUNTIME=copilot`):** `tokens: null`. Pre-step-1 and
  post-step-1 crashes alike; the catch block cannot recover token data. These
  cases are excluded from `token_observed_count`.
- **Agent-level crashes — Claude path (`SUBAGENT_RUNTIME=claude`):** the
  subagent catch block writes `tokens: null`, but the orchestrator's patch loop
  runs after `Promise.allSettled` and overwrites `tokens` and `cost_usd` for
  every fulfilled case (including crash cases) using the Agent tool usage object.
  The Agent tool always provides usage for any resolved promise, so `tokens`
  becomes non-null after patching. These cases ARE included in
  `token_observed_count`. Only `durationMs` remains `null` on both paths for
  agent-level crashes (the patch loop does not touch `durationMs`).
- **Copilot normal completions (runCase returned without throwing):** even when
  `runStage` returned `ok: false` (phase execution failed cleanly), the subagent
  writes a structural-zero tokens object:
  ```json
  "tokens": { "input": 0, "output": 0, "total": 0, "cache_read": 0, "cache_creation": 0 }
  ```
  This zero object is non-null and participates in `token_observed_count` and
  `total_tokens` sums (adding zero, which is correct — the run produced no
  observable API cost on the Copilot path).

The null-exclusion rules below apply to `tokens: null` cases (timeouts and
Copilot-path agent-level crashes), not to structural-zero cases or Claude-path
crash cases (which are patched to non-null).

**Aggregation rules for `null` performance fields in `metrics.mjs`.** When
computing `phase_breakdown` aggregates, `null` performance fields must be
excluded from sums and means rather than treated as zero:

- `total_duration_ms` — sum only cases where `durationMs` is non-null. Track
  `duration_observed_count` (number of non-null cases) alongside
  `timeout_case_count` so readers can assess the denominator.
- `mean_duration_ms` — `total_duration_ms / duration_observed_count`; `null`
  when `duration_observed_count === 0`.
- `total_tokens` / `mean_tokens_total` / `total_cost_usd` / `mean_cost_usd` —
  same exclusion rule: sum and average only cases where `tokens` is non-null.
  Track `token_observed_count` alongside `timeout_case_count`.
- Timed-out cases still increment `case_count`, `timeout_case_count`, and the
  `timeout_derived_case_count` / `self_reported_case_count` split.
  `total_case_elapsed_ms` and its derived means include timed-out cases
  (orchestrator-derived `caseElapsedMs` is always non-null for timeouts) and
  post-step-1 crash cases (self-reported). Pre-step-1 crash cases write
  `caseElapsedMs: null` and are excluded from `total_case_elapsed_ms` and all
  derived means.
- `pass_rate` formula is unchanged: `passed_cases / case_count` — timed-out
  cases count toward the denominator (they failed with `ok: false`).

`phase_breakdown[phase]` must expose `duration_observed_count` and
`token_observed_count` as explicit fields so report consumers can assess how
complete the performance data is for a given phase. The reporter must annotate
any aggregate cell that excludes one or more null cases (i.e., when
`duration_observed_count < case_count` or `token_observed_count < case_count`)
with a footnote:
`"* N case(s) excluded from this aggregate (durationMs/tokens/cost_usd
unobserved — case timed out or crashed)."` This
prevents readers from treating the aggregate as a full-population figure. Note
that the trigger condition is `observed_count < case_count` (any null case),
not `timeout_case_count > 0`. Agent-level crash cases write `durationMs: null`
on both runtime paths and always trigger `duration_observed_count < case_count`
even when `timeout_case_count` is zero. On the Copilot path, crash cases also
retain `tokens: null` and trigger `token_observed_count < case_count`; on the
Claude path, the orchestrator's patch loop rewrites `tokens` to non-null for
fulfilled crash cases, so they do NOT contribute to
`token_observed_count < case_count`.

`featureId` and `phaseId` are taken directly from `caseDef.featureId` and
`caseDef.phaseId` in `cases.json`. `evaluation.phaseId` must match `phaseId`
so `phase_breakdown` aggregation in `metrics.mjs` can key off it — a timed-out
case must appear in `phase_breakdown` with `ok: false` and `case_count`
incremented, not silently absent.

## Shared-library vs skill-specific changes

### Shared library changes (`lib/eval-harness/`)

| File | Change |
|---|---|
| `runCase.mjs` | Preserve `raw.evaluation` as `stage.evaluation`, forward `tokens` / `cost_usd` onto each stage result, resolve guardrail specs by `caseCtx.phaseId` before execution, and invoke guardrails with `{ runDir, caseId, featureId, phaseId, expectedDir }`, where `featureId` comes from `caseCtx.featureId` (not the synthetic case ID) and `expectedDir` is from `caseCtx.expectedDir` (needed by coverage-match guardrails for phase6). After all guardrails run, set the stage's `ok` to `runStage.ok && guardrails.every(g => g.ok)` before emitting the stage result — a blocking guardrail failure must propagate `ok: false` even when the phase itself succeeded. **Backward-compatibility note:** existing guardrail implementations accept `{ runDir, featureId }` via named destructuring; the new `caseId`, `phaseId`, and `expectedDir` fields are additional named props and are silently ignored by guardrails that don't destructure them. No existing guardrail tests break from this change. **`runCase` return schema:** `runCase` returns an object containing all `runStage` return fields (`ok`, `durationMs`, `tokens`, `cost_usd`, `model`, `judge`, `evaluation`) with `ok` overwritten to `runStage.ok && guardrails.every(g => g.ok)`, plus a `guardrails` array appended by `runCase`. It does NOT include `caseElapsedMs` — the subagent computes that field independently. **`caseElapsedMs` sourcing:** `runCase.mjs` does not populate `caseElapsedMs`; the subagent writes it directly into `result.json` (see subagent agent spec). `metrics.mjs` reads `caseElapsedMs` from the top-level field of the parsed `result.json` objects passed to `generateReport`, not from the in-memory stage result built by `runCase`. |
| `metrics.mjs` | Aggregate `phase_breakdown`, including `case_count`, `timeout_case_count` (cases whose `error === "timeout"`), `self_reported_case_count` (non-timeout cases where the subagent wrote `result.json` — includes pre-startup crash cases that wrote `null` for `caseElapsedMs`; see phase_breakdown schema for the authoritative definition), `timeout_derived_case_count` (cases whose `caseElapsedMs` was orchestrator-derived — same as `timeout_case_count`, kept as a parallel field for per-origin mean computation), `phase_execution_failure_count` (cases where `ok === false AND evaluation.validators.length === 0 AND error !== "timeout"` — the `ok === false` guard excludes zero-validator-by-design phases; the `error !== "timeout"` guard excludes timed-out cases already in `timeout_case_count`), `duration_observed_count` (non-null `durationMs` cases), `total_duration_ms` (null-excluded sum), `mean_duration_ms` (null when `duration_observed_count === 0`), `total_case_elapsed_ms` (null-excluded sum), `case_elapsed_observed_count` (number of cases with non-null `caseElapsedMs`; equals `case_count` minus pre-startup crash cases that wrote `null`), `mean_case_elapsed_ms` (`total_case_elapsed_ms / case_elapsed_observed_count`; null when `case_elapsed_observed_count === 0`), `mean_self_reported_case_elapsed_ms` (mean over non-null self-reported cases only; `null` if none), `mean_timeout_derived_case_elapsed_ms` (mean over timed-out cases only; `null` if none), `token_observed_count` (non-null `tokens` cases), token totals and means (null-excluded), cost totals/means (null-excluded), `models` (sorted unique non-null model IDs per phase), `token_coverage` (`'full'` / `'partial'` / `'none'` — see Token tracking section), `validator_pass_rate`, `guardrail_pass_rate`. **Null-exclusion rule:** timed-out cases have `durationMs: null`, `tokens: null`, and `cost_usd: null` in their `result.json`; these must be excluded from sums/means (not counted as zero). See "Aggregation rules for null performance fields" above. Validate each `result.json.phaseId` against the canonical set `{ phase3, phase4a, phase4b, phase5a, phase5b, phase6, phase7 }` and emit warnings for unknown or missing phases (see Unknown phaseId validation section). For `eval_model`: `metrics.mjs` does NOT compute the primary `eval_model` value — that is computed by the orchestrator (see the `eval_model` priority spec) and passed to `generateReport` alongside `totalWallClockMs`. `metrics.mjs` does NOT independently emit the mixed-model warning — that is the orchestrator's responsibility (it has access to live Agent tool responses during the run). `metrics.mjs` receives `eval_model` as a parameter and uses it only for report rendering. For the `models` aggregate field (list of unique observed inner-phase models), `metrics.mjs` uses `result.json.model !== null` to filter cases — this is independent of `eval_model` and unrelated to Agent tool settlement status. Aggregate whole-run totals. For this benchmark path (orchestrator bypasses `runBatch.mjs`), all input elements are parsed `result.json` objects. |
| `runBatch.mjs` | Add batch-level `total_wall_clock_ms` from batch start/end timing after case aggregation completes. Note: this benchmark bypasses `runBatch.mjs` — the orchestrator provides `total_wall_clock_ms` directly when it calls the shared reporter. The `runBatch.mjs` change benefits other adapters that still use it. |
| `reporter.mjs` | Render stage performance data and per-phase aggregate sections in JSON/MD/HTML, including logical `phaseId`, both `durationMs` and `caseElapsedMs` columns, `eval_model`, `token_coverage` (render all token/cost columns as `"N/A"` when `token_coverage === "none"` with footnote explaining Copilot spawn-bridge gap), `model` as `"N/A"` when `null` and `token_coverage === "none"` (with footnote), both wall-clock and summed-stage and summed-case-elapsed timing, `validator_pass_rate`, `guardrail_pass_rate`, `phase_execution_failure_count` note in phase rows, per-origin elapsed mean columns (`mean_self_reported_case_elapsed_ms`, `mean_timeout_derived_case_elapsed_ms`), and per-phase null-exclusion footnote when `duration_observed_count < case_count` or `token_observed_count < case_count` (any null durationMs or null tokens case — timeouts have null tokens on both paths; Copilot-path agent-level crash cases also have null tokens, but Claude-path crash cases have tokens patched to non-null by the orchestrator and do not trigger `token_observed_count < case_count`). **`authoritative` enforcement:** when `aggregate.authoritative === false`, the MD/HTML report must open with a top-of-document banner: `"⚠ NON-AUTHORITATIVE RUN — token and cost figures are not meaningful on this path (SUBAGENT_RUNTIME=copilot, token_coverage=<computed — "none" or "partial">). Do not use this report for benchmark comparison. Re-run with SUBAGENT_RUNTIME=claude for authoritative data."` (interpolate actual `aggregate.token_coverage` value) In JSON output, `"authoritative": false` must be the first key of the `aggregate` object (not the file-level root). No banner is shown when `authoritative === true`. Accept an optional `totalWallClockMs` parameter for orchestrators that bypass `runBatch.mjs`. Footer must include: `"* Wall clock covers case dispatch through settlement. Token patching and report write are excluded."` |
| `cost.mjs` | **Create if absent.** Export `estimateCostUsd(tokens, model)` — accepts the aggregated `tokens` object (`{ input, output, total, cache_read, cache_creation }`) and a model ID string, and returns a `number` (USD cost estimate). Pricing must be table-driven and keyed by model ID (e.g. `claude-sonnet-4-6`, `claude-haiku-4-5-20251001`). The table should be sourced from Anthropic's published per-token pricing at the time of implementation. When `model` is non-null and not present in the pricing table, the function must emit `console.warn('[eval] estimateCostUsd: unknown model "<model>" — cost reported as 0. Add it to cost.mjs pricing table.')` and return `0`. When `model` is `null` or `undefined`, return `0` silently (no warning). This ensures stale pricing tables surface immediately rather than silently zeroing real costs. `evalPhaseRunner.mjs` calls this function after summing all `.agent_usage/` records. |
| tests under `lib/eval-harness/tests/` | Cover `stage.evaluation` propagation, stage token/cost propagation, guardrail selection and ctx carrying logical `featureId` and `phaseId`, `phase_breakdown` keyed by `evaluation.phaseId`, unknown/missing phase warning in `metrics.mjs`, `phase_execution_failure_count` distinguishes "all cases crashed" from "no validators defined", `validator_pass_rate` aggregation rule (empty-validators cases excluded from denominator), `guardrail_pass_rate` aggregation rule (both timeout-sentinel cases AND agent-crash cases that write `guardrails: []` are excluded from the denominator — neither contributes to numerator or denominator because guardrails never ran), **null-exclusion aggregation**: timed-out cases with `durationMs: null`/`tokens: null`/`cost_usd: null` are excluded from `total_duration_ms`/`total_tokens`/`total_cost_usd` sums and means (not treated as zero); `duration_observed_count` and `token_observed_count` reflect the actual non-null case count; `mean_duration_ms` is `null` when all cases timed out; reporter annotates partial-aggregate cells with the null-exclusion footnote, `total_case_elapsed_ms` + `mean_case_elapsed_ms` + `mean_self_reported_case_elapsed_ms` + `mean_timeout_derived_case_elapsed_ms` per phase, `token_coverage` is `'none'` on Copilot when all phases are spawn-bridge-only (separate test for `'partial'` and `'full'`), reporter renders token/cost columns as `"N/A"` when `token_coverage === "none"`, reporter renders `model` as `"N/A"` with footnote on `"none"` path, `generateReport` accepts `eval_model` as a parameter (orchestrator-computed, not derived by `metrics.mjs`), `generateReport` accepts external `totalWallClockMs`, `estimateCostUsd` for known and unknown and null model IDs, **`authoritative` flag**: `aggregate.authoritative === true` on `SUBAGENT_RUNTIME=claude`, `false` on `SUBAGENT_RUNTIME=copilot`; reporter emits ⚠ banner in MD/HTML and puts `"authoritative": false` as the first key of the `aggregate` object when `false`; no banner when `true`. (`dispatch_spread_ms` computation, serial warning, and smoke-test assertion are orchestrator-specific behaviors tested in `test/orchestratorParallelism.test.mjs` and the eval smoke test — not in `lib/eval-harness/tests/`.) **`P-COPY-SEMANTICS`** (required by "Critical: copy semantics" section): `allocIsolatedRunDir` copies fixture *contents* (not the directory itself) into `runDir` — a file at `fixture/context/foo.md` is accessible at `runDir/context/foo.md` (not at `runDir/input/context/foo.md`) after hydration; this test must pass before any adapter implementation proceeds. |

### Skill-specific changes (`skills/qa-plan-orchestrator/`)

| File / area | Change |
|---|---|
| `benchmarks/qa-plan-v2/adapter.mjs` | Rewrite the existing adapter to phase-matrix behavior with one harness stage per case, `case.fixture` pointing at phase `input/`, derived sibling `expected/`, and real phase execution. |
| `benchmarks/qa-plan-v2/cases.json` | Replace the current case set with 14 phase-parallel cases. |
| `benchmarks/qa-plan-v2/README.md` | Document the phase-matrix workflow and the shared-report output path. |
| `benchmarks/qa-plan-v2/lib/guardrails.mjs` | Add `coverage_match_top`, `coverage_match_sub`, and `no_defect_issues_in_context`. |
| `benchmarks/qa-plan-v2/perPhase/coverageMatch.mjs` | Pure comparison helper. |
| `benchmarks/qa-plan-v2/perPhase/*` | Keep phase evaluators for detailed evaluation payloads. |
| `scripts/generate-fixture.sh` | Signature: `generate-fixture.sh --source-run <path> <KEY>`. `--source-run <path>` is required; the script fails immediately with a usage error if absent. Reads artifacts from the already-completed canonical run at `<path>` — never re-invokes phase LLMs. Verifies preconditions at startup (Defect-free `jira_related_issues` artifact at `<path>`, golden plan at `~/Downloads/qa-plan-<key-lowercase>.md`) and fails loudly if not met. Uses the phase input file inclusion contract to populate each `phase<N>/input/` directory with exactly the artifacts present before that phase. Asserts no phase's own expected artifacts appear in its own `input/` before committing. Does **not** export or consume `EVAL_FIXTURE_MODE` itself. The `generated_at` timestamp in `fixture_manifest.json` is the only field that varies between runs of the same inputs; all other outputs are byte-for-byte identical given the same `--source-run` path and golden files. |
| `scripts/lib/evalPhaseRunner.mjs` | Benchmark entry point for phase execution. Invokes `runPhase.mjs` as a **Node.js child process** with `EVAL_USAGE_TRACKING=1` in the subprocess env. After the subprocess exits, reads all `*.json` files in `<runDir>/.agent_usage/`, sums the records, and writes `cost_report.json` in the updated format (top-level `coverage` + `note` + `calls` array). Sets `coverage: "none"` with an empty `calls: []` when `.agent_usage/` is absent or empty (Copilot path with spawn-bridge-only phases). Returns the aggregated `tokens`, first non-null `model`, and `cost_usd` (via `estimateCostUsd`). For `SUBAGENT_RUNTIME=copilot` these values become `result.json.tokens`; for `SUBAGENT_RUNTIME=claude` the orchestrator overwrites them from the Agent tool response. |
| `scripts/run-eval-orchestrator.mjs` | Eval orchestrator: validates all fixture paths from `cases.json` at startup and exits with a clear error before dispatching if any path is missing or empty. Pre-creates all 14 case output directories (`output/<runId>/<caseId>/`) synchronously before dispatching any subagent. Records `dispatchTime[caseId] = Date.now()` for each case before dispatch so timed-out cases can report accurate `caseElapsedMs`. After the `.map()` loop, computes `dispatch_spread_ms = max(dispatchTime) - min(dispatchTime)` and sets `dispatch_serial_warning = true` with a console warning if the spread meets or exceeds `PARALLEL_DISPATCH_THRESHOLD_MS` (`>=`). Dispatches all 14 cases in parallel via the spawn bridge with a per-case timeout guard, **awaits all subagents via `Promise.allSettled` before collecting results**. For `SUBAGENT_RUNTIME=claude`: patches `result.json.tokens` from Agent tool response for fulfilled cases only (skips rejected/timed-out cases) using `Promise.all` for parallel reads/writes. Writes timeout fallback `result.json` files (with `durationMs: null`, `tokens: null`, `cost_usd: null`) using `flag: 'wx'` (create-exclusive) so a late-arriving subagent cannot silently overwrite them. Measures `totalWallClockMs` immediately after `Promise.allSettled` settles (before patch loop and report write) and passes it to the shared reporter. Sets `aggregate.authoritative = (process.env.SUBAGENT_RUNTIME === 'claude')` before calling `generateReport`. |
| `.github/agents/qa-plan-eval-case-runner.agent.md` | Copilot agent definition for the per-case eval subagent. Required when `SUBAGENT_RUNTIME=copilot`. Each instance receives a single case definition and runs `adapter.runStage` via `runCase.mjs`. |
| `skills/qa-plan-orchestrator/package.json` | Rewire `eval` to `scripts/run-eval-orchestrator.mjs` and remove benchmark-local reporting scripts such as `eval:aggregate` and `eval:dashboard`. |

### `qa-plan-eval-case-runner.agent.md` specification

Required when `SUBAGENT_RUNTIME=copilot`. This agent receives a single case
definition and runs it through the shared harness, then writes `result.json`.

The agent file must include:

```markdown
---
model: claude-sonnet-4-6
---
```

The prompt passed to `runSubagent` by `run-eval-orchestrator.mjs` follows this
template (values substituted by the orchestrator at dispatch time):

```
You are running one phase-matrix eval case for the qa-plan-orchestrator benchmark.

Case:
- caseId:    {{caseId}}
- featureId: {{featureId}}
- phaseId:   {{phaseId}}
- runId:     {{runId}}
- fixture:   {{fixturePath}}

Steps:
1. Record the current timestamp as `caseStartMs = Date.now()`.
2. Import `benchmarks/qa-plan-v2/adapter.mjs`, `lib/eval-harness/runCase.mjs`,
   and `lib/eval-harness/allocIsolatedRunDir.mjs`. Call `allocIsolatedRunDir`
   **here in the subagent** to create and hydrate the isolated `runDir`:
   ```js
   const runDir = await allocIsolatedRunDir(caseDef.fixture)
   ```
   `runCase` does **not** call `allocIsolatedRunDir` internally — it expects
   `runDir` to already be hydrated by the caller. Then invoke the harness:
   ```js
   const result = await runCase(adapter, caseDef, { runDir, fixtureDir: caseDef.fixture, judgeMode: 'standard', env: process.env })
   ```
   (`evalPhaseRunner.mjs` sets `EVAL_USAGE_TRACKING=1` internally before
   spawning the phase subprocess — no additional env setup is needed here.)
3. Compute `caseElapsedMs = Date.now() - caseStartMs`.
4. Before writing, check whether `output/{{runId}}/{{caseId}}/result.json`
   already exists. If it does (written by the orchestrator's timeout handler),
   exit immediately without overwriting it — the timeout record is authoritative.
5. Write the full result (ok, durationMs, caseElapsedMs, tokens, cost_usd,
   model, evaluation, guardrails, judge, error) to
   `output/{{runId}}/{{caseId}}/result.json` using create-exclusive mode
   (`flag: 'wx'`). `caseElapsedMs` is not part of the `runCase` return value —
   the subagent must merge it in explicitly before writing. `caseId`, `featureId`,
   `phaseId`, and `error` are also not part of the `runCase` return value and must be added:
   ```js
   const payload = {
     ...result,
     caseId:     '{{caseId}}',
     featureId:  '{{featureId}}',
     phaseId:    '{{phaseId}}',   // top-level promotion of evaluation.phaseId
     caseElapsedMs,
     error:      null,   // null on normal completion; set by crash handler on error path
   }
   await fs.writeFile(resultPath, JSON.stringify(payload, null, 2), { flag: 'wx' })
   ```
   The step-4 existence check and the `wx` flag serve complementary roles:
   step 4 is the fast path that avoids a write attempt entirely; the `wx` flag
   is the TOCTOU defense for the narrow race where the orchestrator writes the
   timeout sentinel between step 4 and step 5. If `wx` throws `EEXIST`, handle
   it identically to step 4 — exit without overwriting (do not propagate the
   error as a crash).
   - `tokens` and `model` for `result.json` come from the `runCase` return
     value, which propagates them from `runStage`, which in turn reads them from
     the `evalPhaseRunner` return value (sidecar `.agent_usage/` records from the
     phase subprocess — direct SDK calls only on this path). On the Copilot path,
     these values are written as-is into `result.json`; the orchestrator does not
     overwrite them. On the Claude path, the orchestrator patches `tokens`, `model`,
     and `cost_usd` after `Promise.allSettled` using the Agent tool response.
6. Exit. Do not print a summary; the orchestrator reads result.json directly.

If runCase throws (or any error is thrown before or after step 1), catch the
error. Apply the same write-once guard: check whether result.json already exists
(timeout sentinel) and skip writing if so.
Otherwise write result.json with ok: false,
caseId: "{{caseId}}", featureId: "{{featureId}}", phaseId: "{{phaseId}}",
caseElapsedMs: (typeof caseStartMs !== 'undefined') ? Date.now() - caseStartMs : null,
tokens: null, cost_usd: null, durationMs: null, model: null, guardrails: [],
evaluation: { phaseId: "{{phaseId}}", validators: [], quantitative: null,
artifact_paths: [], notes: [<message>] }, judge: null, and error: <message>, then exit 0
so the orchestrator receives a complete record. The `caseElapsedMs: null` form
applies only to pre-startup crashes (before step 1 sets `caseStartMs`); all
post-step-1 crashes use the computed elapsed value.
Note: `durationMs: null` is written for ALL agent-level catches, including cases
where `evalPhaseRunner` already returned a valid `durationMs` before the throw
occurred (e.g., a guardrail implementation throws after `runStage` returned).
The "must propagate durationMs from evalPhaseRunner" guarantee in the adapter
fallback contract is scoped to the `runStage` level — it describes how
`runStage` constructs its return value, not what the crash handler does. The
crash handler cannot reliably recover the `runStage` return value after a
post-`runStage` throw, so `durationMs: null` is the correct sentinel in
`result.json` for all agent-level catches.
```

**Token override for `SUBAGENT_RUNTIME=claude`.** After `Promise.allSettled`
returns, the orchestrator patches each case's `result.json` with full-coverage
token data before calling `generateReport`. Because `Promise.allSettled(cases.map(...))` preserves input order, `agentSettled[i]` corresponds to `cases[i]` — the orchestrator must zip the two arrays by index to derive each `{ caseId, agentUsage }` pair; do not attempt to read `caseId` from the agent response itself:

```js
// orchestrator patch loop (runs after Promise.allSettled, before generateReport)
// Promise.allSettled preserves input order: settled[i] corresponds to cases[i].
// Only patch cases that fulfilled (not timed out). Timed-out cases have
// settled.status === 'rejected'; skip them here — the patch loop never touches
// a timeout case's result.json, so the timeout sentinel need not exist yet.
// The timeout sentinel result.json is written after this patch loop and before collectResults();
// see "Timeout guard" section.
// All 14 patches run in parallel (Promise.all) to avoid serial read/write latency.
//
// Spawn bridge response shape (SPAWN_BRIDGE=orchestrator / Claude Code Agent tool):
// dispatch(caseDef) resolves to the Agent tool usage object:
//   { tokens: { input, output, total, cache_read, cache_creation }, model: string | null }
// This is the value stored in settled.value for fulfilled cases.
// IMPORTANT: The Agent tool usage object is always present in settled.value for any
// fulfilled case — including crash cases where the subagent wrote ok:false into result.json.
// "Fulfilled" here means the outer Agent tool promise resolved (the subagent ran to
// completion, even if its business logic failed). The Agent tool always provides usage
// metadata regardless of the subagent's business logic outcome.
// On rejection (timeout path), settled.status === 'rejected' and settled.value is undefined.
await Promise.all(cases.map(async (caseDef, i) => {
  const settled  = agentSettled[i]          // from Promise.allSettled(agentPromises)
  if (settled.status !== 'fulfilled') return  // timeout: skip patch
  const agentUsage = settled.value            // Agent tool usage object: { tokens, model }
  const resultPath = path.join(outputDir, runId, caseDef.id, 'result.json')
  const result = JSON.parse(await fs.promises.readFile(resultPath, 'utf8'))
  result.tokens   = agentUsage.tokens          // full-coverage from Agent tool
  result.cost_usd = estimateCostUsd(agentUsage.tokens, agentUsage.model)
  result.model    = agentUsage.model ?? result.model
  await fs.promises.writeFile(resultPath, JSON.stringify(result, null, 2), 'utf8')
}))
```

The Agent tool captures all Claude API calls made during the subagent run,
including nested spawn-bridge agents, so this provides complete token visibility
for the Claude path. The patch loop runs **in parallel via `Promise.all`** —
all 14 `result.json` reads and writes happen concurrently — after
`Promise.allSettled` returns and before `generateReport` is called; no
`result.json` is read by `generateReport` until all patches are applied.
(Earlier drafts described this as "sequential"; the code example using
`Promise.all` is the authoritative contract.)

In Claude Code mode (`SUBAGENT_RUNTIME=claude`) the orchestrator dispatches via
the Agent tool with the same template rendered as the `prompt` parameter — no
`.agent.md` file is needed.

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

### Parallelism invariant test

- `test/orchestratorParallelism.test.mjs`
  - Read the source text of `scripts/run-eval-orchestrator.mjs` and assert that
    no `await` keyword appears inside the `.map()` callback body that dispatches
    cases. This is an AST-level or regex assertion over the source text, not a
    runtime test. Its purpose is to catch a future developer accidentally adding
    an `await` inside `.map()` — which would silently collapse all 14 cases to
    serial dispatch with no observable error.
  - Recommended implementation: use `@babel/parser` or the built-in `acorn`
    parser to walk the AST; locate the `cases.map(...)` call; assert that no
    `AwaitExpression` node exists within the callback's function body.
  - The test must also assert that the `dispatchTime[caseDef.id] = Date.now()`
    assignment is present **inside** the `.map()` callback body and is not wrapped
    in any `async` sub-expression. If `dispatchTime` recording were moved to an
    async context it would bypass the parallelism guarantee even if no `await`
    appeared directly in the callback.
  - **Helper scope extension.** The AST walk must not stop at the callback's
    direct function body — it must also walk the bodies of any helper functions
    called synchronously from inside the callback (e.g., a `dispatch(caseDef)`
    helper defined in the same file). If any such helper is declared `async` or
    contains an `AwaitExpression` at the top level of its own body (rather than
    inside a nested closure that is not immediately invoked), the test must fail.
    The check applies to functions defined in the same source file; imported
    helpers are documented as trusted and excluded from the scope of this test.
    Recommended implementation: collect all `FunctionDeclaration` and
    `VariableDeclarator` → `ArrowFunctionExpression` / `FunctionExpression` nodes
    by name in the file; for each call expression inside the `.map()` callback
    whose callee name resolves to one of those local declarations, check that the
    resolved function body contains no top-level `AwaitExpression`. Log which
    helper name triggered the failure so the error message is actionable.

### Unit (deterministic, no network)

- `benchmarks/qa-plan-v2/perPhase/test/coverageMatch.test.mjs`
  - alias table,
  - threshold math,
  - `label_map.json` override,
  - unmapped labels,
  - missing golden / generated artifacts.
- `benchmarks/qa-plan-v2/test/adapter.test.mjs`
  - phase fixture hydration,
  - `runStage` invokes `scripts/lib/evalPhaseRunner.mjs`,
  - expected artifact comparison,
  - `evaluation.phaseId` matches the case's logical phase ID,
  - the phase-matrix adapter invokes the real phase runner,
  - the adapter keeps one stable harness `stageId` while phase aggregation keys
    off `evaluation.phaseId`.
- `benchmarks/qa-plan-v2/lib/tests/defectFilter.test.mjs`
  - `EVAL_FIXTURE_MODE=1` strips `Defect`,
  - unset mode is a no-op.
- `benchmarks/qa-plan-v2/lib/tests/noDefectGuardrail.test.mjs`
  - passes on clean related-issues content,
  - fails on synthetic `Defect` lines.
- `lib/eval-harness/tests/` (covered in full by the Shared Library Changes table above)
  - `stage.evaluation` propagation,
  - stage `tokens` / `cost_usd` propagation,
  - `phase_breakdown` aggregation/reporting keyed by `evaluation.phaseId`,
  - whole-run duration/token/cost aggregation,
  - stage-performance rendering.

### Integration / smoke

- `npm run eval` (with `SUBAGENT_RUNTIME=claude` in Claude Code or `SUBAGENT_RUNTIME=copilot` in Copilot)
  - phase-matrix run,
  - all 14 cases dispatched in parallel as independent subagents via the spawn
    bridge,
  - orchestrator awaits all 14 subagents via `Promise.allSettled` with
    timeout guard before aggregating (no partial collection),
  - all phase cases pass,
  - shared JSON/MD/HTML report written with `phase_breakdown`,
  - **`phase_breakdown` contains exactly 7 keys** (`phase3`, `phase4a`,
    `phase4b`, `phase5a`, `phase5b`, `phase6`, `phase7`), each with
    `case_count >= 1` — an empty or partial breakdown indicates a missing link
    in the 3-part dependency chain and must be treated as a test failure,
  - **Token completeness by runtime:**
    - `SUBAGENT_RUNTIME=claude`: **all 14 cases** must have non-zero
      `tokens.total` in `result.json` — a zero on this path means the
      orchestrator is not reading Agent tool usage and is a wiring failure,
    - `SUBAGENT_RUNTIME=copilot`: given the audit table shows all phases are
      spawn-bridge-only, non-crash cases must have `tokens.total === 0` (structural
      zero from an empty `.agent_usage/` directory). Copilot-path agent-level crash
      cases write `tokens: null` rather than structural zero — skip the `.total === 0`
      check for any crash cases. `aggregate.token_coverage` must equal `"none"`. A
      non-zero value on a non-crash case on this path unexpectedly indicates a phase
      gained a direct SDK call and the audit table must be updated before the next eval run.
  - **`token_coverage: "none"` rendering (Copilot path):** the MD/HTML report
    must show `"N/A"` (not `0`) in all token and cost columns, and `"N/A"` in
    the `Model` column, with the required footnotes per the reporter spec. Assert
    the rendered MD does not contain a bare `0` in any token/cost table cell.
  - every stage result contains `durationMs`, `caseElapsedMs`, `tokens`,
    `cost_usd`, and `model` fields (all structurally zero/null on Copilot path,
    but fields must always be present),
  - `phase_breakdown` per-phase entries include `self_reported_case_count`,
    `timeout_derived_case_count`, `mean_self_reported_case_elapsed_ms` (non-null
    when at least one self-reported case with non-null `caseElapsedMs` exists), and `phase_execution_failure_count`,
  - `aggregate.eval_model` is present and non-null in the final report,
  - timed-out cases (if any) appear in `phase_breakdown` with `ok: false`
    rather than being silently absent,
  - **Standalone invocation guard:** running `node scripts/run-eval-orchestrator.mjs`
    directly with neither `SPAWN_BRIDGE=orchestrator` nor `SUBAGENT_RUNTIME=copilot`
    set must print the guard error and exit with a non-zero code before dispatching
    any subagent.
  - **Parallel dispatch assertion:** `aggregate.dispatch_spread_ms` must be less
    than `aggregate.parallel_dispatch_threshold_ms`. If the threshold is exceeded,
    `aggregate.dispatch_serial_warning` must be `true`, a warning line must appear
    in the console output, and the smoke test must fail with the message:
    `"dispatch_spread_ms=<N> meets or exceeds threshold <T>ms — cases dispatched serially or throttled"`.
    This enforces the parallelism guarantee as a regression signal rather than
    relying on observed runtime behavior.
- `bash skills/qa-plan-orchestrator/scripts/generate-fixture.sh --source-run <canonical-run-path> BCFR-3801` (bash smoke)
  - baseline + all seven per-phase fixtures and expected outputs generated,
  - `fixture_manifest.json` present in each phase directory,
  - `.agent_usage/` directory is **not** present in any generated
    `phase*/input/` or `phase*/expected/` directory (the artifact inclusion
    contract must exclude it from copying regardless of whether it exists in
    the canonical run dir; verify the generated fixture tree, not just the
    source run),
  - no fixture generation occurs during normal `npm run eval` runs.
- `npm run eval` (token instrumentation check, part of the eval smoke above)
  - `cost_report.json` present in each per-case `runDir` with `coverage: "none"`
    and `calls: []` on the Copilot path (phases 3–6 spawn-bridge-only; phase 7 makes no LLM calls),
  - `cost_report.json` has `coverage: "direct_sdk_only"` and non-empty `calls`
    on any future phase that gains a direct SDK call (regression guard).

### Regression signal

The final shared report must expose:

- case-level verdicts,
- stage-level duration, tokens, and cost,
- per-phase breakdown across all phase cases,
- one final aggregated benchmark result,
- guardrail pass/fail,
- phase-level quantitative metrics,
- observability-only leaf coverage scores when enabled.

## Risks & open questions

1. **Report schema churn**
   `stage.evaluation` and `phase_breakdown` touch shared harness contracts and
   must be versioned carefully in tests. Any change to the `result.json` shape
   or `phase_breakdown` fields must be accompanied by updated tests in both
   `lib/eval-harness/tests/` and the benchmark's own test suite.
2. **Phase fixture drift**
   If the canonical run changes (e.g. a phase output contract changes) but
   fixtures are not regenerated with the updated `--source-run`, phase-matrix
   eval silently measures against stale expected outputs. The staleness check
   (`npm run check:fixtures`) must remain strict and must be run in CI before
   accepting any fixture commit.
3. **Alias-table completeness**
   The default phase-6 label aliases in `DEFAULT_ALIASES` may need local
   per-ticket overrides as new coverage categories are introduced. Monitor
   `unmapped_reference_labels` in each phase-6 case's
   `result.json.evaluation.quantitative.unmapped_reference_labels` after each
   eval run and update `DEFAULT_ALIASES` or commit a `label_map.json`
   override when unmapped labels appear. (`phase_breakdown` does not carry
   `quantitative` data — check individual `result.json` files for phase-6
   cases to inspect per-case coverage ratios.)

## Success criteria

- `generate-fixture.sh` produces:
  - one baseline fixture pack per ticket,
  - seven per-phase fixtures per ticket,
  - expected outputs for every phase.
- `npm run eval` does **not** regenerate fixtures; it consumes committed
  fixtures only. Dispatches all 14 cases in parallel as independent subagents
  via the spawn bridge and writes the shared JSON/MD/HTML report for the
  phase-matrix run.
- Every stage result records `durationMs`, `caseElapsedMs`, `tokens`, `cost_usd`,
  and `model` (all structurally present in every `result.json`). Official
  benchmark runs must use `SUBAGENT_RUNTIME=claude`; on that path all 14 cases
  have non-zero `tokens.total` from the Agent tool response and
  `aggregate.authoritative === true`. The Copilot path (`SUBAGENT_RUNTIME=copilot`) sets `aggregate.authoritative = false`
  and `aggregate.token_coverage = "none"`; non-timed-out, non-crash cases on this
  path have `tokens.total = 0` (structural zero from an empty `.agent_usage/`
  directory); Copilot-path agent-level crash cases write `tokens: null`.
  Separately — on **both** paths — timed-out cases have `tokens: null` (the entire
  `tokens` object is null, not just `.total`; reading `.total` on a null object
  throws). The MD/HTML report must open with a ⚠ NON-AUTHORITATIVE banner on the
  Copilot path. Copilot-path
  reports must not be used to compare token or cost figures across runs. Any
  automated system ingesting benchmark reports must gate on
  `aggregate.authoritative === true` before using token/cost data.
- Every phase case records `evaluation.phaseId` populated from the case's
  logical phase ID, even when the phase execution fails (`runEvalPhase ok:
  false`). Failed and timed-out phase cases appear in `phase_breakdown` with
  `ok: false` and an empty validators list, not silently absent.
- `aggregate.eval_model` is present in every report and matches the model used
  by the eval case subagents.
- `coverage_match_top` and `coverage_match_sub` hard-gate through guardrails.
- The shared JSON/MD/HTML report includes `phase_breakdown` with exactly 7 keys
  (`phase3`, `phase4a`, `phase4b`, `phase5a`, `phase5b`, `phase6`, `phase7`),
  each with duration (`total_duration_ms`, `mean_duration_ms`), case elapsed
  (`total_case_elapsed_ms`, `mean_case_elapsed_ms`), token, cost, `models`,
  `token_coverage`, `validator_pass_rate` per evaluator validator name, and
  `guardrail_pass_rate` per guardrail id.
- `npm run eval` awaits all 14 subagents via `Promise.allSettled` (with per-case timeout guard) before aggregating. `totalWallClockMs` is measured before `generateReport` is called.
- Parallelism applies only to phase-matrix cases; production runs and fixture
  generation baselines remain sequential.
- `skills/qa-plan-orchestrator/package.json` is the script surface that changes.
- Production `bash skills/qa-plan-orchestrator/scripts/run.sh <KEY>` still includes `Defect` issues when
  `EVAL_FIXTURE_MODE` is unset.

## GSTACK REVIEW REPORT

**Outcome:** Approved for implementation with the decisions below treated as authoritative over stale spec text.

### Locked decisions

- **Scope:** migration-first implementation, not a broader eval-harness redesign.
- **Goldens:** committed inside the repo, not under `~/Downloads`.
- **Fixture provenance:** every canonical snapshot run must record provenance in `run.json`.
- **Runtime authority:** `SUBAGENT_RUNTIME=claude` is benchmark-authoritative; `SUBAGENT_RUNTIME=copilot` is smoke-only.
- **Model metadata:** Copilot-path `eval_model` is configured-only metadata, not observed authority evidence.
- **Fixture helpers:** reuse and extend `skills/qa-plan-orchestrator/scripts/lib/evalFixtures.mjs` instead of rebuilding snapshot logic in bash.
- **Case matrix:** use one canonical phase-list helper to drive the 14 reviewed cases.
- **Parallelism:** keep it narrow and specific to the eval phase-matrix orchestrator.
- **Removed metric:** `timeout_derived_case_count` stays deleted.
- **CI gate:** add a concrete `npm run check:fixtures` enforcement point.
- **Testing:** include subprocess/integration coverage for repo-local goldens, canonical provenance, and runtime authority split.

### Implementation implications

- Preserve the existing shared eval-harness contracts unless the reviewed migration requires an additive extension.
- Keep `expected_verdict` in the established snake_case schema used by the current harness.
- Do not change production phase execution behavior just to satisfy eval-fixture generation; benchmark-only filtering must stay gated.
- Reports must clearly mark non-authoritative smoke runs so token and cost data are not misread as benchmark-comparable.
