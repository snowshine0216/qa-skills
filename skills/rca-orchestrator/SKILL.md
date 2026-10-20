---
name: rca-orchestrator
disable-model-invocation: true
description: DEPRECATED (T13, ADR-0047) — retired RCA workflow. Customer RCAs now come from the RCA bot and are posted by Jira Bot as Jira comments after owner approval. Phases 0–3 (fetch candidates, fetch issues, generate RCAs locally) still run; phase 4 (publish to Jira) is RETIRED and stops the run. Do not use for new RCAs.
command: bash skills/rca-orchestrator/scripts/run.sh
---

> **DEPRECATED (T13, 2026-10-20 UTC+8).** This skill is retired by ADR-0047
> (`docs/adr/0047-customer-rcas-come-from-an-rca-bot-as-jira-comments.md`).
> Customer RCAs now come from the **RCA bot**: Jira Bot runs the candidate query,
> the owner picks candidates, the RCA bot drafts, the owner approves, and Jira Bot
> posts the approved RCA as a Jira **comment**. The Jira description is never
> modified. The publish phase (description overwrite plus manager-tag comment)
> has been removed: `phase4_publish_jira.sh` exits non-zero with `RETIRED`, and
> `--dry-run` is gone. The directory stays until the owner decides to delete it.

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

Retired. It used to orchestrate the date-scoped RCA workflow: fetch candidate Jira issues, generate RCAs via LLM, write them into Jira and send a Feishu summary. Only the local phases 0–3 remain; nothing is written to Jira.

## Entry Point

```bash
bash skills/rca-orchestrator/scripts/run.sh [YYYY-MM-DD] [--reuse]
```

The run always ends at phase 4 with `RETIRED` and a non-zero exit.

## Flags

| Flag | Effect |
|------|--------|
| `--reuse` | Phase 3: skip RCA generation for issues where `output/<date>/rca/ISSUE_KEY.md` already exists |

## Phases

| Phase | Script | What it does |
|-------|--------|-------------|
| 0 | `phase0_check_resume.sh` | Classify run state; decide stop/resume/reset |
| 1 | `phase1_fetch_candidates.sh` | Call owner REST API → `manifest.json` |
| 2 | `phase2_fetch_issues.sh` | Fetch Jira details + GitHub PR diffs → `rca-input/*.json` |
| 3 | `phase3_generate_rcas.sh` | Spawn rca subagent per issue → `rca/*.md`; skip if `--reuse` |
| 4 | `phase4_publish_jira.sh` | RETIRED: exits non-zero with `RETIRED` before reading any run state; writes nothing to Jira (ADR-0047) |
| 5 | `phase5_finalize.sh` | Not reached: `run.sh` stops at phase 4 |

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
└── rca/
    ├── QA-1234.md
    └── QA-1235.md
```

## Required Environment Variables

```bash
RCA_ORCHESTRATOR_OWNER_API_URL=http://your-owner-api:8070/api/jira/...
JIRA_BASE_URL=https://your-org.atlassian.net
JIRA_EMAIL=your_email@example.com
JIRA_API_TOKEN=your_jira_api_token
```

The Jira variables are used for the read in phase 2 only. `config/owner-manager-mapping.json` fed the retired phase 4 and is no longer read.

## Orchestrator Loop

Invoke normally — the agent dispatches every spawn manifest this skill emits:

```bash
bash skills/rca-orchestrator/scripts/run.sh [YYYY-MM-DD]
```

Phases 0–2 run non-interactively. Phase 3 (RCA generation) emits a `SPAWN_MANIFEST:` signal.

1. Run `bash skills/rca-orchestrator/scripts/run.sh <date>` — it will exit 0 after emitting `SPAWN_MANIFEST: <path>`.
2. Read the manifest. Each entry: `entry.dispatch.args.task` = RCA prompt, `entry.dispatch.args.output_file` = where to write the markdown. Spawn one Agent per issue. All can run in parallel.
3. Wait for all subagents to complete.
4. Run `bash skills/rca-orchestrator/scripts/phase3_generate_rcas.sh <date> --post` to verify outputs and mark the phase done.
5. Stop there. Running `bash skills/rca-orchestrator/scripts/run.sh <date> --reuse` again reaches phase 4, which exits with `RETIRED`; hand any RCA worth posting to the RCA bot pipeline instead.

## Error Policy

- Phase failures are persisted to `task.json` and `run.json.last_error`.
- Per-issue failures don't block other issues.
- Phase 4 always exits non-zero with `RETIRED`; that is the end of every run, not a failure to retry.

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
