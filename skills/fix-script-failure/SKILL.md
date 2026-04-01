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

# Fix Script Failure

Diagnose and repair a WDIO spec that is failing. Phases: parse → locate →
reproduce → inspect → fix → verify → commit.

---

## Phase 1 — Parse the report

Read the `report.md` provided by the user (or use fields already extracted by
fix-batch: `tcId`, `specFile`, `errorMsg`, `baseUrl`, `mstrUser`, `worktreePath`,
`branch`).

> `errorMsg` is populated by the caller — from the report.md "Justification"
> column (single mode) or from progress.json `justification` (batch mode). All
> phases below use `errorMsg` exclusively.

**From report.md**, extract:

| Field | Where |
|-------|-------|
| `tcId` | Table column "TC ID" |
| `specFile` | Table column "Spec File" (relative to `specs/regression/`) |
| `errorMsg` | Table column "Justification" |
| `baseUrl` | Header line `**Base URL:**` |

If `baseUrl` is missing: ask the user once for it.

Resolve `wdioRoot` from environment assumptions. Also resolve `mstrUser` from the
credentials constant for the target environment — needed by Phase 6 even if
Phase 3 is skipped.

---

## Phase 2 — Locate the failure in the spec

Read the spec file. Path resolution depends on mode:
- **Single-report mode:** `{wdioRoot}/specs/regression/{specFile}` (specFile is a relative path from report.md)
- **Batch mode** (fix-batch passes `worktreePath`): use `specFile` directly as an absolute path — fix-batch already resolved it to `{worktreePath}/specs/regression/...` and passes it as-is. Do NOT prepend any prefix.

1. Find the `it('[{tcId}]…')` block.
2. Locate the step matching `errorMsg` (text fragment in XPath or helper argument).
3. Record: **method**, **current expected value**, **line number**.
4. Read imports for credentials constant and dossier/project IDs.
5. Record `mstrUser` from the credentials constant (needed by Phase 6).

### 2b — Classify the error

| Error message pattern | Fix strategy |
|----------------------|--------------|
| `element ("...") still not displayed after Nms` | Label/element changed — inspect actual UI |
| `toContain('...')` / `toMatch('...')` assertion failure | Text changed — inspect tooltip or element |
| `regex_... .test(...) toBe(true)` failure | Regex too strict — update pattern |
| XPath `text='...'` not found | Menu/button label changed — inspect UI |

**If regex or assertion mismatch (not XPath element-not-found): skip Phase 3, go directly to Phase 4.**

---

## Phase 3 — Reproduce in the VS Code internal browser

> Skip if error is tooltip/assertion mismatch. Skip if `beforeAll` requires
> `createCustomApp` or `setTemplate` — use Phase 3-alt instead.

Use `open_browser_page`, `navigate_page`, `read_page`, `click_element`,
`run_playwright_code`.

**3a.** Open `baseUrl`, log in with `mstrUser` / password from credentials constants.

**3b.** Navigate to `{baseUrl}app/{projectId}/{dossierId}`. Wait up to 8 s for grid.

**3c.** Execute prerequisite steps from spec (stop just before the failing one).
See **Reference: Common step → browser action mappings** below.

**Phase 3-alt — API setup via curl:** See **Reference: API setup via curl** below.
Cleanup (Step 5): `rm -f /tmp/mstr_cookies.txt`

---

## Phase 4 — Inspect the actual UI

**Tooltip inspection** — See **Reference: Playwright snippets** below.

**Context menu extraction** (for XPath element-not-found errors):
1. Open the context menu on the target column header.
2. Extract all visible menu item texts via `run_playwright_code`.
3. Match against current expected value (exact > prefix > contains).
4. If no match: take a screenshot, show it, ask user to identify the correct label.

---

## Phase 5 — Apply the fix

1. Use `replace_string_in_file` to patch the spec (3–5 lines of context).
2. If multiple calls use the same wrong string: use `multi_replace_string_in_file`.
3. After applying: record `fix_summary` — one-line description of what changed,
   e.g. `Updated label 'Sort All Values' → 'Sort All Values (Default)' at line 127`.
4. Report: `Fixed: {specFile} Line {N}: '{old}' → '{new}'`

