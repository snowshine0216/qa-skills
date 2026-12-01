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

The layout is stored ON THE OBJECT and committed by its Save - not a per-user global preference and not client storage: an unsaved source and its saved copy reopen with different layouts for the same user, and a separate browser profile sees the stored layout. Corollary: a report opens at whatever layout its last save stored, never at documented defaults, so assert the starting layout first; and two runs that save the same report overwrite each other's layout. (Untested: per-object-per-user vs per-object-all-users.)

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
## This lab env runs a Chinese UI locale: match sort menu items by CSS class (mnu--xtab-sort-*) never by text, and expect report-grid col-ids to be percent-encoded for non-ASCII column names; the report /edit surface also has two visible ag-Grids so scope by vizKey.

```text
// locale-proof menu actuation (innerText is empty on asc/desc anyway; aria-label is localized)
playwright-cli click 'a.mnu--xtab-sort-desc'
playwright-cli click '.mstr-advanced-sort-actions button.rc_base_button_Primary__5f917e06'   // OK == '确定'
// vizKey-scoped header handle (report editor has 2 visible .ag-root grids)
// '[id*="KFDA44F8A46D3E8CDC0DA87ADEADC8265"] .ag-header-cell[col-id="cost3"]' -> exactly 1 hit
// non-ASCII columns: col-id = encodeURIComponent(name) + ordinal, e.g. 年份 -> %E5%B9%B4%E4%BB%BD0
```

Evidence: tec-l-1183620 Library 26.07 renders in Chinese for mstr1 (menu items '升序排序'/'降序排序'/'高级排序...', OK button '确定', Cancel '取消'). On RPT_QuickSortReadyGrid the report grid's col-id values are PERCENT-ENCODED for non-ASCII column names: 年份 -> '%E5%B9%B4%E4%BB%BD0', 呼叫中心 -> '%E5%91%BC%E5%8F%AB%E4%B8%AD%E5%BF%831', 地区 -> '%E5%9C%B0%E5%8C%BA2', while the ASCII-named metric 'Cost' -> 'cost3'. Additionally the /edit editor exposes TWO simultaneously-visible .ag-root grids: the object browser (col-ids name/type/dateModified/description) and the report grid, so an .ag-root index or offsetHeight gate does not disambiguate them.
## On Library 26.10, appending /edit to a live /K53--K46 consumption URL opens a paused Report Editor; it does not render Server Error.

```text
playwright-cli goto 'https://<host>/MicroStrategyLibrary/app/<projId>/<reportId>/K53--K46/edit'
# wait: span.single-icon-library-resume AND /Data Retrieval Paused/
# report grid: .ag-root ancestor id matching *k<vizKey>* has 0 .ag-cell until Resume
```

Evidence: Library 26.10 (11.6.1000.00549) on tec-l-1183620. After consumption of 3F1269F1174613C42C4853BE491D0F98 at .../K53--K46, playwright-cli goto the same URL with /edit appended opened title 'normal report, object prompt (Editing)' with span.single-icon-library-resume and visible text 'Grid View (Data Retrieval Paused)'. Report viz-grid *kKFDA44F8A46D3E8CDC0DA87ADEADC8265* had 0 headers/0 rows while paused. No Server Error dialog. One click of the enclosing .btn-wrapper then raised .mstrPromptEditor with Selected:(none).
## File>Save in the Library report editor is a TWO-CLICK commit wherever the 'User Comments' dialog appears (setting/build-dependent: absent on 11.6.1200.00452, see report-authoring/save-commit-oracle.md): the dialog must be committed via .mstrmojo-Button.okBtn or the save silently never fires (empty network log, no error) - a classic false-FAIL generator for persistence tests.

```text
playwright-cli network --clear; playwright-cli click 'div.menu-item-name:text-is("File")'; playwright-cli click '.mstrd-MenuItem.mnu-dSave'; playwright-cli click '.mstrmojo-Button.okBtn'; playwright-cli network | grep 'instances/save'  # MUST show [POST] .../instances/save => [201]. NOTE: querySelectorAll('button') filtered on text returns [] - okBtn is an mstrmojo widget, not a native <button>.
```

