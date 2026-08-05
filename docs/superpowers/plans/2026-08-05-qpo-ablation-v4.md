# QA Plan Orchestrator Ablation v4 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:executing-plans` to implement this plan inline. Use TDD and keep the dynamic arm below five planner subagent dispatches.

**Goal:** Run a three-arm BCIN-8194 ablation that holds Jira, Confluence, GitHub/PR, Figma, wiki, and cross-functional evidence constant and makes every workflow decision inspectable in the run-trace dashboard.

**Architecture:** Add a self-contained `ablation-v4` benchmark beside the existing QA-plan benchmarks. It freezes one evidence pack from an existing fully traced BCIN-8194 run, emits arm-specific prompts and manifests, enforces a four-call budget for the adaptive arm, scores outputs against a digest-bound human-adjudicated obligation set, and writes ordinary run-trace records plus experiment metadata understood by the dashboard.

**Tech Stack:** Node.js ESM, JSON/JSONL, SHA-256 digests, Vitest, the existing run-trace reducers and browser-native dashboard.

## Global Constraints

- Experiment id is `qpo-ablation-v4`; feature id is `BCIN-8194`.
- The only arms are `control`, `template-only`, and `dynamic-lt5`.
- Source retrieval happens once outside the arms. Every arm must reference the same source snapshot digest.
- The frozen source families are exactly `jira`, `confluence`, `github`, `figma`, `wiki`, and `xf`.
- The dynamic arm may dispatch at most four planner agents; deterministic orchestration and validators do not consume the budget.
- The control arm preserves the current QA-plan-orchestrator planning workflow. The budget does not apply to the control.
- The committed BCIN-8194 corpus remains `candidate / unscored` until a human adjudicates every golden obligation.
- Generated run artifacts live under `output/qa-plan-orchestrator-ablation-v4/` and are not committed.
- Never mutate the archived source run.
- Use TDD: each behavioral implementation begins with a failing focused test.

## Context

- `skills/qa-plan-orchestrator/templates/qa-plan-template.md` is the canonical direct-generation template.
- `skills/qa-plan-orchestrator/scripts/lib/workflowState/phasePipeline.mjs` defines the fixed fourteen-stage control pipeline; there is no general dynamic workflow mode today.
- `skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/candidates/BCIN-8194/case.json` marks the existing corpus entry `candidate`, with approval basis `awaiting-human-leaf-adjudication`.
- `lib/run-trace/events.mjs` already provides append-only `stage`, `step`, `io`, `llm`, `invocation`, and `gate` record builders.
- `lib/run-trace/report.mjs` projects selected `run.json` provenance into `run_report.json`; the dashboard then normalizes it in `lib/run-trace/dashboard/viewModel.mjs`.
- The live dashboard is served at `http://127.0.0.1:4317/`.
- The immutable source run is `/Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator/BCIN-8194/runs/20260804T150842Z-d00df121`.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Intake placement | One shared frozen snapshot outside all arms | Let every arm retrieve independently | Medium; independent retrieval makes phase ablation uninterpretable |
| Control source | Import the archived current-QPO result and measured trace as the first v4 control | Spend a new full control run immediately | Low; the harness can later register a fresh control against the same digest |
| Dynamic routing | Deterministic gate-driven DAG with two mandatory and two conditional agents | Add a fifth LLM coordinator | Low; deterministic routing is cheaper and keeps the budget auditable |
| Golden unit | Human-approved source obligations | One preferred final plan | Medium; plan-text goldens penalize valid structural variation |
| Dashboard storage | `run.json.experiment` plus ordinary trace rows | A separate experiment-only UI/data service | Medium; shared run trace keeps errors and costs in one viewer |
| Scoring | Recall, source traceability, deterministic quality, and efficiency | One LLM preference score | Low; weights are configuration data |

## Assumptions and open questions

- The fewer-than-five subagent limit applies only to `dynamic-lt5`.
- The archived control is acceptable for the first smoke comparison; a repeated fresh control can be added after the harness proves trustworthy.
- BCIN-8194 candidate obligations may seed adjudication, but cannot contribute to the numeric score until approved.
- No open question blocks implementation; the operator explicitly approved continuous execution.

## Out of scope

- Removing production QA-plan-orchestrator phases based on one pilot.
- Promoting BCIN-8194 into the governed golden corpus without human leaf adjudication.
- Changing source retrieval behavior or production planner prompts.
- Giving the dynamic arm more than four agent calls.
- Publishing, merging, or deleting branches without a separate request.

## File structure

