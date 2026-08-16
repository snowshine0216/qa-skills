# qa-skills

Consolidated QA skills monorepo. Sends notifications via Microsoft Teams and Feishu, runs daily RCA analysis via Jenkins cron, and provides a CLI for discovering and running QA skills.

## What's in here

```
bin/teams-send               Send a Teams message or adaptive card
bin/feishu-send              Send a Feishu message
bin/qa-skills                List, run, and manage QA skills
bin/strategy-test-run        Drive a strategy-test session end-to-end: begin/capture-finding/record-usage/finalize
bin/strategy-test-cost       Record strategy-test run timings and cost data (init/start/end/aggregate)
lib/teams/                   Teams notification library (adaptive cards, mentions)
lib/feishu/                  Feishu notification library
lib/cost-tracker/            Cost data aggregation, usage parsing, and report rendering
lib/eval-harness/            Generic parallel eval framework — adapters, metrics, reporter, runCase/runBatch
lib/run-trace/               Run observability — per-run report reducer, cross-run index, eligibility floor, prune CLI
tools/run-dashboard/         Read-only browser dashboard over lib/run-trace (see "Run-trace dashboard" below)
skills/jenkins/              Jenkins job monitor — list jobs, view status, summarize
skills/ci-batch-report/      Run analyze-job-report in batch for all Jenkins jobs in a version
skills/analyze-job-report/   Analyze a single Jenkins build for CI failures — extracts TCs, fetches Spectre data, produces MD report
skills/fix-script-failure/   Diagnose and repair a failing WDIO spec (element not found, label mismatch, assertion, regex); verifies fix via WDIO replay; commits in batch mode
skills/fix-batch/            Batch orchestrator: reads progress.json, creates worktree in web-dossier, calls fix-script-failure, updates progress.json, outputs next-session handoff
skills/rca-orchestrator/     Multi-phase root cause analysis orchestrator
skills/qa-plan-orchestrator/ 7-phase QA test plan generator for Jira feature tickets
skills/qa-browser-test/      10-stage browser test execution pipeline — takes a QA plan, runs scenarios via playwright-cli; delegates knowledge capture to strategy-test
skills/single-defects-analysis/ Single-defect analysis skill
skills/ready-defects/        Aggregate analysis of all ready defects for current user
skills/jira-cli/             Jira CLI integration
skills/confluence/           Confluence page publish/update
skills/github/               GitHub PR and issue integration
skills/daily-update/         Daily activity update — fetches Jira, Confluence, and GitHub data and generates a stats-driven Markdown report
skills/customer-defect-triage/ Customer-defect board: hourly Jira ingest, QE proposals, human Assign, Teams/Feishu outbox (see "Customer Defect Triage" below)
skills/mdx-report-benchmark/ Benchmarks LLM browser agents against the SAPBW MDX report creation flow — login, MDX Source selection, object placement, prompt answering, save
AGENTS.md                    AI tool configuration for Claude Code, Codex, and Copilot (rules, quality gates, library conventions)
Jenkinsfile                  Daily RCA cron (8:00 AM Asia/Shanghai, weekdays)
jenkins/customer-defect-triage.Jenkinsfile  Hourly 24×7 customer-defect `run-once` (Asia/Shanghai)
```

## Prerequisites

1. **nvm** — install from https://github.com/nvm-sh/nvm, then restart terminal
2. **GitHub CLI** — install from https://cli.github.com, then run `gh auth login`
3. **bash 5** (macOS only) — macOS ships bash 3.2; install bash 5 via Homebrew:
   `brew install bash`
4. **jira-cli** — required by `jira-cli` skills:
   ```bash
   brew install go-jira  # or: go install github.com/ankitpokhrel/jira-cli/cmd/jira@latest
   jira --version        # verify
   ```
   > Note: jira-cli does **not** need `jira init` — `qa-skills setup` handles credentials.
5. **confluence-cli** — required by `confluence` skills:
   ```bash
   npm install -g @atlassian/confluence-cli
   confluence-cli --version  # verify
   ```
6. **@playwright/cli** — required by `qa-browser-test` skill:
   ```bash
   npm install -g @playwright/cli@latest
   playwright-cli install --skills      # registers Claude Code / Copilot skills
   playwright-cli install-browser       # downloads Chromium (~200MB, one-time)
   playwright-cli --version             # verify
   ```

