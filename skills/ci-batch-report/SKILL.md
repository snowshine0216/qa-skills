---
name: ci-batch-report
description: Run analyze-job-report in parallel for a batch of Jenkins jobs and consolidate results into a master report
command: scripts/run.sh
---

## Preamble (run first)

```bash
# <!-- qa-skills-telemetry -->
python3 -c 'import time;print(int(time.time()*1000))' > "/tmp/.qa-skills-tel-ci-batch-report" 2>/dev/null || echo "$(date +%s)000" > "/tmp/.qa-skills-tel-ci-batch-report" 2>/dev/null || true
_QS_HOME="${QA_SKILLS_HOME:-$HOME/.qa-skills}"
_UPD=$("$_QS_HOME/bin/qa-skills-update-check" 2>/dev/null || true)
[ -n "$_UPD" ] && echo "$_UPD" || true
```

**BLOCKING REQUIREMENT**: If output contains `UPGRADE_AVAILABLE`, you MUST stop and read `${QA_SKILLS_HOME:-$HOME/.qa-skills}/skills/qa-skills-upgrade/SKILL.md` and follow the inline upgrade flow BEFORE doing anything else. Do NOT skip or defer.

Run `analyze-job-report` for every job defined in `jobs.json`, resolving each build by
`MSTR_PLATFORM_VERSION`, spawning subagents in parallel, then consolidating all
`final-failures.json` outputs into a single report and a `progress.json` tracking file.

## Usage

```bash
bash skills/ci-batch-report/scripts/run.sh --version 11.6.0400.0117
```

## Options

| Flag | Description | Default |
|------|-------------|---------|
| `--version <v>` | Platform version to look up in Jenkins builds (required unless `--resume`) | — |
| `--jobs-file <path>` | Path to jobs config JSON | `skills/ci-batch-report/jobs.json` |
| `--dry-run` | Resolve builds and print statuses without spawning agents | — |
| `--resume <dir>` | Skip Phases 1-2, consolidate from an existing run directory | — |
| `--skip-not-found` | Continue even if some jobs were not found for the given version. Default: stop with a list of missing jobs so you can verify the version. | — |

## Setup

Copy the example config and add your Jenkins instances:

```bash
cp skills/ci-batch-report/jobs.example.json skills/ci-batch-report/jobs.json
# Edit jobs.json — add real Jenkins URLs and job names
```

Or let the AI populate it automatically. In Claude Code (or Copilot Chat), type:

```
/jenkins update jobs.json. the job list to fetch job name from <your-jenkins-url>, job start with LibraryWeb_Report or LibraryWeb_CustomApp or Snapshots_
```

Replace `<your-jenkins-url>` with the value of `JENKINS_WEB_DOSSIER_CI_URL` from your `.env`.

## Output

```
output/ci-batch-report/<version>-<timestamp>/
├── task.json               — workflow state
├── spawn-manifest.json     — dispatch manifest for subagents
├── consolidated-report.md  — master report
└── progress.json           — per-failure tracking (schema_version: 2; key: failures)
```

## Subagent Dispatch

When the orchestrator script prints `SPAWN_MANIFEST: <path>`, read the manifest
JSON and dispatch each request based on `SUBAGENT_RUNTIME` from `.env`.

The orchestrating agent reads `SUBAGENT_RUNTIME` directly from the `.env` file
at the repo root (the agent has file-read access), or from the shell environment
if set externally (e.g., `SUBAGENT_RUNTIME=claude bash scripts/run.sh`).

If `SUBAGENT_RUNTIME` is unset, empty, or any value other than `claude`, treat
as `copilot` (default). Log the selected runtime before dispatching:
`[ci-batch-report] Dispatching via SUBAGENT_RUNTIME=<value>`

**If `SUBAGENT_RUNTIME=copilot` (default):**

For each request in `manifest.requests[]`:
```js
runSubagent({ agentName: request.dispatch.agentName, prompt: request.dispatch.args.task })
```
Write result to `request.dispatch.args.output_file`.
Write `spawn_results.json` with `{ results: [{ label, status: "completed" }] }`.

**If `SUBAGENT_RUNTIME=claude`:**

Dispatch ALL requests concurrently using the Claude Code Agent tool. For each
request in `manifest.requests[]`, invoke in parallel (pseudocode representing
a Claude Code tool invocation, not literal JavaScript):
```
Agent({
  description: request.dispatch.args.label,
  prompt: request.dispatch.args.task
})
```
Write each agent's response to `request.dispatch.args.output_file`.
Write `spawn_results.json` with `{ results: [{ label, status: "completed" }] }`.

After all subagent results are written, resume the consolidation phase:
`bash skills/ci-batch-report/scripts/run.sh --resume <run_dir>`

## Telemetry (run last)

After completing this skill's workflow, run this to record usage:

```bash
"${QA_SKILLS_HOME:-$HOME/.qa-skills}/bin/qa-skills-telemetry" "ci-batch-report" "success" 2>/dev/null || true
```

If the skill errored, replace "success" with "error". If unsure, use "unknown".
This is fire-and-forget, opt-in, and never blocks your workflow.

## Codex compatibility

When this skill emits or consumes a `SPAWN_MANIFEST:`, follow the native Codex dispatch contract in [Codex subagent dispatch](../../docs/reference/codex-subagent-dispatch.md). Keep the manifest task verbatim and wait for the required artifact before resuming the skill.

When this skill emits or consumes a `SPAWN_MANIFEST:` under Grok, follow [Grok subagent dispatch](../../docs/reference/grok-subagent-dispatch.md). Children inherit the parent session’s model and thinking effort.