Any persistence/save scenario that omits the okBtn click measures UNSAVED state and reports a fabricated product defect. Always assert the POST .../instances/save => 201 fired BEFORE running any persistence check; an empty network log means the save did not happen, not that the product failed.

Evidence: Library 26.08 report editor, RPT_MultiPanelLayout. File menu -> .mstrd-MenuItem.mnu-dSave opens a 'User Comments' dialog (.mstrmojo-UserCommentDialog, title .mstrmojo-Editor-title='User Comments'). Until its .mstrmojo-Button.okBtn (label 'Save') is clicked, ZERO network requests fire: 'playwright-cli network --clear' before save then 'playwright-cli network' after returns an EMPTY log with no error and no alert.

## The File menubar dropdown closes via visibility:hidden (not display:none), so .mnu-saveAs keeps a non-zero offsetHeight and a valid getBoundingClientRect() while the menu is CLOSED — offsetHeight>0 is a false-positive open-check that makes Save As clicks silently no-op.

```text
# Gate the Save As click on REAL visibility + a hit-test, not offsetHeight:
playwright-cli click 'div.menu-item-name:text-is("File")'
sleep 3
playwright-cli --raw eval '() => { const sa=document.querySelector(".mnu-saveAs"); const r=sa.getBoundingClientRect(); const cx=Math.round(r.left+r.width/2), cy=Math.round(r.top+r.height/2); const at=document.elementFromPoint(cx,cy); return {cx, cy, vis:getComputedStyle(sa).visibility, hit: at? sa.contains(at):false}; }'
# proceed with mousemove/mousedown/mouseup ONLY when vis==="visible" && hit===true
```

Prior lore blamed 'off-centre clicks register hover and silently no-op' and 'the menu closes between bash calls'. The real mechanism is visibility:hidden retaining layout: agents probe offsetHeight>0, conclude the menu is open, click a stale rect, and burn retries. The visibility+elementFromPoint gate is a deterministic open-check for every File-menu operation (Save, Save As, Export).

Evidence: scenario-56 (BCIN-8324), Library 11.6.0800.00662 report editor. Two Save As clicks silently no-opped at the exact live rect centre of .mnu-saveAs. The getComputedStyle chain showed .mnu-saveAs itself, .mstrd-DropDown-children and .mstrd-DropDown-content all had visibility:hidden while offsetHeight stayed non-zero.

## The report editor's drill save-prompt mounts div.mstrmojo-Editor-curtain (z-index 99998) which silently swallows grid right-clicks while playwright-cli still reports success; hit-test with elementFromPoint before trusting any post-modal grid interaction.

```text
// oracle - run BEFORE any grid right-click:
const cell=document.querySelector('.ag-cell[col-id="customerAge0"]'); const r=cell.getBoundingClientRect();
document.elementFromPoint(r.x+r.width/2, r.y+r.height/2) === cell   // false => a curtain is up
// enumerate curtains: [...document.querySelectorAll('[class*=curtain],[class*=Curtain]')].filter(e=>e.offsetHeight>0)
// dismiss by real mouse at the button rect centre (NOT :text-is(), which does not match .mstrmojo-Button):
// playwright-cli mousemove <cx> <cy>; playwright-cli mousedown; playwright-cli mouseup
```

Without the hit-test an agent chases a phantom 'right-click stopped working' / 'drill silently no-ops' for several recovery attempts, because every playwright-cli call keeps returning success.

Evidence: Scenario-59, Library 26.08 report editor. After clicking a Drill target, the blocking 'Do you want to save your report?' modal mounts a FULL-VIEWPORT div.mstrmojo-Editor-curtain (z-index 99998). While it is up, `playwright-cli click '.ag-cell[col-id=...]' right` RETURNS SUCCESS and a snapshot is emitted, but no context menu opens - the curtain swallowed the event.

## Escape closes an mstrmojo menubar menu visually but leaves its transparent .mstrd-DossierViewCurtain backdrop mounted, which silently swallows all subsequent grid clicks; dismiss the curtain by clicking it, not by pressing Escape.

