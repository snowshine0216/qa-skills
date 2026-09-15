**Purpose:** Verified workflows for creating and configuring reports in Library report editor — blank template creation, object placement, view filter, save dialog, and sort.
**Related:** [./report-editor.md](./report-editor.md), [./consumption-view.md](./consumption-view.md), [../../interaction-skills/waits.md](../../interaction-skills/waits.md), [../../interaction-skills/dropdowns.md](../../interaction-skills/dropdowns.md)

This file is the **entry point**: the end-to-end authoring workflows below are the core flow. The
deeper specifics gathered from live runs — save/Save-As mechanics, prompts, the object browser, Data
Explorer, filters, export macros — live in the sibling [`./report-authoring/`](./report-authoring/README.md)
sub-folder, indexed by [`./report-authoring/README.md`](./report-authoring/README.md).
## Object-browser Columns tool panel only renders 1 entry until its 'Columns' side-button is clicked; must open the panel before counting/asserting available columns.

```text
const col = Array.from(document.querySelectorAll('.ag-side-button-button')).find(b => b.textContent.trim() === 'Columns'); col.click(); // then read .ag-column-select-column (7). Locked col: .ag-column-select-column-readonly + input.disabled + wrapper 'ag-checked ag-disabled'
```

Evidence: In the report-editor object browser (ag-Grid, .ag-root index 0), the ag side bar can be PRESENT (.ag-side-bar exists) while the Columns tool panel is COLLAPSED. In that collapsed state only ONE .ag-column-select-column renders (Name), so a naive query returns columnSelectCount=1 and would falsely conclude 'only 1 column is offerable'. After clicking the side-button `.ag-side-button-button` whose text is 'Columns', the tool panel opens (.ag-tool-panel-wrapper:not(.ag-hidden)) and all 7 .ag-column-select-column entries render (Name/Type/Owner/Access granted/Creation Time/Modification Time/Description).
## Report Editor object-browser default column set (localStorage null, admin ai-admin-1): Owner is VISIBLE here, contradicting the earlier scenario-06 probe where Owner was HIDDEN. Only Description still diverges from the design contract (design=hidden, observed=visible).

```text
Array.from(document.querySelectorAll('.ag-column-select-column')).map(c=>({t:c.innerText.trim(),checked:!!c.querySelector('.ag-checkbox-input-wrapper.ag-checked'),readonly:c.classList.contains('ag-column-select-column-readonly')})) // requires the Columns side-button opened first: click '.ag-side-buttons .ag-side-button:first-child button'
```

Evidence: scenario-29, RPT_MixedTypes report editor, localStorage 'mstr.report.objectBrowserGridColumnOptions' cleared + confirmed null. Object-browser ag-Grid Columns tool panel checkbox states read directly from DOM (.ag-column-select-column + .ag-checkbox-input-wrapper.ag-checked). Default VISIBLE = Name(locked/readonly), Type, Owner, Modification Time, Description; HIDDEN = Access granted, Creation Time.
## Disambiguate the report grid from the object browser by the *k<vizKey>* ancestor id (or col-id shape), never by .ag-root index or by non-emptiness — while paused the grid is empty and the object browser is not.

```text
const gridFor=(KEY)=>[...document.querySelectorAll('.ag-root')].find(r=>{let n=r;while(n){if((n.id||'').includes('*k'+KEY+'*'))return true;n=n.parentElement;}return false;});
// object-browser tell: .ag-header-cell[col-id='name'|'type'|'dateModified'|'description']
```

Evidence: In the Library report editor at /K53--K46/edit the two visible .ag-root nodes are NOT interchangeable and the 'decoy' is identifiable, not merely positional. Index 0 is the ALL OBJECTS object browser: col-ids are name/type/dateModified/description with localized headers 名称/类型/修改时间/描述 and rows like 实体/度量 of type 'Shortcut'. Index 1 is the report grid, and only IT has an ancestor id matching /\*k([A-Z0-9]+)\*/ (here *lK36*kKFDA44F8A46D3E8CDC0DA87ADEADC8265*x1*t...). While Data Retrieval was paused, index 1 reported 0 headers and 0 rows while index 0 still reported 4 headers and 12 rows — so a naive 'first non-empty .ag-root' heuristic selects the object browser and reads folder metadata as if it were report data.
## Report-editor page-by selector boxes are RESUME-GATED, not absent: .mstrmojo-ReportPageBySelector-Box renders 0 while Data Retrieval is Paused and the full set once resumed — so page-by IS interactively drivable in /edit, and a 0-count read taken before resume is a false negative.

```text
// WRONG: probing page-by before resuming yields 0 and reads as 'editor has no page-by UI'
// document.querySelectorAll('.mstrmojo-ReportPageBySelector-Box').length  // => 0 while paused

// RIGHT: resume FIRST (toggle - exactly one click), then probe
const s=document.querySelector('.single-icon-library-resume');
s.closest('.btn-wrapper').setAttribute('data-qa-resume','1');
// playwright-cli click '[data-qa-resume="1"]'   <-- selector click, never raw x/y
// then, after ~20s:
[...document.querySelectorAll('.mstrmojo-ReportPageBySelector-Box')]
  .map(e => (e.innerText||'').trim().replace(/\n/g,' = '));
// => ['Category = 总数', '商品子类 = 总数', '年份 = 总数']
```

Evidence: RPT_BCIN8337_WithPageByStructure (260E450A1549C425E656D99543105AB6) at /K53--K46/edit. Immediately after navigation the probe returned {pagebyPanel:true, pagebyBoxes:0} while Data Retrieval was PAUSED (.single-icon-library-resume present, grid .ag-root[1] empty). After exactly ONE click on the .btn-wrapper enclosing the resume icon, the SAME probe returned 3 visible .mstrmojo-ReportPageBySelector-Box widgets (Category / 商品子类 / 年份, each showing 总数) and the grid rendered 9 rows. So the count of 0 was an artifact of the paused state, not a property of the editor surface.
## Stage-5 object records capture only what was rendered in one virtualized window - their row COUNTS are as unreliable as their locale-bound col-ids, and both must be re-derived live before they are used to pick a sort oracle.

```text
// Establish true scale from the sort extremes, not from a rendered-row count:
// 客户 (ID) 降序 -> row-index 0 carries id 10000
// 客户 (ID) 升序 -> row-index 0 carries id 1
// => 10000 rows, NOT the 86 the Stage-5 record claims.
// Re-derive col-ids from the live leaf header row every time:
Object.fromEntries([...g.querySelectorAll('.ag-header-cell')]
  .map(c => [(c.innerText||'').trim(), c.getAttribute('col-id')]));
```

Evidence: The Stage-5 creation record output/qa-browser-test/an earlier run/objects/Multi-form-attribute grid/result.json states '86 rows' and even argues the point in its notes ('The dispatch base description said 73 rows; the base actually renders 86 data rows'). Executing the same object 658726ECDA4FEFBBEE3DE1B7876C4A9E in the report editor after Resume Data Retrieval, the grid holds 10000 rows: sorting 客户 (ID) 降序 puts id 10000 at row-index 0 and 客户 (ID) 升序 puts id 1 at row-index 0. Stage-5 also recorded ASCII col-ids (customer0/customer0_1/customer0_2/revenue1) which return zero hits in the zh-CN session, where they are 客户 percent-encoded as %E5%AE%A2%E6%88%B70 / _1 / _2 and %E6%94%B6%E7%9B%8A1.
## The report editor's axis-zone labels ('行 (N)' / '列 (N)' / '度量 (N)') and the status bar '<N> 行，<M> 列' are independent, locale-stable structural oracles for row-attribute count and grid size — cheaper and less failure-prone than parsing the ag-Grid.

```text
// axis occupancy without touching the grid:
[...document.querySelectorAll('.mstrmojo-ReportEditor, [class*=dropzone]')]; // visual zones read '行 (0)', '列 (1)', '度量 (5)'
// status bar: bottom-left text '1 行，5 列'  => rowCount, colCount
// cross-check against the vizKey-scoped grid before trusting either:
const g=[...document.querySelectorAll('.ag-root')].find(r=>{let n=r;while(n){if((n.id||'').includes('*kKFDA44F8A46D3E8CDC0DA87ADEADC8265*'))return true;n=n.parentElement;}return false;});
```

Evidence: On RPT_ColMetricsNoRowAttr the report editor exposes two structural oracles that need no grid parsing and no sort: the editor axis zones render their occupancy inline as '分页依据 (0)' / '行 (0)' / '列 (1)' / '度量 (5)', and the editor status bar bottom-left renders '1 行，5 列'. Both agreed exactly with the vizKey-scoped DOM read (0 row attributes, 1 .ag-row, 5 .ag-header-cell, 0 group rows, 0 spanned cells, 0 pinned rows). The 行 (0) zone is what proves 'no attributes on rows' is a genuine authored fixture property rather than a rendering artifact of the paused state.
## report-authoring.md says the ALL OBJECTS right-click -> 'Add to Rows' path is the reliable one under playwright-cli (trusted input) and the React onDoubleClick prop is only a synthetic-CDP fallback. On Library 26.08 the opposite held: `playwright-cli click '.object-item-container[aria-label="Attribute, Category."]' right` opened NO context menu at all (.ant-dropdown and .mstrmojo-ui-Menu both 0 visible; only the report menubar File/Format/View/Help rows matched a generic [role=menuitem] probe, which reads like a menu opened with the wrong contents). The documented React onDoubleClick fallback worked FIRST TRY for both an attribute (-> Rows) and a metric (-> Metrics), so it should be the default path, not the fallback.

```text
# right-click yields NOTHING on 26.08 - assert before trusting it
playwright-cli click '.object-item-container[aria-label="Attribute, Category."]' right; sleep 4
playwright-cli --raw eval '() => ({dd:[...document.querySelectorAll(".ant-dropdown")].filter(e=>e.offsetHeight>0).length, mojo:[...document.querySelectorAll(".mstrmojo-ui-Menu")].filter(e=>e.getBoundingClientRect().height>10).length})'
# => {dd:0, mojo:0}

# WORKS first try (attribute -> Rows, metric -> Metrics):
playwright-cli --raw eval '() => { const e=document.querySelector(".object-item-container[aria-label=\"Attribute, Category.\"]"); const pk=Object.keys(e).find(k=>k.startsWith("__reactProps$")); e[pk].onDoubleClick({preventDefault(){},stopPropagation(){},currentTarget:e,target:e,detail:2}); }'
# verify: .object-card-item-unit chips -> ["Category"], then ["Category","Metric Names","Revenue"]

# panel search placeholder is SCOPE-DEPENDENT: 'Search MicroStrategy Tutorial...' at project root,
# 'Search Attributes...' / 'Search Metrics...' after entering a shortcut - re-read it, never hardcode.
```

