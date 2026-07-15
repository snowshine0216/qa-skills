**Purpose:** Verified workflows for creating and configuring reports in Library report editor — blank template creation, object placement, view filter, save dialog, and sort.
**Related:** [./report-editor.md](./report-editor.md), [./consumption-view.md](./consumption-view.md), [../../interaction-skills/waits.md](../../interaction-skills/waits.md), [../../interaction-skills/dropdowns.md](../../interaction-skills/dropdowns.md)
## Filter summary pinned-panel keyboard resize: ArrowUp shrinks, ArrowDown grows; height persists exactly across page reload (computed/inline/aria-valuenow all 240px).

```text
const rh=document.querySelector('.mstrd-FilterSummaryPanel-resizeHandle'); rh.focus(); /* press ArrowUp to shrink, ArrowDown to grow, 20px step */
```

Evidence: On R02_Big Amount of Filters, after pinning the filter summary, the resize handle .mstrd-FilterSummaryPanel-resizeHandle exposes role=separator with aria-valuenow/min/max. Focusing it and pressing ArrowUp SHRINKS the panel (490->240 over 14 steps of 20px); ArrowDown GROWS it and clamps at aria-valuemax (490->520). Default pinned height on this 1400x900-ish viewport was 490 (valuemin 98, valuemax 520). After playwright-cli reload, panel restored pinned=true at exactly 240px (computed+inline style 240px, aria-valuenow 240), no dim curtain.
## Pinned filter summary resize handle is a role=separator with live aria-valuenow; mouse drag must start from its CURRENT getBoundingClientRect y (stale coords silently no-op the drag).

```text
.mstrd-FilterSummaryPanel-resizeHandle[role=separator] | .mstrd-FilterSummaryPanel-pinButton | .mstrd-FilterSummaryPanel--pinned
```

Evidence: On R02_Big Amount of Filters (report consumption mode), the pinned filter summary panel exposed: panel .mstrd-FilterSummaryPanel.mstrd-FilterSummaryPanel--pinned (style.height tracks live), pin button .mstrd-FilterSummaryPanel-pinButton (aria-label Pin/Unpin, aria-pressed true/false), resize handle .mstrd-FilterSummaryPanel-resizeHandle (role=separator, aria-valuenow/min/max). Fresh re-pin landed at 670px then natural ~490; mouse drag on the handle (mousemove->mousedown->mousemove->mouseup) produced 506px on shrink and clamped at 700px (aria-valuemax) on grow. Every sampled height was a valid clamped number in [200,800], never NaN/negative.
## Pinned filter-summary height re-clamps DOWN on viewport shrink (panel<=innerHeight-200) but is left unchanged on viewport grow; aria-valuemax tracks innerHeight-200.

```text
handle: .mstrd-FilterSummaryPanel-resizeHandle (role=separator); focus()+press ArrowDown = +20px; read aria-valuenow/aria-valuemax; resize via 'playwright-cli resize 1400 600'
```

Evidence: Pinned filter-summary panel at innerHeight=1000: resizeHandle aria-valuenow grew 300->800 via 25x ArrowDown (20px/press), aria-valuemax=800 (=innerHeight-200, MIN_CONTENT_HEIGHT_BELOW_PANEL). Resizing viewport to height 600: panel re-clamped DOWN to 400, aria-valuemax updated to 400, reserve stayed exactly 200px. Resizing back to height 1000: aria-valuenow STAYED 400 (no auto-expand), aria-valuemax restored to 800. Used 'playwright-cli resize <w> <h>' (page.setViewportSize).
## Filter-summary pin button is an accessible native button: keyboard-operable (Enter/Space), localized aria-label Pin/Unpin synced to aria-pressed, 24x24 hit area, aria-hidden glyph.

```text
.mstrd-FilterSummaryPanel-pinButton  (toggle via keyboard Enter/Space; aria-label Pin|Unpin; aria-pressed false|true; child span.mstr-icons-lib-icon[aria-hidden=true])
```

Evidence: On R02_Big Amount of Filters consumption view, clicking .mstrd-FilterSummaryBar-viewAll opens the FilterSummaryPanel. The pin button .mstrd-FilterSummaryPanel-pinButton is a native <button> that is keyboard-reachable via Tab (after each per-filter .mstrd-ReportFilterView-editButton). Verified Enter and Space both toggle it: aria-label cycles Pin<->Unpin, aria-pressed cycles false<->true, focus is retained, hit area is exactly 24x24px, and the inner glyph span.mstr-icons-lib-icon carries aria-hidden=true.
## Filter summary pin/expand/scroll selectors + pinned-state class and grid-reflow contract for Library report consumption view

```text
.mstrd-FilterSummaryBar-viewAll (expand); .mstrd-FilterSummaryPanel-pinButton (pin/unpin); .mstrd-FilterSummaryPanel-items (scroll container); .mstrd-FilterSummaryPanel--pinned (docked state class)
```

Evidence: On R02_Big Amount of Filters, the filter summary bar exposes .mstrd-FilterSummaryBar-viewAll to expand; expanding mounts .mstrd-FilterSummaryPanel with a .mstrd-FilterSummaryPanel-pinButton (title 'Pin'/'Unpin') and a scrollable .mstrd-FilterSummaryPanel-items container (scrollHeight 1387 > clientHeight ~440). After clicking pin the panel gains class mstrd-FilterSummaryPanel--pinned and the grid (mstrmojo-VIMainVizPanel) repositions to top = panel.bottom (538px) with no overlap.
## Filter-summary pin/resize/unpin actions are 100% frontend-only: each fires zero network/backend/iServer requests; height/pin state persists to localStorage usersPreferences.

```text
playwright-cli network --clear; <action>; playwright-cli network  # => '### Result' empty. Persistence key: localStorage['/MicroStrategyLibrary/appusersPreferences']
```

Evidence: On R02_Big Amount of Filters (consumption mode), cleared the playwright-cli network log immediately before each of pin, drag-resize, keyboard-resize, and unpin, then listed requests after each action. Every action returned an empty network list (0 requests, static included). Pin/unpin toggled aria-pressed and the --pinned class; drag/keyboard changed panel height (670->556->536). Persistence lives in localStorage key '/MicroStrategyLibrary/appusersPreferences', not a REST call.
## Export-to-PDF (Export Engine) render path emits no filter-summary pin button; default export renders only the grid, never an interactive pin control.

