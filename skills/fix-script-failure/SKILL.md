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
SPAWN_BRIDGE=orchestrator scripts/orchestrate.sh <input> [--batch <progress_json>]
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
runSubagent({ agentName: request.openclaw.agentName, prompt: request.openclaw.args.task })
```

**If `SUBAGENT_RUNTIME=claude`:**
(Pseudocode representing Claude Code tool invocation, not literal JavaScript)
```
Agent({
  description: request.openclaw.args.label,
  prompt: request.openclaw.args.task
})
```

Write result text to `request.openclaw.args.output_file` (relative to `<run_dir>`).
Write `spawn_results.json` to `<run_dir>/context/` with `{ results: [{ label, status: "completed" }] }`.
Then call `phase2.sh <run_dir> --post` to validate `fix_plan.json`.

**Output:** `context/fix_plan.json` with errorType, strategy, targetFile, locatorSnippet, oldValue, newValue, rationale, confidence.

Proceed to **Phase 3**.

---

## Browser Tool Detection

Before starting Phase 3, detect which browser tool is available. **gstack browse (`$B`) is preferred**; fall back to VS Code MCP browser tools only if `$B` is not available.

```bash
# Detect gstack browse binary
_ROOT=$(git rev-parse --show-toplevel 2>/dev/null)
B=""
[ -n "$_ROOT" ] && [ -x "$_ROOT/.claude/skills/gstack/browse/dist/browse" ] && B="$_ROOT/.claude/skills/gstack/browse/dist/browse"
[ -z "$B" ] && [ -x "$HOME/.claude/skills/gstack/browse/dist/browse" ] && B="$HOME/.claude/skills/gstack/browse/dist/browse"
if [ -x "$B" ]; then
  echo "BROWSER_MODE=gstack"
  echo "B=$B"
else
  echo "BROWSER_MODE=mcp"
