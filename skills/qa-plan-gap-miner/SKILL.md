---
name: qa-plan-gap-miner
description: Mines cross-functional pattern gaps from a feature's QA plan and defect report and emits draft XF wiki articles under `knowledge/cross_functional/`. Standalone — no LLM in retrieval, no LLM in the transformer; one subagent (`qa-gap-analyzer`) does all the reasoning.
version: 0.1.0
command: bash skills/qa-plan-gap-miner/scripts/run.sh
---

## Preamble (run first)

```bash
# <!-- qa-skills-telemetry -->
python3 -c 'import time;print(int(time.time()*1000))' > "/tmp/.qa-skills-tel-qa-plan-gap-miner" 2>/dev/null || echo "$(date +%s)000" > "/tmp/.qa-skills-tel-qa-plan-gap-miner" 2>/dev/null || true
_QS_HOME="${QA_SKILLS_HOME:-$HOME/.qa-skills}"
_UPD=$("$_QS_HOME/bin/qa-skills-update-check" 2>/dev/null || true)
[ -n "$_UPD" ] && echo "$_UPD" || true
```

**BLOCKING REQUIREMENT**: If output contains `UPGRADE_AVAILABLE`, you MUST stop and read `${QA_SKILLS_HOME:-$HOME/.qa-skills}/skills/qa-skills-upgrade/SKILL.md` and follow the inline upgrade flow BEFORE doing anything else. Do NOT skip or defer.

## Overview

Accepts a Jira issue key (or a backfill file with multiple keys), resolves the canonical QA plan and defect report paths, and runs three phases: Phase 0 validates inputs and scaffolds the run directory; Phase 1 emits a spawn manifest for the `qa-gap-analyzer` subagent (no LLM called here); Phase 2 transforms the subagent's `gap_findings.json` output into draft cross-functional wiki articles under `knowledge/cross_functional/`.

## Usage

```bash
# Single feature
bash skills/qa-plan-gap-miner/scripts/run.sh <ISSUE_KEY>

# Resume after subagent produces gap_findings.json
bash skills/qa-plan-gap-miner/scripts/run.sh <ISSUE_KEY> --resume

# Backfill multiple features from a text file
bash skills/qa-plan-gap-miner/scripts/run.sh --backfill <file>
```

## Output

Written to `output/qa-plan-gap-miner/<ISSUE_KEY>/`:

| File | Contents |
|---|---|
| `run.json` | Run metadata: timestamps, phases, inputs, existing_patterns |
| `spawn_manifest_gap_miner.json` | Spawn manifest for the `qa-gap-analyzer` subagent |
| `_meta.json` | Dispatcher metadata: agent_name, model, input byte counts, runtime |
| `gap_findings.json` | Written by the subagent after analysis |
| `summary.md` | Phase 2 summary: emitted articles, non-gaps, dissent candidates |
| `knowledge/cross_functional/<pattern_id>.md` | Draft XF wiki articles emitted by Phase 2 |

## Phases

| Phase | Name | What it does |
|---|---|---|
| Phase 0 | Input resolution + validation | Resolves canonical paths; validates plan + defects exist; scaffolds run dir; loads existing pattern inventory |
| Phase 1 | Spawn manifest emit | Builds the `qa-gap-analyzer` prompt + manifest; writes `spawn_manifest_gap_miner.json` + `_meta.json`; logs `SPAWN_MANIFEST: <path>`; exits (no LLM call) |
| Phase 2 | Gap findings → article files | Reads `gap_findings.json`; applies verdict logic (new / reinforce_additive / reinforce_mutating); writes draft articles; emits `summary.md` |

## Environment Variables

| Variable | Default | Description |
|---|---|---|
| `SUBAGENT_RUNTIME` | `copilot` | `copilot` or `claude` — controls how the orchestrator dispatches the manifest |
| `SPAWN_BRIDGE` | — | Must be `orchestrator` in production (see CLAUDE.md) |
| `GAP_MINER_REPO_ROOT` | git rev-parse | Testing hook — redirects output root; do not set in production |

## Telemetry (run last)

After completing this skill's workflow, run this to record usage:

```bash
"${QA_SKILLS_HOME:-$HOME/.qa-skills}/bin/qa-skills-telemetry" "qa-plan-gap-miner" "success" 2>/dev/null || true
```

If the skill errored, replace "success" with "error". If unsure, use "unknown".
This is fire-and-forget, opt-in, and never blocks your workflow.
