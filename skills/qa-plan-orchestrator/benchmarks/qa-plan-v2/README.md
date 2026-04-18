# qa-plan-orchestrator Eval Mode

Automated regression safety net for the qa-plan-orchestrator. Catches prompt quality
regressions and orchestrator wiring bugs in under 10 minutes using pre-fetched evidence
fixtures + live LLM agents.

## Quick Start

```sh
cd skills/qa-plan-orchestrator

# Unit tests (< 5s, deterministic, no API keys needed)
npm test

# Full eval — live LLM against frozen evidence fixtures (< 10 min, requires API keys)
npm run eval

# Single case
npm run eval -- --case BCIN-7289

# Validate fixtures only — no LLM, no API keys (for CI smoke tests or fast iteration)
npm run eval -- --dry-run

# Skip generator_code_hash staleness check (use after intentional code changes)
npm run eval -- --allow-stale

# Manual single-phase re-run after tweaking a prompt
EVAL_FIXTURES_DIR=benchmarks/qa-plan-v2/fixtures/BCIN-7289 \
  node scripts/lib/runPhase.mjs phase5a BCIN-7289 /tmp/eval-run --dry-run
```

## Two-Tier Testing

| Tier | Command | Time | When to run |
|------|---------|------|-------------|
| Unit tests | `npm test` | < 5s | Every code change |
| Eval | `npm run eval` | < 10 min | Before merging, after prompt changes |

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

3. Add the case to `cases.json`:
   ```json
   { "feature_id": "YOUR-TICKET-KEY", "knowledge_pack_key": "your-pack-key" }
   ```

4. Validate the fixture:
   ```sh
   npm run eval -- --case YOUR-TICKET-KEY --dry-run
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

### Full eval (interactive)

The full eval requires an AI orchestrator because phases 4a, 4b, 5a, 5b, and 6 dispatch
agents via `SPAWN_MANIFEST` lines on stdout. The harness pauses, waits for the agent
to write its `output_file`, then resumes. Running as a headless background bash task
will deadlock at the first spawn phase.

From inside Claude Code:

    /qa-plan-orchestrator BCIN-7289

Or directly invoking the harness (Claude Code or Copilot must be attached to stdout):

    npm run eval -- --case BCIN-7289

Expected stdout pattern during spawn phases:

    SPAWN_MANIFEST: /tmp/.../phase4a_manifest.json
    [eval] phase4a: agent dispatched — waiting for output (up to 1800s)…

The orchestrator reads the `SPAWN_MANIFEST` line, executes the phase4a agent, writes
the declared `output_file`, and the harness resumes.

### Validator regression test (headless)

For validator-only regression tests against a saved run-dir, use `--validators-only`:

    npm run eval -- --validators-only --run-dir path/to/runs/BCIN-7289

Runs all final-plan validators against `drafts/qa_plan_phase6_r<N>.md` without
dispatching any agent. Exits 0 on pass, non-zero on any validator failure.

The `--run-dir` argument must point to a directory containing:
- `drafts/qa_plan_phase6_r<N>.md` (highest-numbered round is used)
- `task.json` (for `feature_classification`)
- `context/coverage_ledger_<feature-id>.json` (optional; skipped if absent)

To run against the committed BCIN-7289 reference fixture:

    npm run eval -- --validators-only --run-dir benchmarks/qa-plan-v2/fixtures/BCIN-7289/expected

## Known Calibration Limits

Regression fixtures currently cover one case (BCIN-7289, user_facing). Expanding to ≥2
diverse fixtures is tracked in TODOS.md; until that lands, validator-only pass on BCIN-7289
is necessary but not sufficient — run the full interactive eval on any new ticket shape
before trusting the regression.

## Per-phase observability (additive layer)

The end-to-end validators above are the merge gate. On top of them, every full
`npm run eval` run also produces per-phase observability under
`<runDir>/eval/<phase>.json`:

```
runDir/
├── eval/
│   ├── phase3.json     ← coverage_ledger validators + counts + duration_ms
│   ├── phase4a.json    ← subcategory draft checks
│   ├── phase4b.json    ← top-category taxonomy checks
│   ├── phase5a.json    ← review verdict + actionability proxy
│   ├── phase5b.json    ← checkpoint coverage + verdict
│   ├── phase6.json     ← final-output validators wrapped per-phase
│   └── phase7.json     ← finalization records + summary checks
```

Per-phase failures are observability-first — they do not abort the eval run. Use
them to bisect prompt regressions: a sudden phase 4a `banned_phrase_hits > 0`
or phase 5b `missing_checkpoints` array tells you exactly which prompt drifted.

### Aggregate + dashboard

After `npm run eval`, capture the JSON report and turn it into a static
dashboard:

```sh
npm run eval -- --case BCIN-7289 > /tmp/eval-report.json
npm run eval:aggregate -- --report /tmp/eval-report.json --out /tmp/benchmark.json
npm run eval:dashboard  -- --benchmark /tmp/benchmark.json --out /tmp/dashboard.html
open /tmp/dashboard.html
```

The dashboard shows a pass-rate heatmap (rows = phases, cols = cases),
per-phase timing bars, click-through to validator detail, and quantitative
counts. Self-contained HTML — no server, no external assets.

### Token / cost side-car (best-effort)

The current spawn bridges (`orchestrator`, `claude`, `codex`, `stub`) do not
surface per-call token counts to the eval harness, so `tokens` is `null` on
every run today. The reader contract is already in place so a future bridge
can light it up without touching the evaluators: drop a file at
`<runDir>/eval/spawn_meta_<phase>.json` with the shape

```json
{
  "tokens": { "input": 1500, "output": 820, "total": 2320 },
  "model": "claude-sonnet-4-6",
  "finish_reason": "stop_sequence"
}
```

and the per-phase evaluator will merge `tokens` into `eval/<phase>.json` and
copy `spawn_meta` alongside it. Absent file → `tokens: null`; malformed JSON →
`tokens: null`. Best-effort, never blocks.

### Optional LLM grader

Subjective dimensions (scenario concreteness, review-note actionability) are
graded by an LLM subagent. Disabled by default. Enable per-run:

```sh
ENABLE_LLM_GRADER=true npm run eval -- --case BCIN-7289       # manifest mode (default)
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
