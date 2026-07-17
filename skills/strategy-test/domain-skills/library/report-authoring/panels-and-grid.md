**Purpose:** Report editor **panel layout and grid/template interaction** — dividers and width transfer, the `.vis-dropzone` read, the undo stack, drill, and cell Links.
**Related:** [../README.md](../README.md), [./README.md](./README.md), [../report-editor.md](../report-editor.md), [./save-and-save-as.md](./save-and-save-as.md)

## Reverse-resizing the Objects|Template divider transfers freed width to the Template panel, NOT keeping it at minimum: shrinking the Objects panel expands the Template panel above its min instead of holding it pinned.

```text
.mstr-rc-resizable-panels-divider (React onMouseDown handler; drive via native page.mouse down/stepped-move/up; widths commit on mouseup). Template panel minimum width observed = 280px (Divider2 left clamps Template at 280).
```

Evidence: template-test normal report editor; 3-panel react splitter '.mstr-rc-resizable-panels-container' (Objects=panel0 report-editor-dataset, Template=panel1 view-control/report-filter, Grid=panel2). Measured widths via getBoundingClientRect on mouseup. Precondition [468,280,932] (Objects widened, Template clamped at its 280 minimum). Dragging Divider1 (Objects|Template) left to shrink Objects -> released state [268,480,932]: Objects 468->268 (shrank OK), Template 280->480 (GREW ~200px), Grid 932->932 (unchanged).

## Report-editor panel resizers are .mstr-rc-resizable-panels-divider; drag divider[0] to resize the Objects panel

```text
document.querySelectorAll('.mstr-rc-resizable-panels-divider')[0] // Objects|Template divider, ew-resize; widths read via .mstr-rc-resizable-panels-panel style.width
```

Evidence: In the NoMergeReport relational report editor (26.07), the three-panel layout (Objects | Template/EDITOR | Grid) is built from .mstr-rc-resizable-panels-container with three .mstr-rc-resizable-panels-panel children separated by two .mstr-rc-resizable-panels-divider handles (5px wide, cursor:ew-resize). Divider[0] sits between Objects(245px) and Template(280px); Divider[1] between Template and Grid(1155px). Dragging via mousemove->mousedown->stepwise mousemove->mouseup on divider[0] widened Objects 245->408->800px. Widths are explicit inline style.width px; panels use flex:0 0 auto with no CSS min-width (min enforced in JS).

## Objects panel CAN keep widening after the Template panel reaches its minimum width - growth is absorbed by the Grid panel, not blocked by the Template min (scenario-57 P2 behavior confirmed, no defect)

```text
widths [245,280,1155] -> [408,280,992] -> [800,280,600]; divider[0] pinned at x~789 when Grid at min
```

Evidence: Dragging the Objects|Template divider right in the relational report editor (26.07): Objects 245->408 (Grid 1155->992, Template held 280), then continued drag Objects 408->800 (Grid 992->600, Template still 280). The Template panel stayed pinned at 280px (its minimum) throughout; the Objects panel kept growing by squeezing the Grid panel. Growth stopped only when the Grid hit its own minimum (~600px) - divider stuck at x~789 despite dragging mouse to x~1600. The Objects panel never forced the Template below 280px; it grew an extra ~392px while Template was already at its minimum.

## `.vis-dropzone` resolves to TWO nodes in the Library report editor — a STALE placeholder ('Add attributes and/or metrics.') at nth=0 and the LIVE count chip ('1 Attribute , 1 Metric') at nth=1. `document.querySelector('.vis-dropzone')` therefore returns the placeholder forever and makes a SUCCESSFUL add look like a failure. Read the count chip by matching /Attribute|Metric/ across ALL .vis-dropzone nodes, never querySelector/nth=0.

```text
// WRONG (always reads the stale placeholder): document.querySelector('.vis-dropzone').textContent
// RIGHT:
[...document.querySelectorAll('.vis-dropzone')].map(e => e.textContent.trim())
  .find(t => /\d+\s+(Attribute|Metric)/.test(t))   // => '1 Attribute , 1 Metric'
```

Evidence: Building RPT_OverwriteTarget (blank report, 26.07, tec-l-1183620) — right-click 'Attribute, Region.' -> 'Add to Rows' with the correctly-scoped `.ant-dropdown:not(.ant-dropdown-hidden)` selector. The documented verification `document.querySelector('.vis-dropzone').textContent` returned 'Add  attributes and/or  metrics. ' — i.e. UNCHANGED — implying the add had failed. It had NOT failed. A probe of ALL matches returned exactly two nodes, both offsetHeight=28: [0] {t:'Add  attributes and/or  metrics.'} (placeholder) and [1] {t:'1 Attribute'} (live chip). After adding 'Metric, Units Sold.' to Columns, node[1] advanced to '1 Attribute , 1 Metric' while node[0] stayed frozen on the placeholder text. REPORT OBJECTS independently confirmed both objects landed (['Region','Units Sold']), and the report ran to 8 rows of real data.