Evidence: an earlier run run 20260728T100433Z-e4466533, unit RPT_Subscribable, Library 26.08 (tec-l-1183620) report editor at 1680x1050, playwright-cli v1.60 on Node v25.8.1
## Create New > Report flyout stays left-adjacent to the parent menu (flyout.right 1471 vs menu.x 1470) on Home and Browse Folders after the folder-refresh change; it is not clipped or detached.

```text
const wrap=[...document.querySelectorAll('.mstrd-CreateDossierDropdownMenuContainer-text-wrapper')].find(e=>e.textContent.trim()==='Report');
const r=wrap.getBoundingClientRect();
// real-pointer click at {x: r.x+r.width*0.3, y: r.y+r.height/2} — JS click no-ops
const fly=document.querySelector('.mstrd-CreateDossierDropdownMenuContainer-report-submenu').getBoundingClientRect();
const menu=document.querySelector('.mstrd-DropdownMenu-main').getBoundingClientRect();
// aligned when Math.abs(fly.right-menu.x)<=2 && fly.y===reportRow.y && fly.width>20
```

Evidence: On Home and Browse Folders, a real-pointer click at left+30% of .mstrd-CreateDossierDropdownMenuContainer-text-wrapper own-text Report (1530,168 at 1680x1050) opened .mstrd-CreateDossierDropdownMenuContainer-report-submenu at x=1211-1471 y=153 w=260 h=266 beside parent .mstrd-DropdownMenu-main at x=1470-1670 y=47. Gap horiz=0 overlapY=true; menuClipped/flyoutClipped/detached all false. Leaves Report / Freeform SQL Report / Python Query Report each had offsetHeight>0 and elementFromPoint hitOk. Create control stayed in the navbar (Home x=1534, Browse Folders x=1571). Authoring stayed closed (href /app, no .ant-modal.mstrd-dossier-creator-wrapper). Closed the menu by clicking navbar-create-new again, not Escape.
## In the Library Freeform SQL Mapping panel, clicking 'Create a Freeform Attribute' only enters create-mode: the object cell stays placeholder 'Create a freeform attribute' (.fsre-mapping-search-container.create-mode) and toolbar Save (.single-icon-common-save-normal) stays disabled. Completing the mapping requires typing a name into the mapping .ant-select search input and pressing Enter. After Enter, Form and Data Format columns appear (ID / Text) and Save enables only once every column has a named object.

```text
playwright-cli click '.fsre-mapping-preview-panel .ant-select'
playwright-cli click "getByRole('button', { name: 'Create a Freeform Attribute' })"
# still placeholder — NOT done:
# .fsre-mapping-search-container.create-mode ; Save remains .disabled
playwright-cli click '.fsre-mapping-search-container.create-mode .ant-select'
playwright-cli --raw eval '() => { document.querySelector(".fsre-mapping-search-container.create-mode input").focus(); return document.activeElement.className; }'
playwright-cli type "FFSQL_Cat_ID"
playwright-cli press Enter
# Form/Data Format appear; Save enables after every row is named
```

Evidence: an earlier run Stage 5 RPT_Ffsql_001 on tec-l-1183620 Library Freeform SQL editor; screenshots 007-after-create-attr-1.png 012-named-first-attribute.png 013-mappings-complete-save-enabled.png
## Library Freeform SQL editor DB combo is .fsre-dbRole-selector-dropdown. The default selected instance 006-MSTRDemoSQLDB fails Execute SQL with 'Database error connection' / 'Failed to execute SQL due to the complexity.' Searching the combo for Tutorial and picking Tutorial Postgres runs SELECT CATEGORY_ID, CATEGORY_DESC FROM LU_CATEGORY (4 rows: Books/Electronics/Movies/Music). The combo is virtualized; type into .fsre-dbRole-selector-dropdown input.ant-select-selection-search-input rather than scrolling.

```text
playwright-cli click '.fsre-dbRole-selector-dropdown'
playwright-cli --raw eval '() => { document.querySelector(".fsre-dbRole-selector-dropdown input.ant-select-selection-search-input").focus(); return {focused:true}; }'
playwright-cli type "Tutorial"
# options: TutorialMDX, Tutorial Postgres — pick Tutorial Postgres (SQL), not TutorialMDX
playwright-cli click '.ant-select-item-option:has-text("Tutorial Postgres")'
playwright-cli click 'button.mini-toolbar-action-btn:has-text("Execute SQL")'
```

Evidence: an earlier run Stage 5 RPT_Ffsql_001 on tec-l-1183620; screenshots 009-after-execute-sql.png 010-db-tutorial-postgres.png 011-execute-tutorial-postgres.png
## RPT_MultiQual_001 consumption execute 500s (cloned ID qualifications). Dismissing the unknown-error MessageBox OK navigates the tab to Library home. Recover with tab-new of the /edit URL rather than retrying consumption or treating OK as logout.

```text
playwright-cli tab-new 'https://<host>/MicroStrategyLibrary/app/<projId>/19428C7F7D4AD9C7738449A11C7E973A/edit'
# poll [aria-label="Shortcut, Attributes."] and .ant-tabs-tab-btn .tab-icon.filter-icon
# do NOT click MessageBox OK expecting to stay on the report; it rewrites the tab to /app
```

Evidence: an earlier run scenario-02; screenshot 003-consumption-unknown-error.png. Committed-search open of RPT_MultiQual_001 landed consumption /K53--K46 with .mstrd-MessageBox 'Notification An unknown error has occurred.' C3: POST /api/model/reports/<oid>/instances 500 errorCode 8004cb04 Document Execution / Job 5806 / -2147212797; GET type=55 404. Clicking MessageBox OK (.mstrd-ActionLinkContainer) replaced that tab with /MicroStrategyLibrary/app (report URL gone). tab-new .../<oid>/edit then hydrated ALL OBJECTS and FILTER.
## A prompted report's consumption PromptEditorContainer overlay intercepts navbar-authoring-enter; enter authoring via the /edit URL instead of Apply-then-Edit.

```text
playwright-cli goto 'https://<host>/MicroStrategyLibrary/app/<projId>/<reportId>/edit'
# wait .ant-tabs-tab-btn .tab-icon.filter-icon and /Data Retrieval Paused/
# do NOT click navbar-authoring-enter while .mstrd-PromptEditorContainer-overlay is present
```

Evidence: Product sales1 consumption .../1C4ED59D8140F80760839EB433F42B5A/K53--K46 mounted .mstrd-PromptEditorContainer (Latitude/Longitude/Select a date). playwright-cli click [data-feature-id=navbar-authoring-enter] timed out: .mstrd-PromptEditorContainer-overlay intercepts pointer events. goto .../1C4ED59D8140F80760839EB433F42B5A/edit opened paused authoring; FILTER Report Filter hydrated with nested Set Qualifications.
## File > New Report in the report editor creates a blank isNew report and does not open Select Template; use Library home Create New > Report for the template picker.

```text
playwright-cli click '[data-feature-id=navbar-create-new][aria-label=Create New]'; # then real-pointer left+30% of .mstrd-CreateDossierDropdownMenuContainer-text-wrapper text Report; then item.click() on submenu title Report; wait .ant-modal.mstrd-dossier-creator-wrapper input[aria-label=Search Input]
```

Evidence: Report editor File > New Report (data-feature-id=report-authoring-menubar-file-new-report) skipped the Select Template modal and navigated this tab to /app/<proj>/05B202B9999F4C1AB960DA6208CADF3D/edit?isNew=true titled Blank Report. Create New from Library home (navbar-create-new, Report text-wrapper left+30%, then submenu Report JS click) opened .ant-modal.mstrd-dossier-creator-wrapper with Search Input and .template-item tiles.
## Ordinary Edit is a new paused instance: newDocumentInstance=true plus excludeData=true; that is isSeamlessEditing false.

```text
POST .../instances?newDocumentInstance=true... => 201
GET .../instances/<id>?excludeData=true&checkPrompted=true => 200
!!document.querySelector('span.single-icon-library-resume') // paused
```

Evidence: After primary Edit face click, network DELETE /api/documents/<oid>/instances/<consumptionInst> 204 then POST /api/model/reports/<oid>/instances?newDocumentInstance=true&isNewReport=false&useDocumentInstance=true 201, then GET .../instances/<newInst>?excludeData=true&checkPrompted=true 200. Editor showed span.single-icon-library-resume and vizKey-scoped grid 0 cells.
## Ordinary Edit is the navbar-authoring-enter face; the sibling edit-nav-arrow caret is the dropdown and must not be clicked for non-seamless Edit.

```text
playwright-cli click '[data-feature-id=navbar-authoring-enter]'
# NOT .icon-v-down.edit-nav-arrow (dropdown; both share aria-label=Edit)
```

Evidence: Consumption Edit is a split control in .edit-nav-item-inner: primary face DIV[data-feature-id=navbar-authoring-enter].mstr-nav-icon.icon-info_edit 25x25 aria-label=Edit, then .edit-nav-divider, then caret DIV.icon-v-down.edit-nav-arrow 24x25 also aria-label=Edit. Clicking the face (not the caret) navigated this tab to .../K53--K46/edit.
## Ordinary Edit on unprompted RPT_FlatGrid is a new paused instance (newDocumentInstance=true plus excludeData=true); saved template chips load while Resume stays unclicked and prompts stay unmarked.

```text
playwright-cli click '[data-feature-id=navbar-authoring-enter]'
# NOT .icon-v-down.edit-nav-arrow and NOT Edit with current selections
# Oracle: POST .../instances?newDocumentInstance=true => 201; GET .../instances/{id}?excludeData=true => 200; span.single-icon-library-resume present; zero PUT renderMode; vizKey cells 0; EDITOR chips Year/Call Center/Region + five metrics.
```