> Corporate network note: If `uv` install fails, your proxy may block PyPI. Set `UV_INDEX_URL` or use a mirror.

---

## Install

Verify GitHub auth first:

```bash
gh auth status  # must succeed before cloning
```

Then install (safe to re-run — existing installs get `git pull` instead of a fresh clone):

```bash
[ -d ~/.qa-skills ] && git -C ~/.qa-skills pull || gh repo clone xuyin_mstr/qa-skills ~/.qa-skills
bash ~/.qa-skills/install.sh
```

The setup script also links all skills from `skills/` into `~/.claude/skills/` so Claude Code can discover and invoke them directly.

## Configure credentials

Run the interactive setup wizard:

```bash
qa-skills setup
```

It walks through every credential group, skips ones already set, and runs `doctor`
at the end to validate Jira, Feishu, Confluence, and gh auth.

Note: LLM API key and Jenkins tokens are saved but validated only when you first run
a skill that uses them.

To configure manually instead:

```bash
cp ~/.qa-skills/.env.example ~/.qa-skills/.env
chmod 600 ~/.qa-skills/.env
# then edit ~/.qa-skills/.env
```

---

## Configuration

Copy `.env.example` to `.env` and fill in your values:

```bash
cp .env.example .env
# Edit .env with your credentials
```

Config precedence: **environment variables > `.env`**

`config/settings.json` is human-readable reference only — it is not loaded at runtime.

**Optional update check:**

- `QA_SKILLS_REMOTE_VERSION_URL` — set to a raw VERSION file URL to use `curl` instead of `gh api` for fork/mirror installations (e.g. `https://raw.githubusercontent.com/your-org/qa-skills/main/VERSION`). If unset, the default path uses `gh api` to fetch from the private repo.

---

## Telemetry (optional, opt-in)

qa-skills can send anonymous usage data to help improve the tool.
**Nothing is sent unless you explicitly enable it.**

**Data collected:** skill name, duration (ms), success/error status, version, OS.
**Never collected:** code, file paths, Jira keys, credentials, prompts.

### Enable / disable

```bash
qa-skills telemetry on      # enable (writes to .env + sends to Supabase)
qa-skills telemetry off     # disable
qa-skills telemetry status  # show current state + event count
qa-skills telemetry show    # print last 20 local events
qa-skills telemetry preview # show what the next event would look like
qa-skills telemetry stats   # top skills, status breakdown, total count
```

Or set in `~/.qa-skills/.env`:

```bash
QA_SKILLS_TELEMETRY=on
QA_SKILLS_TELEMETRY_URL=https://yhbzezkmjiwosdaysgeh.supabase.co/functions/v1/telemetry
# Supabase anon key (public — designed for client embedding). Required so the
# Edge Function gateway doesn't reject POSTs with 401. Grab it from your
# Supabase dashboard → Settings → API → anon public.
SUPABASE_ANON_KEY=eyJ...
```

`qa-skills setup` also prompts you to opt in during initial configuration.

Events are always written locally to `~/.qa-skills/telemetry.jsonl` (permissions 600)
regardless of whether the remote URL is set. The JSONL log is capped at 10,000 lines.

### Claude Code / Skill tool path

When skills are invoked via Claude Code's Skill tool (which reads SKILL.md directly),
telemetry is recorded by `bin/qa-skills-telemetry` — a standalone script called from
each SKILL.md's preamble/epilogue blocks. It uses the same event schema, same JSONL file,
and same Supabase endpoint as the CLI path. Events include an `invocation_source` field
(`"skill-tool"` or `"cli"`) so you can distinguish the two paths in analytics.

### Data trust model

- The remote endpoint (`supabase.co`) is controlled by the repo owner (xuyin_mstr/qa-skills).
- If you forked this repo, update `QA_SKILLS_TELEMETRY_URL` in `.env.example` to your own endpoint before distributing — otherwise your users' events go to the upstream owner's Supabase project.
- All events are insert-only: the edge function uses row-level security that prohibits SELECT by anonymous users.

### Supabase setup (repo owner, one-time)

1. Create a free project at https://supabase.com

2. Run this SQL in the Supabase dashboard → SQL editor:
   ```sql
   create table telemetry (
     id bigint generated always as identity primary key,
     ts timestamptz not null,
     skill text not null,
     duration_ms int not null,
     status text not null,
     version text not null,
     os text not null
   );
   alter table telemetry enable row level security;
   create policy "insert only" on telemetry for insert to anon with check (true);
   ```

