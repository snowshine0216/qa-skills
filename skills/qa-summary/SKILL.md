---
name: qa-summary
description: Generate per-feature QA summary report — orchestrates planner artifact lookup, defect analysis, LLM draft generation, internal review, Confluence publish, and Feishu notification
version: 1.0.0
command: scripts/orchestrate.sh
---

# QA Summary Skill

Generates a per-feature QA summary report by orchestrating across multiple phases: resolving the QA plan from `qa-plan-orchestrator` output, running defect analysis (auto-invoked if missing), generating a draft via LLM, running internal review and approval, publishing to Confluence, and sending a Feishu notification.

## Usage

```bash
bash skills/qa-summary/scripts/orchestrate.sh <ISSUE_KEY>
```

## Output

```
output/qa-summary/<ISSUE_KEY>/
├── task.json
├── run.json
├── context/
│   ├── planner_artifact_lookup.json
│   ├── feature_overview_table.md
│   ├── defect_summary.json
│   └── ...
├── drafts/
│   └── <ISSUE_KEY>_QA_SUMMARY_DRAFT.md
├── <ISSUE_KEY>_QA_SUMMARY_REVIEW.md
└── <ISSUE_KEY>_QA_SUMMARY_FINAL.md
```

## Inputs

| Env Var | Required | Description |
|---------|----------|-------------|
| `FEISHU_APP_ID` | Yes | Feishu bot app ID (cli_xxxxxxx) |
| `FEISHU_APP_SECRET` | Yes | Feishu bot secret |
| `FEISHU_CHAT_ID` | Yes | Feishu chat/group ID (oc_xxxxxxx) |
| `TEAMS_WEBHOOK_URL` | No | Teams webhook for additional notification |
| `SPAWN_BRIDGE` | No | LLM bridge: claude\|codex\|api\|stub\|auto (default: auto) |
| `JIRA_BASE_URL` | Yes | Jira instance base URL |
| `JIRA_EMAIL` | Yes | Jira account email |
| `JIRA_API_TOKEN` | Yes | Jira API token |

## Prerequisites

- QA plan must exist at `output/qa-plan-orchestrator/<ISSUE_KEY>/qa_plan_final.md`
  (run `qa-plan-orchestrator` first, or pass `--planner-plan-path <path>` to override)
- If defect analysis is missing, it will be auto-invoked via `defects-analysis` skill