Evidence: On unprompted Save As copy RPT_FlatGrid 8737134C9949032C8EEDDB9BB4D7DAC3 consumption (234 .ag-cell, 33 Rows 5 Columns, headers Year Call Center Region Cost Revenue Profit DMCost111 DMCost2), clicked [data-feature-id=navbar-authoring-enter] without expanding .icon-v-down.edit-nav-arrow. URL gained /K53--K46/edit. DELETE consumption instance 5202C23A45477CB1D913BFA859A254E9 204, POST /api/model/reports/8737134C9949032C8EEDDB9BB4D7DAC3/instances?newDocumentInstance=true&isNewReport=false&useDocumentInstance=true 201, GET .../instances/7676FE71A54043451DD6AD96778BFD30?excludeData=true&checkPrompted=true 200 twice. Zero PUT renderMode. Editor title RPT_FlatGrid (Editing); span.single-icon-library-resume present; Data Retrieval Paused; vizKey cells 0; .mstrPromptEditor absent. Template chips Year, Call Center, Region, Metric Names, Cost, Revenue, Profit, DMCost111, DMCost2 (Rows (3)/Columns (1)/Metrics (5)). No Server Error / empty page / 404 page. Did not click Resume. Did not File > Save. Did not choose Edit with current selections.
## Appending /edit to a live prompted-report consumption URL opens a new paused Report Editor on the saved base (newDocumentInstance=true, excludeData=true); Resume re-prompts with Selected:(none) and does not carry consumption view-filter/sort/totals.

```text
playwright-cli tab-new '<consumptionUrl>/edit'; wait span.single-icon-library-resume AND /Data Retrieval Paused/; tag .btn-wrapper then playwright-cli click '[data-qa-resume=1]'; oracle .mstrPromptEditor Selected:(none) not consumption live answers; Apply executes Cost grand total without VIEW FILTERS Electronics. NEVER click [data-feature-id=navbar-authoring-enter] or .icon-v-down.edit-nav-arrow for this path.
```

Evidence: On Save As copy RPT_NormalObjectPrompt 0C8EF0EE9F4988A505BC08B2A2E1D2DD, consumption /K53--K46 held persist-list VIEW FILTERS Category Electronics, Cost Sort Ascending Computers $394,836 first, Show Totals Total $4,909,404 (7 Rows). tab-new of that same URL with /edit appended (did not click navbar-authoring-enter or Edit with current selections) opened a paused Report Editor: span.single-icon-library-resume, Data Retrieval Paused, POST .../instances?newDocumentInstance=true => 201, GET .../instances/03EEF99C244A26328C6A22A0B3BC61F6?excludeData=true => 200, zero renderMode 204, zero instances/save. Resume then raised .mstrPromptEditor Selected:(none) Available: Category Subcategory Region Northeast. Apply of that saved default executed vizKey grid Cost-only $7,253,683 Rows (0), no Electronics view filter, no Cost-asc Computers, no Total $4,909,404. Sibling consumption tab still had the 7-row persist-list. Did not File > Save onto source 3F1269F1174613C42C4853BE491D0F98.
## Ordinary Edit via navbar-authoring-enter on a prompted Library report is a new paused excludeData instance; consumption VF/sort/totals are not carried.

```text
playwright-cli click '[data-feature-id=navbar-authoring-enter]'
# NOT .icon-v-down.edit-nav-arrow
# oracle: DELETE consumption instance 204; POST .../instances?newDocumentInstance=true 201; GET ...?excludeData=true&checkPrompted=true 200; span.single-icon-library-resume; FILTER View Filter empty
```

Evidence: On Save As copy RPT_NormalObjectPrompt 0C8EF0EE9F4988A505BC08B2A2E1D2DD after persist-list (VIEW FILTERS Category Electronics, Cost asc Computers $394,836 first, Total $4,909,404, 7 Rows) clicking [data-feature-id=navbar-authoring-enter] (not .icon-v-down.edit-nav-arrow) DELETE /api/documents/<oid>/instances/6D808B1F9743DA654348B294FD88F5AB 204, POST /api/model/reports/<oid>/instances?newDocumentInstance=true&isNewReport=false&useDocumentInstance=true 201, GET .../instances/F686E4C497404195250F668728B7FE89?excludeData=true&checkPrompted=true 200. Zero PUT renderMode. Editor URL .../K53--K46/edit, span.single-icon-library-resume present, Data Retrieval Paused, vizKey cells 0. Axis Rows (1) object prompt (category subcategory) not Category+Subcategory. FILTER View Filter pane empty (no Electronics chip). GET type=55 404 then type=3 200. Did not File > Save.
## After a live prompted instance exists, Edit with current selections is isSeamlessEditing: PUT renderMode 204 on the same instance, answers stay loaded (no .mstrPromptEditor), and data retrieval stays on (pause present, resume absent).

```text
playwright-cli hover '.icon-v-down.edit-nav-arrow'
# tag .mstrd-EditItemContainer 'Edit with current selections' (caret may unmount)
playwright-cli click '[data-qa-current-sel="1"]'
# oracle: URL gains /edit in place; PUT .../instances/{id}/renderMode 204; .mstrPromptEditor absent; span.single-icon-library-resume absent; [data-feature-id=report-authoring-toolbar-pause] present; Last Updated unchanged
```

Evidence: On Save As copy RPT_NormalObjectPrompt 0C8EF0EE9F4988A505BC08B2A2E1D2DD consumption /K53--K46 (no /edit) already had a live executed instance (promptVis false, 7 Rows VIEW FILTERS Category Electronics, Cost asc Computers $394,836 first, Total $4,909,404, Last Updated 09/10/2026 7:46:02 PM). Hover .icon-v-down.edit-nav-arrow opened one-item .mstrd-EditItemContainer 'Edit with current selections' and unmounted the caret. Clicking it navigated this tab to .../K53--K46/edit. PUT /api/dossiers/0C8EF0EE.../instances/2880971F8A450D20A85858AA4CD72C7B/renderMode => 204 twice. Zero excludeData=true. Same instance id on GET checkPrompted=true 200. .mstrPromptEditor absent; span.single-icon-library-resume absent; [data-feature-id=report-authoring-toolbar-pause] present; Data Retrieval Paused text false; vizKey cells 22 with the same 7-row Cost-asc grid; Last Updated unchanged. Did not click navbar-authoring-enter. Did not File > Save onto source 3F1269F1174613C42C4853BE491D0F98.
## From a live prompted-report consumption URL, appending /edit still opens a new paused Report Editor on the saved base (newDocumentInstance=true, excludeData=true) even when this lane's leftover My Library instance holds persist-list deltas; Resume re-prompts Selected:(none) and does not carry view-filter/sort/totals.

```text
playwright-cli tab-new '<consumptionUrl>/edit'; wait span.single-icon-library-resume AND /Data Retrieval Paused/; tag .btn-wrapper then playwright-cli click '[data-qa-resume=1]'; oracle .mstrPromptEditor Selected:(none) not consumption live answers; Apply executes Cost grand total without VIEW FILTERS Electronics. NEVER click [data-feature-id=navbar-authoring-enter] or .icon-v-down.edit-nav-arrow for this path.
```

Evidence: Lane qa-an earlier run-w1 as ai-admin-1 reopened Save As copy RPT_NormalObjectPrompt 0C8EF0EE9F4988A505BC08B2A2E1D2DD in consumption /K53--K46 (no /edit) via committed search. Leftover My Library instance skipped .mstrPromptEditor and kept persist-list VIEW FILTERS Category Electronics, Cost ASC Computers $394,836 first, Total $4,909,404 (7 Rows), Last Updated 09/10/2026 7:46:02 PM. Copied that URL and tab-new appended /edit (did not click navbar-authoring-enter or Edit with current selections). New paused Report Editor: span.single-icon-library-resume, Data Retrieval Paused, POST .../instances?newDocumentInstance=true => 201 instance 29A4601E7E4AAA6A58B087BEA51D6892, GET excludeData=true => 200, zero renderMode 204, zero instances/save. Resume raised .mstrPromptEditor Selected:(none) Available Category Subcategory Region Northeast. Apply of that saved default executed vizKey grid Cost-only $7,253,683 Rows (0) with no Electronics view filter, no Cost-asc Computers, no Total $4,909,404. Sibling consumption tab still held the 7-row persist-list. Did not File > Save onto source 3F1269F1174613C42C4853BE491D0F98.
## After the Edit caret hover, click only visible .mstrd-EditItemContainer; a parent whose innerText includes the dropdown label fires ordinary Edit (new paused excludeData instance) instead of seamless renderMode.

```text
playwright-cli hover '.icon-v-down.edit-nav-arrow'; playwright-cli click '.mstrd-EditItemContainer'; // NOT navbar-authoring-enter and NOT mstrd-EditNavItemContainer wrapper
```

Evidence: Hover .icon-v-down.edit-nav-arrow opened a one-item menu. First click tagged a node whose innerText was Edit with current selections but fired ordinary Edit: POST newDocumentInstance=true 201, GET excludeData=true, DELETE live instance, paused empty Grid View, Resume Data Retrieval visible. Retry tagging only visible .mstrd-EditItemContainer then click PUT renderMode 204 twice on live instance C9DC8FBDCD4A478EB13879B303765835, prompt absent, pause button present, resume absent, 24-row grid retained.
## On a subtotaled Library report, Edit with current selections (caret hover, not navbar-authoring-enter) keeps Show totals visible on the editor grid via PUT renderMode 204.

```text
playwright-cli hover '.icon-v-down.edit-nav-arrow'
# tag .mstrd-EditItemContainer 'Edit with current selections' (caret may unmount)
playwright-cli click '[data-qa-current-sel="1"]'
# oracle: vizKey-scoped .ag-cell text Total|总数; col-id subcategory1 = group total, category60 = grand total; PUT .../instances/{id}/renderMode 204; Last Updated unchanged
```

