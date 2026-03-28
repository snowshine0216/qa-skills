---
name: defects-analysis
description: Analyze open defects — group by component, prioritize by severity, trend against previous periods
version: 0.1.0
command: echo "defects-analysis skill stub — Phase 2 implementation pending"
---

# Defects Analysis Skill

Queries Jira for open defects, groups by component and priority, computes trend against the prior period, and sends a summary alert to Teams and Feishu.

## Status

**Phase 1 stub.** Full implementation is Phase 2.

## Planned Output

```
output/defects-analysis/<YYYY-MM-DD>/
├── defects.json          Raw Jira query results
├── summary.json          Grouped and ranked defect summary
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
