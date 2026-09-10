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