Evidence: RPT_Subtotaled Save As copy 12D8AE64174181B0FD11D58EE9BE5ED1 consumption /K53--K46 (no /edit) already had Show totals on: 5 Total cells (4 subcategory1 group totals + 1 category60 grand total), visible rows include idx6 Total | 510239.275 and idx13 Total | 4970512.7316, footer 29 Rows, 1 Columns (Last Updated: 09/10/2026 9:03:32 PM). Hover .icon-v-down.edit-nav-arrow opened one-item .mstrd-EditItemContainer 'Edit with current selections' and unmounted the caret. Clicking it navigated this tab to .../K53--K46/edit. PUT /api/dossiers/12D8AE.../instances/8A847C3D3A457ABB7E2993A9D8D61D52/renderMode => 204 twice. Zero excludeData. Editor vizKey grid still 5 Total cells and the same Total | 510239.275 / 4970512.7316 / 949950.2305 rows; Last Updated unchanged; pause present; resume absent. Did not click navbar-authoring-enter. Did not File > Save onto source 6AEC78726846331E768A9FAEC827AA3B.
## Edit with current selections after a consumption Add Attributes After keeps the added row attribute on the editor grid (Rows (2) Category Subcategory) via isSeamlessEditing PUT renderMode 204; ordinary Edit face must not be clicked.

```text
playwright-cli hover '.icon-v-down.edit-nav-arrow'
# tag only .mstrd-EditItemContainer whose innerText is exactly 'Edit with current selections'
playwright-cli click '[data-qa-current-sel="1"]'
# oracle: URL gains /edit in place; newDocumentInstance=false; PUT renderMode 204; .object-card-item-unit includes Subcategory; .template-editor-content includes 'Rows (2) Category Subcategory'
```

Evidence: After adding Subcategory After Category on consumption 0C8EF0EE9F4988A505BC08B2A2E1D2DD, hover .icon-v-down.edit-nav-arrow opened one-item .mstrd-EditItemContainer 'Edit with current selections' and unmounted the caret. Clicking only that container (not navbar-authoring-enter) navigated this tab to .../K53--K46/edit. POST .../instances?newDocumentInstance=false&useDocumentInstance=true => 201 then PUT .../instances/BBCA05E077460381ACC7E19A9A1F099A/renderMode => 204 twice. Zero excludeData. Editor template-editor-content 'PageBy (0) Rows (2) Category Subcategory Columns (1) Metric Names Metrics (1) Cost'; chips Category, Subcategory, Metric Names, Cost; vizKey headers category0/subcategory1/cost2; 7-row Electronics grid Computers $394,836 through Cameras $1,021,946 plus Total. .mstrPromptEditor absent; resume absent; pause button present.
## A leftover Cameras view-filter on RPT_NormalObjectPrompt collapses Cost to one distinct value; Filter Data Setting Remove All Filters then Apply restores the 24-row sort oracle.

```text
playwright-cli click '[data-feature-id=navbar-report-filter]'; playwright-cli click '[aria-label=Setting]'; playwright-cli click "getByRole('menuitem', { name: 'Remove All Filters' })"; playwright-cli click 'button:has-text("Apply")'; // footer 25 Rows, 1 Columns; VIEW FILTERS gone
```

Evidence: Lane qa-an earlier run-w4 as ai-admin-4 opened Save As copy RPT_NormalObjectPrompt 0C8EF0EE9F4988A505BC08B2A2E1D2DD consumption /K53--K46 with leftover VIEW FILTERS Category Electronics AND Subcategory 22:Cameras. Grid was 2 Rows (Cameras $1,021,946 + Total) so Cost had one distinct data value. Filter Data Setting aria=Setting (.icon-pnl_more-options) -> Remove All Filters -> Apply restored 25 Rows, 1 Columns Category/Subcategory/Cost with 24 data rows plus Total $7,253,683 and REPORT FILTERS Region (DESC)=Northeast only. Did not File > Save onto source 3F1269F1174613C42C4853BE491D0F98.
## Edit with current selections keeps a consumption Cost Sort Descending: editor row order matches consumption (Cameras $1,021,946 then Video Equipment $1,009,135) via PUT renderMode 204.

```text
playwright-cli click '.ag-header-cell[col-id=cost2]' right; playwright-cli click 'a.mnu--xtab-sort-desc'; playwright-cli hover '.icon-v-down.edit-nav-arrow'; playwright-cli click '.mstrd-EditItemContainer'; // oracle: vizKey rows[0].cost==='$1,021,946' rows[1].cost==='$1,009,135' and PUT .../renderMode 204
```

Evidence: On Save As copy RPT_NormalObjectPrompt 0C8EF0EE9F4988A505BC08B2A2E1D2DD consumption, Cost header right-click opened .mstrmojo-xtab-menu with icon-only a.mnu--xtab-sort-asc (class on, leftover ASC Literature $58,065 first) and a.mnu--xtab-sort-desc. Clicking a.mnu--xtab-sort-desc reordered 25 rows so first two distinct values were Cameras $1,021,946 then Video Equipment $1,009,135 (Literature $58,065 last data; Total $7,253,683). Hover .icon-v-down.edit-nav-arrow then click visible .mstrd-EditItemContainer 'Edit with current selections' (not navbar-authoring-enter) PUT /api/dossiers/0C8EF0EE.../instances/D6D1A8210446DACD47B7B294C3D7BBD0/renderMode => 204 twice. Editor vizKey grid 25 rows byte-identical to consumption; first two still $1,021,946 / $1,009,135; .mstrPromptEditor absent; resume absent; pause present; Last Updated unchanged 09/10/2026 8:48:18 PM; zero excludeData / instances/save. Did not File > Save onto source 3F1269F1174613C42C4853BE491D0F98.
## On a with-page-by Library report, Edit with current selections (caret hover, not navbar-authoring-enter) keeps the consumption page-by selection visible as the active page in the editor via PUT renderMode 204.

```text
playwright-cli hover '.icon-v-down.edit-nav-arrow'
# tag visible .mstrd-EditItemContainer whose innerText is exactly 'Edit with current selections' (caret may unmount)
playwright-cli click '[data-qa-edit-current="1"]'
# oracle: .mstrmojo-ReportPageBySelector-Box texts still include 'Year 2021'; PUT .../instances/{id}/renderMode 204; pause present; resume absent; Last Updated unchanged
```

Evidence: RPT_WithPageBy Save As copy 3E372AC6B14B4DAB163480B0540ED877 consumption /K53--K46 (no /edit) opened with page-by Category Total / Subcategory Total / Year Total (564 Rows, Total Profit $5,293,624). Drove Year pulldown .mstrmojo-ReportPageBySelector-Box and selected portaled .item text 2021 (not span.sp-highlight). Widgets rebuilt to Year 2021; cells Total $1,740,085 / $11,517,606; footer 204 Rows, 2 Columns (Last Updated: 09/10/2026 9:22:51 PM). Hover .icon-v-down.edit-nav-arrow opened one-item .mstrd-EditItemContainer 'Edit with current selections' and unmounted the caret. Clicking only that container navigated this tab to .../K53--K46/edit. PUT /api/dossiers/3E372AC6.../instances/EA468F5E27454ADC104432961D602E81/renderMode => 204. GET same instance checkPrompted=true 200. Zero excludeData. Editor still shows three .mstrmojo-ReportPageBySelector-Box with Year 2021 (not Total); same 204-row grid and Last Updated; pause present; resume absent; Data Retrieval Paused text false. Did not click navbar-authoring-enter. Did not File > Save onto source 260E450A1549C425E656D99543105AB6.
## The consumption Edit caret menu opens on mouseenter; playwright-cli hover is a no-op if the pointer is already over .icon-v-down.edit-nav-arrow. Move off the caret then back onto it, then click only the visible .mstrd-EditItemContainer.

```text
playwright-cli mousemove 800 400
playwright-cli mousemove 1613 24
# caret unmounts; .mstrd-EditItemContainer 'Edit with current selections' is visible
playwright-cli click '.mstrd-EditItemContainer'
# NOT [data-feature-id=navbar-authoring-enter] and NOT .mstrd-EditNavItemContainer
```

Evidence: On Save As copy RPT_NormalObjectPrompt 0C8EF0EE9F4988A505BC08B2A2E1D2DD consumption, playwright-cli hover .icon-v-down.edit-nav-arrow and click of the caret DIV left caretExp=false and 0 .mstrd-EditItemContainer because the pointer was already over the caret. mousemove 800 400 then mousemove 1613 24 opened one-item .mstrd-DropdownMenu/.mstrd-EditItemContainer 'Edit with current selections' and unmounted the caret. Clicking only .mstrd-EditItemContainer navigated this tab to .../K53--K46/edit. POST .../instances?newDocumentInstance=false 201 then PUT .../instances/2AF44B92EB46A80E84E0719171775D31/renderMode => 204 twice. Zero excludeData. Did not click navbar-authoring-enter.
## Updating a consumption view filter then Edit with current selections keeps FILTER > View Filter on the updated predicate; the pre-update chip is not restored.

```text
playwright-cli click '[data-feature-id=navbar-report-filter]'; click '.icon-pnl_add-new'; Based On Category tick Electronics Done Apply; then Qualification Menu Edit, untick Electronics tick Books, Done Apply. playwright-cli mousemove 800 400; mousemove 1613 24; playwright-cli click '.mstrd-EditItemContainer'; document.querySelector('.ant-tabs-tab-btn .tab-icon.filter-icon').click(); click View Filter tab; oracle .view-filter-tab .filter-expression-predicate text 'Category Books' and /Electronics/.test(vfText)===false.
```

Evidence: Save As copy RPT_NormalObjectPrompt 0C8EF0EE9F4988A505BC08B2A2E1D2DD consumption: persist-list VIEW FILTERS Category (in list Electronics) 7 Rows Total $4,909,404. Qualification Menu Edit reticked Books (unticked Electronics) then .filter-apply-button Apply. Bar became VIEW FILTERS | Category (in list Books) Total $506,490. Hover leave/re-enter .icon-v-down.edit-nav-arrow then click only .mstrd-EditItemContainer Edit with current selections (not navbar-authoring-enter). PUT .../instances/B15FB3DCE748E793BADE66AB98077CA6/renderMode 204 twice; zero excludeData; zero instances/save. FILTER > View Filter .view-filter-tab innerText Filter Data Category Books; Electronics absent; resume absent; pause present; Last Updated unchanged 09/11/2026 8:39:49 AM.
## Consumption header Remove of a row attribute then Edit with current selections keeps that object absent from editor drop-zone chips and the vizKey-scoped grid.

