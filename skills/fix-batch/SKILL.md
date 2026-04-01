---
name: fix-batch
description: >
  Given a ci-batch-report progress.json, picks the first pending failure,
  creates or reuses a shared git worktree in the web-dossier repo, runs
  fix-script-failure for that TC, updates progress.json, and outputs the
  next-session prompt. One session fixes one TC. Designed for Copilot's
  session-isolated context: no session carries knowledge of prior sessions —
  progress.json is the shared state. Trigger: user says "continue fixing from
  progress.json" or provides a progress.json path.
---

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

| progress.json field | Skill variable |
|--------------------|----------------|
| `base_url` | `baseUrl` |
| `tc_id` | `tcId` |
| `spec_file` | `specFile` |
| `justification` | `errorMsg` |
| `mstr_platform_version` | `VERSION` |

Mark the entry `"status":"in_progress"` and add `"started_at": <ISO timestamp>`.

> **Single-session only.** No atomic lock is available. Running two sessions
> simultaneously against the same progress.json is unsafe — the second session
> may pick the same entry before the first writes `in_progress`.

### 0c. Create or reuse worktree in web-dossier

Resolve `WEB_DOSSIER_ROOT` dynamically (same logic as fix-script-failure's wdioRoot,
but one level up — the repo root containing `tests/wdio/`):

```bash
# 1. Check config cache
WEB_DOSSIER_ROOT=$(jq -r '.wdioRoot // empty' ~/.qa-skills-config.json 2>/dev/null \
  | sed 's|/tests/wdio$||')

# 2. Auto-detect from CWD
if [ -z "$WEB_DOSSIER_ROOT" ]; then
  REPO_ROOT=$(git rev-parse --show-toplevel 2>/dev/null)
  if [ -f "$REPO_ROOT/tests/wdio/wdio.conf.js" ] || [ -f "$REPO_ROOT/tests/wdio/wdio.conf.ts" ]; then
    WEB_DOSSIER_ROOT="$REPO_ROOT"
  fi
fi

# 3. Ask user if still not found
# "Where is your web-dossier repo root? (e.g. /path/to/web-dossier)"
```

```bash
BRANCH="fix/batch-${VERSION}"
WORKTREE="${WEB_DOSSIER_ROOT}/.claude/worktrees/fix-batch-${VERSION}"

# Three-way check:
if git -C "$WEB_DOSSIER_ROOT" worktree list | grep -qF "$WORKTREE"; then
  # Case 1: worktree exists — reuse
  echo "Reusing worktree: $WORKTREE"
elif git -C "$WEB_DOSSIER_ROOT" rev-parse --verify "$BRANCH" 2>/dev/null; then
  # Case 2: branch exists, no worktree — add without -b
  git -C "$WEB_DOSSIER_ROOT" worktree add "$WORKTREE" "$BRANCH"
else
  # Case 3: neither — create branch and worktree
  git -C "$WEB_DOSSIER_ROOT" worktree add "$WORKTREE" -b "$BRANCH"
fi
```

### 0d. Resolve spec path inside worktree

`resolvedSpecPath` = `{WORKTREE}/specs/regression/{specFile}`

If the file is not found at that path, use `file_search` inside `{WORKTREE}` to
locate the actual absolute path.

---

## Phase 1 — Invoke fix-script-failure

Pass the following to fix-script-failure as if it received a single-report input:
- `tcId`, `specFile` = `{resolvedSpecPath}` (absolute path — fix-script-failure Phase 2 will use it directly, no path prefix added), `errorMsg`, `baseUrl`
- `worktreePath` = `{WORKTREE}`, `branch` = `{BRANCH}` (enables Phase 7 in fix-skill)

Run fix-script-failure phases 1 through 7 inline.

**On completion, record the outcome:**

| fix-script-failure result | This phase action |
|---------------------------|-------------------|
| PASS + commit SHA | outcome = `completed`; record SHA |
| VERIFICATION FAILED (3 attempts) | outcome = `failed`; record last error |
| POSSIBLE PROD ISSUE | outcome = `prod_issue`; record observation |
| TIMEOUT | outcome = `failed`; record `"timeout"` |
| git push error | outcome = `push_error`; record error text |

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
Worktree already exists at: {WORKTREE} (branch: {BRANCH})
Pick the next "pending" entry and continue.
─────────────────────────────────────────────────────────────
```

---

## Multi-session design

Copilot sessions are context-isolated. progress.json is the shared state:

- Session 1: reads progress.json → picks first `pending` → fixes + verifies → marks `completed` → outputs next-session prompt
- User pastes prompt into Session 2: reads same file → picks next `pending` → same flow
- No session carries knowledge of prior sessions — progress.json does all the memory

The worktree path in the handoff prompt lets the next session reuse the same
branch without re-creating it.
