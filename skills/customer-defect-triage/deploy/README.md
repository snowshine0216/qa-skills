# Customer Defect Triage host operations

Production artifacts stay under
`/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage`.
`QA_SKILLS_HOME` for both `run-once` and `serve` is that same primary checkout.

## Live BI branches

- **BI intake:** For customer Defects or enhancement Stories, initial discovery,
  incremental refresh, ownership evidence, or retry/recovery, read
  [Live BI customer issue intake](../references/bi-intake.md).
- **Others:** For Out of scope or Needs scope review rows, grouping transitions,
  or untagged Teams verdict notices, read [Others scope verdicts](../references/others.md).

These guides describe the additive live lane; activation and delivery authority
remain governed by the host operations below.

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

`launchd` KeepAlive starts `serve-live.sh` at login from
`last-projection.path` (not stock `run.sh serve`). The wrapper lives in
Application Support and `exec`s `deploy/serve-live.mjs` (Jira adapter +
durable journal merge). `/bin/bash` still cannot execute scripts under
`~/Documents` (TCC → exit 126). After reboot the page is up with the last
snapshot; freshness catches up at the next :00/:30 ingest (refresh
`RunAtLoad` is false on purpose).

Install **both** jobs with the unified helper (idempotent; copies both
wrappers, seeds the pointer, bootstraps both, kickstarts **serve** only):

```bash
bash skills/customer-defect-triage/deploy/install-refresh.sh
```

To run the installed jobs from a versioned code checkout while keeping runtime
data in the primary checkout, set `QA_SKILLS_CODE_ROOT` when installing:

```bash
QA_SKILLS_HOME=/Users/xuyin/Documents/Repository/qa-skills \
QA_SKILLS_CODE_ROOT="$HOME/Library/Application Support/qa-skills-code/current" \
bash skills/customer-defect-triage/deploy/install-refresh.sh
```

The installer records both roots in each LaunchAgent. Serve and refresh modules
load from `QA_SKILLS_CODE_ROOT`; projections, locks, output, and the
last-projection pointer continue to resolve from `QA_SKILLS_HOME`. If the code
root is unset, both jobs use `QA_SKILLS_HOME` for code as before.

The selected code root must be the root of a real Git working tree with a valid
40-hex `HEAD`. Freeze that checkout at the exact reviewed release revision and
retain its Git metadata: hourly refresh resolves its truthful code revision from
that checkout. Symlinks and spaces in the root path are supported. A source
archive without Git metadata, a directory nested inside an ancestor repository,
or a checkout without a commit is rejected before the installer copies wrappers,
creates directories, writes plists or the pointer, or touches service processes.
Use a Git-backed checkout rather than `git archive` for the installed code package.
Installer Git checks and hourly revision reads discard inherited `GIT_*`
variables so caller repository, index, object, and config routing cannot select
another checkout. The installer confines this isolation to its preflight probes.

KeepAlive label `com.qa-skills.customer-defect-triage`: `RunAtLoad` true,
`KeepAlive` true, `ThrottleInterval` 10. Logs:
`/tmp/qa-skills-customer-defect-triage.log` and `.err`.

## Local 30-minute ingest + dashboard refresh

Jenkins hourly `run-once` is still the approved production cron. This Mac is not a `mstr_internal` agent, so a host launchd timer stands in. It fires at **:00 and :30 Asia/Shanghai** (`StartCalendarInterval`), not 1800 seconds from install. The dashboard masthead shows Jira freshness in Asia/Shanghai.

