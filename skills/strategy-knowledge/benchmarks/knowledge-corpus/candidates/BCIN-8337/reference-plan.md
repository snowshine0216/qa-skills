Feature QA Plan (BCIN-8337)

## Pre-Requisites

> No additional fixtures required — corpus reference scenarios use source-bounded setup descriptions.

- Functional
    - Column-axis metric sort
    * <P1> [O-001] [happy-path] Complete the define-and-apply column-axis metric sort journey end to end
        - Exercise the behavior represented by `EndToEnd > [happy-path] Complete the define-and-apply column-axis metric sort journey end to end` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-002] [interruption] Change the chosen metric mid-definition and resume the column-axis metric sort
        - Exercise the behavior represented by `EndToEnd > [interruption] Change the chosen metric mid-definition and resume the column-axis metric sort` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-003] [AC3] Select a metric as the column-axis sort key that was previously unavailable
        - Exercise the behavior represented by `Core Functional Flows > [AC3] Select a metric as the column-axis sort key that was previously unavailable` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-004] [AC2] Reach the full Advanced Sort dialog for the column axis and complete a metric sort
        - Exercise the behavior represented by `Core Functional Flows > [AC2] Reach the full Advanced Sort dialog for the column axis and complete a metric sort` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-005] The column-metric request parameter is sent only in Library Report mode
        - Exercise the behavior represented by `Core Functional Flows > The column-metric request parameter is sent only in Library Report mode` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-006] Metric chooser lists each metric once labeled by its name
        - Exercise the behavior represented by `Core Functional Flows > Metric chooser lists each metric once labeled by its name` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-007] Row-context chooser filters to the selected metric only
        - Exercise the behavior represented by `Core Functional Flows > Row-context chooser filters to the selected metric only` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-008] Changing the selected metric auto-selects the first row-context option
        - Exercise the behavior represented by `Core Functional Flows > Changing the selected metric auto-selects the first row-context option` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-009] A sort option appears for every metric and row-element combination with multiple row attributes
        - Exercise the behavior represented by `Core Functional Flows > A sort option appears for every metric and row-element combination with multiple row attributes` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-010] One sort option per metric with an empty row context when there are no row attributes
        - Exercise the behavior represented by `Core Functional Flows > One sort option per metric with an empty row context when there are no row attributes` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-011] [AC1] Sort a report's columns by a metric value end to end and see the grid reorder
        - Exercise the behavior represented by `Core Functional Flows > [AC1] Sort a report's columns by a metric value end to end and see the grid reorder` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-012] The column axis reorders rather than the rows when sorting by a column metric
        - Exercise the behavior represented by `Core Functional Flows > The column axis reorders rather than the rows when sorting by a column metric` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-013] [AC4] Apply a descending column-axis metric sort and confirm highest values lead
        - Exercise the behavior represented by `Core Functional Flows > [AC4] Apply a descending column-axis metric sort and confirm highest values lead` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-014] Default sort direction on first apply is recorded against the desktop-designer default
        - Exercise the behavior represented by `Core Functional Flows > Default sort direction on first apply is recorded against the desktop-designer default` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-015] [AC5] Round-trip a column-axis metric sort between Library and the desktop designer
        - Exercise the behavior represented by `Core Functional Flows > [AC5] Round-trip a column-axis metric sort between Library and the desktop designer` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-016] Saved column-axis metric sort re-applies after re-open and re-execute
        - Exercise the behavior represented by `Core Functional Flows > Saved column-axis metric sort re-applies after re-open and re-execute` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-017] Equal metric values fall through to the next criterion then the default order
        - Exercise the behavior represented by `Core Functional Flows > Equal metric values fall through to the next criterion then the default order` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-018] Total and subtotal placement under a column-axis metric sort matches the desktop designer or the divergence is recorded
        - Exercise the behavior represented by `Core Functional Flows > Total and subtotal placement under a column-axis metric sort matches the desktop designer or the divergence is recorded` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-019] The column-axis metric sort keys off the selected metric within the chosen row context
        - Exercise the behavior represented by `Core Functional Flows > The column-axis metric sort keys off the selected metric within the chosen row context` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-020] [AC6] Confirm Library column-axis sort parity across direction, ties, and persistence
        - Exercise the behavior represented by `Core Functional Flows > [AC6] Confirm Library column-axis sort parity across direction, ties, and persistence` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-021] Confirm which parity elements are actually present in the build under test
        - Exercise the behavior represented by `Core Functional Flows > Confirm which parity elements are actually present in the build under test` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-022] Hierarchical-sort checkbox shows only when the hierarchical preference is neither off nor unset
        - Exercise the behavior represented by `Core Functional Flows > Hierarchical-sort checkbox shows only when the hierarchical preference is neither off nor unset` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-023] Submitting the sort carries the hierarchical flag matching the checked state
        - Exercise the behavior represented by `Core Functional Flows > Submitting the sort carries the hierarchical flag matching the checked state` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-024] Hierarchical-sort checkbox appears only for reports with hierarchical attributes
        - Exercise the behavior represented by `Core Functional Flows > Hierarchical-sort checkbox appears only for reports with hierarchical attributes` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-025] The generated column-axis sort key follows the documented marker layout
        - Exercise the behavior represented by `Core Functional Flows > The generated column-axis sort key follows the documented marker layout` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-026] The option label shows the metric name then the row element path
        - Exercise the behavior represented by `Core Functional Flows > The option label shows the metric name then the row element path` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-027] The sort-data response places column-axis entries in the existing columns array
        - Exercise the behavior represented by `Core Functional Flows > The sort-data response places column-axis entries in the existing columns array` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-028] The row element identifier list is semicolon-separated with ancestors first
        - Exercise the behavior represented by `Core Functional Flows > The row element identifier list is semicolon-separated with ancestors first` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-029] Only bottom-level metric column headers become sort candidates
        - Exercise the behavior represented by `Core Functional Flows > Only bottom-level metric column headers become sort candidates` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-030] Define and apply a column-axis metric sort on a Dashboard modern grid
        - Exercise the behavior represented by `Core Functional Flows > Define and apply a column-axis metric sort on a Dashboard modern grid` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-031] Re-choose the metric and criteria on a modern grid and re-apply
        - Exercise the behavior represented by `Core Functional Flows > Re-choose the metric and criteria on a modern grid and re-apply` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-032] Open a Dashboard whose modern grid has a saved column-axis metric sort
        - Exercise the behavior represented by `Core Functional Flows > Open a Dashboard whose modern grid has a saved column-axis metric sort` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-033] Re-sort a consumed Dashboard modern grid from the right-click entry point
        - Exercise the behavior represented by `Core Functional Flows > Re-sort a consumed Dashboard modern grid from the right-click entry point` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-034] Sort the column-axis attribute elements by the attribute ascending
        - Exercise the behavior represented by `Core Functional Flows > Sort the column-axis attribute elements by the attribute ascending` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-035] Sort the column-axis attribute elements by the attribute descending
        - Exercise the behavior represented by `Core Functional Flows > Sort the column-axis attribute elements by the attribute descending` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-036] Sort a multi-level column-axis attribute and by display form
        - Exercise the behavior represented by `Core Functional Flows > Sort a multi-level column-axis attribute and by display form` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-037] Open a report with a saved attribute column sort and confirm it renders
        - Exercise the behavior represented by `Core Functional Flows > Open a report with a saved attribute column sort and confirm it renders` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-038] Open a Dashboard modern grid with a saved attribute column sort
        - Exercise the behavior represented by `Core Functional Flows > Open a Dashboard modern grid with a saved attribute column sort` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-039] Define a column-axis metric sort in the BI Web Advanced Sort editor
        - Exercise the behavior represented by `Core Functional Flows > Define a column-axis metric sort in the BI Web Advanced Sort editor` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-040] Define an attribute column sort in the BI Web Advanced Sort editor
        - Exercise the behavior represented by `Core Functional Flows > Define an attribute column sort in the BI Web Advanced Sort editor` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-041] Advanced Sort opens without crashing when stored sort data is absent
        - Exercise the behavior represented by `Error Handling / Recovery > Advanced Sort opens without crashing when stored sort data is absent` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-042] Advanced Sort handles a missing axis-items collection without error
        - Exercise the behavior represented by `Error Handling / Recovery > Advanced Sort handles a missing axis-items collection without error` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-043] Sort-data fetch returns empty and the editor falls back without a two-level selector
        - Exercise the behavior represented by `Error Handling / Recovery > Sort-data fetch returns empty and the editor falls back without a two-level selector` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-044] Existing attribute column sort still works unchanged
        - Exercise the behavior represented by `Regression / Known Risks > Existing attribute column sort still works unchanged` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-045] Metrics-on-rows report still shows the flat dropdown with no two-level selector
        - Exercise the behavior represented by `Regression / Known Risks > Metrics-on-rows report still shows the flat dropdown with no two-level selector` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-046] Attribute and row-metric enumeration is unchanged on the shared sort-editor path
        - Exercise the behavior represented by `Regression / Known Risks > Attribute and row-metric enumeration is unchanged on the shared sort-editor path` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-047] Only the Advanced Sort editor path changes and unrelated report behaviors stay intact
        - Exercise the behavior represented by `Regression / Known Risks > Only the Advanced Sort editor path changes and unrelated report behaviors stay intact` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-048] The new metric sort does not break attribute column sort on a Report
        - Exercise the behavior represented by `Regression / Known Risks > The new metric sort does not break attribute column sort on a Report` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-049] The new metric sort does not break attribute column sort on a Dashboard modern grid
        - Exercise the behavior represented by `Regression / Known Risks > The new metric sort does not break attribute column sort on a Dashboard modern grid` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-050] BI Web attribute and metric column sort both render after the change
        - Exercise the behavior represented by `Regression / Known Risks > BI Web attribute and metric column sort both render after the change` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-051] Positive Dashboard modern-grid sort is pending design-owner confirmation
        - Exercise the behavior represented by `Regression / Known Risks > Positive Dashboard modern-grid sort is pending design-owner confirmation` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-052] Modern grid in a Dashboard shows no column-axis metric sort options
        - Exercise the behavior represented by `Regression / Known Risks > Modern grid in a Dashboard shows no column-axis metric sort options` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-053] Old Web offers no two-level metric sort
        - Exercise the behavior represented by `Regression / Known Risks > Old Web offers no two-level metric sort` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-054] Three design-doc figures need manual visual confirmation against the built sort editor
        - Exercise the behavior represented by `Regression / Known Risks > Three design-doc figures need manual visual confirmation against the built sort editor` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-055] Pre-26.08 build does not send the column-metric request or render the two-level selector
        - Exercise the behavior represented by `Compatibility > Pre-26.08 build does not send the column-metric request or render the two-level selector` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-056] The 26.08 build enables the feature while the server sort protocol stays unchanged
        - Exercise the behavior represented by `Compatibility > The 26.08 build enables the feature while the server sort protocol stays unchanged` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-057] Confirm which parity elements the 26.08 build delivers against the 26.09 customer-parity target
        - Exercise the behavior represented by `Compatibility > Confirm which parity elements the 26.08 build delivers against the 26.09 customer-parity target` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-058] The column-axis metric sort behaves consistently across Report, Dashboard modern grid, and BI Web
        - Exercise the behavior represented by `Compatibility > The column-axis metric sort behaves consistently across Report, Dashboard modern grid, and BI Web` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-059] A saved column-axis metric sort renders on every enabled surface it was saved on
        - Exercise the behavior represented by `Compatibility > A saved column-axis metric sort renders on every enabled surface it was saved on` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-060] A user without report edit permission cannot define a column-axis metric sort
        - Exercise the behavior represented by `Security > A user without report edit permission cannot define a column-axis metric sort` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-061] A standard Library author can open and apply the column-axis metric sort
        - Exercise the behavior represented by `Security > A standard Library author can open and apply the column-axis metric sort` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-062] New sort-editor labels render as localized strings, not raw string keys
        - Exercise the behavior represented by `i18n > New sort-editor labels render as localized strings, not raw string keys` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-063] The two-level selector labels render correctly in the German locale
        - Exercise the behavior represented by `i18n > The two-level selector labels render correctly in the German locale` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-064] The two-level selector labels render correctly in the English locale
        - Exercise the behavior represented by `i18n > The two-level selector labels render correctly in the English locale` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-065] The two-level selector is operable by keyboard alone
        - Exercise the behavior represented by `Accessibility > The two-level selector is operable by keyboard alone` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-066] The two-level selector controls expose descriptive labels to assistive tools
        - Exercise the behavior represented by `Accessibility > The two-level selector controls expose descriptive labels to assistive tools` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-067] The two-level selector opens responsively on a wide column-metric report
        - Exercise the behavior represented by `Performance / Resilience > The two-level selector opens responsively on a wide column-metric report` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-068] Applying a column-axis metric sort stays responsive on a large dataset
        - Exercise the behavior represented by `Performance / Resilience > Applying a column-axis metric sort stays responsive on a large dataset` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-069] Attribute-on-columns sort is in scope as positive and regression coverage, not an exclusion
        - Exercise the behavior represented by `Out of Scope / Assumptions > Attribute-on-columns sort is in scope as positive and regression coverage, not an exclusion` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-070] Old Web positive coverage is excluded by design
        - Exercise the behavior represented by `Out of Scope / Assumptions > Old Web positive coverage is excluded by design` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-071] The existing attribute sort is not redesigned
        - Exercise the behavior represented by `Out of Scope / Assumptions > The existing attribute sort is not redesigned` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-072] The broader Library-versus-Workstation parity gap is tracked under the 26.09 customer request
        - Exercise the behavior represented by `Out of Scope / Assumptions > The broader Library-versus-Workstation parity gap is tracked under the 26.09 customer request` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-073] View Filter Grid sort is a separate completed feature
        - Exercise the behavior represented by `Out of Scope / Assumptions > View Filter Grid sort is a separate completed feature` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-074] Adjacent sorting requests are out of delivery scope
        - Exercise the behavior represented by `Out of Scope / Assumptions > Adjacent sorting requests are out of delivery scope` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-075] The server-side sort protocol is reused and not exercised
        - Exercise the behavior represented by `Out of Scope / Assumptions > The server-side sort protocol is reused and not exercised` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-076] Desktop-designer reference values are confirm-on-build open questions
        - Exercise the behavior represented by `Out of Scope / Assumptions > Desktop-designer reference values are confirm-on-build open questions` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
