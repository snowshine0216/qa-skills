---
name: fix-script-failure
description: >
  Given an analyze-job-report report.md with a "fix script" verdict, launches
  the VS Code internal browser, reproduces the failing test steps up to the
  broken step, inspects the actual UI state (e.g. exact context menu labels),
  and applies the correct fix to the spec file. Use whenever a report.md shows
  Action = "fix script" and the error is an element-not-found timeout
  (element still not displayed after Nms). Also triggers when the user says
  "fix the failing test", "repair the script", or "the element was not found".
---

# Fix Script Failure

Diagnose and repair a WDIO spec that fails because an element could not be
found. Operates in 5 phases: parse → locate → reproduce → inspect → fix.

---

## Phase 1 — Parse the report

Read the `report.md` provided by the user (or the path they give).

Extract:
| Field | Where |
|-------|-------|
| `tcId` | Table column "TC ID" |
| `specFile` | Table column "Spec File" (relative to wdio root) |
| `errorMsg` | Table column "Justification" |
| `baseUrl` | Header line `**Base URL:**` |

If `baseUrl` is missing from the report, ask the user once:
> "What is the base URL of the environment? (e.g. https://myenv.microstrategy.com/MicroStrategyLibrary/)"

Resolve `wdioRoot` — the absolute path of the wdio workspace. Default:
`/Users/xuyin/Documents/Repository/web-dossier/tests/wdio`
If the user is in a different workspace, infer from the spec file path.

---

## Phase 2 — Locate the failure in the spec

> **Path resolution**: the report uses paths relative to `specs/` (e.g.
> `customapp/CustomApp_Content_disableTime.spec.js`). Always prepend
> `{wdioRoot}/specs/regression/` **or** use `file_search` to resolve the exact
> absolute path before reading. Do not guess.

Read `{wdioRoot}/{specFile}`.

1. Find the `it('[{tcId}]…')` block.
2. Scan for the step that passes the text from `errorMsg` — the fragment inside
   `text='…'` in the XPath, or the string argument to a helper method.
3. Identify:
   - **method** called (e.g. `sortByOption`, `clickContextMenuOption`)
   - **current expected value** (the string that could not be found)
   - **line number** in the spec

Also read the spec's imports to find the credentials constant and the dossier
ID / project ID constants used in `beforeAll` / the failing `it` block.

### 2b — Classify the error type immediately

| Error message pattern | Fix strategy |
|----------------------|--------------|
| `element ("...") still not displayed after Nms` | Tooltip/assertion text changed — inspect actual UI label |
| `toContain('...')` / `toMatch('...')` assertion failure | Text changed — inspect actual tooltip or element text |
| `regex_... .test(...) toBe(true)` failure | Regex too strict — update pattern to allow new format |
| XPath `text='...'` not found | Menu/button label changed — inspect actual UI |

**If the error is a regex or assertion mismatch (not an XPath element-not-found),
skip Phase 3 browser reproduction and go directly to Phase 4 tooltip inspection.**
This avoids unnecessary `beforeAll` API setup.

---

## Phase 3 — Reproduce in the VS Code internal browser

> **Skip this phase** if the error is a tooltip/assertion text mismatch (not an
> XPath element-not-found). For tooltip changes, jump straight to Phase 4.  
> **Skip this phase** if the spec's `beforeAll` requires `createCustomApp` or
> other heavy API setup — instead create the required resources via `curl`
> directly (see Phase 3-alt below).

Use the `open_browser_page`, `navigate_page`, `read_page`, `type_in_page`,
`click_element`, and `run_playwright_code` tools.

### 3a. Open and log in

```
open_browser_page(baseUrl)
```

Read the login form. Fill username and password from the credentials constant
resolved in Phase 2 (look up the constant in `{wdioRoot}/constants/`).

> Password handling: if the constant has an empty password string, the
> environment uses SSO or no-password login — just submit with the username.

### 3b. Navigate to the target report/dossier

Build the direct URL:
```
{baseUrl}app/{projectId}/{dossierId}
```

Use `navigate_page` to go there. Wait up to 8 s for the grid to appear
(`read_page` should show `grid` or `columnheader` elements).

### 3c. Reproduce prerequisite steps

Execute **only the steps before the failing one** (in order from the spec).
Common steps:

| Spec call | Browser action |
|-----------|---------------|
| `reportToolbar.switchToDesignMode()` | Click the "Design" toolbar button |
| `reportGridView.openGridColumnHeaderContextMenu(name)` | Left-click then right-click the column header whose text matches `name` |
| `vizPanelForGrid.addAdvancedSortParameter(…)` | Interact with the Advanced Sort dialog |
| `vizPanelForGrid.saveAndCloseSortEditor()` | Click the "OK" button in the sort dialog |
| `reportGridView.sortAscendingBySortIcon(name)` | Open context menu on header, click sort-asc icon |
| `vizPanelForGrid.dismissContextMenu()` | Click outside the menu |

Stop just **before** the step whose string could not be found.

---

## Phase 3-alt — API setup via curl (when beforeAll has createCustomApp / setTemplate)

When the spec's `beforeAll` calls `createCustomApp`, `setTemplate`, or similar
API helpers, replicate them with curl instead of running the test:

**Step 1 — Get an auth token (with cookie capture):**
```bash
TOKEN=$(curl -s -D - -X POST "{baseUrl}api/auth/login" \
  -H "Content-Type: application/json" \
  -d '{"username":"{mstrUser}","password":"{password}","loginMode":1}' \
  -c /tmp/mstr_cookies.txt 2>/dev/null \
  | grep -i 'x-mstr-authtoken:' | awk '{print $2}' | tr -d '\r')
```
> Always use `-c /tmp/mstr_cookies.txt` and `-b /tmp/mstr_cookies.txt` on
> subsequent calls — the server requires both the token **and** the session cookie.

