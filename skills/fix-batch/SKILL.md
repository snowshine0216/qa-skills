---
name: fix-batch
description: >
  Sequentially process every "pending" failure in a ci-batch-report progress.json
  by running fix-script-failure end-to-end per TC in a single Claude Code session.
  Re-invokes the fix-script-failure Skill at the top of every iteration so the
  contract is re-read per TC, runs lint_run_dir.sh after each TC to mechanically
  block under-completed runs, and pauses on every CONFIRM_*/POSSIBLE_PROD_ISSUE/
  ESCALATION_CHOICE signal so the user is asked. Trigger: user provides a path
  to a progress.json with pending failures, or says "continue fixing from
  progress.json".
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

# Fix Batch (Claude Code, sequential, single session)

> **What this skill does:** drives `fix-script-failure` over every `pending` TC
> in one progress.json, in order, in **this** session — no fan-out, no
> per-TC general subagents. The only subagents spawned are the narrow
> `wdio-fix-planner` (Phase 2) and `wdio-verify` (Phase 4) defined inside
> fix-script-failure; everything else (Phase 3 browser verify, edits, commits,
> CONFIRM_* prompts) stays in this session.

> **What this skill does NOT do:** parallelize TCs, auto-yes any CONFIRM
> signal, or hide POSSIBLE_PROD_ISSUE. If you want any of those, this is the
> wrong skill.

---

## Configuration

Reads `~/.qa-skills-config.json`:

```json
{
  "wdioRoot": "/path/to/wdio-root",
  "specRepo": "/path/to/spec-repo",
  "nodeVersion": "20.20.2",
  "specKind": "regression"
}
```

`specRepo` defaults to `wdioRoot` if absent. Both can be overridden via
`SPEC_REPO` / `WDIO_ROOT` env vars.

---

## Inputs

A single argument: absolute path to a `progress.json` produced by
`ci-batch-report` (schema_version 2). Example:

```
/Users/xuyin/Documents/Repository/qa-skills/output/ci-batch-report/<version>-<ts>/progress.json
```

---

## Phase 0 — Setup (once per session)

### 0a. Resolve paths

```bash
PROGRESS_JSON="<absolute path provided by user>"
[[ -f "$PROGRESS_JSON" ]] || { echo "progress.json not found"; exit 1; }

# Use the CURRENT WORKING DIRECTORY's git root (the worktree the user is in),
# NOT the progress.json's location. progress.json typically lives under the
# main repo's `output/` dir, but fix-batch's scripts (lint_run_dir.sh) and
# fix-script-failure's scripts only exist inside the active worktree.
WORKTREE_ROOT="$(git -C "$(pwd)" rev-parse --show-toplevel 2>/dev/null)" \
  || { echo "fix-batch must be invoked from inside a git worktree — pwd is not a git repository"; exit 1; }
[[ -n "$WORKTREE_ROOT" ]] \
  || { echo "fix-batch: WORKTREE_ROOT is empty — invoke from inside the worktree"; exit 1; }
[[ -d "$WORKTREE_ROOT/.claude/skills/fix-batch" ]] \
  || { echo "fix-batch skill not found at $WORKTREE_ROOT/.claude/skills/fix-batch — invoke from the worktree containing this skill"; exit 1; }
SKILL_ROOT="$WORKTREE_ROOT/.claude/skills/fix-script-failure"
FIX_BATCH_ROOT="$WORKTREE_ROOT/.claude/skills/fix-batch"

WDIO_ROOT="${WDIO_ROOT:-$(jq -r '.wdioRoot // empty' ~/.qa-skills-config.json 2>/dev/null)}"
SPEC_REPO="${SPEC_REPO:-$(jq -r '.specRepo // .wdioRoot // empty' ~/.qa-skills-config.json 2>/dev/null)}"
[[ -n "$SPEC_REPO" && -d "$SPEC_REPO/.git" ]] || { echo "SPEC_REPO invalid: $SPEC_REPO"; exit 1; }
```

### 0b. Stale `in_progress` recovery

