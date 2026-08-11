---
title: Sortable Element List in the Report View Filter Editor (BCIN-8211)
type: domain
tags: ""
source: qa-plan-orchestrator/BCIN-8211
source_files: []
created_at: 2026-06-18T00:00:00Z
updated_at: 2026-06-22T06:07:32.965Z
status: reviewed
---



The View Filter editor's element list was enhanced from a flat list into a sortable grid/table. Each attribute-form column carries a header that toggles ascending/descending via a caret control, and sorting is applied per-page against a client-side paginated dataset (1000 elements per page). Search spans the full element set across pages, while sort scope is limited to the currently rendered page. QA surfaced a list-vs-grid rendering threshold contradiction between cardinalities CT10 and CT31, plus two cross-functional UX patterns: dismissing an error dialog must clear any in-flight loading state, and the synthetic (non-native) grid must expose keyboard navigation and ARIA semantics for accessibility.

## Key Facts

- The element list in the report View Filter editor is a sortable grid/table, not a flat list; column headers carry an asc/desc caret control that toggles sort direction on click.
- Multi-form attributes render as multiple columns (one per attribute form); each column is independently sortable via its own header caret.
- Pagination is client-side at 1000 elements per page. Sorting is page-scoped: a sort reorders only the elements on the current page, not the entire element set.
- Search is cross-page (operates over the full element set), in contrast to sort which is page-scoped. This asymmetry is a deliberate behavior, not a defect — verify search and sort scope separately.
- There is a list-vs-grid rendering threshold contradiction between CT10 and CT31 cardinality cases: the threshold that decides whether the editor renders a simple list vs the full sortable grid does not behave consistently across these two cardinalities. Treat the rendering-mode boundary as a known inconsistency when authoring or interpreting results.
- Cross-functional pattern (error dialog): dismissing an error dialog must clear any in-flight loading/spinner state. A leftover loading indicator after dialog dismiss is a regression — see [[xf_error_dialog_dismiss_must_clear_inflight_loading_state]].
- Cross-functional pattern (synthetic grid a11y): because the grid is synthetic (DOM-built, not a native table/list control), it must supply keyboard navigation context and ARIA/a11y semantics rather than relying on browser defaults — see [[xf_synthetic_grid_affordances_need_keyboard_context_and_a11y_semantics]].
- When automating, target the column-header caret as the sort affordance and assert ordering only within the current page; assert search results against the full set across pages.

## Related

- [[report-editor-selectors]]
- [[tree-view-in-the-library-report-editor-object-browser-data-explorer-bcin-8099-BCIN-8099]]
- [[import-prompt-progress]]
- [[xf_error_dialog_dismiss_must_clear_inflight_loading_state]]
- [[xf_synthetic_grid_affordances_need_keyboard_context_and_a11y_semantics]]

## Evidence

- BCIN-8211 QA run (qa-plan-orchestrator/BCIN-8211): "Ability to sort the element list" / View Filter Grid Enhancement scenarios covering column-header caret asc/desc sort, multi-form columns, 1000/page client-side pagination, page-scoped sorting, and cross-page search.
- CT10 vs CT31 cardinality scenarios documenting the list-vs-grid rendering-threshold contradiction.
- Cross-functional findings: error-dialog-dismiss clears in-flight loading state; synthetic-grid keyboard/ARIA accessibility semantics.

## Usage

This article was synthesized from the BCIN-8211 QA run output for the report View Filter editor sortable element list enhancement.