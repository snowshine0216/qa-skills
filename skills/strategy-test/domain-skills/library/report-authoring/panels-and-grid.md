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
## The Report Editor's REPORT OBJECTS panel (.reportObjectsContainer) is a fixed 150px and never grows to squeeze out the ALL OBJECTS object browser (.objectBrowserContainer) even at very short viewport heights (tested to 1024x500) — the object browser stays visible and scrollable rather than being hidden.

```text
document.querySelector('.reportObjectsContainer').getBoundingClientRect().height // stays ~150 at 1680x1050, 1024x768, 800x600, 1024x500
document.querySelector('.objectBrowserContainer'); // offsetHeight>0, overflowY:auto, clientHeight<scrollHeight when short
```

Evidence: RPT_Subscribable report editor at 1680x1050 resized live down through 1024x768, 800x600, and 1024x500 (Chrome headless via playwright-cli, Library 11.6.0800). .reportObjectsContainer stayed pinned at style.height:150px at every size; .objectBrowserContainer (ALL OBJECTS) computed height via calc(100% - 195px), remained offsetHeight>0 and overflowY:auto with populated .object-item-container rows (14 at 1024x768) at every size down to 1024x500 (clientHeight 192 vs scrollHeight 335, i.e. genuinely scrollable, never hidden/negative).
## The report editor's 'properties' surface is the FORMAT tab (gear icon) sitting alongside FILTER (funnel) and EDITOR (pencil) in the same middle-panel tab strip; both FORMAT and FILTER remain fully rendered without truncation down to 1024x768 viewport width.

```text
[...document.querySelectorAll('[role=tab]')].map(t=>({name:t.textContent.trim(), selected:t.getAttribute('aria-selected')}))
// disambiguate active pane: [...document.querySelectorAll('.ant-tabs-tabpane')].filter(p=>p.getBoundingClientRect().height>0 && p.classList.contains('ant-tabs-tabpane-active'))
```

Evidence: RPT_Subscribable report editor middle panel exposes 3 tabs: EDITOR (pencil, ref e221), FILTER (funnel, ref e224), FORMAT (gear, ref e227). Clicked each at 1024x768: FILTER tabpanel renders 'Report Filter/View Filter/Report Filters/Report Limits' text at full height (613px); FORMAT tabpanel renders 'Template/Layout/Spacing' expandable sections at full height (613px), both fully visible and non-truncated in the screenshot. A naive '.ant-tabs-tabpane-active' query is AMBIGUOUS - multiple .ant-tabs-tabpane nodes can carry the -active class simultaneously (nested tab groups), so the query can return a 0-height stale node; disambiguate by cross-checking [role=tab][aria-selected=true] name against the non-zero-height active pane.
## The metric axis is governed by the single 'Metric Names' unit; `.template-editor-content-metrics` is an INVENTORY, not an axis — moving that one unit flips ALL metrics between row and column axes at once

The four template zones are `.template-editor-content-{pageby,rows,columns,metrics}`. Metrics render wherever the one 'Metric Names' unit sits: on `-columns` they are column headers; drag it to `-rows` and every metric (however many) flips to the row axis at once, leaving Columns (0). NEVER drag individual metric units — they never leave the Metrics bucket. Read axis membership per-zone (a flat `.object-card-item-unit` scan cannot tell rows from columns from the bucket). Right-click on 'Metric Names' opens NO context menu (no 'Move to Rows') — drag is the only path.

```text
# read true axis state (visible zones only; metrics zone is an inventory)
playwright-cli --raw eval '() => { const grab=(c)=>[...document.querySelectorAll("."+c)].filter(e=>e.offsetHeight>0).flatMap(z=>[...z.querySelectorAll(".object-card-item-unit")].map(u=>u.textContent.trim())); return { rows: grab("template-editor-content-rows"), columns: grab("template-editor-content-columns"), metrics: grab("template-editor-content-metrics") }; }'
# => rows:[Category] columns:['Metric Names'] metrics:[Cost2,Profit1,Revenue]  == metrics ON the column axis
```

