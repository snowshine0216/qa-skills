Advanced sorting for reports and modern grids

| Field | Value |
|---|---|
| Feature ID | BCIN-8337 |
| Target Release | 26.08 |
| Evidence Cutoff | 2026-07-23T04:00:00.000Z |

## Pre-Requisites

### Test Reports

- `RPT_ADV_SORT_AXIS_MATRIX` — modern grid report with Quarter and Region on rows, Employee on columns, Revenue and Margin metrics, configurable group totals, and deterministic values.
- `RPT_ADV_SORT_CRITERIA_MATRIX` — modern grid report variants with no metric, one row metric, multiple row metrics, an attribute above a metric, and a metric between two attributes.
- `RPT_ADV_SORT_CLASSIC_BASELINE` — normal classic grid using the same dataset as the modern-grid fixtures.
- `DSH_ADV_SORT_OUTLINE_MOBILE` — outline report embedded in a dashboard and available to an Android test client.

### Test Users

- `USR_SORT_AUTHOR` — author with edit and execute rights for all declared fixtures.

- Core Functional Flows
    - Eligibility and presentation
        * <P1> Normal classic grid keeps the legacy advanced-sort behavior
            - Applies to: Library-Report/authoring
            - As `USR_SORT_AUTHOR`, open `RPT_ADV_SORT_CLASSIC_BASELINE` as a normal grid, confirm the classic grid baseline, and launch the Advanced Sorting sort editor.
                - Oracle: The enhanced criteria and hierarchical controls are not offered, the grid stays legacy with no new options, and the enhancement should not apply.
        * <P1> Advanced-sort dialog renders a stable visual layout
            - Applies to: Library-Report/authoring; Library-Dashboard-ModernGridViz/authoring
            - Open the advanced sorting dialog for `RPT_ADV_SORT_AXIS_MATRIX` at 100% zoom and inspect labels, selectors, spacing, alignment, focus order, and disabled styling.
                - Oracle: The sort dialog renders cleanly with correct appearance and no visual glitch; its visual layout has no overlap or clipping and aligned controls have equal spacing.
        * <P0> Metric-on-rows and no-metric boundary updates the advanced-sort dialog
            - Applies to: Library-Report/authoring
            - In `RPT_ADV_SORT_CRITERIA_MATRIX`, place a row-axis metric in rows, open the advanced sort dialog and sort editor, record the two-level Sort By and Criteria selectors, then create a metric-free grid with no metric and reopen it.
            - Iterates: metric-data-type-rows = Integer; Float
                - Oracle: With the row metric the enhanced dialog reflects an updated layout and a new two-level selector appears; with no metrics at all the metric criteria are absent and no stale selection remains.
        * <P1> Android outline report keeps advanced-sort controls legible
            - Applies to: Android-Dashboard/consumption
            - On an Android device in the Android app, open `DSH_ADV_SORT_OUTLINE_MOBILE`, enter outline mode, and display the advanced-sort state and resulting outline report.
                - Oracle: Text and controls render at the proper size and remain legible without tiny scaling, clipping, or tap-target overlap.
    - Hierarchical state and subtotal boundaries
        * <P0> Outline mode rejects disabling an active hierarchical metric sort
            - Applies to: Library-Report/authoring; Library-Report/consumption
            - In outline view on the outline report `RPT_ADV_SORT_AXIS_MATRIX`, enable Sort metrics hierarchically for group-total sort, apply it, reopen Advanced Sort, then uncheck, toggle off, and deselect the hierarchical option.
                - Oracle: The checkbox comes back checked and remains checked; the report keeps sorting hierarchically and still sorts by group totals, so displayed order and configured state agree.
        * <P0> Hidden subtotals remove subtotal choices from Advanced Sort
            - Applies to: Library-Report/authoring
            - With subtotals hidden and turned off in `RPT_ADV_SORT_AXIS_MATRIX`, reopen the Advanced Sort sort dialog and inspect both axis criteria lists without visible subtotals.
                - Oracle: Subtotal choices absent: no subtotal option is shown for a hidden subtotal, and every remaining criterion corresponds to a visible level.
        * <P0> Dashboard hierarchy falls back to flat sort when subtotal is None
            - Applies to: Library-Dashboard-ModernGridViz/authoring; Library-Dashboard-ModernGridViz/consumption
            - In the dashboard editor for `RPT_ADV_SORT_AXIS_MATRIX` during dashboard authoring, choose subtotal disabled and set subtotal to None (no subtotal selected), request hierarchical group-total ordering, apply, and consume the grid.
                - Oracle: The result reverts to a deterministic flat sort and flat ordering, the hierarchy control reflects the fallback, and no stale grouped order is displayed.
        * <P0> Column hierarchical sort with no subtotal applies without an error
            - Applies to: Library-Report/authoring; Library-Report/consumption
            - Set the column-axis subtotal to None—subtotal set to None and subtotals disabled—in `RPT_ADV_SORT_AXIS_MATRIX`, choose hierarchical group-total sort on the column axis, apply, and execute the report.
                - Oracle: The sort applies cleanly without an error or error message, and the resulting column order matches the visible configuration.
        * <P0> Row and column hierarchical options retain independent state
            - Applies to: Library-Report/authoring
            - On `RPT_ADV_SORT_AXIS_MATRIX`, enable hierarchical sort with the hierarchical checkbox for the row axis and disable it for the column axis, apply, reopen the editor, then reverse only the column setting.
                - Oracle: Row axis and column axis state are maintained separately and independently; each axis keeps its own state without leaking to the other.
    - Criteria membership and persistence
        * <P0> Developer preserves hierarchical configuration across row then column sort
            - Applies to: Developer-Report/authoring; Developer-Report/consumption
            - In the Developer desktop client, apply the row sort first to `RPT_ADV_SORT_AXIS_MATRIX`, then confirm column sort applied, save, close, reopen, and execute.
                - Oracle: The setting carries over and persists between row sort and column sort; the same sort is kept across Developer and Library consumption.
        * <P0> Row-axis Sort By lists the metric placed in rows
            - Applies to: Library-Report/authoring
            - Place the Revenue metric in rows in `RPT_ADV_SORT_CRITERIA_MATRIX`, open Advanced Sort, and expand the Sort By list for rows and its rows Sort By dropdown.
                - Oracle: The metric appears exactly once and is metric selectable, metrics are shown as row-axis targets, and no metric from the other axis is offered.
        * <P0> Column metric sort exposes only valid criteria when a metric is in rows
            - Applies to: Library-Report/authoring
            - With a row-axis metric in rows in `RPT_ADV_SORT_CRITERIA_MATRIX`, choose Sort by a metric in columns using column Sort By and inspect the Criteria list.
            - Iterates: metric-data-type-columns = DateTime; Integer
                - Oracle: The Criteria list contains exactly the valid column-axis entries and only the expected choices, with no extra or unexpected option.
        * <P0> Attribute above a row metric does not leak element entries into column Sort By
            - Applies to: Library-Report/authoring
            - With an attribute and metric in rows—attribute plus metric on rows—in `RPT_ADV_SORT_CRITERIA_MATRIX`, make the attribute first and the attribute placed before the metric, open Advanced Sort, and inspect the columns Sort By dropdown and column sort options.
                - Oracle: No element values leak into Sort By, attribute elements and element entries are not listed there, and only valid column sort targets appear.
        * <P0> Metric between two attributes has an exact criteria set
            - Applies to: Library-Report/authoring
            - Arrange Quarter, Revenue, and Region as a metric sandwiched between attributes in `RPT_ADV_SORT_CRITERIA_MATRIX`, then inspect the Criteria list for each axis.
                - Oracle: Each Criteria list contains exactly the valid elements for its selected Sort By target, with no extra elements, unexpected elements, or spurious criteria.
        * <P0> Multiple row metrics do not create phantom criteria
            - Applies to: Library-Report/authoring
            - Put more than one metric in rows—Revenue and Margin, 2 metrics in rows—in `RPT_ADV_SORT_CRITERIA_MATRIX`, select each metric in Sort By in turn, and inspect the Criteria list.
                - Oracle: Criteria changes to the selected metric's valid element set and contains no extra elements, unexpected entries, or phantom entries from the other metric.

