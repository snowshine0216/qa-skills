**Purpose:** Verified CSS selectors for the MicroStrategy Library Report Editor — grid/design view, save dialog, filter panel, attribute elements. Stable across the tested environment version.
**Related:** [../../interaction-skills/uploads.md](../../interaction-skills/uploads.md), [../../interaction-skills/session-handling.md](../../interaction-skills/session-handling.md), [./system-status-banner.md](./system-status-banner.md)

## Core selectors

```javascript
// Editor container
document.querySelector('div.mstr-report-editor');

// View toggles
document.querySelector('button[data-testid="grid-view-toggle"]');
document.querySelector('button[data-testid="design-view-toggle"]');

// Save
document.querySelector('button.mstr-save-btn');       // primary
document.querySelector('[data-action="save"]');       // attribute variant

// Save As dialog
document.querySelector('div.mstr-save-as-dialog');
document.querySelector('input[name="reportName"]');   // name input inside Save As

// Report body
document.querySelector('div.mstr-report-filter-panel');
document.querySelectorAll('ul.mstr-attribute-elements > li');
document.querySelectorAll('td.mstr-metric-cell');
document.querySelectorAll('th.mstr-column-header');
document.querySelector('div.mstr-context-menu');      // appears on right-click
```

## Stability notes

- `data-testid` attributes are the **most stable** — explicitly added for testing. Prefer over class-based selectors where both exist.
- Class-based selectors (`mstr-*`) are **moderately stable** but can change across MicroStrategy releases.
- **Avoid XPath by text content** — fragile across i18n changes.
- **Virtualized grid.** Only visible rows have DOM elements. Scroll the grid container to materialize rows you need to assert on; never count `ul.mstr-attribute-elements > li` without scrolling through the full list.

## Growth TODO

When this file outgrows ~200 lines, promote to `library/report-editor/` per the Topic Growth Rule (spec §5) — split by sub-panel: `grid-view.md`, `design-view.md`, `save-dialog.md`, `filter-panel.md`, `context-menu.md`, etc. NOT by concern (no `selectors.md` + `flows.md`).

## Evidence

BCIN-2681 — selectors extracted from browser test execution.
