**Purpose:** The **Report Filter / View Filter** predicate model — the Based-On picker, the qualification element grid and its failure surface, predicate merging, and the Intelligent-Cube filter model.
**Related:** [../README.md](../README.md), [./README.md](./README.md), [./data-explorer.md](./data-explorer.md), [../filter-panel.md](../filter-panel.md), [../hierarchy-browse.md](../hierarchy-browse.md)

## Report Filter 'Based On' rc_select: options are zero-width until ArrowDown; select via mousemove/mousedown/mouseup on rect, never Enter; add-control is .icon-pnl_add-new

```text
playwright-cli click '.ant-select.mstr-searchable-pulldown-select'; playwright-cli press ArrowDown; mousemove X Y; mousedown; mouseup
```

Evidence: In the report Filter Data dialog, after clicking the add-control header .icon-pnl_add-new (NOT .new-qualification-button which is display:none), the 'Based On' combo is .ant-select.mstr-searchable-pulldown-select. Its options render zero-width (getBoundingClientRect 0x0) until the panel is keyboard-activated. Recipe that worked: click the combo, press 'ArrowDown' (capitalized key name; 'arrowdown' errors as Unknown key), re-read the option rect (now 729,130 324x26), then mousemove+mousedown+mouseup on its center. Never press Enter (closes panel). Selection .ant-select-selection-item then read 'Customer'.

## An Intelligent Cube report's filter model is 'Cube Filter' + 'View Filter' (NO Report Filter). The normal-report 'add element to Report Filter' maps to View Filter 'Based On'<attr> -> Elements ag-grid -> tick -> Done; the committed chip lands in View Filter > Filter Data.

```text
FILTER tab index1 (funnel); sub-tabs .mstrd-MenuItem 'Cube Filter'/'View Filter'; add=.new-qualification-button; center combo=input[aria-label*='Based On'].closest('.ant-select'); element grid=.ag-center-cols-container .ag-row + .ag-selection-checkbox; commit=button text 'Done'; chip in .filter-qualification-container
```

Evidence: On cubeReport, the FILTER funnel tab (2nd .ant-tabs-tab, the one with a funnel iconChild) exposes TWO sub-tabs: 'Cube Filter' and 'View Filter' (mstrd-MenuItem 'Cube Filter' / 'View Filter'). There is NO 'Report Filter' section anywhere (hasReportFilter=false). Added an element predicate via View Filter: View Filter sub-tab -> '+' (.new-qualification-button) -> the center 'Based On' combo (input[aria-label*='Based On'] -> .ant-select, tag it then click) -> ArrowDown -> mousemove/mousedown/mouseup on the on-screen option (e.g. 'Address 1' at x=725). Qualify On auto = 'Elements', an ag-grid with 27 real element rows rendered (rowId='h<elementName>', .ag-selection-checkbox per row). Ticked the first row's .ag-selection-checkbox (aria-selected->true, Done enabled), clicked Done -> chip 'Address 1 / 1 Ralph Hamlin Lane x' landed in Filter Data under the View Filter tab.

## Adding a second element on an attribute that already has a Report Filter predicate MERGES into the existing single predicate (element count grows) rather than creating a duplicate same-attribute card.

```text
verify merge: const rf=document.querySelector('.report-filter-container'); rf.querySelectorAll('.mstrd-Capsules').length /* stays 1 per attribute */; overflow badge .mstrd-Capsule-more text '+N' tracks (visibleCapsules + N) total elements
```

Evidence: On template-test report (relational, Data Retrieval Paused) the Report Filter already held a Customer predicate of 3 elements (capsule 'Felip:2932:Abstender +2'). Expanded Data Explorer Customer attribute, right-clicked a NEW element 'Erwin:4326:Abutouk' (not among the 3) -> 'Add to Report Filter'. The .report-filter-container .mstrd-Capsules group count stayed EXACTLY 1 and the capsule overflow badge incremented '+2'->'+3' (3->4 elements). No second 'Customer' qualification card was created; the source tree node gained ant-tree-node-selected.

## Report Filter qualification element grid loads via GET /api/attributes/<id>/elements, distinct from the Data Explorer tree's POST /api/hierarchies/<id>/dataExplorer; to force the FILTER-tab '+ Based On' element grid to fail you must route **/api/attributes/**/elements*, not the dataExplorer endpoint.

