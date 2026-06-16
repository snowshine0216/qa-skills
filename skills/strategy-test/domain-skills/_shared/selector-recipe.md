**Purpose:** Selector / Filter / Selector-Widget creation is a 4-step recipe — none of the steps is optional. Cross-surface rule.
**Related:** [./README.md](./README.md), [./drag-drop-failure.md](./drag-drop-failure.md), [../bi-web/filter-panel.md](../bi-web/filter-panel.md), [../library/filter-panel.md](../library/filter-panel.md), [../library/search-box-selector.md](../library/search-box-selector.md)

## The 4 steps

1. **Insert** — open the canvas Insert toolbar's filter dropdown, pick the subtype (Element/Value Filter is the default for "ChangeFilter" / consumer-side filtering).
2. **Bind** — drag an attribute (or metric) from the Datasets panel onto the widget's drop zone. The widget stays inert until something is bound.
3. **Link** — link the bound widget to one or more visualizations. The widget will not actually filter anything until this step is committed.
4. **Verify** — read the link state via the per-surface API, NOT via button visibility.

## Verify via API — never trust button visibility

The "Select Target" button (or its surface-specific equivalent) is hidden the moment you enter target-selection mode — *before* the target is committed. Using button visibility as a "linked" check is a false positive.

The only authoritative verification is the per-surface API call:

- BI Web: `fb.getTargetKeys()` on the FilterBox widget; expect non-empty array.
- Library: see `../library/filter-panel.md` § "Confirm search box filter is ready".

## Why this is the most-skipped step

A selector that's been inserted (Step 1) and bound (Step 2) but never linked (Step 3) renders correctly in design mode and silently passes any "selectors exist" check, but does nothing in run mode. If the spec asks for N selectors, "N widgets with linked === true" is the only acceptable end state.

## Used by
- [../bi-web/dashboard-authoring.md](../bi-web/dashboard-authoring.md)
- [../bi-web/filter-panel.md](../bi-web/filter-panel.md)
- [../library/dashboard-authoring/README.md](../library/dashboard-authoring/README.md)
- [../library/filter-panel.md](../library/filter-panel.md)
- [../library/search-box-selector.md](../library/search-box-selector.md)