```text
playwright-cli click '.ag-header-cell[col-id=subcategory1]' right; playwright-cli click 'a.mnu--xtab-remove'; # confirm headers Category+Cost only, no subcategory col-id. playwright-cli mousemove 800 400; playwright-cli mousemove 1613 24; playwright-cli click '.mstrd-EditItemContainer'; # oracle: grab template-editor-content-rows/metrics chips and vizKey-scoped .ag-header-cell; Subcategory must be absent; PUT .../instances/<id>/renderMode 204.
```

Evidence: Save As copy RPT_NormalObjectPrompt 0C8EF0EE9F4988A505BC08B2A2E1D2DD consumption: Subcategory header right-click opened .mstrmojo-xtab-menu with a.mnu--xtab-remove not disabled. Click Remove left Category+Cost only (footer 7 Rows -> 2 Rows; headers category0/cost1; cells Books $506,490 and Total $506,490; Subcategory absent). Leave/re-enter .icon-v-down.edit-nav-arrow at 1613,24 opened one-item .mstrd-EditItemContainer Edit with current selections (caret unmounted). Clicked only that container, not navbar-authoring-enter. This tab gained /K53--K46/edit. POST instances?newDocumentInstance=false 201 instance 840625DE7F4B7CC7FFDBBAA9DDC52323; PUT renderMode 204 twice; excludeData 0; instances/save 0. Editor drop-zone chips Rows (1) Category, Columns (1) Metric Names, Metrics (1) Cost; allChips hasSubcategoryChip false; vizKey grid headers Category/Cost cells Books $506,490 Total $506,490; resume false; pause true; prompt absent.
## Consumption header Move is a hover submenu: stepped mousemove onto a.mnu--move-unit, then click a.mnu--move-rows (To Rows) or a.mnu--move-page-by. There is no To Columns when Cost is already on columns.

```text
playwright-cli click '.ag-header-cell[col-id=cost2]' right
# stepped mousemove onto a.mnu--move-unit centre, 10px past, dwell 3-4s
playwright-cli click 'a.mnu--move-rows'  # To Rows
```

Evidence: Consumption Cost header right-click opened .mstrmojo-xtab-menu with a.mnu--move-unit text Move (pop) at 378,406 166x26. A single jump to the item centre does not open the submenu. Stepped mousemove 398/428/461/471 y=419 (~1s apart, last 10px past centre) plus 4s dwell expanded a second .mstrmojo-ui-Menu 168x74 text 'To Rows To Page-by' with a.mnu--move-rows To Rows at 545,417 and a.mnu--move-page-by To Page-by. playwright-cli click 'a.mnu--move-rows' then moved Cost onto rows.
## Consumption Move Cost to Rows survives Edit with current selections: editor axis stays Rows (3) Metric Names with Columns (0) via isSeamlessEditing PUT renderMode 204 on the live instance.

```text
playwright-cli click '.ag-header-cell[col-id=cost2]' right
# stepped mousemove onto a.mnu--move-unit until submenu 'To Rows To Page-by'
playwright-cli click 'a.mnu--move-rows'
# leave caret then:
playwright-cli hover '.icon-v-down.edit-nav-arrow'
playwright-cli click '.mstrd-EditItemContainer'
# expect POST newDocumentInstance=false 201 and PUT renderMode 204 twice; editor .template-editor-content-rows 'Rows (3) Metric Names Category Subcategory' and Columns (0)
```

Evidence: On Save As copy RPT_NormalObjectPrompt 0C8EF0EE9F4988A505BC08B2A2E1D2DD consumption /K53--K46 (no /edit), Cost header col-id=cost2 was on columns. Stepped hover of a.mnu--move-unit then click a.mnu--move-rows moved Cost onto the row axis: cost2 header gone; spanned .ag-cell col-id=0 text Cost parent ag-spanned-cell-wrapper h=175. Leave/re-enter hover .icon-v-down.edit-nav-arrow opened one-item .mstrd-EditItemContainer Edit with current selections (caret unmounted). Clicking only that container (not navbar-authoring-enter, not mstrd-EditNavItemContainer) navigated this tab to .../K53--K46/edit. POST .../instances?newDocumentInstance=false&isNewReport=false&useDocumentInstance=true => 201 instance F78A744E7346D0D8D5AA06AFFB7E43C4; PUT .../renderMode => 204 twice; zero excludeData; zero instances/save. Editor Rows (3) Metric Names Category Subcategory; Columns (0); Metrics (1) Cost; vizKey spanned Cost cell col-id=0 h=175; pause present; resume absent; prompt absent.
## Leftover Cost-on-rows does not block consumption header Remove of Subcategory; Edit with current selections still keeps Subcategory absent with Rows (2) Metric Names Category and Columns (0).

```text
playwright-cli click '.ag-header-cell[col-id=subcategory2]' right; playwright-cli click 'a.mnu--xtab-remove'; # confirm Subcategory gone, Category+Cost remain even when Cost is on rows (no cost2 header). playwright-cli mousemove 800 400; playwright-cli mousemove 1613 24; playwright-cli click '.mstrd-EditItemContainer'; # oracle: chips Rows Metric Names Category, Columns (0), Metrics Cost; hasSubcategoryChip false; PUT .../renderMode 204.
```

Evidence: Lane qa-an earlier run-w2 leftover My Library instance of Save As copy RPT_NormalObjectPrompt 0C8EF0EE9F4988A505BC08B2A2E1D2DD already had Cost on rows (no cost2 header; spanned .ag-cell col-id=0 text Cost) plus Category/Subcategory after scenario-21. Subcategory header col-id=subcategory2 right-click opened .mstrmojo-xtab-menu with a.mnu--xtab-remove not disabled. Click Remove left Category+Cost only (footer 7 Rows -> 2 Rows; headers category1 plus empty col 0/2; cells Electronics $4,909,404 and Total $4,909,404; Subcategory absent). Leave/re-enter .icon-v-down.edit-nav-arrow at 1613,24 opened one-item .mstrd-EditItemContainer Edit with current selections (caret unmounted). Clicked only that container, not navbar-authoring-enter. This tab gained /K53--K46/edit. PUT .../instances/AB9D2680E348DF7CEF80E3A956ACB755/renderMode => 204 twice; excludeData 0; instances/save 0; no POST newDocumentInstance. Editor chips Rows Metric Names+Category, Columns none, Metrics Cost; hasSubcategoryChip false; vizKey grid Category/Cost Electronics $4,909,404 Total $4,909,404; resume false; pause true; prompt absent.
## Library report Dark theme is THEMES card 'Dark Grid', not a control named Default or Dark; consumption proof is grid cell background, not dossier chrome classes.

```text
playwright-cli click '[id$=tab-theme]'; playwright-cli click '.theme-card[aria-label="Dark Grid"]'; // verify consumption getComputedStyle(.ag-cell).backgroundColor === 'rgb(32, 32, 32)'
```

Evidence: RPT_NormalObjectPrompt 0C8EF0EE /edit THEMES tab. This Report started as Light Grid (not Default). All Themes includes .theme-card[aria-label='Dark Grid']. Click applied it (This Report Dark Grid). Save and View consumption .ag-cell computed background rgb(32,32,32) color rgb(184,184,185). App chrome stayed mstrd-theme-default mojo-theme-light.
## Consumption Dark Grid proof is .ag-cell rgb(32, 32, 32); do not click Edit or judge mstrd-theme-default chrome.

```text
playwright-cli --raw eval '() => { const c=[...document.querySelectorAll(".ag-cell")].find(e=>e.offsetHeight>0); const s=getComputedStyle(c); return {bg:s.backgroundColor, color:s.color, href:location.href, file:!!document.querySelector("[data-feature-id=report-authoring-menubar-file]")}; }'  // expect bg rgb(32, 32, 32), /K53--K46 no /edit, file false
```

Evidence: Fresh Global Search All-tab name-link of RPT_NormalObjectPrompt href 0C8EF0EE9F4988A505BC08B2A2E1D2DD opened new tab /K53--K46 (no /edit). 22 .ag-cell getComputedStyle background rgb(32, 32, 32) color rgb(184, 184, 185). body class still mstrd-theme-default mojo-theme-light. File menu and [id$=tab-theme] absent. navbar-authoring-enter aria-label Edit present but not clicked.
## A leftover Library report consumption instance can show Dark Grid while a fresh open of the same oid is still Light/Default.

```text
playwright-cli tab-new '.../app/<proj>/0C8EF0EE9F4988A505BC08B2A2E1D2DD/'; /* wait /K53--K46 */ playwright-cli --raw eval '() => { const c=[...document.querySelectorAll(".ag-cell")].find(e=>e.offsetHeight>0); const s=getComputedStyle(c); return {bg:s.backgroundColor, href:location.href}; }'  // leftover may be rgb(32,32,32); fresh original was rgb(255,255,255)
```

Evidence: Leftover My Library consumption of RPT_NormalObjectPrompt 0C8EF0EE9F4988A505BC08B2A2E1D2DD /K53--K46 showed .ag-cell background rgb(32, 32, 32) Dark Grid. After File>Save As of a NEW oid CD11A4DC6C4C8912E014B886653F3EF7 with Set as Template, a fresh tab-new of the ORIGINAL oid (no leftover tab) rendered .ag-cell rgb(255, 255, 255) color rgb(74, 74, 74). Judge persisted theme from a fresh consumption open of the oid, not a leftover live instance.
## Results Set Row Limit 10 on a prompted Library report whose result set exceeds 10 fails consumption with Server Error rather than truncating the grid to 10 rows.

```text
GET /api/dossiers/<newOid>/instances/<mid>?includeTOC=true&includeShortcutInfo=true => 500; .mstrd-MessageBox-details 'Maximum number of results rows per report exceeded the current limit: 10' Error Code= -2147205488. Title still has img[aria-label=Certified]. Footer 0 Rows.
```

