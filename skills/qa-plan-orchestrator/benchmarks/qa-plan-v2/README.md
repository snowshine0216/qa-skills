# qa-plan-orchestrator Eval Mode

Automated regression safety net for the qa-plan-orchestrator. Catches prompt quality
regressions and orchestrator wiring bugs in under 10 minutes using pre-fetched evidence
fixtures + live LLM agents.

## Quick Start

```sh
cd skills/qa-plan-orchestrator

# Unit tests (< 5s, deterministic, no API keys needed)
npm test

# Fixture freshness gate — deterministic CI check
npm run check:fixtures

# Full eval wrapper — authoritative when SUBAGENT_RUNTIME=claude
SUBAGENT_RUNTIME=claude npm run eval

# Single committed legacy case (current repo fallback path)
SUBAGENT_RUNTIME=claude npm run eval -- --case BCIN-7289

# Legacy-only validation path still works through the same wrapper
npm run eval -- --validators-only --run-dir benchmarks/qa-plan-v2/fixtures/BCIN-7289/expected

# Manual single-phase re-run after tweaking a prompt
EVAL_FIXTURES_DIR=benchmarks/qa-plan-v2/fixtures/BCIN-7289 \
  node scripts/lib/runPhase.mjs phase5a BCIN-7289 /tmp/eval-run --dry-run
```

## Two-Tier Testing

| Tier | Command | Time | When to run |
|------|---------|------|-------------|
| Unit tests | `npm test` | < 5s | Every code change |
| Fixture freshness | `npm run check:fixtures` | < 5s | Before merge, in CI |
| Eval | `SUBAGENT_RUNTIME=claude npm run eval` | < 10 min | Before merging, after prompt changes |

## How It Works

When `EVAL_FIXTURES_DIR` is set:
- **Phases 0-2** copy pre-fetched artifacts from the fixture directory instead of hitting real APIs
- **Phases 3-7** run completely unmodified with live LLM agents against frozen evidence
- Phase 7 always runs with `--dry-run` to suppress Feishu/Teams notifications and wiki injection

This means:
- Evidence gathering APIs (Jira, Confluence, GitHub) are never called during eval
- Prompt quality regressions are caught because LLM calls remain live
- Wiring regressions are caught because all phases still run end-to-end

## Adding a New Golden Case

1. Run the orchestrator against the real ticket (Claude Code orchestrates phase 1+):
   ```sh
   bash scripts/run.sh YOUR-TICKET-KEY
   ```

2. Once phases 0-2 are complete, snapshot the run into a fixture:
   ```sh
   bash scripts/generate-fixture.sh YOUR-TICKET-KEY
   ```

3. Add the baseline ticket to `benchmarks/qa-plan-v2/lib/phaseMatrix.mjs`.
   The canonical seven phase cases are generated from that matrix.

4. Validate the fixture:
   ```sh
   npm run check:fixtures
   ```

5. Commit the fixture directory to the repo. This drops TTHW from 20-40 min to ~10 min
   for anyone who clones the repo.

## Fixture Structure

```
benchmarks/qa-plan-v2/fixtures/<ISSUE_KEY>/
  ├── context/                    # frozen Phase 0-2 artifacts
  │   ├── jira_issue_*.md
  │   ├── coverage_ledger_*.md    # (if generated before snapshot)
  │   ├── artifact_lookup_*.md
  │   └── wiki_knowledge_*.md
  ├── task.json                   # frozen workflow state (current_phase: phase_2_artifact_index)
  ├── run.json                    # frozen run metadata
  └── evidence_manifest.json      # file list + SHA256 checksums + generator_code_hash
```

## Staleness Detection

`evidence_manifest.json` includes a `generator_code_hash` — a SHA256 of the phase 0-2
source files at fixture generation time. If you modify `runPhase.mjs`, `runtimeEnv.mjs`,
`wikiHelpers.mjs`, etc., the eval will fail with a staleness error. Re-run
`generate-fixture.sh` to refresh the fixture, or pass `--allow-stale` to bypass.

## Threshold Calibration

Currently uses a naive threshold: all final-output validators must pass. Run eval 5-10x
against the same fixture to measure LLM variance, then refine to quantile-based thresholds
stored in `thresholds.json`.

Final-output validators applied to `qa_plan_final.md`:
- `validateXMindMarkHierarchy` — XMind mark hierarchy structure
- `validateExecutableSteps` — All steps are concrete and executable
- `validateFinalLayering` — Layer structure is complete and correct
- `validateE2EMinimum` — Minimum E2E test coverage present

## Running the eval

### Orchestrated eval

`npm run eval` now routes through `scripts/run-eval-orchestrator.mjs`. The package
script sets `SPAWN_BRIDGE=orchestrator`.

Current behavior is intentionally compatibility-first:

1. **Phase-matrix path** — when the canonical phase-pack fixtures exist, the wrapper
   fans out the 14-case phase matrix and writes one report bundle under
   `output/eval-harness/qa-plan-orchestrator/<runId>/`.
2. **Legacy fallback path** — when those phase-pack fixtures are absent in the
   worktree, the wrapper prints a warning and relays to
   `benchmarks/qa-plan-v2/run-eval.mjs --cases benchmarks/qa-plan-v2/legacy-cases.json`
   so `npm run eval` remains runnable with the committed whole-feature fixtures.
3. **Legacy-only options** — `--validators-only`, `--run-dir`, `--dry-run`, and
   `--allow-stale` are forwarded directly to the legacy runner.

Use Claude for authoritative runs:

```sh
SUBAGENT_RUNTIME=claude npm run eval
SUBAGENT_RUNTIME=claude npm run eval -- --case BCIN-7289
```

