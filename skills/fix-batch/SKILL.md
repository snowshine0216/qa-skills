---
name: fix-batch
description: >
  Given a ci-batch-report progress.json, picks the first pending failure,
  runs fix-script-failure for that TC, updates progress.json, and outputs the
  next-session prompt. One session fixes one TC. Designed for Copilot's
  session-isolated context: no session carries knowledge of prior sessions —
  progress.json is the shared state. Trigger: user says "continue fixing from
  progress.json" or provides a progress.json path.
---

## Preamble (run first)

```bash
_QS_HOME="${QA_SKILLS_HOME:-$HOME/.qa-skills}"
_UPD=$("$_QS_HOME/bin/qa-skills-update-check" 2>/dev/null || true)
[ -n "$_UPD" ] && echo "$_UPD" || true
```

If output shows `UPGRADE_AVAILABLE <old> <new>`: read `${QA_SKILLS_HOME:-$HOME/.qa-skills}/skills/qa-skills-upgrade/SKILL.md` and follow the inline upgrade flow before continuing.

# Fix Batch

Process one pending WDIO failure from a ci-batch-report progress.json.
Phases: setup → fix → update + handoff.

---

## Phase 0 — Setup

### 0a. Read progress.json

Read the progress.json at the path provided. Schema (schema_version: 2):

```json
{
  "schema_version": 2,
  "mstr_platform_version": "11.6.0400.0117",
  "failures": [
    { "base_url": "...", "tc_id": "...", "job": "...",
      "spec_file": "...", "justification": "...", "status": "pending" }
  ]
}
```

**Stale in_progress recovery:** Before picking a pending entry, check for any
`in_progress` entries with `started_at` older than 30 minutes. Re-queue them as
`pending` with note: `"recovered from stale in_progress"`. If `started_at` is
absent on an `in_progress` entry, treat it as stale and re-queue it.

**If no pending entries:** output "All failures resolved. Nothing to do." and stop.

### 0b. Extract fields

Pick the first `"status":"pending"` entry:


| progress.json field     | Skill variable |
| ----------------------- | -------------- |
| `base_url`              | `baseUrl`      |
| `tc_id`                 | `tcId`         |
| `spec_file`             | `specFile`     |
| `justification`         | `errorMsg`     |
| `mstr_platform_version` | `VERSION`      |

Mark the entry `"status":"in_progress"` and add `"started_at": <ISO timestamp>`.

> **Single-session only.** No atomic lock is available. Running two sessions
> simultaneously against the same progress.json is unsafe — the second session
> may pick the same entry before the first writes `in_progress`.

---

## Phase 1 — Invoke fix-script-failure

Pass the following to fix-script-failure as if it received a single-report input:

- `tcId`, `specFile` = `{resolvedSpecPath}` (absolute path — fix-script-failure will use it directly, no path prefix added), `errorMsg`, `baseUrl`
- `branch` = `{BRANCH}` (fix-script-failure checks out this branch in specRepoRoot)

Run fix-script-failure phases 1 through 7 inline.

**On completion, record the outcome:**


| fix-script-failure result        | This phase action                         |
| -------------------------------- | ----------------------------------------- |
| PASS + commit SHA                | outcome =`completed`; record SHA          |
| VERIFICATION FAILED (3 attempts) | outcome =`failed`; record last error      |
| POSSIBLE PROD ISSUE              | outcome =`prod_issue`; record observation |
| TIMEOUT                          | outcome =`failed`; record `"timeout"`     |
| git push error                   | outcome =`push_error`; record error text  |

---

## Phase 2 — Update progress.json + Handoff

### 2a. Update the entry

**On `completed`:**

```json
{
  "status": "completed",
  "fixed_at": "<ISO timestamp>",
  "branch": "fix/batch-{VERSION}",
  "fix_summary": "<from fix-script-failure>",
  "commit": "<SHA>"
}
```

**On `failed` / `prod_issue` / `push_error`:**

```json
{
  "status": "failed | prod_issue | push_error",
  "error": "<excerpt>",
  "fix_attempts": <N>
}
```

### 2b. Count remaining + output

Count entries with `"status":"pending"` after this update.

```
═══════════════════════════════════════════════════════
SESSION SUMMARY
Fixed:        {tcId}
Change:       {fix_summary}
Spec:         {specFile}
Verification: PASS | FAIL | TIMEOUT | PROD_ISSUE
Commit:       {commit SHA or "—"}
───────────────────────────────────────────────────────
Progress:     {completed}/{total} failures resolved
Remaining:    {list of still-pending tcIds, or "none"}
═══════════════════════════════════════════════════════
```

If `push_error`: append `Push error: {error}` — user must push manually.

If N > 0 pending, also output the ready-to-paste next-session prompt:

```
NEXT SESSION PROMPT (paste into a new Copilot/Claude session):
─────────────────────────────────────────────────────────────
Continue fixing WDIO script failures from:
{path to the progress.json provided by the user at session start}

Last session fixed {tcId} (status: {outcome}).
branch: {BRANCH} (checked out in specRepoRoot)
Pick the next "pending" entry and continue.
─────────────────────────────────────────────────────────────
```

---

## Multi-session design

Copilot sessions are context-isolated. progress.json is the shared state:

- Session 1: reads progress.json → picks first `pending` → fixes + verifies → marks `completed` → outputs next-session prompt
- User pastes prompt into Session 2: reads same file → picks next `pending` → same flow
- No session carries knowledge of prior sessions — progress.json does all the memory

The branch in the handoff prompt lets the next session reuse the same
branch without re-creating it.