**Step 2 — setTemplate (type=55 for dossier):**
```bash
curl -s -b /tmp/mstr_cookies.txt \
  -X PUT "{baseUrl}api/objects/{dossierId}?type=55" \
  -H "Content-Type: application/json" \
  -H "X-MSTR-AuthToken: $TOKEN" \
  -H "X-MSTR-ProjectID: {projectId}" \
  -d '{"template":true}' -o /dev/null -w "HTTP: %{http_code}\n"
```

**Step 3 — createCustomApp:**
```bash
# First export the customAppInfo body from constants via node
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
echo "App ID: $APP_ID"
```

**Step 4 — Navigate the browser to the custom app:**
```
{baseUrl}app/{APP_ID}
```

**Step 5 — After inspection, clean up:**
```bash
curl -s -b /tmp/mstr_cookies.txt \
  -X DELETE "{baseUrl}api/v2/applications/{APP_ID}" \
  -H "X-MSTR-AuthToken: $TOKEN" -o /dev/null -w "HTTP: %{http_code}\n"
```

---

## Phase 4 — Inspect the actual UI

### 4a. Tooltip inspection (for text/assertion mismatches)

**Always use `run_playwright_code` with a `return` statement** (not `console.log`) — only `return` values are visible in output:

```js
// CORRECT - returns the value
const text = await page.locator('.ant-tooltip:not(.ant-tooltip-hidden) .ant-tooltip-inner').textContent();
return `Tooltip: ${text}`;

// WRONG - console.log output is not visible
console.log(text);
```

To hover and read a tooltip:
```js
const icon = page.locator('.mstrd-TemplateIcon').first();
await icon.hover();
await page.waitForTimeout(2000);
const tip = await page.locator('.ant-tooltip:not(.ant-tooltip-hidden) .ant-tooltip-inner').textContent();
return tip;
```

Alternatively, use `read_page()` after hover — the snapshot shows tooltips inline as
`tooltip "..." [ref=eN]`.

### 4c. Open the context menu (for XPath element-not-found errors)

If the failing step opens a context menu (e.g. `sortByOption`, `clickContextMenuOption`):

1. Open the context menu on the target column header (left-click then right-click).
2. Use `run_playwright_code` to extract all visible menu item texts:

```js
const items = await page.$$eval(
  "div[class*='mstrmojo-ui-Menu-item-container'] a:not(.disabled) div",
  els => els.map(el => el.textContent.trim()).filter(Boolean)
);
console.log(JSON.stringify(items));
```

If that selector returns nothing, try a broader fallback:
```js
const items = await page.$$eval(
  "[role='menuitem'], [class*='Menu-item'] [class*='label'], [class*='menu'] li",
  els => els.map(el => el.textContent.trim()).filter(Boolean)
);
console.log(JSON.stringify(items));
```

### 4b. Match the expected label

Compare the extracted list against the current expected value in the spec.
Find the closest match (exact > prefix > contains).

If no close match exists, take a screenshot for evidence:
```js
await page.screenshot({ path: '/tmp/fix-script-failure-menu.png' });
```
Then show it with `view_image('/tmp/fix-script-failure-menu.png')` and ask the
user to identify the correct label.

---

## Phase 5 — Apply the fix

Once the correct label is confirmed:

1. Use `replace_string_in_file` to update the spec — replace the old string
   with the real one. Include 3–5 lines of context before and after.
2. If **multiple calls** in the same spec use the same wrong string,
   use `multi_replace_string_in_file` for all of them at once.
3. Report the fix:

```
Fixed: specs/regression/reportEditor/ReportEditor_sort.spec.js
  Line 127: 'Sort All Values' → 'Sort All Values (Default)'
```

---

## Edge cases

| Situation | Handling |
|-----------|----------|
| Login requires a non-empty password that isn't in constants | Ask user once |
| Prerequisite steps fail before reaching the broken step | Report which step failed and what was visible; ask user if they want to fix that step first |
| Context menu never appears | Try waiting 2 s and retrying; if still absent, screenshot and escalate |
| The broken element is not a menu item (e.g. a dialog field, button) | Adapt Phase 4 to `read_page()` and find the matching element by role/text |
| Multiple TCs in the report have "fix script" verdict | Ask user which to fix first, or process all in sequence |
| `run_playwright_code` console.log returns nothing | Use `return value` instead of `console.log` — only return values are visible |
| `navigate_page` to library times out | Use `page.reload()` in `run_playwright_code` and wait for content |
| API setup needed (createCustomApp, setTemplate) | Use Phase 3-alt curl approach; do NOT attempt to use the browser's fetch from inside `run_playwright_code` (CORS blocks it) |
| spec file path in report is relative to `specs/` | Use `file_search` to find the absolute path before reading |

---

## Output

- Patched spec file(s) with the fix applied
- One-line summary: `Fixed {file} line {N}: '{old}' → '{new}'`

---

## Environment assumptions

- wdio workspace: `/Users/xuyin/Documents/Repository/web-dossier/tests/wdio`
- Credentials constants live in `{wdioRoot}/constants/`
- Page objects live in `{wdioRoot}/pageObjects/`
- The VS Code internal browser (`open_browser_page`) is available and
  `workbench.browser.enableChatTools` is enabled
