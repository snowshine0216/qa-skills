# Customer Defect Triage host operations

Production artifacts stay under
`/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage`.
`QA_SKILLS_HOME` for both `run-once` and `serve` is that same primary checkout.

## Ports

| Process | Bind | How it is started |
|---|---|---|
| Customer-defect `serve` | `0.0.0.0:4319` | launchd plist `com.qa-skills.customer-defect-triage.plist` |
| Knowledge dashboard | `127.0.0.1:4318` | `node tools/knowledge-dashboard/server.mjs --port 4318` |

`4319` is the approved Stage 7 serve contract. A1 fails if the plist does not bind that host/port. The knowledge dashboard previously defaulted to `4319`; the live process on this host was moved to `4318` on 2026-08-15 so launchd can own `4319`. Restart the dashboard with `--port 4318`. Do not change the customer-defect plist port without a plan amendment.

## Hourly `run-once` (Jenkins deferred)

The approved scheduler is Jenkins, 24×7, timezone `Asia/Shanghai`, cron `0 * * * *`. The pipeline script is `jenkins/customer-defect-triage.Jenkinsfile`. Stage 7 write-gate and `verify-real-rollout` require `jenkins-controller-api/v1` receipts whose `jenkinsControllerUrl` starts with `https://`.

Job creation is deferred until the candidate, A1–A5, and host checkout are ready. The operator will supply the exact trigger. Until then, a pilot hour may be driven by a manual `run-once` from the Stage 7 checkout. Manual invocation is not a substitute for the later Jenkins manifest/receipt pair; do not invent controller URLs, build numbers, or queue IDs.

When the trigger is provided, the job must:

1. Use an `https://` Jenkins controller. `http://ci-master.labs.microstrategy.com:8011` and `http://tec-l-1081462.labs.microstrategy.com:8080` cannot satisfy the authority rule. `https://jenkins.internal.microstrategy.com` is the configured HTTPS controller.
2. Run on the designated host that has `QA_SKILLS_HOME=/Users/xuyin/Documents/Repository/qa-skills` (this Mac is `HANM8031-B.local` and is not currently a `mstr_internal` agent).
3. Execute only `bash skills/customer-defect-triage/scripts/run.sh run-once --output-dir /Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage`.
4. Not supervise `serve` and not pass `--resume`.
5. Bind credentials from Jenkins (`teams-webhook-url`, `feishu-app-id`, `feishu-app-secret`, `feishu-chat-id`, `jira-api-token`, `jira-base-url`) rather than CLI arguments.

Suggested job name when it is created: `customer-defect-triage/rollout`.

## Independent `serve`

`launchd`, not Jenkins, keeps `serve` alive. Install from this file after the Stage 7 candidate is checked out at `QA_SKILLS_HOME` and port `4319` is free:

```bash
cp skills/customer-defect-triage/deploy/com.qa-skills.customer-defect-triage.plist \
  ~/Library/LaunchAgents/com.qa-skills.customer-defect-triage.plist
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.qa-skills.customer-defect-triage.plist
```

Logs: `/tmp/qa-skills-customer-defect-triage.log` and `/tmp/qa-skills-customer-defect-triage.err`.

## Manual pilot `run-once`

From the Stage 7 candidate, with Node 22.13+ (prefer 25+):

```bash
cd /Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills
bash skills/customer-defect-triage/scripts/run.sh run-once \
  --output-dir /Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage
```

Omit `--run-id` so the Shanghai hour id is used. Resume only after the outer orchestrator writes the strict result artifact:

```bash
bash skills/customer-defect-triage/scripts/run.sh run-once --resume \
  --output-dir /Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage
```

Shadow hours stay observe-only: do not treat unapproved proposals as accepted actions and do not release notification outbox items from an incomplete or redacted candidate.