---

## Phase 6 — Verify the fix

Spawn `wdio-verify` subagent. Pass a fully-resolved prompt (do NOT rely on template
variables in the agent.md itself):

```
Prompt: "Run: npm run wdio -- --baseUrl={baseUrl} --params.credentials.username={mstrUser} --tcList={tcId}
from directory: {verifyRoot}
Report PASS if exit code 0, FAIL + last 20 lines of output if non-zero, TIMEOUT if >5 min."
```

Where `{verifyRoot}` is:
- **Single-report mode:** `{wdioRoot}` (e.g. `/Users/xuyin/Documents/Repository/web-dossier/tests/wdio`)
- **Batch mode:** `{worktreePath}/tests/wdio` — run from the worktree so the patched spec is tested, not the original

**On PASS:** proceed to Phase 7.

**On FAIL:** revert the spec:
- Single-report: `git -C {wdioRoot} checkout -- specs/regression/{specFile}`
- Batch: `git -C {worktreePath} checkout -- $(realpath --relative-to={worktreePath} {resolvedSpecPath})`

Then treat
the new WDIO error output as `errorMsg`, re-run Phase 2b classification with it,
and re-enter Phase 5. Allow up to 3 fix+verify cycles. After 3 failures: output
`VERIFICATION FAILED after 3 attempts` with last error excerpt, then stop (caller
updates progress.json).

**Prod issue detection:** If during Phase 3 or Phase 6 the target element is
structurally absent (not renamed — truly missing from the DOM) OR the feature
behaves fundamentally differently from spec intent: do NOT patch. Output:
```
POSSIBLE PROD ISSUE: {tcId}
Evidence: {screenshot path}
Observation: {what the UI actually shows}
Expected: {what the spec expects}
Recommendation: investigate whether this is a product regression before patching.
```
Then stop (caller updates progress.json as `prod_issue`).

**On TIMEOUT (>5 min):** output `TIMEOUT: {tcId}` and stop (caller handles).

---

## Phase 7 — Commit (batch mode only)

**Single-report mode:** skip this phase. Output fix summary only. Do NOT infer
`worktreePath` from `wdioRoot` or any other environment assumption — Phase 7
runs only when fix-batch explicitly passes `worktreePath` as a parameter.

**Batch mode** (fix-batch sets `worktreePath` and `branch`):

```bash
git -C {worktreePath} pull --rebase origin {branch}
git -C {worktreePath} add $(realpath --relative-to={worktreePath} {resolvedSpecPath})
git -C {worktreePath} commit -m "fix(spec): {tcId} — {fix_summary}"
git -C {worktreePath} push -u origin {branch}
```

If push fails: output the error. The caller (fix-batch) handles progress.json
`push_error` update and includes it in the handoff prompt.

Output the commit SHA for the caller to record.

---

## Edge cases

| Situation | Handling |
|-----------|----------|
| Login requires password not in constants | Ask user once |
| Prerequisite steps fail before broken step | Report which step failed; ask user |
| Context menu never appears | Wait 2 s and retry; if still absent, screenshot and escalate |
| Broken element is not a menu item | Adapt Phase 4 to `read_page()` by role/text |
| `run_playwright_code` console.log returns nothing | Use `return value` instead |
| `navigate_page` to library times out | Use `page.reload()` in `run_playwright_code` |
| API setup needed | Use Phase 3-alt curl approach |
| spec file path is relative to `specs/` | Prepend `{wdioRoot}/specs/regression/` or use `file_search` |
| wdio replay times out after 5 min | Output TIMEOUT; caller marks `failed` in progress.json |
| git push fails (batch mode) | Output push error; caller records `push_error` and includes in handoff |
| Phase 3 skipped (assertion/regex) | `mstrUser` still resolved in Phase 2 for use in Phase 6 |
| Phase 6 FAIL loop | Revert spec using mode-specific command (see Phase 6 On FAIL) before each retry |

---

## Output

**Single-report mode:**
- Patched spec file with fix applied
- `Fixed {file} line {N}: '{old}' → '{new}'`

**Batch mode (called by fix-batch):**
- `fix_summary`: one-line description
- Commit SHA (after Phase 7)

---

## Environment assumptions

