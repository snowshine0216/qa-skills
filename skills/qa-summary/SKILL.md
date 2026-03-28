---
name: qa-summary
description: Generate daily QA health summary — total issues, resolved count, new defects, RCA completion rate
version: 0.1.0
command: echo "qa-summary skill stub — Phase 2 implementation pending"
---

# QA Summary Skill

Generates a daily QA health snapshot: total open issues, resolved in the past 24h, new defects opened, and RCA completion rate. Sends to both Teams and Feishu.

## Status

**Phase 1 stub.** Full implementation is Phase 2.

## Planned Output

```
output/qa-summary/<YYYY-MM-DD>/
├── metrics.json          Raw metrics from Jira
└── notification.json     Card payload sent to Teams/Feishu
```

## Inputs

| Env Var | Required | Description |
|---------|----------|-------------|
| `JIRA_BASE_URL` | Yes | Jira base URL |
| `JIRA_API_TOKEN` | Yes | Jira API token |
| `JIRA_PROJECT` | Yes | Jira project key |
| `TEAMS_WEBHOOK_URL` | Yes | Teams notification target |
| `FEISHU_APP_ID` | Yes | Feishu credentials |
| `FEISHU_APP_SECRET` | Yes | Feishu credentials |
| `FEISHU_CHAT_ID` | Yes | Feishu chat to notify |
