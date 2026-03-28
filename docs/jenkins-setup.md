# Jenkins Setup

## Prerequisites

- Jenkins 2.x with Pipeline plugin
- Access to a Jenkins instance with:
  - Ability to create credentials
  - Git plugin (for repository checkout)

## Create Jenkins Credentials

In Jenkins → Manage Jenkins → Credentials → (global) → Add Credential:

| Credential ID | Kind | Value |
|---------------|------|-------|
| `teams-webhook-url` | Secret text | Your Teams Incoming Webhook URL |
| `feishu-app-id` | Secret text | Your Feishu App ID |
| `feishu-app-secret` | Secret text | Your Feishu App Secret |
| `feishu-chat-id` | Secret text | Feishu chat/group ID |
| `jira-api-token` | Secret text | Jira Personal Access Token |
| `jira-base-url` | Secret text | e.g. `https://your-org.atlassian.net` |

> **Security note:** All secrets are injected as environment variables. Never hardcode them in the Jenkinsfile or pass as CLI arguments.

## Create a Pipeline Job

1. New Item → Pipeline
2. Under Pipeline, choose "Pipeline script from SCM"
3. SCM: Git
4. Repository URL: your qa-skills repo URL
5. Branch: `main`
6. Script Path: `Jenkinsfile`
7. Save

The `Jenkinsfile` already has the cron trigger configured:
```groovy
triggers {
    cron(TZ='Asia/Shanghai', '0 8 * * 1-5')
}
```

This runs at 8:00 AM China Standard Time on weekdays. No DST adjustment needed (CST is UTC+8 year-round).

## Multibranch Pipeline (optional)

For tracking multiple skill development branches:

1. New Item → Multibranch Pipeline
2. Branch Sources → Git → add your repo URL
3. Build Configuration → Mode: by Jenkinsfile
4. Scan → Now

Only the `main` branch will have the cron trigger active. Feature branches build on push only.

## Triggering Manually

Pipeline → Build Now to run outside the cron schedule.

## Checking Logs

Pipeline → Build History → select a build → Console Output

Failed builds post to the Teams channel specified by `TEAMS_WEBHOOK_URL`.
