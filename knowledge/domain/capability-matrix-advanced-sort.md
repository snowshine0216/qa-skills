---
title: Capability Matrix — Advanced Sort (metric sort on the column axis)
type: domain
tags: [capability-matrix, advanced-sort, report, sorting, parity, metric-editor]
source: legacy-capability-research/advanced-sort
source_files: []
created_at: 2026-07-13T00:00:00.000Z
updated_at: 2026-07-13T00:00:00.000Z
status: draft
---

Legacy capability matrix for the Advanced Sort behavior (sorting report rows by a metric,
including a metric on the column axis) as exposed by the Developer / Workstation Report Editor
> Data > Sorting dialog and the classic Web sorting UI. Authored ONLY from legacy sources
(Strategy KB, `www2.strategy.com/producthelp`, Developer docs); never from any golden fixture.
Its capability-matrix section below is machine-liftable by the phase-2.5 spine resolver and is
scoped-trusted for dimension/value ENUMERATION only.

## Capability matrix

```
id: metric-data-type
values: Integer | Long | Float | Double | Big Decimal | Date | DateTime | Time | Text | HTML
axes: rows|columns
source: https://www2.strategy.com/producthelp/Current/MCG-Workstation/en-us/Content/link_attributes.htm and https://www2.strategy.com/producthelp/Current/WebAPIReference/com/microstrategy/webapi/EnumDSSXMLDataType.html verified: 2026-07-13

id: grid-metric-position
values: top | middle | bottom
axes: rows|columns
source: KB220151 https://community.strategy.com/article/KB220151-Advanced-sorting-definition-defined-on-a-specific and https://www2.strategy.com/producthelp/current/reportdesigner/webhelp/lang_1033/content/advanced_sorting__hierarchical_sorting.htm (Sort rows by this column / Sort columns by this row depends on the metric's location in the grid) verified: 2026-07-13

id: grid-attribute-count
values: 1 | 2 | 3
axes: -
source: https://www2.strategy.com/producthelp/Current/AdvancedReportingGuide/WebHelp/Lang_1033/Content/Sorting_data_on_reports.htm (multiple attributes on rows sort by the attribute farthest to the left - the worked example carries three attributes) verified: 2026-07-13

id: grid-metric-count
values: 1 | 2
axes: -
source: https://www2.strategy.com/producthelp/Current/AdvancedReportingGuide/WebHelp/Lang_1033/Content/Sorting_data_on_reports.htm (the worked example sorts a Revenue metric alongside a Rank metric) verified: 2026-07-13

id: object-type
values: derived metric | metric (OP) | derived attribute | custom group | multi-form attribute | consolidation
axes: -
source: KB8453 https://community.strategy.com/article/KB8453-What-is-the-custom-group-sorting-feature-available-in plus https://www2.strategy.com/producthelp/current/MSTRWeb/webhelp/lang_1033/content/Sorting_data.htm (sort by metrics, custom groups, or attribute forms) plus https://www2.strategy.com/producthelp/current/reportdesigner/webhelp/lang_1033/content/sorting_a_document.htm (consolidation sort-order restriction) plus https://www2.strategy.com/producthelp/current/reportdesigner/webhelp/lang_1033/content/changing_the_sort_order_of_rank_shortcut_metrics.htm (derived-metric sort order) plus https://www2.strategy.com/producthelp/current/MSTRWeb/webhelp/lang_1033/content/Introduction_to_Derived_Attributes.htm verified: 2026-07-13

id: hierarchical-variant
values: flat | cross-tab | hierarchical-nested | subtotaled | with-page-by
axes: -
source: https://www2.strategy.com/producthelp/current/reportdesigner/webhelp/lang_1033/content/advanced_sorting.htm (Rows / Column / Page tabs and Total Position Top | Bottom | Left | Right | Inherit | Mixed) plus https://www2.strategy.com/producthelp/current/reportdesigner/webhelp/lang_1033/content/advanced_sorting__hierarchical_sorting.htm plus https://www2.strategy.com/producthelp/current/reportdesigner/webhelp/lang_1033/content/subtotals_dialog_box_display_options_tab.htm verified: 2026-07-13

id: xfunc-mode
values: quick-sort | advanced-multi-key | hierarchical-group-total | rank-shortcut
axes: -
source: https://www2.strategy.com/producthelp/current/reportdesigner/webhelp/lang_1033/content/advanced_sorting.htm (quick sort vs advanced multiple-key sort) plus https://www2.strategy.com/producthelp/current/reportdesigner/webhelp/lang_1033/content/advanced_sorting__hierarchical_sorting.htm (group totals drive hierarchical metric sort) plus https://www2.strategy.com/producthelp/current/reportdesigner/webhelp/lang_1033/content/changing_the_sort_order_of_rank_shortcut_metrics.htm verified: 2026-07-13

id: platform-leg
values: Library-Report | BI-Web-Report | Workstation | Developer | old-Web
axes: -
source: KB236004 https://community.strategy.com/article/KB236004-Advanced-Sorting-displays-in-MicroStrategy-Developer (Developer vs Web display split for Advanced Sorting) plus https://www2.strategy.com/producthelp/current/MSTRWeb/webhelp/lang_1033/content/Sorting_data.htm (classic Web) plus https://www2.strategy.com/producthelp/Current/MCG-Workstation/en-us/Content/link_attributes.htm (Workstation) verified: 2026-07-13
```