Evidence: object builds RPT_RowMetricAllDataTypes (reused from RPT_ColMetricAllDataTypes) and RPT_ColMetricMultiRowAttr (base 'product sales report'), Library 26.07 tec-l-1183620. col-metric->row-metric is a stepped real-pointer drag of the ONE 'Metric Names' unit from the columns zone to just below the last unit in the rows zone (result rows=['Category','Metric Names'], columns=[]). Reading `.template-editor-content-metrics` as 'the metric axis' yields the wrong verdict on whether a fixture already satisfies a column-metric contract.

## Cross-axis drag between editor axis zones WORKS (no context menu on release, unlike drags from ALL OBJECTS); a stepped glide is required to land at a chosen index, and Save-As must precede a cross-tab pivot

`playwright-cli drag` between the axis zones works and the axis units expose NO right-click menu. A single-jump drag lands at an ARBITRARY index (dropping 'Metric Names' on Rows put it 2nd); a stepped real-mouse glide (mousedown at source, ~8 mousemoves, mouseup at the target y) lands it where intended in one pass. To build a CROSS-TAB (attributes on both axes, metrics still on columns), drag ONE row attribute onto `.template-editor-content-columns` ABOVE the 'Metric Names' unit. Order is load-bearing: Save-As FIRST so the editor rebinds to the copy, THEN pivot, else you mutate the base.

```text
# cross-axis move (arbitrary index on single jump; use a stepped glide):
playwright-cli mousemove <srcX> <srcY>; playwright-cli mousedown
for y in 320 340 365 390 415 435 450 458; do playwright-cli mousemove <srcX> $y; sleep 0.4; done
playwright-cli mouseup
# verify: columns == [<PivotedAttr>,'Metric Names']; rows lost only that attr
```

Evidence: RPT_RowMetrics (Metric Names column->row) and RPT_CrossTabStructure (base 'product sales report', one row attribute pivoted above Metric Names), Library 26.07. Cross-tab PROOF (Resume Data Retrieval first — a paused grid renders 0 `.ag-cell`): `.ag-header-row` count >= 2 with a `.ag-header-group-cell` row listing the attr + its values; metric col-ids become value-keyed (e.g. '2020Q25profit121'). ag-grid virtualizes horizontally (~16-24 of 36 metric cols in DOM), so span proof must come from the NON-virtualized group header row.

## Remove an attribute/metric from an axis by a REAL click on the unit's sibling `span.clear-icon`; a raw mousemove+mousedown+mouseup at the icon centre silently no-ops with every visibility check passing

Each dropzone card is `.object-card-item-unit > .outer-wrap` holding `.content > .editor-panel-card.attribute-card|.metric-card[data-id=<GUID>]` plus a SIBLING `span.mstr-ws-icons.icon-clear.clear-icon` (the X). The X is NOT a descendant of the card, so `.editor-panel-card ... .remove` finds nothing. A real playwright-cli click removes it and the axis header count decrements (Rows (3) -> Rows (1)); a raw pointer gesture no-ops even though `elementFromPoint` confirms the icon is the hit target and it computes fully interactive — the React onClick fires ONLY for the CLI's own click. Units carry no stable per-unit id and the list reflows after each removal, so re-tag per attribute (remove LAST-first). The same wrapper-click rule applies to the Show Subtotals `.ant-checkbox` (click the wrapper, not the hidden input).

```text
playwright-cli --raw eval '() => { document.querySelectorAll("[data-qa-clear]").forEach(e=>e.removeAttribute("data-qa-clear")); const rows=document.querySelector(".template-editor-content-rows"); const u=[...rows.querySelectorAll(".object-card-item-unit")].find(e=>e.textContent.trim()==="Category"); u.querySelector("span.clear-icon").setAttribute("data-qa-clear","1"); }'
playwright-cli click '[data-qa-clear]'   # real click => removed. raw mousedown/mouseup => silent no-op
```

Evidence: RPT_ColMetricsOneRowAttr and RPT_HierQuarterRegionEmployee axis trims, Library 26.07 tec-l-1183620. `.object-card-item-unit .icon-clear.clear-icon` is also the only edit path that arms the editor Undo stack (see the undo section above).

