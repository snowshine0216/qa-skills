---
name: fix-script-failure
description: >
  Given a failing WDIO spec (via report.md or invoked by fix-batch with extracted
  fields), diagnoses the root cause — element not found, label/text mismatch,
  assertion failure, regex mismatch — applies the correct fix, and verifies it by
  replaying the spec. Also detects potential product bugs: if the UI element is
  structurally absent (not just renamed), reproduces evidence and reports it rather
  than silently patching. In batch mode (called by fix-batch), commits the fix
  inside the shared worktree and pushes. Trigger: report.md with Action = "fix
  script", or user says "fix the failing test" / "repair the script".
---

## Preamble (run first)

```bash
# <!-- qa-skills-telemetry -->
python3 -c 'import time;print(int(time.time()*1000))' > "/tmp/.qa-skills-tel-fix-script-failure" 2>/dev/null || echo "$(date +%s)000" > "/tmp/.qa-skills-tel-fix-script-failure" 2>/dev/null || true
_QS_HOME="${QA_SKILLS_HOME:-$HOME/.qa-skills}"
_UPD=$("$_QS_HOME/bin/qa-skills-update-check" 2>/dev/null || true)
[ -n "$_UPD" ] && echo "$_UPD" || true
```

**BLOCKING REQUIREMENT**: If output contains `UPGRADE_AVAILABLE`, you MUST stop and read `${QA_SKILLS_HOME:-$HOME/.qa-skills}/skills/qa-skills-upgrade/SKILL.md` and follow the inline upgrade flow BEFORE doing anything else. Do NOT skip or defer.

# Fix Script Failure

## Configuration

This skill reads `~/.qa-skills-config.json` for environment-specific settings.
Create the file if it doesn't exist:

```json
{
  "wdioRoot": "/path/to/your/wdio/project",
  "nodeVersion": "20.20.2",
  "specKind": "regression"
}
```

All fields can also be provided as environment variables (`WDIO_ROOT`, `NODE_VERSION`, `SPEC_KIND`).
`wdioRoot` is required; `nodeVersion` and `specKind` have defaults (`20.20.2` and `regression`).

---

Script-driven skill. Invoke orchestrate.sh which handles Phase 1 (init + branch)
and Phase 2 (fix planning spawn), then this agent handles Phase 3 (browser verify + apply)
and calls phase4.sh directly.

> **RULE: `npm run wdio` may ONLY be called in Phase 4. NEVER call it in Phases 1, 2, or 3.**

---

## Invoke

```bash
scripts/orchestrate.sh <input> [--batch <progress_json>]
```

- `<input>`: path to `report.md` (single mode) OR empty string (batch mode — uses TC_ID/SPEC_FILE/ERROR_MSG/BASE_URL env vars)
- `--batch <progress_json>`: path to fix-batch progress.json (batch mode)
- `--iteration N`: re-entry after FAIL+revert (N = current iteration count)

---

## Phase 1 — Init + Branch Setup

Handled entirely by `orchestrate.sh → phase1.sh`. No agent action needed.

**What it does:**
- Creates or reuses the run directory (`output/fix-script-failure/<TC_ID>/`)
- Sets up or reuses the fix branch in the spec repo
- Writes `context/init.json` with TC_ID, SPEC_FILE, ERROR_MSG, BASE_URL

**Output:** `context/init.json` ready; orchestrate.sh proceeds to Phase 2.

---

## Phase 2 — Fix Planning

After orchestrate.sh emits `SPAWN_MANIFEST: <path>`, read the manifest and dispatch based on `SUBAGENT_RUNTIME` from `.env`.

The orchestrating agent reads `SUBAGENT_RUNTIME` directly from the `.env` file
at the repo root (the agent has file-read access), or from the shell environment
if set externally. If `SUBAGENT_RUNTIME` is unset, empty, or any value other than
`claude`, treat as `copilot` (default). Log:
`[fix-script-failure] Dispatching via SUBAGENT_RUNTIME=<value>`

**If `SUBAGENT_RUNTIME=copilot` (default):**
```js
runSubagent({ agentName: request.dispatch.agentName, prompt: request.dispatch.args.task })
```

**If `SUBAGENT_RUNTIME=claude`:**
(Pseudocode representing Claude Code tool invocation, not literal JavaScript)
```
Agent({
  description: request.dispatch.args.label,
  prompt: request.dispatch.args.task
})
```

