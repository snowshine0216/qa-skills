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
## Object-browser context-menu clicks must be scoped to `.ant-dropdown:not(.ant-dropdown-hidden)` — the existing `.ant-dropdown-menu-item:has-text(...) >> nth=0` recipe silently no-ops once a SECOND context menu has been opened, because the first menu stays in the DOM as a hidden 0x0 twin with IDENTICAL item text and wins nth=0.

```text
playwright-cli click '.ant-dropdown:not(.ant-dropdown-hidden) .ant-dropdown-menu-item:has-text("Add to Columns")'   # NOT '>> nth=0'
```

Evidence: Report editor 26.08 (11.6.0800), report RPT_DerivedElements. Right-clicked 'Attribute, Category.' -> 'Add to Rows' with `.ant-dropdown-menu-item:has-text("Add to Rows") >> nth=0` WORKED (only one dropdown existed). Then right-clicked 'Metric, Revenue.' -> the same nth=0 form for 'Add to Columns' reported success but the metric never landed (Columns(0)/Metrics(0), dropzone stuck at '1 Attribute') and the live menu stayed visibly open on screenshot. DOM probe of `.ant-dropdown` showed TWO nodes: [0] className contains 'ant-dropdown-hidden', rect 0x0, items 'Add to Report Objects|Add to Rows|Add to Columns|Add to Page-by|Add to Report Filter|Add to Report Limit'; [1] hidden=false, rect 142x188, identical item list. nth=0 was resolving to the stale hidden Category menu. Re-clicking with the `:not(.ant-dropdown-hidden)` scope committed immediately: dropzone went '1 Attribute' -> '1 Attribute , 1 Metric'.
## `.vis-dropzone` resolves to TWO nodes in the Library report editor — a STALE placeholder ('Add attributes and/or metrics.') at nth=0 and the LIVE count chip ('1 Attribute , 1 Metric') at nth=1. `document.querySelector('.vis-dropzone')` therefore returns the placeholder forever and makes a SUCCESSFUL add look like a failure. Read the count chip by matching /Attribute|Metric/ across ALL .vis-dropzone nodes, never querySelector/nth=0.

```text
// WRONG (always reads the stale placeholder): document.querySelector('.vis-dropzone').textContent
// RIGHT:
[...document.querySelectorAll('.vis-dropzone')].map(e => e.textContent.trim())
  .find(t => /\d+\s+(Attribute|Metric)/.test(t))   // => '1 Attribute , 1 Metric'
```

Evidence: Building RPT_OverwriteTarget (blank report, 26.07, tec-l-1183620) — right-click 'Attribute, Region.' -> 'Add to Rows' with the correctly-scoped `.ant-dropdown:not(.ant-dropdown-hidden)` selector. The documented verification `document.querySelector('.vis-dropzone').textContent` returned 'Add  attributes and/or  metrics. ' — i.e. UNCHANGED — implying the add had failed. It had NOT failed. A probe of ALL matches returned exactly two nodes, both offsetHeight=28: [0] {t:'Add  attributes and/or  metrics.'} (placeholder) and [1] {t:'1 Attribute'} (live chip). After adding 'Metric, Units Sold.' to Columns, node[1] advanced to '1 Attribute , 1 Metric' while node[0] stayed frozen on the placeholder text. REPORT OBJECTS independently confirmed both objects landed (['Region','Units Sold']), and the report ran to 8 rows of real data.
## `.object-item-container` is NOT scoped to the ALL OBJECTS search results — the REPORT OBJECTS panel uses the SAME class, so already-added objects are silently mixed into any search-result read. Scope every object-browser read/click to `.objectBrowserContainer .object-item-container`. The panel's 'N Object' header is also unreliable as a cross-check (reported 23 against 19 real results).

```text
// WRONG: [...document.querySelectorAll('.object-item-container')]  // includes REPORT OBJECTS rows
// RIGHT:
const ob = document.querySelector('.objectBrowserContainer');
[...ob.querySelectorAll('.object-item-container')].map(e => e.textContent.trim());
playwright-cli click '.objectBrowserContainer .object-item-container[aria-label="Metric, Units Sold."]' right
```

Evidence: Building RPT_OverwriteTarget (26.07, tec-l-1183620). After adding the Region attribute to Rows, entering the Metrics shortcut and searching 'Profit' returned 20 `.object-item-container` nodes whose FIRST entry was 'Region' — aria-label plainly 'Region' with no 'Metric,' prefix, i.e. not a search result at all. An ancestor walk from that node returned the chain report-objects -> reportObjectsContainer -> mixedViewContainer, while the true results' closest panel was objectBrowserContainer. Re-scoping to `.objectBrowserContainer .object-item-container` returned exactly 19 nodes, all genuine 'Metric, X.' results. Separately, the visible 'N Object' header read '23 Object' — matching neither 20 nor 19 — so it cannot be used to detect truncation/virtualization.
## Getting from the Attributes shortcut back to the Metrics shortcut needs TWO 'Go to parent folder' clicks, not one — the first click lands on 'Schema Objects' (an intermediate level with no shortcut tiles), the second reaches 'MicroStrategy Tutorial' where the Attributes/Metrics/Hierarchies/Data Explorer shortcuts live. Poll the level label instead of assuming a fixed number of clicks.

```text
# Walk up until the shortcut tiles reappear (do NOT assume one click):
for i in 1 2 3; do
  playwright-cli --raw eval '() => ({ level: (document.querySelector(".ant-select-selection-item")||{}).textContent, shortcuts: document.querySelectorAll("[aria-label^=\"Shortcut,\"]").length })'
  # stop once shortcuts > 0 (level == 'MicroStrategy Tutorial')
  playwright-cli click 'span[aria-label="Go to parent folder"]'; sleep 3
done
```

Evidence: Building RPT_OverwriteTarget (26.07, tec-l-1183620). After adding Region from inside the Attributes shortcut, one click on span[aria-label='Go to parent folder'] moved the level combobox to 'Schema Objects' and rendered ZERO [aria-label^='Shortcut,'] tiles — the level listed Region plus folders (Attributes, Facts, Functions and Operators, Hierarchies, Partition Mappings, Tables, Transformations) and hierarchies (Customers, Geography). A second 'Go to parent folder' click moved the level to 'MicroStrategy Tutorial' and restored all four shortcut tiles: 'Shortcut, Attributes.', 'Shortcut, Metrics.', 'Shortcut, Hierarchies.', 'Shortcut, Data Explorer.'. The Metrics shortcut was only clickable at that second level.
## A Save-As copy of an executed report reopens WITH data in the default consumption/view mode (confirms AC3), but the SAME object's /edit URL always shows 'Data Retrieval Paused' in the grid/page-by headers regardless of the attached instance's real executed state -- the editor's paused-label is a presentational default, not a reflection of actual data availability.

```text
view mode: goto '.../app/<projId>/<objId>' (or click the search result) -> URL becomes '.../<objId>/K53--K46' (no /edit), grid populated immediately, no 'Data Retrieval Paused' text.
edit mode: goto '.../app/<projId>/<objId>/edit' -> redirects to '.../<objId>/K53--K46/edit' (same instance retained) but headings read 'Page-by (Data Retrieval Paused)' / 'Grid View (Data Retrieval Paused)'.
```

Evidence: On BCIN8324_S01_SaveAsCopy (Save-As copy of an executed report QA-BCDA8653-Category-Revenue, Library 26.08/11.6.0800, tec-l-1183620), opening via the default click path (search result link -> consumption view URL .../<id>/K53--K46, no /edit) rendered the grid IMMEDIATELY populated with the source report's executed data (Books $2,640,094 / Electronics $24,391,303 / Movies $4,098,943 / Music $3,893,367) and no 'Data Retrieval Paused' text anywhere in body.innerText. Navigating the SAME object id to the /edit URL redirected to .../K53--K46/edit (same retained instance) but rendered BOTH 'Page-by (Data Retrieval Paused)' and 'Grid View (Data Retrieval Paused)' headings -- the editor resets to design/paused presentation even though a valid executed instance (K53--K46) is attached and the consumption view of the identical object shows real data.
## Library report Save As reuses the running instance: POST /api/model/reports/<srcObjId>/instances/saveAs sends header x-mstr-ms-instance=<runningInstanceId> and body flag reuseInstance:true, and the newly saved object is NEVER re-fetched (201 response drives an in-place editor rebind).

```text
POST /MicroStrategyLibrary/api/model/reports/<srcObjId>/instances/saveAs
header: x-mstr-ms-instance: <runningInstanceId>
body: {"overwrite":false,"name":"<n>","destinationFolderId":"<folderId>","promptOptions":{"saveAsWithAnswers":true,"saveAsFilterWithPrompts":true,"saveAsTemplateWithPrompts":true},"reuseInstance":true}
=> 201
# isolate burst: playwright-cli network --clear; <click Save>; playwright-cli network --filter saveAs --request-body --request-headers
# negative oracle: playwright-cli network --filter <newObjId>  => empty means no fresh fetch
```

Evidence: Report editor Save As on QA-BCDA8653-Category-Revenue (obj 3EBE90B019489952A5DF3F82023037A8, 26.08/11.6.0800). Captured running instance AFA35B65F1410C52B3A40EA8E5DE4C3C from the Resume POST .../instances/AFA35B.../manipulations=>200, then ran `playwright-cli network --clear` immediately before clicking Save to isolate the burst. The ENTIRE Save As burst = POST /api/model/reports/3EBE90B019489952A5DF3F82023037A8/instances/saveAs => 201, plus POST /api/library => 204 x2 (library/recents registration). The saveAs request carries request header `x-mstr-ms-instance: AFA35B65F1410C52B3A40EA8E5DE4C3C` (identical to the pre-save running instance) and request body {"overwrite":false,"name":"BCIN8324_S10_InstanceReuse","destinationFolderId":"3F1869A6B24845F5B7B9B69BDF69C61B","description":"","promptOptions":{...},"reuseInstance":true}. Negative check: `network --filter <newObjId>` returned EMPTY - zero requests reference the new object id 1C786C541940628612FD918365CFE921, i.e. no definition GET, no new instance POST, no re-execution. performance.getEntriesByType('resource') shows AFA35B65... as the only instance ever referenced. Editor updated in place (title -> BCIN8324_S10_InstanceReuse, URL -> /app/<proj>/1C786C541940628612FD918365CFE921/edit) with grid data intact (4 rows) and no page reload.
## Save Report (Save As) dialog Name field is input.mstrmojo-SaveAsEditor-nameInput, NOT a value-matched .ant-input; sibling fields are .mstrmojo-SaveAsEditor-descInput and the commit button is .mstrmojo-Button.okButton.