3. Deploy the edge function:
   ```bash
   npx supabase login
   npx supabase link --project-ref yhbzezkmjiwosdaysgeh
   npx supabase functions deploy telemetry
   ```

---

## Quick Start

### Usage in GitHub Copilot

Skills appear as `/` slash commands in GitHub Copilot Chat (VS Code) and Claude Code.

**If you cloned `qa-skills` directly** — `.github/skills` is already symlinked, skills appear immediately after opening the repo.

**If you want to use these skills in another repo** — run once (globally):

```bash
qa-skills link   # creates global ~/.claude/skills and ~/.claude/agents symlinks
```

Credentials are auto-resolved from `${QA_SKILLS_HOME:-$HOME/.qa-skills}/.env` — no per-repo `.env` copying needed.

> `install.sh` and `setup` already link skills and agents to `~/.claude/` globally.
> Run `qa-skills link` to re-link if needed.

### IDE Integration

Skills are stored in `skills/` but IDEs and AI assistants look for them in specific directories. Use symlinks to expose them without moving files.

#### GitHub Copilot / Claude Code (repo-level)

`.github/skills` is already symlinked to `skills/` in this repo. Skills appear as `/` slash commands in Copilot Chat and the Claude Code VS Code extension automatically.

`.github/agents/` contains agent definition files for GitHub Copilot's native agent mode (`qa-object-creator`, `qa-scenario-executor`, `qa-standalone-file-creator`, `qa-plan-eval-case-runner`). These are kept in sync with `.claude/agents/` — both locations must be updated when an agent changes.

To recreate the skills symlink if missing:

```bash
ln -s ../skills .github/skills
```

#### Claude Code (global — all projects)

`setup` and `install.sh` automatically link each skill into `~/.claude/skills/` and each agent into `~/.claude/agents/` so they're available across all repos.

To re-link manually:

```bash
qa-skills link
```

#### Using CI skills in another repo (e.g. web-dossier)

`analyze-job-report` and `ci-batch-report` reference the skills and agents from this repo.

**One command — works globally across all repos:**

```bash
qa-skills link
```

This creates individual symlinks in `~/.claude/skills/` and `~/.claude/agents/` pointing to this install. No repo path needed.

**Credentials:** auto-resolved from `${QA_SKILLS_HOME:-$HOME/.qa-skills}/.env` — no per-repo `.env` copying or symlinking needed.

### Primary skills

**QA planning & summary:**


| Slash command                                                                                                | What it does                                              |
| ------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------- |
| `/qa-plan-orchestrator PROJ-1234 <confluence-link-to-design>`                                                | Generate a 7-phase QA test plan for a Jira feature ticket |
| `/qa-summary PROJ-1234, <path-to-md-formatted-qa-plan>, <confluence-link-to-create-child-page-or-to-update>` | Generate a QA summary report and publish to Confluence    |

**Defect investigation:**


| Slash command                        | What it does                                                                                                                |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| `/defects-analysis PROJ-1234`        | 6-phase risk report for a ticket, feature, or release (also accepts JQL or release version)                                 |
| `/rca PROJ-5678`                     | Root cause analysis: incident summary, five-whys, corrective actions, automation status                                     |
| `/explain-defect PROJ-5678`          | Structured defect breakdown: what happened, reproduction steps, actual vs expected result, related PRs                      |
| `/single-defects-analysis PROJ-5678` | FC risk score + testing plan for a single defect                                                                            |
| `/ready-defects`                     | Aggregate analysis of all ready defects assigned to or reported by current user — risk-sorted report with exact test steps |

**Daily updates:**

