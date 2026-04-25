# qa-browser-test Run ID Filename Extraction Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the default run ID derivation in `run.sh` so that a Jira key embedded in the plan filename (e.g. `BCFR-3695-qa-plan.md`) is used as the run ID instead of the generic parent directory name (e.g. `Downloads`).

**Architecture:** Single extraction block in `run.sh` — try `grep -oE '[A-Z]+-[0-9]+'` on the filename first; fall back to the parent directory name if no match. Tests use `--dry-run` + `--skip-confirm` via `spawnSync` (same pattern as the existing `runShDryRun.test.mjs` suite). Docs updated in `run.sh` usage string and `SKILL.md`.

**Tech Stack:** Bash (run.sh), Node.js ESM + Vitest (test), Markdown (SKILL.md)

---

## File Map

| File | Action | Responsibility |
|------|--------|----------------|
| `skills/qa-browser-test/scripts/run.sh` | Modify | Fix extraction logic + update usage string |
| `skills/qa-browser-test/scripts/test/runShDryRun.test.mjs` | Modify | Add regression test for filename extraction |
| `skills/qa-browser-test/SKILL.md` | Modify | Update `--run-id` flag description |

---

## Task 1: Write the failing test

**Files:**
- Modify: `skills/qa-browser-test/scripts/test/runShDryRun.test.mjs`

- [ ] **Step 1: Open the test file and add the new `it` block inside the existing `describe` block**

  The file already has one test case. Add a second one immediately after the closing `})` of the first `it`. The new test creates a plan file whose name contains a Jira key but lives in a directory whose name does NOT look like a Jira key, then asserts the run directory is named after the key from the filename.

  Add this block (after the closing `})` of the first `it`, before the final `})`):

  ```js
  it('derives run ID from Jira key in filename when parent dir has no key', () => {
    const keyFromFilename = 'BCFR-3695'
    const planFile = join(tmpPlanDir, `${keyFromFilename}-qa-plan.md`)
    writeFileSync(planFile, '# QA Plan\n\n## scenario-01: Login (P1)\nCategory: Auth > Login\nSteps:\n1. open\n', 'utf8')
    const expectedRunDir = join(RUNS_ROOT, keyFromFilename)

    const result = spawnSync('bash', [RUN_SH,
      '--qa-plan', planFile,
      '--library-url', 'https://lib',
      '--library-user', 'u:p',
      '--dry-run',
      '--skip-confirm',
    ], {
      env: {
        ...process.env,
        QA_LIBRARY_DEFAULT_PASS: 'p',
      },
      timeout: 60000,
      encoding: 'utf8',
    })

    try {
      expect(result.status).toBe(0)
      expect(result.stdout).toContain(`qa-browser-test: ${keyFromFilename}`)
    } finally {
      try { rmSync(expectedRunDir, { recursive: true, force: true }) } catch (_) {}
    }
  })
  ```

  Note: `tmpPlanDir` is already set up by `beforeEach` as a temp directory with a generic name (no Jira key in the path). The `try/finally` guarantees the `BCFR-3695` run dir is removed even when the assertion fails.

- [ ] **Step 2: Run the test to confirm it fails**

  ```bash
  cd /Users/xuyin/Documents/Repository/qa-skills
  npm test -- skills/qa-browser-test/scripts/test/runShDryRun.test.mjs 2>&1 | tail -30
  ```

  Expected: the new test fails because the current code sets `RUN_ID=Downloads` (or whatever `tmpPlanDir`'s `basename` is), so the log line says `qa-browser-test: <tmpdir-name>` not `qa-browser-test: BCFR-3695`.

---

## Task 2: Fix the extraction logic in run.sh

**Files:**
- Modify: `skills/qa-browser-test/scripts/run.sh:250-252`

- [ ] **Step 1: Replace the single-line default with filename-first extraction**

  Find this block (around line 250):

  ```bash
  # Default run ID from qa-plan parent directory name
  if [[ -z "${RUN_ID}" ]]; then
    RUN_ID="$(basename "$(dirname "${QA_PLAN}")")"
  fi
  ```

  Replace with:

  ```bash
  # Default run ID: Jira key from filename, or parent directory name
  if [[ -z "${RUN_ID}" ]]; then
    _filename_key="$(basename "${QA_PLAN}" | grep -oE '[A-Z]+-[0-9]+' | head -1)"
    RUN_ID="${_filename_key:-$(basename "$(dirname "${QA_PLAN}")")}"
  fi
  ```

- [ ] **Step 2: Update the usage string on line 39**

  Find:
  ```
    --run-id <id>                    Run identifier (defaults to basename of qa-plan parent dir)
  ```

  Replace with:
  ```
    --run-id <id>                    Run identifier (defaults to Jira key in filename, or parent dir name)
  ```

- [ ] **Step 3: Run the test suite to confirm the new test passes and existing tests still pass**

  ```bash
  cd /Users/xuyin/Documents/Repository/qa-skills
  npm test -- skills/qa-browser-test/scripts/test/runShDryRun.test.mjs 2>&1 | tail -30
  ```

  Expected: both tests pass (exit 0).

- [ ] **Step 4: Commit**

  ```bash
  git add skills/qa-browser-test/scripts/run.sh skills/qa-browser-test/scripts/test/runShDryRun.test.mjs
  git commit -m "fix(qa-browser-test): derive run ID from Jira key in filename before parent dir"
  ```

---

## Task 3: Update SKILL.md flag description

**Files:**
- Modify: `skills/qa-browser-test/SKILL.md`

- [ ] **Step 1: Update the `--run-id` row in the Arguments table**

  Find this row in the `### Arguments` / `**Other flags:**` table:

  ```
  | `--run-id <id>` | Run identifier (default: parent dir of qa-plan) | No |
  ```

  Replace with:

  ```
  | `--run-id <id>` | Run identifier (default: Jira key in filename, or parent dir name) | No |
  ```

- [ ] **Step 2: Commit**

  ```bash
  git add skills/qa-browser-test/SKILL.md
  git commit -m "docs(qa-browser-test): update --run-id description to reflect filename extraction"
  ```