```text
playwright-cli fill 'input.mstrmojo-SaveAsEditor-nameInput' 'NewName'   # Name (pre-filled w/ source name)
# Description: textarea.mstrmojo-SaveAsEditor-descInput
# Save in dropdown: div.mstrmojo-DropDownButton
# Commit: playwright-cli click '.mstrmojo-Button.okButton:has-text("Save")'   (x=907 y=802)
# Folder pick: click '.mstrmojo-TreeNode-text:text-is("Shared Reports")' then dblclick '.mstrmojo-OBListItemText:text-is("<Folder>")'
```

Evidence: On Library 26.08 (11.6.0800.00648) report editor, File > 'Save As...' opens the legacy mstrmojo 'Save Report' dialog. Enumerating all visible inputs showed the Name field is NOT an .ant-input: the three visible .ant-input nodes all belong to the editor panels behind the dialog (Search boxes at x=63/43/286) and all have value ''. The real Name field is input.mstrmojo-SaveAsEditor-nameInput (id mstr560, x=757 y=264 w=294) pre-filled with the source report name. A value-matched .ant-input lookup therefore matches nothing (or the wrong panel input).
## New Report dialog 'Select Template' list = discriminating oracle for the report template flag; search it, do not enumerate (ReactVirtualized renders only ~16 tiles).

```text
playwright-cli fill '.ant-modal.mstrd-dossier-creator-wrapper input[aria-label="Search Input"]' '<reportName>'; sleep 3; playwright-cli --raw eval '() => [...document.querySelectorAll(".template-item")].map(e=>e.innerText.trim())'  // non-empty => template flag set
```

Evidence: On 26.08 (tec-l-1183620), the New Report dialog's 'Select Template' tile grid is a DISCRIMINATING oracle for a report's template flag: it lists ONLY template-flagged reports. Verified by search (input[aria-label='Search Input'] inside .ant-modal.mstrd-dossier-creator-wrapper): 'lumin' -> 2 tiles ('total -lumin', 'total -lumin template') = flag present; negative controls 'BCIN8324' (Save-As copies), 'BaseReport', 'cubeReport', 'Category-Revenue' -> [] (zero tiles) = flag absent. The tile grid is ReactVirtualized (scrollHeight 5040 vs clientHeight 473) so only ~16 .template-item tiles render at once - ALWAYS search rather than enumerating the DOM, or you will get false negatives.
## Save As dialog = mstrmojo SaveAsEditor with inline .mstrmojo-setAsTemplate-checkbox / .mstrmojo-certify-checkbox; the 'Set as Template' label uses a NBSP so plain-space text filters silently match zero elements - use /Set\s+as\s+Template/i.

```text
// nbsp-tolerant locate + state read (plain /Set as Template/ returns []):
const cb = [...document.querySelectorAll('*')].find(e=>e.offsetParent&&e.children.length===0&&/Set\s+as\s+Template/i.test(e.textContent||'')).closest('.mstrmojo-CheckBox');
cb.getAttribute('aria-checked'); // 'false' | 'true'
// File-menu oracle for current object's flag:
document.querySelector('.mnu-setAsTemplate').innerText; // 'Unset as Template' => flag currently SET
```

Evidence: 26.08 report editor File > Save As... opens the legacy mstrmojo SaveAsEditor (root .mstrmojo-Editor-content, 450x544 at x=616,y=248) containing input.mstrmojo-SaveAsEditor-nameInput plus TWO inline flag checkboxes: .mstrmojo-CheckBox.mstrmojo-certify-checkbox ('Certified Report') and .mstrmojo-CheckBox.mstrmojo-setAsTemplate-checkbox ('Set as Template'), both role=checkbox with aria-checked. VERIFIED TRAP: the 'Set as Template' LABEL text contains a NON-BREAKING SPACE (charCode 160) - a plain-space DOM filter /Set as Template/ matches ZERO elements while innerText renders normally and JSON.stringify does not visibly escape it. 'Certified Report' matched only because /Certified/ is a single word. JS \s DOES match \u00a0, so /Set\s+as\s+Template/i works. Separately, the File menu itself carries a .mnu-setAsTemplate menuitem whose span text toggles 'Set as Template' <-> 'Unset as Template' = independent read-only oracle of the CURRENT object's template flag.
## Library 26.08 report Save-As dialog exposes the template flag as span.mstrmojo-setAsTemplate-checkbox (role=checkbox, aria-checked), alongside .mstrmojo-certify-checkbox; the dialog is invisible to [role=dialog] probes.

```text
const dlg=document.querySelector('.mstrmojo-SaveAsEditor'); dlg.querySelector('.mstrmojo-setAsTemplate-checkbox').getAttribute('aria-checked'); // 'false'|'true'
playwright-cli fill 'input.mstrmojo-SaveAsEditor-nameInput' '<name>'
playwright-cli dblclick '.mstrmojo-SaveAs-OB .mstrmojo-OBListItemText:has-text("<folder>")'
playwright-cli click '.mstrmojo-SaveAsEditor .mstrmojo-Button.okButton'
```

Evidence: On Library 26.08 (11.6.0800.00648) report editor, File > Save As... opens the legacy mstrmojo dialog div.mstrmojo-Editor.mstrmojo-SaveAsEditor (title 'Save Report'). It carries TWO inline flag checkboxes rendered as SPANs with role=checkbox and aria-checked: span.mstrmojo-CheckBox.mstrmojo-certify-checkbox ('Certified Report') and span.mstrmojo-CheckBox.mstrmojo-setAsTemplate-checkbox ('Set as Template'). Both default to aria-checked=false. Name = input.mstrmojo-SaveAsEditor-nameInput, description = textarea.mstrmojo-SaveAsEditor-descInput, folder combo = .mstrmojo-DropDownButton (opens .mstrmojo-OBNavigatorPopup tree), folder list = .mstrmojo-SaveAs-OB with .mstrmojo-OBListItemText rows (dblclick to enter), commit = .mstrmojo-Button.okButton. Generic [role=dialog]/[class*=Dialog] selectors return ZERO visible nodes for this dialog.
## Report template flag can be read without REST: the editor File menu shows 'Unset as Template' when the report IS a template and 'Set as Template' when it is not — a true/false discriminating oracle.

```text
playwright-cli click 'text=File'; playwright-cli --raw eval '() => [...document.querySelectorAll("[class*=MenuItem]")].filter(e=>e.offsetHeight>0&&e.children.length<=2).map(e=>e.textContent.trim()).filter(t=>/^(Set|Unset) as Template$/.test(t))'  // ['Unset as Template'] => IS template; ['Set as Template'] => NOT
```

Evidence: The report editor File menu item for the template flag is STATEFUL and toggles its label: a report that IS a template renders 'Unset as Template'; a report that is NOT renders 'Set as Template'. Verified as a discriminating oracle on 26.08: source report 'total -lumin' (AE1E6E8079493DAD2610169FAA586893) showed 'Unset as Template' (=IS a template) both before and after the Save-As, while its Save-As child BCIN8324_S15_TemplateOff (97C25AD611476320608BD697BE26B19C, saved with .mstrmojo-setAsTemplate-checkbox aria-checked=false) showed 'Set as Template' (=NOT a template). Same probe, opposite results on the two objects in the same session.
## Save-As 'Set as Template' is applied by a SEPARATE follow-up PUT /api/objects/<newObjId>?type=3 body {"template":true}, never in the saveAs request body; promptOptions.saveAsTemplateWithPrompts is an unrelated prompt option.

```text
playwright-cli network --clear; <click .mstrmojo-SaveAsEditor .okButton>; playwright-cli network --filter 'objects/<newObjId>' --request-body
# => PUT /api/objects/<newObjId>?type=3 => 200  Request body: {"template":true}
```

Evidence: Report editor Save As on 'total -lumin' (AE1E6E8079493DAD2610169FAA586893, 26.08/11.6.0800) with the inline 'Set as Template' checkbox CHECKED. Isolated the burst with `playwright-cli network --clear` immediately before clicking .mstrmojo-SaveAsEditor .okButton. The full burst = 4 requests: (1) POST /api/model/reports/AE1E6E80.../instances/saveAs => 201 with body {"overwrite":false,"name":"BCIN8324_S14_TemplateOn","destinationFolderId":"3F1869A6B24845F5B7B9B69BDF69C61B","description":"","promptOptions":{"saveAsWithAnswers":true,"saveAsFilterWithPrompts":true,"saveAsTemplateWithPrompts":true},"reuseInstance":true} - this body carries NO template flag; (2) PUT /api/objects/F0A82976FA42D78153078D87FEFDC0E4?type=3 => 200 with body EXACTLY {"template":true} - this is what applies the flag, keyed on the NEW object id; (3-4) POST /api/library => 204 x2. TRAP: promptOptions.saveAsTemplateWithPrompts is a PROMPT option (save the template WITH its prompts) and is present regardless - it is NOT the 'Set as Template' flag. Reading only the saveAs body would wrongly conclude the flag was dropped.
## Report editor title bar exposes the certified flag as div.mstrd-CertifiedIcon[aria-label='Certified'] - the only in-editor certify oracle, since the File menu has no certify toggle (unlike 'Set as Template').

```text
document.querySelectorAll('.mstrd-CertifiedIcon[aria-label="Certified"]').length  // 1 = certified, 0 = not certified (editor title bar, scope to editor page not Library listing)
```

Evidence: In the 26.08 Library report editor with RPT_CertifiedSource (E1C82EEDD74A748B381ADFAFEB6F7D2A) open in authoring mode, a DOM sweep for /cert/i across class and aria-label returned EXACTLY ONE node: div.mstrd-CertifiedIcon.mstrd-CertifiedIcon--expanded with aria-label='Certified', offsetHeight>0 (visible, rendered as a ribbon glyph left of the title 'RPT_CertifiedSource (Editing)'). The editor File menu contains NO certify toggle at all (visible items: New Report, Save, Save As..., Export to Excel/Google Sheets/CSV/PDF, Set as Template, Report Properties, Close, Select Theme, Objects/Editor/Filter/Format/Themes Panel, Page-by, Online Help) - so the File-menu label-flip oracle that works for the TEMPLATE flag ('Set as Template') does NOT exist for certification.
## Library 26.08 report editor certify oracle = .mstrd-CertifiedIcon[aria-label="Certified"] rendered next to the object title in the editor chrome; there is NO File-menu certify toggle (unlike .mnu-setAsTemplate), so the title-bar badge is the in-editor read-only oracle.

