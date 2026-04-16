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
# <!-- qa-skills-telemetry -->
python3 -c 'import time;print(int(time.time()*1000))' > "/tmp/.qa-skills-tel-fix-batch" 2>/dev/null || echo "$(date +%s)000" > "/tmp/.qa-skills-tel-fix-batch" 2>/dev/null || true
_QS_HOME="${QA_SKILLS_HOME:-$HOME/.qa-skills}"
_UPD=$("$_QS_HOME/bin/qa-skills-update-check" 2>/dev/null || true)
[ -n "$_UPD" ] && echo "$_UPD" || true
```

**BLOCKING REQUIREMENT**: If output contains `UPGRADE_AVAILABLE`, you MUST stop and read `${QA_SKILLS_HOME:-$HOME/.qa-skills}/skills/qa-skills-upgrade/SKILL.md` and follow the inline upgrade flow BEFORE doing anything else. Do NOT skip or defer.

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

## Phase 0c — Bootstrap Run Directory (REQUIRED before Phase 1)

Before any fix work, create the run directory and context files that `phase4.sh` requires.
Read `~/.qa-skills-config.json` for `wdioRoot` and `specKind`.

```bash
SKILL_ROOT="${QA_SKILLS_HOME:-$HOME/.qa-skills}/.github/skills/fix-script-failure"
WDIO_ROOT=$(jq -r '.wdioRoot // empty' ~/.qa-skills-config.json 2>/dev/null)
SPEC_REPO=$(jq -r '.specRepo // empty' ~/.qa-skills-config.json 2>/dev/null || echo "$WDIO_ROOT")

RUN_DIR="$SKILL_ROOT/../../../output/fix-script-failure/{tcId}"
mkdir -p "$RUN_DIR/context"

export TC_ID="{tcId}"
export SPEC_FILE="{specFile}"          # bare path, e.g. snapshot/Foo.spec.js
export ERROR_MSG="{errorMsg}"
export BASE_URL="{baseUrl}"
export SPEC_REPO="$SPEC_REPO"
export PROGRESS_JSON="{absolute path to progress.json}"

bash "$SKILL_ROOT/scripts/phase1.sh" "" "$RUN_DIR"
```

`phase1.sh` writes `$RUN_DIR/context/init.json` and `context/iteration.json`, checks out the
branch in SPEC_REPO, and marks the entry `in_progress` in progress.json.

> If `$RUN_DIR/context/init.json` already exists (resumed session), pass `--resume` to
> `phase1.sh` to skip the branch checkout and iteration.json reset.

---

## Phase 1 — Invoke fix-script-failure (diagnosis + fix)

Pass the following to fix-script-failure as if it received a single-report input:

- `tcId`, `specFile` = `{resolvedSpecPath}` (absolute path — fix-script-failure will use it directly, no path prefix added), `errorMsg`, `baseUrl`
- `branch` = `{BRANCH}` (fix-script-failure checks out this branch in specRepoRoot)
- `RUN_DIR` = path written in Phase 0c (pass to every subsequent script)

Run fix-script-failure **phases 2 and 3 only** (Phase 1 / init already done in Phase 0c):
- Phase 2: fix planning (spawn `wdio-fix-planner` agent via SPAWN_MANIFEST from `phase2.sh`)
- Phase 3: browser verify + apply fix + commit + write `context/iteration.json` history entry

After the commit is made, update progress.json with the commit SHA:
```bash
bash "$SKILL_ROOT/scripts/update_progress.sh" "$TC_ID" \
  "$(jq -n --arg s "$fix_summary" --arg c "$commit_sha" --argjson n $fix_attempts \
    '{"fix_summary":$s,"commit":$c,"fix_attempts":$n}')"
```

---

## Phase 1b — Verify via phase4.sh + wdio-verify agent

**ALWAYS use phase4.sh — never craft the wdio command manually.**
`phase4.sh` reads `context/init.json` and builds the correct `--baseUrl`, `HEADLESS=true`,
`--specKind`, `nvm use`, `--tcList`, and `--grep` flags automatically.

```bash
# Pre-spawn: build SPAWN_MANIFEST
bash "$SKILL_ROOT/scripts/phase4.sh" "$RUN_DIR"
# → emits: SPAWN_MANIFEST: $RUN_DIR/context/phase4_spawn_manifest.json

# Read manifest and spawn wdio-verify
MANIFEST=$(cat "$RUN_DIR/context/phase4_spawn_manifest.json")
# runSubagent({ agentName: "wdio-verify", prompt: <manifest requests[0].openclaw.args.task> })
# Write result text to: $RUN_DIR/context/wdio_raw.txt
# Write spawn_results.json to: $RUN_DIR/context/

# Post-spawn: parse result + update progress.json + push branch
bash "$SKILL_ROOT/scripts/phase4.sh" "$RUN_DIR" --post
# → emits: PASS | CONFIRM_REVERT: | ESCALATION_CHOICE: | SERVICE_UNAVAILABLE: | LOGIN_ERROR:
```

Handle each signal from `phase4.sh --post` as described in fix-script-failure SKILL.md Phase 4.

**On completion, record the outcome:**

| `phase4.sh --post` signal        | This phase action                         |
| -------------------------------- | ----------------------------------------- |
| `PASS`                           | outcome = `completed`; record SHA         |
| `CONFIRM_REVERT:` (3× attempts)  | outcome = `failed`; record last error     |
| `ESCALATION_CHOICE:`             | outcome = `failed`; record last error     |
| `POSSIBLE_PROD_ISSUE:` (Phase 3) | outcome = `prod_issue`; record observation|
| `TIMEOUT`                        | outcome = `failed`; record `"timeout"`    |
| `PUSH_ERROR`                     | outcome = `push_error`; record error text |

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

## Telemetry (run last)

After completing this skill's workflow, run this to record usage:

```bash
"${QA_SKILLS_HOME:-$HOME/.qa-skills}/bin/qa-skills-telemetry" "fix-batch" "success" 2>/dev/null || true
```

If the skill errored, replace "success" with "error". If unsure, use "unknown".
This is fire-and-forget, opt-in, and never blocks your workflow.
