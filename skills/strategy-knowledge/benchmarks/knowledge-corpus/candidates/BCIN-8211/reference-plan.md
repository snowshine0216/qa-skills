Feature QA Plan (BCIN-8211)

## Pre-Requisites

> No additional fixtures required — corpus reference scenarios use source-bounded setup descriptions.

- Functional
    - Sortable element list
    * <P1> [O-001] The element list in the report View Filter editor is a sortable grid/table, not a flat list; column headers carry an asc/desc caret control that toggles sort direction on click.
        - Exercise the behavior represented by `Key Facts > The element list in the report View Filter editor is a sortable grid/table, not a flat list; column headers carry an asc/desc caret control that toggles sort direction on click.` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-002] Multi-form attributes render as multiple columns (one per attribute form); each column is independently sortable via its own header caret.
        - Exercise the behavior represented by `Key Facts > Multi-form attributes render as multiple columns (one per attribute form); each column is independently sortable via its own header caret.` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-003] Pagination is client-side at 1000 elements per page. Sorting is page-scoped: a sort reorders only the elements on the current page, not the entire element set.
        - Exercise the behavior represented by `Key Facts > Pagination is client-side at 1000 elements per page. Sorting is page-scoped: a sort reorders only the elements on the current page, not the entire element set.` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-004] Search is cross-page (operates over the full element set), in contrast to sort which is page-scoped. This asymmetry is a deliberate behavior, not a defect — verify search and sort scope separately.
        - Exercise the behavior represented by `Key Facts > Search is cross-page (operates over the full element set), in contrast to sort which is page-scoped. This asymmetry is a deliberate behavior, not a defect — verify search and sort scope separately.` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-005] There is a list-vs-grid rendering threshold contradiction between CT10 and CT31 cardinality cases: the threshold that decides whether the editor renders a simple list vs the full sortable grid does not behave consistently across these two cardinalities. Treat the rendering-mode boundary as a known inconsistency when authoring or interpreting results.
        - Exercise the behavior represented by `Key Facts > There is a list-vs-grid rendering threshold contradiction between CT10 and CT31 cardinality cases: the threshold that decides whether the editor renders a simple list vs the full sortable grid does not behave consistently across these two cardinalities. Treat the rendering-mode boundary as a known inconsistency when authoring or interpreting results.` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-006] Cross-functional pattern (error dialog): dismissing an error dialog must clear any in-flight loading/spinner state. A leftover loading indicator after dialog dismiss is a regression — see [[xf_error_dialog_dismiss_must_clear_inflight_loading_state]].
        - Exercise the behavior represented by `Key Facts > Cross-functional pattern (error dialog): dismissing an error dialog must clear any in-flight loading/spinner state. A leftover loading indicator after dialog dismiss is a regression — see [[xf_error_dialog_dismiss_must_clear_inflight_loading_state]].` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-007] Cross-functional pattern (synthetic grid a11y): because the grid is synthetic (DOM-built, not a native table/list control), it must supply keyboard navigation context and ARIA/a11y semantics rather than relying on browser defaults — see [[xf_synthetic_grid_affordances_need_keyboard_context_and_a11y_semantics]].
        - Exercise the behavior represented by `Key Facts > Cross-functional pattern (synthetic grid a11y): because the grid is synthetic (DOM-built, not a native table/list control), it must supply keyboard navigation context and ARIA/a11y semantics rather than relying on browser defaults — see [[xf_synthetic_grid_affordances_need_keyboard_context_and_a11y_semantics]].` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-008] When automating, target the column-header caret as the sort affordance and assert ordering only within the current page; assert search results against the full set across pages.
        - Exercise the behavior represented by `Key Facts > When automating, target the column-header caret as the sort affordance and assert ordering only within the current page; assert search results against the full set across pages.` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
