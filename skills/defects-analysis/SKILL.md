---
name: defects-analysis
description: Runs defect analysis for a Jira issue, feature, story, epic, JQL query, or release version. Use this whenever the task is to analyze defects and produce QA risk report.
version: 0.2.0
command: scripts/orchestrate.sh
---

## Preamble (run first)

```bash
# <!-- qa-skills-telemetry -->
python3 -c 'import time;print(int(time.time()*1000))' > "/tmp/.qa-skills-tel-defects-analysis" 2>/dev/null || echo "$(date +%s)000" > "/tmp/.qa-skills-tel-defects-analysis" 2>/dev/null || true
_QS_HOME="${QA_SKILLS_HOME:-$HOME/.qa-skills}"
_UPD=$("$_QS_HOME/bin/qa-skills-update-check" 2>/dev/null || true)
[ -n "$_UPD" ] && echo "$_UPD" || true
```

**BLOCKING REQUIREMENT**: If output contains `UPGRADE_AVAILABLE`, you MUST stop and read `${QA_SKILLS_HOME:-$HOME/.qa-skills}/skills/qa-skills-upgrade/SKILL.md` and follow the inline upgrade flow BEFORE doing anything else. Do NOT skip or defer.

# Defects Analysis Skill

This skill is the canonical entrypoint for defect analysis. It runs a 6-phase orchestrator that analyzes QA defects for a Jira issue, feature, or release and generates a risk report.

The orchestrator has exactly three responsibilities:

1. Call `phaseN.sh`.
2. Handle blocking user interaction only when a phase returns a blocking condition that cannot be resolved safely by defaults.
3. When any phase prints `SPAWN_MANIFEST: <path>`, spawn subagents from that manifest, wait for completion, then call the same phase with `--post`.

## Required References

Always read:

- `reference.md`

When the route decision is `issue_class`, also respect:

- shared skill: `single-defect-analysis`

## Runtime Layout

All artifacts for one run live under `<repo-root>/output/defects-analysis/<run-key>/`:

```text
output/defects-analysis/<run-key>/
  context/
  drafts/
  reports/
  archive/
  task.json
  run.json
  phase4_spawn_manifest.json
  <run-key>_REPORT_DRAFT.md
  <run-key>_REVIEW_SUMMARY.md
  <run-key>_REPORT_FINAL.md
```

## Orchestrator Loop

Invoke `orchestrate.sh` normally — it emits a spawn manifest and stops; the agent dispatches it and re-enters:

```
scripts/orchestrate.sh <input>
```

For each phase `0..5`:

1. Run `scripts/phaseN.sh <raw-input> <run-dir>`.
   - For release inputs, **always** pass `--qa-owner` to `phase0.sh` and `phase1.sh`:
     - Default (no explicit owner given): pass `--qa-owner current_user`
     - Explicit owner given by user: pass the value as-is (e.g. `--qa-owner me` or `--qa-owner user@example.com`)
   - Example: `phase0.sh "26.04" <run-dir> --qa-owner current_user`
2. If stdout includes `SPAWN_MANIFEST: <path>`:
   - Read the manifest JSON at `<path>`. Each entry has the shape `{ "dispatch": { "agentName": "...(optional)", "args": { "task": "...", "output_file": "relative/path (optional)" } } }`.
   - For each entry in `requests`: if `entry.dispatch.agentName` is present, spawn via `runSubagent({ agentName: entry.dispatch.agentName, prompt: entry.dispatch.args.task })`; otherwise spawn a general-purpose Agent with the task text. If `entry.dispatch.args.output_file` is present, write the agent response to the resolved absolute path; if absent, the agent writes its own required output files as specified in the task prompt.
   - Wait for all subagents to complete.
   - rerun `scripts/phaseN.sh <raw-input> <run-dir> --post`
3. If stdout includes `DELEGATED_RUN: <path>`, record the delegated path and stop successfully.
4. Stop immediately on non-zero exit.

### Phase 5 Review Loop

Phase 5 asks one agent to both write the report draft and self-review it — the manifest sets no `agentName`, so it dispatches as an unrestricted general-purpose agent (per step 2 of "Orchestrator Loop" above), never the shared `qa-reviewer` agent. `qa-reviewer` is intentionally report-only (shared with qa-plan-orchestrator's phases 5a/5b and qa-summary's phase 4) and cannot be used here, since this task requires writing the draft it is also evaluating. After `phase5.sh --post` returns exit 0, read `task.json`:

- If `task.return_to_phase === "phase5"`:
  - If `task.phase5_round >= 3`: stop with error "Phase 5 failed to converge after 3 rounds"
  - Otherwise: re-run Phase 5 from the beginning (pre-spawn → spawn subagent → --post)
- If `task.return_to_phase` is absent, null, or empty: Phase 5 is complete, continue normally

## Input Contract

Provide exactly one primary input:

- `issue_key` or `issue_url`
- `feature_key`
- `release_version`
- `jql_query`

Optional inputs:

- `refresh_mode` — `use_existing`, `resume`, `generate_from_cache`, `smart_refresh`, `full_regenerate`
- `qa_owner` — release-scope filter (`current_user`/`me` or explicit account value)
- `qa_owner_field` — optional Jira field label override; default `QA Owner`
- `invoked_by`
- `skip_notification`

## Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `JIRA_BASE_URL` | Yes | Jira instance base URL |
| `JIRA_EMAIL` | Yes | Jira account email |
| `JIRA_API_TOKEN` | Yes | Jira API token |
| `TEAMS_WEBHOOK_URL` | Yes | Teams webhook for completion notification |
## Output Contract

Always:

- `output/defects-analysis/<run-key>/task.json`
- `output/defects-analysis/<run-key>/run.json`
- `output/defects-analysis/<run-key>/context/runtime_setup_<run-key>.json`
- `output/defects-analysis/<run-key>/context/route_decision.json`
- `output/defects-analysis/<run-key>/context/scope_query.json`

On reporter-local runs:

- `output/defects-analysis/<run-key>/<run-key>_REPORT_DRAFT.md`
- `output/defects-analysis/<run-key>/<run-key>_REVIEW_SUMMARY.md`
- `output/defects-analysis/<run-key>/<run-key>_REPORT_FINAL.md`

## Automated Resume Policy

Unless the caller overrides the mode explicitly:

- `FINAL_EXISTS` → `use_existing`
- `DRAFT_EXISTS` → `resume`
- `CONTEXT_ONLY` → `generate_from_cache` only when `context/jira_raw.json` exists
- `FRESH` → `proceed`

## Boundary Exclusions

- No Confluence publishing
- No QA summary generation
- No Jira mutation as part of normal completion

## Telemetry (run last)

After completing this skill's workflow, run this to record usage:

```bash
"${QA_SKILLS_HOME:-$HOME/.qa-skills}/bin/qa-skills-telemetry" "defects-analysis" "success" 2>/dev/null || true
```

If the skill errored, replace "success" with "error". If unsure, use "unknown".
This is fire-and-forget, opt-in, and never blocks your workflow.

## Codex compatibility

When this skill emits or consumes a `SPAWN_MANIFEST:`, follow the native Codex dispatch contract in [Codex subagent dispatch](../../docs/reference/codex-subagent-dispatch.md). Keep the manifest task verbatim and wait for the required artifact before resuming the skill.

When this skill emits or consumes a `SPAWN_MANIFEST:` under Grok, follow [Grok subagent dispatch](../../docs/reference/grok-subagent-dispatch.md). Children inherit the parent session’s model and thinking effort.
