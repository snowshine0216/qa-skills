**Purpose:** Verified CSS selectors for the MicroStrategy Library Report Editor — grid/design view, save dialog, filter panel, attribute elements. Stable across the tested environment version.
**Related:** [../../interaction-skills/uploads.md](../../interaction-skills/uploads.md), [../../interaction-skills/session-handling.md](../../interaction-skills/session-handling.md)
## Report editor object browser + tree entry point are present by default; object browser = .mstr-object-browser-container.project-object-browser, tree root selector = .ant-tree-select.tree-select-style / .mstr-object-browser-select

```text
.mstr-object-browser-container.project-object-browser | .mstr-object-browser-select (= .ant-tree-select.tree-select-style, project-root) | .mstr-object-browser-object-list (nodes: Attributes/Metrics/Hierarchies/Data Explorer + folders) | .mstr-object-browser-search input
```

Evidence: After Create, a new report (URL .../K53--K46/edit?isNew=true, title='template-test') opens with the object browser present BY DEFAULT. The object browser = .mstr-object-browser-container.project-object-browser (the 'ALL OBJECTS' panel). Its tree entry point = a project-root selector .mstr-object-browser-select rendered as an .ant-tree-select.tree-select-style combo (default rooted at the project 'MicroStrategy Tutorial'). Beneath it: search box (.mstr-object-browser-search input) and the tree's top-level nodes in .mstr-object-browser-object-list: schema-object shortcuts 'Attributes' / 'Metrics' / 'Hierarchies' / 'Data Explorer' plus folder nodes (Public Objects, Schema Objects, MDX Data Sources, etc.). The separate REPORT OBJECTS panel above lists the template's pre-bound objects (here 'Category', 'Copy of Category'). No extra action needed - the tree entry point is rendered immediately on editor open.
## ALL OBJECTS 'Toggle Tree Mode' applies uniformly to all four shortlink entry points (Attributes, Metrics, Hierarchies, Data Explorer) in 26.07 report editor

```text
button[aria-label="Toggle Tree Mode"]  /* toggle */ ; [aria-label="Shortcut, Attributes."], [aria-label="Shortcut, Metrics."], [aria-label="Shortcut, Hierarchies."], [aria-label="Shortcut, Data Explorer."]  /* shortlinks */ ; document.querySelectorAll('[role=tree]').length  /* tree-mode signal */
```

Evidence: In the new (blank) Report editor ALL OBJECTS panel, the display-format toggle is button[aria-label="Toggle Tree Mode"] (class includes 'tree-mode'). Clicking it switches the panel from flat list to tree: folders gain ▸ expand chevrons and a [role=tree] container appears (verified document.querySelectorAll('[role=tree]').length == 1 after toggle, 0 before). Each of the four shortlink entry points is button[aria-label="Shortcut, Attributes." | "Shortcut, Metrics." | "Shortcut, Hierarchies." | "Shortcut, Data Explorer."]; single-clicking one drills into that context (search placeholder becomes 'Search <Name>...', dropdown .ant-select-selection-item shows the name, breadcrumb 'ab > <Name>') and renders the inline expanded tree. All four browse in tree mode once the toggle is on — Attributes/Metrics/Hierarchies do NOT fall back to a flat list.
## MDX report editor exposes the same full browseable ALL OBJECTS project panel as a relational report, rooted by default at the MDX cube; it is NOT a restricted Report Objects/Notes/Related Reports panel.

```text
.mstr-object-browser-select .ant-select-selection-item /* = 'Query_Characteristic_CustomerExit' */ ; document.querySelector('.mstr-object-browser-search input').placeholder /* 'Search Query_Characteristic_CustomerExit...' */
```

