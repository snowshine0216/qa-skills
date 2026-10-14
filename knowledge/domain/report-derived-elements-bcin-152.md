---
title: "Report derived elements (BCIN-152)"
type: domain
tags: [report, library, bi-web, dashboard, authoring, consumption, workstation]
source: manual/BCIN-152
source_files: []
status: reviewed
created_at: "2026-10-09T02:30:00Z"
updated_at: "2026-10-12T07:00:38.306Z"
---

# Report derived elements (BCIN-152)

A report derived element groups one attribute's elements on a grid report. Web and Developer call this a derived element. Library dashboards already have a different object, an element group (also called an NDE, or new derived element). BCIN-152 is the Library report parity feature for the Web/Developer object. The current In-Memory Analytics Guide says these groups are evaluated on the report dataset and do not regenerate SQL, and it allows them on standard reports and Intelligent Cube reports. The BCIN-152 feature note calls the same legacy object SQL-based, to distinguish it from dashboard NDEs. One Report Designer page instead limits creation to Intelligent Cube reports and document grids. Those sources disagree. Compare the Library result with the same report in Web, and record which engine path the build actually uses.

## Key Facts

- One derived-element object belongs to one attribute and holds several groups. The first group automatically creates an All Other bucket for every element that was not placed in a group. All Other is removed only when every group on that attribute is removed. All Other shows leftover elements one by one unless it is consolidated. A normal group shows one consolidated row.
- Group membership is an explicit element list, and the metric sums those members. A Group contains only attribute elements.
- Filter membership is In list, Not in list, or a form qualification such as DESC Begins with "South" or DESC contains "abc". The metric sums whatever currently matches. The same element can belong to more than one filter group.
- Calculation membership is operators and functions over attribute elements or other groups: Sum, Average, Greatest, Least, Subtract, Divide, or a mixed expression such as (A + B) / Sum(All). A Calculation is the kind that can combine other groups.
- Quick creation from the grid is a subset of the editor. Ctrl-select elements of the same attribute, right-click, then Group or Create Calculation. Subtract and Divide appear only for exactly two selected elements. A quick group cannot be built from an existing derived element. A quick calculation lands at the top and leaves the source elements visible until the editor hides them.
- The full editor opens by right-clicking the attribute header and choosing Derived Elements, then New, then Group, Filter, or Calculation. OK saves the collection onto that report. Save Groups writes a stand-alone object.
- A stand-alone derived element is tied to the attribute it was built on, stores the whole collection, and is edited only by opening that object. Every report that uses it changes together. It cannot be deleted while a report still uses it.
- Web can create these on a standard report and on an Intelligent Cube report, in Grid view or Grid and Graph view. Graph view has no quick-group, quick-calculation, or quick-sort entry. Web Design view cannot open the editor. Developer can open the editor for cube reports, including Design view.
- The privilege is Web Define Derived Elements (Developer: Define Derived Elements), part of OLAP Services. Using an OLAP Services feature turns a standard report into an OLAP report in Developer.
- Custom sort is also a derived element. Right-click the attribute, Sort, then Custom (Developer: List (custom)). The editor opens with every element selected so the order can be rearranged. The menu item is absent once any derived element already exists on that attribute. BCIN-3528 asks for this in Library and is a child of BCIN-152, while the feature's business-requirement bullets do not list custom sort.
- Dashboard element groups (NDE) support list and calculation. They do not support a form-qualification filter, so those groups stay mutually exclusive. Derived attributes and derived metrics are separate objects. BI Web's report editor already shows Derived Elements on an attribute; Library reports do not yet.
- Support has said Workstation can create a derived element and use it on a report. Library cannot. Modeling Service already exposes report derived-element CRUD, so a Web-authored derived element should display in Library before the create UI exists. Opening a BI Web derived element in the webstation editor is a separate open defect, BCGM-9605.
- Page-by on an attribute exposes that attribute's groups as page choices, together with leftover elements. Create and edit require the attribute on the grid. Move it back to page-by after the edit.
- Drill on a group restricts the next report to the elements that define the group. East Coast drilled to Call Center returns call centers in Northeast, Mid-Atlantic, and Southeast.
- A metric threshold applies to the grouped value. An attribute-element threshold does not, because that element is no longer a row.
- Derived metrics evaluate before derived elements by default. Profit/Revenue on a grouped row is then the combination of the already-computed ratios and reads too high. Web fixes this under Data, Report Data Options, Calculations, Evaluation Order. Give the derived element a lower number than the derived metric. An order of Default still runs before an explicit 1.
- A view filter cannot select a derived element. A view filter on the member elements still cuts the group's metric. A Music+Movies group, after a view filter of Movies and Electronics, stays on the grid with only the Movies contribution.
- Each group's subtotal behavior is one of: use this element, use its individual items, or exclude it. Exclude is how Web avoids double-counting when one element sits in more than one group.
- Greatest and Least are per metric. On a report with Revenue and Profit, Greatest of Books and Electronics can show Electronics' revenue and Books' profit on the same row. Subtract and Divide use visual position: the higher row is the first operand.

## How Web creates them

1. Confirm the user has Web Define Derived Elements.
2. Run the report in Grid view or Grid and Graph view.
3. For a quick group or calculation, select elements of one attribute and use the element context menu.
4. For a filter, a mixed calculation, subtotal behavior, display behavior, or All Other, right-click the attribute header, open Derived Elements, and use New.
5. OK keeps the collection on the report. Save Groups publishes a stand-alone object for reuse.

## Library decisions already written on BCIN-152

- Report Objects panel: authoring mode, and the definition is saved with the report.
- Grid: consumption mode. Show the group on the current result, do not save the object, and the next execution returns the original report. The feature rejects Save As as the way to keep that group.
- Export must be supported. The feature states that requirement and does not say whether a consumption-mode group is included when export re-executes the report. A saved authoring definition must appear in the export. For a grid-only group, record whether the file contains the on-screen group or the reverted report.
- Mobile shows them when they were created from Report Objects and the definition was saved. A grid-only group is not expected to survive onto mobile.
- UX status on BCIN-152 is In Design. There is no Library screen spec in the feature yet. Do not invent selectors.

## Related

- [[testing-report-derived-elements-bcin-152]] — Library test oracles, persistence split, and known defects
- [[xf_row_partition_layout_matrix_for_special_object_shapes]] — grids that already contain derived elements are a special row shape

## Evidence

- BCIN-152: Web parity for creating derived elements from the report grid and from the report objects view. Feature note distinguishes legacy report derived elements from dashboard NDEs and records the authoring-save versus consumption-revert split.
- BCIN-502, BCIN-503, BCIN-504, BCIN-505, BCIN-9239, BCIN-9355: customer requests for the grid element menu and the report-editor attribute menu. BCIN-505's repro is run the report, right-click an attribute element, and find Create Group missing.
- BCIN-3528: custom sort in Web is implemented as a derived element.
- In-Memory Analytics Guide, chapter 5 (current product help): types, quick groups, the Derived Elements Editor, stand-alone objects, view filters, derived metrics, page-by, thresholds, drilling, and subtotals.
- Modeling Service comment on BCIN-152: report derived-element and derived-element-element CRUD already exists.