## Group subtotals are enabled from the METRIC unit's right-click 'Show Totals' (not any File/Format/View menu or grid-cell menu), gated behind Resume Data Retrieval; the 'Group By' applied-level makes Done SILENTLY DISCARD the config

Right-click a `.template-editor-content-metrics .object-card-item-unit` -> 'Show Totals' opens `.mstr-rc-dialog` titled 'Show Subtotals - <report>' listing 13 functions, each with a checkbox and an 'Applied Level' ant-select (By Position | Across Level | Group By). Check 'Total', LEAVE Applied Level at its default 'By Position' -> a Total row per innermost group, per outer level, plus a grand total. Selecting 'Group By' makes the Done click discard everything (reopening shows nothing checked). No subtotals affordance exists while Data Retrieval is Paused; after Done, re-execute (`.single-icon-library-re-execute`) to render the Total rows.

```text
# 1. Resume Data Retrieval first (else no Show Totals path exists)
playwright-cli click '<tagged .template-editor-content-metrics .object-card-item-unit>' right
playwright-cli click '.ant-dropdown:not(.ant-dropdown-hidden) .ant-dropdown-menu-item:has-text("Show Totals")'
# 2. check the .ant-checkbox WRAPPER for 'Total'; LEAVE Applied Level 'By Position' (Group By => Done discards all)
# 3. Done, then re-execute. Verify on col-id, not text: a cell textContent==='Total' carries the col-id of the level it totals.
```

Evidence: RPT_HierQuarterRegionEmployee, Library 26.07 tec-l-1183620. The 'Group By' silent-discard costs a full debug cycle — the DOM confirms checked=true/level='Group By' until Done, then the config vanishes with no error.

## A subtotal Total-row's col-id is the column the 'Total' LABEL renders in — ONE LEVEL DEEPER than the group it aggregates; reading it as 'the level being totalled' inverts the hierarchy

On rows Quarter > Region > Employee: a 'Total' cell with col-id 'employee2' is the per-REGION subtotal, 'region1' is the per-QUARTER subtotal, 'quarter0' is the grand total. Confirm by arithmetic against child rows, not the col-id name. ag-grid virtualizes (~87-120 of 124 rows in DOM), so a single-pass count under-reports outer-level subtotals — verify arithmetic on a visible block instead of counting.

```text
const rows=[...document.querySelectorAll('.ag-row')];
const subtotals=rows.map(r=>{const cells=[...r.querySelectorAll('.ag-cell')]; const label=cells.find(c=>c.textContent.trim()==='Total'); if(!label) return null; return {labelCol: label.getAttribute('col-id'), values: cells.filter(c=>c!==label).map(c=>c.getAttribute('col-id')+'='+c.textContent.trim())};}).filter(Boolean);
// verify by arithmetic: quarter 2020 Q1 subtotal revenue $166 === 126 + 30 + 10 of its three region rows
```

Evidence: RPT_HierQuarterRegionEmployee group subtotals (rows Quarter > Region > Employee), Library 26.07. Combined with virtualization hiding the last row, the naive col-id read produces a confident-but-wrong 'outermost level has no subtotal' verdict.

## In VIEW mode a row-metric report emits `[role=columnheader]` only for the row ATTRIBUTES — the metric-name and value columns have EMPTY header text; assert on `.ag-cell` contents, never on header text

With 'Metric Names' on the row axis, a header-based assertion for metric names finds ZERO of them (and `[role=rowheader]` is 0) and reads as a failed fixture. The metrics are present as ag CELL VALUES, interleaved vertically as metricName/value pairs once per attribute combination.

```text
// FALSE NEGATIVE — metric-name + value columns have EMPTY header text:
[...document.querySelectorAll('[role=columnheader]')].map(e=>e.textContent.trim());  // => ['Year','Call Center','Region']
// CORRECT — row-axis metrics are vertically interleaved cell values:
[...document.querySelectorAll('.ag-cell')].slice(0,12).map(e=>e.textContent.trim());  // => ['Cost','$121','Revenue','$115','Profit1','$(6)', ...]
[...document.querySelectorAll('.ag-header-cell')].map(e=>e.textContent.trim());        // => ['Year','Call Center','Region','','']
```