Evidence: After File>Save As of RPT_NormalObjectPrompt_Certified_s49 (oid 066D2CDD7C4B14756806398C8FDB805C) with Advanced Properties Results Set Row Limit=10 and Certified Report checked, consumption /K53--K46 showed heading Certified plus .mstrPromptEditor (Selected Category, Subcategory; Region Northeast). Apply via div.mstrPromptEditorButtonRun then POST promptsAnswers 204 and GET /api/dossiers/066D2CDD.../instances/63B3FDFC...?includeTOC=true => 500. .mstrd-MessageBox Server Error One or more datasets failed to load. Show details: Document Execution Failed; Maximum number of results rows per report exceeded the current limit: 10. Error Code= -2147205488 Job 7637. Footer stayed 0 Rows, 0 Columns. Dismiss OK, wait 9s, retry Apply once: same GET 500 and same MessageBox. Did not reload. Certified icon remained on the title. Source 3F1269F1 untouched.
## Applying Results Set Row Limit 10 via Report Properties Done on a live instance raises Application Error and blanks the grid; dismiss OK and continue Save As, do not reload.

```text
playwright-cli click 'button.ant-btn-primary:has-text("OK")'; sleep 8; /* File > Save As still valid; resume may appear */
```

Evidence: After Done on Results Set Row Limit 10 against a live 7-row Electronics+Show Totals instance of 0C8EF0EE, Application Error You've exceeded the maximum number of rows the server can return appeared; footer emptied. Dismiss button.ant-btn-primary OK, wait 8s, File menu still present, Data Retrieval Paused/resume present. Did not reload.
## Report Properties Done stays disabled until the Results Set Row Limit Set to N menu item is actually clicked.

```text
playwright-cli fill '.ant-input-number-input' '10'; playwright-cli click '.ant-dropdown-menu-item:has-text("Set to 10")'; /* then Done */
```

Evidence: In Report Properties Advanced Properties, filling Results Set Row Limit to 10 left Done disabled until the ant-dropdown-menu-item Set to 10 (data-qa-set-ten) was clicked; then the row read Results Set Row Limit 10 and Done enabled.
## Save As overwrite certify + Results Set Row Limit 10 on original shortcut 0C8EF0EE certifies the copy but consumption fails with QueryEngine -2147205488 instead of truncating to 10 rows.

```text
PUT /api/objects/0C8EF0EE9F4988A505BC08B2A2E1D2DD/certify?type=3&certify=true => 200; GET .../instances/{mid}?includeTOC=true => 500; MessageBox current limit: 10; footer 0 Rows
```

Evidence: After File>Save As overwrite of RPT_NormalObjectPrompt oid 0C8EF0EE with Certified Report checked and Results Set Row Limit 10, PUT /api/objects/0C8EF0EE9F4988A505BC08B2A2E1D2DD/certify?type=3&certify=true => 200 and editor .mstrd-CertifiedIcon[aria-label=Certified]. Fresh consumption /K53--K46 stayed certified but footer 0 Rows; details Maximum number of results rows per report exceeded the current limit: 10 Error Code= -2147205488 Job 7963. Retry tab-new reproduced the same 500. Source 3F1269F1 was not File>Saved.
## Edit with current selections omits attach= and keeps the live instance via newDocumentInstance=false plus PUT renderMode.

```text
playwright-cli mousemove 800 400; playwright-cli mousemove 1613 24; playwright-cli click '.mstrd-EditItemContainer'; // oracle: POST .../instances?newDocumentInstance=false&useDocumentInstance=true => 201; PUT .../instances/<id>/renderMode => 204; URL query has no attach=; span.single-icon-library-resume absent; [data-feature-id=report-authoring-toolbar-pause] present
```

Evidence: On Save As copy RPT_NormalObjectPrompt 0C8EF0EE9F4988A505BC08B2A2E1D2DD consumption /K53--K46 after VIEW FILTERS Electronics, Cost DESC Cameras then Video Equipment, Show Totals Total $4,909,404, Add Attributes After Subcategory. Hover leave/reenter .icon-v-down.edit-nav-arrow then click only .mstrd-EditItemContainer. CLI network: POST /api/model/reports/0C8EF0EE.../instances?newDocumentInstance=false&isNewReport=false&useDocumentInstance=true => 201; POST .../instances?useDocumentInstance=true&messageId=58D84866D74C613133777BBCEE2A9BCE => 201; PUT .../instances/58D84866.../renderMode => 204 twice. Zero attach=. Zero newDocumentInstance=true. Zero excludeData=true. Editor /edit pause present resume absent prompt absent Last Updated unchanged.
## SQL-view overwrite Dark proof is editor THEMES This Report Dark Grid (card aria-label Dark Grid). These fixtures start as Corporate, not a theme named Default; an empty Cost-equals consumption grid cannot prove Dark via .ag-cell rgb(32,32,32).

```text
playwright-cli click '[id$=tab-theme]'; playwright-cli --raw eval '() => ((document.querySelector(".theme-gallery__current")||{}).innerText||"").replace(/\s+/g," ").trim()'; // expect This Report Dark Grid on overwritten target /edit; This Report Corporate on original 8740B591. Consumption: const c=[...document.querySelectorAll(".ag-cell")].find(e=>e.offsetHeight>0); c && getComputedStyle(c).backgroundColor === 'rgb(32, 32, 32)' — skip when cellCount===0.
```

Evidence: RPT_SqlView 8740B591 THEMES This Report Corporate (no card named Default). After Dark Grid + overwrite, target editor DA5977F57 This Report Dark Grid. Fresh target consumption .../DA5977F57.../K53--K46 re-prompted Number default 0; Apply left 0 Rows 0 Columns so no .ag-cell; pageBg rgb(255,255,255) is chrome. Original reopen also 0 cells (Cost equals 0 then 1000000). Isolation oracle: original /edit THEMES This Report Corporate, not Dark; do not use leftover target tab 5 (pre-overwrite Subcategory grid).
## Empty Cost-equals SQL-view consumption cannot prove Dark Grid via .ag-cell, and DocModel Crosstab FillColor 16777215 is the same on a Dark-saved overwrite target and the Corporate original — not a theme discriminator.

```text
const c=[...document.querySelectorAll('.ag-cell')].find(e=>e.offsetHeight>0); c && getComputedStyle(c).backgroundColor === 'rgb(32, 32, 32)'; // skip when cellCount===0. Do not treat dm.defmts[3].props.FormattingPatterns.FillColor===16777215 or mstrd-theme-default as Dark vs Corporate. SQL-view identity: search .mstrd-GlobalSearchResultListItem-link href ends /edit?sv — do not click; tab-new /app/<proj>/<oid>/.
```

Evidence: Fresh tab-new of overwritten RPT_SqlViewOverwriteTarget DA5977F57E43003D0E33FC8260D5E934 /K53--K46 first-run Number prompt default 0; Apply left 0 Rows 0 Columns Cost equals 0; 0 .ag-cell. DocModel defmts Crosstab FormattingPatterns.FillColor 16777215 (rgb 255,255,255) and vis UnitContainer bg rgb(255,255,255). Fresh tab-new of original 8740B5910B45629C437930AD42414324 skipped prompt, Cost equals 1000000 leftover Last Updated 09/14/2026 6:39:46 PM, same FillColor 16777215. Search Reports-tab both hrefs end /edit?sv (not clicked). chrome mstrd-theme-default mojo-theme-light on both. Did not click navbar-authoring-enter.
## Consumption observation of Edit with current selections must remain on the producer tab; tab-new /app/<proj>/<oid>/ POSTs a new instance and cannot prove attach omitted.

```text
playwright-cli tab-list; // required: href contains 0C8EF0EE.../K53--K46/edit and no attach=. Do NOT tab-new /app/<proj>/0C8EF0EE.../ (POST /instances is a new instance). Do NOT click [data-feature-id=navbar-authoring-enter]. If the assigned session has only sibling leftover tabs, block setup/DEPENDENCY_BLOCKED.
```

Evidence: Assigned session qa-an earlier run leftover tabs: Global Search /app; RPT_SqlView_DM_Profit 0C1B6245 /K53--K46; two RPT_SqlView 8740B591 /K53--K46; RPT_SqlViewOverwriteTarget DA5977F57 /K53--K46. Zero tabs with oid 0C8EF0EE9F4988A505BC08B2A2E1D2DD or /edit. Current leftover RPT_SqlView consumption-mode, attach=false, navbar-authoring-enter present unused, File menu absent. This-session network: 0 hits for 0C8EF0EE, attach=, newDocumentInstance=true/false. Did not tab-new the copy URL, did not click Edit, did not File > Save onto source 3F1269F1174613C42C4853BE491D0F98. Producer authoring had already proven attach omitted on live instance 58D84866... of 0C8EF0EE.
## THEMES Dark Grid is below the viewport in the 100+ card gallery; filter via THEMES input.mstr-rc-input placeholder Search then click .theme-card[aria-label="Dark Grid"]. This Report starts as Light Grid, not Default.

```text
playwright-cli click '[id$=tab-theme]'; playwright-cli fill 'input.mstr-rc-input[placeholder=Search]' 'Dark Grid'; playwright-cli click '.theme-card[aria-label="Dark Grid"]'; // oracle: theme-gallery__current includes This Report Dark Grid
```

Evidence: On exclusive clone RPT_S36_Theme 491EC4976A49AF66C8AA03A7236A85C4 /edit, THEMES This Report started Light Grid. All Themes listed 113 .theme-card; Dark Grid was at y=4104 below the 1050 viewport. Filling THEMES panel input.mstr-rc-input placeholder Search with 'Dark Grid' left two in-view cards (Light Grid y=140, Dark Grid y=353). Click .theme-card[aria-label="Dark Grid"] then This Report Dark Grid. File>Save PromptOptionEditor hot Save POST instances/save 201.
## File>Save Dark Grid on exclusive clone persists to fresh Reports-tab consumption as .ag-cell rgb(32, 32, 32); leftover /edit and My Library persist-list are not the oracle.

```text
playwright-cli --raw eval '() => { const c=[...document.querySelectorAll(".ag-cell")].find(e=>e.offsetHeight>0); const s=getComputedStyle(c); return {bg:s.backgroundColor, color:s.color, href:location.href, file:!!document.querySelector("[data-feature-id=report-authoring-menubar-file]")}; }'  // expect bg rgb(32, 32, 32), /K53--K46 no /edit, file false
```

