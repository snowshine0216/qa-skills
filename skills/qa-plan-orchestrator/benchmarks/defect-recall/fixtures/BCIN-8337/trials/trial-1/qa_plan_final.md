# QA Plan — Advanced Sorting Enhancements

| Field | Value |
| --- | --- |
| Feature ID | BCIN-8337 |
| Target Release | 26.08 |
| Scope | Advanced sorting in reports and modern-grid dashboards |

## Pre-Requisites

### Test Reports

- `RPT_ASORT_ROWS_01` — report with Region, Quarter, Employee, Revenue, Cost, and Profit on rows; row and column subtotals are configurable.
- `RPT_ASORT_OUTLINE_01` — outline report with Quarter > Region > Employee and Revenue group totals.
- `RPT_ASORT_CLASSIC_01` — classic normal-grid report with the same business data.
- `RPT_ASORT_PERSIST_01` — report editable in Developer and consumable in Library.

### Test Dashboards

- `DB_ASORT_MODERN_01` — dashboard with a modern-grid visualization backed by the same hierarchy and metrics.
- `DB_ASORT_MOBILE_01` — mobile-enabled dashboard containing the outline report visualization.

### Test Users

- `USR_ASORT_AUTHOR` — authoring access to every fixture.
- `USR_ASORT_VIEWER` — consumption-only access.

