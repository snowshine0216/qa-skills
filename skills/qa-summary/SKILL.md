---
name: qa-summary
description: Generate per-feature QA summary report — orchestrates planner artifact lookup, defect analysis, LLM draft generation, internal review, Confluence publish, and Feishu notification
version: 1.0.0
command: scripts/orchestrate.sh
---

## Preamble (run first)

```bash
# <!-- qa-skills-telemetry -->
python3 -c 'import time;print(int(time.time()*1000))' > "/tmp/.qa-skills-tel-qa-summary" 2>/dev/null || echo "$(date +%s)000" > "/tmp/.qa-skills-tel-qa-summary" 2>/dev/null || true
_QS_HOME="${QA_SKILLS_HOME:-$HOME/.qa-skills}"
_UPD=$("$_QS_HOME/bin/qa-skills-update-check" 2>/dev/null || true)
[ -n "$_UPD" ] && echo "$_UPD" || true
```

**BLOCKING REQUIREMENT**: If output contains `UPGRADE_AVAILABLE`, you MUST stop and read `${QA_SKILLS_HOME:-$HOME/.qa-skills}/skills/qa-skills-upgrade/SKILL.md` and follow the inline upgrade flow BEFORE doing anything else. Do NOT skip or defer.

# QA Summary Skill

Generates a per-feature QA summary report by orchestrating across multiple phases: resolving the QA plan from `qa-plan-orchestrator` output, running defect analysis (auto-invoked if missing), generating a draft via LLM, running internal review and approval, publishing to Confluence, and sending a Feishu notification.

## Usage

```bash
bash skills/qa-summary/scripts/orchestrate.sh <ISSUE_KEY>
```

## Output

```
output/qa-summary/<ISSUE_KEY>/
├── task.json
├── run.json
├── context/
│   ├── planner_artifact_lookup.json
│   ├── feature_overview_table.md
│   ├── defect_summary.json
│   └── ...
├── drafts/
│   └── <ISSUE_KEY>_QA_SUMMARY_DRAFT.md
├── <ISSUE_KEY>_QA_SUMMARY_REVIEW.md
└── <ISSUE_KEY>_QA_SUMMARY_FINAL.md
```

## Orchestrator Loop

Always invoke with `SPAWN_BRIDGE=orchestrator` so Claude handles subagent spawning natively:

```bash
SPAWN_BRIDGE=orchestrator bash skills/qa-summary/scripts/orchestrate.sh <ISSUE_KEY>
```

For phases `0..3` and `5..6`:
1. Run `scripts/phaseN.sh <feature_key> <run_dir>`.
2. If stdout includes `SPAWN_MANIFEST: <path>`: read the manifest, spawn one Agent per request — if `request.openclaw.agentName` is present use `runSubagent({ agentName: request.openclaw.agentName, prompt: request.openclaw.args.task })`, otherwise spawn a general-purpose agent with just the task text. For outputs, support both patterns: (1) if `request.openclaw.args.output_file` is set, write the agent response to that file; (2) otherwise rely on the prompt/manifest "Required Output Files" (the subagent writes those paths itself, e.g., under `context/` or `drafts/`). Wait for all to complete. Re-run the same phase with `--post`.
3. If stdout includes `PHASE0_USE_EXISTING`: stop successfully (cached result).
4. If stdout includes `BLOCKED:` or `Awaiting APPROVE`: stop and surface the block to the user.
5. Stop immediately on non-zero exit.

**Phase 4 review loop (max 3 rounds):**
1. Run `scripts/phase4.sh <feature_key> <run_dir>` → emits `SPAWN_MANIFEST: <path>`.
2. Spawn review subagent via `runSubagent({ agentName: request.openclaw.agentName, prompt: request.openclaw.args.task })`. Subagent is **report-only** — it writes findings but does NOT edit the draft.
3. Read `context/phase4_review_delta.md` for the verdict.
4. If verdict is `accept`: proceed to phase 5.
5. If verdict is `return phase4`:
   a. Read `context/phase4_review_notes.md` for specific failing criteria.
   b. **YOU (the orchestrator) apply fixes** directly to `drafts/<KEY>_QA_SUMMARY_DRAFT.md`.
   c. Loop back to step 1.
6. If 3 rounds exhausted without `accept`: surface remaining issues to user and halt.

## Inputs

| Env Var | Required | Description |
|---------|----------|-------------|
| `FEISHU_APP_ID` | Yes | Feishu bot app ID (cli_xxxxxxx) |
| `FEISHU_APP_SECRET` | Yes | Feishu bot secret |
| `FEISHU_CHAT_ID` | Yes | Feishu chat/group ID (oc_xxxxxxx) |
| `TEAMS_WEBHOOK_URL` | No | Teams webhook for additional notification |
| `SPAWN_BRIDGE` | No | LLM bridge: claude\|codex\|api\|stub\|auto (default: auto) |
| `JIRA_BASE_URL` | Yes | Jira instance base URL |
| `JIRA_EMAIL` | Yes | Jira account email |
| `JIRA_API_TOKEN` | Yes | Jira API token |
| `CONFLUENCE_PAGE_URL` | Yes* | URL of existing Confluence page to update (sets `publish_mode=update_existing`) |
| `CONFLUENCE_PAGE_ID` | Yes* | ID of existing Confluence page to update (sets `publish_mode=update_existing`) |
| `CONFLUENCE_PARENT_URL` | Yes* | URL of parent Confluence page under which to create a new page (sets `publish_mode=create_new`) |
| `PARENT_PAGE_ID` | Yes* | ID of parent Confluence page under which to create a new page (sets `publish_mode=create_new`) |
| `PLANNER_PLAN_PATH` | No | Override path to `qa_plan_final.md` (skips default lookup under `output/qa-plan-orchestrator/`) |

> **Confluence page title:** Always set to `<ISSUE_KEY>: <Jira summary>` (e.g. `FEAT-123: Add dark mode support`), derived from the Jira issue. The title is resolved from the cached `context/jira_feature_meta.json` written by phase 1, with a live Jira fallback. When Jira returns no summary, phase 1 parses the QA plan's H1 heading and the descriptive `**Feature:**` line to populate the cache. Fallback if all sources fail: `QA Summary — <ISSUE_KEY>`.

\* At least one Confluence env var must be provided on a fresh run (`FRESH` report state). Phase 0 will BLOCK with an actionable message if none are set. `publish_mode` is auto-inferred from which variable is supplied — no need to set it manually.

## Prerequisites

- QA plan must exist at `output/qa-plan-orchestrator/<ISSUE_KEY>/qa_plan_final.md`
  (run `qa-plan-orchestrator` first, or set `PLANNER_PLAN_PATH=<path>` to override)
- A Confluence target must be provided via one of the Confluence env vars above (fresh runs only)
- Phase 0 performs early validation on fresh runs and exits with `BLOCKED` if either the QA plan or Confluence target is missing, preventing a crash deep in later phases
- If defect analysis is missing, it will be auto-invoked via `defects-analysis` skill

## Telemetry (run last)

After completing this skill's workflow, run this to record usage:

```bash
"${QA_SKILLS_HOME:-$HOME/.qa-skills}/bin/qa-skills-telemetry" "qa-summary" "success" 2>/dev/null || true
```

If the skill errored, replace "success" with "error". If unsure, use "unknown".
This is fire-and-forget, opt-in, and never blocks your workflow.