Write result text to `request.dispatch.args.output_file` (relative to `<run_dir>`).
Write `spawn_results.json` to `<run_dir>/context/` with `{ results: [{ label, status: "completed" }] }`.
Then call `phase2.sh <run_dir> --post` to validate `fix_plan.json`.

**Output:** `context/fix_plan.json` with errorType, strategy, targetFile, locatorSnippet, oldValue, newValue, rationale, confidence.

Proceed to **Phase 3**.

---

## Browser Verification Strategy

For Phase 3, the **default flow is WDIO replay with a debug pause** — see
`references/phase3-wdio-replay.md`. WDIO drives the spec to its failing step
using the real page-objects; the agent attaches `playwright-cli` to WDIO's
Chrome via CDP for inspection.

**Fallback: manual playwright-cli stepping** — only when WDIO replay can't
reach the failing step (broken login, service down, env-cred missing). See
`references/phase3a-login.md`, `phase3b-navigation.md`,
`phase3c-report-step-actions.md`.

**playwright-cli inspection-command reference (used in both default and fallback):**

| Action | Command |
|--------|---------|
| Attach to WDIO Chrome | `playwright-cli attach --cdp=$(bash $SKILL_ROOT/scripts/lib/find_chrome_cdp.sh)` |
| Accessibility snapshot | `playwright-cli snapshot` |
| Take screenshot | `playwright-cli screenshot <path>` |
| Run JavaScript | `playwright-cli eval '<js expression>'` |
| Machine-readable JS output | `playwright-cli --raw eval '<js expression>'` |
| Read page text | `playwright-cli eval '() => document.body.innerText'` |
| Check visibility | `playwright-cli --raw eval '() => !!document.querySelector("<sel>")'` |

For commands that need to mutate the page (click/fill/goto), see `references/phase4-playwright-snippets.md`. Mutation is rarely needed in Phase 3 — WDIO has already driven the page to the failing state.

---

## Phase 3 — Browser Verify + Apply Fix

After `phase2.sh --post` completes and `context/fix_plan.json` is written:

1. Read `context/fix_plan.json` and `context/init.json`

2. **Drive the failing UI state via WDIO replay (default):**

   Read `references/phase3-wdio-replay.md` for the full procedure. The agent runs:

   ```bash
   # 2a. Inject pause above the failing line (locator-snippet from fix_plan.json)
   node "$SKILL_ROOT/scripts/lib/inject_pause.mjs" \
     --spec "$SPEC_REPO/tests/wdio/specs/$SPEC_FILE" \
     --locator-snippet "$LOCATOR_SNIPPET"

   # 2b. Run WDIO in background
   LOG="$RUN_DIR/context/wdio_pause.log"
   ( cd "$SPEC_REPO/tests/wdio" && \
     RETRY=0 npx wdio run ./wdio.conf.ts \
       --specKind regression --tcList="$TC_ID" --baseUrl="$BASE_URL" \
       > "$LOG" 2>&1 & )

   # 2c. Poll for pause marker (~5 min budget)
   for i in $(seq 1 30); do
     sleep 10
     grep -q "\[fsf-pause\] reached" "$LOG" && break
   done
   grep -q "\[fsf-pause\] reached" "$LOG" || \
     { echo "WDIO failed to reach pause"; exit 1; }

   # 2d. Discover Chrome CDP and attach
   playwright-cli attach --cdp="$(bash "$SKILL_ROOT/scripts/lib/find_chrome_cdp.sh")"
   ```

   **Fallback path (rare):** if WDIO replay cannot reach the failing step
   (login broken / service down / env-cred missing), follow the legacy manual
   stepping references — `phase3a-login.md`, `phase3b-navigation.md`,
   `phase3c-report-step-actions.md`, `phase3-alt-api-setup.md`. Do not attempt
   to extend `phase3c-report-step-actions.md` with new mappings; it is
   deprecated in favor of WDIO replay.

3. Observe actual UI state at the pause:
   ```bash
   playwright-cli screenshot "$RUN_DIR/context/at_pause.png"
   playwright-cli snapshot
   playwright-cli --raw eval '<js expression to inspect specific element>'
   ```

   For multi-step diagnosis (TRACE pattern, release-flag checkpoints), see
   `references/phase3-wdio-replay.md` § "Two other diagnostic patterns".