- `wdioRoot`: `/Users/xuyin/Documents/Repository/web-dossier/tests/wdio`
- Credentials constants: `{wdioRoot}/constants/`
- Page objects: `{wdioRoot}/pageObjects/`
- VS Code internal browser (`open_browser_page`) is available

---

## Reference: Common step → browser action

| Spec call | Browser action |
|-----------|---------------|
| `reportToolbar.switchToDesignMode()` | Click "Design" toolbar button |
| `reportGridView.openGridColumnHeaderContextMenu(name)` | Left-click then right-click column header |
| `vizPanelForGrid.addAdvancedSortParameter(…)` | Interact with Advanced Sort dialog |
| `vizPanelForGrid.saveAndCloseSortEditor()` | Click "OK" in sort dialog |
| `reportGridView.sortAscendingBySortIcon(name)` | Open context menu on header, click sort-asc icon |
| `vizPanelForGrid.dismissContextMenu()` | Click outside the menu |

---

## Reference: API setup via curl

**Get auth token:**
```bash
TOKEN=$(curl -s -D - -X POST "{baseUrl}api/auth/login" \
  -H "Content-Type: application/json" \
  -d '{"username":"{mstrUser}","password":"{password}","loginMode":1}' \
  -c /tmp/mstr_cookies.txt 2>/dev/null \
  | grep -i 'x-mstr-authtoken:' | awk '{print $2}' | tr -d '\r')
```
Always use `-c /tmp/mstr_cookies.txt` and `-b /tmp/mstr_cookies.txt` on subsequent calls.

**setTemplate (type=55):**
```bash
curl -s -b /tmp/mstr_cookies.txt \
  -X PUT "{baseUrl}api/objects/{dossierId}?type=55" \
  -H "Content-Type: application/json" \
  -H "X-MSTR-AuthToken: $TOKEN" \
  -H "X-MSTR-ProjectID: {projectId}" \
  -d '{"template":true}' -o /dev/null -w "HTTP: %{http_code}\n"
```

**createCustomApp:**
```bash
node --input-type=module << 'EOF'
import * as consts from './constants/customApp/info.js';
import fs from 'fs';
fs.writeFileSync('/tmp/customapp_body.json', JSON.stringify(consts.disableContentCreator));
EOF
APP_ID=$(curl -s -b /tmp/mstr_cookies.txt -D - \
  -X POST "{baseUrl}api/v2/applications" \
  -H "Content-Type: application/json" \
  -H "X-MSTR-AuthToken: $TOKEN" \
  -d @/tmp/customapp_body.json 2>/dev/null \
  | grep -i '^location:' | awk -F'/' '{print $NF}' | tr -d '\r')
```

**Cleanup:**
```bash
curl -s -b /tmp/mstr_cookies.txt \
  -X DELETE "{baseUrl}api/v2/applications/{APP_ID}" \
  -H "X-MSTR-AuthToken: $TOKEN" -o /dev/null -w "HTTP: %{http_code}\n"
rm -f /tmp/mstr_cookies.txt
```

---

## Reference: Playwright snippets

**Tooltip hover + read:**
```js
const icon = page.locator('.mstrd-TemplateIcon').first();
await icon.hover();
await page.waitForTimeout(2000);
const tip = await page.locator('.ant-tooltip:not(.ant-tooltip-hidden) .ant-tooltip-inner').textContent();
return tip;
```

**Context menu extraction:**
```js
const items = await page.$$eval(
  "div[class*='mstrmojo-ui-Menu-item-container'] a:not(.disabled) div",
  els => els.map(el => el.textContent.trim()).filter(Boolean)
);
return JSON.stringify(items);
```
Fallback selector: `[role='menuitem'], [class*='Menu-item'] [class*='label'], [class*='menu'] li`

**Screenshot:**
```js
await page.screenshot({ path: '/tmp/fix-script-failure-menu.png' });
```
Then `view_image('/tmp/fix-script-failure-menu.png')`.

---

## Reference: Credentials lookup

1. Find the `import` in the spec that references a constants file.
2. Read `{wdioRoot}/constants/{file}` to extract `username` and `password`.
3. If password is an empty string: the environment uses SSO — submit with username only.
