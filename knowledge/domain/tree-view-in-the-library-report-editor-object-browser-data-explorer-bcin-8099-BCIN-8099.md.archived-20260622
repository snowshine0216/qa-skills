---
title: Tree View in the Library Report Editor Object Browser (Data Explorer) — BCIN-8099
type: domain
tags: [report, library, bi-web, view-filter, report-filter, authoring, navigation, selector, regression, i18n, accessibility, performance]
source: qa-plan-orchestrator/BCIN-8099
source_files: []
created_at: 2026-06-17T08:53:52.949Z
updated_at: 2026-06-17T08:53:52.949Z
status: draft
---


BCIN-8099 (26.07) adds a **true hierarchical tree view** to the Library Report Editor object browser (the Data Explorer), the explicit limitation left open by BCIN-7624's 26.06 flat single-click-drill data explorer. The tree exposes a caret-expand chain `Data Explorer → hierarchy → attribute → element → child attribute → …` and lets users single/multi-select elements and add them to the Report Filter via right-click context menu or drag-and-drop, merging into an existing same-attribute predicate. It is parity with the legacy Strategy Web (BI Web) report-editor object-browser tree. The reference behavior was confirmed live in BI Web, and the target UX was captured from the Figma "Data Explorer" spec.

## Key Facts

- **Tree/list display-format toggle.** The ALL OBJECTS panel header carries a toggle that switches the object browser between a flat **list** view (shows an "N Objects" count line) and a **tree** view (caret-expand, no count). In legacy BI Web this is the `changeFormat` icon (`mstrIcon-btnChangeDisplayFormatTree` ⇄ `List`, event `evt=83005`), beside the Up-One-Level (`upFolder`) button.
- **Data Explorer is the tree entry point.** Clicking the Data Explorer node fires an **async fetch with an inline loading spinner**, then renders the user hierarchies (Tutorial: Customer / Geography / Products / Time) as child tree nodes.
- **Drill chain (caret-expand, inline).** `hierarchy → attribute → element → child attribute → …` — each node expands in place via its caret (e.g. `Products → Category → Books (element) → Subcategory (child attribute)`). This replaces the 26.06 single-click view-replace navigation.
- **Object path / breadcrumb** is displayed in the object browser to orient the user within the hierarchy.
- **Incremental fetch on scroll** — element batches (>100) load lazily within each expanded node; multi-select state must survive incremental fetch within AND across multiple simultaneously-expanded nodes.
- **Element search** at each browse level with live/server-side results, clear-to-restore, and cascading-filter preservation.
- **Add-to-filter, two paths** — right-click → "Add to Filter" context menu, OR drag-and-drop onto the Report Filter; single or multi-select (Ctrl/Shift-click). Same-attribute additions **merge into the existing predicate** instead of creating a new filter.
- **MDX boundary (required negative test).** The tree view, the display-format toggle, and the Data Explorer node must **NOT appear in the MDX-cube report editor** — its left panel exposes only `Report Objects: MDX Cube / Notes / Related Reports` (no All Objects tab, no `changeFormat`), and the filter header reads **"Intelligent Cube Filter"**. Confirmed live: `document.getElementById('changeFormat') === null` for MDX reports.
- **Drop-target restriction.** The Report Filter is the only valid drop target; drag-to-grid/canvas, page-by, and view-filter remain out of scope unless BCIN-8099 widens them (confirm against AC).
- **Editor opens data-retrieval-paused** — grid / page-by show "Add … attributes and/or … metrics" placeholders.
- **Regression-watch defects from BCIN-7624 (re-run against the tree):** BCIN-8241 (multi-select selection lost after incremental-fetch scroll — highest risk given multiple expanded nodes), BCIN-8235 (context-menu add-to-filter empty-element-list predicate error — fixed), BCIN-8247 (DateTime element → "Incorrect Date/Time value" on add-to-filter).
- **Guards / stop conditions:** System-Hierarchy browse guard (no attribute-tree behavior), non-hierarchy-path attribute click guard, and leaf-node / locked-attribute drill stops.
- **i18n:** localized browse labels (no-attributes / no-elements messages) and non-ASCII element values must render correctly and round-trip into Report Filter labels.

## Related

- [[import-prompt-progress]] — fused predecessor article carrying the BCIN-7624 "browse attribute elements inside a user hierarchy" contract this feature extends
- [[report-editor-selectors]]
- [[xf_error_dialog_dismiss_must_clear_inflight_loading_state]] — XF pattern APPLIED (async load dialog dismiss clears the spinner)
- [[xf_shared_filter_selection_handlers_must_be_regressed_on_legacy_surfaces]] — XF pattern APPLIED (shared filter-selection handlers regressed on legacy surfaces)
- [[session-timeout-handling]]
- [[language-preference-requires-relogin]]

## Evidence

- **BCIN-8099** — Feature (Highest, In Progress, target 26.07): tree view in the report object browser. SPLIT FROM BCIN-7624. QA owner Xue Yin. Customer driver: ResMed (Cognos→Library migration).
- **BCIN-7624** — predecessor (Done, 26.06): flat data explorer + drag/right-click add-to-filter; the documented limitation (no tree) is what BCIN-8099 closes.
- **Figma** — Data Explorer spec, page "BCIN-8099 Support tree view in the report object browser" (node 105-5483, UX in Refinement): tree/list toggle, Data Explorer loading spinner, caret-expand drill, object-path display.
- **Live BI Web parity capture** (tec-l-1183620, Tutorial): `changeFormat` tree toggle + full `Geography → Country → USA → child attrs` drill; MDX-cube report editor shows no All Objects / no tree.
- **Regression defects:** BCIN-8241, BCIN-8235, BCIN-8247 (all closed on BCIN-7624's data-explorer surface; re-run against the tree).
- QA plan: 13 canonical sections, ~58 scenarios, 8 derived ACs traced, XF audit 2 applied / 13 skipped, all 17 shipment checkpoints pass.

## Usage

- input_tokens: 0
- output_tokens: 0
- cache_read_tokens: 0
- cache_creation_tokens: 0