```text
playwright-cli click '.mstrd-DossierViewCurtain'   # NOT: playwright-cli press Escape
# verify the canvas is really clickable before asserting a click failed:
# document.elementFromPoint(cx,cy) === targetCell  (else a curtain/overlay is intercepting)
```

A click intercepted by the curtain returns success from playwright-cli and leaves no error, so a tester concludes 'cell selection is broken in the editor' and files a false defect. Any scenario that opens a menubar menu and then interacts with the canvas hits this.

Evidence: Report editor 26.08 (11.6.0800.00662), QA-BCDA8653-Category-Revenue. Opened the View menubar (.menu-item-name:has-text('View')) then pressed Escape. The menu closed VISUALLY but left its backdrop '.mstrd-DossierViewCurtain.mstrd-DossierViewCurtain--transparent' mounted over the whole canvas. Every subsequent 'playwright-cli click .ag-cell' then reported SUCCESS but produced no selection (no ag-cell-focus / ag-cell-range).

## Toolbar span.save-btn on an ALREADY-SAVED report is defective: it reopens the Save-As dialog with a stale 'New Report' name and the Save-in folder reset to root. Use File > Save for an in-place save.

```text
# in-place save (26.08): File > Save -> commit .mstrmojo-Button.okBtn -> assert POST /api/model/reports/<id>/instances/save => 201
playwright-cli click 'div.menu-item-name:text-is("File")'; playwright-cli click '.mstrd-MenuItem.mnu-dSave'
```

Evidence: Library 26.08 (11.6.0800) report editor on tec-l-1183620, saved report RPT_MultiPanelLayout.

## Toggling a report-editor panel OFF is safe; RE-ENABLING the Filter, Themes or Format panel (or opening the FILTER tab) can hit the React TDZ crash and lose all unsaved work. Save before re-enabling any panel.

```text
# crash signature: "Cannot access 'Y3' before initialization" from theme chunk 34297.*.js; grid unmounts
const dead=/Application Error|React has failed to render/.test(document.body.innerText||'');
```

Evidence: Library 26.08 (11.6.0800) report editor; reproduced on re-enabling Filter, Themes and Format panels and on opening the FILTER tab.

## File > Save As... is a ONE-click commit whose dialog embeds User Comments inline -- it does NOT have the separate .mstrmojo-Button.okBtn User-Comments step that File > Save requires

```text
playwright-cli fill 'input.mstrmojo-SaveAsEditor-nameInput' '<NewName>'
// commit button (skip the 0x0 phantom Cancel):
// [...document.querySelectorAll('.mstrmojo-Button')].filter(e=>e.getBoundingClientRect().width>0 && e.textContent.trim()==='Save')
// => .mstrmojo-Button.mstrmojo-WebButton.hot.okButton
// assert burst: saveAs => 201, POST /api/library => 204 x2
```

The two commit paths are asymmetric — do not copy the File > Save recipe onto Save As. `File > Save` needs the second click on the separate User Comments `.mstrmojo-Button.okBtn` (above); `Save As` does not, because its Save Report dialog embeds the User Comments textarea inline. Waiting for an okBtn that never mounts reads as a hung Save As.

Evidence: On RPT_MultiPanelLayout (11.6.0800.00662), File > 'Save As...' opens a SINGLE 'Save Report' mstrmojo dialog that already embeds the User Comments textarea inline, plus Name / Description / Certified Report / Set as Template / 'Save in' folder combo (pre-populated to the source folder BCIN-8324).

## Resume / Data-Retrieval-Paused detection: the resume control is an unlabelled `span[role=button].single-icon-library-resume` (NOT a `<button>`), its PRESENCE is the paused signal, and the 'Loading Data...' label is a stale phantom

A saved report reopened at /edit comes back PAUSED even if saved with data live (0 `.ag-cell` until Resume is clicked) — re-click resume on each editor open. The control has NO aria-label/title/text (searches for 'Resume' return zero); match the class. It is a span, so `closest('button')` / button-only queries miss it — index it among `.report-toolbar [role=button]`. Do NOT gate on the `Loading Data...` label (`.mstrmojo-Label.mstrWaitMsg`): after a metric edit it stays visible while the report is paused and idle, so a visibility-wait hangs forever. The reliable 'paused' signal is: `span.single-icon-library-resume` exists.

