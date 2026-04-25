# Design: qa-browser-test run ID extraction from filename

**Date:** 2026-04-25  
**Status:** Approved

## Problem

When a user passes a QA plan file located in a generic directory (e.g. `~/Downloads/BCFR-3695-qa-plan.md`), the run ID defaults to the parent directory name (`Downloads`) instead of the intended issue key (`BCFR-3695`).

**Root cause:** `run.sh:251` always derives the default run ID from the parent directory:

```bash
RUN_ID="$(basename "$(dirname "${QA_PLAN}")")"
```

This was designed for the canonical output layout (`output/qa-plan-orchestrator/BCIN-2681/qa_plan_final.md`) where the parent directory is named after the issue key.

## Approach

**Filename-first extraction (Option A):** Extract the first Jira key (`[A-Z]+-[0-9]+`) from the filename. If found, use it. Otherwise, fall back to the parent directory name (preserving existing canonical behaviour).

Both cases work:
- `~/Downloads/BCFR-3695-qa-plan.md` → extracts `BCFR-3695` from filename ✓
- `output/BCIN-2681/qa_plan_final.md` → no key in `qa_plan_final.md` → falls back to parent dir `BCIN-2681` ✓

## Changes

### 1. `skills/qa-browser-test/scripts/run.sh` — fix extraction (lines 250-252)

Replace:
```bash
if [[ -z "${RUN_ID}" ]]; then
  RUN_ID="$(basename "$(dirname "${QA_PLAN}")")"
fi
```

With:
```bash
if [[ -z "${RUN_ID}" ]]; then
  _filename_key="$(basename "${QA_PLAN}" | grep -oE '[A-Z]+-[0-9]+' | head -1)" || _filename_key=""
  RUN_ID="${_filename_key:-$(basename "$(dirname "${QA_PLAN}")")}"
fi
```

### 2. `skills/qa-browser-test/scripts/run.sh` — update usage string (line 39)

Update `--run-id` description from:
> `defaults to basename of qa-plan parent dir`

To:
> `defaults to Jira key in filename, or parent dir name`

### 3. `skills/qa-browser-test/scripts/test/runShDryRun.test.mjs` — new test case

Add a test that:
- Places the plan file in a `tmpdir` subdirectory (generic name, no Jira key)
- Names the file `BCFR-3695-qa-plan.md`
- Omits `--run-id`
- Asserts the created run directory is named `BCFR-3695`

### 4. `skills/qa-browser-test/SKILL.md` — update `--run-id` flag description

Match the updated usage string: `defaults to Jira key in filename, or parent dir name`.

## Constraints

- No schema changes.
- No new dependencies (`grep -oE` is POSIX-available on macOS and Linux).
- Existing runs and canonical output paths are unaffected.
- `--run-id` explicit override continues to take full precedence.
