**Purpose:** Cross-surface domain rules for authoring (dashboards, documents, reports). These rules apply to BOTH BI Web (`/MicroStrategy`) and Library (`/MicroStrategyLibrary/app`) — surface-specific mechanics live in `../bi-web/*` and `../library/*`.
**Related:** [../bi-web/README.md](../bi-web/README.md), [../library/README.md](../library/README.md)

## Files

- [dashboard-preflight.md](./dashboard-preflight.md) — required dataset decision before any "Create Dashboard" click (3-branch decision tree)
- [selector-recipe.md](./selector-recipe.md) — selector creation is a 4-step recipe (insert → bind → link → verify); verify via API never button visibility
- [drag-drop-failure.md](./drag-drop-failure.md) — drag → pixel-mouse → ask user; do not loop
- [prompt-on-first-run.md](./prompt-on-first-run.md) — prompted dataset re-presents on first run after Save As
- [control-operations.md](./control-operations.md) — operate on existing canvas controls (selectors, vizes) via the framework's kebab-menu handler closure; BI Web mechanic verified (FilterBox + VIBox: Delete, Change Visualization), Library section is a stub
- [dashboard-formatting.md](./dashboard-formatting.md) — dashboard-level formatting (Theme, Palette, Dashboard Formatting Properties dialog); captured by Personal Views; BI Web verified, Library stub
- [visualization-catalog.md](./visualization-catalog.md) — viz-type taxonomy, per-type data slots, and the "double-click + re-find between binds" binding rule (BI Web + Library)

## When to read

- Always read all four when starting any dashboard / document / report creation scenario.
- The per-surface authoring files link back here at decision points.