- Create `skills/qa-plan-orchestrator/benchmarks/ablation-v4/README.md`: operator contract and commands.
- Create `skills/qa-plan-orchestrator/benchmarks/ablation-v4/config.json`: fixed experiment, arms, weights, and source-family requirements.
- Create `skills/qa-plan-orchestrator/benchmarks/ablation-v4/lib/contracts.mjs`: pure validation and normalization.
- Create `skills/qa-plan-orchestrator/benchmarks/ablation-v4/lib/sourceSnapshot.mjs`: frozen evidence inventory and digest construction.
- Create `skills/qa-plan-orchestrator/benchmarks/ablation-v4/lib/dynamicWorkflow.mjs`: pure adaptive next-action selection and budget enforcement.
- Create `skills/qa-plan-orchestrator/benchmarks/ablation-v4/lib/prompts.mjs`: template-only and dynamic prompts.
- Create `skills/qa-plan-orchestrator/benchmarks/ablation-v4/lib/scoring.mjs`: pure score computation and no-score candidate behavior.
- Create `skills/qa-plan-orchestrator/benchmarks/ablation-v4/run.mjs`: prepare, advance, register, score, and report CLI.
- Create `skills/qa-plan-orchestrator/benchmarks/ablation-v4/test/*.test.mjs`: focused behavioral tests.
- Modify `lib/run-trace/report.mjs`: carry validated experiment metadata from `run.json`.
- Modify `lib/run-trace/dashboard/viewModel.mjs`: expose experiment metadata without inventing defaults.
- Modify `tools/run-dashboard/static/views/run-record-card.mjs`: render experiment, arm, trial, source digest, workflow, and budget usage.
- Modify the corresponding run-trace and dashboard tests.

## Steps

### Task 1 — Freeze and validate the six-family source pack

- [x] Write failing tests that reject a missing source family, a changed file digest, duplicate relative paths, and traversal-shaped paths.
- [x] Implement `buildSourceSnapshot({ sourceRunDir, outputDir, featureId })` returning `{ schema_version, feature_id, source_run_id, families, files, sha256 }`.
- [x] Copy only the configured source artifacts into the experiment output, preserving relative paths and byte digests.
- [x] Include all Figma PNGs and the Figma manifest; do not flatten filenames.
- [x] Write `source_snapshot.json` last as the commit marker.
- [x] Run `npx vitest run skills/qa-plan-orchestrator/benchmarks/ablation-v4/test/sourceSnapshot.test.mjs` and require exit 0.

### Task 2 — Define arms and enforce the dynamic budget

- [x] Write failing tests for the exact three arms, common source digest, two mandatory dynamic actions, two conditional actions, and refusal of a fifth dispatch.
- [x] Implement `nextDynamicAction(state)` as a pure function returning `analyze`, `draft`, `review`, `refactor`, or `complete`.
- [x] Route `review` only when deterministic validation reports gaps; route `refactor` only when review reports blocking findings.
- [x] Persist every route decision with `selected`, `reason`, `calls_used`, and `calls_remaining`.
- [x] Generate one template-only prompt using the canonical template and frozen evidence index.
- [x] Generate dynamic prompts whose inputs are explicit artifact paths rather than copied prose summaries.
- [x] Run `npx vitest run skills/qa-plan-orchestrator/benchmarks/ablation-v4/test/dynamicWorkflow.test.mjs skills/qa-plan-orchestrator/benchmarks/ablation-v4/test/prompts.test.mjs` and require exit 0.

### Task 3 — Add scoring without falsely promoting the candidate golden

- [x] Write failing tests proving candidate obligations produce `score_status: unscored`, while an approved adjudication produces weighted component and total scores.
- [x] Implement coverage matching from explicit obligation ids/source references embedded in generated plans and reviewer sidecars.
- [x] Compute weighted metrics: obligation recall 0.50, evidence faithfulness 0.20, deterministic quality 0.20, efficiency 0.10.
- [x] Add hard gates for a missing required source family and any missed required P0/P1 obligation.
- [x] Write `ablation_score.json` and a concise `ablation_report.md` with per-arm deltas from control.
- [x] Run `npx vitest run skills/qa-plan-orchestrator/benchmarks/ablation-v4/test/scoring.test.mjs` and require exit 0.

### Task 4 — Instrument every process and expose experiment identity

- [x] Write failing report/view-model/UI tests for `experiment_id`, `arm_id`, `trial_id`, `source_snapshot_sha256`, `workflow_id`, `subagent_budget`, and `subagent_calls_used`.
- [x] Add `run.json.experiment` to the existing provenance projection without changing historical runs.
- [x] Emit ordinary stage/step/gate/io/llm records for preparation, dispatch decisions, validators, scoring, and errors.
- [x] Render an experiment block in the existing run record card; omit it for non-experiment runs.
- [x] Run the focused trace/dashboard tests and require exit 0.

