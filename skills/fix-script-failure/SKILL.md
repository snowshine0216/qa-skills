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

---

## Phase 3 — Reproduce in the VS Code internal browser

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

## Phase 4 — Inspect the actual UI

### 4a. Open the context menu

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