## Only editor-panel chip removals ('.object-card-item-unit .icon-clear.clear-icon') register in the report editor undo stack - object-browser adds (React prop OR real dblclick) and Report-Objects right-click 'Remove from Report' all land their edit WITHOUT enabling Undo. To create provable undo history, use the chip clear icon.

```text
playwright-cli click '.object-card-item-unit:has-text("Customer Region") .icon-clear.clear-icon'   # only reliable way to arm Undo
# add path that works but does NOT arm undo:
playwright-cli dblclick '.objectBrowserContainer .object-item-container[aria-label="Attribute, Customer City."]'
```

Evidence: 26.08 (11.6.0800) report editor, QA-BCDA8653-Category-Revenue. Four edit paths tested against [data-feature-id=report-authoring-toolbar-undo]: (1) add attribute 'Customer Region' by invoking the React onDoubleClick prop on .objectBrowserContainer .object-item-container -> LANDED (report objects +1, grid 4 -> 28 rows) but undo stayed DISABLED; (2) add 'Customer City' via a REAL playwright dblclick on the same container -> LANDED (grid 28 -> 83 rows) but undo stayed DISABLED; (3) right-click Report Objects item -> 'Remove from Report' (scoped .ant-dropdown:not(.ant-dropdown-hidden)) -> LANDED (object + header gone) but undo stayed DISABLED; (4) clicking the clear icon on the editor-panel chip - '.object-card-item-unit:has-text("Customer Region") .icon-clear.clear-icon' -> LANDED and undo IMMEDIATELY became ENABLED (disabled class dropped, opacity 0.5 -> 1). Ctrl+Z via `press body Control+z` did nothing. Also: a real dblclick on .object-item-container DOES browse folders (level dropdown 'MicroStrategy Tutorial' -> 'Attributes' -> 'Customers') and DOES add attributes, contradicting the 'dblclick is dead on 26.08' guidance.

## In the 26.08 Library report editor EVERY grid drill target is a drill-OUT that first raises a blocking 'Do you want to save your report?' modal; answer 'Don't Save' to drill without mutating the source fixture (never 'Save').

```text
playwright-cli click '.ag-cell[col-id="customerAge0"]' right; playwright-cli mousemove 817 234  /* hover 'Drill' row centre; submenu opens */ ; playwright-cli mousemove 880 234; playwright-cli mousemove 960 270; playwright-cli mousemove 1000 292  /* step INTO submenu */ ; playwright-cli --raw eval '() => document.elementFromPoint(1000,292).textContent'  /* oracle: must read the target name */ ; playwright-cli mousedown; playwright-cli mouseup; /* then the save modal: */ playwright-cli mousemove 698 599; playwright-cli mousedown; playwright-cli mouseup  /* = Don't Save */
```

Evidence: Library 26.08 (11.6.0800.00662) report editor, fixture '0 -- Lifetime Value Dataset->Customer Age3453' (BFF3F08B54469453200807A5908573DA). Right-click a grid cell -> Drill opens a submenu whose EVERY target is marked drill-out: flat targets (Customer Birth Date / Customer / Order) carry class 'item mnu--xtab-drill item-icon drill-down attribute drill-out' and render an external-link glyph; the hierarchy submenus (Time/Products/Geography/Customers/New Hierarchy) expand to targets that ALSO all carry 'drill-out' (Customer City, Customer Region, Income Bracket, Payment Method, Rush Order, Ship Date, Shipper, Customer State, Zip Code, Customer Country). Clicking any of them raises a modal 'Notification: Do you want to save your report?' with buttons Don't Save / Save / Cancel BEFORE the drill executes. Choosing 'Don't Save' performs the drill WITHOUT mutating the source object (verified: source reopened later still shows Customer Age / 1 row '29 | 30K-40K'), rebinds the editor IN PLACE (URL keeps the SOURCE object id .../BFF3F08B.../K53--K46/edit) and sets title to '<source>->Order' plus a banner 'You have drilled out to a new report. Click on < to go back.'. Choosing 'Save' would in-place save the source - a destructive trap for pre-existing lab fixtures.

