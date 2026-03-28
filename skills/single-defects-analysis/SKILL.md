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

| Variable | Required | Description |
|---|---|---|
| `SPAWN_BRIDGE` | No | Controls PR impact analysis backend. `stub` (default) — writes placeholder files. `claude` — uses `claude --print`. `codex` — uses `codex`. Any other value — treated as path to custom binary. |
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