```text
playwright-cli click <ExportSettings Export ref>  // -> POST /api/documents/<docId>/instances/<instId>/pdf 200; grep -i pinButton file.pdf == empty
```

Evidence: Share menu (button[aria-label=Share], .mstr-nav-icon.icon-tb_share_n) -> 'Export to PDF' menu item expands an inline EXPORT SETTINGS dialog (heading 'EXPORT SETTINGS') with an 'Export' button. Clicking Export fires POST /api/documents/<id>/instances/<inst>/pdf => 200 and downloads <ReportName>.pdf. The rendered 1-page PDF shows only the grid visualization (Year/Cost/Profit/Profit Margin/Revenue), contains no .mstrd-FilterSummaryPanel-pinButton and no 'pin' token; the Export Engine render path supplies no pin callback so no pin affordance is emitted.
## {&ReportSQL} export-header macro emits the FULL SQL view (execution statistics + every query pass), a superset of the REST sqlView endpoint.

```text
Header DIV.mstrd-TextAssistant-textbox value {&ReportSQL}; verify export via unzip xlsx -> xl/sharedStrings.xml first <si><t>
```

Evidence: Share -> Export to Excel -> EXPORT SETTINGS dialog -> expand MORE SETTINGS (button 'Expand', heading 'MORE SETTINGS') -> 'Customize header and footer' checkbox -> Header field is a DIV.mstrd-TextAssistant-textbox (NOT an <input>, value read via textContent). With Header = {&ReportSQL} and Header Location 'Display before standard headers', clicking Export (getByRole button name 'Export' exact) downloads daniel-sql.xlsx. Unzipping, xl/sharedStrings.xml first <si><t> holds the full SQL view banner: Query Engine timings, Number of Rows/Columns Returned, Total Number of Passes:2, Number of Datasource Query Passes:2, DB User/Instance, then Pass0 (the SELECT) and Pass1 ([Populate Report Data]) and [Analytical engine calculation steps]. SQL lines use CRLF inside the Excel cell whereas REST sqlView uses LF.
## Excel export header/footer macros render as out-of-band banner cells (header top A1, footer bottom A10); with Header Location 'Display before standard headers' the header banner is PREPENDED above the grid, offsetting the whole grid down by 2 rows, but first-data-row stays immediately under the column-header row (relative position preserved). Footer never offsets the grid.

```text
Header DIV.mstrd-TextAssistant-textbox[0]={&ReportSQL}; Footer textbox[1]={&ReportDetails}; verify: unzip xlsx; A1=SQL banner, A<lastdata+1>=Report Details footer; data cells contain neither macro string.
```

Evidence: Exported daniel sql (E8DCF814.../9D3F0406...) to Excel three times: (a) header={&ReportSQL} only, (b) header={&ReportSQL}+footer={&ReportDetails}, (c) customize-header-footer UNCHECKED (true no-macro). Unzipped each, resolved xl/sharedStrings.xml indices against xl/worksheets/worksheet1.xml cells. No-macro: col-headers at row1, first data row (40245/business/Books/50) at row2, 6 data rows ending row7. Header+footer macro: {&ReportSQL} SQL banner occupies A1 (top), blank row2, col-headers shift to row3, first data row to A4, footer {&ReportDetails} = 'Report Filter:\nEmpty Filter' at A10 (bottom). Neither macro's text leaks into any data cell (A4:D9).
## Footer macro insertion = focus .mstrd-TextAssistant-textbox[1] + keyboard.press('{') to open picker + click leaf with exact own-text 'Report Details' (=> {&ReportDetails}). Customize-header-footer toggle is div[role=checkbox].mstrd-Checkbox-main (aria-checked), not a native checkbox. Header/footer values are session-sticky.

```text
footer=page.locator('.mstrd-TextAssistant-textbox').nth(1); await footer.click(); await page.keyboard.press('{'); /* click leaf where childNode text==="Report Details" */ ; toggle=page.locator('.mstrd-Checkbox-main[role=checkbox]')
```

Evidence: On the EXPORT SETTINGS > MORE SETTINGS > Customize header and footer panel, the Footer field is .mstrd-TextAssistant-textbox[1] (contentEditable=true, role=textbox). Clicking it then page.keyboard.press('{') (NOT typing the literal brace) opens the macro picker dropdown listing Execution Date/Time, Filter Details, Page-by, Project Name, Prompt Details, Prompt N, Report Description, Report Details, Report SQL, View Filter Details. Clicking the leaf element whose OWN text === 'Report Details' inserted the token {&ReportDetails} into the footer textbox. The Customize checkbox is a div[role=checkbox].mstrd-Checkbox-main with aria-checked true/false (no input[type=checkbox]); unchecking it hides all 3 textboxes. Dialog state is STICKY across reopen and across the whole shared playwright session: header={&ReportSQL} persisted from a prior unit's run.
## A no-filter/no-prompt report with footer={&ReportDetails} degrades gracefully on Excel export: footer renders the minimal 'Report Filter: Empty Filter' block, no error, valid xlsx.

```text
footer=page.locator('.mstrd-TextAssistant-textbox').nth(1); click; keyboard.press('{'); click leaf own-text==='Report Details' => {&ReportDetails}; Export. Verify: unzip xlsx -> xl/sharedStrings.xml last <si><t> === 'Report Filter:\nEmpty Filter'
```