Evidence: Opened MDX report sapQueryReportCreatedFromLibrary (GUID 6DF2BA5407447DEFEF9E109509E61082) via edit URL. The ALL OBJECTS panel (.mstr-object-browser-container.project-object-browser) is present and FULLY browseable. Source dropdown (.mstr-object-browser-select) default value = the MDX cube 'Query_Characteristic_CustomerExit' (search placeholder 'Search Query_Characteristic_CustomerExit...'). Panel content: Total 3 objects = Folder(1) + Dimensions(2), with folder nodes Metrics / Call Center / Category. Opening the source dropdown reveals the FULL Tutorial project tree as alternate sources (MicroStrategy Tutorial root, Attributes/Metrics/Hierarchies/Data Explorer shortlinks, Public Objects, Schema Objects, MDX Data Sources, Data Explorer - SAPBW, $INFOCUBE, AV_TUTO with many MDX cubes). NO restricted 'Report Objects: MDX Cube / Notes / Related Reports' panel exists (regex for Report Objects+Notes+Related Reports = false; hasNotesPanel=false; hasRelatedReports=false). A separate REPORT OBJECTS panel above lists the report's bound objects (Call Center, Cost).
## Grid/template & Page-by drop zones signal accept via '.object-list-container.isDropping' (blue dashed top-border + 10%-alpha blue fill); distinct from the Report Filter zone which uses '.filter-qualification-container.droppable' + '.predicate-relation-children.highlight-contain'.

```text
document.querySelector('.template-editor-content-rows .object-list-container.isDropping') /* mid-drag: borderTop '1px dashed rgb(59,146,237)', backgroundColor 'rgba(52,146,237,0.1)' */
```

Evidence: Report Editor EDITOR tab template zones. Installed a synchronous dragover capture on .template-editor-content-rows / -pageby and performed a real `playwright-cli drag` of an ALL OBJECTS attribute (Customer, draggable=true). During dragover, the inner .object-list-container gained class 'isDropping' computing to border-top:1px dashed rgb(59,146,237) + backgroundColor rgba(52,146,237,0.1). Absent at baseline. Confirmed for both the Rows zone and the PageBy zone; the PageBy drop also landed live (PageBy(0)->PageBy(1) Customer, canvas '1 Selector').
## The ALL OBJECTS object-browser folder tree is a strict single-selection tree: selecting an object under a different folder resets the selection to that target and never spans two folders (Ctrl/Meta- and Shift-click cannot multi-select across or within folder nodes).

```text
document.querySelector('.ant-tree.mstr-folder-tree-inline') /* NOT .ant-tree-multiple, 0 .ant-tree-checkbox */ ; selection signal = .ant-tree-treenode-selected (always count<=1 in folder tree)
```

Evidence: Report Editor ALL OBJECTS panel in tree presentation (template-test normal Tutorial report). Expanded two sibling root folders Public Objects (FOLDER_MixedObjects) and Project Objects. Plain single-click on Consolidations (under Public Objects) gave exactly 1 .ant-tree-treenode-selected. Held-Meta-click on Subtotals (under Project Objects) RESET selection to 1 node (Subtotals) - prior Consolidations highlight cleared, breadcrumb became 'MicroStrategy Tutorial > Project Objects > Subtotals'. A held-Shift cross-folder click on MD Security Filters also reset to 1 (single target). Tree class 'ant-tree ant-tree-icon-hide mstr-folder-tree-inline' with NO 'ant-tree-multiple' and 0 .ant-tree-checkbox.
## Report-editor panes migrated to react-resizable-panels: container `.mstr-rc-resizable-panels-container`, panels `.mstr-rc-resizable-panels-panel`, dividers `.mstr-rc-resizable-panels-divider`; resizing is normal (non-magnetic) and width-conserving.

```text
const c=document.querySelector('.mstr-rc-resizable-panels-container'); const d=[...c.children].filter(k=>k.classList.contains('mstr-rc-resizable-panels-divider'))[0]; const r=d.getBoundingClientRect(),cx=r.x+r.width/2,cy=r.y+r.height/2; const fp=(t,x,b)=>d.dispatchEvent(new PointerEvent(t,{bubbles:true,clientX:x,clientY:cy,buttons:b,pointerId:1,view:window})); fp('pointerdown',cx,1); for(let i=1;i<=8;i++)fp('pointermove',cx+80*i/8,1); fp('pointerup',cx+80,0);
```

Evidence: 26.07 report editor (template-test normal Tutorial report). The three-pane layout (Objects / Template-Filter / Grid) is now a single horizontal `.mstr-rc-resizable-panels-container` whose children alternate `.mstr-rc-resizable-panels-panel` (inline style width:Npx) and `.mstr-rc-resizable-panels-divider` (5px wide, full height). Panel order: [0]=Objects(REPORT OBJECTS+ALL OBJECTS, ~245px), [1]=Template(FILTER tab, ~280px), [2]=Grid canvas(~1155px). Dragging divider[0] +80px: Objects 245->325, Template held 280, Grid 1155->1075. Dragging divider[1] +70px: Template 280->350, Objects held 325, Grid 1075->1005. Dragging divider[0] -50px: Objects 325->275, Template 350->400, Grid held 1005. Total width conserved (=1680) in every case; no overlap; no panel pinned to min; no magnetic snap.
## Tree-mode toggle and Data Explorer browsing are gated by a >=26.07 report-editor package check; on a 26.07 (11.6.0700) build both are offered. The below-26.07 gated state is a server build/plugin-version precondition, NOT provisionable from the Library UI.

