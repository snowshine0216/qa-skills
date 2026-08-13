---
name: daily-update
description: Generate a stats-driven daily activity update by fetching Jira, Confluence, and GitHub activity, then synthesizing highlights and impact via an LLM agent.
version: 1.0.0
command: bash skills/daily-update/scripts/run.sh
---

## Preamble (run first)

```bash
# <!-- qa-skills-telemetry -->
python3 -c 'import time;print(int(time.time()*1000))' > "/tmp/.qa-skills-tel-daily-update" 2>/dev/null || echo "$(date +%s)000" > "/tmp/.qa-skills-tel-daily-update" 2>/dev/null || true
_QS_HOME="${QA_SKILLS_HOME:-$HOME/.qa-skills}"
_UPD=$("$_QS_HOME/bin/qa-skills-update-check" 2>/dev/null || true)
[ -n "$_UPD" ] && echo "$_UPD" || true
```

**BLOCKING REQUIREMENT**: If output contains `UPGRADE_AVAILABLE`, you MUST stop and read `${QA_SKILLS_HOME:-$HOME/.qa-skills}/skills/qa-skills-upgrade/SKILL.md` and follow the inline upgrade flow BEFORE doing anything else. Do NOT skip or defer.

# Daily Update Skill

Generates a daily activity update aggregating Jira issues touched, Confluence pages edited, and GitHub commits/PRs/reviews. The LLM agent synthesizes a stats-driven report with impact framing (cost savings, efficiency gains, risk reduction).

## Usage

```bash
bash skills/daily-update/scripts/run.sh [YYYY-MM-DD] [--repo owner/repo]... [--materials /path] [--dry-run]
```

### Arguments

| Argument | Description |
|----------|-------------|
| `YYYY-MM-DD` | Date to generate update for (default: today in `Asia/Shanghai`) |
| `--repo owner/repo` | Ad-hoc repo to include (repeatable; appended to config defaults) |
| `--materials /path` | Folder of user-provided context (default: `output/daily-update/<date>/materials/` — drop files there) |
| `--dry-run` | Fetch data and build context, but skip LLM synthesis |

## Orchestrator Loop

Invoke normally:

```bash
bash skills/daily-update/scripts/run.sh [YYYY-MM-DD]
```

1. Run `bash skills/daily-update/scripts/run.sh <date>` — it exits 0 after emitting `SPAWN_MANIFEST: <path>`.
2. Read the manifest. One request: `entry.dispatch.args.task` = synthesis prompt, `entry.dispatch.args.output_file` = where to write `daily-update.md`.
3. Spawn the agent. Wait for it to write `daily-update.md`.
4. Re-run `bash skills/daily-update/scripts/run.sh <date> --post` to mark phase complete.
5. Run `bash skills/daily-update/scripts/run.sh <date>` to continue to finalize.

## Phases

| Phase | What it does |
|-------|-------------|
| 0 | Parse args, load config, setup dirs, validate env |
| 1 | Fetch Jira, Confluence, GitHub in parallel; collect user materials |
| 2 | Assemble `context.json` from all sources |
| 3 | Build spawn manifest → LLM agent writes `daily-update.md` |
| 4 | Finalize (mark complete, log output path) |

## Output Directory

```
output/daily-update/<YYYY-MM-DD>/
  context/
    jira_activity.json
    confluence_activity.json
    github_activity.json
    context.json
    user_materials/          (if --materials used)
    user_materials_index.txt (if --materials used)
  spawn_manifest.json
  daily-update.md            ← final deliverable
  task.json
  run.json
```

## Configuration

Edit `skills/daily-update/config/sources.json` to set default repos and users.

## Required Environment Variables

The shell entrypoint auto-loads missing values from the repo root `.env`, then falls back to `${QA_SKILLS_HOME:-$HOME/.qa-skills}/.env`. Already-exported environment variables still win.

```bash
JIRA_BASE_URL=https://your-org.atlassian.net
JIRA_EMAIL=your_email@example.com
JIRA_API_TOKEN=your_jira_api_token
```

GitHub auth uses the `gh` CLI — run `gh auth login` once.

## Optional Environment Variables

```bash
DAILY_UPDATE_TZ=Asia/Shanghai    # Timezone for default date (default: Asia/Shanghai)
DAILY_UPDATE_GH_USER=xuyin_mstr  # Override GitHub username from config
```

## Telemetry (run last)

After completing this skill's workflow, run this to record usage:

```bash
"${QA_SKILLS_HOME:-$HOME/.qa-skills}/bin/qa-skills-telemetry" "daily-update" "success" 2>/dev/null || true
```

If the skill errored, replace "success" with "error". If unsure, use "unknown".
This is fire-and-forget, opt-in, and never blocks your workflow.

## Codex compatibility

When this skill emits or consumes a `SPAWN_MANIFEST:`, follow the native Codex dispatch contract in [Codex subagent dispatch](../../docs/reference/codex-subagent-dispatch.md). Keep the manifest task verbatim and wait for the required artifact before resuming the skill.

When this skill emits or consumes a `SPAWN_MANIFEST:` under Grok, follow [Grok subagent dispatch](../../docs/reference/grok-subagent-dispatch.md). Children inherit the parent session’s model and thinking effort.