4. Cross-check both signals (error output + browser observation) against plan's `oldValue`/`newValue` — update plan if actual value differs from either

5. Evaluate whether observed failures indicate a product issue using this rubric:

   **Trigger `POSSIBLE_PROD_ISSUE:` if ANY of the following:**
   - Element is structurally absent from DOM and cannot be found by switching locators
     (id, aria-label, text content, xpath) — the element was removed or never rendered
   - You have manually executed all spec steps in the browser, element IS present and
     interactable, but the actual UI outcome (value/state/navigation) differs from the
     spec's expected value in a way that is NOT a locator or selector problem —
     the product behavior itself is wrong

   **Do NOT trigger `POSSIBLE_PROD_ISSUE:` for:**
   - Locator broken or selector out of date (element exists, wrong selector)
   - Timing issue (element not yet displayed/enabled, retry would pass)
   - Missing prerequisite step in the spec
   - Environment, auth, or network issue

   When emitting `POSSIBLE_PROD_ISSUE:`:
   - Include all manual reproduce steps taken in the browser
   - Include a screenshot showing actual vs expected state
   - State clearly whether the element was absent OR present-but-wrong-behavior
   - For absent-element: confirm that locator switching was attempted

   After emitting, **STOP** and wait for user confirmation. Do NOT update progress.json yet.

6. Determine all files to modify (spec, locator, constants, helper — any file the plan touches)

**Guardrails — confirm only for:**
- Editing a `.spec.js` file: emit `CONFIRM_SPEC_CHANGE:` signal and wait for user confirmation
- Reverting a previous commit: emit `CONFIRM_REVERT:` signal and wait for user confirmation
- Editing any file under `utils/`: emit `CONFIRM_UTILS_CHANGE:` signal and wait for user confirmation
- All other files (page objects, locators, helpers, constants): apply directly, no confirmation

7. Apply edits using the `locatorSnippet` to uniquely locate the target (not line numbers)

8. After all edits, commit:
   ```bash
   git -C "$SPEC_REPO" add <files>
   git -C "$SPEC_REPO" commit -m "fix(iter-N): $TC_ID — $fix_summary"
   ```

9. Write the commit SHA to `context/iteration.json` history entry:
    ```bash
    jq '.history[-1].commitSha = "<sha>"' context/iteration.json > context/iteration.json.tmp
    mv context/iteration.json.tmp context/iteration.json
    ```

10. Update progress.json (batch mode):
    ```bash
    update_progress.sh "$TC_ID" "{\"fix_summary\":\"$fix_summary\",\"commit\":\"$sha\",\"fix_attempts\":$iter}"
    ```

11. **Cleanup before Phase 4:**

    ```bash
    # Remove the pause markers (idempotent; required before commit).
    node "$SKILL_ROOT/scripts/lib/remove_pause.mjs" \
      --spec "$SPEC_REPO/tests/wdio/specs/$SPEC_FILE"
    # Stop the paused WDIO process and chromedriver.
    bash "$SKILL_ROOT/scripts/lib/kill_wdio.sh" "$TC_ID"
    ```

    The `lint_run_dir.sh` guard rejects `outcome=completed` if the pause marker
    leaked through — treat that as a real bug, not a thing to wave away.

12. Call `phase4.sh`:
    ```bash
    bash scripts/phase4.sh "$RUN_DIR"
    ```

---

## Phase 4 — Verify + Push

After `phase4.sh` emits `SPAWN_MANIFEST:`, read the manifest and dispatch based on `SUBAGENT_RUNTIME`:

**If `SUBAGENT_RUNTIME=copilot` (default):**
```js
runSubagent({ agentName: request.dispatch.agentName, prompt: request.dispatch.args.task })
```

**If `SUBAGENT_RUNTIME=claude`:**
(Pseudocode representing Claude Code tool invocation, not literal JavaScript)
```
Agent({
  description: request.dispatch.args.label,
  prompt: request.dispatch.args.task
})
```

Write result text to `request.dispatch.args.output_file` (relative to `<run_dir>`).
Write `spawn_results.json` to `<run_dir>/context/`.
Then call `phase4.sh <run_dir> --post` to parse the result.