```text
fetch('/MicroStrategyLibrary/api/status').then(r=>r.json()) -> webVersion '11.6.0700.00397J'; button[aria-label='Toggle Tree Mode'] present == version check passes
```

Evidence: GET /MicroStrategyLibrary/api/status returns webVersion 11.6.0700.00397J / iServerVersion 11.6.0700.00500 (the 26.07 release). The report editor loads mstr-vi-react-85/86 + consumptionCore chunks from the same 11.6.0700 deployment. In this build the ALL OBJECTS panel exposes button[aria-label='Toggle Tree Mode'] (toggles list->.ant-tree, 13 nodes, flips to 'Toggle Normal Mode') AND [aria-label='Shortcut, Data Explorer.'] which drills the source dropdown to 'Data Explorer' and lists user hierarchies (Customers/Geography/Products/Time/New Hierarchy); drilling Customers loads its attributes. Both controls are PRESENT and FUNCTIONAL.
## The documented synthetic-PointerEvent divider-drag recipe silently no-ops on 26.08; report-editor panel dividers must be driven with REAL playwright-cli mouse events (mousemove/mousedown/stepped mousemove/mouseup).

```text
playwright-cli mousemove 248 550; playwright-cli mousedown; for x in 280 320 360 403; do playwright-cli mousemove $x 550; done; playwright-cli mouseup   # widths commit on mouseup
```

Evidence: Library 26.08 (11.6.0800) report editor, RPT_MultiPanelLayout at 1680x1050. The synthetic PointerEvent recipe currently documented in report-editor.md (dispatchEvent pointerdown/pointermove/pointerup on .mstr-rc-resizable-panels-divider[0]) executed without error and returned its debug string 'dragged from 248 to 403', but the panel widths were UNCHANGED afterwards ([245,1435] before and after) - a silent no-op. Recovery that worked on the first attempt: real Playwright mouse events - playwright-cli mousemove 248 550; mousedown; stepped mousemove 270->403; mouseup - which moved Objects 245->400 and the Grid panel x 250->405. The same real-mouse recipe also drove the vertical .mixedViewDivider (mousemove 200 391; mousedown; stepped mousemove to y=571; mouseup) taking .reportObjectsContainer 270px->450px.
## Report-editor panel HEIGHT axis = .mixedViewDivider (the editor's only ns-resize handle), splitting .reportObjectsContainer / .objectBrowserContainer inside the Objects panel; the 3-panel .mstr-rc-resizable-panels-container itself is row-direction (widths only).

```text
.mixedViewContainer > .reportObjectsContainer (style.height, e.g. '270px') + .mixedViewDivider (ns-resize) + .objectBrowserContainer (style.height 'calc(100% - 315px)')
```

Evidence: Library 26.08 report editor at 1680x1050. The only ns-resize (vertical) handle in the whole editor is .mixedViewDivider, found via [...document.querySelectorAll('*')].filter(e=>e.offsetHeight>0 && /ns-resize|row-resize/.test(getComputedStyle(e).cursor)). It lives inside .mixedViewContainer in the Objects panel, whose children are: .title (37px), .reportObjectsContainer (inline style height:270px = REPORT OBJECTS section), .mixedViewDivider (10px, ns-resize), .objectBrowserContainer (inline style height: calc(100% - 315px) = ALL OBJECTS section). Dragging the divider down set .reportObjectsContainer height 270px->450px and .objectBrowserContainer to calc(100% - 495px) - i.e. the two heights stay coupled through a +45px offset constant.
## Report-editor panel VISIBILITY and HEIGHT persist server-side across save+reopen, but panel WIDTH/POSITION (the .mstr-rc-resizable-panels-divider horizontal splitter) always reverts to its default - a genuine, axis-isolated persistence defect.

