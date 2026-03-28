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
| _(unset)_ | Auto-detect: tries `claude` CLI → `codex` CLI → API keys → stub | — |
| `stub` | Write placeholder files — no AI call | — |
| `claude` | Subprocess: `claude --print <task>` | Claude Code CLI |
| `codex` | Subprocess: `codex <task>` | Codex CLI |
| `copilot` | GitHub Models API (`gpt-4o` by default) | `GITHUB_TOKEN` |
| `api` | Direct LLM API — Anthropic or any OpenAI-compat endpoint | `LLM_API_KEY` or `ANTHROPIC_API_KEY` |
| `<path>` | Custom binary — receives manifest path as argument | executable at path |

**Copilot environment (VS Code / GitHub Copilot):**
```bash
# GITHUB_TOKEN is already set by Copilot — just set the bridge:
SPAWN_BRIDGE=copilot bash skills/single-defects-analysis/scripts/orchestrate.sh ABC-123

# Override model (default: gpt-4o):
COPILOT_MODEL=gpt-4o-mini SPAWN_BRIDGE=copilot bash ...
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

## Outputs

All artifacts are written to `skills/single-defects-analysis/runs/<issue_key>/`:

- `<issue_key>_TESTING_PLAN.md` — final testing plan
- `tester_handoff.json` — structured handoff for downstream QA tools
- `context/fc_risk.json` — FC risk score and rationale
- `context/issue_summary.json` — parsed Jira issue summary
