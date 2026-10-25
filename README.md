# qa-skills

Consolidated QA skills monorepo. Invoke skills **from this checkout** so they
see this repo’s project-level CLI config and `.env`. Notifications go through
Microsoft Teams and Feishu. Jenkins runs the weekday RCA cron.

Start-here for planning through browser evidence:
[`docs/qa-plan-testing-lifecycle.md`](docs/qa-plan-testing-lifecycle.md).

## What's in here

```
bin/qa-skills                List, run, and manage QA skills
bin/strategy-test-run        Drive a strategy-test session (begin/capture-finding/finalize)
lib/run-trace/               Run observability (report reducer, cross-run index)
lib/jira/                    REST Jira client (no `jira` binary required)
tools/run-dashboard/         Run-trace / error-analysis viewer (port 4317)
tools/knowledge-dashboard/   Knowledge inventory, review center, sync (port 4318 when CDT owns 4319)
tools/qa-plan-portal/        Promoted-plan HTML viewer
skills/qa-plan-orchestrator/ QA test plan generator (8 numbered phases, 14 executed steps)
skills/qa-plan-gap-miner/    Plan comparison and cross-functional gap mining
skills/qa-browser-test/      Browser execution of a promoted QA plan
skills/strategy-test/        MicroStrategy Library/Web/BI driver used by qa-browser-test
skills/strategy-knowledge/   Local wiki the planner reads and writes
skills/jira-cli/             Jira CLI wrapper (`jira-run.sh`)
skills/confluence/           Confluence read/publish
skills/github/               GitHub via `gh`
skills/qa-wdio-fix-jobs/     Human-only: fix failing Library WDIO Jenkins jobs (oracles, not inventory)
skills/customer-defect-triage/ Customer-defect board: Jira ingest, QE proposals, human Assign (port 4319)
skills/customer-defect-trends/ Manager dashboard over the full Customer Defect population (port 4320; not :4319)
skills/customer-defect-analysis/ Gated customer-ticket repro / inspect / draft / approve-to-post (human-only)
jenkins/customer-defect-triage.Jenkinsfile  Hourly 24×7 customer-defect `run-once` (Asia/Shanghai)
AGENTS.md                    Agent rules for Claude, Codex, Copilot, and Grok
```

## Setup (project-level)

Work in this repository. Skill `command:` paths are
`bash skills/<name>/scripts/…` and only resolve from this checkout.

1. **Node** — nvm, then the version in `.nvmrc` (`nvm use`).
2. **GitHub CLI** — https://cli.github.com then `gh auth login`.
3. **bash 5** (macOS ships 3.2) — `brew install bash`.
4. **jira-cli** (go-jira):

   ```bash
   brew install go-jira   # or: go install github.com/ankitpokhrel/jira-cli/cmd/jira@latest
   jira init              # CLI profile (~/.config/.jira)
   jira --version
   ```

5. **confluence-cli**:

   ```bash
   npm install -g confluence-cli
   confluence init        # domain, email, API token → ~/.confluence-cli/config.json
   confluence spaces      # verify
   ```

6. **@playwright/cli** (qa-browser-test / strategy-test):

   ```bash
   npm install -g @playwright/cli@latest
   playwright-cli install-browser
   ```

7. **Repo `.env`**:

   ```bash
   cp .env.example .env
   chmod 600 .env
   ```

   Minimum for Jira-backed skills: `JIRA_BASE_URL`, `JIRA_API_TOKEN`, and
   `JIRA_EMAIL` (or `JIRA_USER_EMAIL`). Config precedence: **environment
   variables > `.env`**.

