---
name: phase3c-report-step-actions
description: Mapping of WDIO spec method calls to browser actions for reproducing prerequisite steps before a failing step
type: reference
---

# Phase 3c — Report Step → Browser Action Mapping

Execute steps **in order from the spec**, stopping just before the failing step.

## Step → Action Table

| Spec call | Browser action |
|-----------|---------------|
| `reportToolbar.switchToDesignMode()` | Click the "Design" toolbar button (top toolbar, label "Design") |
| `reportGridView.openGridColumnHeaderContextMenu(name)` | Left-click the column header whose text matches `name`, then right-click it to open the context menu |
| `vizPanelForGrid.addAdvancedSortParameter(…)` | Interact with the Advanced Sort dialog — click the sort field dropdown, select the column, set direction |
| `vizPanelForGrid.saveAndCloseSortEditor()` | Click the "OK" button in the sort editor dialog |
| `reportGridView.sortAscendingBySortIcon(name)` | Open context menu on the column header named `name`, then click the ascending sort icon |
| `vizPanelForGrid.dismissContextMenu()` | Click outside the context menu (anywhere in the blank canvas area) |

## Notes

- Column header interaction: left-click first to select, then right-click to trigger context menu. A single right-click on an unselected header may not open the menu.
- "Design" button: may appear as a toggle — if already in Design mode, it shows as active/pressed. Check `read_page()` before clicking.
- Context menu dismiss: clicking on the dossier canvas background (not on any grid cell) is the most reliable dismissal.

<!-- Added initial content from fix-script-failure skill authoring -->
<!-- New rows are appended below as learnings accumulate from fix sessions -->