Handle the output signal from `phase4.sh --post`:
- `PASS` → the learnings store is updated automatically by `phase4.sh` via `bin/learnings-save`. Mark TC done.
- `CONFIRM_REVERT:` → handle as described in Signal Handling
- `ESCALATION_CHOICE:` → handle as described in Signal Handling
- `SERVICE_UNAVAILABLE:` → handle as described in Signal Handling
- `LOGIN_ERROR:` → retry verify (up to 3 times with 5s/15s/30s back-off)
- `TIMEOUT` → mark TC as failed, move on

---

## Re-entry on FAIL + Revert

After user confirms `CONFIRM_REVERT:`:
```bash
git -C "$SPEC_REPO" revert --no-edit "$COMMIT_SHA"
scripts/orchestrate.sh "$INPUT" --iteration $NEXT_ITER [--batch "$PROGRESS_JSON"]
```

The `--iteration N` flag causes orchestrate.sh to skip Phase 1 and jump to Phase 2 (re-plan with retry_error.json context).

---

## Signal Handling

Signals emitted by orchestrate.sh and phase scripts. Handle after each script exits.

### `SPAWN_MANIFEST: <path>`

Read the manifest JSON at `<path>`. For each request in `requests[]`, dispatch based on `SUBAGENT_RUNTIME`:

**If `SUBAGENT_RUNTIME=copilot` (default):**
```js
runSubagent({ agentName: request.dispatch.agentName, prompt: request.dispatch.args.task })
```

**If `SUBAGENT_RUNTIME=claude`:**
(Pseudocode representing Claude Code tool invocation, not literal JavaScript)
```
Agent({
  description: request.dispatch.args.label,
  prompt: request.dispatch.args.task
})
```

Write the result text to the file named in `request.dispatch.args.output_file` (resolved relative to `<run_dir>`).
Write `spawn_results.json` to `<run_dir>/context/` with `{ results: [{ label, status: "completed" }] }`.

### `CONFIRM_SPEC_CHANGE: file=<f> line=<N>`
  `  old: <old>`
  `  new: <new>`
  `  reason: <rationale>`

Show the proposed spec.js edit to the user. AskUserQuestion:
> "Apply this spec.js change? (yes/no/edit)"

- **yes**: proceed with apply (Phase 3 continues with spec change approved)
- **no**: stop this TC, mark as `manual_review_needed`
- **edit**: allow user to provide corrected value, then apply

### `CONFIRM_UTILS_CHANGE: file=<f> line=<N>`
  `  old: <old>`
  `  new: <new>`
  `  reason: <rationale>`

Show the proposed utils file edit to the user. AskUserQuestion:
> "This change affects a shared utils file. Apply? (yes/no/edit)"

- **yes**: proceed with apply
- **no**: stop this TC, mark as `manual_review_needed`
- **edit**: allow user to provide corrected value, then apply

### `CONFIRM_REVERT: commit=<sha> attempt=<N>/3`
  `  justification: <last_error>`

Show user the commit SHA, attempt number, and last error. AskUserQuestion:
> "Revert commit <sha> and try a different approach? (yes/no)"

- **yes**: `git -C $SPEC_REPO revert --no-edit <sha>`, then re-invoke `orchestrate.sh --iteration N`
- **no**: stop, mark as `manual_review_needed`

### `SERVICE_UNAVAILABLE: <detail>`

AskUserQuestion:
> "Service unavailable: <detail>. Wait for recovery and retry, or mark this TC as pending_verification?"

- **retry**: wait and re-run from Phase 4
- **pending**: mark TC done for now, move to next

### `ESCALATION_CHOICE: tc=<tcId>`
```
Attempt 1: <plan summary> → <last error>
Attempt 2: <plan summary> → <last error>
Attempt 3: <plan summary> → <last error>

Options: continue-manual | mark-failed | assign-to-author
```

Present all 3 attempts to user via AskUserQuestion. Apply their choice.

### `POSSIBLE_PROD_ISSUE: <detail>`

**STOP immediately. Do NOT update progress.json yet.**

Present the following to the user via AskUserQuestion:

```
Possible product issue detected — no script change applied.

Justification:
  <explain why this is a product issue, not a test script issue>
  e.g. "Element '<selector>' is absent from the DOM at this URL. Switching locators
  (id, aria-label, text, xpath) all failed. The UI state matches the error exactly —
  the element was removed or never rendered."

Reproduce steps:
  1. Log in as <role> at <BASE_URL>
  2. Navigate to <path / screen>
  3. <Any prerequisite actions from the spec>
  4. Observe: <what is missing or broken>

Screenshot: <path> (use `$B screenshot` or MCP `screenshot()` depending on BROWSER_MODE)

Confirm: mark TC as prod_issue and record in progress.json? (yes / no / investigate-more)
```

- **yes**: call `update_progress.sh "$TC_ID" '{"status":"prod_issue","justification":"<detail>"}'`, then stop this TC
- **no**: treat as a script or environment issue, not a product issue. Resume from
  Phase 3 step 6 (apply the fix from fix_plan.json) → Phase 4 verification.
  Do NOT update progress.json with prod_issue status.
- **investigate-more**: continue Phase 3 browser investigation before deciding

---

## Learnings Store

The fix-script-failure skill maintains a persistent experience store in `skills/fix-script-failure/learnings/` to improve fix quality over time.

### How it works

- **Retrieval (pre-planner)**: Before Phase 2, `orchestrate.sh` calls `bin/learnings-search --mode=plan` and writes `context/relevant_patterns.json`. The wdio-fix-planner agent reads this to inform its strategy.
- **Save on PASS**: `phase4.sh` calls `bin/learnings-save` with `pass-iter-gt-0` or `pass-iter-0-trivial` trigger after a successful WDIO run.
- **Save on FAIL escalation**: `phase4.sh` calls `bin/learnings-save --trigger fail-manual-review` before emitting `ESCALATION_CHOICE`.
- **Verify-side upgrade**: On FAIL, `phase4.sh` checks `--mode=verify` to surface patterns with a `verify_signal`; if found, saves with `verify-upgrade-hit`.
- **Short-circuit**: On iter > 0 FAIL, `--mode=short-circuit` may escalate immediately if patterns indicate a non-script issue.

### CLI tools

| Tool | Purpose |
|------|---------|
| `bin/learnings-search` | Retrieve relevant patterns (plan/verify/short-circuit modes) |
| `bin/learnings-save` | Save a fix outcome and optionally auto-draft a pattern |
| `bin/learnings-stats` | View store health metrics |
| `bin/learnings-reindex` | Rebuild `index.json` after pattern edits |
| `bin/learnings-replay` | Regression eval against a progress.json |
| `bin/learnings-compact` | Find candidate merge pairs by signature overlap |

### Adding patterns

Drop a new `.md` file into `skills/fix-script-failure/learnings/patterns/<category>/` with valid YAML frontmatter (see `_template.md`), then run:

```bash
node skills/fix-script-failure/bin/learnings-reindex --root skills/fix-script-failure/learnings
```

---

## References

| Phase | Read |
|-------|------|
| Browser strategy | `SKILL.md` → Browser Verification Strategy section above |
| Phase 3 default | `references/phase3-wdio-replay.md` |
| Phase 3 login (fallback) | `references/phase3a-login.md` |
| Phase 3 navigation (fallback) | `references/phase3b-navigation.md` |
| Phase 3 steps (deprecated) | `references/phase3c-report-step-actions.md` |
| Phase 3 API | `references/phase3-alt-api-setup.md` |
| Phase 3/4 browser | `references/phase4-playwright-snippets.md` |
| Credentials | `references/credentials-lookup.md` |
| Fix heuristics | `references/fix-rubrics.md` |

## Telemetry (run last)

After completing this skill's workflow, run this to record usage:

```bash
"${QA_SKILLS_HOME:-$HOME/.qa-skills}/bin/qa-skills-telemetry" "fix-script-failure" "success" 2>/dev/null || true
```

If the skill errored, replace "success" with "error". If unsure, use "unknown".
This is fire-and-forget, opt-in, and never blocks your workflow.

## Codex compatibility

When this skill emits or consumes a `SPAWN_MANIFEST:`, follow the native Codex dispatch contract in [Codex subagent dispatch](../../docs/reference/codex-subagent-dispatch.md). Keep the manifest task verbatim and wait for the required artifact before resuming the skill.

When this skill emits or consumes a `SPAWN_MANIFEST:` under Grok, follow [Grok subagent dispatch](../../docs/reference/grok-subagent-dispatch.md). Children inherit the parent session’s model and thinking effort.