fi
```

Set `BROWSER_MODE` for the rest of the session:

| `BROWSER_MODE` | Tools available | How to use |
|----------------|-----------------|------------|
| `gstack` | `$B goto`, `$B snapshot`, `$B click`, `$B fill`, `$B js`, `$B screenshot`, `$B text`, `$B hover`, `$B wait`, `$B handoff` | Bash tool — run `$B <command>` |
| `mcp` | `open_browser_page`, `read_page`, `run_playwright_code`, `navigate_page`, `click_element`, `type_in_page`, `screenshot` | MCP tools (VS Code Copilot) |

**Command mapping (gstack browse → MCP fallback):**

| Action | gstack browse (`$B`) | MCP fallback |
|--------|----------------------|--------------|
| Open / navigate to URL | `$B goto <url>` | `open_browser_page(url)` or `navigate_page(url)` |
| Read page state (accessibility tree) | `$B snapshot -i` | `read_page()` |
| Read page text | `$B text` | `read_page()` |
| Click element | `$B click <sel\|@ref>` | `click_element(sel)` |
| Fill input | `$B fill <sel\|@ref> <value>` | `type_in_page(sel, val)` |
| Run JavaScript | `$B js <expr>` | `run_playwright_code(...)` |
| Take screenshot | `$B screenshot <path>` | `screenshot(path)` |
| Hover element | `$B hover <sel\|@ref>` | `run_playwright_code("await page.hover(...)")` |
| Wait for element | `$B wait <sel>` | `run_playwright_code("await page.waitForSelector(...)")` |
| Check element state | `$B is visible <sel>` | `run_playwright_code("await page.isVisible(...)")` |
| View screenshot | Read tool on the PNG path | `view_image(path)` |
| Diff before/after | `$B snapshot -D` | Two `read_page()` calls + manual diff |
| Handle CAPTCHA/2FA | `$B handoff "reason"` then `$B resume` | Ask user to complete manually |

> **All reference files below use gstack browse (`$B`) as the primary syntax.** Each section includes an "MCP fallback" note showing the equivalent MCP tool call. Use the mapping above when `BROWSER_MODE=mcp`.

---

## Phase 3 — Browser Verify + Apply Fix

After `phase2.sh --post` completes and `context/fix_plan.json` is written:

1. Read `context/fix_plan.json` and `context/init.json`

2. **Open browser and navigate to the failing UI state by following the steps defined in failed spec file:**
   - Read `references/credentials-lookup.md` → look up login credentials
   - Read `references/phase3a-login.md` → log in
   - Read `references/phase3b-navigation.md` → navigate to dashboard/dossier/report
   - Read `references/phase3c-report-step-actions.md` → execute prerequisite steps up to the failing one
   - Read `references/phase3-alt-api-setup.md` → call API if needed
   - Read `references/phase4-playwright-snippets.md` → for other UI manipulations

3. Observe actual UI state at the point of failure:
   - **gstack:** `$B screenshot /tmp/fix-evidence.png` + `$B snapshot -i` + `$B js <expr>`
   - **MCP fallback:** `screenshot(path)` + `read_page()` + `run_playwright_code(...)`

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

11. Call `phase4.sh`:
    ```bash
    bash scripts/phase4.sh "$RUN_DIR"
    ```

---

## Phase 4 — Verify + Push

After `phase4.sh` emits `SPAWN_MANIFEST:`, read the manifest and dispatch based on `SUBAGENT_RUNTIME`:

**If `SUBAGENT_RUNTIME=copilot` (default):**
```js
runSubagent({ agentName: request.openclaw.agentName, prompt: request.openclaw.args.task })
```

**If `SUBAGENT_RUNTIME=claude`:**
(Pseudocode representing Claude Code tool invocation, not literal JavaScript)
```
Agent({
  description: request.openclaw.args.label,
  prompt: request.openclaw.args.task
})
```

Write result text to `request.openclaw.args.output_file` (relative to `<run_dir>`).
Write `spawn_results.json` to `<run_dir>/context/`.
Then call `phase4.sh <run_dir> --post` to parse the result.

Handle the output signal from `phase4.sh --post`:
- `PASS` → enrich the fix-learning entry, then mark TC done:
  1. Read `context/fix_plan.json` and `context/init.json`
  2. Read the last line of `$SKILL_ROOT/references/fix-learnings.jsonl` (the tombstone just written)
  3. Replace it with a rich entry containing ALL these fields:
     - `ts` — from tombstone
     - `tcId`, `specFile`, `errorMsg` — from init.json
     - `errorType`, `strategy`, `targetFile`, `locatorSnippet`,
       `oldValue`, `newValue`, `rationale`, `confidence` — from fix_plan.json
     - `additionalEdits` — from fix_plan.json (omit key if absent)
     - `rootCause` — your synthesis: 2–3 technical sentences explaining WHY this
       class of error occurs (the mechanism, not a restatement of the error message)
     - `recognitionTip` — 1–2 sentences on how to spot this pattern quickly in
       future error messages
     - `generalizability` — 1–2 sentences on how broadly the fix pattern applies
     - `_enriched`: true
  4. Use `jq -c` to compact to a single line, replace the last line:
     ```bash
     # Remove last line (tombstone) and append rich entry
     head -n -1 "$SKILL_ROOT/references/fix-learnings.jsonl" > /tmp/fl_tmp && mv /tmp/fl_tmp "$SKILL_ROOT/references/fix-learnings.jsonl"
     echo '<rich_json_line>' >> "$SKILL_ROOT/references/fix-learnings.jsonl"
     ```
  5. TC is done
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
SPAWN_BRIDGE=orchestrator scripts/orchestrate.sh "$INPUT" --iteration $NEXT_ITER [--batch "$PROGRESS_JSON"]
```

The `--iteration N` flag causes orchestrate.sh to skip Phase 1 and jump to Phase 2 (re-plan with retry_error.json context).

---

## Signal Handling

Signals emitted by orchestrate.sh and phase scripts. Handle after each script exits.

### `SPAWN_MANIFEST: <path>`

Read the manifest JSON at `<path>`. For each request in `requests[]`, dispatch based on `SUBAGENT_RUNTIME`:

**If `SUBAGENT_RUNTIME=copilot` (default):**
```js
runSubagent({ agentName: request.openclaw.agentName, prompt: request.openclaw.args.task })
```

**If `SUBAGENT_RUNTIME=claude`:**
(Pseudocode representing Claude Code tool invocation, not literal JavaScript)
```
Agent({
  description: request.openclaw.args.label,
  prompt: request.openclaw.args.task
})
```

Write the result text to the file named in `request.openclaw.args.output_file` (resolved relative to `<run_dir>`).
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

## References

| Phase | Read |
|-------|------|
| Browser detection | `SKILL.md` → Browser Tool Detection section above |
| Phase 3 login | `references/phase3a-login.md` |
| Phase 3 navigation | `references/phase3b-navigation.md` |
| Phase 3 steps | `references/phase3c-report-step-actions.md` |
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