## Unconfirmed

- id: xfunc-mode:subtotal-function-selection
  reason: no citable legacy source located during 2026-07-13 research enumerating a selectable
  subtotal function (Total / Average / etc.) for the hierarchical metric sort — legacy help only
  confirms that group totals drive the sort, not that the function is user-selectable.
- id: metric-data-type:Binary
  reason: Binary / VarBin / LongVarBin appear only as SQL column-alias data types
  (Metric_column_aliases producthelp page), never tied to Advanced Sort behavior in any legacy
  source located during 2026-07-13 research.
- id: grid-metric-position:middle
  reason: the discrete top / middle / bottom positions are a test-permutation reading of the
  legacy fact that the sort gesture depends on "the metric's location" in the grid
  (advanced_sorting__hierarchical_sorting.htm); "middle" itself is not enumerated verbatim in
  any located legacy source.

## Sources

- KB236004 — Advanced Sorting displays in Developer but not in Web (attribute element prompt, 9.4.1+) — https://community.strategy.com/article/KB236004-Advanced-Sorting-displays-in-MicroStrategy-Developer (verified 2026-07-13)
- KB8453 — Custom group sorting feature in Developer 9.4.x (Data > Advanced Sorting dialog) — https://community.strategy.com/article/KB8453-What-is-the-custom-group-sorting-feature-available-in (verified 2026-07-13)
- KB220151 — Advanced sorting definition on a specific criteria element applies to other elements (Developer 9.x) — https://community.strategy.com/article/KB220151-Advanced-sorting-definition-defined-on-a-specific (verified 2026-07-13)
- www2.strategy.com/producthelp — Performing an advanced sort (Sorting dialog Rows/Column/Page tabs, Criteria, Order, Total Position) — https://www2.strategy.com/producthelp/current/reportdesigner/webhelp/lang_1033/content/advanced_sorting.htm (verified 2026-07-13)
- www2.strategy.com/producthelp — Advanced sorting: hierarchical sorting — https://www2.strategy.com/producthelp/current/reportdesigner/webhelp/lang_1033/content/advanced_sorting__hierarchical_sorting.htm (verified 2026-07-13)
- www2.strategy.com/producthelp — Sorting Data on Reports (Advanced Reporting Guide; multi-form default sort, worked multi-attribute example) — https://www2.strategy.com/producthelp/Current/AdvancedReportingGuide/WebHelp/Lang_1033/Content/Sorting_data_on_reports.htm (verified 2026-07-13)
- www2.strategy.com/producthelp — How to Sort Report Results (classic Web; metrics, custom groups, attribute forms) — https://www2.strategy.com/producthelp/current/MSTRWeb/webhelp/lang_1033/content/Sorting_data.htm (verified 2026-07-13)
- www2.strategy.com/producthelp — How to Link Attributes (Workstation; data-type compatibility matrix incl. Integer, Long, Float, Double, Big Decimal, Date, Date Time, Time, Text, HTML Tag) — https://www2.strategy.com/producthelp/Current/MCG-Workstation/en-us/Content/link_attributes.htm (verified 2026-07-13)
- Developer docs — EnumDSSXMLDataType (Web API type enum) — https://www2.strategy.com/producthelp/Current/WebAPIReference/com/microstrategy/webapi/EnumDSSXMLDataType.html (verified 2026-07-13)
- www2.strategy.com/producthelp — Sorting a document (consolidation order restriction) — https://www2.strategy.com/producthelp/current/reportdesigner/webhelp/lang_1033/content/sorting_a_document.htm (verified 2026-07-13)
- www2.strategy.com/producthelp — Changing the sort order of rank shortcut metrics — https://www2.strategy.com/producthelp/current/reportdesigner/webhelp/lang_1033/content/changing_the_sort_order_of_rank_shortcut_metrics.htm (verified 2026-07-13)
- www2.strategy.com/producthelp — Subtotals dialog box: Display Options tab (hierarchical metric sorting precedence) — https://www2.strategy.com/producthelp/current/reportdesigner/webhelp/lang_1033/content/subtotals_dialog_box_display_options_tab.htm (verified 2026-07-13)
- www2.strategy.com/producthelp — Derived Attributes: Creating Attributes Based on Existing Objects — https://www2.strategy.com/producthelp/current/MSTRWeb/webhelp/lang_1033/content/Introduction_to_Derived_Attributes.htm (verified 2026-07-13)

## Related

- [[advanced-sort-editor-column-axis-metric-sort-library-report-BCIN-8337]]
