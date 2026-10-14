---
title: "Testing report derived elements in Library (BCIN-152)"
type: operational
tags: [report, library, consumption, authoring, export, save, view-filter, regression, test, bi-web, workstation]
source: manual/BCIN-152-testing
source_files: []
status: reviewed
created_at: "2026-10-09T02:30:00Z"
updated_at: "2026-10-12T07:00:38.306Z"
---

# Testing report derived elements in Library (BCIN-152)

Test BCIN-152 as two Library paths against the Web derived-element object described in [[report-derived-elements-bcin-152]]. The grid path is consumption and must not persist. The Report Objects path is authoring and must persist. Dashboard element groups, derived attributes, and derived metrics are different objects and are the wrong oracle. UX is still In Design, so assert data and persistence, and wait for the UX spec before locking screen selectors.

## Key Facts

- Build the oracle on the same report in Web. The current In-Memory guide allows a standard report and an Intelligent Cube report. One Report Designer page limits creation to Intelligent Cube reports and document grids. Record which report types the build actually allows. Use Grid view or Grid and Graph view. Graph view has no quick-group, quick-calculation, or quick-sort entry. Web Design view cannot open the editor.
- Authoring case: create from the Report Objects panel, save the report, reopen it, and confirm the group, its metric values, All Other, and subtotals are still there. Export and mobile must show that saved definition.
- Consumption case: create from the grid, confirm the current result shows the group, refresh or re-execute, and confirm the report returns to its original elements. Do not use Save As to keep it. Mobile is not expected to show this unsaved group. Export must be supported for a saved authoring definition. For a grid-only group, record whether the file contains the on-screen group or the reverted report. The feature does not say that an export which re-executes must keep the unsaved group.
- Cover all four kinds: Group (element list), Filter (In list, Not in list, and a form qualification such as DESC contains "abc"), Calculation (including a calculation over other groups), and All Other. The form filter is the capability dashboard NDEs do not have.
- Overlap case: put one element in two filter groups. Assert each row's metric and the subtotal. The exclude-from-subtotal option is the Web control that prevents double-counting.
- All Other case: after the first group, leftovers appear as individual rows. Removing All Other requires removing every group on that attribute. Consolidating All Other is a separate display option.
- Ratio-metric case: with default evaluation order, Profit/Revenue on a grouped row is the combination of the already-computed ratios and reads too high. The corrected Web result appears only after the derived metric has an evaluation-order number higher than the derived element. Setting only the derived element to 1, and leaving the metric at Default, still evaluates the metric first.
- View-filter case: the view filter cannot target the derived element. Filtering to a subset of its members leaves the group row in place and reduces its metric to the members that remain.
- Page-by case: groups become page-by choices. Creating or editing while the attribute is in page-by is unavailable. Move the attribute to the grid, edit, then move it back.
- Drill case: drilling the group limits the next report to the member elements. East Coast to Call Center returns only those regions' call centers.
- Threshold case: a metric condition formats the grouped value. An attribute-element condition does not, because that element is no longer a row.
- Quick-calculation limits: Subtract and Divide only for exactly two elements. Greatest and Least are per metric, so a multi-metric row can mix values from different source elements. The new calculation row appears above the still-visible source elements until the editor hides them.
- The custom-sort menu item is absent once any derived element exists on that attribute. Confirm with PM before treating BCIN-3528 custom sort as acceptance scope. It is a child story and is absent from the feature's business-requirement bullets.
- Privilege case: in Web, a user without Web Define Derived Elements must not get the create or edit entry. The Library mapping for that privilege is not documented. A missing Library menu is not, by itself, a privilege failure until that mapping is verified on the build.
- Existing-object case: open a report that already has a Web-authored derived element and confirm Library displays it. This is in scope before the create UI, because Modeling Service CRUD already exists.
- Workstation case: support has said Workstation can create a derived element and use it on a report. Do not treat that editor as the Library UI oracle. BCGM-9605 is an open High defect under BCIN-152: a derived element saved from BI Web fails to open in the webstation derived-element editor with error 8004c738 (LeanConsolidationElementProxy cannot be cast to LeanConcreteElementProxy).
- BCIN-9087 was a dashboard Create Groups save failure and is Done. That is the NDE surface. A pass there does not cover Library reports.
- Display a Web-authored derived element, then try to edit it, separately from creating a new one. Edit a private copy. A stand-alone object changes every report that uses it, it is edited on the object itself, and it cannot be deleted while any report still references it.
- Prompt interaction and security-filter interaction were not found in the product-help pages used for this article. Add those cases only after a source is found.
- Confluence design search failed when this article was written. Do not invent Library menu labels. BCIN-505's customer wording for the grid path is right-click an attribute element and Create Group. BCIN-9355's customer wording for the editor path is right-click the attribute.

## Related

- [[report-derived-elements-bcin-152]] — object model, Web creation steps, and interactions
- [[report-editor-selectors]] — existing Library report-editor locators; derived-element menus are not in that list yet
- [[xf_row_partition_layout_matrix_for_special_object_shapes]] — layout checks when the grid already contains derived elements

## Evidence

- BCIN-152 business requirements: authoring save from report objects, consumption display with revert on re-execution, export, and mobile display of a saved definition.
- BCIN-502, BCIN-505, BCIN-9239, BCIN-9355: missing Library entry points, with dashboards and Web already able to group.
- BCGM-9605: a derived element saved from BI Web cannot be opened in the webstation derived-element editor.
- In-Memory Analytics Guide, chapter 5: subtotals, view filters, evaluation order, page-by, thresholds, drilling, and quick-group limits.
