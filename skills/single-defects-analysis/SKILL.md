---
name: single-defects-analysis
description: Generate single-defect testing analysis outputs — FC risk scoring and testing plans for downstream QA workflows.
version: 1.0.0
command: bash skills/single-defects-analysis/scripts/orchestrate.sh
---

## Overview

Runs a phased analysis pipeline for a single Jira defect:

1. **Phase 0** — resume detection and runtime env check
2. **Phase 1** — fetch Jira issue context
3. **Phase 2** — spawn PR impact analysis (via `SPAWN_BRIDGE`)
4. **Phase 3** — FC risk scoring
5. **Phase 4** — testing plan generation and optional Feishu notification

## Usage

```bash
bash skills/single-defects-analysis/scripts/orchestrate.sh <issue_key|jira_browse_url> [refresh_mode]
```

### Refresh modes

| Mode | Behavior |
|---|---|
| (empty) | Fresh run or interactive resume prompt |
| `use_existing` | Return existing plan without regenerating |
| `resume` | Resume from last phase completed |
| `smart_refresh` | Re-run analysis, reuse cached context |
| `generate_from_cache` | Generate plan from existing context without re-fetching |
| `full_regenerate` | Archive prior artifacts and regenerate from scratch |

## Environment Variables

### Spawn bridge selection (`SPAWN_BRIDGE`)

| Value | Behaviour | Requires |
|---|---|---|
| _(unset)_ | Auto-detect: `GITHUB_TOKEN` → API keys → `claude` CLI → `codex` CLI → stub. Override with explicit `SPAWN_BRIDGE=<value>`. | — |
| `stub` | Write placeholder files — no AI call | — |
| `claude` | Subprocess: `claude --print <task>` | Claude Code CLI |
| `codex` | Subprocess: `codex <task>` | Codex CLI |
| `copilot` | GitHub Models API (`gpt-4o` by default) | `GITHUB_TOKEN` |
| `api` | Direct LLM API — Anthropic or any OpenAI-compat endpoint | `LLM_API_KEY` or `ANTHROPIC_API_KEY` |
| `<path>` | Custom binary — receives manifest path as argument | executable at path |

**Copilot environment (VS Code / GitHub Copilot):**
```bash
# GITHUB_TOKEN is auto-injected by Copilot — auto-detect picks copilot by default:
bash skills/single-defects-analysis/scripts/orchestrate.sh ABC-123

# Override model (default: gpt-4o):
COPILOT_MODEL=gpt-4o-mini bash skills/single-defects-analysis/scripts/orchestrate.sh ABC-123
```

**Direct API (Claude Code without CLI / any environment with API key):**
```bash
# Anthropic (default when LLM_BASE_URL not set):
SPAWN_BRIDGE=api LLM_API_KEY=sk-ant-... bash ...

# OpenAI-compatible endpoint:
SPAWN_BRIDGE=api LLM_API_KEY=<key> LLM_BASE_URL=https://custom.endpoint.com LLM_MODEL=gpt-4o bash ...
```

### Other variables

| Variable | Required | Description |
|---|---|---|
| `LLM_API_KEY` | When `SPAWN_BRIDGE=api` | API key (Anthropic or OpenAI-compat). Falls back to `ANTHROPIC_API_KEY`. |
| `LLM_BASE_URL` | No | API base URL for `SPAWN_BRIDGE=api`. Defaults to `https://api.anthropic.com`. |
| `LLM_MODEL` | No | Model name for `SPAWN_BRIDGE=api`. Defaults to `claude-sonnet-4-6`. |
| `GITHUB_TOKEN` | When `SPAWN_BRIDGE=copilot` | GitHub token for GitHub Models API. |
| `COPILOT_MODEL` | No | Model for `SPAWN_BRIDGE=copilot`. Defaults to `gpt-4o`. |
| `FEISHU_APP_ID` | No | Feishu app ID. If absent, notification step is silently skipped. |
| `FEISHU_APP_SECRET` | No | Feishu app secret. If absent, notification step is silently skipped. |
| `FEISHU_CHAT_ID` | No | Feishu chat ID to send the notification to. If absent, notification step is silently skipped. |
| `JIRA_CLI_SCRIPT` | No | Path to jira-cli script (overrides `jira` command). |
| `JIRA_ISSUE_JSON_OVERRIDE` | No | Path to a pre-fetched issue JSON file (skips Jira API call). |

## Orchestrator Instructions (Claude Code — native agent spawning)

To use native agent spawning instead of subprocess CLI, run with `SPAWN_BRIDGE=orchestrator`:

```bash
SPAWN_BRIDGE=orchestrator bash skills/single-defects-analysis/scripts/orchestrate.sh <issue_key>
```

When the command outputs `SPAWN_ORCHESTRATOR: <manifest_path>`, the orchestrator must handle Phase 2 natively.

**If the command exits 0 WITHOUT emitting `SPAWN_ORCHESTRATOR:` (0-PR case):** the issue had no PRs to analyze. Phases 3 and 4 already ran inside the script. Nothing further needed — check the output directory for results.

**If the command exits non-zero:** treat as a pipeline failure. Do not proceed to phases 2–4.

**If `SPAWN_ORCHESTRATOR:` was emitted:**

1. Read the JSON manifest at `<manifest_path>`
2. For each entry in `manifest.requests`, extract from `entry.openclaw.args`:
   - `task` — the PR analysis prompt
   - `output_file` — path to write the result
   - `label` — identifier (e.g. `pr1`)
3. Use your native agent spawning tool (e.g., Agent tool) for each request. All can run in parallel.
   - Write the agent's markdown output to `output_file`
   - Create parent directories if missing
   - If an agent fails, write a stub: `# PR Impact\n\nAgent failed for <label>. Risk: unknown.\n`
4. The output also includes `SPAWN_RESUME_CMD:` with the exact commands to run. Execute them sequentially. Or manually:
   ```bash
   RUN_DIR=skills/single-defects-analysis/runs/<issue_key>
   bash skills/single-defects-analysis/scripts/phase2.sh <issue_key> "$RUN_DIR" --post
   bash skills/single-defects-analysis/scripts/phase3.sh <issue_key> "$RUN_DIR"
   bash skills/single-defects-analysis/scripts/phase4.sh <issue_key> "$RUN_DIR"
   ```

**Other environments — override `SPAWN_BRIDGE`:**

| Environment | Command |
|-------------|---------|
| GitHub Copilot (VS Code) | `SPAWN_BRIDGE=copilot bash ... <issue_key>` (`GITHUB_TOKEN` is auto-injected by Copilot) |
| Direct API (any env) | `SPAWN_BRIDGE=api LLM_API_KEY=<key> bash ... <issue_key>` |
| No AI available | `SPAWN_BRIDGE=stub bash ... <issue_key>` |

## Outputs

All artifacts are written to `skills/single-defects-analysis/runs/<issue_key>/`:

- `<issue_key>_TESTING_PLAN.md` — final testing plan
- `tester_handoff.json` — structured handoff for downstream QA tools
- `context/fc_risk.json` — FC risk score and rationale
- `context/issue_summary.json` — parsed Jira issue summary