Any entry with `status=in_progress` and `started_at` older than 30 minutes
(or absent) is re-queued as `pending`:

```bash
NOW=$(date -u +%s)
TMP="${PROGRESS_JSON}.tmp"
jq --argjson now "$NOW" '
  .failures |= map(
    if .status == "in_progress" then
      ((.started_at // "1970-01-01T00:00:00Z") | fromdateiso8601) as $t
      | if ($now - $t) > 1800 then .status = "pending" | .recovered = "stale_in_progress"
        else . end
    else . end
  )
' "$PROGRESS_JSON" > "$TMP" && mv "$TMP" "$PROGRESS_JSON"
```

### 0c. Build the per-TC todo list

Read all `pending` `tc_id`s in order. Create a TodoWrite list with **one item
per TC**. Mark the first as `in_progress`.

```bash
jq -r '.failures[] | select(.status=="pending") | .tc_id' "$PROGRESS_JSON"
```

> The todo list is the loop counter. The session ends when every TC item is
> `completed` or terminally `failed`/`prod_issue`/`push_error`.

---

## The Loop — one iteration per TC

For **each** TC item in the todo list, in order, perform Phases 1–5 below.
Do not start the next TC until the current one is fully recorded in
progress.json AND `lint_run_dir.sh` returned 0.

### Phase 1 — Re-invoke `fix-script-failure` (refresh the contract)

At the top of every iteration call:

```
Skill({ skill: "fix-script-failure" })
```

This re-loads the SKILL.md instructions for fix-script-failure into the
current context. Doing it per TC prevents drift after several iterations of
context accumulation. **Do not skip this step** — it is the cheapest possible
guard against "the agent forgot a phase."

### Phase 2 — Pick the entry, set env, bootstrap run dir

```bash
TC_ID=$(jq -r --arg s "pending" '.failures[] | select(.status==$s) | .tc_id' "$PROGRESS_JSON" | head -n1)
ENTRY=$(jq -c --arg tc "$TC_ID" '.failures[] | select(.tc_id==$tc)' "$PROGRESS_JSON")

export TC_ID
export SPEC_FILE="$(echo "$ENTRY" | jq -r '.spec_file')"
export ERROR_MSG="$(echo "$ENTRY" | jq -r '.justification')"
export BASE_URL="$(echo "$ENTRY"  | jq -r '.base_url')"
export SPEC_REPO
export PROGRESS_JSON

SAFE_TC=$(printf '%s' "$TC_ID" | tr -cs 'a-zA-Z0-9._-' '-' | sed 's/-\+/-/g;s/^-//;s/-$//')
RUN_DIR="$WORKTREE_ROOT/output/fix-script-failure/$SAFE_TC"
mkdir -p "$RUN_DIR/context"
```

### Phase 3 — Phase 1 of fix-script-failure (init + branch)

```bash
bash "$SKILL_ROOT/scripts/phase1.sh" "" "$RUN_DIR"
```

Writes `context/init.json`, `context/iteration.json`, checks out
`fix/batch-YYYYMMDD` in `$SPEC_REPO`, marks the entry `in_progress` with
`started_at`.

> If `init.json` already exists from a prior session, append `--resume` to
> skip iteration.json reset.

### Phase 4 — Phase 2 of fix-script-failure (planner subagent)

```bash
bash "$SKILL_ROOT/scripts/phase2.sh" "$RUN_DIR"
# emits: SPAWN_MANIFEST: <path>
```

Read the manifest. Dispatch the `wdio-fix-planner` subagent based on
`SUBAGENT_RUNTIME` from `.env`:

- **`SUBAGENT_RUNTIME=copilot` (default):**
  ```js
  runSubagent({ agentName: request.dispatch.agentName, prompt: request.dispatch.args.task })
  ```
- **`SUBAGENT_RUNTIME=claude`:**
  ```
  Agent({
    description: request.dispatch.args.label,
    prompt: request.dispatch.args.task
  })
  ```

Write subagent result text to `context/fix_plan_raw.json`, write
`context/spawn_results.json`, then call:

