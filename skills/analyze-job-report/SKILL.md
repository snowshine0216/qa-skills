---
name: analyze-job-report
description: Analyze a single Jenkins job build for CI failures — extracts TC IDs from console log, fetches Spectre image comparison data, runs vision analysis, and produces a clean MD report
command: scripts/run.sh
---

## Preamble (run first)

```bash
# <!-- qa-skills-telemetry -->
python3 -c 'import time;print(int(time.time()*1000))' > "/tmp/.qa-skills-tel-analyze-job-report" 2>/dev/null || echo "$(date +%s)000" > "/tmp/.qa-skills-tel-analyze-job-report" 2>/dev/null || true
_QS_HOME="${QA_SKILLS_HOME:-$HOME/.qa-skills}"
_UPD=$("$_QS_HOME/bin/qa-skills-update-check" 2>/dev/null || true)
[ -n "$_UPD" ] && echo "$_UPD" || true
```

**BLOCKING REQUIREMENT**: If output contains `UPGRADE_AVAILABLE`, you MUST stop and read `${QA_SKILLS_HOME:-$HOME/.qa-skills}/skills/qa-skills-upgrade/SKILL.md` and follow the inline upgrade flow BEFORE doing anything else. Do NOT skip or defer.

# Analyze Job Report

Given a single Jenkins job URL, fetches the console log, extracts all test case (TC) failures with their error messages and Spectre image comparison URLs, spawns vision analysis for image comparison failures, and produces a clean markdown report table.

## Usage

```bash
bash skills/analyze-job-report/scripts/run.sh <jenkins_job_url> [--base-url <env_url>]
```

Example:
```bash
bash skills/analyze-job-report/scripts/run.sh "http://jenkins:8080/view/ReportEditor/job/LibraryWeb_Report/924" \
  --base-url "https://myenv.microstrategy.com/MicroStrategyLibrary/"
```

The `--base-url` value is written as `**Base URL:**` in the report header so downstream skills (e.g. `fix-script-failure`) can open the correct environment without asking the user. It can also be set via the `BASE_URL` env var.

## Output

Results are written to `output/analyze-job-report/<job>_<build>/`:
- `console_log.txt` — raw console log
- `failures.json` — parsed TC failures
- `report.md` — final failure report table

## Auth

Jenkins auth is resolved by matching the job URL's origin against known `JENKINS_*_URL` env vars. Falls back to `JENKINS_DEFAULT_CI`. Required env vars per instance:
- `JENKINS_<LABEL>_URL`
- `JENKINS_<LABEL>_USER`
- `JENKINS_<LABEL>_TOKEN`

## Vision Analysis

Vision analysis runs through the agent's native image capabilities: the skill emits a spawn manifest and the calling agent dispatches it.

## Telemetry (run last)

After completing this skill's workflow, run this to record usage:

```bash
"${QA_SKILLS_HOME:-$HOME/.qa-skills}/bin/qa-skills-telemetry" "analyze-job-report" "success" 2>/dev/null || true
```

If the skill errored, replace "success" with "error". If unsure, use "unknown".
This is fire-and-forget, opt-in, and never blocks your workflow.
