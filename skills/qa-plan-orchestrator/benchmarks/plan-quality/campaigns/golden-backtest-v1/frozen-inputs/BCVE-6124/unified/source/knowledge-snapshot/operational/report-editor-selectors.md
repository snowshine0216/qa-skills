---
title: Report Editor Selector Patterns
type: operational
tags: [selector, report, authoring]
source: qa-browser-test/BCIN-2681
source_files:
  - output/qa-browser-test/BCIN-2681/lessons_learned.md
status: reviewed
created_at: 2026-04-08T09:00:00Z
updated_at: 2026-04-14T10:00:00Z
---

# Report Editor Selector Patterns

Verified CSS selectors and XPath locators for the MicroStrategy Report Editor. These patterns were discovered during BCIN-2681 browser testing and are stable across the tested environment version.

## Key Patterns

- Report editor container: `div.mstr-report-editor`
- Grid view toggle: `button[data-testid="grid-view-toggle"]`
- Design view toggle: `button[data-testid="design-view-toggle"]`
- Save button: `button.mstr-save-btn` or `[data-action="save"]`
- Save As dialog: `div.mstr-save-as-dialog`
- Report name input in Save As: `input[name="reportName"]`
- Report filter panel: `div.mstr-report-filter-panel`
- Attribute element list: `ul.mstr-attribute-elements > li`
- Metric value cell: `td.mstr-metric-cell`
- Context menu (right-click): `div.mstr-context-menu`
- Column header: `th.mstr-column-header`

## Stability Notes

- `data-testid` attributes are the most stable selectors (explicitly added for testing)
- Class-based selectors (`mstr-*`) are moderately stable but can change across versions
- XPath selectors based on text content are fragile, avoid for automation
- The report grid uses virtual scrolling. Only visible rows have DOM elements.

## Related

- [[session-timeout-handling]] — session expiry during report editing

## Evidence

- BCIN-2681: selector patterns extracted from browser test execution