```bash
bash "$SKILL_ROOT/scripts/phase2.sh" "$RUN_DIR" --post
```

The post-step validates the planner JSON (8 required fields) and writes
`context/fix_plan.json`. If validation fails, the script exits non-zero —
treat the TC as `failed`, record the error in progress.json, and move on.

### Phase 5 — Phase 3 of fix-script-failure (browser verify + apply)

This is the section that **stays entirely in this session**. Follow the
fix-script-failure SKILL.md Phase 3 steps verbatim:

1. Read `context/fix_plan.json` and `context/init.json`.
2. Attach `playwright-cli` to the user's running Chrome (`playwright-cli
   attach --cdp=chrome`). If attach fails, **stop and ask the user** —
   never silently fall back.
3. Walk the failing spec in the browser using the `references/phase3*.md`
   guides until you observe the failing UI state.
4. Cross-check the plan's `oldValue`/`newValue` against what you actually see.
5. Apply the **POSSIBLE_PROD_ISSUE rubric** in fix-script-failure SKILL.md.
   If it triggers, emit `POSSIBLE_PROD_ISSUE:` and `AskUserQuestion` —
   do **not** update progress.json yet.
6. Emit and wait on `CONFIRM_SPEC_CHANGE:` for any `.spec.js` edit,
   `CONFIRM_UTILS_CHANGE:` for any `utils/**` edit. Page-objects, locators,
   helpers, constants need no confirmation.
7. Apply edits via the `locatorSnippet` (not line numbers).
8. Commit:
   ```bash
   git -C "$SPEC_REPO" add <files>
   git -C "$SPEC_REPO" commit -m "fix(iter-N): $TC_ID — $fix_summary"
   sha=$(git -C "$SPEC_REPO" rev-parse HEAD)
   ```
9. Record the SHA in `iteration.json` history and progress.json:
   ```bash
   jq --arg s "$sha" '.history[-1].commitSha = $s' "$RUN_DIR/context/iteration.json" \
     > "$RUN_DIR/context/iteration.json.tmp" \
     && mv "$RUN_DIR/context/iteration.json.tmp" "$RUN_DIR/context/iteration.json"

   bash "$SKILL_ROOT/scripts/update_progress.sh" "$TC_ID" \
     "$(jq -n --arg s "$sha" --arg fs "$fix_summary" --argjson n 1 \
       '{commit:$s, fix_summary:$fs, fix_attempts:$n}')"
   ```

### Phase 6 — Phase 4 of fix-script-failure (verify + push)

```bash
bash "$SKILL_ROOT/scripts/phase4.sh" "$RUN_DIR"
# emits: SPAWN_MANIFEST: <path>
```

Dispatch `wdio-verify` (same `SUBAGENT_RUNTIME` branching as Phase 4 above),
write the agent's output to `context/wdio_raw.txt`, then:

```bash
bash "$SKILL_ROOT/scripts/phase4.sh" "$RUN_DIR" --post
```

Handle the signal:

| Signal                    | Action                                                                                |
| ------------------------- | ------------------------------------------------------------------------------------- |
| `PASS`                    | Outcome = `completed`. phase4.sh has already pushed and updated progress.json.        |
| `CONFIRM_REVERT:`         | AskUserQuestion. On yes → `git revert --no-edit <sha>` then re-enter Phase 4 with `--iteration N`. On no → outcome = `failed`. |
| `ESCALATION_CHOICE:`      | Present 3 attempts. AskUserQuestion. Apply user's choice.                             |
| `SERVICE_UNAVAILABLE:`    | AskUserQuestion. retry → re-run phase4 verify; pending → outcome = `pending_verification`. |
| `LOGIN_ERROR:`            | Re-run phase4 verify up to 3× with 5s/15s/30s back-off. Persistent → outcome = `failed`. |
| `TIMEOUT`                 | Outcome = `failed`. Move on.                                                          |
| `PUSH_ERROR`              | Outcome = `push_error`. User must push manually.                                      |

> **PASS path enrichment:** after PASS, follow the fix-script-failure SKILL.md
> instruction to enrich the `fix-learnings.jsonl` tombstone entry. Don't skip.

### Phase 7 — Artifact guard (mandatory, mechanical)

Before marking the TC final and advancing the loop, run:

```bash
bash "$FIX_BATCH_ROOT/scripts/lint_run_dir.sh" "$RUN_DIR" --outcome <outcome>
```

Where `<outcome>` is the value chosen above
(`completed | failed | prod_issue | push_error | timeout`).

If the guard exits non-zero, **the loop stops**. Tell the user exactly which
artifact is missing, and do not advance the todo list. The likely cause is
that one of Phases 3–6 was skipped or partially executed; treat it like a
real bug, not a thing to wave away.

### Phase 8 — Update progress.json + advance todo list

Apply the final outcome to the entry. The exact patch is dictated by the
outcome:

- `completed`: `phase4.sh --post` already wrote `status=completed`,
  `pushed_at`. Add nothing more.
- `failed` / `timeout` / `prod_issue` / `push_error`: write
  `{status, error, fix_attempts}` (and for `prod_issue`, the justification text).

Mark the current TodoWrite item `completed`. Mark the next pending TC item
`in_progress`. Continue the loop until all TC items are terminal.

---

## Final summary (after the loop)

```
═══════════════════════════════════════════════════════
FIX-BATCH SESSION SUMMARY
Total failures:   {N}
  completed:      {x}
  failed:         {y}
  prod_issue:     {z}
  push_error:     {w}
Branch:           fix/batch-{YYYYMMDD}  (in {SPEC_REPO})
Open PR:          auto-created by phase4 via `gh pr create --base <baseBranch> --head fix/batch-{date}` (base branch from config/init.json)
═══════════════════════════════════════════════════════
```

> fix-script-failure phase4 **auto-creates a PR** (best-effort) on PASS using
> `gh pr create`. The base branch is derived from `init.json` (set by phase1
> from env / `~/.qa-skills-config.json`). If PR creation fails, the batch
> continues and the PR URL is left empty in `progress.json`.

---

## What is and is NOT spawned to subagents

| Step                          | Where it runs            | Why                                                                  |
| ----------------------------- | ------------------------ | -------------------------------------------------------------------- |
| Phase 2 fix planner           | subagent (narrow, JSON)  | post-validated by phase2.sh — invalid JSON kicks the run             |
| Phase 4 wdio verifier         | subagent (narrow, regex) | post-parsed by phase4.sh — emits PASS/FAIL/etc. signals back to you  |
| Phase 3 browser verify        | **this session**         | needs to AskUserQuestion on POSSIBLE_PROD_ISSUE                      |
| Apply edits + commit          | **this session**         | needs CONFIRM_SPEC_CHANGE / CONFIRM_UTILS_CHANGE prompts              |
| Phase 4 signal handling       | **this session**         | needs CONFIRM_REVERT / ESCALATION_CHOICE prompts                      |
| Per-TC outcome decision       | **this session**         | mechanically guarded by lint_run_dir.sh                              |
| Outer loop / next-TC pick     | **this session**         | TodoWrite is the loop counter                                        |

---

## Telemetry (run last)

After the session loop ends:

```bash
"${QA_SKILLS_HOME:-$HOME/.qa-skills}/bin/qa-skills-telemetry" "fix-batch" "success" 2>/dev/null || true
```

Replace `success` with `error` if the loop aborted on a guard failure or
unhandled signal.

## Codex compatibility

When this skill emits or consumes a `SPAWN_MANIFEST:`, follow the native Codex dispatch contract in [Codex subagent dispatch](../../docs/reference/codex-subagent-dispatch.md). Keep the manifest task verbatim and wait for the required artifact before resuming the skill.

When this skill emits or consumes a `SPAWN_MANIFEST:` under Grok, follow [Grok subagent dispatch](../../docs/reference/grok-subagent-dispatch.md). Children inherit the parent session’s model and thinking effort.