```text
playwright-cli --raw eval '() => [...document.querySelectorAll(".mstrd-CertifiedIcon")].map(e=>({aria:e.getAttribute("aria-label"), y:Math.round(e.getBoundingClientRect().y), parentTxt:(e.parentElement||{}).textContent}))'   // editor chrome: [{aria:'Certified', y:11, parentTxt:'<Name>(Editing)'}] => certified; [] => not certified
```

Evidence: Library 26.08 (11.6.0800.00648), tec-l-1183620. Probed the editor chrome of RPT_CertifiedSource (E1C82EEDD74A748B381ADFAFEB6F7D2A, certified) => exactly ONE .mstrd-CertifiedIcon, aria-label='Certified', offsetHeight 21, rect x=762 y=11 w=26, parentElement textContent 'RPT_CertifiedSource(Editing)'. Same probe on the negative control QA-BCDA8653-Category-Revenue (3EBE90B019489952A5DF3F82023037A8, not certified) editor => [] (zero nodes). Opposite results, same probe, same session. NOTE: unlike the template flag there is NO 'Certify'/'Decertify' item in the report editor File menu - the enumerated File menu items were New/Open/Save/Save As.../Export to PDF/'Set as Template'/Report Properties/Close, with no certify entry.
## Save-As 'Certified Report' is applied by a follow-up PUT /api/objects/<newObjId>/certify?type=3&certify=true (dedicated /certify sub-resource, flag passed as a QUERY PARAM, empty body) - NOT by the saveAs body and NOT by the template-style PUT /api/objects/<id>?type=3 {"template":true}. The two flags use different mechanisms.

```text
playwright-cli network --clear; <click .mstrmojo-SaveAsEditor .mstrmojo-Button.okButton>; playwright-cli network --filter certify
# => PUT /api/objects/<newObjId>/certify?type=3&certify=true => 200   (no request body; certify=true|false in the query string)
```

Evidence: Report editor Save As on RPT_CertifiedSource (E1C82EEDD74A748B381ADFAFEB6F7D2A, 26.08/11.6.0800) with the inline 'Certified Report' checkbox CHECKED. Isolated with `playwright-cli network --clear` immediately before clicking .mstrmojo-SaveAsEditor .mstrmojo-Button.okButton. Full burst = 4 requests: (1) POST /api/model/reports/E1C82EED.../instances/saveAs => 201, body {"overwrite":false,"name":"BCIN8324_S16_CertifiedOn","destinationFolderId":"3F1869A6B24845F5B7B9B69BDF69C61B","description":"","promptOptions":{...},"reuseInstance":true} - carries NO certify flag; (2) PUT /api/objects/18E348096C40616602C47690EAD80A5F/certify?type=3&certify=true => 200 - this applies the flag, keyed on the NEW object id, with NO request body; (3-4) POST /api/library => 204 x2.
## Library global-search listing is a second independent certify oracle: read '.mstrd-CertifiedIcon[aria-label="Certified"]' scoped INSIDE each top-level '.mstrd-GlobalSearchResultListItem' row - never count badges globally, and filter out the nested class twins that repeat every row 4-5x.

```text
playwright-cli --raw eval '() => [...document.querySelectorAll(".mstrd-GlobalSearchResultListItem")].filter(e=>e.className.trim()==="mstrd-GlobalSearchResultListItem" && e.offsetHeight>0).map(r=>({ name:(r.querySelector("[class*=title]")||r).textContent.trim(), cert: !!r.querySelector(".mstrd-CertifiedIcon[aria-label=Certified]") }))'
```

Evidence: Library 26.08 global search results for 'BCIN8324_S1' (10 rows). Reading the badge PER ROW returned exactly one certified row: BCIN8324_S16_CertifiedOn=true; the other 9 (S17_CertifiedOff, S14_TemplateOn, S15_TemplateOff, S13_MetaData, S12_InPlace, S11_IdentityCarry, S10_InstanceReuse, S01_SaveAsCopy, S03_RefreshCopy) all false. TRAP CONFIRMED: '.mstrd-GlobalSearchResultListItem' matches NESTED TWINS - the same row also resolves as -inner/-content/-link/-titleIcon descendants, so an unfiltered querySelectorAll returns each row 4-5x with mismatched name/badge pairings. Filter on className.trim()==='mstrd-GlobalSearchResultListItem' to get the true top-level rows. Agreed with the independent editor-chrome oracle (.mstrd-CertifiedIcon next to '<Name>(Editing)') on the same objects.
## Confirm Overwrite is an in-page mstrmojo dialog with Yes/No buttons that matches none of the usual Alert/Confirm/mojoAlert selectors; locate it by exact button text, not by dialog class.

```text
// No == cancel. Tag by exact text (verify the tag landed before clicking):
const e=[...document.querySelectorAll('div.mstrmojo-Button.mstrmojo-WebButton')].find(el=>el.textContent.trim()==='No' && el.getBoundingClientRect().height>0);
e.setAttribute('data-qa','confirmNoBtn');
// then: playwright-cli click '[data-qa="confirmNoBtn"]'
```

Evidence: scenario-19: The overwrite confirmation renders as an in-page mstrmojo dialog titled 'Confirm Overwrite' with body 'The New Report "RPT_OverwriteTarget" already exists. Do you want to replace the existing one?'. Its buttons are Yes/No (NOT OK/Cancel). Probing [id^=mojoAlert], [class*=Alert], [class*=Confirm], [class*=mstrmojo-Dialog] returned an EMPTY array even while the dialog was visibly on screen. It is NOT a native dialog: it never wedged playwright-cli eval/snapshot, so dialog-dismiss/dialog-accept are unnecessary and would no-op. Cancel path: tag the button by exact text then real-click.
## A prompted report's Save As dialog adds a 'Prompt Options' block: checkbox 'Keep this report prompted' (default ON) + radio 'and use current answers as default' (default ON) / 'and discard current answers'; the radio items are plain .item nodes with aria-checked.

```text
const dlg=document.querySelector('.mstrmojo-SaveAsEditor');
// keep-prompted checkbox (default aria-checked=true on a prompted report):
[...dlg.querySelectorAll('[role=checkbox]')].find(e=>/Keep this report prompted/.test(e.textContent)).getAttribute('aria-checked');
// 2-way radio: tag then real-click the .item node (selected one also carries class 'item selected')
[...dlg.querySelectorAll('.item')].find(e=>/use current answers as default/.test(e.textContent)).getAttribute('aria-checked'); // 'true'
[...dlg.querySelectorAll('.item')].find(e=>/discard current answers/.test(e.textContent)).getAttribute('aria-checked'); // 'false'
```

Evidence: Library 26.08 (11.6.0800), report editor Save As on the PROMPTED report QA-ExprConst-Prompt-Report (4AF45C26704ECCD74D506AA3B7176761). The .mstrmojo-SaveAsEditor dialog rendered a third inline block 'Prompt Options' below .mstrmojo-certify-checkbox/.mstrmojo-setAsTemplate-checkbox: a checkbox 'Keep this report prompted' (.mstrmojo-CheckBox.chkBox, role=checkbox, aria-checked DEFAULT true) plus a 2-way radio group of .item nodes ('and use current answers as default' aria-checked=true + class 'item selected' by DEFAULT; 'and discard current answers' aria-checked=false). Clicking the discard .item flipped aria-checked to true and the sibling to false; clicking back restored it - the radio actuates on a plain click of the .item node itself (no label-vs-row no-op seen here, unlike .mstrmojo-CheckBox rows). States survived folder navigation in the same dialog.
## A confirmed Save-As overwrite keeps the TARGET's object id and name, replaces only its content, and rebinds the open editor to that target id in place with NO page reload (sentinel survives). The source object is left untouched.

```text
playwright-cli --raw eval '() => { window.__qaSentinel18 = "s18-" + Date.now(); return window.__qaSentinel18; }'
# ...perform Save As + confirm Yes...
playwright-cli --raw eval '() => ({ sentinel: window.__qaSentinel18, url: location.href })'
# sentinel non-null + url now carries the TARGET object id => in-place rebind, no reload
```

Evidence: scenario-18 (Library 26.08/11.6.0800). After confirming Yes on Confirm Overwrite, the editor URL flipped from the SOURCE id (.../3EBE90B019489952A5DF3F82023037A8/K53--K46/edit) to the TARGET id (.../A2F84B1B5C451F593C1DF0A75B52D840/edit) with document.title 'RPT_OverwriteTarget'. A page-lifetime sentinel planted before the save (window.__qaSentinel18='scenario18-1784242393954') was STILL PRESENT after the 201, proving no page reload — the editor rebinds in place onto the overwritten object. Control: a subsequent real playwright-cli goto of the same object id returned sentinel=null, confirming the sentinel is genuinely reload-destroyed and its survival was meaningful. The overwrite REPLACES content but PRESERVES the target's name and object id; the source object remained intact under its own name (QA-BCDA8653-Category-Revenue, 4 rows).
## Correction to the scenario-19 note: [id^=mojoAlert] does NOT reliably return an empty array during Confirm Overwrite (returned 1 node on a repeat run). Locate the dialog only by exact Yes/No button text among div.mstrmojo-Button.mstrmojo-WebButton; treat class-based dialog probes as unusable in both directions.

```text
const yes=[...document.querySelectorAll('div.mstrmojo-Button.mstrmojo-WebButton')].filter(e=>e.textContent.trim()==='Yes' && e.getBoundingClientRect().height>0);
yes[0].setAttribute('data-qa','confirmYesBtn');
// then: playwright-cli click '[data-qa="confirmYesBtn"]'   (a selector click DOES actuate this dialog)
```