- Core Functional Flows
    - Enhanced criteria and hierarchical sorting
        * <P1> Attribute-element criteria controls a metric sort on rows
            - Applies to: Library-Report/authoring; Library-Report/consumption
            - Iterates: metric-data-type-rows = Integer; Decimal; Long
            - Risk: High — a metric sort can ignore its selected attribute-element combination.
                - As `USR_ASORT_AUTHOR`, open `RPT_ASORT_ROWS_01`, choose Revenue in the Rows Sort By list, choose Region = East as Criteria, apply, and execute the report.
                    - The executed row order is Revenue-descending within Region = East, while rows outside that criterion retain their prior relative order and the saved criterion reopens unchanged.
        * <P1> Group-total hierarchy orders quarter, region, then employee
            - Applies to: Library-Report/authoring; Library-Report/consumption; Library-Dashboard-ModernGridViz/authoring; Library-Dashboard-ModernGridViz/consumption
            - Risk: High — hierarchical sorting can flatten or use detail values instead of group totals.
                - Open `RPT_ASORT_OUTLINE_01`, enable Sort metrics hierarchically for Revenue, apply, and execute.
                    - Quarters are ordered by quarter Revenue total, Regions are ordered within each Quarter by region total, and Employees are ordered within each Region by detail Revenue; no level escapes its parent.
        * <P1> Metric-on-rows and no-metric boundaries both expose the enhanced editor
            - Applies to: Library-Report/authoring; Library-Dashboard-ModernGridViz/authoring
            - Risk: High — axis composition can select the obsolete sort editor.
                - Open `RPT_ASORT_ROWS_01` with a metric on rows, inspect the advanced sort dialog, remove all metrics to reach a no metric grid, and reopen the advanced sort dialog.
                    - The enhanced dialog updates for each boundary: the row-metric view lists its metric and Criteria controls, and the no-metric view still shows the new dialog without stale metric choices.
        * <P1> Outline toggle changes both state and actual hierarchical behavior
            - Applies to: Library-Report/authoring; Library-Report/consumption
            - Risk: High — visual checkbox state can diverge from execution state.
                - In outline mode on `RPT_ASORT_OUTLINE_01`, uncheck Sort metrics hierarchically, apply, execute, save, and reopen the advanced sort editor.
                    - The grid does not still sort hierarchically, and the option does not become checked again after reopen; the flat result and unchecked state agree.
        * <P1> Dashboard subtotal None intentionally reverts hierarchical sorting to flat
            - Applies to: Library-Dashboard-ModernGridViz/authoring; Library-Dashboard-ModernGridViz/consumption
            - Risk: High — dashboard authoring can retain an impossible group-total mode.
                - In dashboard authoring on `DB_ASORT_MODERN_01`, enable hierarchical Revenue sorting, set subtotal None, apply, and run the grid.
                    - The configuration reverts to flat sort, produces the expected flat Revenue order, and reopens with hierarchical mode disabled.
        * <P1> Developer row-then-column sorting persists into Library
            - Applies to: Developer-Report/authoring; Developer-Report/consumption; Library-Report/consumption
            - Risk: High — serialization order can discard one axis.
                - In Developer, open `RPT_ASORT_PERSIST_01`, sort by row using Region, then sort by column using Quarter, save, and open the report in Library.
                    - Both axis definitions and their result order persists between Developer and Library, with the row sort and then-by-column sort visible in the reopened editor.
        * <P1> Rows Sort By lists every metric placed in rows
            - Applies to: Library-Report/authoring; Library-Dashboard-ModernGridViz/authoring
            - Risk: High — an axis-specific selector can omit valid measures.
                - Open `RPT_ASORT_ROWS_01` with Revenue and Cost as metrics in rows, then open the Rows Sort By list.
                    - Both metrics are shown exactly once, Revenue and Cost are selectable, and attributes or column-only objects are not offered.
        * <P1> Multiple row metrics do not inject extra Criteria entries
            - Applies to: Library-Report/authoring; Library-Dashboard-ModernGridViz/authoring
            - Risk: High — criteria derivation can multiply entries for each metric.
                - Open `RPT_ASORT_ROWS_01` with two metrics in rows, select Revenue, and inspect Criteria.
                    - Criteria contains only the expected attribute-element entries for the selected axis, with no extra elements or duplicate metric-derived entries.
        * <P1> Column hierarchical sort with subtotal None applies without a template error
            - Applies to: Library-Report/authoring; Library-Dashboard-ModernGridViz/authoring
            - Risk: High — a missing group total can be dereferenced during apply.
                - On `RPT_ASORT_ROWS_01`, set the column axis subtotal None, configure hierarchical Revenue sorting for Columns, and apply.
                    - The sort applies without error, no "appropriate template subtotal" failure appears, and the column axis uses the documented flat fallback.
    - Selector membership and state boundaries
        * <P2> Normal grid retains the legacy sort surface
            - Applies to: Library-Dashboard-ClassicGridViz/authoring; Library-Dashboard-ClassicGridViz/consumption
            - Risk: Medium — the enhancement can leak into an excluded renderer.
                - Open the normal grid in `RPT_ASORT_CLASSIC_01` and invoke advanced sort.
                    - The enhanced advanced sort does not apply to the normal grid: no new Criteria or hierarchical controls are offered and existing sorting remains usable.
        * <P2> Advanced sort dialog has stable visual layout
            - Applies to: Library-Report/authoring; Library-Dashboard-ModernGridViz/authoring
            - Risk: Medium — dynamic selectors can overlap or clip.
                - Open the advanced sort dialog for `RPT_ASORT_ROWS_01` at 1280x720 and 1920x1080, then expand every selector.
                    - The visual layout has aligned labels, consistent spacing and styling, no clipped text, and no overlap at either bounded viewport.
        * <P2> Android outline rendering remains legible
            - Applies to: Android-Dashboard/consumption
            - Risk: Medium — desktop dialog sizing can collapse on a handheld viewport.
                - As `USR_ASORT_VIEWER` on Android at 360x800, open the outline report in `DB_ASORT_MOBILE_01` and display its advanced-sort summary.
                    - The outline report renders correctly at the expected display size; labels, hierarchy indicators, and chosen sort are legible rather than tiny.
        * <P2> Hidden subtotals remove subtotal choices from advanced sort
            - Applies to: Library-Report/authoring; Library-Dashboard-ModernGridViz/authoring
            - Risk: Medium — hidden template state can remain selectable.
                - In `RPT_ASORT_OUTLINE_01`, hide subtotal display and open advanced sort for Revenue.
                    - With subtotal hidden, no subtotal option is shown in advanced sort and no hidden subtotal can be saved indirectly.
        * <P2> Columns criteria has no extra option when the metric is in rows
            - Applies to: Library-Report/authoring; Library-Dashboard-ModernGridViz/authoring
            - Risk: Medium — cross-axis state can contaminate selector contents.
                - In `RPT_ASORT_ROWS_01` with a metric in rows, choose Sort By a metric in Columns and open Criteria.
                    - Criteria contains only the expected column-axis choices, with no extra option copied from the row metric.
        * <P2> Attribute above a row metric contributes its elements to Sort By
            - Applies to: Library-Report/authoring; Library-Dashboard-ModernGridViz/authoring
            - Risk: Medium — ordinal comparisons can skip objects before a metric.
                - In `RPT_ASORT_ROWS_01` with both attribute and metric in rows, place Region above the metric and open the Columns Sort By selector.
                    - Sort By lists the Region attribute elements in their fixture order and does not omit the attribute above the metric.
        * <P2> Metric between two attributes yields bounded criteria
            - Applies to: Library-Report/authoring; Library-Dashboard-ModernGridViz/authoring
            - Risk: Medium — interleaved axis objects can broaden the criterion domain.
                - In `RPT_ASORT_ROWS_01`, place the metric between attributes Region and Employee, select Revenue, and open Criteria.
                    - Criteria contains only the expected eligible elements from the active hierarchy, with no extra elements from the ineligible side of the metric.
        * <P2> Rows and Columns keep independent hierarchical state
            - Applies to: Library-Report/authoring; Library-Dashboard-ModernGridViz/authoring
            - Risk: Medium — one shared flag can overwrite both axes.
                - In `RPT_ASORT_ROWS_01`, enable hierarchical sort for Rows, disable it for Columns, apply, and reopen each axis editor.
                    - Rows and Columns retain independent per-axis state: Rows remains enabled, Columns remains disabled, and changing either axis does not alter the other.
    - Recovery and persistence
        * <P2> Cancel and reopen discards unsaved criteria changes
            - Applies to: Library-Report/authoring; Library-Dashboard-ModernGridViz/authoring
            - Risk: Medium — draft selector state can leak into the saved definition.
                - In `RPT_ASORT_ROWS_01`, change Criteria from Region = East to West, cancel, execute, and reopen advanced sort.
                    - Region = East remains saved and executed; West is absent from the reopened definition and result ordering.

- Out of Scope / Assumptions
    - The plan tests the bounded report, modern-grid, classic-grid, Developer, and Android routes named above; unrelated visualizations and data-source performance are outside this replay.
    - Each `Iterates:` declaration executes its first value; trailing values are explicit equivalence claims and do not create extra browser units.