```text
playwright-cli route "**/api/attributes/**/elements*" --status 500   # forces the Report Filter qualification Elements grid to fail
```

Evidence: On the report editor FILTER funnel tab, opening a new Report Filter qualification ('+') and selecting a 'Based On' attribute (Customer Region) fired GET /api/attributes/<attrId>/elements?instanceId=<id>&limit=1000&includeFormValues=true => 200, NOT POST /api/hierarchies/<hierId>/dataExplorer. Routing only **/api/hierarchies/**/dataExplorer to 500 did NOT affect this fetch (it returned 200 and the grid populated). Re-routing **/api/attributes/**/elements* to 500 DID force the element grid to fail.

## Report Filter element-grid 500 surfaces as inline "No elements found for attribute '<X>'." + ag-grid 'No Data' overlay + DISABLED Done (no toast/modal). Recovery requires Cancel + reopen a fresh qualification (re-selecting the same Based-On value is cached and does NOT retry).

```text
// fail: route attributes/**/elements 500 -> select Based On -> 'No elements found...' + Done disabled. retry: unroute; click Cancel; reopen '+'; reselect Based On -> 200; tick element -> Done enables -> commit.
```

Evidence: With **/api/attributes/**/elements* routed to 500, selecting 'Based On' Customer Region in the Report Filter '+' qualification panel made the ag-grid render an inline empty/error state: visible text "No elements found for attribute 'Customer Region'.", ag-grid overlay 'No Data', 0 element rows, and the 'Done' button DISABLED (cannot commit). After playwright-cli unroute, re-selecting the SAME Based-On value did NOT re-fire the fetch (cached) and stayed errored; the working retry was: click 'Cancel' to discard the panel, then re-open '+' -> Based On Customer Region fresh, which re-fired GET .../elements => 200, populated 11 rows, enabled Done after ticking an element, and committed the 'Customer Region = Northeast' qualification.

## Right-clicking an attribute node (no element selected) -> 'Add to Report Filter' creates a VALID element-qualification predicate scaffold (Based On=<attribute>, Qualify On=Elements, In list/Not in list) and auto-opens the element picker; never an empty-predicate error.

```text
playwright-cli click '.ant-tree-title:has-text("Customer Region")' right ; playwright-cli click '.ant-dropdown.object-browser-ctx_menu .ant-dropdown-menu-item:has-text("Add to Report Filter")'  // verify: FILTER tab Report Filter ends with a 'Customer Region' card; picker shows Based On=Customer Region, Qualify On=Elements, '1-11 elements' grid, no [id^=mojoAlert]
```

Evidence: On NoMergeReport (relational, Data Retrieval Paused) report editor, Data Explorer in tree mode scoped to the Customers hierarchy. Right-clicked the 'Customer Region' attribute node with NO element pre-selected/expanded; context menu '.ant-dropdown.object-browser-ctx_menu' offered Add to Report Objects/Rows/Columns/Page-by/Report Filter. Clicked 'Add to Report Filter'.
## Report Filter qualification element grid for a large attribute paginates via a Prev/Next PAGED control (1000 elements/page, offset-based), NOT infinite fetch-on-scroll append

```text
button.grid-pagination-btn[aria-label='Next page'] ; .grid-pagination-info (page num) ; footer 'N-M elements' ; GET /api/attributes/<id>/elements?offset=<1001|2001>&limit=1000&includeFormValues=true
```

Evidence: Report editor FILTER tab > Report Filter > '+' qualification > Based On=Customer (Schema Objects, ~10000 elements), Qualify On=Elements. First render fired GET /api/attributes/<id>/elements?instanceId=<id>&limit=1000&includeFormValues=true (200) loading exactly 1000 rows (ag-grid scrollHeight 30000px, row-index 0-999). Scrolling the ag-body-viewport to the very bottom (scrollTop 29445=max, row-index 999 visible) fired NO further /elements request and appended NO rows. The next batch loads ONLY by clicking the footer 'Next page' button (button.grid-pagination-btn aria-label='Next page'); footer reads '1-1000 elements' / '1001-2000 elements' with a .grid-pagination-info page number and Prev/Next arrows. Page 2 fired ?offset=1001&limit=1000, page 3 fired ?offset=2001&limit=1000; each REPLACED grid content (model stayed 1000 rows, first row changed Alen Aaby->Lelia Cohen->Sheri Farley, no duplicates).
