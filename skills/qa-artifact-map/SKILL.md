---
name: qa-artifact-map
description: Map a qa-plan-orchestrator or qa-browser-test run's output folder into a 3-sheet Excel artifact map (file → stage/status/agent/prompt) for error analysis, with an optional narrative summary of non-final-status rows.
version: 0.1.0
command: bash skills/qa-artifact-map/scripts/run.sh
---

## Preamble (run first)

```bash
# <!-- qa-skills-telemetry -->
python3 -c 'import time;print(int(time.time()*1000))' > "/tmp/.qa-skills-tel-qa-artifact-map" 2>/dev/null || echo "$(date +%s)000" > "/tmp/.qa-skills-tel-qa-artifact-map" 2>/dev/null || true
_QS_HOME="${QA_SKILLS_HOME:-$HOME/.qa-skills}"
_UPD=$("$_QS_HOME/bin/qa-skills-update-check" 2>/dev/null || true)
[ -n "$_UPD" ] && echo "$_UPD" || true
```

**BLOCKING REQUIREMENT**: If output contains `UPGRADE_AVAILABLE`, you MUST stop and read `${QA_SKILLS_HOME:-$HOME/.qa-skills}/skills/qa-skills-upgrade/SKILL.md` and follow the inline upgrade flow BEFORE doing anything else. Do NOT skip or defer.

## Overview

Given a `qa-plan-orchestrator` or `qa-browser-test` run's output folder, this skill walks every artifact file on disk, classifies each one against that target's pipeline stages, derives a lifecycle status (final / rejected / halted / superseded / n/a), and renders a 3-sheet Excel workbook (`Stage Legend`, `Artifact Map`, `Run Summary`) directly into the same output folder — `artifact_map_<ISSUE_KEY>.xlsx`. This turns a sprawling run directory into a single spreadsheet an engineer can sort/filter while debugging a failed or partially-failed run.

The pipeline is two steps, not a multi-phase orchestration: a deterministic render (walk → classify → status → summary → legend → render, no LLM involved), followed by an optional narrative step where the `qa-artifact-map-summarizer` subagent reads the non-final-status rows (halts, rejects, round-feedback, superseded) and writes root-cause notes onto the `Run Summary` sheet. `--no-summary` stops after the deterministic render.

## Documentation

This skill maps output from two existing pipelines rather than defining its own multi-stage workflow — see their diagrams directly, rather than a third one authored here:

- [qa-plan-orchestrator workflow](../qa-plan-orchestrator/docs/qa-plan-orchestrator-workflow.html)
- [qa-browser-test workflow](../qa-browser-test/docs/workflow-diagram.html)

## Stage Legend

