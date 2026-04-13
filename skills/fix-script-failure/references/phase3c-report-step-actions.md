---
name: phase3c-report-step-actions
description: Mapping of WDIO spec method calls to browser actions for reproducing prerequisite steps before a failing step. Uses gstack browse ($B) as primary, MCP tools as fallback.
type: reference
---

# Phase 3c — Report Step → Browser Action Mapping

Execute steps **in order from the spec**, stopping just before the failing step.

Uses gstack browse (`$B`) as the primary browser tool. For `BROWSER_MODE=mcp`, translate `$B` commands using the mapping in SKILL.md's Browser Tool Detection section.

## Step → Action Table

| Spec call | gstack browse (`$B`) | MCP fallback |
|-----------|---------------------|--------------|
| `reportToolbar.switchToDesignMode()` | `$B snapshot -i` to find Design button → `$B click @eN` (where @eN is the "Design" toolbar button) | Click the "Design" toolbar button (top toolbar, label "Design") via `click_element` |
| `reportGridView.openGridColumnHeaderContextMenu(name)` | `$B click "th:has-text('${name}')"` (left-click to select) → `$B js "await page.click('th:has-text(\\'${name}\\')', { button: 'right' })"` (right-click for context menu) | Left-click the column header whose text matches `name`, then right-click it via `run_playwright_code` |
| `vizPanelForGrid.addAdvancedSortParameter(…)` | `$B snapshot -i` to find sort dialog elements → `$B click @eN` (sort field dropdown) → `$B click @eM` (select column) → `$B click @eK` (set direction) | Interact with Advanced Sort dialog via `click_element` |
| `vizPanelForGrid.saveAndCloseSortEditor()` | `$B click 'button:has-text("OK")'` or find OK button in `$B snapshot -i` → `$B click @eN` | Click the "OK" button in the sort editor dialog via `click_element` |
| `reportGridView.sortAscendingBySortIcon(name)` | Open context menu: `$B js "await page.click('th:has-text(\\'${name}\\')', { button: 'right' })"` → `$B snapshot -i` → `$B click @eN` (ascending sort icon) | Open context menu on column header, then click ascending sort icon via `click_element` |
| `vizPanelForGrid.dismissContextMenu()` | `$B click '.mstrd-DossierCanvas'` or `$B press Escape` | Click outside the context menu (anywhere in the blank canvas area) |

## Notes

- Column header interaction: left-click first to select, then right-click to trigger context menu. A single right-click on an unselected header may not open the menu.
  - **gstack:** Use `$B js` for right-click since `$B click` does left-click only: `$B js "await page.click('sel', { button: 'right' })"`
- "Design" button: may appear as a toggle — if already in Design mode, it shows as active/pressed. Check `$B snapshot -i` before clicking.
  - **MCP fallback:** Check `read_page()` before clicking.
- Context menu dismiss: clicking on the dossier canvas background (not on any grid cell) is the most reliable dismissal. `$B press Escape` is a reliable alternative.

<!-- Added initial content from fix-script-failure skill authoring -->
<!-- New rows are appended below as learnings accumulate from fix sessions -->