- EndToEnd
    - Advanced-sort journeys
        * <P0> [happy-path] Configure hierarchical group-total ordering and consume the result
            - Applies to: Library-Report/authoring; Library-Report/consumption
            - Open `RPT_ADV_SORT_AXIS_MATRIX`, set Quarter then Region then Employee ordering by Revenue, enable hierarchical sort, apply, save, and execute.
                - Oracle: Quarter, Region, and Employee appear in the configured hierarchy and each level is ordered by the visible Revenue group total.
        * <P1> [interruption] Reopen an unapplied criteria edit without corrupting the saved sort
            - Applies to: Library-Report/authoring
            - Change a criterion in `RPT_ADV_SORT_AXIS_MATRIX`, cancel the dialog, navigate away, return, and reopen Advanced Sort.
                - Oracle: The last applied sort remains selected and the canceled criterion neither changes the saved configuration nor the displayed order.
        * <P1> [error-recovery] Correct an invalid hierarchy and apply successfully
            - Applies to: Library-Report/authoring; Library-Report/consumption
            - In `RPT_ADV_SORT_AXIS_MATRIX`, remove a required group total, attempt to apply its hierarchical criterion, acknowledge the visible validation, restore the group total, and apply again.
                - Oracle: The invalid attempt does not change the report; after correction the dialog closes, execution succeeds, and the hierarchy matches the corrected criterion.