Evidence: RPT_RowMetricPositions (reused from BaseReport), Library 26.07 tec-l-1183620.

## MSTR row-SPANS repeated outer attribute values, and those spanned cells are NOT children of `.ag-center-cols-container .ag-row` — querying by row container silently DROPS every outer nesting level; rebuild the grid by cell geometry

A Quarter>Region>Employee report queried by row container reports NO quarter0 cell on any row, making a correctly-nested report look flat. The header cell for quarter0 IS present, so header-vs-cell disagreement is the tell. Group every `.ag-cell[col-id]` by rounded `getBoundingClientRect().y`.

```text
const cells=[...document.querySelectorAll('.ag-cell[col-id]')];
const rows={};
for(const c of cells){ const y=Math.round(c.getBoundingClientRect().y); (rows[y]=rows[y]||{})[c.getAttribute('col-id')]=(c.textContent||'').trim(); }
// rows[y].quarter0 is populated only on each group's FIRST row => carry the last non-empty outer value forward
```

Evidence: RPT_HierGroupTotalGrid (copy of RPT_HierQuarterRegionEmployee), Library 26.07. Distinct from advanced-sort.md's dashboard multi-grid spanned-cell note (single-grid report editor here).

## The report EDITOR grid shows only a truncated preview; VIEW mode executes the full result set — never read row counts from the editor grid, and ag-grid virtualizes so `.ag-row` length is a WINDOW size, not a count

The same saved report showed 359 rows in the editor but 6912 in view mode (19x); in view mode only ~91 rows render regardless of total. The authoritative count is max(row-index)+1 after scrolling to the bottom, cross-checked against `ag-body-viewport.scrollHeight / rowHeight` (22px).

```text
// view mode (NOT editor):
const vp=document.querySelector('.ag-body-viewport'); vp.scrollTop=vp.scrollHeight;  // re-read after ~3s
const idx=[...document.querySelectorAll('.ag-center-cols-container .ag-row')].map(r=>parseInt(r.getAttribute('row-index'))).filter(n=>!isNaN(n));
const TOTAL_ROWS=Math.max(...idx)+1;  // 6912 ; cross-check Math.round(vp.scrollHeight/22)===TOTAL_ROWS
```

Evidence: RPT_ColMetricsLargeScale build (base 'product sales report'), Library 26.07. Both traps are silent — no error, no truncation marker.

## Widening a Tutorial report's metric axis with metrics from OTHER fact tables silently blanks the report's EXISTING metrics on most rows; measure density whole-grid by row-index, never from the first window

Base 'product sales report' (Cost2/Profit1/Revenue on 5 attributes) is 384/384 populated. Adding 10 Sales Metrics on the SAME attributes keeps the row count at 384 but drops Cost2/Profit1/Revenue to 140/384 (36.5%) — only Cost and Average Revenue stay 100%. Row-attribute count is NOT the trigger (identical collapse with 5/6/7 attributes); the added cross-fact metrics are. Pick sort columns verified 100% populated.

```text
// accumulate populated-vs-N/A by row-index ACROSS scroll, then union (never sample one window)
const t={};
document.querySelectorAll('.ag-center-cols-container .ag-row .ag-cell[col-id]').forEach(c=>{ const id=c.getAttribute('col-id'), v=(c.innerText||'').trim(); const ri=c.closest('.ag-row').getAttribute('row-index'); (t[id]=t[id]||{})[ri]=(v==='N/A'||v==='')?0:1; });
// merge t across several vp.scrollTop steps; populated = Object.values(agg[col]).filter(v=>v===1).length
```

Evidence: RPT_ColMetricsLargeScale scale-up, MicroStrategy Tutorial, Library 26.07. The first rendered window is populated and hides the effect (sampling scrollTop=0 reports a false 0% N/A).