Evidence: scenario-18 (Library 26.08/11.6.0800), while the Confirm Overwrite dialog was visibly on screen: [class*=Alert]=0, [class*=Confirm]=0, [class*=mstrmojo-Dialog]=0 — BUT [id^=mojoAlert] returned 1 node, not the empty array recorded by scenario-19. The node was not further identified, so [id^=mojoAlert] must not be trusted either as a presence OR an absence signal for this dialog. What worked deterministically in both runs: filter div.mstrmojo-Button.mstrmojo-WebButton on exact trimmed text 'Yes'/'No' with getBoundingClientRect().height>0, tag with data-qa, then real-click the tag. Yes/No each resolved to exactly 1 visible node.
## promptOptions.saveAsWithAnswers IS a discriminating oracle for the Save-As 'discard current answers' radio (false=discard, true=keep-as-default) - it is NOT the non-discriminating flag that earlier runs assumed.

```text
playwright-cli network --clear; <click .mstrmojo-SaveAsEditor .mstrmojo-Button.okButton>; playwright-cli network --filter saveAs --request-body
# 'and discard current answers' selected => promptOptions.saveAsWithAnswers: false
# 'and use current answers as default' (default)  => promptOptions.saveAsWithAnswers: true
# NOTE: saveAsFilterWithPrompts / saveAsTemplateWithPrompts stay true in BOTH cases (those two are the non-discriminating ones).
```

Evidence: Scenario-21, Library 26.08 (11.6.0800), report editor Save As on the PROMPTED report QA-ExprConst-Prompt-Report (4AF45C26704ECCD74D506AA3B7176761). Ran `playwright-cli network --clear` immediately before clicking .mstrmojo-SaveAsEditor .mstrmojo-Button.okButton with 'Keep this report prompted'=aria-checked true AND the radio flipped to 'and discard current answers' (aria-checked true). The captured POST /api/model/reports/4AF45C26.../instances/saveAs => 201 body was {"overwrite":false,"name":"BCIN8324_S21_PromptDefaultDiscard","destinationFolderId":"3F1869A6B24845F5B7B9B69BDF69C61B","description":"","promptOptions":{"saveAsWithAnswers":false,"saveAsFilterWithPrompts":true,"saveAsTemplateWithPrompts":true},"reuseInstance":true} - i.e. saveAsWithAnswers=FALSE, whereas every prior capture in this run (default 'use current answers as default') showed saveAsWithAnswers=true. Independently confirmed by the outcome oracle: a fresh open of the new object D18CA0EBE54209E35CFB57A466403A18 re-prompted with metric pulldown '- none -', Value input '' and Selected empty (no trace of the 0.0123/0.0456 answers held by the source instance at save time).
## Library report-editor re-prompt control = span[data-feature-id='report-authoring-toolbar-prompt']; BI Web's #tbReprompt does NOT exist in Library and no reprompt-named selector matches anything.

```text
playwright-cli click '[data-feature-id="report-authoring-toolbar-prompt"]'   # re-opens prompt dialog; verify via !!document.querySelector('div.mstrPromptEditorButtonRun'). Sibling toolbar ids: report-authoring-toolbar-re-execute, -pause, -sql-view, -save.
```

Evidence: Library 26.08 (11.6.0800) report editor on BCIN8324_S23_RepromptCopy. A DOM sweep for /reprompt|re-prompt/i across className/aria-label/id/title returned ZERO nodes, and #tbReprompt (the BI Web control) does not exist in Library (count 0). Enumerating every visible [data-feature-id] in the editor surfaced 'report-authoring-toolbar-prompt' -- a SPAN, role=button, tabindex=0, class 'mstr-ws-icons mstr-icons-single-icon single-icon-library-prompt', at rect centre (254,61), with NO aria-label and NO title. A real playwright-cli click on it re-opened the prompt dialog (div.mstrPromptEditorButtonRun present) pre-filled with the previous answers.
## Only a fresh goto + Resume reveals a report's SAVED prompt default; the toolbar re-prompt echoes the live instance's answers. Verified discriminating: live=5000000 vs fresh-nav=1000 in the same session.

```text
# WEAK oracle (echoes the LIVE instance's answers, passes trivially):
playwright-cli click '[data-feature-id="report-authoring-toolbar-prompt"]'
# STRONG oracle for the SAVED default - fresh page load, then Resume:
playwright-cli goto "$LIB/app/<projId>/<newObjId>/edit"; sleep 12
playwright-cli click '[data-feature-id="report-authoring-toolbar-resume"]'; sleep 10
playwright-cli --raw eval '() => { const r=document.querySelector(".mstrPromptEditor"); return [...r.querySelectorAll("input[type=text]")].find(e=>e.offsetHeight>0).value; }'
# Make it DISCRIMINATING: change the live answer to a different known-good value BEFORE the fresh nav,
# so a live-echo and a true saved default cannot produce the same string.
```

Evidence: scenario-27, Library 26.08 (11.6.0800). Built a DISCRIMINATING pair to separate 'saved prompt default' from 'live-instance echo' on BCIN8324_S27_NumberPromptCopy (313FC057A34D9258F606F0AD16C8E62B, Save-As child of RPT_ValuePromptNumber with promptOptions.saveAsWithAnswers=true). (1) Answered the number prompt 1000 -> Save As -> the toolbar re-prompt [data-feature-id='report-authoring-toolbar-prompt'] pre-filled '1000'. That alone is NOT proof of a saved default. (2) Re-answered 5000000 in the SAME live editor and ran (grid collapsed 2 rows -> 1 row, USA only) so the LIVE instance now held 5000000 while the SAVED default was still 1000. (3) playwright-cli goto the new object's /edit URL (fresh page load) + click [data-feature-id='report-authoring-toolbar-resume'] -> the prompt dialog pre-filled '1000', NOT 5000000. Running it returned the 1000 baseline (USA $31,120,946 + Web $3,902,762).
## Deliberately diverge the live instance from the saved answer (re-prompt live with a DIFFERENT value) before the fresh-nav check - otherwise 'saved default' and 'live-instance echo' are indistinguishable and a Save-As-prompt-survival test passes trivially.

```text
# 1. baseline: fresh /edit + Resume on the SOURCE -> Value input MUST be empty (else no discrimination)
# 2. answer + run + Save As (promptOptions.saveAsWithAnswers:true, reuseInstance:true)
# 3. diverge the LIVE instance so it cannot masquerade as the saved default:
playwright-cli click '[data-feature-id="report-authoring-toolbar-prompt"]'
playwright-cli fill '#id_mstrNN_txt' 'Web'      # different from the saved 'USA'
playwright-cli click 'div.mstrPromptEditorButtonRun'
# 4. force a fresh instance - goto the SAME /edit URL retains it; navigate AWAY first:
playwright-cli goto "$LIB/app"; sleep 8
playwright-cli goto "$LIB/app/<projId>/<newObjId>/edit"; sleep 15
playwright-cli click '[data-feature-id="report-authoring-toolbar-resume"]'
# Value == 'USA' (saved default) and NOT 'Web' (live instance) => persistence proven
```

Evidence: scenario-28, Library 26.08 (11.6.0800), tec-l-1183620. Save As of prompted report RPT_ValuePromptText -> BCIN8324_S28_TextPromptCopy (FEA492AC6142CFA38F44BDAD9C453FBC) with promptOptions.saveAsWithAnswers:true + reuseInstance:true => 201. Three-way discrimination: (1) NEGATIVE BASELINE - fresh /edit + Resume on the SOURCE raised the prompt with Value input #id_mstr21_txt EMPTY (value ''), proving the prompt carries no inherent default; (2) LIVE-INSTANCE ECHO - the toolbar re-prompt [data-feature-id='report-authoring-toolbar-prompt'] on the just-saved copy echoed 'USA', but since saveAs reuses the source instance this echo is NOT evidence of persistence; (3) DIVERGENCE PROOF - re-prompting the LIVE instance with a different answer 'Web' re-executed the grid to Web $3,902,762 (stale USA $31,120,946 row gone), then navigating AWAY to /app and BACK to the copy's /edit + Resume raised the prompt pre-filled 'USA', i.e. the SAVED default, provably distinct from the live instance's 'Web'. Running it produced USA $31,120,946, 1 Rows, no instance-mismatch, no 4xx/5xx.
## Library CONSUMPTION-mode re-prompt control is [data-feature-id="navbar-reprompt"] (sibling: navbar-reexecute) — distinct from the EDITOR's [data-feature-id="report-authoring-toolbar-prompt"]; each exists only on its own surface.

```text
playwright-cli click '[data-feature-id="navbar-reprompt"]'   # consumption view; fires POST /api/documents/<objId>/instances/<instId>/rePrompt => 200
# editor equivalent (different surface): playwright-cli click '[data-feature-id="report-authoring-toolbar-prompt"]'
```

Evidence: Scenario-26, Library 26.08 (11.6.0800.00648), tec-l-1183620, report BCIN8324_S26_ValuePromptCopy (0B4575F33843B7E354E46DBE54165569) open in CONSUMPTION view (.../<objId>/K53--K46, no /edit). Enumerating visible [data-feature-id] nodes matching /prompt|re-?exec|refresh/i returned exactly ['navbar-reexecute','navbar-reprompt']. The editor-only control 'report-authoring-toolbar-prompt' documented elsewhere does NOT exist on this surface. A real playwright-cli click on [data-feature-id="navbar-reprompt"] re-opened the prompt dialog (div.mstrPromptEditorButtonRun visible) pre-filled with the prior answers, and fired POST /api/documents/<objId>/instances/<instId>/rePrompt => 200.
## A Save-As copy of a PROMPTED report does NOT reopen already-executed — it re-prompts on every fresh open with the saved answers pre-filled as defaults (saveAsWithAnswers:true); only NON-prompted Save-As copies reopen showing data. reuseInstance:true does not survive a fresh open of a kept-prompted copy.

```text
# prompted copy, fresh nav -> prompt dialog pre-filled, 0 Rows:
#   pulldown .mstrListPulldownContent == 'Profit Margin'; input[id$=_txt].value == '0.0126'
# non-prompted copy, fresh nav -> data immediately, zero visible div.mstrPromptEditorButtonRun
# saved-default oracle (fresh nav only; the toolbar re-prompt echoes the LIVE instance instead):
playwright-cli goto '.../app/<proj>/<newObjId>'   # then read input[id$=_txt].value
```

