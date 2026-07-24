# Feature QA Plan (BCIN-8337)

| Field | Value |
| --- | --- |
| Feature ID | BCIN-8337 |
| Target Release | 26.08 |
| Feature Summary | Enhanced advanced sorting for reports and modern grids |
| Replay Role | Post-enhancement frozen replay, trial 2 |

## Pre-Requisites

### Test Reports

| Fixture | Purpose |
| --- | --- |
| RPT_AdvSortAxisMatrix26 | Advanced-sort report with row and column attribute/metric permutations |
| RPT_OutlineRevenueHierarchy26 | Outline report with quarter, region, employee, revenue, and configurable subtotals |
| RPT_NormalGridBaseline26 | Normal-grid regression baseline without the enhanced sort surface |

### Test Dashboards

| Fixture | Purpose |
| --- | --- |
| DSH_AdvSortSubtotal26 | Modern grid in dashboard authoring with row/column subtotals |

### Test Users and Environments

| Fixture | Purpose |
| --- | --- |
| USR_ReportDesigner26 | Report and dashboard author with save permission |
| ENV_LibraryAndroid26 | Supported Android client paired with the target Library server |

## Common Setup

### CS-1
    - Sign in as USR_ReportDesigner26 and open RPT_AdvSortAxisMatrix26 in Library report authoring
### CS-2
    - Sign in as USR_ReportDesigner26 and open RPT_OutlineRevenueHierarchy26 in outline mode
### CS-3
    - Sign in as USR_ReportDesigner26 and open DSH_AdvSortSubtotal26 in dashboard authoring

- EndToEnd
    - Advanced-sort journeys
        * <P1> [happy-path] Row and column criteria produce the expected hierarchical revenue order
            - Applies to: Library-Report/authoring; Library-Report/consumption
            - Risk refs: risk_31a0c2d1; risk_b05e762a
                - From Common Setup CS-1, configure quarter, region, and employee criteria for revenue
                    - Apply row sort and then column sort, save, and run the report
                        - Quarter, region, and employee remain ordered by their group totals and the saved order is visible in consumption
        * <P1> [interruption] Closing the editor before apply leaves the prior sort unchanged
            - Applies to: Library-Report/authoring
            - Risk refs: risk_68be90a3
                - From Common Setup CS-1, change a row criterion and close the advanced sort dialog without applying
                    - Reopen advanced sort
                        - The previously applied criterion and rendered order remain unchanged
        * <P1> [error-recovery] Invalid subtotal state is corrected and column hierarchical sort applies
            - Applies to: Library-Report/authoring
            - Risk refs: risk_d71a248e
                - From Common Setup CS-2, use subtotal None on the column axis and enable hierarchical sort
                    - Apply the column axis sort, correct any inline validation if prompted, and apply again
                        - The sort applies without error and no appropriate template subtotal error appears

- Core Functional Flows
    - Surface gating and presentation
        * <P2> Normal grid does not receive the advanced sort enhancement
            - Applies to: Library-Report/authoring
            - Risk refs: risk_5c0d918f
                - Open RPT_NormalGridBaseline26 as USR_ReportDesigner26 and invoke Advanced Sort
                    - Inspect the normal grid sort choices
                        - The enhanced criteria control is not offered and the advanced sort enhancement does not apply to the normal grid
        * <P2> Advanced sort dialog visual layout remains aligned and readable
            - Applies to: Library-Report/authoring; Library-Dashboard-ModernGridViz/authoring
            - Risk refs: risk_82e40b79
                - From Common Setup CS-1, open the advanced sort dialog at standard and narrow widths
                    - Inspect labels, selectors, checkboxes, spacing, and focus indicators
                        - The dialog visual layout has consistent alignment, spacing, and styling with no clipped controls
        * <P1> Enhanced dialog updates for a metric on rows and a no-metric grid
            - Applies to: Library-Report/authoring
            - Risk refs: risk_a1fb5c09
                - From Common Setup CS-1, open the advanced sort dialog with a metric on rows
                    - Switch to the no metric variant of RPT_AdvSortAxisMatrix26 and reopen the advanced sort dialog
                        - The enhanced dialog updates and reflects the valid selectors for both metric-on-rows and no-metric states
        * <P2> Android outline report renders advanced sort controls at a legible size
            - Applies to: Android-Dashboard/consumption
            - Risk refs: risk_b3d4a881
                - Open the outline report through ENV_LibraryAndroid26 and display its advanced sort state
                    - Compare control and text sizing with the supported mobile scale
                        - The Android outline report renders correctly at the expected display size and remains legible
    - Axis membership and criteria
        * <P1> Row-axis Sort By lists metrics placed in rows
            - Applies to: Library-Report/authoring
            - Risk refs: risk_c8ef1274
                - From Common Setup CS-1, place a metric in rows and open the Rows Sort By list
                    - Inspect every offered entry
                        - Metrics are shown in the rows axis Sort By list and the row metric appears exactly once
        * <P2> Column-axis metric sort has only expected criteria for a row metric
            - Applies to: Library-Report/authoring
            - Risk refs: risk_8a147b5c
                - From Common Setup CS-1, keep a metric in rows and choose Sort By a metric in Columns
                    - Open Criteria and compare its entries with the active axis objects
                        - Criteria contains only the expected entries with no extra option
        * <P2> Attribute above a row metric contributes elements to column Sort By
            - Applies to: Library-Report/authoring
            - Risk refs: risk_4982cfad
                - From Common Setup CS-1, arrange both attribute and metric in rows with the attribute above the metric
                    - Open the Columns Sort By list
                        - The attribute elements appear as element entries in Sort By and no unrelated object is offered
        * <P2> Metric between two attributes does not leak extra criteria entries
            - Applies to: Library-Report/authoring
            - Risk refs: risk_2bc8f6da
                - From Common Setup CS-1, place a metric between two attributes and open Criteria
                    - Compare the list with the applicable attribute-element combinations
                        - Criteria contains only the expected combinations and no extra elements or entries
        * <P1> Multiple row metrics retain a bounded criteria list
            - Applies to: Library-Report/authoring
            - Iterates: row-metric-count = two; three
            - Risk refs: risk_f66120b8
                - From Common Setup CS-1, place more than one metric in rows and open Criteria
                    - Compare criteria membership for the first executed value and its bounded equivalent
                        - Criteria contains only the expected metric/attribute entries with no extra elements

