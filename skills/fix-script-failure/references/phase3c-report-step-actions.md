---
name: phase3c-report-step-actions
description: Mapping of WDIO spec method calls to browser actions for reproducing prerequisite steps before a failing step. Uses playwright-cli via CDP attachment.
type: reference
---

# Phase 3c — Report Step → Browser Action Mapping

> **DEPRECATED.** Default Phase 3 uses WDIO replay (see `phase3-wdio-replay.md`),
> which uses the actual page-objects from the spec — no mapping table needed.
> This file is kept for the fallback path only. **Do not add new mapping rows** —
> they rot every time a page-object is refactored.

Execute steps **in order from the spec**, stopping just before the failing step.

Uses `playwright-cli` attached to the user's running Chrome via CDP.

## Step → Action Table

| Spec call | playwright-cli |
|-----------|---------------|
| `reportToolbar.switchToDesignMode()` | `playwright-cli snapshot` to find Design button → `playwright-cli click 'button[aria-label="Design"], button:has-text("Design")'` |
| `reportGridView.openGridColumnHeaderContextMenu(name)` | `playwright-cli click 'th:has-text("${name}")'` (left-click) → `playwright-cli eval 'async () => { await page.click("th:has-text(\"${name}\")", { button: "right" }); }'` (right-click for context menu) |
| `vizPanelForGrid.addAdvancedSortParameter(…)` | `playwright-cli snapshot` to find sort dialog elements → click sort field dropdown → select column → set direction |
| `vizPanelForGrid.saveAndCloseSortEditor()` | `playwright-cli click 'button:has-text("OK")'` |
| `reportGridView.sortAscendingBySortIcon(name)` | Right-click column header: `playwright-cli eval 'async () => { await page.click("th:has-text(\"${name}\")", { button: "right" }); }'` → `playwright-cli snapshot` → click ascending sort option |
| `vizPanelForGrid.dismissContextMenu()` | `playwright-cli click '.mstrd-DossierCanvas'` or `playwright-cli eval '() => { const e = new KeyboardEvent("keydown", { key: "Escape", bubbles: true }); document.dispatchEvent(e); }'` |

## Notes

- Column header interaction: left-click first to select, then right-click to trigger context menu. A single right-click on an unselected header may not open the menu.
  - Use `playwright-cli eval` with `{ button: "right" }` for right-clicks since `playwright-cli click` does left-click only.
- "Design" button: may appear as a toggle — if already in Design mode, it shows as active/pressed. Check `playwright-cli snapshot` before clicking.
- Context menu dismiss: clicking on the dossier canvas background (not on any grid cell) is the most reliable dismissal. Escape key dispatch is a reliable alternative.

<!-- Updated to use playwright-cli instead of gstack browse -->
<!-- New rows are appended below as learnings accumulate from fix sessions -->