Evidence: Scenario-26, Library 26.08 (11.6.0800.00648). Save-As of the PROMPTED report QA-ExprConst-Prompt-Report (4AF45C26704ECCD74D506AA3B7176761) while EXECUTED (24 rows, answer Profit Margin / 0.0126) with Save-As defaults 'Keep this report prompted'=true + 'and use current answers as default'=true. saveAs body carried reuseInstance:true, x-mstr-ms-instance=B8C5B463A74EAC6E74AD06B9534E3DEC (the live instance) and promptOptions.saveAsWithAnswers:true => 201, new obj 0B4575F33843B7E354E46DBE54165569. A FRESH navigation to the copy's consumption URL did NOT render data: it raised the prompt dialog at '0 Rows, 0 Columns', PRE-FILLED with the saved defaults (pulldown 'Profit Margin', Value input value exactly '0.0126'). Clicking Apply executed to 24 Rows, 2 Columns with REPORT FILTERS bar 'Profit Margin [greater than 0.013]' (display rounds 0.0126 -> 0.013). DISCRIMINATING CONTROL in the same session: BCIN8324_S10_InstanceReuse (1C786C541940628612FD918365CFE921), a Save-As copy of a NON-prompted executed report, opened at the same kind of URL IMMEDIATELY with data (4 Rows, 1 Columns, zero visible div.mstrPromptEditorButtonRun). So 'reopens with data' is a property of NON-prompted copies only.
## Save As on an ELEMENT-LIST prompted report persists the multi-element answer as the saved default (Selected set survives verbatim) and leaves the report executed in place - the same saveAsWithAnswers/reuseInstance contract already proven for value prompts extends to multi-element list answers.

```text
# Element-list prompt dual list (.mstrListCart) inside .mstrPromptEditor:
const r=document.querySelector('.mstrPromptEditor');
r.querySelector('.mstrListCartCellAvailableView').innerText;  // 'Available:|Books|Electronics|...'
r.querySelector('.mstrListCartCellSelectedView').innerText;   // 'Selected:|Books|Movies'  <- assert THIS before committing
# move controls (act on the HIGHLIGHTED row, not the clicked one):
playwright-cli click 'span.mstrBGIcon_tbAdd'        # titles: Add / Add All / Remove / Remove All
playwright-cli click 'span.mstrBGIcon_tbRemoveAll'
# saved-default check (toolbar re-prompt only echoes the LIVE instance):
playwright-cli goto "$BASE/<newObjId>/edit"; playwright-cli click '[data-feature-id="report-authoring-toolbar-resume"]'
```

Evidence: scenario-31, Library 26.08 (11.6.0800), tec-l-1183620. Save As of ELEMENT-LIST prompted report QA-ElemList-Prompt-Report (51A49E823E478867EEB8A287567C0FE4) -> BCIN8324_S31_ElementListCopy (A1FBE74DB14A3E373899EBBAA35DBF09), promptOptions.saveAsWithAnswers:true + reuseInstance:true, x-mstr-ms-instance=A29064247147D1E18C7A60B3A6D01CDC => 201. Four-leg discrimination: (1) NEGATIVE BASELINE - fresh /edit + Resume on the SOURCE raised the prompt with 'Selected: (none)', proving no inherent default; (2) answer A={Books,Movies} ran to Revenue $6,739,038 (= Books 2,640,094 + Movies 4,098,943), then Save As kept the grid executed in place (no re-fetch of the new id); (3) LIVE-INSTANCE ECHO - toolbar re-prompt on the copy echoed 'Selected: Books|Movies', which is NOT evidence since saveAs reuses the source instance; (4) DIVERGENCE PROOF - re-prompting the LIVE instance with B={Electronics} re-executed the grid to $24,391,303, then navigating AWAY to /app and BACK to the copy's /edit + Resume raised the prompt pre-filled 'Selected: Books|Movies' (the SAVED default, provably distinct from live B). Running it reproduced $6,739,038. Zero instance-mismatch, no mojoAlert; only non-2xx was the benign GET /api/objects/<id>?type=55 => 404 that fires on every fresh /edit.
## A saved PERSONAL ANSWER (distinct from the Save-As Prompt Options 'use current answers as default' block) survives Save As as a first-class, reusable object: the new copy's prompt page 'Select Answer' pulldown (div.mstrPromptEditorButtonRun / .mstrBGIcon_pa.mstrListBlockItemName) lists the SAME named answer (PA_Books) and clicking it re-applies the identical selection (Category=Books) and re-runs to the identical result (1 Row, Books $2,640,094).

```text
// Locate + open the personal-answer pulldown on any prompt page:
playwright-cli click 'text=Select Answer'
// list item selector (avoid bare text= -- collides with a hidden .mstrJSON textarea containing the same string):
playwright-cli click '.mstrBGIcon_pa.mstrListBlockItemName:has-text("PA_Books")'
// verify load: Selected: pane now shows the saved element(s)
// Apply/Run control (not a real <button>):
playwright-cli click 'div.mstrPromptEditorButtonRun'
// Fresh-object oracle: goto the Save-As copy's /edit URL fresh (navigate away then back), click Resume
// ([data-feature-id="report-authoring-toolbar-resume"]), open 'Select Answer' again -- PA_Books is
// still listed and still applies Books, proving the personal answer is a durable per-user object
// (not tied to the source object id), independent of the Save-As promptOptions.saveAsWithAnswers flag.
```

