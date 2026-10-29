---
name: qa-summary
disable-model-invocation: true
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

Generates a per-feature QA summary report by orchestrating across multiple phases: resolving the QA plan (from `PLANNER_PLAN_PATH` or a legacy `qa-plan-orchestrator` run on disk), running defect analysis (auto-invoked if missing), generating a draft via LLM, running internal review and approval, publishing to Confluence, and sending a Feishu notification.

## Usage

```bash
bash skills/qa-summary/scripts/orchestrate.sh <ISSUE_KEY>
```

For an explicit `qa-plans` run, set `QA_PLANS_RUN_DIR`; read the [new input contract](references/planner-and-defects.md#explicit-qa-plans-run) before Phase 0.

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

Invoke normally — the agent dispatches every spawn manifest this skill emits:

```bash
bash skills/qa-summary/scripts/orchestrate.sh <ISSUE_KEY>
```

For phases `0..3` and `5..6`:
1. Run `scripts/phaseN.sh <feature_key> <run_dir>`.
2. If stdout includes `SPAWN_MANIFEST: <path>`: read the manifest, spawn one Agent per request — if `request.dispatch.agentName` is present use `runSubagent({ agentName: request.dispatch.agentName, prompt: request.dispatch.args.task })`, otherwise spawn a general-purpose agent with just the task text. For outputs, support both patterns: (1) if `request.dispatch.args.output_file` is set, write the agent response to that file; (2) otherwise rely on the prompt/manifest "Required Output Files" (the subagent writes those paths itself, e.g., under `context/` or `drafts/`). Wait for all to complete. Re-run the same phase with `--post`.
3. If stdout includes `PHASE0_USE_EXISTING`: stop successfully (cached result).
4. If stdout includes `BLOCKED:` or `Awaiting APPROVE`: stop and surface the block to the user.
5. Stop immediately on non-zero exit.

**Phase 2 defect-analysis artifact gate:** When no prior defects-analysis run exists, phase 2 auto-invokes the `defects-analysis` skill. That child exits at its first `SPAWN_MANIFEST` without producing artifacts, so phase 2 verifies the consumable artifacts (`<KEY>_REPORT_FINAL.md`/`_REPORT_DRAFT.md`, or `context/defect_index.json`/`jira_raw.json`) exist before continuing. If they are missing it BLOCKs (exit 2) — run the `defects-analysis` skill separately to completion, or point `DEFECTS_RUN_ROOT` at an existing run, then re-run phase 2 (this prevents a false "no defects found" summary).

**Phase 4 review + refactor + approval gate (automated review max 3 rounds, then a mandatory human approval handshake):**

Phase 4 uses the same split review pattern as qa-plan-orchestrator's phase 5a/5b: qa-reviewer writes findings only, a dedicated `qa-summary-refactor` subagent applies fixes.

1. Run `scripts/phase4.sh <feature_key> <run_dir>` → emits `SPAWN_MANIFEST: <path>` with `agentName: "qa-reviewer"`.
2. Spawn review subagent via `runSubagent({ agentName: request.dispatch.agentName, prompt: request.dispatch.args.task })`. Subagent is **report-only** — it writes findings (`context/phase4_review_notes.md`, `context/phase4_review_delta.md`) but does NOT edit the draft.
3. Re-run `scripts/phase4.sh <feature_key> <run_dir> --post`, which reads `context/phase4_review_delta.md` for the verdict.
4. If verdict is `return phase4`: phase 4 advances the round counter (`MAX_ROUNDS=3`) and emits `phase4_refactor_manifest.json` with `agentName: "qa-summary-refactor"` instead of re-emitting the review manifest. Spawn it the same way; it reads `context/phase4_review_notes.md`'s `## Blocking Findings` and rewrites the draft in place — **edit-only**, does not re-judge findings. Re-run `--post` again: phase 4 detects the completed refactor pass and emits a **fresh** review manifest (round N+1) rather than re-validating the stale delta left on disk. Loop back to step 2. After 3 rounds without `accept`, phase 4 BLOCKs (exit 2).
   - **No-op refactor guard:** the dispatch records the draft's SHA-256 in `task.phase4_refactor_draft_digest`, and the `--post` re-entry re-hashes it. A pass that writes `context/phase4_refactor_summary.md` but leaves the draft byte-identical BLOCKs (exit 2) instead of spending a review round re-flagging the same criteria; the round counter and `review_status` are left intact, so the remedy is to re-run `scripts/phase4.sh <feature_key> <run_dir>` (no `--post`) to re-dispatch the refactor and spawn it again. Whether the *content* is now correct remains the reviewer's judgement on round N+1 — this only catches "nothing changed".
5. If verdict is `accept`: phase 4 sets `overall_status=awaiting_approval`, prints the draft plus `Awaiting APPROVE or revision feedback`, and **exits 2** — it does NOT proceed automatically.
6. **Human approval handshake (required before publish):**
   a. The operator reviews the rendered draft.
   b. To approve: `QA_SUMMARY_APPROVAL_DECISION=APPROVE bash scripts/phase4.sh <feature_key> <run_dir> --post`. This advances `overall_status` to `approved`.
   c. To request changes instead: `QA_SUMMARY_APPROVAL_FEEDBACK=<feedback> bash scripts/phase4.sh <feature_key> <run_dir> --post` (optionally with `QA_SUMMARY_APPROVAL_DECISION=REVISE`). This regenerates the draft (Phase 3 spawn) and re-enters review. Review rounds advance only via `--post`.
7. **Phase 5 refuses to run unless `overall_status` is `approved`.** If the task is still in a non-approved review state (`awaiting_approval` or `review_in_progress`), phase 5 BLOCKs (exit 2) rather than publishing — publishing replaces the whole Confluence QA Summary section, so it must never happen without the explicit APPROVE handshake above.

## Inputs

| Env Var | Required | Description |
|---------|----------|-------------|
| `FEISHU_APP_ID` | Yes | Feishu bot app ID (cli_xxxxxxx) |
| `FEISHU_APP_SECRET` | Yes | Feishu bot secret |
| `FEISHU_CHAT_ID` | Yes | Feishu chat/group ID (oc_xxxxxxx) |
| `TEAMS_WEBHOOK_URL` | No | Teams webhook for additional notification |
| `JIRA_BASE_URL` | Yes | Jira instance base URL |
| `JIRA_EMAIL` | Yes | Jira account email |
| `JIRA_API_TOKEN` | Yes | Jira API token |
| `CONFLUENCE_PAGE_URL` | Yes* | URL of existing Confluence page to update (sets `publish_mode=update_existing`) |
| `CONFLUENCE_PAGE_ID` | Yes* | ID of existing Confluence page to update (sets `publish_mode=update_existing`) |
| `CONFLUENCE_PARENT_URL` | Yes* | URL of parent Confluence page under which to create a new page (sets `publish_mode=create_new`) |
| `PARENT_PAGE_ID` | Yes* | ID of parent Confluence page under which to create a new page (sets `publish_mode=create_new`) |
| `PLANNER_PLAN_PATH` | No | Override path to `qa_plan_final.md` (skips default lookup under `output/qa-plan-orchestrator/`) |
| `NOTIFICATION_TARGET` | No | Feishu chat/group ID to notify for this run, overriding `FEISHU_CHAT_ID` (persisted as `task.notification_target`; honored end-to-end through phase 6 into the notify child) |
| `FORCE_NOTIFICATION` | No | Set to `1` to resend the Feishu card on a phase-6 re-run that already completed (`notification_status=sent`); without it, phase 6 skips with an "already sent" message |

> **Confluence page title:** Always set to `<ISSUE_KEY>: <Jira summary>` (e.g. `FEAT-123: Add dark mode support`), derived from the Jira issue. The title is resolved from the cached `context/jira_feature_meta.json` written by phase 1, with a live Jira fallback. When Jira returns no summary, phase 1 parses the QA plan's H1 heading and the descriptive `**Feature:**` line to populate the cache. Fallback if all sources fail: `QA Summary — <ISSUE_KEY>`.

> **Phase 6 Feishu creds and re-run safety:** `FEISHU_APP_ID`/`FEISHU_APP_SECRET`/`FEISHU_CHAT_ID` are loaded from the repo-root `.env` first (resolved from the run dir, independent of the child process's cwd), falling back to `${QA_SKILLS_HOME:-~/.qa-skills}/.env`. Once a notification is sent, phase 6 is idempotent on resume — re-running `orchestrate.sh` will NOT re-send unless `FORCE_NOTIFICATION=1` is set.

\* At least one Confluence env var must be provided on a fresh run (`FRESH` report state). Phase 0 will BLOCK with an actionable message if none are set. `publish_mode` is auto-inferred from which variable is supplied — no need to set it manually.

## Prerequisites

- A QA plan: set `PLANNER_PLAN_PATH=<path>`, or have a legacy run at
  `output/qa-plan-orchestrator/<ISSUE_KEY>/qa_plan_final.md` (qa-plan-orchestrator
  itself was retired; see ADR 0051)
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

## Codex compatibility

When this skill emits or consumes a `SPAWN_MANIFEST:`, follow the native Codex dispatch contract in [Codex subagent dispatch](../../docs/reference/codex-subagent-dispatch.md). Keep the manifest task verbatim and wait for the required artifact before resuming the skill.

When this skill emits or consumes a `SPAWN_MANIFEST:` under Grok, follow [Grok subagent dispatch](../../docs/reference/grok-subagent-dispatch.md). Children inherit the parent session’s model and thinking effort.
