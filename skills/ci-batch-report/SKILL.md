---
name: ci-batch-report
description: Run analyze-job-report in parallel for a batch of Jenkins jobs and consolidate results into a master report
command: scripts/run.sh
---

## Preamble (run first)

```bash
_QS_HOME="${QA_SKILLS_HOME:-$HOME/.qa-skills}"
_UPD=$("$_QS_HOME/bin/qa-skills-update-check" 2>/dev/null || true)
[ -n "$_UPD" ] && echo "$_UPD" || true
```

If output shows `UPGRADE_AVAILABLE <old> <new>`: read `${QA_SKILLS_HOME:-$HOME/.qa-skills}/skills/qa-skills-upgrade/SKILL.md` and follow the inline upgrade flow before continuing.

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
├── spawn-manifest.json     — openclaw manifest for subagents
├── consolidated-report.md  — master report
└── progress.json           — per-failure tracking (schema_version: 2; key: failures)
```