Leave `SUBAGENT_RUNTIME` unset (or set it to `copilot`) for smoke-only runs. Those
reports intentionally carry `aggregate.authoritative=false` and
`aggregate.eval_model_source=configured-only`.

When the canonical phase packs are present, phase-case IDs such as
`BCFR-3801-phase3` become available on the phase-matrix path.

The phase-matrix path writes:

```text
output/eval-harness/qa-plan-orchestrator/<runId>/
├── eval_report.json
├── eval_report.md
├── eval_report.html
└── <caseId>/
    └── result.json
```

## Known Calibration Limits

Regression fixtures cover two canonical tickets — BCFR-3801 (`non_user_facing`) and
BCIN-976 (`user_facing`) — across 7 phases each (14 cases total). BCIN-7289 remains
available as a legacy whole-feature fixture via `legacy-cases.json`.

Validator-only pass across both canonical tickets is a strong regression signal, but
threshold calibration (scenario minimums, journey-type vocabulary, rewrite-claim
heuristics) benefits from additional diverse tickets. Adding a third or fourth fixture
via `bash scripts/generate-fixture.sh <KEY>` is tracked in TODOS.md.

## Per-case observability

On the phase-matrix path, the merge gate lives in `eval_report.{json,md,html}`.
Each dispatched case also keeps its own `result.json`, so you can inspect a single
feature/phase pair without re-running the whole matrix:

```text
output/eval-harness/qa-plan-orchestrator/<runId>/<caseId>/result.json
```

Each `result.json` records the shared-harness payload for that case: `ok`,
`durationMs`, `caseElapsedMs`, `tokens`, `cost_usd`, `model`, `evaluation`,
`guardrails`, `judge`, and `error`.

### Report bundle

On the phase-matrix path, `npm run eval` already writes the aggregate JSON,
Markdown, and HTML outputs. Open the emitted `eval_report.html` directly; there is
no separate post-processing step.

### Authority + model metadata

The aggregate report now tells you whether the run is authoritative:

- `SUBAGENT_RUNTIME=claude` → `aggregate.authoritative=true`
- `SUBAGENT_RUNTIME=copilot` → `aggregate.authoritative=false`

On the Copilot path, `aggregate.eval_model_source=configured-only` comes from
`.github/agents/qa-plan-eval-case-runner.agent.md`.

### Optional LLM grader

Subjective dimensions (scenario concreteness, review-note actionability) are
graded by an LLM subagent. Disabled by default. Enable per-run:

```sh
ENABLE_LLM_GRADER=true npm run eval -- --case BCIN-7289
ENABLE_LLM_GRADER=true LLM_GRADER_BRIDGE=stub npm run eval ...  # write prompts only, no LLM call
```

In `manifest` mode the grader emits a `SPAWN_MANIFEST: <path>` line for the
outer orchestrator (Claude Code / Copilot) to dispatch — the grade JSON is
written back to `runDir/eval/grader_<phase>_result.json` and merged into the
phase eval. In `stub` mode the grader writes the rendered prompt under
`runDir/eval/grader_<phase>_prompt.txt` for inspection but performs no LLM
call (useful for headless CI / debugging).

### Adding a new phase evaluator

Drop a module at `perPhase/<phase>.mjs` that exports
`async evaluate({ runDir, featureId, task, run })` returning
`{ phase, missing, quantitative, validators, artifact_paths, notes }`.
Register it in `perPhase/index.mjs`. Tests live in
`perPhase/test/<phase>.test.mjs` — point them at
`fixtures/BCIN-7289/` (committed) and synthetic temp dirs for edge cases.

See `PLAN_PER_PHASE_EVAL.md` for the full architecture rationale.

## Per-phase retry loop (phase4a–phase6)

By default, phase4a/4b/5a/5b/6 each run up to **3 rounds** in the eval
harness. On post-validation failure the harness writes a bounded feedback
artifact to `<runDir>/context/<phase>_round_feedback.md` and re-invokes the
phase subprocess; the next round's prompt begins with
`PRIOR ROUND FEEDBACK — FIX THESE FIRST`. On success the feedback file is
deleted.

When a phase exhausts all rounds, the harness writes a deterministic
report to `<runDir>/eval/failure_report_<phase>.md` listing (a) which
validators failed in each round and (b) how to enhance the prompt or
harness to prevent the same failure — sourced from
`lib/enhancementHints.mjs`. The full report is also echoed to stderr
under a `===== <PHASE> FAILURE REPORT =====` banner.

#### Dashboard anchor paths

`dashboard.mjs --out <path>` now writes anchor `href`s relative to the
dashboard HTML location. If you import `renderDashboard(benchmark)`
directly and render the HTML from memory, pass
`renderDashboard(benchmark, { dashboardDir: '<directory>' })` so the
failure-report links resolve from the served location.

**Env vars**

- `MAX_PHASE_ROUNDS` — override the cap (integer, clamped to `[1, 5]`).
  `MAX_PHASE_ROUNDS=1` restores pre-#113 one-shot behaviour. Default: `3`.

**Regression visibility**

`aggregate.mjs` computes three new headlines so retries cannot silently
hide prompt drift:

- `round_headlines.round1_pass_rate` — fraction of (case × retry-phase)
  where round 1 passed. Drop below baseline = investigate prompts.
- `round_headlines.retry_rescue_count` — how often retries rescued a
  round-1 miss. Non-zero = prompt is working but flaky.
- `round_headlines.exhausted_count` — how often all rounds failed.
  Non-zero = blocker that the failure report can triage.

Dashboard heatmap reflects these: **green** (round1 pass), **amber**
(rescue on round 2+), **red** (exhausted — cell links to the failure
report).

**Scope**

Retries are deliberately **not** applied to phase3 (cheap ledger build)
or phase7 (dry-run summariser); those stay one-shot.
