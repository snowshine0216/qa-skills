# Feature QA Plan — BCIN-8337

| Field | Value |
| --- | --- |
| Feature ID | BCIN-8337 |
| Jira | https://strategyagile.atlassian.net/browse/BCIN-8337 |
| Target Release | 26.08 |
| Feature Summary | Enhance the advanced sorting capability in report and modern grid. |
| Design Document | [https://microstrategy.atlassian.net/wiki/spaces/~6102bba3ec92ab007082a489/pages/6441893983/Advanced+Sort+Editor+Column-Axis+Metric+Sort+Design](https://microstrategy.atlassian.net/wiki/spaces/~6102bba3ec92ab007082a489/pages/6441893983/Advanced+Sort+Editor+Column-Axis+Metric+Sort+Design) |
| UX / Figma | https://www.figma.com/design/6LPtH1nTu6VtmdencRGPLu/Report-Enhancements-2026-Q3?node-id=150-1553&t=YF5nKJMRHdacM77e-1 |
| Plan Generated | 2026-07-15T06:13:57.482Z |
| Source Draft | drafts/qa_plan_phase6_r1.md |
| Field | Value |
| --- | --- |
| Feature | Enhance the advanced sorting capability in report and modern grid. |
| Target Release | 26.08 |

## Pre-Requisites
### Test Reports

| fixture | description |
| --- | --- |
| RPT_ColMetricsOneRowAttr | Library Report with one attribute on rows and its metrics spread across the column axis |
| RPT_ColMetricsNoRowAttr | Library Report with metrics on the column axis and no attributes on rows |
| RPT_ColMetricAllDataTypes | Library Report with column-axis metrics spanning all ten metric data types |
| RPT_ColMetricPositions | Library Report whose sortable column metric can be placed at the top, middle, or bottom of the grid |
| RPT_RowMetrics | Library Report with metrics on the row axis in the existing pre-feature layout |
| RPT_RowMetricAllDataTypes | Library Report with row-axis metrics spanning all ten metric data types |
| RPT_RowMetricPositions | Library Report whose sortable row metric can be placed at the top, middle, or bottom of the grid |
| RPT_ColMetricMultiRowAttr | Library Report with metrics on the column axis and a configurable 1–3 attributes on rows |
| RPT_ColMetricsMultiMetric | Library Report with several column-axis metrics where many row-context entries share a metric GUID |
| RPT_HierQuarterRegionEmployee | Library Report nested quarter → region → employee with a revenue metric and group subtotals enabled |
### Accounts and Environment

| fixture | description |
| --- | --- |
| USR_ReportAuthor | Library user with report authoring rights |
| ENV_Library2608 | Library web environment on build 26.08 or later (positive gate surface) |
### FX-su-p3-ColMetric-Base

| fixture | description | used by |
| --- | --- | --- |
| Column-axis metric report (base) | A Library Report with attributes on rows and one or more metrics spread across the column axis; single metric + single row attribute unless a scenario states otherwise. | S17, S18, S19, S20, S22, S23, S24 |
### FX-su-p3-SortModes

| fixture | description | used by |
| --- | --- | --- |
| Quick-sort-ready grid | A column-axis metric report where a column can be quick-sorted from its header. | S17 (quick-sort) |
| Advanced multi-key grid | A column-axis metric report with at least two sort keys so a multiple-key sort can be defined in the editor. | S17 (advanced multi-key) |
| Hierarchical group-total grid | A nested quarter → region → employee report with group totals/subtotals and metrics on the column axis. | S17 (hierarchical group-total), S18 (nested/subtotaled) |
| Rank-shortcut grid | A report carrying a rank-shortcut metric on the column axis. | S17 (rank-shortcut) |
### FX-su-p3-Structures

| fixture | description | used by |
| --- | --- | --- |
| Flat structure | A flat single-level report with metrics on the column axis. | S18 (flat) |
| Cross-tab structure | A cross-tab report (attributes on both rows and columns) with metrics on the column axis. | S18 (cross-tab) |
| Hierarchical-nested structure | A multi-level nested report (quarter → region → employee) with metrics on the column axis. | S18 (hierarchical-nested) |
| Subtotaled structure | A report with subtotals enabled at one or more break levels and metrics on the column axis. | S18 (subtotaled) |
| With-page-by structure | A report with a page-by (paging) axis and metrics on the column axis. | S18 (with-page-by) |
### FX-su-p3-ObjectTypes

| fixture | description | used by |
| --- | --- | --- |
| Derived-metric grid | A column-axis grid whose sortable object is a derived metric. | S19 (derived metric) |
| Metric-OP grid | A column-axis grid whose sortable object is a metric with an outer/optional-parameter (OP) definition. | S19 (metric (OP)) |
| Derived-attribute grid | A grid whose sortable object is a derived attribute. | S19 (derived attribute) |
| Custom-group grid | A grid whose sortable object is a custom group. | S19 (custom group) |
| Multi-form-attribute grid | A grid whose sortable object is a multi-form attribute (2+ attribute forms). | S19 (multi-form attribute) |
| Consolidation grid | A grid whose sortable object is a consolidation. | S19 (consolidation) |
### FX-su-p3-DelimiterName

| fixture | description | used by |
| --- | --- | --- |
| Delimiter-in-label grid | A column-axis metric report where the metric name or a row-element display path itself contains the literal "; " sequence. | S21 |
### FX-su-p3-Build2608

| fixture | description | used by |
| --- | --- | --- |
| Library environment on 26.08+ | A Library web deployment on build 26.08 or later, where the column-axis metric sort feature ships. | S17, S18, S19, S20, S21, S22, S23, S24 |
### Report fixtures

| fixture | description |
| --- | --- |
| Metrics-on-columns Report | Grid Report with attributes on rows and metrics spread across columns (one row attribute, at least one metric) in Library Report mode — the shared positive layout. |
| Dashboard/Dossier modern-grid viz | A Library dashboard containing a modern-grid (ag-grid) visualization built from the same metrics-on-columns layout — an in-scope surface for the column-axis metric sort (authoring + consumption). |
| Classic Web report | The same metrics-on-columns grid report opened in classic old Web (mstrWeb) — for the excluded old-Web leg and the classic Web report-run leg. |
| Developer/Workstation report | The same metrics-on-columns report opened in the Developer and Workstation desktop clients (legacy parity baseline). |
| Report with sort data absent | A report fixture that loads with its saved sort data absent, to exercise null-safe sort access. |
| Report with missing axis items list | A report/axis fixture whose axis items list is missing while sort options are built. |
### Build fixtures

| fixture | description |
| --- | --- |
| 26.08+ Library build | Positive build where the feature ships. |
| pre-26.08 Library build | Negative build where the new column-axis metric sort options must be absent. |
### Accounts

| account | description |
| --- | --- |
| Author (English) | Library author user, English locale, authoring mode. |
| Author (German) | Library author user, German base language, for localization checks. |
| Viewer/consumer | Consumption-mode user, for report + dashboard ag-grid consumption checks and classic-Web/pre-26.08 negative checks. |

## Common Setup
### CS-su-p1-1
    - Sign in to Library as USR_ReportAuthor on ENV_Library2608
    - Open RPT_ColMetricsOneRowAttr and open the Advanced Sort editor for the column axis
### CS-su-p1-2
    - Sign in to Library as USR_ReportAuthor on ENV_Library2608
    - Open RPT_ColMetricsNoRowAttr and open the Advanced Sort editor for the column axis
### CS-su-p1-3
    - Sign in to Library as USR_ReportAuthor on ENV_Library2608
    - Open RPT_RowMetrics and open the Advanced Sort editor
### CS-su-p1-4
    - Sign in to Library as USR_ReportAuthor on ENV_Library2608
    - Open RPT_ColMetricAllDataTypes and open the Advanced Sort editor for the column axis
### CS-su-p1-5
    - Sign in to Library as USR_ReportAuthor on ENV_Library2608
    - Open RPT_RowMetricAllDataTypes and open the Advanced Sort editor
### CS-su-p1-6
    - Sign in to Library as USR_ReportAuthor on ENV_Library2608
    - Open RPT_ColMetricPositions and open the Advanced Sort editor for the column axis
### CS-su-p1-7
    - Sign in to Library as USR_ReportAuthor on ENV_Library2608
    - Open RPT_RowMetricPositions and open the Advanced Sort editor
### CS-su-p2-1
    - Sign in to Library as USR_ReportAuthor on ENV_Library2608
    - Open RPT_ColMetricMultiRowAttr and open the Advanced Sort editor for the column axis
### CS-su-p2-2
    - Sign in to Library as USR_ReportAuthor on ENV_Library2608
    - Open RPT_ColMetricsMultiMetric and open the Advanced Sort editor for the column axis
### CS-su-p2-3
    - Sign in to Library as USR_ReportAuthor on ENV_Library2608
    - Open RPT_HierQuarterRegionEmployee and open the Advanced Sort editor
### CS-su-p3-1
    - Sign in to Library on a 26.08+ build (FX-su-p3-Build2608) as a report author
    - Open a report from FX-su-p3-ColMetric-Base that has attributes on rows and metrics on the column axis, and enter report editing (authoring) mode
### CS-su-p3-2
    - From Common Setup CS-su-p3-1, open the Advanced Sort Editor for the column axis so the two-level selector (metric selector plus row-context selector) is visible
### CS-su-p4-1
    - Sign in to Library web as the Author (English) account on the 26.08+ Library build
    - Open the Metrics-on-columns Report in Library Report authoring mode
    - Locate the column-axis sort entry point by opening the Advanced Sort Editor for the column axis
### CS-su-p4-2
    - Sign in with the account appropriate to the target surface (Viewer/consumer for classic Web and Dashboard consumption; desktop-client user for Developer or Workstation)
    - Open the metrics-on-columns layout in the surface named by the scenario (Dashboard/Dossier modern grid, classic old Web, Developer, or Workstation)
    - Reach that surface's sort entry point for the column axis

- EndToEnd
    - End-to-end column-axis metric sort journey
        * <P1> Author defines, applies, and persists a column-axis metric sort end to end [AC1]
            - Applies to: Library-Report/authoring; Library-Report/consumption; Library-Dashboard-ModernGridViz/authoring; Library-Dashboard-ModernGridViz/consumption
                - From Common Setup CS-su-p3-2, pick a metric in Level 1 and a row-element context in Level 2, apply the sort, confirm the grid reorders, then save the report, reopen it, and re-run it
                    - The two-level selector defines a valid sort, the grid reorders by the chosen metric within the chosen row context, and the saved sort rule persists and takes precedence when the report re-executes
    - End-to-end hierarchical group-total sort journey
        * <P1> Author defines and persists a hierarchical group-total sort across the quarter, region, and employee nesting end to end [AC2]
            - Applies to: Library-Report/authoring; Library-Report/consumption; Library-Dashboard-ModernGridViz/authoring; Library-Dashboard-ModernGridViz/consumption
                - From Common Setup CS-su-p2-3, enable hierarchical metric sort so group totals drive ordering on the quarter → region → employee report, apply the sort, confirm each nesting level reorders highest to lowest by group total, then save the report, reopen it, and re-run it
                    - The hierarchical group-total sort orders quarters, then regions within each quarter, then employees within each region from highest to lowest revenue, and the saved hierarchical sort rule persists and takes precedence when the report re-executes
- Core Functional Flows
    - Column-axis metric sort
        * <P1> Two-level selector appears for a column-axis grid with one row attribute
            - Applies to: Library-Report/authoring; Library-Dashboard-ModernGridViz/authoring
                - From Common Setup CS-su-p1-1, inspect the sort control offered for the column axis
                    - The sort control renders as a two-level selector — Level 1 lists the column metrics to sort by and Level 2 lists the row-element contexts — and choosing one option in each level defines a valid column-axis metric sort
        * <P1> Column-axis metric sort — Integer data type
            - Applies to: Library-Report/authoring; Library-Report/consumption; Library-Dashboard-ModernGridViz/authoring; Library-Dashboard-ModernGridViz/consumption
            - Iterates: metric-data-type-columns = Integer
                - From Common Setup CS-su-p1-4, pick the whole-number-typed column metric in Level 1 and a row-context in Level 2, then apply the sort
                    - The rows reorder in ascending whole-number order and a valid sort key is retained for the applied rule
        * <P1> Column-axis metric sort — Long data type
            - Applies to: Library-Report/authoring; Library-Report/consumption; Library-Dashboard-ModernGridViz/authoring; Library-Dashboard-ModernGridViz/consumption
            - Iterates: metric-data-type-columns = Long
                - From Common Setup CS-su-p1-4, pick the large-whole-number-typed column metric in Level 1 and a row-context in Level 2, then apply the sort
                    - The rows reorder in ascending order across the large whole-number values and a valid sort key is retained
        * <P1> Column-axis metric sort — Float data type
            - Applies to: Library-Report/authoring; Library-Report/consumption; Library-Dashboard-ModernGridViz/authoring; Library-Dashboard-ModernGridViz/consumption
            - Iterates: metric-data-type-columns = Float
                - From Common Setup CS-su-p1-4, pick the floating-point-typed column metric in Level 1 and a row-context in Level 2, then apply the sort
                    - The rows reorder in ascending floating-point order and a valid sort key is retained
        * <P1> Column-axis metric sort — Double data type
            - Applies to: Library-Report/authoring; Library-Report/consumption; Library-Dashboard-ModernGridViz/authoring; Library-Dashboard-ModernGridViz/consumption
            - Iterates: metric-data-type-columns = Double
                - From Common Setup CS-su-p1-4, pick the double-precision-typed column metric in Level 1 and a row-context in Level 2, then apply the sort
                    - The rows reorder in ascending double-precision order and a valid sort key is retained
        * <P1> Column-axis metric sort — Big Decimal data type
            - Applies to: Library-Report/authoring; Library-Report/consumption; Library-Dashboard-ModernGridViz/authoring; Library-Dashboard-ModernGridViz/consumption
            - Iterates: metric-data-type-columns = Big Decimal
                - From Common Setup CS-su-p1-4, pick the high-precision-decimal-typed column metric in Level 1 and a row-context in Level 2, then apply the sort
                    - The rows reorder in ascending order across the high-precision decimal values and a valid sort key is retained
        * <P1> Column-axis metric sort — Date data type
            - Applies to: Library-Report/authoring; Library-Report/consumption; Library-Dashboard-ModernGridViz/authoring; Library-Dashboard-ModernGridViz/consumption
            - Iterates: metric-data-type-columns = Date
                - From Common Setup CS-su-p1-4, pick the calendar-date-typed column metric in Level 1 and a row-context in Level 2, then apply the sort
                    - The rows reorder in chronological calendar-date order and a valid sort key is retained
        * <P1> Column-axis metric sort — Date-and-time data type
            - Applies to: Library-Report/authoring; Library-Report/consumption; Library-Dashboard-ModernGridViz/authoring; Library-Dashboard-ModernGridViz/consumption
            - Iterates: metric-data-type-columns = DateTime
                - From Common Setup CS-su-p1-4, pick the date-and-time-typed column metric in Level 1 and a row-context in Level 2, then apply the sort
                    - The rows reorder in chronological date-and-time order and a valid sort key is retained
        * <P1> Column-axis metric sort — Time data type
            - Applies to: Library-Report/authoring; Library-Report/consumption; Library-Dashboard-ModernGridViz/authoring; Library-Dashboard-ModernGridViz/consumption
            - Iterates: metric-data-type-columns = Time
                - From Common Setup CS-su-p1-4, pick the time-of-day-typed column metric in Level 1 and a row-context in Level 2, then apply the sort
                    - The rows reorder in chronological time-of-day order and a valid sort key is retained
        * <P1> Column-axis metric sort — Text data type
            - Applies to: Library-Report/authoring; Library-Report/consumption; Library-Dashboard-ModernGridViz/authoring; Library-Dashboard-ModernGridViz/consumption
            - Iterates: metric-data-type-columns = Text
                - From Common Setup CS-su-p1-4, pick the text-typed column metric in Level 1 and a row-context in Level 2, then apply the sort
                    - The rows reorder in alphabetical order and a valid sort key is retained
        * <P1> Column-axis metric sort — HTML data type
            - Applies to: Library-Report/authoring; Library-Report/consumption; Library-Dashboard-ModernGridViz/authoring; Library-Dashboard-ModernGridViz/consumption
            - Iterates: metric-data-type-columns = HTML
                - From Common Setup CS-su-p1-4, pick the HTML-typed column metric in Level 1 and a row-context in Level 2, then apply the sort
                    - The rows reorder in order of the displayed text of the HTML-typed metric and a valid sort key is retained
        * <P2> Column metric option enumeration — top grid position
            - Applies to: Library-Report/authoring; Library-Dashboard-ModernGridViz/authoring
            - Iterates: grid-metric-position-columns = top; middle; bottom
                - From Common Setup CS-su-p1-6, place the sortable column metric at the top of the grid and open the metric selector
                    - Every column-axis metric sort option is enumerated regardless of the metric sitting at the top position
    - Sort-criteria element-context scoping
        * <P1> Sort a column metric by a chosen attribute-element combination [AC1]
            - Applies to: Library-Report/authoring; Library-Report/consumption; Library-Dashboard-ModernGridViz/authoring; Library-Dashboard-ModernGridViz/consumption
                - From Common Setup CS-su-p1-1, choose a specific attribute-element combination as the sort criteria for the metric, then apply
                    - The metric sorts by its value at the chosen attribute-element combination
        * <P1> Column metric sort on a grid with no row attributes
            - Applies to: Library-Report/authoring; Library-Report/consumption; Library-Dashboard-ModernGridViz/authoring; Library-Dashboard-ModernGridViz/consumption
                - From Common Setup CS-su-p1-2, sort a column-axis metric on the grid that has no attributes on rows, then apply
                    - One sort entry is offered per metric with an empty element list, and applying it reorders the grid rows by that metric's single value
        * <P1> Column metric sort entries — one row attribute
            - Applies to: Library-Report/authoring; Library-Dashboard-ModernGridViz/authoring
            - Iterates: grid-attribute-count = 1; 2; 3
                - From Common Setup CS-su-p2-1, configure the grid with one attribute on rows, pick the column metric in the selector, choose a row-element as the criteria, then apply the sort
                    - One sort entry is offered per metric for each element of the single row attribute, and the metric sorts by its value at the chosen element
    - Two-level selector interaction
        * <P1> Level 1 metric dedup — single-metric grid
            - Applies to: Library-Report/authoring; Library-Dashboard-ModernGridViz/authoring
            - Iterates: grid-metric-count = 1
                - From Common Setup CS-su-p2-2, reduce the grid to a single column metric and open the Level 1 metric selector
                    - Level 1 lists the one metric exactly once with no duplicate entry
        * <P1> Level 1 metric dedup — two-metric grid
            - Applies to: Library-Report/authoring; Library-Dashboard-ModernGridViz/authoring
            - Iterates: grid-metric-count = 2
                - From Common Setup CS-su-p2-2, keep two column metrics whose row-context entries repeat the same metric GUID and open the Level 1 metric selector
                    - Level 1 lists each of the two metrics once, deduplicated by metric GUID despite the repeated row-context entries
        * <P1> Level 2 shows only the selected metric's row-context options
            - Applies to: Library-Report/authoring; Library-Dashboard-ModernGridViz/authoring
                - From Common Setup CS-su-p2-2, select a metric in Level 1 and inspect the Level 2 list
                    - Level 2 shows only the row-context options belonging to the selected metric and none from the other metric
        * <P2> Changing the Level 1 metric auto-selects a valid row-context option
            - Applies to: Library-Report/authoring; Library-Dashboard-ModernGridViz/authoring
                - From Common Setup CS-su-p2-2, select one metric in Level 1, then change the Level 1 selection to a different metric
                    - The first row-context option of the newly selected metric group is auto-selected so a valid selection is always kept
    - Hierarchical group-total sort
        * <P1> Quarters sort highest to lowest revenue by group total [AC2] [AC3]
            - Applies to: Library-Report/authoring; Library-Report/consumption; Library-Dashboard-ModernGridViz/authoring; Library-Dashboard-ModernGridViz/consumption
                - From Common Setup CS-su-p2-3, enable hierarchical metric sort so group totals drive ordering on the quarter → region → employee report, then apply
                    - The report sorts quarters from highest to lowest revenue by their group total
        * <P1> Regions within each quarter sort highest to lowest revenue [AC4]
            - Applies to: Library-Report/authoring; Library-Report/consumption; Library-Dashboard-ModernGridViz/authoring; Library-Dashboard-ModernGridViz/consumption
                - From Common Setup CS-su-p2-3, with hierarchical metric sort enabled, inspect the region ordering inside a sorted quarter
                    - Regions within each quarter are ordered from highest to lowest revenue
        * <P1> Employees within each region sort highest to lowest revenue [AC5]
            - Applies to: Library-Report/authoring; Library-Report/consumption; Library-Dashboard-ModernGridViz/authoring; Library-Dashboard-ModernGridViz/consumption
                - From Common Setup CS-su-p2-3, with hierarchical metric sort enabled, inspect the employee ordering inside a sorted region
                    - Employees within each region are ordered from highest to lowest revenue
        * <P2> Hierarchical-sort checkbox — default setting
            - Applies to: Library-Report/authoring; Library-Dashboard-ModernGridViz/authoring
            - Iterates: settings-persistence = default setting
                - From Common Setup CS-su-p2-3, open the editor without changing anything and read the hierarchical-sort checkbox state
                    - The hierarchical-sort checkbox shows its correct default state for a metrics-on-columns report
        * <P2> Hierarchical-sort checkbox — changed setting persisted across reopen
            - Applies to: Library-Report/authoring; Library-Report/consumption; Library-Dashboard-ModernGridViz/authoring; Library-Dashboard-ModernGridViz/consumption
            - Iterates: settings-persistence = changed setting persisted across reopen
                - From Common Setup CS-su-p2-3, toggle the hierarchical-sort checkbox to the opposite state, save the report, then reopen the Advanced Sort editor
                    - The changed hierarchical-sort checkbox state is retained after the report is saved and the editor is reopened
        * <P2> Hierarchical-sort checkbox — checkbox default/persistence
            - Applies to: Library-Report/authoring; Library-Report/consumption; Library-Dashboard-ModernGridViz/authoring; Library-Dashboard-ModernGridViz/consumption
            - Iterates: settings-persistence = checkbox default/persistence
                - From Common Setup CS-su-p2-3, confirm the checkbox default, change it, save and reopen, then confirm the new state and change it back
                    - Both the checkbox default and the persistence of every changed state hold across repeated save-and-reopen cycles
    - Sort-key encoding and grid reorder
        * <P1> Column-axis sort key encoding is well-formed
            - Applies to: Library-Report/authoring; Library-Dashboard-ModernGridViz/authoring
                - From Common Setup CS-su-p3-2, define a column-axis metric sort for a chosen metric and row-element context, apply it, and confirm the grid re-orders
                    - The grid orders by the selected metric within the chosen row-element context, ancestor to leaf, on the column axis, and matches the row-axis result for the same data with no regression from the shared backend
        * <P2> Display-string parsing with a "; " delimiter in the metric name or row path
            - Applies to: Library-Report/authoring; Library-Dashboard-ModernGridViz/authoring
                - From Common Setup CS-su-p3-1, open the Advanced Sort Editor for the delimiter-in-label grid (FX-su-p3-DelimiterName)
                - Open the two-level selector on a metric whose name — or whose row-element display path — contains the literal "; " sequence
                    - The Level 1 metric selector shows the full metric name and the Level 2 row-context label shows the full row-element path, each keeping the literal "; " in place with no text dropped after it and no single label split into two entries
        * <P1> Grid reorders by column-axis metric value in the row context
            - Applies to: Library-Report/authoring; Library-Report/consumption; Library-Dashboard-ModernGridViz/authoring; Library-Dashboard-ModernGridViz/consumption
                - From Common Setup CS-su-p3-2, pick a metric (Level 1) and a row-element context (Level 2), then apply the sort
                    - The grid columns reorder by that metric's values in the specified row context, ascending or descending as chosen
        * <P1> Column-axis metric sort persists across save and reopen
            - Applies to: Library-Report/authoring; Library-Report/consumption; Library-Dashboard-ModernGridViz/authoring; Library-Dashboard-ModernGridViz/consumption
                - From Common Setup CS-su-p3-2, apply a column-axis metric sort, save the report, close it, then reopen it
                    - The sort rule persists on the report definition and takes precedence when the report re-executes
- Error Handling / Recovery
    - Null-safety crash hardening
        * <P1> Sort editor survives a report loaded with sort data absent
            - Applies to: Library-Report/authoring; Library-Dashboard-ModernGridViz/authoring
                - From Common Setup CS-su-p4-1 but opening the report fixture whose saved sort data is absent, open the Advanced Sort Editor for the column axis
                    - The editor opens without crashing and shows no existing sort — it degrades gracefully to an empty sort state
        * <P2> Sort options build survives a missing axis items list
            - Applies to: Library-Report/authoring; Library-Dashboard-ModernGridViz/authoring
                - From Common Setup CS-su-p4-1 but opening the report fixture whose axis items list is missing, open the Advanced Sort Editor for the column axis so the sort options are built
                    - The sort options list builds and renders without error, the editor stays open and responsive to further input, and the missing items list produces no crash and no error dialog
    - Async load-failure recovery
        * <P2> [XF-xf_error_dialog_dismiss_must_clear_inflight_loading_state] Dismissing sort-editor error dialog clears in-flight loading state and restores editor interactivity
            - Applies to: Library-Report/authoring; Library-Dashboard-ModernGridViz/authoring
                - From Common Setup CS-su-p4-1, while the column-axis sort options are still loading in the Advanced Sort Editor, force the sort-options fetch to fail with a server error or network timeout so an error dialog appears over the still-active loading spinner, then dismiss the dialog
                    - The loading spinner clears immediately on dismiss, the metric selector and the row-context selector and the apply and cancel controls all respond again, no second spinner appears without a user action, and a later sort attempt or editor reopen completes without a page reload
        * <P2> [XF-xf_load_failure_surface_must_carry_actionable_detail] Column-axis sort options async load failure surfaces actionable detail — not a blank panel
            - Applies to: Library-Report/authoring; Library-Dashboard-ModernGridViz/authoring
                - From Common Setup CS-su-p4-1, force the column-axis sort-options fetch to fail with a server error or network drop, then inspect the failure state shown in the two-level selector panel
                    - The failure state shows a meaningful message naming what failed and offers an explicit retry or clear next step, stays distinguishable from a no-column-metrics empty-result state, and never leaves the selector appearing as though no column-axis metric sort options exist
- Regression / Known Risks
    - Row-axis metric sort regression baseline
        * <P1> Flat dropdown shown for a metrics-on-rows layout
            - Applies to: Library-Report/authoring; Library-Dashboard-ModernGridViz/authoring
                - From Common Setup CS-su-p1-3, inspect the sort control offered for the report
                    - A single flat dropdown is shown with no two-level selector, matching the prior behavior
        * <P2> Row-axis metric sort regression — Integer data type
            - Applies to: Library-Report/authoring; Library-Report/consumption; Library-Dashboard-ModernGridViz/authoring; Library-Dashboard-ModernGridViz/consumption
            - Iterates: metric-data-type-rows = Integer
                - From Common Setup CS-su-p1-5, sort the whole-number-typed row metric from the flat dropdown, then apply
                    - The rows still reorder in ascending whole-number order with no regression from the shared change
        * <P2> Row-axis metric sort regression — Long data type
            - Applies to: Library-Report/authoring; Library-Report/consumption; Library-Dashboard-ModernGridViz/authoring; Library-Dashboard-ModernGridViz/consumption
            - Iterates: metric-data-type-rows = Long
                - From Common Setup CS-su-p1-5, sort the large-whole-number-typed row metric from the flat dropdown, then apply
                    - The rows still reorder in ascending order across the large whole-number values with no regression
        * <P2> Row-axis metric sort regression — Float data type
            - Applies to: Library-Report/authoring; Library-Report/consumption; Library-Dashboard-ModernGridViz/authoring; Library-Dashboard-ModernGridViz/consumption
            - Iterates: metric-data-type-rows = Float
                - From Common Setup CS-su-p1-5, sort the floating-point-typed row metric from the flat dropdown, then apply
                    - The rows still reorder in ascending floating-point order with no regression
        * <P2> Row-axis metric sort regression — Double data type
            - Applies to: Library-Report/authoring; Library-Report/consumption; Library-Dashboard-ModernGridViz/authoring; Library-Dashboard-ModernGridViz/consumption
            - Iterates: metric-data-type-rows = Double
                - From Common Setup CS-su-p1-5, sort the double-precision-typed row metric from the flat dropdown, then apply
                    - The rows still reorder in ascending double-precision order with no regression
        * <P2> Row-axis metric sort regression — Big Decimal data type
            - Applies to: Library-Report/authoring; Library-Report/consumption; Library-Dashboard-ModernGridViz/authoring; Library-Dashboard-ModernGridViz/consumption
            - Iterates: metric-data-type-rows = Big Decimal
                - From Common Setup CS-su-p1-5, sort the high-precision-decimal-typed row metric from the flat dropdown, then apply
                    - The rows still reorder in ascending order across the high-precision decimal values with no regression
        * <P2> Row-axis metric sort regression — Date data type
            - Applies to: Library-Report/authoring; Library-Report/consumption; Library-Dashboard-ModernGridViz/authoring; Library-Dashboard-ModernGridViz/consumption
            - Iterates: metric-data-type-rows = Date
                - From Common Setup CS-su-p1-5, sort the calendar-date-typed row metric from the flat dropdown, then apply
                    - The rows still reorder in chronological calendar-date order with no regression
        * <P2> Row-axis metric sort regression — Date-and-time data type
            - Applies to: Library-Report/authoring; Library-Report/consumption; Library-Dashboard-ModernGridViz/authoring; Library-Dashboard-ModernGridViz/consumption
            - Iterates: metric-data-type-rows = DateTime
                - From Common Setup CS-su-p1-5, sort the date-and-time-typed row metric from the flat dropdown, then apply
                    - The rows still reorder in chronological date-and-time order with no regression
        * <P2> Row-axis metric sort regression — Time data type
            - Applies to: Library-Report/authoring; Library-Report/consumption; Library-Dashboard-ModernGridViz/authoring; Library-Dashboard-ModernGridViz/consumption
            - Iterates: metric-data-type-rows = Time
                - From Common Setup CS-su-p1-5, sort the time-of-day-typed row metric from the flat dropdown, then apply
                    - The rows still reorder in chronological time-of-day order with no regression
        * <P2> Row-axis metric sort regression — Text data type
            - Applies to: Library-Report/authoring; Library-Report/consumption; Library-Dashboard-ModernGridViz/authoring; Library-Dashboard-ModernGridViz/consumption
            - Iterates: metric-data-type-rows = Text
                - From Common Setup CS-su-p1-5, sort the text-typed row metric from the flat dropdown, then apply
                    - The rows still reorder in alphabetical order with no regression
        * <P2> Row-axis metric sort regression — HTML data type
            - Applies to: Library-Report/authoring; Library-Report/consumption; Library-Dashboard-ModernGridViz/authoring; Library-Dashboard-ModernGridViz/consumption
            - Iterates: metric-data-type-rows = HTML
                - From Common Setup CS-su-p1-5, sort the HTML-typed row metric from the flat dropdown, then apply
                    - The rows still reorder in order of the displayed text of the HTML-typed metric with no regression
        * <P2> Row metric position regression — top grid position
            - Applies to: Library-Report/authoring; Library-Report/consumption; Library-Dashboard-ModernGridViz/authoring; Library-Dashboard-ModernGridViz/consumption
            - Iterates: grid-metric-position-rows = top; middle; bottom
                - From Common Setup CS-su-p1-7, place the row metric at the top of the grid and sort it
                    - The row-metric sort behavior at the top position is unchanged from before the feature
    - Sort-mode and structure regression
        * <P2> Sort mode regression — quick-sort
            - Applies to: Library-Report/authoring; Library-Report/consumption; Library-Dashboard-ModernGridViz/authoring; Library-Dashboard-ModernGridViz/consumption
            - Iterates: xfunc-mode = quick-sort
                - From Common Setup CS-su-p3-1, using the quick-sort-ready grid (FX-su-p3-SortModes), trigger a quick sort on a column from its header, ascending then descending
                    - The quick sort reorders the grid correctly and the shared editor path is not regressed by the new column-axis metric sort
        * <P2> Sort mode regression — advanced multi-key sort
            - Applies to: Library-Report/authoring; Library-Report/consumption; Library-Dashboard-ModernGridViz/authoring; Library-Dashboard-ModernGridViz/consumption
            - Iterates: xfunc-mode = advanced-multi-key
                - From Common Setup CS-su-p3-2, using the advanced multi-key grid (FX-su-p3-SortModes), define an advanced sort with two or more sort keys, ordering each key ascending or descending, then apply
                    - The multiple-key sort orders rows by the first key and breaks ties by the next key, and the behavior is unchanged by the new path
        * <P2> Sort mode — hierarchical group-total
            - Applies to: Library-Report/authoring; Library-Report/consumption; Library-Dashboard-ModernGridViz/authoring; Library-Dashboard-ModernGridViz/consumption
            - Iterates: xfunc-mode = hierarchical-group-total
                - From Common Setup CS-su-p3-2, using the hierarchical group-total grid (FX-su-p3-SortModes), enable hierarchical metric sort so group totals drive the ordering, then apply
                    - Each group is ordered by its group total from highest to lowest at every nesting level
        * <P2> Sort mode regression — rank-shortcut
            - Applies to: Library-Report/authoring; Library-Report/consumption; Library-Dashboard-ModernGridViz/authoring; Library-Dashboard-ModernGridViz/consumption
            - Iterates: xfunc-mode = rank-shortcut
                - From Common Setup CS-su-p3-2, using the rank-shortcut grid (FX-su-p3-SortModes), change the sort order of a rank-shortcut metric in the editor, then apply
                    - The rank-shortcut sort order takes effect correctly and is not regressed by the new column-axis metric path
        * <P2> Metric sort in a flat report structure
            - Applies to: Library-Report/authoring; Library-Report/consumption; Library-Dashboard-ModernGridViz/authoring; Library-Dashboard-ModernGridViz/consumption
            - Iterates: hierarchical-variant = flat
                - From Common Setup CS-su-p3-2, using the flat structure (FX-su-p3-Structures), apply a column-axis metric sort on the flat report
                    - The flat report sorts correctly by the chosen metric value in the row context
        * <P2> Metric sort in a cross-tab report structure
            - Applies to: Library-Report/authoring; Library-Report/consumption; Library-Dashboard-ModernGridViz/authoring; Library-Dashboard-ModernGridViz/consumption
            - Iterates: hierarchical-variant = cross-tab
                - From Common Setup CS-su-p3-2, using the cross-tab structure (FX-su-p3-Structures), apply a column-axis metric sort on the cross-tab report
                    - The cross-tab report sorts correctly by the chosen metric value scoped to the specified row-element context
        * <P2> Metric sort in a hierarchical-nested report structure
            - Applies to: Library-Report/authoring; Library-Report/consumption; Library-Dashboard-ModernGridViz/authoring; Library-Dashboard-ModernGridViz/consumption
            - Iterates: hierarchical-variant = hierarchical-nested
                - From Common Setup CS-su-p3-2, using the hierarchical-nested structure (FX-su-p3-Structures), apply a column-axis metric sort on the nested quarter → region → employee report
                    - The nested report sorts correctly by the chosen metric value at the intended level without disturbing the nesting
        * <P2> Metric sort in a subtotaled report structure
            - Applies to: Library-Report/authoring; Library-Report/consumption; Library-Dashboard-ModernGridViz/authoring; Library-Dashboard-ModernGridViz/consumption
            - Iterates: hierarchical-variant = subtotaled
                - From Common Setup CS-su-p3-2, using the subtotaled structure (FX-su-p3-Structures), apply a column-axis metric sort on the subtotaled report
                    - The report sorts correctly and the subtotal rows remain positioned correctly relative to their groups
        * <P2> Metric sort in a with-page-by report structure
            - Applies to: Library-Report/authoring; Library-Report/consumption; Library-Dashboard-ModernGridViz/authoring; Library-Dashboard-ModernGridViz/consumption
            - Iterates: hierarchical-variant = with-page-by
                - From Common Setup CS-su-p3-2, using the with-page-by structure (FX-su-p3-Structures), apply a column-axis metric sort, then page through the page-by axis values
                    - The sort is applied consistently on each page of the page-by axis
    - Object-type sort regression
        * <P1> Object-type sort regression — derived metric
            - Applies to: Library-Report/authoring; Library-Report/consumption; Library-Dashboard-ModernGridViz/authoring; Library-Dashboard-ModernGridViz/consumption
            - Iterates: object-type = derived metric
                - From Common Setup CS-su-p3-2, using the derived-metric grid (FX-su-p3-ObjectTypes), sort by the derived metric from the Advanced Sort Editor, then apply
                    - The derived metric sorts correctly and the shared sort backend is not regressed by the new column-axis path
        * <P1> Object-type sort regression — metric (OP)
            - Applies to: Library-Report/authoring; Library-Report/consumption; Library-Dashboard-ModernGridViz/authoring; Library-Dashboard-ModernGridViz/consumption
            - Iterates: object-type = metric (OP)
                - From Common Setup CS-su-p3-2, using the metric-OP grid (FX-su-p3-ObjectTypes), sort by the metric with an outer/optional-parameter definition, then apply
                    - The metric (OP) sorts correctly with no regression on the shared backend
        * <P1> Object-type sort regression — derived attribute
            - Applies to: Library-Report/authoring; Library-Report/consumption; Library-Dashboard-ModernGridViz/authoring; Library-Dashboard-ModernGridViz/consumption
            - Iterates: object-type = derived attribute
                - From Common Setup CS-su-p3-2, using the derived-attribute grid (FX-su-p3-ObjectTypes), sort by the derived attribute, then apply
                    - The derived attribute sorts correctly with no regression on the shared backend
        * <P1> Object-type sort regression — custom group
            - Applies to: Library-Report/authoring; Library-Report/consumption; Library-Dashboard-ModernGridViz/authoring; Library-Dashboard-ModernGridViz/consumption
            - Iterates: object-type = custom group
                - From Common Setup CS-su-p3-2, using the custom-group grid (FX-su-p3-ObjectTypes), sort by the custom group, then apply
                    - The custom group sorts correctly, honoring any custom-group sort-order restriction, with no regression
        * <P1> Object-type sort regression — multi-form attribute
            - Applies to: Library-Report/authoring; Library-Report/consumption; Library-Dashboard-ModernGridViz/authoring; Library-Dashboard-ModernGridViz/consumption
            - Iterates: object-type = multi-form attribute
                - From Common Setup CS-su-p3-2, using the multi-form-attribute grid (FX-su-p3-ObjectTypes), sort by the multi-form attribute using the intended form, then apply
                    - The multi-form attribute sorts correctly by the selected form with no regression
        * <P1> Object-type sort regression — consolidation
            - Applies to: Library-Report/authoring; Library-Report/consumption; Library-Dashboard-ModernGridViz/authoring; Library-Dashboard-ModernGridViz/consumption
            - Iterates: object-type = consolidation
                - From Common Setup CS-su-p3-2, using the consolidation grid (FX-su-p3-ObjectTypes), sort by the consolidation, then apply
                    - The consolidation sorts correctly within its sort-order restriction with no regression on the shared backend
    - Design-contract internal-model parity (confluence_raw_6441893983.md)
        * <P2> Applied column-axis metric sort matches the design-contract internal model
            - Applies to: Library-Report/authoring; Library-Report/consumption; Library-Dashboard-ModernGridViz/authoring; Library-Dashboard-ModernGridViz/consumption
                - From Common Setup CS-su-p3-2, apply a column-axis metric sort for a chosen metric and row-element context, then compare the applied ordering against the design evidence recorded in confluence_raw_6441893983.md
                    - The applied sort resolves against the correct report context and the grid ordering matches the internal sort model captured in the design evidence confluence_raw_6441893983.md, with no server-side sort behavior change
    - Post-save dirty-flag integrity
        * <P2> [XF-xf_post_save_dirty_flag_clearing_atomic_with_persistence] Saving a report with a column-axis metric sort must clear the dirty flag — subsequent close must not prompt confirm-to-save
            - Applies to: Library-Report/authoring; Library-Dashboard-ModernGridViz/authoring
                - From Common Setup CS-su-p3-2, define and apply a column-axis metric sort, confirm the grid reorders, save the report, then close the editor without making further changes, and repeat the save-and-close cycle a second time
                    - The close does not prompt a confirm-to-save or confirm-to-discard dialog because the unsaved-changes flag was cleared atomically with the successful save, a forced save failure instead keeps the flag set and still prompts, and no intermittent re-prompting occurs on the second cycle
- Compatibility
    - Feature gating and surface exclusion
        * <P1> Column-axis metric sort options are offered in Library Report on 26.08+
            - Applies to: Library-Report/authoring
                - From Common Setup CS-su-p3-1, open the Advanced Sort Editor for the column axis on the 26.08+ Library environment (FX-su-p3-Build2608), and observe both the request that fetches sort options and the offered options
                    - The sort-options request carries the column-axis metric flag and the two-level selector offers column-axis metric sort options
        * <P1> Column-axis metric sort is available in a Dashboard/Dossier modern grid (ag-grid)
            - Applies to: Library-Dashboard-ModernGridViz/authoring; Library-Dashboard-ModernGridViz/consumption
                - From Common Setup CS-su-p4-2, targeting the Dashboard/Dossier modern-grid (ag-grid) visualization built from the metrics-on-columns layout, open the sort controls for the column axis in authoring mode
                    - The two-level metric-plus-row-context selector appears and a valid column-axis metric sort can be defined and applied; the applied sort renders in the dashboard's consumption view the same as in Library Report
        * <P2> No column-axis metric sort options on a pre-26.08 Library Report build
            - Applies to: Library-Report/authoring
                - From Common Setup CS-su-p4-1 but signed in against the pre-26.08 Library build fixture, open the Advanced Sort Editor for the column axis
                    - The two-level selector is absent and no column-axis metric sort options appear — the version gate holds below 26.08
        * <P2> No column-axis metric sort options in classic old Web — old-Web
            - Applies to: BIWeb-Report/consumption
            - Iterates: platform-leg = old-Web
                - From Common Setup CS-su-p4-2, targeting the metrics-on-columns report opened in classic old Web, open the sort controls for the column axis
                    - No column-axis metric sort options are offered in classic old Web — the surface stays excluded
        * <P2> No column-axis metric sort options in a classic Web report run — BI-Web-Report
            - Applies to: BIWeb-Report/consumption
            - Iterates: platform-leg = BI-Web-Report
                - From Common Setup CS-su-p4-2, targeting the metrics-on-columns grid report run in classic Web, open the sort controls for the column axis
                    - No column-axis metric sort options are offered in the classic Web report run — the classic Web leg is not enhanced
    - Cross-platform parity
        * <P2> Developer parity baseline shows column-axis metric sort — Developer
            - Applies to: Developer-Report/authoring; Developer-Report/consumption
            - Iterates: platform-leg = Developer
                - From Common Setup CS-su-p4-2, targeting the metrics-on-columns report opened in the Developer desktop client, open the Sorting dialog Columns tab for the report
                    - Developer offers column-axis metric sort with Sort By, Criteria, Order, and Total Position — the legacy parity baseline the Library feature mirrors
        * <P2> Workstation parity baseline shows column-axis metric sort — Workstation
            - Applies to: Workstation-Report/authoring
            - Iterates: platform-leg = Workstation
                - From Common Setup CS-su-p4-2, targeting the metrics-on-columns report opened in the Workstation desktop client, open the Sorting editor for the report's column axis
                    - Workstation offers column-axis metric sort — the legacy parity baseline the Library feature mirrors
        * <P2> Library Report mirrors the Developer/Workstation column-axis metric sort — Library-Report
            - Applies to: Library-Report/authoring; Library-Report/consumption
            - Iterates: platform-leg = Library-Report
                - From Common Setup CS-su-p4-1, open the Advanced Sort Editor for the column axis and compare the offered column-axis metric sort options against the Developer/Workstation baseline
                    - Library Report now offers the same column-axis metric sort as Developer/Workstation and the asymmetry is closed for the 26.08 scope; full Developer→Library sort parity (ER BCIN-7389) is deferred to 26.09, so residual differences beyond column-axis metric sort are out of scope this release
- Security
    - Authoring privilege boundary
        * <P2> Column-axis metric sort authoring respects report-authoring privileges
            - Applies to: Library-Report/authoring; Library-Dashboard-ModernGridViz/authoring
                - Sign in as a Library user without report authoring rights, open the metrics-on-columns layout, and attempt to reach the Advanced Sort Editor for the column axis
                    - The column-axis metric sort authoring controls are not available to a user lacking authoring rights, and no path exposes the sort definition to a consumer beyond viewing the applied result
- i18n
    - Internationalization
        * <P2> German-locale author sees localized selector strings with no raw-key flash
            - Applies to: Library-Report/authoring; Library-Dashboard-ModernGridViz/authoring
                - From Common Setup CS-su-p4-1 but signed in with the Author (German) account, open the Advanced Sort Editor for the column axis and observe the two-level selector as it appears
                    - The metric selector and the row-context selector labels render in German, and no raw resource keys flash on screen before the German strings resolve
- Accessibility
    - Accessibility
        * <P2> Two-level selector is keyboard-navigable and screen-reader-accessible
            - Applies to: Library-Report/authoring; Library-Dashboard-ModernGridViz/authoring
                - From Common Setup CS-su-p4-1, open the Advanced Sort Editor for the column axis, reach the two-level selector, then using the keyboard only tab into the metric selector, move through its options with the arrow keys, confirm a selection, tab to the row-context selector, choose an option, and with a screen reader active confirm each selector announces its role, current value, and available options as focus moves
                    - The two-level selector is fully operable by keyboard and exposes correct screen-reader roles, labels, and state
- Performance / Resilience
    - Sort responsiveness on large grids
        * <P2> Column-axis metric sort stays responsive on a large metrics-on-columns grid
            - Applies to: Library-Report/authoring; Library-Report/consumption; Library-Dashboard-ModernGridViz/authoring; Library-Dashboard-ModernGridViz/consumption
                - From Common Setup CS-su-p4-1, load a metrics-on-columns report carrying a large number of row elements and column metrics, define a column-axis metric sort, and apply it
                    - The two-level selector opens without noticeable delay and the grid reorders within the standard interactive response budget for the Library report surface
- Out of Scope / Assumptions
    - Deferred and excluded scope
        * <P3> Full Developer-to-Library sort parity is deferred to 26.09
            - Applies to: Library-Report/authoring; Library-Report/consumption
                - Confirm that residual sort differences beyond column-axis metric sort are tracked under the deferred parity enhancement rather than tested this release
                    - Only column-axis metric sort parity is in scope for 26.08; remaining Developer-to-Library sort parity is deferred to 26.09 under enhancement request BCIN-7389
- Platform
    * Workstation — exercised under Compatibility / Cross-platform parity
    * Mobile app clients — not applicable — feature ships only to the Library Report web surface on build 26.08 or later; evidence records no mobile app client change
- Upgrade
    * pre26.08 — version gate exercised under Compatibility / Feature gating and surface exclusion
- UI Responsive
    * Mobile View
    * Tablet View
- Pendo
    * Analytics Tracking Verification

## Cross-Functional Coverage Audit

The orchestrator evaluated 21 patterns from the cross-functional reservoir against this feature. 3 applied, 2 already covered, 16 skipped.

> **NOTE (Stage A):** This audit included 21 draft-status articles. Promote them via human review before relying on the audit in production.

### Applied ([XF] tags injected)
| Pattern | Reason it applies | Scenarios added | Target section |
| --- | --- | --- | --- |
| <a id="xf-xf_error_dialog_dismiss_must_clear_inflight_loading_state"></a>[XF-xf_error_dialog_dismiss_must_clear_inflight_loading_state] | applies_to_keywords 'editor' (Advanced Sort Editor), 'authoring' (Library Report authoring mode), 'save' (report save after sort), and 'data retrieval' (getAdvSortData request) appear in feature_keyword_bag, exceeding the minimum_keyword_overlap of 2 | 1 | Error Handling / Recovery |
| <a id="xf-xf_load_failure_surface_must_carry_actionable_detail"></a>[XF-xf_load_failure_surface_must_carry_actionable_detail] | applies_to_keywords 'editor' (report editor / Advanced Sort Editor) and 'data' (data types, getAdvSortData) appear in feature_keyword_bag, meeting the minimum_keyword_overlap of 2 | 1 | Error Handling / Recovery |
| <a id="xf-xf_post_save_dirty_flag_clearing_atomic_with_persistence"></a>[XF-xf_post_save_dirty_flag_clearing_atomic_with_persistence] | applies_to_keywords 'editor' (Advanced Sort Editor / report editor), 'save' (report save after sort), and 'authoring' (Library Report authoring mode) appear in feature_keyword_bag, exceeding the minimum_keyword_overlap of 2 | 1 | Regression / Known Risks |

### Already covered (audit-trail only)
| Pattern | Where the draft already covered it |
| --- | --- |
| <a id="xf-xf_dependent_field_state_preserved_on_sibling_field_edit"></a>[XF-xf_dependent_field_state_preserved_on_sibling_field_edit] | Two-level selector interaction / Changing the Level 1 metric auto-selects a valid row-context option (P2) |
| <a id="xf-xf_object_set_membership_parity_across_presentation_modes"></a>[XF-xf_object_set_membership_parity_across_presentation_modes] | Compatibility / Feature gating and surface exclusion: S24 (includeColMetrics present, Library Report 26.08+), S25 (options present, Dashboard/Dossier ag-grid — in scope), S26 (options absent, old Web and pre-26.08 build); Cross-platform parity: S27 (Library Report mirrors Developer/Workstation) |

### Skipped (with reason)
| Pattern | Skip reason |
| --- | --- |
| <a id="xf-xf_association_type_parity_across_remapping_on_copy_or_move"></a>[XF-xf_association_type_parity_across_remapping_on_copy_or_move] | keyword threshold met but applies_when did not: feature adds no copy, move, or duplicate operation on any entity; BCIN-8337 is a sort-only enhancement that extends the Advanced Sort Editor with a two-level metric selector |
| <a id="xf-xf_browser_refresh_on_orphaned_navigation_state"></a>[XF-xf_browser_refresh_on_orphaned_navigation_state] | skip_if matched: 'feature URLs do not encode sub-entity references OR every URL transition explicitly validates sub-entity existence before commit' |
| <a id="xf-xf_dimension_recalculation_after_row_partition_content_and_format_changes"></a>[XF-xf_dimension_recalculation_after_row_partition_content_and_format_changes] | keyword threshold met but applies_when did not: feature adds no partitioned rows or headers and introduces no grid sizing, resize, or fit-to-content controls; BCIN-8337 modifies only the sort definition editor UI |
| <a id="xf-xf_drag_lifecycle_survives_midflight_dom_rerender"></a>[XF-xf_drag_lifecycle_survives_midflight_dom_rerender] | skip_if matched: 'feature has no drag-and-drop OR the draggable surface is fully static during a drag (no tooltip/hover/virtualized re-render can fire mid-drag)' |
| <a id="xf-xf_embedded_asset_failure_tolerance_on_object_render"></a>[XF-xf_embedded_asset_failure_tolerance_on_object_render] | skip_if matched: 'objects cannot embed external assets OR asset loads are isolated from the host-render error channel' |
| <a id="xf-xf_format_panel_mixed_value_display_for_partitioned_targets"></a>[XF-xf_format_panel_mixed_value_display_for_partitioned_targets] | keyword threshold met but applies_when did not: feature adds no format-panel target scopes and introduces no partitioned or merged cell format regions; BCIN-8337 modifies the sort definition editor only |
| <a id="xf-xf_in_canvas_affordance_coverage_under_special_mode"></a>[XF-xf_in_canvas_affordance_coverage_under_special_mode] | keyword threshold met but applies_when did not: feature introduces no new mode wrapping an existing dossier or canvas view; the Advanced Sort Editor is an existing dialog extended with column-axis metric sort controls, not a new canvas-wrapping mode |
| <a id="xf-xf_modal_trigger_must_be_idempotent_under_rapid_input"></a>[XF-xf_modal_trigger_must_be_idempotent_under_rapid_input] | skip_if matched: 'the action target is disabled / hidden the moment the action fires (single-action gate already in place) OR there is no confirm dialog (action is direct)' |
| <a id="xf-xf_new_partition_format_defaults_and_inheritance_edges"></a>[XF-xf_new_partition_format_defaults_and_inheritance_edges] | keyword threshold met but applies_when did not: feature adds no partition management controls (add, blank, reorder); it adds sort capabilities and a hierarchical-sort checkbox to the Advanced Sort Editor without touching partition format inheritance |
| <a id="xf-xf_object_manipulation_matrix_preserves_row_partition_identity"></a>[XF-xf_object_manipulation_matrix_preserves_row_partition_identity] | keyword threshold met but applies_when did not: feature adds no row partitions to the analytical grid; it adds sort definition controls and a two-level metric selector to the existing Advanced Sort Editor |
| <a id="xf-xf_row_partition_layout_matrix_for_special_object_shapes"></a>[XF-xf_row_partition_layout_matrix_for_special_object_shapes] | keyword threshold met but applies_when did not: feature adds no row or section partitioning to the analytical grid; it adds sort controls and tests object-type sort regression (custom group, multi-form attribute) on the existing unpartitioned grid |
| <a id="xf-xf_shared_filter_selection_handlers_must_be_regressed_on_legacy_surfaces"></a>[XF-xf_shared_filter_selection_handlers_must_be_regressed_on_legacy_surfaces] | keyword threshold met but applies_when did not: the feature's shared code changes are limited to sort request-building backend (SortEditorBeanHelper, getReportColSortUnits, AdvSortDataTransform), not filter or selection handlers; the feature adds no new partition mode — it extends sort controls within the existing grid; filter/selection handler regression (consolidation filters, viz filters, Shift+Click) is not a risk introduced by this sort-only change |
| <a id="xf-xf_status_indicator_visual_coverage_across_all_states"></a>[XF-xf_status_indicator_visual_coverage_across_all_states] | skip_if matched: 'feature has no status indicator UI OR the indicator has only one rendered form (boolean visible/hidden with no state-dependent styling)' |
| <a id="xf-xf_synthetic_grid_affordances_need_keyboard_context_and_a11y_semantics"></a>[XF-xf_synthetic_grid_affordances_need_keyboard_context_and_a11y_semantics] | skip_if matched: 'the feature adds no generated grid cells or all generated cells are static and non-focusable' |
| <a id="xf-xf_validation_error_messages_localized_in_active_locale"></a>[XF-xf_validation_error_messages_localized_in_active_locale] | skip_if matched: 'feature has no validation surface that emits a user-visible error string OR the application is single-locale only' |
| <a id="xf-xf_zero_result_first_partition_after_user_operations"></a>[XF-xf_zero_result_first_partition_after_user_operations] | keyword threshold met but applies_when did not: feature adds no row-set partitioning to the visualization; it adds sort controls to the Advanced Sort Editor; the hierarchical sort reorders existing report rows without creating independently-emptiable row-set partitions |

## Journey Synthesis Table

| journey_name | happy_path_chain | interruption_chain | recovery_chain | evidence_source | na_justification |
| --- | --- | --- | --- | --- | --- |
| Author sorts a Library Report by a column-axis metric | Two-level selector appears for a column-axis grid with one row attribute → Sort a column metric by a chosen attribute-element combination [AC1] → Grid reorders by column-axis metric value in the row context → Column-axis metric sort persists across save and reopen | Changing the Level 1 metric auto-selects a valid row-context option | Sort editor survives a report loaded with sort data absent → Sort options build survives a missing axis items list | context/design_contracts_BCIN-8337.md §5.1 (CT24) | — |
| Hierarchical group-total sort across nesting levels | Quarters sort highest to lowest revenue by group total [AC2] [AC3] → Regions within each quarter sort highest to lowest revenue [AC4] → Employees within each region sort highest to lowest revenue [AC5] | Hierarchical-sort checkbox — changed setting persisted across reopen | — | context/design_contracts_BCIN-8337.md (CT18, CT19) | non-applicable recovery — hierarchical sort has no partial-failure state to recover |
| Author defines and persists a hierarchical group-total sort end to end | Author defines and persists a hierarchical group-total sort across the quarter, region, and employee nesting end to end [AC2] → Quarters sort highest to lowest revenue by group total [AC2] [AC3] → Regions within each quarter sort highest to lowest revenue [AC4] → Employees within each region sort highest to lowest revenue [AC5] → Column-axis metric sort persists across save and reopen | Hierarchical-sort checkbox — changed setting persisted across reopen | — | context/design_contracts_BCIN-8337.md (CT18, CT19) | non-applicable recovery — hierarchical group-total sort has no partial-failure state to recover |
| Feature gating keeps the enhancement scoped to Library Report 26.08+ | Column-axis metric sort options are offered in Library Report on 26.08+ → Library Report mirrors the Developer/Workstation column-axis metric sort — Library-Report | No column-axis metric sort options on a pre-26.08 Library Report build | — | context/design_contracts_BCIN-8337.md (CT1, CT3, CT25) | non-applicable recovery — version and surface gating is a static guard with no recoverable failure path |