Evidence: scenario-40, Library 26.08 (11.6.0800), report RPT_PersonalAnswerPrompt (6379B57C0344107A7B86EBA028388EBF) with filter Shortcut to PMT_PersonalAnswerPrompt (#p_ansAllowed=Multiple). Personal answer PA_Books created in Stage 5, owned by mstr1.
## Library object-prompt dual-list Add/Remove controls are <span class=mstrBGIcon_tbAdd|tbRemove title=Add|Remove>, not <img> - an img-tag selector silently fails to match.

```text
playwright-cli click '.mstrPromptEditor span.mstrBGIcon_tbAdd[title="Add"]'
playwright-cli click '.mstrPromptEditor span.mstrBGIcon_tbRemove[title="Remove"]'
// row select: playwright-cli click '#ListBlockItem-<n>-<uniq>' (re-read id fresh each time via querySelectorAll('[role=option]'))
```

Evidence: On RPT_FilterSelectionPrompt (Library 26.08/11.6.0800, tec-l-1183620), the Library REPORT EDITOR's object-prompt (promptType=4) Available/Selected dual list (.mstrPromptEditor .mstrListCart) renders its Add/Remove/AddAll/RemoveAll toolbar as <span class="mstrBGIcon_tbAdd" title="Add" role="button">, NOT <img class="mstrBGIcon_tbAdd">. A selector-click on 'img.mstrBGIcon_tbAdd' reported 'does not match any elements' even though document.querySelector('.mstrBGIcon_tbAdd') found the node; the working selector is 'span.mstrBGIcon_tbAdd[title="Add"]' (sibling: span.mstrBGIcon_tbRemove[title="Remove"]). Each list row is a <div role="option" id="ListBlockItem-<n>-<uniq>" data-css="mstrListBlockItem" class="mstrListBlockItem"|"mstrListBlockItemSelected"> (single mutually-exclusive class token per the existing element-list-prompt finding) - click the row by its stable #ListBlockItem-<n>-<uniq> id (re-read after each Add/Remove since ids get reassigned when rows re-render), then click the Add/Remove span to move it between lists. Run/Apply button is div.mstrPromptEditorButtonRun (confirmed, matches existing docs).
## A chained/nested element-list prompt (outer gates inner via a shortcut filter) presents ONE modal at a time via .mstrPromptEditor, and the Index sidebar always shows a single entry numbered '1 <PromptName>' for whichever prompt is currently active -- it never shows '1 of 2'/'2 of 2' or both prompts simultaneously in the Index list. Clicking Apply on the outer prompt re-renders the SAME dialog with a fresh Index containing only the inner prompt, restricted (Available list) to elements gated by the outer answer.

```text
const r=document.querySelector('.mstrPromptEditor'); r.innerText // after outer Apply: 'Index\n\t1\t\nCall Center...' -- Index always has exactly 1 entry regardless of chain depth; verify gating via the Available: list count/content (e.g. 12 Region elements -> Boston+New York only for Call Center after Region=Northeast, vs Atlanta+Miami after Region=Southeast), not via Index entry count.
```

Evidence: scenario-38, Library 26.08 (11.6.0800), report RPT_NestedPrompt (CD1249EC934C1469D6C661847DA4821A) -> Save As BCIN8324_S38_NestedPromptCopy (E8F8B564F24B7D6EE2C7CC813E303853). Chain: PMT_NestedOuter_Region (element-list, Region) gates FLT_NestedPrompt_Region (shortcut filter) gates PMT_NestedInner_CallCenter (Call Center elements).
## Only editor-panel chip removals ('.object-card-item-unit .icon-clear.clear-icon') register in the report editor undo stack - object-browser adds (React prop OR real dblclick) and Report-Objects right-click 'Remove from Report' all land their edit WITHOUT enabling Undo. To create provable undo history, use the chip clear icon.

```text
playwright-cli click '.object-card-item-unit:has-text("Customer Region") .icon-clear.clear-icon'   # only reliable way to arm Undo
# add path that works but does NOT arm undo:
playwright-cli dblclick '.objectBrowserContainer .object-item-container[aria-label="Attribute, Customer City."]'
```

Evidence: 26.08 (11.6.0800) report editor, QA-BCDA8653-Category-Revenue. Four edit paths tested against [data-feature-id=report-authoring-toolbar-undo]: (1) add attribute 'Customer Region' by invoking the React onDoubleClick prop on .objectBrowserContainer .object-item-container -> LANDED (report objects +1, grid 4 -> 28 rows) but undo stayed DISABLED; (2) add 'Customer City' via a REAL playwright dblclick on the same container -> LANDED (grid 28 -> 83 rows) but undo stayed DISABLED; (3) right-click Report Objects item -> 'Remove from Report' (scoped .ant-dropdown:not(.ant-dropdown-hidden)) -> LANDED (object + header gone) but undo stayed DISABLED; (4) clicking the clear icon on the editor-panel chip - '.object-card-item-unit:has-text("Customer Region") .icon-clear.clear-icon' -> LANDED and undo IMMEDIATELY became ENABLED (disabled class dropped, opacity 0.5 -> 1). Ctrl+Z via `press body Control+z` did nothing. Also: a real dblclick on .object-item-container DOES browse folders (level dropdown 'MicroStrategy Tutorial' -> 'Attributes' -> 'Customers') and DOES add attributes, contradicting the 'dblclick is dead on 26.08' guidance.
## Save As on a never-executed (Data Retrieval Paused, no instance data) report does NOT force-run it: the saveAs call reuses the existing excludeData=true design instance (reuseInstance:true) and the new copy opens equally paused, with no extra network calls beyond saveAs+library.

```text
playwright-cli network --clear; <Save As via .mstrmojo-SaveAsEditor okButton>; playwright-cli network --filter saveAs --request-headers  # x-mstr-ms-instance=<reused paused instance>; cross-check: performance.getEntriesByType('resource').filter(e=>/instances/.test(e.name)) -> the ONLY instance ref carries excludeData=true, proving no execution occurred at any point
```

Evidence: scenario-46, Library 26.08 (11.6.0800), tec-l-1183620. Save As on RPT_NeverExecuted (0AA61A0C0842FFB25AB32BA47DACE84D, a report created in Data Pause Mode and never executed) -> BCIN8324_S46_PausedCopy (99805D2363408322FA42D2B0998A5B06). Network burst = ONLY POST /api/model/reports/<srcId>/instances/saveAs => 201 (header x-mstr-ms-instance=12B8F7FDA94027CAFDA8D9919709DA5D, body reuseInstance:true) + POST /api/library => 204 x2 -- identical shape to the already-documented executed-source Save As contract, but here the reused instance was PROVEN never-executed via performance.getEntriesByType('resource'): the only prior instance-fetch for that same instance id was GET /api/dossiers/<srcId>/instances/12B8F7FD...?excludeData=true (the design-mode paused load, no data). The new copy's editor immediately shows BOTH 'Page-by (Data Retrieval Paused)' and 'Grid View (Data Retrieval Paused)' headings, unchanged after a 4s settle with zero further network activity.
## Report-editor session invalidation mid-edit causes a full-page redirect to the login screen with ZERO warning about unsaved changes; after re-authenticating (app auto-returns via a `?continue` redirect param to the exact editor URL), the editor reloads cleanly but any UNSAVED in-editor changes made before the session died are silently lost -- there is no draft/recovery mechanism.

```text
playwright-cli cookie-delete JSESSIONID; playwright-cli cookie-delete iSession; <trigger any authenticated action, e.g. File>Save As> -> app navigates to /MicroStrategyLibrary/auth/ui/loginPage; re-login lands back on <editorUrl>?continue with unsaved edits reverted to last-saved state
```

Evidence: In the report editor (QA-BCDA8653-Category-Revenue), added Customer to Rows (unsaved edit, Rows(2)). Deleted JSESSIONID+iSession cookies via playwright-cli cookie-delete (no reload). Clicked File > Save As -> the app made an underlying request that hit 401 and the ENTIRE SPA hard-navigated to /MicroStrategyLibrary/auth/ui/loginPage (full page replace, title 'Log in - Library'), with no prior warning dialog about unsaved changes. Re-authenticated as mstr1; the app redirected back to the exact editor URL with a '?continue' query param and rendered a fresh editor. However the Rows list had reverted to Rows(1)=Category only -- the unsaved 'Customer' addition from before the session was invalidated was gone. The editor itself was fully responsive post-redirect (File menu reopened, Save As dialog opened normally) -- not stuck/corrupted -- but the specific unsaved edit was silently discarded.
## Normal in-place File > Save (not Save As) on an executed report does NOT force a re-run and does NOT show the 'Data Retrieval Paused' placeholder -- the grid, instance id, and executed data stay unchanged through the save.

```text
playwright-cli click 'li.mnu-dSave'; playwright-cli fill 'textarea.mstrmojo-UserCommentDialog-input' '<comment>'; playwright-cli click '.mstrmojo-Button.okBtn'; assert network POST /api/model/reports/<id>/instances/save => 201; assert body.innerText excludes 'Data Retrieval Paused' immediately after
```

Evidence: On QA-BCDA8653-Category-Revenue (3EBE90B019489952A5DF3F82023037A8, Library 26.08/11.6.0800.00662, tec-l-1183620), executed the report (4 rows: Books $2,640,094 / Electronics $24,391,303 / Movies $4,098,943 / Music $3,893,367, instance 7C5DB194AF4854E663AFAFB80B6D242D), then performed File > Save (NOT Save As) via li.mnu-dSave -> User Comments dialog -> .mstrmojo-Button.okBtn. Network burst: POST /api/model/reports/<id>/instances/save => 201, followed by PUT /api/documents/<id>/instances/7C5DB194.../refresh => 204 and GET /api/dossiers/<id>/instances/7C5DB194...?includeTOC=true&resultFlag=1&checkPrompted=true => 200 -- all referencing the SAME instance id used before the save (no new instance created, no re-execution). Immediately after the 201 and again 5s later, the grid body.innerText contained no 'Data Retrieval Paused' text, no spinner, no mojoAlert, and the 4 rows/values were pixel-identical to the pre-save state. Confirms in-place Save is non-destructive to execution/paused state -- unlike a FRESH /edit navigation to the same object (documented separately), which always presentationally resets to 'Data Retrieval Paused' headings regardless of the retained instance.
## File > 'Save As...' actuates ONLY on a real mouse click at the EXACT center of the .mnu-saveAs row; an off-center click inside the same row registers hover (MenuItem-active) but silently no-ops, and the menu closes between bash calls so the whole sequence must be one call.

```text
playwright-cli mousemove 80 20; sleep 1; playwright-cli mousedown; sleep 1; playwright-cli mouseup; sleep 3; C=$(playwright-cli --raw eval '() => {const e=[...document.querySelectorAll(".mnu-saveAs")].filter(x=>x.offsetHeight>0)[0]; const r=e.getBoundingClientRect(); return Math.round(r.x+r.width/2)+" "+Math.round(r.y+r.height/2)}' | tail -1 | tr -d '"'); playwright-cli mousemove $C; sleep 2; playwright-cli mousedown; sleep 1; playwright-cli mouseup
```

Evidence: Library 26.08 report editor, cube - 4 (C4491E770B48C3C80672729985EB0CAA) at 1680x1050. Opening File (real mouse at 80,20) renders the menu; the Save As row is .mstrd-MenuItem.menuItem.mnu-saveAs at rect center (167,115), width 207, height 26. Real mouse at (117,114) -- inside that row's bbox and enough to add class 'mstrd-MenuItem-active' (hover registered) -- silently NO-OPed twice: dlg:false, menu stayed open. playwright-cli click '.mnu-saveAs' also failed (hung 'waiting 500ms'). What worked first try: real mouse at the row's EXACT computed CENTER (167,115) with a 2s dwell after mousemove, then mousedown/mouseup -> .mstrmojo-SaveAsEditor opened with nameInput pre-filled 'cube - 4'. Also: the File menu CLOSES between separate bash calls, so open-menu + read-coords + click must run in ONE call.
## GET /api/model/reports/<id> returns sourceType ('custom_sql_free_form' | ...) + information.subType and is the cheapest DISCRIMINATING oracle for both report-ness and Freeform-SQL-ness; /api/objects/<id>?type=3 is NOT (cubes are type 3 too).

```text
playwright-cli --raw eval '() => fetch("/MicroStrategyLibrary/api/model/reports/<objId>",{headers:{"X-MSTR-ProjectID":"<projId>"}}).then(r=>r.json()).then(j=>({subType:j.information.subType, sourceType:j.sourceType}))'  // => {subType:'report_grid', sourceType:'custom_sql_free_form'}
```

Evidence: Scenario-57 fixture verification on 'daniel sql' (9D3F04067E42E947CFD2DDAC43A0C243, 26.08/11.6.0800, tec-l-1183620). A sibling lane (scenario-55) was misled because GET /api/objects/<id>?type=3 => 200 is NOT proof of report-ness (MSTR Intelligent Cubes are type 3 too). GET /api/model/reports/<id> is discriminating: it returns information.subType ('report_grid' for a real report) AND sourceType, which names the report's data-source flavour exactly: 'custom_sql_free_form' = Freeform SQL report. This agreed with the independent UI oracle (Global Search 'Reports (22)' tab listed 'daniel sql' with href /app/<proj>/<objId>; the 'Data (1)' tab did NOT list it) and with the editor (objects sql-Category/sql-Id/sql-Subcategory/#sql-Price, executed 6 rows).
## File > Save As actuates via the stable data-feature-id + inner span[role=button], NOT the .mnu-saveAs row pixel-centre (which is dead padding); a stale ant-tooltip from the Resume button can also intercept menu clicks.

```text
# ONE bash call: open File menu, then click the inner span (pixel-centre recipe is unreliable)
playwright-cli mousemove 80 20; sleep 1; playwright-cli mousedown; sleep 1; playwright-cli mouseup; sleep 3
playwright-cli click '[data-feature-id="report-authoring-menubar-file-save-as"] span[role="button"]'
# If a menu click no-ops, check for an overlaying tooltip:
#   document.elementFromPoint(cx,cy)  -> '.ant-tooltip-inner' means a stale tooltip is swallowing it
#   clear it: playwright-cli mousemove 840 700; sleep 4  (assert document.querySelectorAll('.ant-tooltip').length===0)
```

Evidence: Library 26.08 (11.6.0800.00662) report editor at 1680x1050, 'Python query, year & cost' (5B5AA61D2241D115F3A969894BFB00B1). The documented 'real mouse at EXACT centre of .mnu-saveAs' recipe NO-OPed 3x in a row: the row rect is x=63 y=102 w=207 h=26 -> centre (167,115), and mousemove+dwell 2s+mousedown/mouseup there left dlg:false with the menu STILL open (row only gained mstrd-MenuItem-active = hover). Root cause found via document.elementFromPoint(167,115) -> it returned a `.ant-tooltip-inner` reading 'Resume Data Retrieval' -- a STALE antd tooltip left over from the earlier Resume-button click was floating over the menu row and swallowing the click. After parking the mouse at (840,700) for 4s the tooltip count went to 0 and elementFromPoint(167,115) correctly returned mnu-saveAs, yet the exact-centre pixel click STILL no-oped. Inspecting the row's outerHTML showed why: <li class='mstrd-MenuItem menuItem mnu-saveAs' role='menuitem' tabindex='-1' data-feature-id='report-authoring-menubar-file-save-as'><span class='span' role='button' tabindex='0'>Save As...</span></li> -- the actual actuating target is the INNER span (role=button, tabindex=0), whose rect centre is x=117 (width 54), NOT the 207px-wide li's centre x=167. The row 'centre' therefore lands in dead padding to the right of the span. A real playwright-cli click on '[data-feature-id="report-authoring-menubar-file-save-as"] span[role="button"]' opened .mstrmojo-SaveAsEditor FIRST TRY with nameInput pre-filled 'Python query, year & cost'. The File menu still closes between bash calls, so open-menu + click must stay in ONE call.
## Global Search's Reports-vs-Data tab split is the reliable oracle for report-vs-cube identity, and the result row's href yields the object id in the same read -- use it to validate any inventory-pinned report fixture before trusting it.

```text
// After Global Search -> 'View all results', click the Reports tab, then:
[...document.querySelectorAll('.mstrd-GlobalSearchResultListItem')].filter(e=>e.offsetHeight>0).map(e=>{
  const l=e.querySelector('.mstrd-GlobalSearchResultListItem-link');
  return { name: l&&l.textContent, href: l&&l.getAttribute('href') };  // href tail = object id
});
// Negative control: repeat on the Data tab -- a true report must be ABSENT there.
// Tab selector: [role=tab]:has-text("Reports (84)") / [role=tab]:has-text("Data (2)")
```

Evidence: Library 26.08 (11.6.0800.00662), tec-l-1183620. Global Search on 'Python query, year & cost' rendered a tab split: Reports (84) / Documents (2) / Data (2). Clicking the Reports tab returned the exact-name row 'Python query, year & cost' whose .mstrd-GlobalSearchResultListItem-link href = /MicroStrategyLibrary/app/B7CA92F04B9FAE8D941C3E9B7E0CD754/5B5AA61D2241D115F3A969894BFB00B1 -- giving BOTH report-ness and object-id identity in one read. Negative control: the Data tab contained ONLY 'Cate_Cost' and 'Cate_Sub_Cost_Profit' (Intelligent Cubes), NOT the fixture -- proving the fixture is a true report, not a cube. This matters because a sibling lane (scenario-55) was handed an inventory fixture ('testcube') tagged object_type=report that was really an Intelligent Cube and could not be opened at all; GET /api/objects/<id>?type=3 => 200 is NOT a discriminating oracle because cubes are type 3 too. Confirmation that the tab split is trustworthy: opening 5B5AA61D... /edit retained the /edit segment (redirect to /K53--K46/edit), exposed [data-feature-id='report-authoring-toolbar-resume'], and Resume executed to a real 4-row grid -- the exact inverse of the mis-mapped-cube symptoms (/edit stripped, spins forever with 0 grid cells, console TypeError getVIPanelKeyFromUnits).
## In the 26.08 Library report editor EVERY grid drill target is a drill-OUT that first raises a blocking 'Do you want to save your report?' modal; answer 'Don't Save' to drill without mutating the source fixture (never 'Save').

```text
playwright-cli click '.ag-cell[col-id="customerAge0"]' right; playwright-cli mousemove 817 234  /* hover 'Drill' row centre; submenu opens */ ; playwright-cli mousemove 880 234; playwright-cli mousemove 960 270; playwright-cli mousemove 1000 292  /* step INTO submenu */ ; playwright-cli --raw eval '() => document.elementFromPoint(1000,292).textContent'  /* oracle: must read the target name */ ; playwright-cli mousedown; playwright-cli mouseup; /* then the save modal: */ playwright-cli mousemove 698 599; playwright-cli mousedown; playwright-cli mouseup  /* = Don't Save */
```

Evidence: Library 26.08 (11.6.0800.00662) report editor, fixture '0 -- Lifetime Value Dataset->Customer Age3453' (BFF3F08B54469453200807A5908573DA). Right-click a grid cell -> Drill opens a submenu whose EVERY target is marked drill-out: flat targets (Customer Birth Date / Customer / Order) carry class 'item mnu--xtab-drill item-icon drill-down attribute drill-out' and render an external-link glyph; the hierarchy submenus (Time/Products/Geography/Customers/New Hierarchy) expand to targets that ALSO all carry 'drill-out' (Customer City, Customer Region, Income Bracket, Payment Method, Rush Order, Ship Date, Shipper, Customer State, Zip Code, Customer Country). Clicking any of them raises a modal 'Notification: Do you want to save your report?' with buttons Don't Save / Save / Cancel BEFORE the drill executes. Choosing 'Don't Save' performs the drill WITHOUT mutating the source object (verified: source reopened later still shows Customer Age / 1 row '29 | 30K-40K'), rebinds the editor IN PLACE (URL keeps the SOURCE object id .../BFF3F08B.../K53--K46/edit) and sets title to '<source>->Order' plus a banner 'You have drilled out to a new report. Click on < to go back.'. Choosing 'Save' would in-place save the source - a destructive trap for pre-existing lab fixtures.
## Save As of a DRILL-OUT report diverges from the documented non-drilled burst: despite sending reuseInstance:true the client abandons the running instance and re-instantiates the newly-persisted object with excludeData=true, so the LIVE editor falls back to 'Data Retrieval Paused' - yet the saved copy itself stays executed and keeps the drilled state (proven via consumption view).

```text
playwright-cli network --clear; <click .mstrmojo-SaveAsEditor .mstrmojo-Button.okButton>; playwright-cli network --filter '<newObjId>'
# non-drilled  => EMPTY (in-place rebind, grid data intact)
# drill-out    => POST /instances?newDocumentInstance=true&useDocumentInstance=true => 201  + GET /dossiers/<newId>/instances/<newInst>?...excludeData=true
# => judge 'stays executed' for a DRILLED copy via the consumption view (.../app/<proj>/<newObjId>, no /edit), NOT the live editor grid
```

Evidence: Scenario-59, Library 26.08 (11.6.0800.00662). Save As of a DRILLED (drill-out) report BCIN8324_S59_DrilledCopy (new obj 08802064964ED48A790116ABE26C53B8). Isolated with `playwright-cli network --clear` immediately before clicking .mstrmojo-SaveAsEditor .mstrmojo-Button.okButton. The saveAs request DID carry the documented reuse contract: POST /api/model/reports/08802064964ED48A790116ABE26C53B8/instances/saveAs => 201 with header x-mstr-ms-instance: 3FEEB6F83443AC2B78C1AEA3B1412F0D and body {...,"reuseInstance":true}. BUT unlike the documented non-drilled burst (saveAs 201 + POST /api/library 204 x2, and `network --filter <newObjId>` EMPTY), the drilled burst CONTINUES: GET /api/objects/<newId>?type=3 => 200, then POST /api/model/reports/<newId>/instances?newDocumentInstance=true&isNewReport=false&useDocumentInstance=true => 201 (a BRAND NEW instance 74F25A42114FD25B940E64A8D5466FD3), then GET /api/dossiers/<newId>/instances/74F25A...?...&excludeData=true => 200 x2, then GET /api/model/reports/<newId>?showExpressionAs=tree => 200. Net effect in the LIVE editor (no navigation - sentinel window.__qaSentinel59 survived): the grid dropped from the executed 19 drilled rows to 'Grid View (Data Retrieval Paused)' / 'Page-by (Data Retrieval Paused)' + '1 Attribute, 1 Metric' with the Resume button back. IMPORTANT - this is NOT data loss: the saved object is correct and executed. Fresh consumption-view nav to .../app/<proj>/08802064964ED48A790116ABE26C53B8 rendered the DRILLED grid immediately (Order | Income Bracket, 19 rows 11373/26058/39352/..., '19 Rows, 1 Columns', no 'Data Retrieval Paused'), and the copy's REPORT FILTERS captured the drill origin: '{ Filter [AAA] AND Customer (in list Erika:Zuranski:1650) } AND Customer Age (in list 29)'.
## mstrmojo cell-menu 'Links' submenu expands only on STEPPED mousemove (hover-timer), never on a single mouse jump or a click; and the first right-click surfaces a decoy .mstrmojo-Tooltip.contextual-link showing the link name that is not clickable.

```text
playwright-cli click '.mstrmojo-VIMainVizPanel .ag-center-cols-container .ag-row[row-index="0"] .ag-cell[col-id="cost24"]' right; sleep 3; read LX LY <<< $(eval centre of .mnu--report-editor-links); playwright-cli mousemove $((LX-60)) $((LY-40)); sleep 1; playwright-cli mousemove $((LX-20)) $LY; sleep 1; playwright-cli mousemove $LX $LY; sleep 1; playwright-cli mousemove $((LX+10)) $LY; sleep 3   # submenu now open; items = .mstrmojo-ui-Menu-item.mnu--move-right
```

Evidence: Library 26.08 report editor, tutorial_linkReportTest (0A97202BF94592F61561A0BE584C34B2). Right-clicking an executed metric cell (.ag-cell[col-id=cost24]) opens the mstrmojo cell menu (Drill / Number Format / Links / Copy Cell / Copy Cell with Header) - note a plain right-click FIRST shows only a hover tooltip div.mstrmojo-Tooltip.contextual-link containing the link name, which is NOT the menu; clicking that tooltip silently dismisses it and follows nothing (window.open hook captured zero calls). The Links row is .mnu--report-editor-links. A single mousemove JUMP to its exact center only adds hover highlight and never expands the submenu; mousedown/mouseup on it also no-ops. What worked: STEPPED mousemove (4-5 incremental points approaching the row, ~1s apart, ending 10px past centre, then dwell 3-4s) fires mstrmojo's hover timer and expands the submenu (two .item.mnu--move-right entries: LinkToNewTabReport, LinkToNewTabDashboard). Unlike the File menu, this submenu STAYS open across separate bash calls as long as the mouse keeps hovering.
## To prove a mstrmojo modal trigger is idempotent under rapid input, drive the burst as a tight SYNCHRONOUS dispatch loop inside ONE playwright-cli eval and assert dialogs==0 after each iteration -- the SaveAsEditor renders asynchronously, so this is a genuine race; separate bash calls cannot reproduce it because the File menu closes between them.

```text
// ONE bash call: open File via real mouse (80,20 down/up), then:
playwright-cli --raw eval '() => {
  const li=document.querySelector("[data-feature-id=\"report-authoring-menubar-file-save-as\"]");
  const sp=li.querySelector("span[role=\"button\"]");
  const r=sp.getBoundingClientRect();
  const cx=Math.round(r.x+r.width/2), cy=Math.round(r.y+r.height/2);
  // GATE: visibility+hit-test, NOT offsetHeight (mnu-saveAs stays offsetHeight>0 while CLOSED)
  if(!(getComputedStyle(li).visibility==="visible" && li.contains(document.elementFromPoint(cx,cy)))) return {ABORT:"menu not open"};
  const per=[];
  for(let i=0;i<5;i++){
    const opt={bubbles:true,cancelable:true,view:window,clientX:cx,clientY:cy,button:0};
    for(const t of ["pointerdown","mousedown","pointerup","mouseup","click"]){
      sp.dispatchEvent(new (t.startsWith("pointer")?PointerEvent:MouseEvent)(t,opt));
    }
    per.push(document.querySelectorAll(".mstrmojo-SaveAsEditor").length); // must be 0 each time = real race
  }
  return per;
}'
// then settle 6s and count containers (not just visible ones)
```

Evidence: Scenario-64, Library 26.08 (11.6.0800.00662), report editor QA-BCDA8653-Category-Revenue. To test modal-trigger idempotency the Save As trigger must fire 3-5x faster than the dialog renders, which is impossible across separate bash calls (the File menu closes between them). Established a 3-phase proof: (A) real playwright click on '[data-feature-id="report-authoring-menubar-file-save-as"] span[role="button"]' opened .mstrmojo-SaveAsEditor (count 1, nameInput pre-filled) -- proves the target actuates; (B) a SYNTHETIC in-page dispatch of pointerdown/mousedown/pointerup/mouseup/click on the same span ALSO opened the dialog, and critically returned dialogs=0 SYNCHRONOUSLY right after dispatch but 1 after a 4s settle -- proving the mstrmojo dialog renders ASYNCHRONOUSLY relative to the click handler; (C) therefore a tight synchronous for-loop of 5 dispatches genuinely races the render: all 5 fired in 49.2ms and document.querySelectorAll('.mstrmojo-SaveAsEditor').length was 0 after EVERY one of the 5 iterations, i.e. every click landed while zero dialogs existed. Settled result = exactly 1 .mstrmojo-SaveAsEditor container / 1 nameInput (idempotent, no stacking). Cancel left 0 dialogs + 0 visible curtains + 0 mojoAlerts; a subsequent normal single Save As reopened exactly 1 dialog.
## The report-editor confirm-to-save modal is .mstrmojo-ConfirmSave-Editor and is INVISIBLE to [role=dialog]/.mstrmojo-Dialog/[id^=mojoAlert]; its backdrop is the SECOND .mstrmojo-Editor-curtain node, not the first.

```text
const d=document.querySelector('.mstrmojo-ConfirmSave-Editor'); const visible = !!(d && d.offsetHeight>0 && getComputedStyle(d).visibility==='visible'); // buttons: .mstrmojo-ConfirmSave-Editor .mstrmojo-Button -> "Don't Save" | "Save" | "Cancel". Curtains: [...document.querySelectorAll('.mstrmojo-Editor-curtain')].map(c=>getComputedStyle(c).display) => ['none','block']
```

Evidence: In the 26.08 report editor, File > Close on a dirty report raises a blocking modal. Probing it with the usual dialog selectors returned NOTHING: [role=dialog], .mstrmojo-Dialog, .mstrd-Modal and [id^=mojoAlert] all matched 0 visible nodes, so an initial read wrongly concluded 'no prompt appeared'. A screenshot showed the modal WAS on screen. Walking up the DOM from the 'Do you want to save your report?' label (.mstrmojo-Label.messageTitle) found the real container: .mstrmojo-Editor.mstrmojo-ConfirmSave-Editor.modal (440x205) with .mstrmojo-Button children ['Don't Save','Save','Cancel']. Also: TWO .mstrmojo-Editor-curtain nodes exist; querySelector() returns the FIRST which is display:none even while the modal is up - the real backdrop is the SECOND (display:block, h=1050). Reading only the first curtain yields a false 'no modal' verdict.
## DEFECT: a successful Save As does NOT clear the report-editor dirty flag - closing immediately after Save As still raises the 'Do you want to save your report?' confirm-to-save modal (3/3). In-place File > Save on the same path DOES clear it, isolating the bug to the Save As commit path.

```text
// repro: open report /edit -> resume -> remove a chip (.object-card-item-unit .icon-clear.clear-icon) -> File > Save As -> commit (.mstrmojo-SaveAsEditor .mstrmojo-Button.okButton) -> File > Close
// expected: no prompt (doc just persisted). actual: document.querySelector('.mstrmojo-ConfirmSave-Editor').offsetHeight === 205
// control: identical but File > Save (in-place) => .mstrmojo-ConfirmSave-Editor === null
```

Evidence: Controlled experiment on 11.6.0800.00662 (26.08), report QA-BCDA8653-Category-Revenue. Four conditions, identical fixture/editor/close path (File > Close via [data-feature-id=report-authoring-menubar-file-close] span[role=button]): (A) fresh open, NO resume, NO edit -> close => NO prompt. (B) fresh open + Resume only, no authoring edit -> close => PROMPT. (C) fresh open + Resume + chip-clear edit -> close => PROMPT (positive control, prompt mechanism proven real). (D) fresh open + Resume + chip-clear edit + Save As (POST .../instances/saveAs => 201, POST /api/library => 204 x2, URL+document.title switch to the NEW object) -> close with ZERO further changes => PROMPT STILL APPEARS. Reproduced 3/3 (BCIN8324_S65_DirtyFlagSaveAs, _r2, _r3 -> new oids 193AF3E7..., ED634D78..., F6A4E699...). DISCRIMINATOR: same preconditions but in-place File > Save (POST .../instances/save => 201 + /api/library 204 x2, User Comments .mstrmojo-UserCommentDialog .okBtn) -> close => NO PROMPT, closed straight to /app. So in-place Save clears the dirty flag; Save As does not.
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
## CONFIRMED (not a defect): a successful in-place File > Save DOES clear the report-editor dirty flag - closing immediately after raises no confirm-to-save prompt (2/2), which is the discriminating control proving the Save As dirty-flag defect is specific to the Save As commit path.

```text
// D: dirty -> in-place save -> close => no prompt
playwright-cli network --clear
// ONE bash call: open File (real mouse 80,20 down/up) then:
playwright-cli click '[data-feature-id="report-authoring-menubar-file-save"] span[role="button"]'
playwright-cli fill 'textarea.mstrmojo-UserCommentDialog-input' '<comment>'
playwright-cli click '.mstrmojo-Button.okBtn'   // TWO-CLICK commit - miss this and NOTHING saves
// GATE before judging the flag: assert POST /api/model/reports/<id>/instances/save => 201
// then File > Close => document.querySelector('.mstrmojo-ConfirmSave-Editor') === null
```

Evidence: Scenario-66 independent confirming run on 11.6.0800.00662 (26.08), report QA-BCDA8653-Category-Revenue (3EBE90B019489952A5DF3F82023037A8), isolated lane (60s passive sentinel poll proved no contention). Same 4-condition design as scenario-65, same close path ([data-feature-id=report-authoring-menubar-file-close] span[role=button]): (A) fresh open, no resume, no edit -> close => NO prompt (.mstrmojo-ConfirmSave-Editor === null, closed to /app) -- prompt is not unconditional. (B) fresh open + Resume ONLY, no authoring edit -> close => PROMPT (440x205, offsetHeight 205, visibility visible, opacity 1, msg 'Do you want to save your report?', buttons [Don't Save, Save, Cancel]) -- independently reproduces 'Resume alone marks the report dirty'. (C) Resume + verified chip-clear edit (chips [Category, Metric Names, Revenue] -> [Category], '4 Rows, 1 Columns' -> '4 Rows, 0 Columns') -> close WITHOUT saving => PROMPT (positive control, mechanism proven live in-session). (D) Resume + same chip-clear edit + in-place File > Save with the save ASSERTED on the wire (POST /api/model/reports/3EBE90B019489952A5DF3F82023037A8/instances/save => 201, then PUT .../instances/<inst>/refresh => 204 + POST /api/library => 204 x2) -> close with ZERO further changes => NO PROMPT, closed straight to /app. Reproduced a SECOND cycle (re-add Revenue via dblclick -> File > Save -> save => 201 -> close) => NO PROMPT again. 2/2 no-prompt after a confirmed in-place save. Save proven real, not a no-op: reopening after cycle 1 showed the persisted chips [Category].
## File > Save actuates via [data-feature-id='report-authoring-menubar-file-save'] span[role=button] (the stable id + inner span), mirroring the Save As pattern - preferable to the li.mnu-dSave row click; and the User Comments commit button is invisible to querySelectorAll('button').

```text
# ONE bash call (File menu closes between bash calls):
playwright-cli mousemove 80 20; sleep 1; playwright-cli mousedown; sleep 1; playwright-cli mouseup; sleep 3
playwright-cli click '[data-feature-id="report-authoring-menubar-file-save"] span[role="button"]'
# open-gate (NOT offsetHeight): li.contains(document.elementFromPoint(cx,cy))
# commit button is an mstrmojo widget, not a native <button>:
#   document.querySelectorAll('button') text-filtered => []   |   .mstrmojo-Button.okBtn => 1
```

Evidence: Scenario-66, Library 26.08 (11.6.0800.00662) report editor at 1680x1050. The documented in-place-save recipe uses 'playwright-cli click li.mnu-dSave'. Probing the open File menu showed the same inner-span structure already documented for Save As: the row is li.mnu-dSave[data-feature-id='report-authoring-menubar-file-save'] (rect x=90 y=81 w=27 h=15) wrapping a span[role=button] which is the real actuating target; document.elementFromPoint at the span centre (103,88) returned the span and li.contains(hit)===true. A real playwright click on '[data-feature-id="report-authoring-menubar-file-save"] span[role="button"]' opened the User Comments dialog FIRST TRY on both save cycles. Also confirmed the open-gate trap: filtering .mstrd-MenuItem by offsetHeight>0 returns View/Help rows that are NOT in the open menu (mnu-* nodes never unmount), so offsetHeight is not an open-gate - li.contains(document.elementFromPoint(cx,cy)) is. And the mstrmojo widget trap: with the User Comments dialog up, document.querySelectorAll('button') filtered on /save|ok/i returned 0 while .mstrmojo-Button.okBtn returned 1 (textContent 'Save', offsetHeight 32).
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
