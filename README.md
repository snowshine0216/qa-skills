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
tools/knowledge-dashboard/   Knowledge inventory, review center, sync (port 4319)
tools/qa-plan-portal/        Promoted-plan HTML viewer
skills/qa-plan-orchestrator/ QA test plan generator (8 numbered phases, 14 executed steps)
skills/qa-plan-gap-miner/    Plan comparison and cross-functional gap mining
skills/qa-browser-test/      Browser execution of a promoted QA plan
skills/strategy-test/        MicroStrategy Library/Web/BI driver used by qa-browser-test
skills/strategy-knowledge/   Local wiki the planner reads and writes
skills/jira-cli/             Jira CLI wrapper (`jira-run.sh`)
skills/confluence/           Confluence read/publish
skills/github/               GitHub via `gh`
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
| `daily-update` | required `search-jira.sh` | optional | required |
| `fix-tracker` | `jira-run.sh` | — | `gh pr` / `gh api` |
| `fix-script-failure` / `fix-batch` | — | — | `gh pr create` |

**GitHub:** `gh auth login`. Set `GITHUB_TOKEN` in `.env` when a skill needs
the API token as well as the CLI.

**Feishu:** qa-plan-orchestrator Phase 7 and qa-summary need `FEISHU_APP_ID`,
`FEISHU_APP_SECRET`, `FEISHU_CHAT_ID`. Teams is optional (`NOTIFY_TEAMS=true`
+ `TEAMS_WEBHOOK_URL`).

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
| Codex | matching `.codex/agents/<name>.toml` | `haiku`/`sonnet` → `gpt-5.6-terra` + low/medium; `opus` → `gpt-5.6-sol` + high. See [`docs/reference/codex-subagent-dispatch.md`](docs/reference/codex-subagent-dispatch.md). |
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

Open http://127.0.0.1:4319. Detail: [`tools/knowledge-dashboard/README.md`](tools/knowledge-dashboard/README.md).

**qa-plan-portal** — HTML viewer for promoted plans (`tools/qa-plan-portal/`).
Published service; local publish via that folder’s `publish.sh`.

Both dashboards resolve the **main** checkout through `git --git-common-dir`,
so a linked worktree still reads the durable `output/` tree.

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

**CI failure analysis:** `/ci-batch-report` → `/analyze-job-report` →
`/fix-script-failure` or `/fix-batch`.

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
daily RCA at 8:00 AM Asia/Shanghai on weekdays.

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

## Legacy

These still exist; they are **not** the onboarding path.

- `install.sh` / `setup` / `bin/qa-skills setup` — clone to `~/.qa-skills`,
  credential wizard, Claude skill linking.
- `bin/qa-skills link` — symlink skills and agents into `~/.claude/` for
  use from another repo. A skill invoked that way uses the *other* repo’s
  CWD and `.jira/` profile. Prefer invoking the skill in this checkout.
- `qa-skills telemetry *` — optional opt-in usage events. Nothing is sent
  unless you enable it. See `.env.example`.