The tables below are sourced directly from `targets/qa-plan-orchestrator.mjs`'s and `targets/qa-browser-test.mjs`'s `stages[]` arrays (which themselves are drift-guarded against each target skill's own SKILL.md phase/pipeline table by `scripts/test/targets/*.test.mjs`).

### qa-plan-orchestrator

| Phase | Name | Description | Dedicated Subagent(s) |
|---|---|---|---|
| 0 | Runtime Setup | Reindex knowledge catalog + promote pending drafts, load task state, retrieve wiki knowledge, write runtime setup artifacts | qa-wiki-compiler (mergeable-draft fuse, optional) |
| 0.5 | UX Evidence Preflight Gate | Gate the run on Figma/UX evidence when a design link is supplied; `--allow-provisional-ux` is the escape hatch | uxAccessProbe.mjs (browser probe, not an LLM subagent) |
| 1 | Evidence Gathering | Spawn source-family agents (Jira, Confluence, GitHub, Figma) in parallel | jira-source-family, confluence-source-family, github-source-family, figma/ux-source-family (general-purpose agents) |
| 2 | Artifact Index | Build artifact lookup table from context directory | (none - deterministic script) |
| 2.5 | Coverage Spine Resolver | Resolve the feature decision and coverage spine (ADR 0025); runs the capability-evidence lane | qa-spine-resolver |
| 3 | Coverage Mapping | Generate coverage ledger from evidence artifacts | general-purpose LLM agent (phase3 sub-agent) |
| 4a | Subcategory Draft | Produce subcategory-only QA plan draft | general-purpose LLM agent (phase4a sub-agent) |
| 4c | Compress (exhaustive draft only) | Mechanically group same-behavior exhaustive-4a candidates and merge them via the `qa-compress` agent; audited, flag-gated (`FQPO_EXHAUSTIVE_DRAFT=1`), runs between 4a and 4b. **Conditional** — dispatched only when `task.json` carries a `drafting_mode: exhaustive` stamp | qa-compress |
| 4b | Top-Category Draft | Group Phase 4a output into canonical top-layer labels | general-purpose LLM agent (phase4b sub-agent) |
| 4.5 | XF Audit | Audit the draft against the retrieved cross-functional pattern reservoir (`qa-xf-auditor`); default-on, runs between 4b and 5a | qa-xf-auditor |
| 5a | Review & Refactor | Audit context artifacts, refactor draft, produce review notes | qa-reviewer + qa-refactor |
| 5b | Checkpoint Refactor | Evaluate shipment-readiness checkpoints, refactor draft | qa-reviewer + qa-refactor |
| 6 | Quality Refactor | Final layering, few-shot cleanup, promotion-readiness | general-purpose LLM agent (phase6 sub-agent) |
| 7 | Finalization | Promote best draft to `qa_plan_final.md`, send Feishu notification (Teams optional via `NOTIFY_TEAMS=true`) | qa-dep-classifier + qa-wiki-compiler (optional) |

### qa-browser-test

| Stage | Name | Description | Dedicated Subagent(s) |
|---|---|---|---|
| 1 | Init | Validate inputs, create output dir, run `strategy-test-run begin` | (none - deterministic script; runs `strategy-test-run begin`) |
| 2 | Dependency Classification | `qa-dep-classifier` writes (or audits + enriches) `objects_to_create.json` — see `templates/objects_to_create.md` | qa-dep-classifier |
| 2.5 | Profile Collection | Orchestrator collects missing/conflicting profile fields | (none - deterministic orchestrator step) |
| 3 | Test Plan Creation | v2 plans: orchestrator generates + freezes `coverage_execution_manifest.json` (`coverage_contract_version: 2`) first; `qa-test-planner` fills the canonical `test_progress/` store shard-by-shard in resumable waves (v1: monolithic `test_progress.md`) — see `templates/test_progress.md`, **Coverage Contract v2**, and **Canonical Run Artifacts & Migration** below | qa-test-planner |
| 4 | Review | `qa-test-reviewer` validates the plan against rubrics. v2: a non-waivable deterministic structural gate (manifest ⇄ projection) runs first, then per-target reviews (header + every shard, content-hash-bound, per-shard rewrite rounds); only qualitative findings reach the review-exhaustion three-choice flow — see **Coverage Contract v2** | qa-test-reviewer |
| 4.5 | User Plan Approval | Pauses for human review against an immutable snapshot digest; supports `--skip-confirm` | (none - human operator gate) |
| 5 | Object Creation | Per-object subagents (`qa-object-creator`) dispatched sequentially; standalone files via `qa-standalone-file-creator`. See **Stage 5 Protocol** below. | qa-object-creator + qa-standalone-file-creator |
| 6 | Test Execution | Per-scenario subagents (`qa-scenario-executor`) drive browser; capture findings via `bin/strategy-test-run capture-finding`. v2: each dispatched unit reports its manifest-owned checks independently by `check_id`, never merged even when batched; Unsupported execution units are never dispatched | qa-scenario-executor |
| 7 | Knowledge Save | `bin/strategy-test-run finalize` → `cost_report.{json,md}`, staged strategy-test edits | (none - deterministic script; `bin/strategy-test-run finalize`) |
| 8 | Final Report | `qa-run-summarizer` → `final_report.md` | qa-run-summarizer |
| 8.6 | Re-verification Report | `reproReportBuilder.mjs` joins per-scenario artifacts → `reverification_data.json`; `qa-repro-reporter` writes `reverification_report.md` (fail/blocked dossiers). Skipped when zero fail/blocked. | qa-repro-reporter |
| 8.5 | Suggestion Generation | `improvement-suggester` reads `cost_report.json` → `improvement_suggestions.md` | improvement-suggester |
| 9 | GitHub Issues | Files issues via `gh issue create` | (none - deterministic script; `gh issue create`) |

## Usage

```bash
bash skills/qa-artifact-map/scripts/run.sh <OUTPUT_FOLDER>
bash skills/qa-artifact-map/scripts/run.sh <OUTPUT_FOLDER> --target qa-plan-orchestrator|qa-browser-test
bash skills/qa-artifact-map/scripts/run.sh <OUTPUT_FOLDER> --no-summary
```

- `<OUTPUT_FOLDER>` — path (relative or absolute) to a skill's output folder to map, e.g. `output/qa-plan-orchestrator/<KEY>` or `output/qa-browser-test/<RUN_ID>`.
- `--target <name>` — force the target config instead of auto-detecting it. Auto-detection matches `<OUTPUT_FOLDER>`'s absolute path against each registered target's `pathPrefix` (`output/qa-plan-orchestrator/` or `output/qa-browser-test/`); pass `--target` explicitly when the folder has been copied/renamed somewhere that no longer contains one of those prefixes.
- `--no-summary` — stop after the deterministic render; never dispatch the narrative summarizer subagent, never write a run-state sidecar.

Every invocation always re-runs the full deterministic pipeline (walk → classify → status → summary → legend → render) and (re-)writes the workbook directly into `<OUTPUT_FOLDER>` as `artifact_map_<ISSUE_KEY>.xlsx`, where `<ISSUE_KEY>` is the output folder's own basename (e.g. `output/qa-plan-orchestrator/BCIN-8194` → `artifact_map_BCIN-8194.xlsx`). Without `--no-summary`: a narrative sidecar (`.qa-artifact-map-narrative.json`, written by the `qa-artifact-map-summarizer` subagent) is merged only when its `input_digest` matches the current artifact snapshot; otherwise the summarizer is dispatched via a spawn manifest and the run-state sidecar (`.qa-artifact-map-run.json`) is marked `manifest_emitted`.

## Telemetry (run last)

After completing this skill's workflow, run this to record usage:

```bash
"${QA_SKILLS_HOME:-$HOME/.qa-skills}/bin/qa-skills-telemetry" "qa-artifact-map" "success" --source "skill-tool" 2>/dev/null || true
```

Replace `"success"` with `"error"` or `"unknown"` as appropriate, and `--source "skill-tool"` with `--source "copilot"` when running under GitHub Copilot. This is fire-and-forget, opt-in (controlled by `QA_SKILLS_TELEMETRY`), and never blocks the workflow.