```text
// axis reads after reopen:
// visibility: /(^|\s)isOn(\s|$)/.test(document.querySelector('.mstrd-MenuItem.mnu-editPanel').className)  -> persists
// height:     document.querySelector('.reportObjectsContainer').style.height                                  -> persists ('510px')
// position:   [...document.querySelector('.mstr-rc-resizable-panels-container').children].filter(e=>e.classList.contains('mstr-rc-resizable-panels-panel')).map(e=>e.getBoundingClientRect().width)  -> ALWAYS reverts to 245
```

Evidence: Library 26.08 (11.6.0800) report editor, RPT_MultiPanelLayout at 1680x1050, isolated single-lane run. With a CONFIRMED save (POST /api/model/reports/<id>/instances/save => 201 asserted after committing the User Comments .mstrmojo-Button.okBtn), and a hard reload proving JS teardown (planted window.__qaMarker09 died while values survived): panel VISIBILITY (View > Editor Panel isOn false) persisted, REPORT OBJECTS HEIGHT (.reportObjectsContainer 390px -> 510px) persisted EXACTLY, but panel WIDTH/POSITION (.mstr-rc-resizable-panels-divider[0], Objects 245 -> 330 then -> 420) reverted to the 245 default on BOTH trials. Panel width is the ONLY one of the three axes that does not persist.
## Read the report filter WITHOUT the TDZ-crash risk: toggle View > Editor Panel OFF and the FILTER tab auto-activates in the same pane - no FILTER-tab click needed.

```text
playwright-cli click '.mstrd-DropDown .menu-item-name >> text="View"'
playwright-cli click '.mstrd-MenuItem.mnu-editPanel'   # OFF = safe direction
playwright-cli --raw eval '() => {const fp=[...document.querySelectorAll(".ant-tabs-tabpane-active")].filter(e=>e.offsetHeight>0)[0]; return fp?fp.innerText.replace(/\n+/g,"|"):null;}'
```

Evidence: scenario-63, Library 26.08 (11.6.0800.00662), RPT_LegacyDefinition. The documented React TDZ crash (Cannot access 'Y3' before initialization) reproduces via the FILTER tab and destroys unsaved editor work. Discovered that toggling View > Editor Panel OFF (.mstrd-MenuItem.mnu-editPanel, a SAFE toggle direction) makes the editor auto-activate the FILTER tab in the same pane with zero clicks on the tab itself: the full report filter rendered ('Report Filter|View Filter|Add filters to limit the data at source.|Report Filters| Fixed year selection...|AND| Category|Electronics|AND| Region|Northeast|Mid-Atlantic|Southeast|Report Limits'), no crash, .mstrmojo-AgXtab still alive. Read it off the active tabpane. Re-enabling the Editor Panel afterwards also did NOT crash (only Filter/Themes/Format re-enable is the TDZ trigger) and restored all 7 placement chips.
## Core selectors

```javascript
// Editor container
document.querySelector('div.mstr-report-editor');

// View toggles
document.querySelector('button[data-testid="grid-view-toggle"]');
document.querySelector('button[data-testid="design-view-toggle"]');

// Save
document.querySelector('button.mstr-save-btn');       // primary
document.querySelector('[data-action="save"]');       // attribute variant

// Save As dialog
document.querySelector('div.mstr-save-as-dialog');
document.querySelector('input[name="reportName"]');   // name input inside Save As

// Report body
document.querySelector('div.mstr-report-filter-panel');
document.querySelectorAll('ul.mstr-attribute-elements > li');
document.querySelectorAll('td.mstr-metric-cell');
document.querySelectorAll('th.mstr-column-header');
document.querySelector('div.mstr-context-menu');      // appears on right-click
```

## Stability notes

- `data-testid` attributes are the **most stable** — explicitly added for testing. Prefer over class-based selectors where both exist.
- Class-based selectors (`mstr-*`) are **moderately stable** but can change across MicroStrategy releases.
- **Avoid XPath by text content** — fragile across i18n changes.
- **Virtualized grid.** Only visible rows have DOM elements. Scroll the grid container to materialize rows you need to assert on; never count `ul.mstr-attribute-elements > li` without scrolling through the full list.

## Growth TODO

When this file outgrows ~200 lines, promote to `library/report-editor/` per the Topic Growth Rule (spec §5) — split by sub-panel: `grid-view.md`, `design-view.md`, `save-dialog.md`, `filter-panel.md`, `context-menu.md`, etc. NOT by concern (no `selectors.md` + `flows.md`).

## Evidence

BCIN-2681 — selectors extracted from browser test execution.