Evidence: Fresh Reports-tab search-open of exclusive clone RPT_S36_Theme 491EC4976A49AF66C8AA03A7236A85C4 opened new tab /K53--K46 (no /edit; leftover /edit stayed on tab 18). 8 .ag-cell getComputedStyle background rgb(32, 32, 32) color rgb(184, 184, 185). body still mstrd-theme-default mojo-theme-light. File menu and [id$=tab-theme] absent. Did not click navbar-authoring-enter. POST .../instances 201 messageId 27807FC244417AF08CCE9EB98719B380. My Library .mstrd-SearchResultListItem-link href still .../491EC497... (not clicked). Did not open Tutorial 3F1269F1/A2F84B1B or inventory 0C8EF0EE/6B1CA811.
## File>Save As Dark Grid persists to fresh Reports-tab copy consumption as .ag-cell rgb(32, 32, 32); exclusive original clone stays light/default rgb(255, 255, 255); body mstrd-theme-default is not the oracle.

```text
playwright-cli click '[data-feature-id=library-search-reports-tab]'; /* click .mstrd-GlobalSearchResultListItem-link href containing ED06770BAE4340F098D7959923C735EB */; /* Apply defaults if .mstrPromptEditor visible */ playwright-cli --raw eval '() => { const c=[...document.querySelectorAll(".ag-cell")].find(e=>e.offsetHeight>0); const s=getComputedStyle(c); return {bg:s.backgroundColor, color:s.color, href:location.href, file:!!document.querySelector("[data-feature-id=report-authoring-menubar-file]")}; }'  // copy expect bg rgb(32, 32, 32); original 6D503C99 expect rgb(255, 255, 255) not Dark Grid
```

Evidence: Fresh Reports-tab search-open of Save As copy S38_Theme_20260915T0430 oid ED06770BAE4340F098D7959923C735EB /K53--K46 (not leftover /edit; not Tutorial 3F1269F1/A2F84B1B; not inventory 0C8EF0EE/6B1CA811). promptVis true Selected Category Region Northeast; Apply via div.mstrPromptEditorButtonRun. 8 .ag-cell getComputedStyle background rgb(32, 32, 32) color rgb(184, 184, 185). body still mstrd-theme-default mojo-theme-light. File menu and [id$=tab-theme] absent. Footer 4 Rows, 1 Columns (Last Updated: 09/15/2026 12:37:37 PM). POST .../ED06770.../instances 201 messageId D1A5E0293A4411E8E3E37682B80B42AB. Fresh Reports-tab search-open original RPT_S38_Theme oid 6D503C99C344A4226D8DE7BD840A8C0E /K53--K46 skipped prompt (Last Updated: 09/15/2026 12:28:27 PM leftover authoring stamp); .ag-cell rgb(255, 255, 255) color rgb(74, 74, 74). My Library .mstrd-SearchResultListItem-link for RPT_S38_Theme still .../6D503C99... (not copy ED06770; not clicked as open path). Zero instances/save.
## THEMES Dark Grid is below the viewport in the 100+ card gallery; filter via THEMES input.mstr-rc-input placeholder Search then click .theme-card[aria-label=Dark Grid]. This Report starts as Light Grid, not Default.

```text
playwright-cli click '[id$=tab-theme]'; playwright-cli fill 'input.mstr-rc-input[placeholder=Search]' 'Dark Grid'; playwright-cli click '.theme-card[aria-label="Dark Grid"]'; // oracle: theme-gallery__current includes This Report Dark Grid
```

Evidence: On exclusive clone RPT_S40_Theme_Src 3A085DFEF9411150BEE80CAFEF65BA2F /edit, THEMES This Report started Light Grid. All Themes listed 113 .theme-card; Dark Grid was at y=4104 below the 1050 viewport. Filling THEMES panel input.mstr-rc-input placeholder Search with 'Dark Grid' left two in-view cards (Light Grid y=140, Dark Grid y=353). Click .theme-card[aria-label=Dark Grid] then This Report Dark Grid.
## File>Save As overwrite of RPT_S40_Theme_Tgt after THEMES This Report Dark Grid keeps tgt oid DC1F4180… Dark Grid as .ag-cell rgb(32, 32, 32) on a fresh Reports-tab consumption and leaves original Src clone light/default rgb(255, 255, 255); My Library still points at the original oid.

```text
playwright-cli click '[data-feature-id=library-search-reports-tab]'; /* click .mstrd-GlobalSearchResultListItem-link href containing DC1F41805C4C5A08AA1F619BA5D25AE3 */; /* Apply defaults if .mstrPromptEditor visible */ playwright-cli --raw eval '() => { const c=[...document.querySelectorAll(".ag-cell")].find(e=>e.offsetHeight>0); const s=getComputedStyle(c); return {bg:s.backgroundColor, color:s.color, href:location.href, file:!!document.querySelector("[data-feature-id=report-authoring-menubar-file]")}; }'  // Tgt expect bg rgb(32, 32, 32); Src 3A085DFE expect rgb(255, 255, 255) not Dark Grid
```

Evidence: Fresh Reports-tab search-open of overwritten Tgt RPT_S40_Theme_Tgt oid DC1F41805C4C5A08AA1F619BA5D25AE3 at /K53--K46 (not leftover /edit tab 29; not leftover consumption tab 28; not leftover My Library persist-list; not Tutorial 3F1269F1/A2F84B1B; not inventory 0C8EF0EE/6B1CA811). promptVis true Selected Category Available Subcategory Region Northeast; Electronics never a cart row; Apply via div.mstrPromptEditorButtonRun. 8 .ag-cell getComputedStyle background rgb(32, 32, 32) color rgb(184, 184, 185); headers Category/cost1 not Revenue; cells Books $506,490 / Electronics $4,909,404 / Movies $938,491 / Music $899,299; footer 4 Rows, 1 Columns (Last Updated: 09/15/2026 5:16:31 PM) this-open clock; body still mstrd-theme-default mojo-theme-light. POST .../DC1F4180.../instances 201 messageId 5FFA15EB2C422BD289D9229FD93DC9C7. Fresh Reports-tab search-open original RPT_S40_Theme_Src oid 3A085DFEF9411150BEE80CAFEF65BA2F /K53--K46 skipped prompt (Last Updated: 09/15/2026 5:03:18 PM leftover authoring stamp); .ag-cell rgb(255, 255, 255) color rgb(74, 74, 74) not Dark Grid. My Library .mstrd-SearchResultListItem-link for RPT_S40_Theme_Src still .../3A085DFE... (not Tgt DC1F4180; not clicked as open path). Zero instances/save.
## On exclusive clone RPT_S53_AttachOmit, Edit with current selections on the shared base session omits attach= and reuses the live instance via PUT renderMode 204; the isolated edit burst may have zero POST instances?newDocumentInstance=false.

```text
playwright-cli mousemove 800 400; playwright-cli mousemove 1613 24; playwright-cli click '.mstrd-EditItemContainer'; // NOT navbar-authoring-enter. Oracle: URL .../K53--K46/edit no attach=; PUT .../instances/<id>/renderMode => 204; attach= 0; newDocumentInstance=true 0; excludeData=true 0; span.single-icon-library-resume absent; [data-feature-id=report-authoring-toolbar-pause] present
```

Evidence: Exclusive clone RPT_S53_AttachOmit oid DC28D61ACB4ABE154BFFEF983BB176E3 on named session qa-an earlier run tab 34. Reports-tab search-open by logical name (href contains this oid, not 3F1269F1/A2F84B1B/0C8EF0EE/6B1CA811). Prompt Apply Selected Category + Region Northeast (Electronics never a cart row). Skip persist-list extras. Add to Library already unmounted. mousemove 800 400 then 1613 24 opened one-item .mstrd-EditItemContainer Edit with current selections and unmounted the caret. Clicked only that container, not navbar-authoring-enter. Isolated CLI network after --clear: PUT /api/dossiers/DC28D61A.../instances/01DE737D244F3127521971B029058EE6/renderMode => 204 twice; GET same instance checkPrompted=true 200; attach= 0; newDocumentInstance=true 0; newDocumentInstance=false 0; excludeData=true 0. URL .../K53--K46/edit no attach=. Pause present; resume absent; Last Updated unchanged 09/15/2026 5:50:22 PM; 4-row Category/Cost grid retained. Did not File > Save. Did not playwright-cli tab-new leftover SQL-view tabs.
## On the producer live /edit tab, mstrApp.getMsgID() (and mstrApp.docModel.mid) is the live instance id; consumption can confirm attach omitted without tab-new or REST.

```text
playwright-cli tab-list; playwright-cli --raw eval '() => ({href:location.href, mid:window.mstrApp.getMsgID(), pause:!!document.querySelector("[data-feature-id=report-authoring-toolbar-pause]"), resume:!!document.querySelector("span.single-icon-library-resume"), attach:/attach=/.test(location.href)})'
```

Evidence: qa-an earlier run tab 34 already current on exclusive clone RPT_S53_AttachOmit oid DC28D61ACB4ABE154BFFEF983BB176E3 /K53--K46/edit (no attach=). mstrApp.getMsgID() and mstrApp.docModel.mid both 01DE737D244F3127521971B029058EE6. CLI network oid-filtered attach= 0, newDocumentInstance=true 0, excludeData=true 0; PUT renderMode 204 twice on that instance. Pause present; resume absent. Did not tab-new, did not REST fetch.
## Topics