### Task 5 — Execute the BCIN-8194 v4 smoke experiment

- [x] Run `node skills/qa-plan-orchestrator/benchmarks/ablation-v4/run.mjs prepare --source-run-dir /Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator/BCIN-8194/runs/20260804T150842Z-d00df121`.
- [x] Register the archived `qa_plan_final.md` and trace/cost report as the `control` smoke trial.
- [x] Dispatch one template-only planner and save its plan in the emitted output path.
- [x] Advance `dynamic-lt5` through analyze and draft, then only through review/refactor when the deterministic gate selects them.
- [x] Run the common deterministic validators and write the candidate/unscored report.
- [x] Confirm every arm has the same source snapshot digest and dynamic `subagent_calls_used <= 4`.
- [x] Restart or refresh the local dashboard and verify the three trial run records are visible at `http://127.0.0.1:4317/`.

## Verification

### Automated checks (blocking)

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Ablation unit and integration tests | `npx vitest run skills/qa-plan-orchestrator/benchmarks/ablation-v4/test` | Exit 0; all tests pass |
| A2 | Run-trace projection | `npx vitest run lib/run-trace/tests/report.test.mjs lib/run-trace/tests/dashboardViewModel.test.mjs` | Exit 0 |
| A3 | Dashboard experiment rendering | `npx vitest run tools/run-dashboard/tests/runRecordCard.test.mjs tools/run-dashboard/tests/server.test.mjs` | Exit 0 |
| A4 | Architecture ratchets | `npm run ratchet:trace && npm run ratchet:qpo` | Exit 0; no regression |
| A5 | Smoke report invariants | `node skills/qa-plan-orchestrator/benchmarks/ablation-v4/run.mjs verify --experiment qpo-ablation-v4` | Exit 0; three arms, one digest, dynamic calls <= 4 |
| A6 | Live dashboard | `curl -fsS http://127.0.0.1:4317/` | HTTP 200 |

### Eyeball checks (human, evidence pre-captured)

| # | What to look at | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Three-arm experiment identity | Open the three BCIN-8194 v4 run details at `http://127.0.0.1:4317/` | Each page shows experiment, arm, trial, identical source digest, workflow id, and truthful budget usage | `output/playwright/qpo-ablation-v4/pilot-three-arms.png` |
| E2 | Dynamic decisions | Expand dynamic workflow steps | Analyze/draft are selected; review/refactor show selected or skipped with a concrete validator reason; no fifth call exists | `output/playwright/qpo-ablation-v4/pilot-dynamic.png` |
| E3 | Candidate scoring disclosure | Open `experiment_comparison.md` from the dashboard artifact list | Report says unscored and does not claim a winning arm before adjudication | `output/playwright/qpo-ablation-v4/pilot-unscored.png` |

## Execution result — `pilot-1`

- Final trial: `pilot-1`; all three arms use source snapshot `494820dc299a3c01c3e8eb83c2763b0c89fc02c98fb65b392d1132f45ebe00d0`.
- Control: imported full current-QPO history, 14 reserved phases, 20 LLM calls, 604 trace rows, and passing live-dashboard completeness after relocating copied artifact paths.
- Template-only: one planner call; the final pilot trace records one deterministic title-contract failure because the generated title omitted `BCIN-8194`.
- Dynamic: two of four permitted calls (`analyze`, `draft`); analysis emitted `RISK-001` through `RISK-014`, the draft retained all 14, so conditional review/refactor were truthfully skipped.
- All three scores remain `unscored`; aggregate winner is `not determined`. No production phase is declared obsolete from this pilot.
- Dashboard verification: `http://127.0.0.1:4317/`; desktop and mobile evidence is under `output/playwright/qpo-ablation-v4/`.

## Information required before a scored conclusion

1. Human-adjudicate every BCIN-8194 candidate obligation: include/exclude, P0–P3 priority, source family, and accepted meaning. In particular, candidate `O-010` currently describes the orchestrator's Phase 6 quality-delta validator rather than BCIN-8194 product behavior and should be explicitly reviewed for exclusion.
2. Produce one approved golden JSON shared by all arms and one human coverage-mapping sidecar per arm. Each covered verdict must cite a scenario or traceability reference; the harness binds all files by SHA-256.
3. Decide whether the archived control is sufficient for the decision. A phase-removal decision should preferably include fresh repeated control runs under the same model/runtime policy because the archived control has different workflow timing and only partial model declarations.
4. Choose replication count. The recommended minimum is three trials per arm after golden approval; use the same frozen source digest and new unique trial IDs.