| Piece | Value |
|---|---|
| Label | `com.qa-skills.customer-defect-triage.refresh` |
| Schedule | `StartCalendarInterval` minute 0 and 30 (`TZ=Asia/Shanghai`); `RunAtLoad` false |
| Script | `~/Library/Application Support/com.qa-skills.customer-defect-triage.refresh/refresh-and-serve.sh` |
| Does | Ingest live six (`BCFR…BCIN,BCSA`) → write `runtime/hours/run-*/projection.json` → process due, enabled Teams reminders from a fresh healthy publication → write `last-projection.path` → `launchctl kickstart -k` KeepAlive serve (nohup fallback if that job is not loaded) |
| Does not | Send Feishu reminders, auto-assign, rewrite `runtime/journal/assignment.jsonl`, or ingest/send on bootstrap |

Each refresh processes two independent Teams reminder queues: no-progress and
scheduling attention (displayed as Needs AI or human schedule). The saved
`humanReviewEnabled` preference and `human-review` queue/view identifiers remain
compatible. New scheduling snapshots share dashboard attention eligibility and
include actionable AI proposals and human-review issues; old pinned snapshots
retain their original membership. Both queues default ON when no saved settings
exist; a saved OFF remains OFF. Settings are shared at
`<output-dir>/runtime/notification-settings/v1.json`, with reminder occurrences
at `<output-dir>/runtime/reminders/v1.json` and immutable reminder snapshots at
`<output-dir>/snapshots/reminders/v1/`. Corrupt or unreadable settings surface
an operational error and stop reminder delivery. A due reminder is sent only
from a fresh, healthy publication, subject to its saved queue setting and the
Teams webhook. The schedule is anchored to Monday 26 October 2026 at 09:00
Asia/Shanghai and repeats every fourteen days. Configure `TEAMS_WEBHOOK_URL`
and `CUSTOMER_DEFECT_TRIAGE_BASE_URL` in the refresh environment; the latter
must be the operational serve URL used for reminder links. The standard refresh
uses the shared stores and default Teams client; no test-only options are
needed.

`/bin/bash` cannot execute scripts under `~/Documents` (TCC → exit 126). The installer above copies both wrappers to Application Support. It does **not** kickstart the refresh label.

One-shot from the repo wrapper still works interactively (same as an agent “re-ingest and refresh”):

```bash
bash skills/customer-defect-triage/deploy/refresh-and-serve.sh
```

Status / stop:

```bash
launchctl print gui/$(id -u)/com.qa-skills.customer-defect-triage
launchctl print gui/$(id -u)/com.qa-skills.customer-defect-triage.refresh
launchctl bootout gui/$(id -u)/com.qa-skills.customer-defect-triage.refresh
launchctl bootout gui/$(id -u)/com.qa-skills.customer-defect-triage
```

Logs: `/tmp/qa-skills-customer-defect-triage.refresh.log` and
`/tmp/qa-skills-customer-defect-triage.refresh.err`.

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

Canary hours use the same manual `runCli` driver and the same production root. Record a stricter subset of the approved shadow cohorts and issue keys, and bind mode `mutation-and-delivery` on the immutable scope. Channel receipts must come from real sends. The authorized canary delivery window for `run-2026-08-15T09` has already been used.

## Agreed 7.5 pilot sequence

Recorded in `docs/handoffs/2026-08-15-customer-defect-triage.md`: shadow and canary are both `xuyin` approved. After the canary delivery window, do not send more Teams or Feishu unless the user asks. Rollback rehearsal waits for an explicit ask. Jenkins trigger details come later. Write-gate still needs real HTTPS Jenkins receipts.

## Live triage page (pilot)

KeepAlive `serve-live` is installed and starts at login from
`last-projection.path`. The live `:4319` process is `deploy/serve-live.mjs`
from the primary checkout, merging `runtime/journal/assignment.jsonl`. The
:00/:30 refresh timer ingests a new hour snapshot and kickstarts serve.

Open http://127.0.0.1:4319/ or http://HANM8031-B.local:4319/. Knowledge dashboard stays at http://127.0.0.1:4318/. A default `run.sh serve` reads last-known-good or the latest hour snapshot and the assignment journal; it still renders an empty table if neither projection exists. Launchd does not run that stock command.
