---
name: rca
description: Root cause analysis — identify defect patterns, generate per-issue RCA reports, notify via Teams and Feishu
version: 0.1.0
command: echo "rca skill stub — Phase 2 implementation pending"
---

# RCA Skill

Performs automated root cause analysis on open QA defects. Queries Jira for unresolved issues, groups by component and recurrence, generates LLM-assisted root cause analysis, and sends results to Teams and Feishu.

## Status

**Phase 1 stub.** This SKILL.md satisfies `bin/qa-skills list` and `bin/qa-skills run rca` (returns exit 0). Full implementation is Phase 2.

## Planned Phases

### Phase 2: Jira integration
- Query open defects via Jira REST API
- Group by component and recurrence frequency
- Output structured JSON to `output/rca/<date>/`

### Phase 3: LLM analysis
- Pass defect groups to LLM (`LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL`)
- Generate root cause + recommendation per issue
- Write `rca-report.json` to output directory

### Phase 4: Notifications
- Send Teams adaptive card using `lib/teams/templates/rca-notification.mjs`
- Send Feishu card using `lib/feishu/templates/rca-notification.mjs`
- Support `--dry-run` to preview without sending

## Inputs

| Env Var | Required | Description |
|---------|----------|-------------|
| `JIRA_BASE_URL` | Yes | Jira base URL |
| `JIRA_API_TOKEN` | Yes | Jira API token |
| `JIRA_PROJECT` | Yes | Jira project key |
| `TEAMS_WEBHOOK_URL` | Yes | Teams notification target |
| `FEISHU_APP_ID` | Yes | Feishu app credentials |
| `FEISHU_APP_SECRET` | Yes | Feishu app credentials |
| `FEISHU_CHAT_ID` | Yes | Feishu chat to notify |
| `LLM_API_KEY` | Phase 3+ | LLM API key |
| `LLM_MODEL` | Phase 3+ | LLM model ID |

## Output

```
output/rca/<YYYY-MM-DD>/
├── defects.json          Raw Jira query results
├── rca-report.json       LLM-generated RCA per issue
└── notification.json     Card payload sent to Teams/Feishu
```
