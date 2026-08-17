---
name: rca-orchestrator
disable-model-invocation: true
description: Orchestrate daily RCA workflow — fetch Jira candidates, generate RCAs via LLM bridge, publish to Jira, notify Feishu. Supports --dry-run and --reuse flags.
command: bash skills/rca-orchestrator/scripts/run.sh
---

## Preamble (run first)

```bash
# <!-- qa-skills-telemetry -->
python3 -c 'import time;print(int(time.time()*1000))' > "/tmp/.qa-skills-tel-rca-orchestrator" 2>/dev/null || echo "$(date +%s)000" > "/tmp/.qa-skills-tel-rca-orchestrator" 2>/dev/null || true
_QS_HOME="${QA_SKILLS_HOME:-$HOME/.qa-skills}"
_UPD=$("$_QS_HOME/bin/qa-skills-update-check" 2>/dev/null || true)
[ -n "$_UPD" ] && echo "$_UPD" || true
```

**BLOCKING REQUIREMENT**: If output contains `UPGRADE_AVAILABLE`, you MUST stop and read `${QA_SKILLS_HOME:-$HOME/.qa-skills}/skills/qa-skills-upgrade/SKILL.md` and follow the inline upgrade flow BEFORE doing anything else. Do NOT skip or defer.

# RCA Orchestrator

Orchestrate the date-scoped RCA workflow: fetch candidate Jira issues, generate RCAs via LLM, publish results to Jira, and send a Feishu summary.

## Entry Point

```bash
bash skills/rca-orchestrator/scripts/run.sh [YYYY-MM-DD] [--dry-run] [--reuse]
```

## Flags

| Flag | Effect |
|------|--------|
| `--dry-run` | Phases 0–3 run normally; phases 4–5 log what WOULD happen without making API calls |
| `--reuse` | Phase 3: skip RCA generation for issues where `output/<date>/rca/ISSUE_KEY.md` already exists |

## Phases

| Phase | Script | What it does |
|-------|--------|-------------|
| 0 | `phase0_check_resume.sh` | Classify run state; decide stop/resume/reset |
| 1 | `phase1_fetch_candidates.sh` | Call owner REST API → `manifest.json` |
| 2 | `phase2_fetch_issues.sh` | Fetch Jira details + GitHub PR diffs → `rca-input/*.json` |
| 3 | `phase3_generate_rcas.sh` | Spawn rca subagent per issue → `rca/*.md`; skip if `--reuse` |
| 4 | `phase4_publish_jira.sh` | Update Jira description + add comment; skipped in `--dry-run` |
| 5 | `phase5_finalize.sh` | Write `summary.md`; send Feishu; skipped in `--dry-run` |

## Output Directory

All artifacts go under `output/rca-orchestrator/<YYYY-MM-DD>/`:

```
output/rca-orchestrator/2026-03-29/
├── manifest.json
├── task.json
├── run.json
├── rca-input/
│   ├── QA-1234.json
│   └── QA-1235.json
├── rca/
│   ├── QA-1234.md
│   └── QA-1235.md
└── summary.md
```

## Required Environment Variables

```bash
RCA_ORCHESTRATOR_OWNER_API_URL=http://your-owner-api:8070/api/jira/...
JIRA_BASE_URL=https://your-org.atlassian.net
JIRA_EMAIL=your_email@example.com
JIRA_API_TOKEN=your_jira_api_token
FEISHU_APP_ID=cli_xxx
FEISHU_APP_SECRET=xxx
FEISHU_CHAT_ID=oc_xxx
```

## Manager Tagging

Every Jira comment tags the manager(s) defined in `config/owner-manager-mapping.json`.

## Orchestrator Loop

Invoke normally — the agent dispatches every spawn manifest this skill emits:

```bash
bash skills/rca-orchestrator/scripts/run.sh [YYYY-MM-DD]
```

Phases 0–2 and 4–5 run non-interactively. Phase 3 (RCA generation) emits a `SPAWN_MANIFEST:` signal.

1. Run `bash skills/rca-orchestrator/scripts/run.sh <date>` — it will exit 0 after emitting `SPAWN_MANIFEST: <path>`.
2. Read the manifest. Each entry: `entry.dispatch.args.task` = RCA prompt, `entry.dispatch.args.output_file` = where to write the markdown. Spawn one Agent per issue. All can run in parallel.
3. Wait for all subagents to complete.
4. Run `bash skills/rca-orchestrator/scripts/phase3_generate_rcas.sh <date> --post` to verify outputs and mark the phase done.
5. Run `bash skills/rca-orchestrator/scripts/run.sh <date> --reuse` to continue phases 4–5.

## Error Policy

- Phase failures are persisted to `task.json` and `run.json.last_error`.
- Per-issue failures don't block other issues.
- Feishu notification failure is non-blocking; payload stored in `run.json.notification_pending`.

## Telemetry (run last)

After completing this skill's workflow, run this to record usage:

```bash
"${QA_SKILLS_HOME:-$HOME/.qa-skills}/bin/qa-skills-telemetry" "rca-orchestrator" "success" 2>/dev/null || true
```

If the skill errored, replace "success" with "error". If unsure, use "unknown".
This is fire-and-forget, opt-in, and never blocks your workflow.

## Codex compatibility

When this skill emits or consumes a `SPAWN_MANIFEST:`, follow the native Codex dispatch contract in [Codex subagent dispatch](../../docs/reference/codex-subagent-dispatch.md). Keep the manifest task verbatim and wait for the required artifact before resuming the skill.

When this skill emits or consumes a `SPAWN_MANIFEST:` under Grok, follow [Grok subagent dispatch](../../docs/reference/grok-subagent-dispatch.md). Children inherit the parent session’s model and thinking effort.