```text
playwright-cli --raw eval '() => !!document.querySelector("span.single-icon-library-resume")'   # true == paused
playwright-cli --raw eval '() => [...document.querySelectorAll(".report-toolbar [role=button]")].map((s,i)=>({i, cls:(s.className||"").split(" ").find(c=>c.startsWith("single-icon"))||""}))'
# order: undo, redo, ?, re-execute, resume(idx 4), prompt, ... -> click the enclosing div.btn-wrapper (real pointer)
# enabled-state on siblings: /disabled/.test(icon.className) ; then gate on real data: .ag-cell count > 0
```

Evidence: RPT_ColMetricAllDataTypes and 'Custom-group grid' opened at /edit, Library 26.07/26.08 tec-l-1183620. A grid rendered 0 `.ag-cell` while 'Data Retrieval Paused' showed; clicking the resume span rendered 36 `.ag-cell` / 9 `.ag-header-cell`. `el.closest('button') === null` for the resume icon. Misreading the phantom label led to a false 'query hangs >7min' diagnosis.

## A report referencing a server-missing font opens the editor behind a blocking 'Missing Font' ant-modal that silently swallows the File-menu gesture; the ONLY signal is `elementFromPoint` at the menubar returning `.ant-modal-wrap`

The modal sits over the menubar: a real-pointer click at the File `.mstrd-DropDown` coords reports success yet the menu never opens, with no error. It re-appears on EVERY editor open (the Save-As copy inherits the base's font formatting), so dismiss it after each editor navigation.

```text
playwright-cli --raw eval '() => { const w=document.querySelector(".ant-modal-wrap"); return w ? w.innerText.replace(/\s+/g," ").slice(0,60) : null; }'  # => 'Missing Font ...'
playwright-cli click '.ant-modal .ant-btn-primary'   # OK
# gate the menubar on hit-testing, NOT the click's exit code:
playwright-cli --raw eval '() => { const e=document.elementFromPoint(80,20); return {cls:String(e.className), txt:e.innerText.trim().slice(0,10)}; }'
# blocked => cls 'ant-modal-wrap ...' ; clear => cls 'menu-item-name', txt 'File'
```

Evidence: opening subtotals_pageby_biweb and its copy RPT_BCIN8337_WithPageByStructure (Monotype Corsiva -> Dancing Script fallback), Library 26.07 report editor. Analogous to the curtain-swallows-clicks findings above.

## Clicking the 2nd (unlabelled, empty-innerText) `.ant-tabs-tab` in the editor's left panel crashes the editor to 'Application Error - React has failed to render' and loses ALL unsaved template edits; save incrementally

The tab right of EDITOR has empty innerText and is easy to hit while probing for the FILTER funnel; clicking it throws 'ReferenceError: Cannot access Y3 before initialization' from a lazy chunk and unmounts the grid (`.ag-root` gone). One page reload recovers (unsaved edits are NOT recoverable), so do not batch a long scale-up behind a single terminal Save.

```text
// never blind-click .ant-tabs-tab by index. Detect the crash before trusting any assertion:
const dead=/Application Error|React has failed to render/.test(document.body.innerText||'');
// recover: playwright-cli goto <editor url>  ; mitigate: Save after each batch (File > Save -> .okBtn; not span.save-btn, see below)
```

Evidence: RPT_ColMetricsLargeScale, Library 26.07 report editor, chunk 34297.0c917b0388ffe767.js. Sibling to the FILTER-tab TDZ crash finding above.

## The report editor cannot be entered by URL: a direct goto to `/K53--K46/edit` renders 'Server Error'; load the VIEW url first, wait for `.ag-cell`, then click Edit

After a browser crash the Library SPA can also restore a DIFFERENT last-viewed object on goto, so assert the report name/URL after navigating.

```text
playwright-cli goto '.../app/<proj>/<report>'   # view first, wait for .ag-cell > 0
playwright-cli click '[data-feature-id="navbar-authoring-enter"]'   # then enter edit mode
# assert: location.href ends /edit AND REPORT OBJECTS is populated
```

Evidence: fixture repair, Library 26.07 tec-l-1183620.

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