`bin/qa-skills doctor` checks binaries and credentials. Global
`~/.qa-skills` install and Claude skill-linking are under [Legacy](#legacy).

## Jira CLI read path

Two Jira paths exist. Do not mix them up.

**Binary path** — `bash skills/jira-cli/scripts/jira-run.sh …` then
`exec jira "$@"`. No `jira` on PATH → immediate fail. There is no REST
fallback on this path. Always use `jira-run.sh`, not bare `jira`, so
credentials load.

`.env` first-found-wins (`skills/jira-cli/scripts/lib/jira-env.sh`):

1. `JIRA_ENV_FILE`
2. skill-folder `.env`
3. repo-root `.env`
4. main-checkout `.env` (worktree-safe, via git common dir)
5. `${QA_SKILLS_HOME:-$HOME/.qa-skills}/.env`

**REST path** — `lib/jira/client.mjs` with `JIRA_EMAIL` + token. No binary.
Used by qa-plan-orchestrator Phase 0 summary, explain-defect, rca,
customer-defect-triage.

qa-plan-orchestrator **Phase 1** still requires the `jira-cli` skill / `jira`
binary.

**Project-level gotcha:** a globally linked skill invoked from another repo
uses that other CWD’s `.jira/` profile. Invoke the skill **in this repo** so
this checkout’s `.env` and `jira init` profile are what the skill sees.

## Which skills use which CLI

| Skill | jira-cli / Jira | confluence-cli | `gh` |
|---|---|---|---|
| `jira-cli` | wrapper | — | — |
| `confluence` | — | required | — |
| `github` | — | — | required |
| `qa-plan-orchestrator` | required (REST Phase 0 + Phase 1 `jira-run`) | optional design/sibling/capability | optional change-impact |
| `qa-browser-test` | — | — | optional Stage 9 `gh issue create` |
| `qa-summary` | required `jira-run.sh` | **required** publish | optional |
| `qa-plan-gap-miner` | via QPO / defects artifacts | — | — |
| `strategy-knowledge` | — | sync via `~/.confluence-cli/config.json` | — |
| `defects-analysis` | required `jira-run.sh` | — | required |
| `single-defects-analysis` | required | — | optional |
| `ready-defects` | required `search-jira.sh` | — | — |
| `explain-defect` | REST `lib/jira` | — | optional |
| `rca` / `rca-orchestrator` | REST and/or `jira-run.sh` | — | optional PRs |
| `fix-tracker` | `jira-run.sh` | — | `gh pr` / `gh api` |
| `customer-defect-triage` | REST `lib/jira` | — | — |
| `customer-defect-analysis` | required `jira-run.sh` | — | — |
| `qa-wdio-fix-jobs` | — | — | optional; Jenkins via `jenkins.mjs` |

**GitHub:** `gh auth login`. Set `GITHUB_TOKEN` in `.env` when a skill needs
the API token as well as the CLI.

**Feishu:** qa-plan-orchestrator Phase 7 and qa-summary need `FEISHU_APP_ID`,
`FEISHU_APP_SECRET`, `FEISHU_CHAT_ID`. Teams is optional (`NOTIFY_TEAMS=true`
+ `TEAMS_WEBHOOK_URL`). `customer-defect-triage` uses optional
`TEAMS_WEBHOOK_URL` for hourly material deltas and the same Feishu trio plus
Teams for the daily 18:00 Asia/Shanghai summary.

## Skill collaboration

Normal direction: **evidence → source plan → frozen execution identity →
browser run → durable results → reviewed learning**.

| Skill | Owns | Handoff |
|---|---|---|
| [`qa-plan-orchestrator`](skills/qa-plan-orchestrator/README.md) | Evidence-led plan (8 numbered phases 0–7; 14 executed steps including 0.5, 2.5, 4a/4c/4b/4.5, 5a/5b) | `output/qa-plan-orchestrator/<KEY>/qa_plan_final.md`, optional `qa_execution_contract.json` and `objects_to_create.json` |
| [`strategy-knowledge`](skills/strategy-knowledge/SKILL.md) | Wiki the planner reads in Phase 0 and writes after finalization | `knowledge/` articles |
| [`qa-plan-gap-miner`](skills/qa-plan-gap-miner/SKILL.md) | Plan-vs-plan comparison and XF gap drafts | `plan_vs_plan_report.md` / `gap_findings.json` (human review before publish) |
| [`qa-browser-test`](skills/qa-browser-test/README.md) | Approval-gated browser execution of a supplied plan | frozen coverage manifest, per-unit results |
| [`strategy-test`](skills/strategy-test/README.md) | MicroStrategy Library / Web / BI driver | topic files loaded lazily by qa-browser-test |

Commands:

```bash
bash skills/qa-plan-orchestrator/scripts/run.sh BCIN-1234
bash skills/qa-browser-test/scripts/run.sh --qa-plan output/qa-plan-orchestrator/BCIN-1234/qa_plan_final.md --request-file /tmp/operator-request.txt
```

Every production run is a `SPAWN_MANIFEST:` loop. Forward each entry’s task
unchanged, write the declared output, resume the same skill.

## Subagent invoke rules

Scripts never pick a model. They emit `SPAWN_MANIFEST:` and stop. The parent
dispatches by `agentName`.

| Runtime | How to spawn | Model / effort |
|---|---|---|
| Claude / Copilot | `runSubagent({ agentName, prompt: task })` | `.github/agents` ≡ `.claude/agents` pin `haiku` / `sonnet` / `opus`. Honored only when invoked by name. |
| Codex | matching `.codex/agents/<name>.toml` | No `model` (ADR 0038): `haiku`/`sonnet`/`opus` → effort low/medium/high; model from the operator's Codex config or parent session. See [`docs/reference/codex-subagent-dispatch.md`](docs/reference/codex-subagent-dispatch.md). |
| Grok | `spawn_subagent({ subagent_type: agentName, prompt: task })` | Inherit the parent session. Pass `model` only if the parent slug is `grok-4.5` or `grok-4.6`. Never pass Claude/Codex slugs. Do not set thinking effort. See [`docs/reference/grok-subagent-dispatch.md`](docs/reference/grok-subagent-dispatch.md). |

`qa-capability-summarizer` and `qa-capability-draft-resolver` stay on the
hardened (zero-tool) path. Do not send them through unconstrained Codex or
Grok children.

`SUBAGENT_RUNTIME` is `copilot` or `claude` only. Do not set it to `codex`
or `grok`.

## Dashboards

**Run-trace / error analysis** — every run under `output/<skill>/<feature>/runs/`,
phase ledger, artifacts, LLM identity.

```bash
node tools/run-dashboard/server.mjs
```

Open http://127.0.0.1:4317. Detail: [`tools/run-dashboard/README.md`](tools/run-dashboard/README.md).

**Knowledge inventory** — inventory, review center, Confluence sync,
evaluations, golden plans.

```bash
bash skills/strategy-knowledge/scripts/run.sh dashboard
```

Open http://127.0.0.1:4318 when customer-defect `serve` owns `:4319`
(see [`skills/customer-defect-triage/deploy/README.md`](skills/customer-defect-triage/deploy/README.md)).
Otherwise the knowledge dashboard still defaults to `:4319`.
Detail: [`tools/knowledge-dashboard/README.md`](tools/knowledge-dashboard/README.md).

**Customer Defect Triage** — five-project board, QE proposals, human Assign.
Bind is `0.0.0.0:4319`. Operator usage is in
[Customer Defect Triage](#customer-defect-triage).

**qa-plan-portal** — HTML viewer for promoted plans (`tools/qa-plan-portal/`).
Published service; local publish via that folder’s `publish.sh`.

Both dashboards resolve the **primary** checkout (`resolveMainRepoRoot`). A
linked worktree or a standalone Grok/Codex/Claude managed clone is not the
data root.

## Benchmarks

**qa-plan-orchestrator** — operator manual
[`skills/qa-plan-orchestrator/docs/BENCHMARKS.md`](skills/qa-plan-orchestrator/docs/BENCHMARKS.md)
and map [`skills/qa-plan-orchestrator/docs/benchmark-map.html`](skills/qa-plan-orchestrator/docs/benchmark-map.html).

Offline (from repo root):

```bash
npm run eval:capability-acquisition
npm run eval:capability-article
npm run eval:defect-recall
npm run eval:execution-contract-shadow
npm run eval:feature-decision
npm run eval:phase2_5-integration
npm run eval:sibling-retrieval
npm run eval:wiki-retrieval
npm run check:fixtures
```

Live LLM eval (`SUBAGENT_RUNTIME=claude npm run eval`) is still incomplete
(stale fixtures; needs an authenticated Claude session).

**qa-browser-test** — deterministic T1:

```bash
node skills/qa-browser-test/benchmarks/t1.mjs
```

Live pipeline eval is deferred unless `QA_BROWSER_EVAL_LIVE=1`. T2 is blocked
(see `docs/2026-06-11-qa-browser-phase2-oracle/SKIPPED.md`).

## Primary skills

**QA planning & execution:**

| Slash command | What it does |
|---|---|
| `/qa-plan-orchestrator PROJ-1234 <confluence-link-to-design>` | Generate an 8-phase QA test plan for a Jira feature ticket |
| `/qa-browser-test --qa-plan <path> --request-file <path>` | Execute a promoted plan in the browser |
| `/qa-plan-gap-miner PROJ-1234` | Mine plan/defect gaps into draft XF articles |
| `/qa-summary PROJ-1234, <path-to-qa-plan>, <confluence-link>` | QA summary report; publish to Confluence |

**Defect investigation:**

| Slash command | What it does |
|---|---|
| `/defects-analysis PROJ-1234` | Risk report for a ticket, feature, or release |
| `/rca PROJ-5678` | Root cause analysis |
| `/explain-defect PROJ-5678` | Structured defect breakdown |
| `/single-defects-analysis PROJ-5678` | FC risk score + testing plan |
| `/ready-defects` | Ready defects for the current user |
| `/customer-defect-analysis BCFR-5960` | Gated repro / inspect / draft / approve-to-post for one customer ticket. Human-only — see [Customer Defect Analysis](#customer-defect-analysis) |
| `/customer-defect-triage` | Refresh the customer-defect board from Jira and serve it on `:4319`. Human Assign only — see [Customer Defect Triage](#customer-defect-triage) |
| `/customer-defect-trends` | Manager dashboard over the full Customer Defect population on `:4320`. Not the `:4319` triage board — see [Customer Defect Trends](#customer-defect-trends) |

**Library WDIO CI (start from a web-dossier session):**

| Slash command | What it does |
|---|---|
| `/qa-wdio-fix-jobs` | Extract failed Library WDIO Jenkins jobs, plan probe oracles, then local + CI multi-run. Human-only — see [qa-wdio-fix-jobs](#qa-wdio-fix-jobs) |

`/qa-summary` defaults to `output/qa-plan-orchestrator/PROJ-1234/qa_plan_final.md`
and will run `/defects-analysis` if none exists (`GITHUB_TOKEN` required, or
set `PLANNER_PLAN_PATH` to skip).

### Other CLI commands

```bash
bin/qa-skills list
bin/qa-skills run rca
bin/qa-skills doctor
bin/qa-skills doctor --offline
bin/qa-skills update
bin/qa-skills clean --older-than 30d
bin/teams-send "Daily QA report ready"    # needs TEAMS_WEBHOOK_URL
bin/feishu-send "Daily QA report ready"
```

Jenkins pipelines follow `docs/jenkins-setup.md`. The `Jenkinsfile` runs
daily RCA at 8:00 AM Asia/Shanghai on weekdays. Customer Defect Triage uses
`jenkins/customer-defect-triage.Jenkinsfile` for hourly `run-once`.

## QA progress daily report

The `daily` operation builds one read-only QA progress report from a fixed
trailing 24-hour window. It stores the model, local HTML/assets, provenance,
confirmation data, manifest and complete HTML ZIP beneath the primary checkout:
`output/qa-progress/daily/runs/<runId>/`. Extract the ZIP, then serve only its
`reports` directory for a reliable local review:

```bash
python3 -m http.server 8765 --bind 127.0.0.1 \
  --directory <extracted-run>/reports
```

Open `http://127.0.0.1:8765/index.html`. The page uses local assets and makes no
external requests. The daily operation uses only these sources:
`automation-prs`, `ai-closes`, `ai-close-candidates`, `ai-labels`,
`ai-label-candidates`, `ai-verify-pass`, `ai-verify-failed`,
`ai-verify-blocked`, and `qa-plans`. It leaves broad `customer-rca` and
`feature-obligations` use in existing general and weekly collection.

```bash
bash skills/qa-progress/scripts/run.sh daily \
  --input "output/qa-progress/daily/requests/<runId>.json" \
  --main-root <primary-checkout> \
  [--source-package <sanitized-source-package.json>]
```

Capture execution instant `T` once and choose one stable `runId`. Save the
invocation JSON at `output/qa-progress/daily/requests/<runId>.json` and reuse
that exact request on ordinary non-conflict artifact retries. The CLI owns the
internal `context/request.json` and request hash beneath the run package; the
invocation file lives outside it.

Feature testing uses TC Summary counts: handled = total − notRun (pass + fail +
blocked), succeeded = pass, failed = fail, blocked = blocked. The row is labelled
TC. Running/paused runs contribute their known TC counts; in-progress runs are
counted separately in runs. Quality shows defect-candidate true/false/awaiting
counts separately from the TC failure total. Missing or invalid summaries remain
partial or unavailable.

The request fixes `runId`, `now` (the actual run instant), `actor`, `principal`
and configured `sources`; `scheduledAt` is optional. The operation uses
`[now - 24 hours, now)` and displays the bounds in Asia/Shanghai. `--main-root`
must identify the primary checkout so a temporary worktree never becomes the
production data root. Use a sanitized source package for offline replay. The
daily operation does not narrow or replace broad historical `collect` behavior.
Partial or unavailable sources remain explicit in the saved report; unknown
metrics are not treated as zero. For ordinary non-conflict artifact failures,
retry the same `runId` with the unchanged request to resume its saved package
without recollecting or creating a new identity.

`DAILY_CANDIDATE_CONFLICT` and `DAILY_BATCH_RECOVERY_CONFLICT` are intentional
preservation refusals (exit 3), including unverifiable intent or a foreign
canonical advance. Preserve the old run and newer facts and answers; never
force the historical snapshot or rewrite facts. Report the conflict and inspect
`output/qa-progress/daily/runs/<runId>/ledger/status.json`. The public response
keeps `save.status: unknown` because earlier writes may already exist. When
appropriate, start a fresh run at current T with a new runId and a new request
file at `output/qa-progress/daily/requests/<runId>.json`. There is no automatic
retry loop or migration for these conflicts.

For the Reporter sequence, schedule transition, delivery order and write
restrictions, read [the canonical daily Reporter instructions](skills/qa-progress/references/daily-reporter.md).

## qa-wdio-fix-jobs

Human-only loop for **failed Library WDIO Jenkins jobs**. Change oracles (named-probe
order/presence, chrome/panel shots) instead of freezing today's library inventory.
Do not auto-start from a topic match.

**Start it from a web-dossier session** (the WDIO worktree), not from a qa-skills-only
chat:

```
/qa-wdio-fix-jobs
jobs: LibraryHomePage_WDIO, ColorThemeDark_WDIO
exclude: LibraryE2E_Language_WDIO
```

`bin/qa-skills link` exposes the slash command in other repos. Jenkins HTTP still
runs from this checkout (`jenkins.mjs`, never curl). Spec edits stay in web-dossier.
Always POST `ExtraArgs` on retrigger, even when the stored value is empty.

Halt after the purpose/flake/oracle table until a human approves the plan. Then two
local `HEADLESS=1 --tcList` runs and two Jenkins `SUCCESS` waves with
`Branch` + `tcList` + stored `ExtraArgs`.

```bash
bin/qa-skills run qa-wdio-fix-jobs extract --console-file <path>
```

Detail: [`skills/qa-wdio-fix-jobs/SKILL.md`](skills/qa-wdio-fix-jobs/SKILL.md).

## Customer Defect Analysis

Gated investigation of **one** customer Jira defect. Four human gates: reproduce,
inspect, draft `analysis/jira-comment.md`, then post only after explicit
approve. It does not auto-post.

This is not the `:4319` customer-defect board. Do not write under
`output/customer-defect-triage`.

Output root:

```text
output/customer-defect-analysis/<ISSUE_KEY>/
```

Invoke `/customer-defect-analysis <key>` (human-only). Help:

```bash
bash skills/customer-defect-analysis/scripts/run.sh --help
```

## Customer Defect Trends

Manager dashboard over the **full** Customer Defect population (open + Done,
five projects, every Defect Release). Bind is `0.0.0.0:4320`. This is a
**different product** from Customer Defect Triage on `:4319` (In Triage
Assign board) and from the knowledge dashboard (`:4318` when CDT owns
`:4319`). Do not add a tab on `:4319`. Do not write under
`output/customer-defect-triage` or `~/.qa-skills`.

```bash
bash skills/customer-defect-trends/scripts/run.sh --help
bash skills/customer-defect-trends/scripts/run.sh refresh
bash skills/customer-defect-trends/scripts/run.sh project
bash skills/customer-defect-trends/scripts/run.sh serve --host 0.0.0.0 --port 4320
bash skills/customer-defect-trends/scripts/run.sh draft-overlays
bash skills/customer-defect-trends/scripts/run.sh export-test-planning
```

Then open **<http://127.0.0.1:4320/>** (Manager) or
`http://127.0.0.1:4320/overlay` (clerk). Chart routes read
`projections/manager.json` and `live/customer-index.json`; they never call
Jira. Customer names live only in that gitignored index and in the
projection — never on the Trends record or in `export-test-planning`.

Output root:

```text
<primary checkout>/output/customer-defect-trends
```

## Customer Defect Triage

Operator page for the five-project customer-defect population (`BCFR`, `BCED`,
`BCDA`, `BCVE`, `BCIN`). It refreshes from Jira, proposes a QE when evidence
clears the 0.90 / 0.85 gates, and lets a recorded operator assign and comment.
**It never auto-assigns.** Escalated rows and rostered-QE-processed rows stay
Assign-off.

All durable runs, journals, projections, outboxes, and gates live only at:

```text
/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage
```

Do not write this campaign under `~/.qa-skills` or a linked worktree or
standalone managed clone's `output/`. Help: `bash skills/customer-defect-triage/scripts/run.sh --help`.

### 1. Refresh Jira tickets (ingest, not assign)

From the repo root (primary checkout or a worktree — both write the same
production root):

```bash
bash skills/customer-defect-triage/scripts/run.sh run-once \
  --output-dir /Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage
```

`run-once` pulls the five projects, sanitizes, ranks, and may print
`SPAWN_MANIFEST: <path>` and stop. That is the orchestrator boundary, not a
failure. Dispatch the manifest from the outer agent, then resume:

```bash
bash skills/customer-defect-triage/scripts/run.sh run-once --resume \
  --output-dir /Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage
```

This updates local source records and the candidate projection. It does
**not** set Jira assignees. A human still has to click **Assign & comment**
on the page.

### 2. Assign a ticket (human click only)

1. Open the dashboard below.
2. Click **Assign** on a row that allows it.
3. Fill Acting as, Assign to, reason, and a non-blank comment.
4. **Assign & comment** writes Jira `setAssignee` plus one comment that
   @mentions the new assignee and the actor, then the assignment-audit marker.

The live process on `:4319` must be started with the Jira assignment adapter
(the T15 + Jira command in the next section). Stock `run.sh serve` with no
adapter will render the table but will not write Jira.

### 3. Launch the dashboard

This is a different server from the run-trace dashboard (`:4317`), the
knowledge dashboard (`:4318` when this page owns `:4319`), and Customer
Defect Trends (`:4320`). Customer-defect triage bind is `0.0.0.0:4319`.
Do not open `:4320` expecting the Assign board.

**Stock serve** (manual only). It reads last-known-good
(`manifest.json` + `generations/<id>/projection.json`) or, if none, the
latest `runtime/hours/run-*/projection.json` under the canonical output
root. It still shows an empty table if neither exists. Launchd does **not**
run this command:

```bash
bash skills/customer-defect-triage/scripts/run.sh serve --host 0.0.0.0 --port 4319
```

**Live page** (what launchd KeepAlive runs). `serve-live.sh` in Application
Support `exec`s `deploy/serve-live.mjs` from `last-projection.path` (Jira
Assign + durable journal merge). `/bin/bash` still cannot execute scripts
under `~/Documents` (TCC → exit 126). After reboot/login the page is up with
the last snapshot; freshness catches up at the next :00/:30 ingest.

```bash
bash skills/customer-defect-triage/deploy/install-refresh.sh
```

Then open **<http://127.0.0.1:4319/>** or `http://<this-host>:4319/`.
`serve-live.mjs` merges `runtime/journal/assignment.jsonl` so the Audit
journal tab survives a restart. Restart after you edit
`skills/customer-defect-triage/scripts/lib/**/*.mjs` or
`skills/customer-defect-triage/static/**` (`launchctl kickstart -k`
the KeepAlive label, or re-run the installer).

Keep-alive in production is **launchd**, not Jenkins and not `run-once`.
Logs: `/tmp/qa-skills-customer-defect-triage.log` and
`/tmp/qa-skills-customer-defect-triage.err`. Host notes:
[`skills/customer-defect-triage/deploy/README.md`](skills/customer-defect-triage/deploy/README.md).

### Hourly refresh and Teams — after the Jenkins job exists

Jenkins is the approved cron. The pipeline is
[`jenkins/customer-defect-triage.Jenkinsfile`](jenkins/customer-defect-triage.Jenkinsfile).
It does **not** start `serve`.

| Piece | Who | What |
| --- | --- | --- |
| Hourly refresh | Jenkins, `TZ=Asia/Shanghai`, cron `0 * * * *` | `run-once --output-dir` the production root above. 24×7, including weekends. |
| Page | launchd `KeepAlive` | Application Support `serve-live.sh` → `serve-live.mjs` on `0.0.0.0:4319` from `last-projection.path`. |
| Hourly Teams | same completeness-green `run-once` | **Material deltas only** — membership, category, progress, proposal, reconciliation, or 14-day no-progress. Cosmetic Jira noise is not a card. No delta ⇒ skip (`no_material_delta`). |
| Daily summary | same `run-once` when Shanghai local time is 18:00 | Independent Teams **and** Feishu cards for the `00:00–18:00` Asia/Shanghai story. Missed or post-18:00 actions carry forward until that channel succeeds. |

Jenkins injects `TEAMS_WEBHOOK_URL`, Feishu (`FEISHU_APP_ID` /
`FEISHU_APP_SECRET` / `FEISHU_CHAT_ID`), and Jira. Never pass webhook URLs
as CLI arguments. Locally the same names load from `.env`.

A completeness-red or redacted hour keeps last-known-good and **sends
nothing**. That is the silent path: leave `TEAMS_WEBHOOK_URL` unset, or do
not publish a green hour if you do not want mail.

This Mac is not currently a `mstr_internal` Jenkins agent, so job creation
may stay deferred until a trigger is supplied (see the deploy README).
Until then a pilot hour is a manual `run-once` from this checkout. Do not
invent Jenkins controller URLs or build numbers.

### Local 30-minute refresh (this Mac, until Jenkins exists)

This host is not a Jenkins agent. Until the hourly job exists, launchd
fires ingest + dashboard restart at **:00 and :30 Asia/Shanghai**
(`StartCalendarInterval`, not 1800 seconds from install). The masthead
shows Jira freshness in Asia/Shanghai (no Teams).

macOS TCC blocks `/bin/bash` from executing scripts under `~/Documents`
(exit 126). The unified helper copies both wrappers to Application Support,
seeds `last-projection.path`, bootstraps KeepAlive serve **and** the refresh
timer, and kickstarts **serve** only (`RunAtLoad` stays false on refresh so
install does not ingest):

```bash
bash skills/customer-defect-triage/deploy/install-refresh.sh
```

Each :00/:30 fire runs the Application Support copy of
`refresh-and-serve.sh`: rebuild the hour projection from live Jira, write
`last-projection.path`, then `kickstart -k` KeepAlive serve. Assignment
journal is not rewritten. Logs:
`/tmp/qa-skills-customer-defect-triage.refresh.log`.

One-shot from the repo wrapper still works interactively:

```bash
bash skills/customer-defect-triage/deploy/refresh-and-serve.sh
```

Stop the timer:

```bash
launchctl bootout gui/$(id -u)/com.qa-skills.customer-defect-triage.refresh
```

That is a host calendar-interval workaround, not a second in-process timer
and not a replacement for the approved Jenkins hourly cron. Do not add
GitHub Actions.

More design:
[`docs/design/customer-defect-triage/README.md`](docs/design/customer-defect-triage/README.md)
and [Stage 7 schedule / completeness / delivery](docs/design/customer-defect-triage/stage-7-scheduling-pilot-cutover.md).

## Run-trace dashboard (detail)

A localhost, **read-only** viewer over every run under
`output/<skill>/<feature>/runs/`. Use it to see what a run actually did
phase by phase.

```bash
node tools/run-dashboard/server.mjs
```

Then open **<http://127.0.0.1:4317>**. Stop it with `Ctrl-C`.

| Flag | Meaning |
|---|---|
| `--port <n>` | default `4317`. `--port 0` picks any free port. |
| `--main-root <dir>` | override the resolved main repo root |
| `--floor <version>` | eligibility floor for the cross-run index |

The dashboard is four levels deep: **L0** features → **L1** runs → **L2**
phase ledger (error analysis lives here) → **L3** artifact bytes.

To jump straight to a run:

```
http://127.0.0.1:4317/#qa-plan-orchestrator/BCIN-8194/20260728T034041Z-020d2b9d
```

A phase headline is never a bare failure count. Recorded errors, outstanding
completeness, and last-attempt failures are **never added together**.
`not_run` is not a failure.

The same data as a table:

```bash
node lib/run-trace/cli/runTrace.mjs index
node lib/run-trace/cli/runTrace.mjs index --skill qa-plan-orchestrator --feature BCIN-8194 --json
```

## Development

```bash
npm test
npm run test:watch
```

Tests use [vitest](https://vitest.dev/). Test files mirror source:
`lib/foo.mjs` → `lib/foo.test.mjs`. Coding follows TDD and
`CLAUDE.md` / `AGENTS.md`.

Eval harness guide: `docs/eval-harness.md`.

## Adding a Skill

1. Create `skills/your-skill/SKILL.md` with frontmatter including `command: scripts/run.sh`
2. Implement the skill under `skills/your-skill/`
3. `bin/qa-skills list` discovers it

Non-library skills linked from `.agents/skills` / `.claude/skills` are invoked only by a human (`/<name>` or `bin/qa-skills run <name>`). Agents must not start them from a topic match.

## Legacy

These still exist; they are **not** the onboarding path.

- `install.sh` / `setup` / `bin/qa-skills setup` — clone to `~/.qa-skills`,
  credential wizard, Claude skill linking.
- `bin/qa-skills link` — symlink skills and agents into `~/.claude/` for
  use from another repo. A skill invoked that way uses the *other* repo’s
  CWD and `.jira/` profile. Prefer invoking the skill in this checkout.
- `qa-skills telemetry *` — optional opt-in usage events. Nothing is sent
  unless you enable it. See `.env.example`.