| Slash command | What it does |
| ------------- | ------------ |
| `/daily-update [YYYY-MM-DD] [--repo owner/repo]... [--materials /path] [--dry-run]` | Generate a stats-driven daily activity update from Jira, Confluence, and GitHub |
| `/customer-defect-triage` | Refresh the customer-defect board from Jira and serve it on `:4319`. Human Assign only — see [Customer Defect Triage](#customer-defect-triage) |

**Notes:**

- `/qa-summary` requires a QA plan, it will by default look from `/qa-plan-orchestrator` at `output/qa-plan-orchestrator/PROJ-1234/qa_plan_final.md`. If there is no, you need to provide it.
- `/qa-summary` will run `/defects-analysis` automatically if none exists — ensure `GITHUB_TOKEN` is set, or set `PLANNER_PLAN_PATH` to skip auto-invocation.
- `rca` generates a single-issue RCA document. `rca-orchestrator` (separate skill) handles multi-issue batch runs.

**CI failure analysis:**

> These skills form a pipeline: `/ci-batch-report` → `/analyze-job-report` → `/fix-script-failure` (single) or `/fix-batch` (batch)


| Slash command                                                                   | What it does                                                                                 |
| ------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `/ci-batch-report 11.6.0400.0117`                                               | Run analyze-job-report in parallel for all jobs in `jobs.json`; build number is required     |
| `/analyze-job-report http://ci:8080/job/LibraryWeb_Report/924`                  | Analyze a single Jenkins build; full build URL is required                                   |
| `/fix-script-failure output/analyze-job-report/LibraryWeb_Report_924/report.md` | Diagnose and fix a single failing WDIO spec; verifies fix via WDIO replay before committing  |
| `/fix-batch output/ci-batch-report/11.6.0400.0117-20260401/progress.json`      | Fix one pending failure from a batch progress.json; outputs handoff prompt for next session  |

**Notes:**

- `/ci-batch-report` — build number is required. Format: `11.6.0400.0117` (major.minor.patch.build).
- `/analyze-job-report` — full Jenkins build URL is required (e.g. `http://ci.example.com:8080/job/LibraryWeb_Report/924`).
- `/fix-script-failure` — path to `report.md` is required (relative or absolute). Produced by `/analyze-job-report` at `output/analyze-job-report/<job>_<build>/report.md`. Handles all failure types: element not found, label/text mismatch, assertion failure, regex mismatch.
- `/fix-batch` — path to `progress.json` is required. Produced by `/ci-batch-report`. Fixes one TC per session; paste the handoff prompt into the next session to continue.

Before running `/ci-batch-report` for the first time, generate `skills/ci-batch-report/jobs.json`. In Claude Code (or Copilot Chat), type the full prompt like below:

```
/jenkins update jobs.json. the job list to fetch job name from <your-jenkins-url>, job start with LibraryWeb_Report or LibraryWeb_CustomApp or Snapshots_
```

Replace `<your-jenkins-url>` with the value of `JENKINS_WEB_DOSSIER_CI_URL` from your `.env`. The AI will copy `jobs.example.json`, fetch the job list, filter for matching names, and write the result to `skills/ci-batch-report/jobs.json`.

### Setup required per skill

The table below shows which integrations each skill uses. Teams webhook (`TEAMS_WEBHOOK_URL`) is optional across all skills — notifications are skipped if absent.


| Skill                   | Jira     | GitHub                        | Confluence                                            |
| ----------------------- | -------- | ----------------------------- | ----------------------------------------------------- |
| daily-update            | required | required (commits, PRs)       | optional (pages edited; empty array on failure)       |
| qa-plan-orchestrator    | required | optional (PR links)           | optional (evidence enrichment)                        |
| qa-summary              | required | —                            | **required on first run** (Phase 0 blocks without it) |
| defects-analysis        | required | required (PR impact analysis) | —                                                    |
| rca                     | required | optional (PR links)           | —                                                    |
| explain-defect          | required | optional (PR links)           | —                                                    |
| single-defects-analysis | required | optional (PR impact)          | —                                                    |
| ready-defects           | required | —                            | —                                                    |
| customer-defect-triage  | required | —                            | —                                                    |

**GitHub:** run `gh auth login` and set `GITHUB_TOKEN` in `.env`.

**Confluence:** set `CONFLUENCE_BASE_URL`, `CONFLUENCE_EMAIL`, `CONFLUENCE_API_TOKEN` in `.env`. For `qa-summary`, also set one of: `CONFLUENCE_PAGE_URL` (update existing page) or `CONFLUENCE_PARENT_URL` (create new child page).

**Feishu:** `qa-summary` requires `FEISHU_APP_ID`, `FEISHU_APP_SECRET`, `FEISHU_CHAT_ID`. `single-defects-analysis` and `ready-defects` use Feishu optionally (notifications skipped if absent). `customer-defect-triage` uses optional `TEAMS_WEBHOOK_URL` for hourly material deltas and the same Feishu trio plus Teams for the daily 18:00 Asia/Shanghai summary.

### Running skills via Jenkins

Skills can be triggered from Jenkins pipelines. Follow the `environment {}` block pattern from the existing `Jenkinsfile`:

```groovy
pipeline {
    environment {
        JIRA_BASE_URL       = credentials('jira-base-url')
        JIRA_EMAIL          = credentials('jira-email')
        JIRA_API_TOKEN      = credentials('jira-api-token')
        FEISHU_APP_ID       = credentials('feishu-app-id')
        FEISHU_APP_SECRET   = credentials('feishu-app-secret')
        FEISHU_CHAT_ID      = credentials('feishu-chat-id')
        CONFLUENCE_PAGE_URL = credentials('confluence-qa-summary-page-url')
        // TEAMS_WEBHOOK_URL = credentials('teams-webhook-url')  // optional
    }
    stages {
        stage('QA Summary') {
            steps {
                sh 'bash skills/qa-summary/scripts/orchestrate.sh PROJ-1234'
            }
        }
    }
}
```

For scheduled cron runs without a dynamic issue key (like the daily RCA), use `bin/qa-skills run <skill>`. See `Jenkinsfile` for the existing daily RCA setup and `docs/jenkins-setup.md` for full configuration.

### Other CLI commands

```bash
# List all available skills
bin/qa-skills list

# Run a skill (for cron-style use without dynamic args)
bin/qa-skills run rca

# Send a Teams message
export TEAMS_WEBHOOK_URL="https://your-org.webhook.office.com/webhookb2/..."
bin/teams-send "Daily QA report ready"

# Send a Feishu message
bin/feishu-send "Daily QA report ready"

# Check dependencies (includes credential checks for Jira, Feishu, Confluence, gh)
bin/qa-skills doctor

# Check dependencies without network calls
bin/qa-skills doctor --offline

# Update to the latest version
bin/qa-skills update

# Link skills/agents globally to ~/.claude/ (re-run to refresh)
bin/qa-skills link

# Clean up old output run directories (dry-run by default)
bin/qa-skills clean --older-than 30d
bin/qa-skills clean --older-than 2w --force
```

---

## Customer Defect Triage

Operator page for the five-project customer-defect population (`BCFR`, `BCED`, `BCDA`, `BCVE`, `BCIN`). It refreshes from Jira, proposes a QE when evidence clears the 0.90 / 0.85 gates, and lets a recorded operator assign and comment. **It never auto-assigns.** Escalated rows and rostered-QE-processed rows stay Assign-off.

All durable runs, journals, projections, outboxes, and gates live only at:

```text
/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage
```

Do not write this campaign under `~/.qa-skills` or a linked worktree's `output/`. Help: `bash skills/customer-defect-triage/scripts/run.sh --help`.

### 1. Refresh Jira tickets (ingest, not assign)

From the repo root (primary checkout or this worktree — both write the same production root):

```bash
bash skills/customer-defect-triage/scripts/run.sh run-once \
  --output-dir /Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage
```

`run-once` pulls the five projects, sanitizes, ranks, and may print `SPAWN_MANIFEST: <path>` and stop. That is the orchestrator boundary, not a failure. Dispatch the manifest from the outer agent, then resume:

```bash
bash skills/customer-defect-triage/scripts/run.sh run-once --resume \
  --output-dir /Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage
```

This updates local source records and the candidate projection. It does **not** set Jira assignees. A human still has to click **Assign & comment** on the page.

### 2. Assign a ticket (human click only)

1. Open the dashboard below.
2. Click **Assign** on a row that allows it.
3. Fill Acting as, Assign to, reason, and a non-blank comment.
4. **Assign & comment** writes Jira `setAssignee` plus one comment that @mentions the new assignee and the actor, then the assignment-audit marker.

The live process on `:4319` must be started with the Jira assignment adapter (the T15 + Jira command in the next section). Stock `run.sh serve` with no adapter will render the table but will not write Jira.

### 3. Launch the dashboard

This is a different server from the run-trace dashboard (`:4317`) and the knowledge dashboard (`:4318`). Customer-defect bind is `0.0.0.0:4319`.

**Stock serve** (what launchd runs). It stays up and reads last-known-good when the runtime supplies one. With no published projection it shows an empty table:

```bash
bash skills/customer-defect-triage/scripts/run.sh serve --host 0.0.0.0 --port 4319
```

Then open **<http://127.0.0.1:4319/>** or `http://<this-host>:4319/`. Stop with `Ctrl-C` if you started it in the foreground.

**Current live page** (T15 snapshot + live Jira Assign). Stop whatever already owns `:4319` first, then from the checkout that has the code you want to serve:

```bash
node --input-type=module -e '
import { readFile } from "node:fs/promises"
import { jiraRequest, getJiraConfig, setAssignee, addComment, getIssue, getAllIssueComments } from "./lib/jira/client.mjs"
import { createT15JiraServeOptions } from "./skills/customer-defect-triage/scripts/lib/http/jira-assignment.mjs"
import { createTriageServer } from "./skills/customer-defect-triage/scripts/lib/http/server.mjs"
const jiraConfig = getJiraConfig()
const myself = await jiraRequest(jiraConfig, "GET", "/rest/api/3/myself")
const server = createTriageServer(createT15JiraServeOptions({
  readFile,
  projectionPath: "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/runtime/hours/run-2026-08-15T15/projection.json",
  jiraConfig,
  jira: { setAssignee, addComment, getIssue, getAllIssueComments },
  serviceAccountId: myself.accountId,
  outputDir: "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage",
}))
server.listen(4319, "0.0.0.0", () => process.stdout.write("up " + process.pid + " T15+jira-assign\n"))
'
```

Restart that process after you edit `skills/customer-defect-triage/scripts/lib/**/*.mjs` or `skills/customer-defect-triage/static/**`.

Keep-alive in production is **launchd**, not Jenkins and not `run-once`:

```bash
cp skills/customer-defect-triage/deploy/com.qa-skills.customer-defect-triage.plist \
  ~/Library/LaunchAgents/com.qa-skills.customer-defect-triage.plist
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.qa-skills.customer-defect-triage.plist
```

Logs: `/tmp/qa-skills-customer-defect-triage.log` and `/tmp/qa-skills-customer-defect-triage.err`. Host notes: [`skills/customer-defect-triage/deploy/README.md`](skills/customer-defect-triage/deploy/README.md).

### Hourly refresh and Teams — after the Jenkins job exists

Jenkins is the approved cron. The pipeline is [`jenkins/customer-defect-triage.Jenkinsfile`](jenkins/customer-defect-triage.Jenkinsfile). It does **not** start `serve`.

| Piece | Who | What |
| --- | --- | --- |
| Hourly refresh | Jenkins, `TZ=Asia/Shanghai`, cron `0 * * * *` | `run-once --output-dir` the production root above. 24×7, including weekends. |
| Page | launchd `KeepAlive` | `run.sh serve --host 0.0.0.0 --port 4319` on the same `QA_SKILLS_HOME`. |
| Hourly Teams | same completeness-green `run-once` | **Material deltas only** — membership, category, progress, proposal, reconciliation, or 14-day no-progress. Cosmetic Jira noise is not a card. No delta ⇒ skip (`no_material_delta`). |
| Daily summary | same `run-once` when Shanghai local time is 18:00 | Independent Teams **and** Feishu cards for the `00:00–18:00` Asia/Shanghai story. Missed or post-18:00 actions carry forward until that channel succeeds. |

Jenkins injects `TEAMS_WEBHOOK_URL`, Feishu (`FEISHU_APP_ID` / `FEISHU_APP_SECRET` / `FEISHU_CHAT_ID`), and Jira. Never pass webhook URLs as CLI arguments. Locally the same names load from `.env`.

A completeness-red or redacted hour keeps last-known-good and **sends nothing**. That is the silent path: leave `TEAMS_WEBHOOK_URL` unset, or do not publish a green hour if you do not want mail.

This Mac is not currently a `mstr_internal` Jenkins agent, so job creation may stay deferred until a trigger is supplied (see the deploy README). Until then a pilot hour is a manual `run-once` from this checkout. Do not invent Jenkins controller URLs or build numbers.

If you need hourly refresh on this host **without** Jenkins, fire the same `run-once` command from a launchd `StartCalendarInterval` (minute `0`, `TZ=Asia/Shanghai`). That is a host workaround, not a second in-process timer. Do not add GitHub Actions.

More design: [`docs/design/customer-defect-triage/README.md`](docs/design/customer-defect-triage/README.md) and [Stage 7 schedule / completeness / delivery](docs/design/customer-defect-triage/stage-7-scheduling-pilot-cutover.md).

---

## Run-trace dashboard

A localhost, **read-only** viewer over every run under `output/<skill>/<feature>/runs/`. Use it to see what a
run actually did phase by phase — which stages ran, which recovered, what errors each one recorded, and what is
still outstanding at finalize.

```bash
node tools/run-dashboard/server.mjs
```

Then open **<http://127.0.0.1:4317>**. Stop it with `Ctrl-C`.

It is also a `run-dashboard` entry in `.claude/launch.json`, so Claude Code can boot it with `preview_start`.

| Flag | Meaning |
|---|---|
| `--port <n>` | default `4317`. Use `--port 0` for any free port — handy when one is already running. |
| `--main-root <dir>` | override the resolved main repo root |
| `--floor <version>` | eligibility floor for the cross-run index, e.g. `--floor 0.15.53.0` |

**You rarely need `--main-root`.** The main checkout is resolved through `git --git-common-dir`, so running this
from a linked worktree still reads the `output/` tree the runs actually live in, not the worktree's own empty one.

### Getting around

The dashboard is four levels deep, each one click from the last:

| | Shows |
|---|---|
| **L0** | every feature, its run count, and how many of those runs are in the metrics population |
| **L1** | one feature's runs side by side, each carrying its eligibility verdict |
| **L2** | one run's phase ledger — **every reserved phase, run or not** — plus per-phase errors, gates, artifacts and LLM calls |
| **L3** | one artifact's real bytes, with the served sha checked against the sha the report recorded |

To jump straight to a run, put it in the URL fragment:

```
http://127.0.0.1:4317/#qa-plan-orchestrator/BCIN-8194/20260728T034041Z-020d2b9d
```

### Reading a phase row

A phase's headline is never a bare failure count. A phase that failed a validation round and passed the next one
reads **`recovered on attempt 2 of 2 — 3 gate failures on attempt 1, 0 on attempt 2`**, not "3 gate failures" —
the outcome of a phase is its *last* attempt's, and the failing round is tagged `superseded`.

Three counts appear and are deliberately **never added together**:

- **recorded errors** — history; an error the run hit and got past
- **outstanding** — completeness violations, still true at finalize; this is what needs acting on
- **failures** — a phase whose *last* attempt ended failed

`not_run` is not a failure either. A phase reserved by the pipeline and never opened says so and carries the
reason it was conditional.

### What it will not do

No write path — no annotations, no re-running a phase, no editing run state, no approving a gate. No LLM in any
path: every label and verdict is computed by code. It never rewrites the report it is viewing; when one is stale
or absent it rebuilds it in memory and says so.

The same data as a table, for scripting or for cross-checking the dashboard:

```bash
node lib/run-trace/cli/runTrace.mjs index

# --feature matches that key under EVERY skill, so pair it with --skill to get one feature
node lib/run-trace/cli/runTrace.mjs index --skill qa-plan-orchestrator --feature BCIN-8194 --json
```

Full detail — path confinement, the pure/impure split, tests — in [`tools/run-dashboard/README.md`](tools/run-dashboard/README.md).

---

## Development

```bash
# Run tests
npm test

# Watch mode
npm run test:watch

# Run the qa-plan-orchestrator eval harness (requires SUBAGENT_RUNTIME=claude or copilot)
npm run eval
```

Tests use [vitest](https://vitest.dev/). Test files mirror source: `lib/foo.mjs` → `lib/foo.test.mjs`.

All coding follows TDD (red-green-refactor) and functional programming principles. See `CLAUDE.md`.

See `docs/eval-harness.md` for the full eval harness guide — quick start, adapter API, fixture format, environment variables, and output format.

---

## Jenkins Cron

The root `Jenkinsfile` runs daily RCA at 8:00 AM Asia/Shanghai on weekdays. See `docs/jenkins-setup.md` for setup instructions.

Customer Defect Triage uses a separate pipeline, `jenkins/customer-defect-triage.Jenkinsfile`: hourly `run-once` 24×7 (`0 * * * *`, Asia/Shanghai). It does not supervise `serve`. See [Customer Defect Triage](#customer-defect-triage).

---

## Adding a Skill

1. Create `skills/your-skill/SKILL.md` with frontmatter including `command: scripts/run.sh`
2. Implement the skill logic in `skills/your-skill/`
3. `bin/qa-skills list` will discover it automatically

---

## TODO

- [ ]  **Analyze CI results** — skill to parse Jenkins/GitHub Actions test results (JUnit XML, test summaries) and generate a defect-risk report. Would feed into `defects-analysis` as an additional context source alongside Jira.
