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