Evidence: BaseReport (B7CA92F04B9FAE8D941C3E9B7E0CD754/A74B3E90984298DA8CF62F90FF993096), a report with FILTERS (0) / 'No filter selections' and no prompt/description, exported to Excel with footer={&ReportDetails}. Unzipped BaseReport.xlsx (4548 bytes, 'Microsoft Excel 2007+', unzip -t clean). sharedStrings.xml uniqueCount=28; the {&ReportDetails} macro resolved to the LAST shared string si[27] = 'Report Filter:\nEmpty Filter'. worksheet1.xml dimension A1:F36: row1=col headers, rows2-34=33 data rows, row35 cell A35=si[27] footer block at bottom in its own out-of-band cell (no leak into data cells). grep for error|exception|failed|stacktrace across all xl/*.xml = zero hits; literal '{&ReportDetails}' token NOT present (macro resolved, not raw).
## Report Filter 'Based On' rc_select: options are zero-width until ArrowDown; select via mousemove/mousedown/mouseup on rect, never Enter; add-control is .icon-pnl_add-new

```text
playwright-cli click '.ant-select.mstr-searchable-pulldown-select'; playwright-cli press ArrowDown; mousemove X Y; mousedown; mouseup
```

Evidence: In the report Filter Data dialog, after clicking the add-control header .icon-pnl_add-new (NOT .new-qualification-button which is display:none), the 'Based On' combo is .ant-select.mstr-searchable-pulldown-select. Its options render zero-width (getBoundingClientRect 0x0) until the panel is keyboard-activated. Recipe that worked: click the combo, press 'ArrowDown' (capitalized key name; 'arrowdown' errors as Unknown key), re-read the option rect (now 729,130 324x26), then mousemove+mousedown+mouseup on its center. Never press Enter (closes panel). Selection .ant-select-selection-item then read 'Customer'.
## New Report dialog is an ant-modal invisible to aria snapshot; drive via .ant-modal.mstrd-dossier-creator-wrapper + .project-selector / .template-item / Create button selectors

```text
.ant-modal.mstrd-dossier-creator-wrapper | .ant-select.project-selector (open -> .ant-select-dropdown .ant-select-item-option by exact name) | .template-item (text startsWith template name; selected gains .selected) | button textContent==='Create'
```

Evidence: Create New -> Report flyout -> 'Report' (grid) opens an ant-modal 'New Report' dialog (.ant-modal.mstrd-dossier-creator-wrapper) that is NOT exposed in the playwright-cli aria snapshot (modal is aria-hidden from the top region). Located + driven entirely via eval/data-qa tagging. Tabs: 'Select Template' (active) / 'Cubes' / 'MDX Sources'. Project combo = .ant-select.project-selector; its dropdown options are .ant-select-dropdown .ant-select-item-option (project NAMES, e.g. 'MicroStrategy Tutorial'). View-mode combo = .ant-select.view-mode-selector (default 'Data Pause Mode'). Template tiles = .template-item (selected one gains class 'selected'); the 'template-test' custom template renders as text 'template-testDefault' (Default = badge). Buttons: 'Blank Report', 'Cancel', 'Create' (all .mstrd-dossier-creator-wrapper button). Changing project reloads the tile grid.
## Attribute element-fetch in Data Explorer uses POST /api/hierarchies/<hierId>/dataExplorer; on failure the node degrades to an inline 'Failed to load. / Show details' error, tree stays intact

```text
playwright-cli route "**/api/hierarchies/**/dataExplorer" --status 500 ; failNode=.search-alert-text 'Failed to load.' ; details=.detail-message-style 'Show details'
```

Evidence: In the report editor ALL OBJECTS Data Explorer, drilling into a Customers-hierarchy attribute fires POST /api/hierarchies/<hierId>/dataExplorer to fetch elements. Routing that endpoint to HTTP 500 (playwright-cli route '**/api/hierarchies/**/dataExplorer' --status 500) made the panel render an inline graceful error: a .search-alert-text node reading 'Failed to load.' plus a .detail-message-style 'Show details' affordance, while the parent attribute tree (14 Customers attributes) stayed fully rendered. No broken/blank tree, no editor crash.
## Mid-browse fetch failure recovers fully: unroute + re-enter Data Explorer succeeds, then Report Filter element add via FILTER funnel tab -> Report Filter + button -> Based On Customer -> Elements grid checkbox -> Done commits the element chip

```text
FILTER tab=e1338 funnel; add=+ .new-qualification-button(span.single-icon-common-add-outl) click-by-coords; combo=.ant-select.mstr-searchable-pulldown-select; commit=Done (coords); result chip under Report Filters/Customer
```

Evidence: After a forced dataExplorer 500 left the panel showing 'Failed to load.', removing the route (playwright-cli unroute) and re-navigating Data Explorer (Go to parent -> re-enter Customers) re-fired dataExplorer => 200 and the 10000-element Customer list rendered. Adding an element to the Report Filter: FILTER editor-panel tab is the funnel ant-tabs-tab (e.g. e1338) right of EDITOR; Report Filter sub-tab .Report Filter; click the visible plus button.new-qualification-button (span.single-icon-common-add-outl) at the Report Filters header (NOTE: two .new-qualification-button exist; a bare selector-click hangs 'waiting for locator', so click by coords). Based On combo .ant-select.mstr-searchable-pulldown-select -> type attr name -> click the .object-item-container result. Qualify On stays 'Elements' (NOT locked to ID here because the element fetch succeeded), grid columns First Name/ID/Last Name, check a row's checkbox (Done enables), click Done. Report Filters section then shows 'Customer' with chip 'Alen:7796:Aaby x'.
## Create New > Report is a flyout PARENT; the dialog launches from the flyout's plain 'Report' submenu item, not from data-feature-id=create-new-report itself.

```text
playwright-cli click 'a[data-feature-id="create-new-report"]'; then tag the left-flyout item whose textContent==="Report" with class .mstrd-CreateDossierDropdownMenuContainer-submenu-item (x<1400) and real-click it to open .ant-modal.mstrd-dossier-creator-wrapper
```

Evidence: On the 26.07 Library home, the navbar 'Create New' menu (data-feature-id=navbar-create-new) opens a top-level list; the 'Report' entry is an <a data-feature-id=create-new-report> that is a PARENT with a left-opening flyout submenu, NOT a direct launcher. Clicking create-new-report only opens the flyout (URL stays /app, no .ant-modal). The flyout's plain 'Report' sub-item (class mstrd-CreateDossierDropdownMenuContainer-submenu-item, sibling of 'Freeform SQL Report' / 'Python Query Report') is what launches the New Report dialog (.ant-modal.mstrd-dossier-creator-wrapper with .ant-select.project-selector + 16 .template-item tiles). Hovering create-new-report did NOT keep the flyout open under synthetic input; a real click on create-new-report opened it, then the submenu item had to be tagged (data-qa) and real-clicked.
## ALL OBJECTS list/tree toggle is a stateful span: aria-label is 'Toggle Tree Mode' when in list mode and 'Toggle Normal Mode' when in tree mode

```text
playwright-cli click '[aria-label="Toggle Tree Mode"]'   # list->tree ; then '[aria-label="Toggle Normal Mode"]' for tree->list
```

Evidence: On the report editor ALL OBJECTS panel (26.07, report template-test), the display-format toggle is a SPAN whose aria-label and class FLIP with current state: in tree/explorer mode it reads aria-label="Toggle Normal Mode" class contains "normal-mode"; in flat-list mode it reads aria-label="Toggle Tree Mode" class contains "tree-mode". Clicking it once switched Data-Explorer source from a flat "5 Object" count + flat hierarchy list (.ant-tree count=0) to a hierarchical tree (.ant-tree=1, [role=tree]=1, 62 .ant-tree-switcher chevrons), and vice-versa.
## On a regular Intelligent Cube report, the object panel (REPORT OBJECTS) and its Data Explorer/Hierarchies shortcuts scope to the CUBE's flat attributes+metrics; cube attributes do NOT drill to elements via the dataExplorer endpoint, unlike a normal/relational report whose Data Explorer browses the project's multi-level Customers hierarchy to ~10000 elements.

```text
.mixedViewContainer header 'REPORT OBJECTS'; shortcut entry dblclick on [aria-label='Shortcut, Data Explorer.'] -> flat cube attrs (icon-attribute) / metrics (icon-metric), all hasExpand=false; no /api/hierarchies/**/dataExplorer fired on attribute dblclick; tree toggle = span[aria-label='Toggle Tree Mode']
```

Evidence: Opened the Intelligent Cube report 'cubeReport' (B7CA92F04B9FAE8D941C3E9B7E0CD754/906D1E304A42A1F05BAE2A93BB4907DE) in the editor. Left panel header reads REPORT OBJECTS (not ALL OBJECTS) inside a .mixedViewContainer. The Attributes/Metrics/Hierarchies/Data Explorer shortcuts ARE present, but entering EITHER the Data Explorer OR the Hierarchies shortcut shows the cube's own flat attribute forms (Address 1, colum100, School Name, State, ...) + metrics, NOT the project's browseable named hierarchies (no Customers folder). Double-clicking a cube attribute (State) fired NO POST /api/hierarchies/<id>/dataExplorer and rendered NO element rows / NO 'Next 50 items' pagination node (pagination:false). Tree-mode toggle (span[aria-label='Toggle Tree Mode'], a SPAN not button) switches the panel to the full project browse tree, but the cube's own attributes have no drill-to-elements switcher (all .ant-tree-switcher-noop).
## An Intelligent Cube report's filter model is 'Cube Filter' + 'View Filter' (NO Report Filter). The normal-report 'add element to Report Filter' maps to View Filter 'Based On'<attr> -> Elements ag-grid -> tick -> Done; the committed chip lands in View Filter > Filter Data.

```text
FILTER tab index1 (funnel); sub-tabs .mstrd-MenuItem 'Cube Filter'/'View Filter'; add=.new-qualification-button; center combo=input[aria-label*='Based On'].closest('.ant-select'); element grid=.ag-center-cols-container .ag-row + .ag-selection-checkbox; commit=button text 'Done'; chip in .filter-qualification-container
```

Evidence: On cubeReport, the FILTER funnel tab (2nd .ant-tabs-tab, the one with a funnel iconChild) exposes TWO sub-tabs: 'Cube Filter' and 'View Filter' (mstrd-MenuItem 'Cube Filter' / 'View Filter'). There is NO 'Report Filter' section anywhere (hasReportFilter=false). Added an element predicate via View Filter: View Filter sub-tab -> '+' (.new-qualification-button) -> the center 'Based On' combo (input[aria-label*='Based On'] -> .ant-select, tag it then click) -> ArrowDown -> mousemove/mousedown/mouseup on the on-screen option (e.g. 'Address 1' at x=725). Qualify On auto = 'Elements', an ag-grid with 27 real element rows rendered (rowId='h<elementName>', .ag-selection-checkbox per row). Ticked the first row's .ag-selection-checkbox (aria-selected->true, Done enabled), clicked Done -> chip 'Address 1 / 1 Ralph Hamlin Lane x' landed in Filter Data under the View Filter tab.
## ALL OBJECTS panel up-one-level control = span[aria-label='Go to parent folder'] (.icon-parent-folder/.icon-objects-folder-up); it walks the browse level toward root, distinct from the 'Toggle Tree Mode' presentation toggle.

```text
playwright-cli click 'span[aria-label="Go to parent folder"]'  # up one level; verify via .object-select-input text + combobox aria 'Dropdown, folder, <level>, selected'
```

Evidence: In the report editor ALL OBJECTS panel (Data Explorer browse), after drilling into the Customers hierarchy the header exposed a SPAN with class 'icon-parent-folder'/'icon-objects-folder-up' and aria-label 'Go to parent folder'. Clicking it changed the level dropdown from 'Customers' to 'Data Explorer' (combobox aria 'Dropdown, folder, Data Explorer, selected') and the object count from '14 Object' (Customer attributes) to '5 Object' (the 5 sibling hierarchies). A separate SPAN aria-label 'Toggle Tree Mode'/'Toggle Normal Mode' controls tree-vs-list presentation.
## Data Explorer attribute element pagination requires TREE mode: list-mode double-click adds the attr to Rows and won't expand elements; in tree mode click .ant-tree-switcher then text='Next 50 items...' for incremental in-place fetch.

```text
button[aria-label='Toggle Tree Mode']  /* switch ALL OBJECTS to tree presentation */ ; .ant-tree-treenode .ant-tree-switcher  /* expand attribute elements */ ; playwright-cli click 'text=Next 50 items...'  /* load next 50 in place; .folder-tree-pagination-node */
```

Evidence: In the report editor ALL OBJECTS panel, switched source dropdown to Data Explorer, double-clicked 'Hierarchy, Customers.' to drill in (dropdown -> 'Customers'), then double-clicking 'Attribute, Customer.' in LIST mode only added it to Rows and did NOT expand its element list. Had to click the ALL OBJECTS 'Toggle Tree Mode' button (aria-label='Toggle Tree Mode') to switch to .ant-tree presentation, after which the Customer attribute treenode exposed a .ant-tree-switcher_close. Clicking that switcher loaded the first 50 elements + a .folder-tree-pagination-node 'Next 50 items...'. Clicking text='Next 50 items...' replaced the view in place with the next 50 elements (first batch ended 'Gardner:9849:Adlawan', next batch started 'Keith:9:Adler') and the pagination node updated to show both 'Previous 50 items...' and 'Next 50 items...'; the Customer attribute switcher stayed _open.
## Create New > Report is a two-level menu: parent data-feature-id=create-new-report, then the standard-report LEAF is .mstrd-CreateDossierDropdownMenuContainer-report-submenu-item (nth=0); JS .click() no-ops, use a real playwright click.

```text
playwright-cli click '[aria-label="Create New"]'; playwright-cli click '.mstrd-CreateDossierDropdownMenuContainer-report-submenu-item >> nth=0'; playwright-cli click '.template-item:has-text("template-test")'; playwright-cli click 'button:has-text("Create") >> nth=0'
```

Evidence: Creating RPT_RelationalTree on the fly: the navbar 'Create New' control is [aria-label="Create New"][data-feature-id="navbar-create-new"] (a div role=button, NOT a button — and it resolves to 3 elements incl. the open dialog, so the icon must be targeted specifically). Clicking it opens a dropdown dialog (.mstrd-DropdownMenu-main[role=dialog]). 'Report' is a SUBMENU parent ([data-feature-id="create-new-report"], role=menuitem) that on hover/click expands a flyout of leaves with class .mstrd-CreateDossierDropdownMenuContainer-report-submenu-item: [Report (standard), Freeform SQL Report, Python Query Report]. A plain JS .click() on the menu items no-ops (React handler); a real playwright click on the leaf '.mstrd-CreateDossierDropdownMenuContainer-report-submenu-item >> nth=0' opened the New Report dialog (.ant-modal.mstrd-dossier-creator-wrapper). Project was already 'MicroStrategy Tutorial' (.project-selector .ant-select-selection-item); selecting the template-test .template-item tile added class 'selected' and enabled the Create button; clicking it opened .../<newGUID>/K53--K46/edit?isNew=true.
## Object-browser search mode swaps the tree for a flat search-results view and the clear-search button restores the exact prior tree presentation

```text
search: input[aria-label="Type text and hit enter to search."] (placeholder 'Search <level>...') -> fill + Enter; exit: button[aria-label="Clear search field"]; tree-mode signal: .ant-tree count flips 1<->0
```

Evidence: On the report editor ALL OBJECTS panel in tree presentation (.ant-tree=1, [role=tree]=2, 99 .ant-tree-switcher, 100 .ant-tree-treenode, 2 .folder-tree-pagination-node), filling the object-browser search input input[aria-label="Type text and hit enter to search."] with 'Adler' + Enter REPLACED the hierarchical tree with a FLAT search-results view: .ant-tree dropped to 0, switchers/treeNodes/pagination all 0, header showed '6 Object' + a 'Search Entire Project' link, and 6 .object-item-container result rows with the matched substring highlighted. Clicking the clear button button[aria-label="Clear search field"] (inside .ant-input-affix-wrapper.object-search-input) exited search and RESTORED the prior tree presentation EXACTLY to baseline (.ant-tree=1, [role=tree]=2, switchers=99, treeNodes=100, pagination=2, search value empty); the display-mode toggle stayed [aria-label="Toggle Normal Mode"] (=tree mode) throughout.
## Drag a Data-Explorer element node onto .report-filter-container commits it to the Report Filter; verify via the +2 overflow capsule count and the source tree node gaining ant-tree-node-selected (NOT by counting text-node chips, which collapse).

```text
playwright-cli drag '[data-qa-drag-src]' '.report-filter-container'  // source = .ant-tree-node-content-wrapper of the element; verify: tree node className contains 'ant-tree-node-selected' AND .report-filter-container shows a '+N' .mstrd-Capsule-more badge
```

Evidence: On the normal relational report template-test (Data Retrieval Paused), the ALL OBJECTS Data Explorer Customer attribute was expanded in tree mode. Tagged the source element node (.ant-tree-node-content-wrapper textContent==='Arnie:9978:Abulencia') with data-qa-drag-src and the drop zone .report-filter-container with data-qa-drop, then ran: playwright-cli drag '[data-qa-drag-src]' '[data-qa-drop]' (dragTo). The Report Filter Customer predicate went from 2 committed elements (Felip:2932:Abstender, Vern:7046:Abucasis) to 3: the chip row collapsed to 'Felip:2932:Abstender +2' and the dragged element's tree node gained class 'ant-tree-node-selected'. Hovering the '+2' .mstrd-Capsule-more overflow badge revealed all three chips including Arnie:9978:Abulencia.
## Data Explorer element right-click DOES work via synthetic input on the 26.07 report editor; context menu = '.ant-dropdown.object-browser-ctx_menu' with 'Add to Report Filter'

```text
playwright-cli click '<elementTitleSelector>' right  // opens .ant-dropdown.object-browser-ctx_menu; then click the .ant-dropdown-menu-item whose text === 'Add to Report Filter'. Verify via FILTER tab: .ant-tabs-tab:has(.filter-icon), then qualification chip 'Customer Region Northeast'.
```

Evidence: Right-clicking a Data Explorer element tree node (a Customer Region element 'Northeast' nested under USA in the Customers hierarchy, tree presentation) opened a native context menu '.ant-dropdown.object-browser-ctx_menu' containing 'Add to Report Filter' and 'Report Filter Prompt'. Clicking 'Add to Report Filter' committed a 'Customer Region = Northeast' chip under the FILTER tab > Report Filter > Report Filters section. Synthetic Playwright right-click (click <target> right) worked reliably here.
## 26.07: dragging a Data-Explorer attribute node onto the report grid drop zone DOES add it to the template (no blocking release context menu); verify via the .vis-dropzone 'N Attribute(s)' count chip, not header cells (none render while Data Retrieval Paused).

```text
playwright-cli drag '<.ant-tree-node-content-wrapper text=Customer>' '.mstrmojo-VIMainVizPanel'  // verify: document.querySelector('.vis-dropzone (with /Attribute/ text)').textContent goes '1 Attribute' -> '2 Attributes'. ag-grid .ag-column-drop zones have 0x0 rect (not real hit targets); drop onto the VIMainVizPanel / vis-dropzone instead.
```

Evidence: On NoMergeReport (relational, Data Retrieval Paused) in tree mode, dragged the Customers-hierarchy 'Customer' attribute node (.ant-tree-node-content-wrapper, exact text 'Customer') onto the grid drop zone (.mstrmojo-VIMainVizPanel / .vis-dropzone 'Add attributes and/or metrics.'). The visualization attribute-count chip incremented 1 Attribute -> 2 Attributes, the Customer source row gained the 'used object' highlight class, and NO context menu appeared on release. No mojoAlert / error.
## Data Explorer element rows support Shift-click ADDITIVE multi-select (not contiguous range), and a single drag of one selected node carries the whole selection into the Report Filter together.

```text
base: click '.ant-tree-title'(node1); then keydown Shift; click '.ant-tree-title'(node2); keyup Shift  => both nodes get class ant-tree-treenode-selected (rows BETWEEN them stay unselected -> additive, not range). Drag any one selected '.ant-tree-node-content-wrapper' onto '.report-filter-container' => ALL selected elements commit as chips (e.g. Northeast + Central both land under Report Filters > Customer Region).
```

Evidence: On the report editor ALL OBJECTS Data Explorer (template-test, Customers hierarchy, tree mode), multi-selected two Customer Region element rows then dragged them together onto the Report Filter drop zone; both committed as filter chips in one drop.
## Data Explorer object-browser tree is single-select (ant-tree-multiple=false); each element click replaces selection, Ctrl/Meta/Shift do not multi-select

```text
.ant-tree.mstr-folder-tree-inline (ant-tree-multiple=false); selected node = .ant-tree-treenode > .ant-tree-node-content-wrapper.ant-tree-node-selected; count selected via [...].filter(n=>/ant-tree-node-selected/.test((n.querySelector('.ant-tree-node-content-wrapper')||{}).className))
```

Evidence: On the 26.07 report editor ALL OBJECTS Data Explorer (template-test report, Customers hierarchy > Customer Region expanded to elements Northeast/Mid-Atlantic/Southeast/...), the object-browser tree is .ant-tree.mstr-folder-tree-inline with classList.contains('ant-tree-multiple')===false and aria-multiselectable===null. Single-clicking an element node (.ant-tree-node-content-wrapper) gives it class ant-tree-node-selected; clicking a different element row ALWAYS moves the single ant-tree-node-selected to the new row and clears the prior (verified Northeast->Mid-Atlantic->Southeast, selectedCount stayed exactly 1 each click). Ctrl/Meta/Shift-click does NOT add a second selection — the tree is single-select. Multi-element selection ('two element rows already selected') is therefore not achievable on this surface.
## Right-click on a non-selected Data Explorer element row resets the multi-selection to that single right-clicked node (standard tree-grid selection semantics) and opens the object-browser context menu.

```text
playwright-cli click '[data-qa-region="so"]' right  // selection collapses to the right-clicked node; verify .ant-tree-treenode-selected count==1 + text; screenshot IMMEDIATELY (menu .ant-dropdown.object-browser-ctx_menu goes .ant-dropdown-hidden after ~1-2s under synthetic input)
```

Evidence: On template-test report Data Explorer (Customers hierarchy, Customer Region expanded in tree mode), established a 3-element multi-select (Northeast/Mid-Atlantic/Southeast) via plain-click anchor + held-Shift extend. Right-clicking a DIFFERENT, non-selected element row (Central, then South) via 'playwright-cli click <node> right' reset .ant-tree-treenode-selected to EXACTLY the right-clicked node (selectedCount 3 -> 1, text == the right-clicked region) and opened the context menu (.ant-dropdown.object-browser-ctx_menu with 'Add to Report Filter' + 'Report Filter Prompt'). Verified twice. The menu's .ant-dropdown flips to .ant-dropdown-hidden (rect 0x0) within ~1-2s of the synthetic contextmenu event, so an immediate screenshot (no intervening sleep) is required to capture it visibly open.
## Data Explorer tree: plain-click browses into a browseable hierarchy node (rule 1); Meta/Ctrl-modifier-click still multi-selects it.

```text
playwright-cli keydown Meta; playwright-cli click ".ant-tree-node-content-wrapper:has-text('Southeast')"; playwright-cli keyup Meta   # works. NOTE: `playwright-cli click <sel> --modifiers=Meta` CRASHES the CLI (Node stream error) on this build — use held keydown/keyup around a real click, with a PLAIN-click anchor on a different node first.
```

Evidence: In the Report editor ALL OBJECTS Data Explorer (tree presentation), a plain left-click on a browseable hierarchy element node (Customers > Customer Region > Southeast, .ant-tree-switcher_close with a real caret) BROWSES INTO it: node count 60->61, switcher flips to ant-tree-switcher_open, a child 'Customer State' loads, and the ALL OBJECTS source dropdown + breadcrumb update to the node (rule 1). The same plain click ALSO leaves the node ant-tree-treenode-selected. To prove modifier-click still selects: set a fresh anchor with a PLAIN click on a DIFFERENT sibling (Central), then hold Meta and click Southeast -> selectedCount goes 1->2 (Central + Southeast both ant-tree-treenode-selected), i.e. modifier-click multi-selects the browseable node instead of browsing into it.
## Data Explorer Ctrl/Meta-click combines SAME-FOLDER element siblings into a multi-selection but a cross-folder Meta-click resets to the single target (selection never spans folders)

```text
playwright-cli click '<anchorWrapper>'  # plain-click anchor; then: keydown Meta; click '<sameFolderSiblingWrapper>'; keyup Meta  => 2 .ant-tree-node-selected (combine). Repeat keydown Meta / click '<differentFolderWrapper>' / keyup Meta => selectedCount collapses to 1 (the cross-folder target). NOTE: 'click --modifiers Meta' crashes the CLI on this build.
```

Evidence: On the 26.07 report editor ALL OBJECTS Data Explorer (template-test relational report, Customers hierarchy in tree mode), with an established single-anchor (plain click Northeast), a held-Meta real click on a SAME-FOLDER sibling (Mid-Atlantic, both children of USA->Customer Region, indentUnits 7) produced a 2-element multi-selection (selectedCount 2: Northeast+Mid-Atlantic). A subsequent held-Meta real click on a DIFFERENT-FOLDER node (England, a Customer Country sibling of USA at indentUnits 5) RESET the selection to exactly that single node (selectedCount 1: England) instead of spanning folders. Reproduced deterministically with a second pair: Southeast+Central -> 2, then Meta+France -> 1 (France). playwright-cli click --modifiers Meta CRASHES the CLI (Node stream error) and does NOT multi-select; the working path is keydown Meta / real click / keyup Meta.
## Adding a second element on an attribute that already has a Report Filter predicate MERGES into the existing single predicate (element count grows) rather than creating a duplicate same-attribute card.

```text
verify merge: const rf=document.querySelector('.report-filter-container'); rf.querySelectorAll('.mstrd-Capsules').length /* stays 1 per attribute */; overflow badge .mstrd-Capsule-more text '+N' tracks (visibleCapsules + N) total elements
```

Evidence: On template-test report (relational, Data Retrieval Paused) the Report Filter already held a Customer predicate of 3 elements (capsule 'Felip:2932:Abstender +2'). Expanded Data Explorer Customer attribute, right-clicked a NEW element 'Erwin:4326:Abutouk' (not among the 3) -> 'Add to Report Filter'. The .report-filter-container .mstrd-Capsules group count stayed EXACTLY 1 and the capsule overflow badge incremented '+2'->'+3' (3->4 elements). No second 'Customer' qualification card was created; the source tree node gained ant-tree-node-selected.
## Reverse-resizing the Objects|Template divider transfers freed width to the Template panel, NOT keeping it at minimum: shrinking the Objects panel expands the Template panel above its min instead of holding it pinned.

```text
.mstr-rc-resizable-panels-divider (React onMouseDown handler; drive via native page.mouse down/stepped-move/up; widths commit on mouseup). Template panel minimum width observed = 280px (Divider2 left clamps Template at 280).
```

Evidence: template-test normal report editor; 3-panel react splitter '.mstr-rc-resizable-panels-container' (Objects=panel0 report-editor-dataset, Template=panel1 view-control/report-filter, Grid=panel2). Measured widths via getBoundingClientRect on mouseup. Precondition [468,280,932] (Objects widened, Template clamped at its 280 minimum). Dragging Divider1 (Objects|Template) left to shrink Objects -> released state [268,480,932]: Objects 468->268 (shrank OK), Template 280->480 (GREW ~200px), Grid 932->932 (unchanged).
## Object-browser double-click default action is presentation-independent: tree mode == flat mode for folder/attribute/metric/filter/hierarchy/prompt/report

```text
level nav: click '.ant-select.ant-tree-select' -> '.ant-select-dropdown .ant-select-tree-node-content-wrapper' (pick by text). add-detection: '.vis-dropzone' textContent 'N Attributes , N Metrics'. select-only types (Prompt/Report): '.report-footer .object-path' breadcrumb updates but grid/filter unchanged.
```

Evidence: On template-test report editor (26.07), double-click default-action of each ALL OBJECTS object type is IDENTICAL in tree (.ant-tree) presentation and flat/normal presentation: Folder->browse in (level dropdown .ant-select.ant-tree-select textContent changes); Hierarchy(Customers/Geography/Products/Time shortcut)->browse in (same as folder); Attribute->add to report grid (.vis-dropzone 'N Attributes' chip +1, source node gains ant-tree-node-selected / used highlight); Metric->add to report grid ('N Metrics' chip +1); Filter object->add to Report Filter AND-combined ('Customer ... and <FilterName>' in .report-filter-container); Prompt->SELECT ONLY (breadcrumb .report-footer .object-path updates, no grid/filter change, no alert); Report->SELECT ONLY (breadcrumb updates, URL stays on current editor, no embed/navigation). Verified both presentations per type.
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
## Report Editor ALL OBJECTS zero-result empty state = .object-search-notification-no-result ('No matching objects') + .search-entire-proj link; tree clears cleanly, no spinner/error.

```text
.object-search-notification-no-result  /* 'No matching objects' empty-state msg */
.search-entire-proj  /* 'Search Entire Project' ant-btn-link fallback action */
```

Evidence: In the Report Editor ALL OBJECTS panel (tree presentation, 26.07 build), typing a no-match term 'zzqxnomatch99999' into input[placeholder="Search Reports..."] then pressing Enter cleared the folder tree (.ant-tree-treenode count 331->0) and rendered a clean empty state: element .object-search-notification-no-result with text 'No matching objects' plus a .search-entire-proj 'Search Entire Project' ant-btn-link. No spinner (.ant-spin-spinning absent) and no error/alert overlay ([id^=mojoAlert] absent).
## Attribute context-menu add-to-report actions are presentation-independent: a tree-mode right-click offers and applies the same Add to Rows/Columns/Page-by/Report Objects/Report Filter set as flat mode, landing the attribute on the template identically.

```text
tree: playwright-cli click '<.ant-tree-node-content-wrapper attr>' right -> .ant-dropdown-menu-item 'Add to Rows'; flat: playwright-cli click '.object-item-container[aria-label="Attribute, X."]' right -> same items. Verify add via .vis-dropzone text 'N Attribute(s)' increment.
```

Evidence: Report editor (NoMergeReport relational, Data Retrieval Paused) ALL OBJECTS panel. In TREE presentation right-clicked the Data-Explorer 'Customer' attribute node (.ant-tree-node-content-wrapper); the object-browser context menu offered exactly: Add to Report Objects / Add to Rows / Add to Columns / Add to Page-by / Add to Report Filter. Clicking 'Add to Rows' incremented the grid vis-dropzone from '1 Attribute' to '2 Attributes' and gave the source node the used/selected highlight. Then toggled to NORMAL/flat mode ([aria-label='Toggle Normal Mode']) and right-clicked a flat '.object-item-container' attribute row (aria-label 'Attribute, Customer State.'): the context menu exposed the IDENTICAL five items; 'Add to Rows' took the grid from '2 Attributes' to '3 Attributes'. Tree-mode and flat-mode attribute context-menu add-to-report actions are identical in both the offered menu and the resulting template placement.
## Browsing into an empty folder in tree mode shows a clean empty state: switcher opens, breadcrumb updates, zero child nodes, no stuck spinner, no error, tree intact

```text
verify empty: const node=[...document.querySelectorAll('.ant-tree-treenode')].find(n=>n.querySelector('.ant-tree-title')?.textContent.trim()===NAME); node.querySelector('.ant-tree-switcher').className.includes('_open') && childrenCount===0; resting spinner .ant-spin.folder-tree-node-spinner has offsetHeight 0 (NOT a stuck loader)
```

Evidence: Report editor ALL OBJECTS panel in tree mode (template-test, 26.07). Double-clicked an empty Tutorial folder (Public Objects > Searches, and Project Objects > 'a new folder with loooong name') to browse into it. The folder switcher went ant-tree-switcher_open, the breadcrumb (.object-path / report-footer) updated to MicroStrategy Tutorial > <parent> > <folder>, and the node rendered ZERO child .ant-tree-treenode rows. The only spinner element (.ant-spin.folder-tree-node-spinner) was offsetHeight 0 / not spinning (treeSpinnerActive=false); no .search-alert-text or error text. The surrounding tree (sibling folders, Public Objects, etc.) stayed fully intact.
## Data Explorer element-fetch failure surfaces as inline 'Failed to load.' + '.show-detail' Show-details link; recovery = unroute then re-navigate (parent folder -> re-enter hierarchy), no reload needed.

```text
playwright-cli route "**/api/hierarchies/**/dataExplorer" --status 500 ; <drill attribute> ; assert text 'Failed to load.' + button 'Show details' ; playwright-cli unroute "**/api/hierarchies/**/dataExplorer" ; click 'Go to parent folder' ; click 'Hierarchy, Customers.' ; assert '14 Object' list
```

Evidence: In the report-editor ALL OBJECTS Data Explorer panel (template-test report, Customers hierarchy), routing **/api/hierarchies/**/dataExplorer to HTTP 500 then drilling an attribute renders an inline error: a plain text node 'Failed to load.' plus a '.show-detail' / button 'Show details' link inside the panel (no toast, no modal). After playwright-cli unroute + 'Go to parent folder' (button 'Go to parent folder') back to the Data Explorer root and re-entering the Customers hierarchy, the panel re-fired the now-unrouted fetch and recovered to the full '14 Object' attribute list with no error.
## To force a Data Explorer batch-fetch 500, use route pattern '**/dataExplorer' (the fixture-guide's '**/api/hierarchies/**/dataExplorer' did NOT match on this 26.07 build)

```text
playwright-cli route '**/dataExplorer' --status 500   # then click 'text=Next 50 items...'; playwright-cli unroute to recover; confirm with playwright-cli network | grep dataExplorer
```

Evidence: playwright-cli route '**/api/hierarchies/**/dataExplorer' --status 500 registered (route-list showed it active) but the actual POST https://.../api/hierarchies/B793.../dataExplorer returned [200] -- the double-glob-with-segment pattern did NOT intercept. After playwright-cli unroute + playwright-cli route '**/dataExplorer' --status 500, the same POST returned [500] Internal Server Error on the next 'Next 50 items...' click. Verified via playwright-cli network grep dataExplorer.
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
## Commit multi-selected Data Explorer tree elements to the Report Filter via drag onto .report-filter-container, NOT the right-click 'Add to Report Filter' (which no-ops under synthetic input)

```text
playwright-cli drag ".ant-tree-title:has-text('Alexandria')" ".report-filter-container"
```

Evidence: Data Explorer tree multi-select on this 26.07 build: held-Shift around real clicks works on '.ant-tree-title:has-text(NAME)' (a plain click sets the anchor, a Shift-click range-selects to it; verified Albany/Albert City/Alexandria = 3 .ant-tree-treenode-selected). The right-click context menu item 'Add to Report Filter' (li[aria-label="Add to Report Filter"]) reliably OPENS but its click does NOT actuate under synthetic input (returns 'waiting 500ms', filter unchanged). The reliable commit path is DRAG: playwright-cli drag ".ant-tree-title:has-text('Alexandria')" ".report-filter-container" - this commits ALL currently-selected elements into one qualification card (.report-filter-container then reads 'Customer City Albany Albert City Alexandria').
## ALL OBJECTS level combobox is pointer-intercepted in list mode; open it with focus()+Enter, not a click

```text
playwright-cli --raw eval '() => document.querySelector("#rc_select_0").focus()'; playwright-cli press Enter; /* then tag .ant-select-tree-node-content-wrapper[nth] data-qa-pick and click it */
```

Evidence: In list/Normal presentation the ALL OBJECTS level combobox (#rc_select_0, [role=combobox]) is overlaid by a .ant-select-selection-item / .object-tooltip-children-container span that intercepts pointer events, so a Playwright click on the selector/arrow/input times out with 'subtree intercepts pointer events'. Focusing the input via el.focus() then keyboard Enter (the aria-label literally says 'Press Enter to change dropdown selection') reliably opens the tree-select dropdown; pick a level by tagging the .ant-select-tree-node-content-wrapper and real-clicking it.
## Report Save-with-comment writes a 'Change' row to the report Change Journal; the comment lands verbatim in the Comments column (newest row on top). Read via Workstation direct URL type=3 for reports.

```text
goto /apps/workstation/#/properties/<reportId>?type=3&projectId=<pid>&tab=changeJournal ; journal is iframe#changeJournal (same-origin ag-grid). Read: document.getElementById('changeJournal').contentDocument.querySelectorAll('.ag-center-cols-container .ag-row .ag-cell[col-id]') -> col-ids objectName/changeType/user/transactionType/date/comments
```

Evidence: Edited Library report R01 (DB49F905974DC4FC08323E924D245206, MicroStrategy Tutorial), added a metric, clicked toolbar Save -> a 'User Comments' dialog appeared (textbox 'Optional description of changes', ref filled via getByRole textbox name 'Optional description of'). Confirming Save wrote a new Change Journal row. Read it in Workstation.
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