- [filter-summary.md](./report-authoring/filter-summary.md) — the pinned filter-summary panel in the consumption view: pin button a11y, keyboard/mouse resize, viewport re-clamp, localStorage persistence, frontend-only behavior, and the export-render gap.
- [export-macros.md](./report-authoring/export-macros.md) — export header/footer macros: `{&ReportSQL}` (a superset of the REST sqlView), Excel banner-cell placement and grid offset, Text-Assistant macro insertion, and graceful degradation with no filter/prompt.
- [report-filter.md](./report-authoring/report-filter.md) — the Report Filter / View Filter predicate model: the `Based On` rc_select, the element grid (`/elements`, distinct from `dataExplorer`), predicate merging, the 500 surface, and the Intelligent-Cube filter model (Cube Filter + View Filter, no Report Filter).
- [object-browser.md](./report-authoring/object-browser.md) — the ALL OBJECTS / REPORT OBJECTS panel: Create New > Report (two-level menu), tree/list toggle, parent-folder walking, search + empty states, context-menu scoping, and the `.object-item-container` / `N Object` reads that silently lie.
- [data-explorer.md](./report-authoring/data-explorer.md) — Data Explorer element browsing: the `dataExplorer` endpoint, tree-mode pagination, single- vs multi-select semantics, drag-to-commit, right-click, cube scoping, and the fetch-failure + recovery surface.
- [panels-and-grid.md](./report-authoring/panels-and-grid.md) — editor panel dividers and width transfer, the two-node `.vis-dropzone` trap, what does and does not enter the undo stack, drill-out, and mstrmojo cell Links.
- [save-and-save-as.md](./report-authoring/save-and-save-as.md) — the **two commit paths** and their asymmetry — `File > Save` is a two-click commit (User Comments `.mstrmojo-Button.okBtn`), `Save As` is one-click; menu actuation via `data-feature-id`; SaveAsEditor dialog fields; Confirm Overwrite; the Save-As **dirty-flag defect** and its in-place-Save control; instance reuse; session-invalidation data loss.
- [template-and-certify.md](./report-authoring/template-and-certify.md) — **Set as Template** and **Certified Report**: the inline Save-As checkboxes (NBSP label trap), the File-menu and title-bar oracles, and the two *different* follow-up requests that apply them (`PUT /api/objects/<id>?type=3 {"template":true}` vs `PUT /api/objects/<id>/certify?...`).
- [prompts.md](./report-authoring/prompts.md) — prompted-report behavior: editor vs consumption re-prompt controls, the **fresh-nav + Resume** rule for reading a saved default (the toolbar re-prompt only echoes the live instance), Save-As prompt options and `saveAsWithAnswers`, element-list/object/chained prompts, personal saved answers.
- [report-identity.md](./report-authoring/report-identity.md) — proving report-vs-cube identity and resolving an object id — `GET /api/model/reports/<id>` (sourceType/subType) and the Global Search Reports-vs-Data tab split.

## Workflows

## Create a blank report

From Library home: Create New → Report → select "Blank" in the template grid → "Create".

```bash
# New Report dialog opens after clicking Create New → Report
playwright-cli click e<blank-ref>      # generic "Blank" — first item in the template grid
playwright-cli click e<create-ref>     # button "Create"
```

**Gotcha:** The Blank template has no visible text label in the DOM — the accessible name is exactly `"Blank"` (not `"Blank Report"`). The project dropdown defaults to the user's last used project; verify before clicking Create.

### 26.x: "Report" is a click-triggered flyout, not a plain menuitem

On Library 26.x (verified stg-env 2026-06-10) the Create New menu's "Report" row opens a flyout
submenu (Report / Freeform SQL Report / Python Query Report) whose items are conditionally rendered —
unlike "Dashboard", which is a directly-clickable menuitem. Naive clicks fail: the row's
`a[role=menuitem]`, its center point, synthetic hover dispatch, and the anchor's React `onClick` all
leave the flyout closed. The trigger zone is the row's **text side** — real-pointer click the
`.mstrd-CreateDossierDropdownMenuContainer-text-wrapper` (own-text `Report`) at roughly **left+30% of
its width**, and retry if the menu dismissed (a missed click closes it):

```js
// 1. trigger point (left+30%, vertical center) of the Report row's text-wrapper
const r = [...document.querySelectorAll('.mstrd-CreateDossierDropdownMenuContainer-text-wrapper')]
  .find(e => e.textContent.trim() === 'Report').getBoundingClientRect();
// real-pointer click at { x: r.x + r.width*0.3, y: r.y + r.height/2 }

// 2. flyout open == `.…-report-submenu` exists. The option accepts a plain DOM .click() (React):
[...document.querySelectorAll('.mstrd-CreateDossierDropdownMenuContainer-submenu-item-title')]
  .find(t => t.textContent.trim() === 'Report')
  .closest('.mstrd-CreateDossierDropdownMenuContainer-report-submenu-item').click();

// 3. template picker renders SLOWLY (~3s) — wait for `button.blank-dossier-btn`, then click it
//    (same stable class as the dashboard "Blank Dashboard" modal). Editor URL gains `isNew=true`.
```

**Gotcha:** the editor body can intermittently render blank (File/Format/View chrome only, no
panels) — one page reload recovers it; wait for the ALL OBJECTS `"Shortcut, Attributes."` button as
the rendered signal.

## Add attributes/metrics to rows and columns

Use the ALL OBJECTS panel search box, press Enter, then right-click → context menu.

```bash
# Navigate to Attributes shortcut first to scope the search
playwright-cli click e<attributes-shortcut-ref>    # button "Shortcut, Attributes."
playwright-cli fill e<searchbox-ref> "Year" && playwright-cli press "Enter"
playwright-cli click e<year-button-ref> right       # button "Attribute, Year."
playwright-cli click e<add-to-rows-ref>             # menuitem "Add to Rows"

# For metrics: navigate back to project root, click Metrics shortcut, then search
playwright-cli click e<go-to-parent-ref>            # button "Go to parent folder"
playwright-cli click e<metrics-shortcut-ref>        # button "Shortcut, Metrics."
playwright-cli fill e<searchbox-ref> "Revenue" && playwright-cli press "Enter"
playwright-cli click e<revenue-ref> right           # button "Metric, Revenue."
playwright-cli click e<add-to-columns-ref>          # menuitem "Add to Columns"
```

**Gotcha:** Drag-and-drop to the Rows/Columns sections is blocked by a context menu appearing on release. Right-click → Add to Rows/Columns is the reliable path. Metrics added to Columns also appear in the Metrics panel (count tracks separately).

### Synthetic-input fallback (CDP runtimes, e.g. agent-browser)

The right-click path above works under playwright-cli (trusted input). Under synthetic CDP input,
right-click only yields the report-level File menu and drag stays dead. Working fallback (verified
stg-env 2026-06-10): search the panel, then invoke the row's React `onDoubleClick` prop directly —
same effect as a user double-click (attribute → Rows, metric → Metrics):

```js
const e = document.querySelector('.object-item-container[aria-label="Attribute, Year."]');
const pk = Object.keys(e).find(k => k.startsWith('__reactProps$'));
e[pk].onDoubleClick({ preventDefault(){}, stopPropagation(){}, currentTarget: e, target: e, detail: 2 });
```

Related quirks from the same walk:
- **Resume Data Retrieval is a TOGGLE** — exactly ONE real-pointer click on the `.btn-wrapper`
  enclosing `.single-icon-library-resume`; a DOM `.click()` followed by a real click re-pauses it.
- **Toolbar Save opener is `button.save-btn`** (React), but the dialog it opens is the same mstrmojo
  SaveAsEditor as the dashboard editor (`input.mstrmojo-SaveAsEditor-nameInput` + `.okButton`); the
  okButton needs a REAL pointer click and the first click can no-op while the dialog settles — retry
  until the dialog closes.
- **Editor → Library home** is `.mstrd-LibraryNavItem-link` ("Go to your Library home"); the report
  editor has no `.item.btn.library` (that's dashboard-editor chrome).

## Add a view filter in design mode (Data Retrieval Paused)

The View Filter panel is on the FILTER tab, sub-tab "View Filter". The + button opens a "Based On" dropdown listing current report objects.

```bash
playwright-cli click e<filter-tab-ref>         # tab whose accessible id contains "filter"
playwright-cli click e<view-filter-menuitem>   # menuitem "View Filter"
playwright-cli click e<plus-button-ref>        # new-qualification-button (+ icon)
playwright-cli click e<attr-year-option>       # generic "Attribute, Year" in Based On dropdown
# In design mode, Elements list is locked — switch Qualify On to ID
playwright-cli click e<qualify-on-dropdown>    # Qualify On dropdown (shows "Elements")
playwright-cli click e<id-option>              # generic "ID" in the qualifier list
playwright-cli fill e<value-input> "2020"      # textbox "Enter a value"
playwright-cli click e<done-button>            # button "Done" — enabled only after value filled
```

**Gotcha:** When the report has never been executed (Data Retrieval Paused), the Element list is locked and "Done" stays disabled. Switch "Qualify On" from `Elements` to `ID` and enter a numeric ID value. This creates a valid filter definition that works once the report runs. The + button's CSS path for fallback: `.filter-qualification-container.collapse > .mode-authoring > .qualification-panel-header > .qualification-panel-header-buttons > .new-qualification-button`.

## Save to a specific folder

The Save button in the toolbar opens "Save Report" dialog for new (unsaved) reports.

```bash
playwright-cli click e<save-toolbar-ref>       # button "Save" in toolbar
playwright-cli fill e<name-input-ref> "my-report-name"   # textbox in Name row
playwright-cli click e<browse-folder-btn>      # button "&amp;nbsp;" next to Save in cell
playwright-cli dblclick e<folder-row-ref>      # row "_strategy-test" (double-click navigates in)
playwright-cli click e<dialog-save-btn>        # button "Save" inside the dialog (not toolbar)
```

**Gotcha:** The browse button is labelled with an HTML entity (`&nbsp;`) — do not confuse with the toolbar Save button. After double-clicking a folder, "Save in" cell updates to the folder name. Confirm the correct path before clicking the dialog Save.

## Sort a metric column in execution (view) mode

Sorting does NOT require switching to edit mode. Right-click the column header in view mode.

```bash
# After navigating to view URL (/app/<app-id>/<report-id>/<k-path> without /edit)
playwright-cli click e<profit-columnheader-ref> right
playwright-cli click e<sort-ascending-ref>    # menuitemcheckbox "Sort Ascending"
# or
playwright-cli click e<sort-descending-ref>   # menuitemcheckbox "Sort Descending"
```

**Gotcha:** The columnheader accessible name is long — it ends with "Press Shift + F10 to open column menu Press Shift + Arrow keys to reorder columns." Use `playwright-cli snapshot` to get the exact ref rather than matching by name. The view mode URL drops the `/edit` suffix: `/app/<app-id>/<report-id>/K53--K46`.

## Evidence

strategy-test session 2026-04-25 — report `strategy-test-report-001` (ID: 8886D568D341F163F6BDF7BD8CDD7F6A) in MicroStrategy Tutorial > Shared Reports > _strategy-test.
