---
name: ci-batch-report
description: Run analyze-job-report in parallel for a batch of Jenkins jobs and consolidate results into a master report
command: scripts/run.sh
---

Run `analyze-job-report` for every job defined in `jobs.json`, resolving each build by
`MSTR_PLATFORM_VERSION`, spawning subagents in parallel, then consolidating all
`final-failures.json` outputs into a single report and a `progress.json` tracking file.

## Usage

```bash
bash skills/ci-batch-report/scripts/run.sh --version 11.60400.0106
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

## Output

```
output/ci-batch-report/<version>-<timestamp>/
├── task.json               — workflow state
├── spawn-manifest.json     — openclaw manifest for subagents
├── consolidated-report.md  — master report
└── progress.json           — fix_script jobs tracking
```