- Regression / Known Risks
    - Hierarchical and subtotal state
        * <P1> Outline mode honors an unchecked hierarchical-sort control
            - Applies to: Library-Report/authoring; Library-Report/consumption
            - Risk refs: risk_7ed35a10
                - From Common Setup CS-2, uncheck Sort metrics hierarchically and apply the sort
                    - Reopen the dialog and inspect the rendered order
                        - The report still sorts using the selected flat criteria and the hierarchical-sort checkbox remains unchecked
        * <P2> Hidden subtotals suppress subtotal options in advanced sort
            - Applies to: Library-Report/authoring
            - Risk refs: risk_69c7f5b2
                - From Common Setup CS-2, hide subtotal display and open Advanced Sort
                    - Inspect row and column choices
                        - No subtotal option is shown while subtotals are hidden
        * <P1> Dashboard subtotal None does not silently flatten hierarchical intent
            - Applies to: Library-Dashboard-ModernGridViz/authoring
            - Risk refs: risk_043ab21d
                - From Common Setup CS-3, select hierarchical sorting and then set subtotal to None
                    - Apply and reopen the dialog
                        - The hierarchical setting stays selected and does not unexpectedly revert to flat sort
        * <P1> Developer row-then-column sort persists into Library
            - Applies to: Developer-Report/authoring; Library-Report/consumption
            - Risk refs: risk_771f8b23
                - Open RPT_AdvSortAxisMatrix26 in Developer, sort by row, then sort by column, and save
                    - Reopen the saved report in Library consumption
                        - The row-then-column sort is persistent between Developer and Library and renders the same ordering
        * <P2> Row and column hierarchical controls keep independent state
            - Applies to: Library-Report/authoring
            - Risk refs: risk_ee1c9350
                - From Common Setup CS-2, enable hierarchical sort for rows and disable it for columns
                    - Apply, reopen Advanced Sort, and inspect both axes
                        - Rows and columns retain independent per-axis hierarchical-sort state

- Error Handling / Recovery
    - Validation
        * <P2> Applying an eligible sort does not surface a template-subtotal failure
            - Applies to: Library-Report/authoring
            - Risk refs: risk_c1a4e709
                - From Common Setup CS-2, choose an available subtotal and apply hierarchical column sorting
                    - Run the report after the dialog closes
                        - The report executes with the selected ordering and no validation error remains

- Compatibility
    - Release baseline
        * Supported 26.08 Library, Developer, and Android surfaces are named by the scenario coordinates above
- Security
    - Authorization
        * Authoring actions use USR_ReportDesigner26; consumption checks do not expand authoring privileges
- i18n
    - Locale parity
        * Sort labels and criteria values use the active interface locale without changing sort semantics
- Accessibility
    - Keyboard and assistive output
        * Advanced sort controls retain keyboard order, focus visibility, and announced labels
- Performance / Resilience
    - Bounded response
        * Dialog opening and sort apply remain responsive for the bounded three-level hierarchy
- Platform
    - Workstation
        * Authoring parity is manual-gated where native-only behavior is involved
    - Android
        * Covered by the explicit Android outline rendering scenario
- Upgrade
    - pre26.08
        * Existing saved sorts open without migration loss
- UI Responsive
    - Mobile View
        * Covered by the explicit Android rendering scenario
    - Tablet View
        * Advanced sort controls remain readable without horizontal clipping
- Pendo
    - Analytics Tracking Verification
        * Verify a single sanitized event for opening and applying Advanced Sort
- Out of Scope / Assumptions
    - Boundaries
        * <P3> Native-only mobile authoring is outside this browser-oriented plan
            - Applies to: Android-Dashboard/consumption
            - Risk refs: risk_3f5b82aa
                - Confirm the supported Android route is consumption only
                    - Record authoring as a separate manual capability decision
                        - No browser check is scheduled for unsupported native authoring

## Journey Synthesis Table

| journey_name | happy_path_chain | interruption_chain | recovery_chain | evidence_source | na_justification |
| --- | --- | --- | --- | --- | --- |
| Advanced sort lifecycle | [happy-path] Row and column criteria produce the expected hierarchical revenue order | [interruption] Closing the editor before apply leaves the prior sort unchanged | [error-recovery] Invalid subtotal state is corrected and column hierarchical sort applies | feature.json description digest | — |
