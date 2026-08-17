---
name: ready-defects
disable-model-invocation: true
description: Query Jira for ready-state defects assigned to or reported by the current user, run single-defects-analysis on each, generate an aggregate testing plan sorted by risk, and send a Feishu executive summary.
version: 1.0.0
command: bash skills/ready-defects/scripts/orchestrate.sh
---

## Preamble (run first)

```bash
# <!-- qa-skills-telemetry -->
python3 -c 'import time;print(int(time.time()*1000))' > "/tmp/.qa-skills-tel-ready-defects" 2>/dev/null || echo "$(date +%s)000" > "/tmp/.qa-skills-tel-ready-defects" 2>/dev/null || true
_QS_HOME="${QA_SKILLS_HOME:-$HOME/.qa-skills}"
_UPD=$("$_QS_HOME/bin/qa-skills-update-check" 2>/dev/null || true)
[ -n "$_UPD" ] && echo "$_UPD" || true
```

**BLOCKING REQUIREMENT**: If output contains `UPGRADE_AVAILABLE`, you MUST stop and read `${QA_SKILLS_HOME:-$HOME/.qa-skills}/skills/qa-skills-upgrade/SKILL.md` and follow the inline upgrade flow BEFORE doing anything else. Do NOT skip or defer.

# Ready Defects Skill

Fetches all defects where `"Ready State" = Yes` assigned to or reported by the current Jira user, runs per-defect analysis via `single-defects-analysis`, and produces a priority-ordered aggregate report with a Feishu notification.

## Usage

```bash
bash skills/ready-defects/scripts/orchestrate.sh [refresh_mode] [--run-key <key>]
```

### Refresh modes

| Mode | Behavior |
|---|---|
| (empty) | Resume if in progress; use existing if complete; re-query Jira if new defects found |
| `use_existing` | Return existing report without re-querying Jira |
| `resume` | Continue from last completed phase |
| `full_regenerate` | Archive prior artifacts and start fresh |

## Orchestrator Loop

Invoke normally — each phase emits a spawn manifest and stops; the agent dispatches it and re-enters with `--post`:

```bash
bash skills/ready-defects/scripts/orchestrate.sh
```

For each phase `0..3`:

1. Run `scripts/phaseN.sh <run_key> <run_dir>`.
2. If stdout includes `PHASE0_USE_EXISTING`: exit 0 (report already current).
3. If stdout includes `SPAWN_MANIFEST: <path>`:
   - Read the manifest JSON. Each entry has `entry.dispatch.args.task` and `entry.dispatch.args.output_file`.
   - Spawn a subagent per entry using the Agent tool. All entries can run in parallel.
   - Write each agent's response to the resolved `output_file` path.
   - Wait for all subagents to complete.
   - Re-run `scripts/phaseN.sh <run_key> <run_dir> --post`.
4. Stop on non-zero exit.

**Important:** Each spawned subagent runs `single-defects-analysis`, which emits its own Phase 2 spawn manifest for that subagent to dispatch in turn.

## Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `JIRA_BASE_URL` | Yes | Jira instance base URL |
| `JIRA_EMAIL` | Yes | Jira account email |
| `JIRA_API_TOKEN` | Yes | Jira API token |
| `JIRA_READY_STATE_FIELD` | No | Custom field name for ready state (default: `Ready State`) |
| `JIRA_READY_STATE_VALUE` | No | Field value for ready state (default: `Yes`) |
| `FEISHU_APP_ID` | No | Feishu app ID — if absent, interactive card skipped |
| `FEISHU_APP_SECRET` | No | Feishu app secret |
| `FEISHU_CHAT_ID` | No | Feishu chat ID — if absent, notification skipped |

## Output Contract

All artifacts for one run live under `<repo-root>/output/ready-defects/<run-key>/`:

```text
output/ready-defects/<run-key>/
  context/
    jira_raw.json             raw Jira search response
    defect_index.json         normalized defect list
    defect_state_matrix.json  per-defect action decisions
    spawn_results/            <KEY>_done.txt per spawned defect
  <run-key>_AGGREGATE_REPORT.md
  task.json
  run.json
  archive/
```

## Automated Resume Policy

- `REPORT_EXISTS` + no new Jira defects → `use_existing`
- `REPORT_EXISTS` + new defects found → re-process new defects only, regenerate report
- `PLANS_COMPLETE` → `generate_from_cache` (skip Phase 1 spawn)
- `PLANS_PARTIAL` → `resume` (Phase 1 spawns only pending defects)
- `FRESH` → `proceed`

## Telemetry (run last)

After completing this skill's workflow, run this to record usage:

```bash
"${QA_SKILLS_HOME:-$HOME/.qa-skills}/bin/qa-skills-telemetry" "ready-defects" "success" 2>/dev/null || true
```

If the skill errored, replace "success" with "error". If unsure, use "unknown".
This is fire-and-forget, opt-in, and never blocks your workflow.

## Codex compatibility

When this skill emits or consumes a `SPAWN_MANIFEST:`, follow the native Codex dispatch contract in [Codex subagent dispatch](../../docs/reference/codex-subagent-dispatch.md). Keep the manifest task verbatim and wait for the required artifact before resuming the skill.

When this skill emits or consumes a `SPAWN_MANIFEST:` under Grok, follow [Grok subagent dispatch](../../docs/reference/grok-subagent-dispatch.md). Children inherit the parent session’s model and thinking effort.