## mstrmojo cell-menu 'Links' submenu expands only on STEPPED mousemove (hover-timer), never on a single mouse jump or a click; and the first right-click surfaces a decoy .mstrmojo-Tooltip.contextual-link showing the link name that is not clickable.

```text
playwright-cli click '.mstrmojo-VIMainVizPanel .ag-center-cols-container .ag-row[row-index="0"] .ag-cell[col-id="cost24"]' right; sleep 3; read LX LY <<< $(eval centre of .mnu--report-editor-links); playwright-cli mousemove $((LX-60)) $((LY-40)); sleep 1; playwright-cli mousemove $((LX-20)) $LY; sleep 1; playwright-cli mousemove $LX $LY; sleep 1; playwright-cli mousemove $((LX+10)) $LY; sleep 3   # submenu now open; items = .mstrmojo-ui-Menu-item.mnu--move-right
```

Evidence: Library 26.08 report editor, tutorial_linkReportTest (0A97202BF94592F61561A0BE584C34B2). Right-clicking an executed metric cell (.ag-cell[col-id=cost24]) opens the mstrmojo cell menu (Drill / Number Format / Links / Copy Cell / Copy Cell with Header) - note a plain right-click FIRST shows only a hover tooltip div.mstrmojo-Tooltip.contextual-link containing the link name, which is NOT the menu; clicking that tooltip silently dismisses it and follows nothing (window.open hook captured zero calls). The Links row is .mnu--report-editor-links. A single mousemove JUMP to its exact center only adds hover highlight and never expands the submenu; mousedown/mouseup on it also no-ops. What worked: STEPPED mousemove (4-5 incremental points approaching the row, ~1s apart, ending 10px past centre, then dwell 3-4s) fires mstrmojo's hover timer and expands the submenu (two .item.mnu--move-right entries: LinkToNewTabReport, LinkToNewTabDashboard). Unlike the File menu, this submenu STAYS open across separate bash calls as long as the mouse keeps hovering.

## Report cell Links survive Save As intact (same targets, same behavior) and open the target via a bare window.open() new tab - the parent URL and parent network log never change, so absence of parent-page navigation is NOT evidence the link failed; hook window.open to capture/read/close the tab.

```text
// capture + read + close the link tab without stranding the shared session:
playwright-cli --raw eval '() => { window.__wins=window.__wins||[]; if(!window.__h){const o=window.open; window.open=function(){const w=o.apply(window,arguments); window.__wins.push(w); return w;}; window.__h=1;} return 1; }'
// ...follow the link...
playwright-cli --raw eval '() => (window.__wins||[]).map(w=>({href:w.location.href, title:w.document.title}))'
playwright-cli --raw eval '() => (window.__wins||[]).forEach(w=>{ if(!w.closed) w.close(); })'
// Save-As name collision => POST saveAs 400 + a 'Confirm Overwrite' dialog (Yes/No); clicking Yes re-POSTs => 201 and REUSES the existing object id.
```

Evidence: Library 26.08 (11.6.0800.00662), tec-l-1183620. Source tutorial_linkReportTest (0A97202BF94592F61561A0BE584C34B2, verified a Report via Global Search 'Reports (4)' tab and ABSENT from 'Data (3)') carries two cell Links on the Cost2 metric: LinkToNewTabReport + LinkToNewTabDashboard. Following LinkToNewTabReport calls window.open() with NO ARGUMENTS (a hook recorded url=undefined,name=undefined), then drives the returned WindowProxy's location - so the parent page's URL never changes and playwright-cli's network log for the parent stays EMPTY, making the link look like it did nothing. The opened tab is same-origin and fully readable/closable from the parent via the captured ref. Target = 54415D7115463F93BBB2ACBDF1807153 'Report formatting', which renders EXECUTED (no 'Data Retrieval Paused'), showing Subcategory/Category/Cost2 across ALL categories (Books + Electronics) i.e. the link passes NO cell-context filter - it is a plain open-target-report link. Save As (POST /api/model/reports/0A97202B.../instances/saveAs => 201, reuseInstance:true, + POST /api/library => 204 x2) rebound the editor in place to the copy BCIN8324_S60_LinkedCopy (DAF81A3E8C456271413B18AA834358C7): the copy STAYED EXECUTED in the live editor (180 Rows/2 Columns, first row 'Milwaukee | 63269.362 | $17,487', no Resume button) and BOTH links carried over and resolved to the SAME target. The link mirrors the invoking mode: invoked from /edit it opens the target at /edit; invoked from the consumption view it opens the target in consumption view (editMode:false).
