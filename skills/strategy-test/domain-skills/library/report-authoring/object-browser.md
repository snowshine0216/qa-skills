**Purpose:** The report editor **ALL OBJECTS / REPORT OBJECTS panel** — Create New > Report, tree vs list presentation, folder navigation, search, context menus, and the scoping rules that make reads trustworthy.
**Related:** [../README.md](../README.md), [./README.md](./README.md), [../report-editor.md](../report-editor.md), [./data-explorer.md](./data-explorer.md), [../search-box-selector.md](../search-box-selector.md)

## New Report dialog is an ant-modal invisible to aria snapshot; drive via .ant-modal.mstrd-dossier-creator-wrapper + .project-selector / .template-item / Create button selectors

```text
.ant-modal.mstrd-dossier-creator-wrapper | .ant-select.project-selector (open -> .ant-select-dropdown .ant-select-item-option by exact name) | .template-item (text startsWith template name; selected gains .selected) | button textContent==='Create'
```

Evidence: Create New -> Report flyout -> 'Report' (grid) opens an ant-modal 'New Report' dialog (.ant-modal.mstrd-dossier-creator-wrapper) that is NOT exposed in the playwright-cli aria snapshot (modal is aria-hidden from the top region). Located + driven entirely via eval/data-qa tagging. Tabs: 'Select Template' (active) / 'Cubes' / 'MDX Sources'. Project combo = .ant-select.project-selector; its dropdown options are .ant-select-dropdown .ant-select-item-option (project NAMES, e.g. 'MicroStrategy Tutorial'). View-mode combo = .ant-select.view-mode-selector (default 'Data Pause Mode'). Template tiles = .template-item (selected one gains class 'selected'); the 'template-test' custom template renders as text 'template-testDefault' (Default = badge). Buttons: 'Blank Report', 'Cancel', 'Create' (all .mstrd-dossier-creator-wrapper button). Changing project reloads the tile grid.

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

## ALL OBJECTS panel up-one-level control = span[aria-label='Go to parent folder'] (.icon-parent-folder/.icon-objects-folder-up); it walks the browse level toward root, distinct from the 'Toggle Tree Mode' presentation toggle.

```text
playwright-cli click 'span[aria-label="Go to parent folder"]'  # up one level; verify via .object-select-input text + combobox aria 'Dropdown, folder, <level>, selected'
```

Evidence: In the report editor ALL OBJECTS panel (Data Explorer browse), after drilling into the Customers hierarchy the header exposed a SPAN with class 'icon-parent-folder'/'icon-objects-folder-up' and aria-label 'Go to parent folder'. Clicking it changed the level dropdown from 'Customers' to 'Data Explorer' (combobox aria 'Dropdown, folder, Data Explorer, selected') and the object count from '14 Object' (Customer attributes) to '5 Object' (the 5 sibling hierarchies). A separate SPAN aria-label 'Toggle Tree Mode'/'Toggle Normal Mode' controls tree-vs-list presentation.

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

## Object-browser double-click default action is presentation-independent: tree mode == flat mode for folder/attribute/metric/filter/hierarchy/prompt/report

```text
level nav: click '.ant-select.ant-tree-select' -> '.ant-select-dropdown .ant-select-tree-node-content-wrapper' (pick by text). add-detection: '.vis-dropzone' textContent 'N Attributes , N Metrics'. select-only types (Prompt/Report): '.report-footer .object-path' breadcrumb updates but grid/filter unchanged.
```

Evidence: On template-test report editor (26.07), double-click default-action of each ALL OBJECTS object type is IDENTICAL in tree (.ant-tree) presentation and flat/normal presentation: Folder->browse in (level dropdown .ant-select.ant-tree-select textContent changes); Hierarchy(Customers/Geography/Products/Time shortcut)->browse in (same as folder); Attribute->add to report grid (.vis-dropzone 'N Attributes' chip +1, source node gains ant-tree-node-selected / used highlight); Metric->add to report grid ('N Metrics' chip +1); Filter object->add to Report Filter AND-combined ('Customer ... and <FilterName>' in .report-filter-container); Prompt->SELECT ONLY (breadcrumb .report-footer .object-path updates, no grid/filter change, no alert); Report->SELECT ONLY (breadcrumb updates, URL stays on current editor, no embed/navigation). Verified both presentations per type.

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

## ALL OBJECTS level combobox is pointer-intercepted in list mode; open it with focus()+Enter, not a click

```text
playwright-cli --raw eval '() => document.querySelector("#rc_select_0").focus()'; playwright-cli press Enter; /* then tag .ant-select-tree-node-content-wrapper[nth] data-qa-pick and click it */
```

Evidence: In list/Normal presentation the ALL OBJECTS level combobox (#rc_select_0, [role=combobox]) is overlaid by a .ant-select-selection-item / .object-tooltip-children-container span that intercepts pointer events, so a Playwright click on the selector/arrow/input times out with 'subtree intercepts pointer events'. Focusing the input via el.focus() then keyboard Enter (the aria-label literally says 'Press Enter to change dropdown selection') reliably opens the tree-select dropdown; pick a level by tagging the .ant-select-tree-node-content-wrapper and real-clicking it.

## Object-browser context-menu clicks must be scoped to `.ant-dropdown:not(.ant-dropdown-hidden)` — the existing `.ant-dropdown-menu-item:has-text(...) >> nth=0` recipe silently no-ops once a SECOND context menu has been opened, because the first menu stays in the DOM as a hidden 0x0 twin with IDENTICAL item text and wins nth=0.

```text
playwright-cli click '.ant-dropdown:not(.ant-dropdown-hidden) .ant-dropdown-menu-item:has-text("Add to Columns")'   # NOT '>> nth=0'
```

Evidence: Report editor 26.08 (11.6.0800), report RPT_DerivedElements. Right-clicked 'Attribute, Category.' -> 'Add to Rows' with `.ant-dropdown-menu-item:has-text("Add to Rows") >> nth=0` WORKED (only one dropdown existed). Then right-clicked 'Metric, Revenue.' -> the same nth=0 form for 'Add to Columns' reported success but the metric never landed (Columns(0)/Metrics(0), dropzone stuck at '1 Attribute') and the live menu stayed visibly open on screenshot. DOM probe of `.ant-dropdown` showed TWO nodes: [0] className contains 'ant-dropdown-hidden', rect 0x0, items 'Add to Report Objects|Add to Rows|Add to Columns|Add to Page-by|Add to Report Filter|Add to Report Limit'; [1] hidden=false, rect 142x188, identical item list. nth=0 was resolving to the stale hidden Category menu. Re-clicking with the `:not(.ant-dropdown-hidden)` scope committed immediately: dropzone went '1 Attribute' -> '1 Attribute , 1 Metric'.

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

## Do NOT author a custom group — MicroStrategy Tutorial ships 6 OOB custom groups under Public Objects > Custom Groups; place one via ALL OBJECTS right-click > Add to Rows and discriminate by the ICON class (a custom group's aria-label is prefixed 'Filter,')

A custom group is a filter-family object in the MSTR model, so its ALL OBJECTS aria-label reads 'Filter, <Name>.' — matching on the label makes an agent conclude no custom group exists in the folder it is standing in. The reliable type discriminator is the icon class `icon-objects-custom-group` in the browser list, which becomes `icon-custom-grp` on the placed editor-panel unit. Placed on Rows it renders real banded groups (Age Groups => '< 25', '25-35', '36-50', '51-60', '> 60') and the vis-dropzone counts it as an Attribute.

```text
playwright-cli dblclick '.object-item-container[aria-label="Folder, Public Objects."]'
playwright-cli dblclick '.object-item-container[aria-label="Folder, Custom Groups."]'
# discriminate by ICON, not label:
# [...document.querySelectorAll('.object-item-container')].filter(e=>/icon-objects-custom-group/.test((e.querySelector('[class*=icon]')||{}).className))
playwright-cli click '.object-item-container[aria-label="Filter, Age Groups."]' right
playwright-cli click 'li[aria-label="Add to Rows"]'
# verify placement by icon on the editor-panel unit: icon-custom-grp (NOT icon-attribute)
```

Evidence: object unit 'Custom-group grid' (RPT_BCIN8337_CustomGroupGrid, Tutorial B7CA92F04B9FAE8D941C3E9B7E0CD754, Library 26.07). The 6 shipped groups: Age Groups, Custom Categories, Customers Deciling, Customers Value Banding, High Income Customers, Top 5 Contributors vs. All.

## Tutorial ships 5 OOB Consolidations under Public Objects > Consolidations — never author one; place via the ALL OBJECTS right-click item `data-menu-id ~ /addToRows/`, and prove the type by icon (`icon-objects-consolidation` in the browser, `icon-consolidation` on the placed row card)

The 5: '2015 & 2016', 'Customer Geography', 'Customer Geography Ratio', 'New Consolidation', 'Seasons'. The menu item click times out under a locator, so JS-click it. The placed row card wrapper is `div.inner-wrap.consolidation` (vs `.inner-wrap.attribute` for a real attribute). 'Seasons' resolves Winter/Spring/Summer/Fall against Cost/Revenue.

```text
# discover (browse Public Objects > Consolidations):
[...document.querySelectorAll('.mstr-object-browser-object-list .object-item-container')].map(e=>e.getAttribute('aria-label')+' || '+(String([...e.querySelectorAll('span')].map(s=>s.className).join(' ')).match(/icon-objects-[a-z-]+/)||[])[0])
# => 'Consolidation, Seasons. || icon-objects-consolidation'
# place on Rows (JS-click the menu item; locator click times out):
playwright-cli click '[aria-label="Consolidation, Seasons."]' right
playwright-cli --raw eval "() => { const it=[...document.querySelectorAll('[data-menu-id]')].find(i=>/addToRows/.test(i.getAttribute('data-menu-id')) && i.getBoundingClientRect().width>0); it.click(); }"
# prove type: closest('.inner-wrap').className === 'inner-wrap consolidation' ; icons include 'icon-consolidation'
```

Evidence: object build 'Consolidation grid' (report DA31CFD1DE4567370C3937B1AC119111), MicroStrategy Tutorial, Library 26.07. Menu also offers addToTemplate/addToColumns/addToPageBy/addToReportFilter.

## Rename a metric label on a report WITHOUT mutating the shared project metric: the Rename control lives ONLY in the REPORT OBJECTS panel right-click menu (an ant-dropdown), NOT the grid header menu; pick a SAFE target by icon (`icon-derived-metric` = report-local, `icon-metric` = shared project object)

Rename edits a report-local label and leaves the project catalog untouched. The grid column-header right-click menu has NO Rename (it yields the Metrics-unit menu). Verify locality with a project search: a renamed derived metric returns ZERO ALL OBJECTS hits while a real project metric (Revenue) returns many.

```text
# 1. right-click the metric in the REPORT OBJECTS panel (real pointer), NOT the grid header
playwright-cli mousemove <x> <y>; playwright-cli mousedown right; playwright-cli mouseup right
# 2. menu is ant-design, portal-rendered -> read .ant-dropdown-menu-item (NOT .mtxt):
#    => Add to Rows | Add to Columns | Add to Page-by | Create Metric... | Edit... | Rename | Remove from Report
# 3. classify by icon: icon-derived-metric = report-local (SAFE) ; icon-metric = shared project object
# 4. Rename -> inline <input class="editable">; use fill (NOT Ctrl+A, which steals focus)
playwright-cli fill "input.editable" "Cost; Total"
playwright-cli press Enter
# 5. prove locality: reopen the BASE report -> original label intact; project search returns 0 hits
```

Evidence: object 'Delimiter-in-label grid' (RPT_BCIN8337_DelimiterInLabelGrid), Library 26.x report editor.
## Object-browser column-visibility localStorage key is 'mstr.report.objectBrowserGridColumnOptions', NOT the bare 'objectBrowserGridColumnOptions' used in test plans; clearing the bare key is a no-op.

```text
localStorage.getItem('mstr.report.objectBrowserGridColumnOptions')  // full toggleable-column visibility map, name (locked) omitted
```

Evidence: On report-editor object browser (RPT_MixedTypes, build 11.6.0800.00662), unticking Modification Time in the ag-Grid Columns sidebar hid the column and wrote a preference. Enumerating localStorage showed the bare key 'objectBrowserGridColumnOptions' stayed null; the real key written was 'mstr.report.objectBrowserGridColumnOptions' with value {"type":true,"owner":false,"acg":false,"dateCreated":false,"dateModified":false,"description":true} (full state of all 6 toggleable columns; locked Name omitted).
## Access Granted cell renders 'Full Access' only for acg=255; partial rights render as comma-space concatenated bit abbreviations (B, U/E, R, W, U, E); these abbreviations are the raw non-localized descriptors.

```text
document.querySelector('.ag-root').querySelector('.ag-row[row-id="24ABC549774D535E7F3BF98B311958D9"] [col-id=acg]').textContent // 'B, U/E, U, E'
```

Evidence: Report editor object-browser ag-Grid (11.6.0800.00697). acg cell reads via `.ag-row[row-id] [col-id=acg]`. As admin ai-admin-4, OBJ_Report_Grid (35B2573E...) acg cell = literal 'Full Access'. As non-admin USR_LimitedACG in same folder: fully-controlled objects render 'B, U/E, R, W, U, E', OBJ_PartialRights (24ABC549...) renders 'B, U/E, U, E'. 'Full Access' appears ONLY when all bits (acg=255) are granted; any partial grant renders the concatenated bit-abbreviation list (comma-space separated), never a number. Also: with localStorage objectBrowserGridColumnOptions===null the acg column was HIDDEN by default for admin but VISIBLE by default for USR_LimitedACG (default-column set diverged by user).
## Object-browser ag-Grid sort survives hiding+re-showing the sorted column (aria-sort and row order both persist); re-shown column re-appends at the grid end, not its original position.

```text
sort: click '.ag-header-cell[col-id=dateModified] .ag-header-cell-label'; hide/show: '.ag-side-button-button:has-text("Columns")' then '.ag-column-select-column:has-text("Modification Time") .ag-checkbox-input-wrapper'; read order by row-index attr, read aria-sort on the header cell
```

Evidence: RPT_MixedTypes object browser (ag-Grid). Clicked .ag-header-cell[col-id=dateModified] .ag-header-cell-label -> aria-sort none->ascending, 12 rows reordered by true timestamp. Opened Columns side-panel, unchecked Modification Time: header col-ids dropped dateModified, localStorage mstr.report.objectBrowserGridColumnOptions wrote dateModified:false, and the ascending row order stayed byte-identical (did NOT reset to unsorted/name-sorted). Re-checked it: aria-sort stayed 'ascending' with sort icon, order still identical, ls dateModified:true. Column re-appeared at the END (name,type,description,dateModified) not its original slot between type and description.
## The report-editor object-browser grid can never surface a numeric column: attributes do not expand into element-form grids there, so a numeric (grid-sort-comparator) check on the object browser is not exercisable and must be blocked, not routed to a non-object-browser grid.

```text
[...document.querySelectorAll('.ag-root .ag-header-cell[col-id]')].map(c=>c.getAttribute('col-id')) // => name,type,owner,acg,dateCreated,dateModified,description — no numeric col; dblclick on attribute row keeps the same 7 metadata cols
```

Evidence: On build 11.6.0800.00662 the report-editor object-browser ag-Grid exposes exactly 7 sortable columns (name/type/owner/acg/dateCreated/dateModified/description), all text or date — none numeric. Enabling every column via the Columns tool panel adds no numeric column. Drilling Data Explorer > <hierarchy> > <attribute> keeps showing attribute OBJECTS with the same 7 metadata columns; double-clicking an attribute (Year, and the large-element-list Customer on QA-BCIN7624) does NOT expand it into an element-form grid (grid stays on attribute metadata / adds to report), and the attribute right-click menu offers only Add to Rows/Columns/Page-by/Report Filter/Report Objects (no browse-elements). Tree mode replaces the sortable ag-Grid with an ant-tree (no sortable headers). Per data-explorer.md, element browsing renders elements as ant-tree text nodes (concatenated forms), not per-form grid columns; the only numeric per-form column (ID in First Name/ID/Last Name) lives in the Report Filter qualification Elements grid, a filter dialog — not the object browser.
## Object-browser selection: folders navigate on single-click, objects select; multi-select requires Cmd/Meta (not Ctrl on macOS) AND only engages whole-row from the NAME (first) column, not from the Type cell

```text
playwright-cli click '.ag-row[row-id="<guid>"] [col-id=name]' --modifiers ControlOrMeta --modifiers ControlOrMeta   # repeat flag to force array; ControlOrMeta = Cmd on mac. Type-cell click with same modifier does NOT add.
```

Evidence: RPT_MixedTypes report editor object-browser ag-Grid (11.6.0800.00662, m2021, macOS Playwright). Single-click on a FOLDER row name-cell NAVIGATES into it (level label changes); single-click on an OBJECT row (Attribute/Metric/Report/Filter/Prompt) SELECTS it (.ag-row-selected, aria-selected). Multi-select: playwright-cli click --modifiers ControlOrMeta (=Cmd/Meta on macOS) from the NAME cell added a row (selectedCount 1->2); plain --modifiers Control did NOT multi-select on this Mac (count stayed 1). Shift-click from name cell extends a contiguous range (5 rows). Cmd-click from a non-first (Type) cell does NOT multi-select - it replaces selection with just the clicked row. Grid has rowSelection:multiple (AG Grid deprecation warning), NO per-row selection checkboxes.
## The New Report dialog (.ant-modal.mstrd-dossier-creator-wrapper) opens with template-test selected (class selected, Default badge), not Blank. Create without an explicit Blank click authors from template-test. Project was already MicroStrategy Tutorial; view-mode default Data Pause Mode.

```text
playwright-cli --raw eval '() => { const e=[...document.querySelectorAll(".template-item")].find(el=>(el.textContent||"").trim().startsWith("Blank")); e.setAttribute("data-qa-blank-template","1"); return {tagged:true,selected:e.classList.contains("selected")}; }'
playwright-cli click '[data-qa-blank-template="1"]'
# gate: Blank .template-item has class selected BEFORE clicking button.create-btn
```

Evidence: an earlier run object unit RPT_ReportShortcutSrc_001 on tec-l-1183620; screenshot 003-new-report-templates.png
## Create New > Report flyout leaf 'Freeform SQL Report' (.mstrd-CreateDossierDropdownMenuContainer-submenu-item-title) does not open the Blank-template ant-modal. It opens .ant-modal.mstrd-Editor titled Select Project with .mstrd-RadioButton-label rows (including MicroStrategy Tutorial) plus Remember Selected Project / Cancel / OK. After OK the editor is /app/<proj>/<newGuid>/edit?isNew=true&isFfsql=true. Real-pointer click the Report text-wrapper at left+30% to open the flyout first.

```text
# flyout open (Report text-wrapper left+30%), then:
const t=[...document.querySelectorAll('.mstrd-CreateDossierDropdownMenuContainer-submenu-item-title')].find(e=>e.textContent.trim()==='Freeform SQL Report');
t.closest('.mstrd-CreateDossierDropdownMenuContainer-report-submenu-item').setAttribute('data-qa-ffsql','1');
playwright-cli click '[data-qa-ffsql="1"]'
# Select Project:
playwright-cli click '.mstrd-RadioButton-label:has-text("MicroStrategy Tutorial")'
playwright-cli click 'button.mstrd-Button--hot:has-text("OK")'
# URL gains isNew=true&isFfsql=true
```

Evidence: an earlier run Stage 5 RPT_Ffsql_001 on tec-l-1183620; screenshots 002-create-report-flyout.png 003-select-project-modal.png
## When ALL OBJECTS is in ag-Grid list presentation, right-click on a Report or Filter row opens an AG Grid context menu .ag-menu-list.ag-focus-managed whose only add item is 'Add to Report Filter' (.ag-menu-option). The documented .ant-dropdown.object-browser-ctx_menu is present but vis=false / empty. A 1s sleep before probing the menu reports menus:[]. Immediate eval after playwright-cli click <sel> right sees the ag-menu. For Report this commits aria 'Shortcut to a Report' (predicate-type-predicate_report_qualification); for Filter, aria 'Shortcut to a Filter' (predicate-type-predicate_filter_qualification). No 'as Embedded' item in this menu.

```text
playwright-cli click '.objectBrowserContainer .object-item-container[aria-label="Report, RPT_ReportShortcutSrc_001."]' right
# ZERO sleep — then:
const vis=el=>{const r=el.getBoundingClientRect(); return r.width>2&&r.height>2;};
const ag=document.querySelector('.ag-menu-list');
const opt=[...ag.querySelectorAll('.ag-menu-option')].find(e=>(e.textContent||'').trim()==='Add to Report Filter');
opt.setAttribute('data-qa-add-rf','1');
# playwright-cli click '[data-qa-add-rf="1"]'
# verify: .filter-expression-predicate[aria-label="Shortcut to a Report"]
```

Evidence: an earlier run object unit RPT_QualKinds_001 on tec-l-1183620; screenshots 023-report-ctx-menu.png 024-report-shortcut-added.png
## A Filter object's React onDoubleClick default action AND the ag-menu 'Add to Report Filter' item each independently add a Shortcut-to-filter qualification. Doing both AND-joins two identical predicates: .filter-editor-field-expression aria-label 'A Group of 2 Qualification' and .report-filter-container text 'Report Filters FLT_NestedPrompt_Region AND FLT_NestedPrompt_Region'. Use ONE path. To drop a duplicate, open the extra node's button.predicate-context-menu (aria 'Qualification Menu: Hit Enter to open the menu.') and click the visible .ant-dropdown-menu-item text 'Delete' (menu also offers NOT / Create a Set / Edit / Save as a Filter). Do not use header clear-all — that would drop the keeper too.

```text
const menus=[...document.querySelectorAll('button.predicate-context-menu')];
menus[1].setAttribute('data-qa-pred-menu','1');
playwright-cli click '[data-qa-pred-menu="1"]'
const del=[...document.querySelectorAll('.ant-dropdown-menu-item')].find(e=>e.getBoundingClientRect().width>2 && e.innerText.trim()==='Delete');
del.setAttribute('data-qa-delete-pred','1');
playwright-cli click '[data-qa-delete-pred="1"]'
# expect predCount===1 && aria-label==='Shortcut to a Filter'
```

Evidence: an earlier run object unit RPT_StandaloneFilter_001 on tec-l-1183620 Library 26.x report editor; screenshot 010-report-filter-after-add.png
## When ALL OBJECTS is in list/grid presentation (search results for a Filter object), right-click 'Add to Report Filter' is an AG-GRID menu, not the documented .ant-dropdown.object-browser-ctx_menu. After playwright-cli click <row> right, .ant-dropdown.object-browser-ctx_menu exists as a 0x0 overlay with innerHTML only '<div class="context-menu-overlay"></div>' and zero .ant-dropdown-menu-item nodes. The visible menu is .ag-menu.ag-popup-child (~200x100) whose items are .ag-menu-option > span.ag-menu-option-part.ag-menu-option-text: 'Add to Report Filter' and 'Edit Properties'. A locator on .ant-dropdown:not(.ant-dropdown-hidden) :text-is('Add to Report Filter') times out. Click the visible .ag-menu-option whose innerText is 'Add to Report Filter'.

```text
playwright-cli click '.objectBrowserContainer .object-item-container[aria-label="Filter, FLT_NestedPrompt_Region."]' right
# do NOT wait for .ant-dropdown-menu-item — that portal is 0x0
const opt=[...document.querySelectorAll('.ag-menu-option')].find(e=>e.getBoundingClientRect().width>2 && /Add to Report Filter/.test(e.innerText||''));
opt.setAttribute('data-qa-add-rf','1');
playwright-cli click '[data-qa-add-rf="1"]'
# verify: FILTER tab .filter-expression-predicate[aria-label="Shortcut to a Filter"]
```

Evidence: an earlier run object unit RPT_StandaloneFilter_001 on tec-l-1183620 Library 26.x report editor; screenshots 008-filter-search.png 009-filter-context-menu.png
## ALL OBJECTS empty-search 'Search Entire Project' is button.ant-btn-link.search-entire-project-btn-no-result (also a twin .object-toolbar-optional-action-btn). The documented class .search-entire-proj matches zero elements.

```text
playwright-cli click 'button.search-entire-project-btn-no-result'
# NOT .search-entire-proj (0 matches)
```

Evidence: an earlier run RPT_TemplateSource_001 Stage 5 on tec-l-1183620
## When ALL OBJECTS is in ag-Grid search-results presentation, right-click on a Prompt row opens .ag-menu-list (not .ant-dropdown.object-browser-ctx_menu). Qualification-style prompts (attribute-qual, hierarchy-qual, metric-qual, attribute-element-list) expose .ag-menu-option items 'Add to Report Filter' | 'Edit' | 'Properties'. Object prompts expose the longer template menu (Add to Report Objects/Rows/Columns/Page-by/Report Filter/Report Limit | Edit | Properties). Clicking 'Add to Report Filter' commits a FILTER card whose oracle is .filter-expression-predicate: qualification prompts use aria-label 'Shortcut to a Prompt' and class predicate-type-predicate_prompt_qualification with visible text '<Name>(a qualification)'; an attribute-element-list prompt uses aria-label 'Prompt Qualification' and class predicate-type-predicate_element_list with text '<Name>(Attribute elements)'; an object prompt uses aria-label 'Shortcut to a Prompt' and class predicate-type-predicate_filter_qualification with text just the prompt name (no '(a qualification)' suffix). Hover name is span.mstr-hover-object[aria-label='Prompt, <Name>.']. Double-click remains select-only and does not add the prompt to the filter. Probe the ag-menu immediately after playwright-cli click <row> right — the menu auto-closes during a snapshot delay.

```text
playwright-cli click '.objectBrowserContainer .object-item-container[aria-label="Prompt, PMT_HierQual_001."]' right
const vis=el=>{const r=el.getBoundingClientRect(); return r.width>2&&r.height>2;};
const opt=[...document.querySelectorAll('.ag-menu-option')].find(e=>vis(e) && /Add to Report Filter/.test(e.innerText||''));
opt.setAttribute('data-qa-add-rf','1');
// playwright-cli click '[data-qa-add-rf="1"]'
// oracle: .filter-expression-predicate[aria-label="Shortcut to a Prompt"] .mstr-hover-object[aria-label="Prompt, PMT_HierQual_001."]
```

Evidence: an earlier run object unit RPT_PromptFilter_001 on tec-l-1183620 Library 26.x report editor; screenshots 009-search-attrqual-prompt.png 010-filter-after-first-prompt.png 023-live-reopen-six-prompts.png
## ALL OBJECTS search for a report fixture returns a Shortcut row and a Report row with the same name; scope Add to Report Filter to aria 'Report, <Name>.' / icon-objects-report.

```text
const ob=document.querySelector('.objectBrowserContainer');
[...ob.querySelectorAll('.object-item-container')].map(e=>({aria:e.getAttribute('aria-label'), icon:(String([...e.querySelectorAll('span')].map(s=>s.className).join(' ')).match(/icon-objects-[a-z-]+/)||[])[0]}))
# pick Report, RPT_ReportShortcutSrc_001. — NOT Shortcut, RPT_ReportShortcutSrc_001.
playwright-cli click '.objectBrowserContainer .object-item-container[aria-label="Report, RPT_ReportShortcutSrc_001."]' right
```

Evidence: ALL OBJECTS search for RPT_ReportShortcutSrc_001 at MicroStrategy Tutorial returned two .objectBrowserContainer .object-item-container rows: aria 'Shortcut, RPT_ReportShortcutSrc_001.' (icon-objects-shortcut-placeholder) and aria 'Report, RPT_ReportShortcutSrc_001.' (icon-objects-report). Screenshot 008-all-objects-search.png. Right-clicking the Report row (not the Shortcut tile) opened the add-to-filter menu.
## ALL OBJECTS search-results right-click Add to Report Filter on a Report is an AG Grid .ag-menu-option, not .ant-dropdown; there is no as-Embedded item; the committed card is Shortcut to a Report.

```text
playwright-cli click '.objectBrowserContainer .object-item-container[aria-label="Report, RPT_ReportShortcutSrc_001."]' right
# ZERO sleep, then:
const vis=el=>{const r=el.getBoundingClientRect(); return r.width>2&&r.height>2;};
const opt=[...document.querySelectorAll('.ag-menu-option')].find(e=>vis(e) && (e.textContent||'').trim()==='Add to Report Filter');
opt.setAttribute('data-qa-add-rf','1');
# playwright-cli click '[data-qa-add-rf="1"]'
# oracle: .filter-expression-predicate[aria-label="Shortcut to a Report"] .mstr-hover-object[aria-label="Report, RPT_ReportShortcutSrc_001."]
```

Evidence: On RPT_MultiQual_001_s16 ALL OBJECTS search-results (ag-Grid list), right-click Report, RPT_ReportShortcutSrc_001. opened .ag-menu.ag-popup-child with a single .ag-menu-option 'Add to Report Filter'. .ant-dropdown.object-browser-ctx_menu was present but vis=false / items=[]. No 'Add to Report Filter as Embedded' item. Immediate run-code after playwright-cli click <row> right tagged data-qa-add-rf and click committed aria-label 'Shortcut to a Report' class predicate-type-predicate_report_qualification hover 'Report, RPT_ReportShortcutSrc_001.'. Frozen check text that scopes .ant-dropdown:not(.ant-dropdown-hidden) would time out.
## ALL OBJECTS search-results Filter right-click is an AG Grid menu (Add to Report Filter / Edit / Properties) with no Add to Report Filter as Embedded; tree toggle is disabled while search is active.

```text
playwright-cli click '.objectBrowserContainer .object-item-container[aria-label="Filter, FLT_NestedPrompt_Region."]' right
# immediate probe: .ag-menu-option texts Add to Report Filter | Edit | Properties
# .ant-dropdown.object-browser-ctx_menu vis=false 0x0; no as Embedded
# [aria-label=Toggle Tree Mode] aria-disabled=true until button[aria-label=Clear search field]
```

Evidence: ALL OBJECTS search for FLT_NestedPrompt_Region in list/grid presentation. playwright-cli click .objectBrowserContainer .object-item-container[aria-label='Filter, FLT_NestedPrompt_Region.'] right immediately showed .ag-menu.ag-popup-child (~200x100) with .ag-menu-option texts Add to Report Filter | Edit | Properties. .ant-dropdown.object-browser-ctx_menu existed at 0x0 with items []. Hover of Add to Report Filter opened no submenu. [aria-label=Toggle Tree Mode] was aria-disabled=true during search so tree presentation could not be used until Clear search field.
## Tree-mode Filter right-click uses the scenario-scoped .ant-dropdown.object-browser-ctx_menu, but Library 26.x still offers only Add to Report Filter (shortcut), not Add to Report Filter as Embedded.

```text
playwright-cli click '[data-qa-flt-tree="1"]' right
# .ant-dropdown.object-browser-ctx_menu:not(.ant-dropdown-hidden) items:
# Add to Report Filter | Edit | Properties  (no as Embedded)
playwright-cli click '.ant-dropdown:not(.ant-dropdown-hidden) .ant-dropdown-menu-item:has-text("Add to Report Filter")'
# oracle: .filter-expression-predicate[aria-label="Shortcut to a Filter"]
```

Evidence: After Clear search, Toggle Tree Mode, expand Public Objects > Reports > BCIN-8324. Right-click .ant-tree-node-content-wrapper for FLT_NestedPrompt_Region opened visible .ant-dropdown.object-browser-ctx_menu:not(.ant-dropdown-hidden) 142x95 with li items Add to Report Filter (data-menu-id ...-addToReportFilter) | Edit | Properties. Hover Add to Report Filter: no .ant-dropdown-menu-submenu-popup. Same three items as the search-grid ag-menu. No Add to Report Filter as Embedded. Clicking the visible Add to Report Filter item AND-joined a fourth card aria-label Shortcut to a Filter hover Filter, FLT_NestedPrompt_Region. class predicate-type-predicate_filter_qualification.
## New Report Select Template project combo is session-sticky and may open on a non-Tutorial project; search the template only after asserting .project-selector text is MicroStrategy Tutorial.

```text
playwright-cli click '.ant-modal.mstrd-dossier-creator-wrapper .ant-select.project-selector'
# tag .ant-select-item-option whose textContent.trim()==='MicroStrategy Tutorial'
# assert (.project-selector .ant-select-selection-item).textContent==='MicroStrategy Tutorial'
# THEN fill input[aria-label=Search Input]
```

Evidence: New Report modal .ant-modal.mstrd-dossier-creator-wrapper opened with .project-selector selection-item text 'ab' (not MicroStrategy Tutorial) and Default-selected tile 14.7 ffsql. Options included MicroStrategy Tutorial. After clicking data-qa-proj-tutorial, proj became MicroStrategy Tutorial and search RPT_TemplateSource_001 returned 1 tile. Screenshot 008-new-report-modal-wrong-project.png.
## Editor File > New Report skips Select Template and opens a blank isNew report; use navbar Create New > Report for the template picker.

```text
playwright-cli click '[data-feature-id=navbar-create-new]'; real-pointer click .mstrd-CreateDossierDropdownMenuContainer-text-wrapper text Report at left+30%; click .mstrd-CreateDossierDropdownMenuContainer-report-submenu-item title Report; then fill .ant-modal.mstrd-dossier-creator-wrapper input[aria-label=Search Input]
```

Evidence: In the report editor File menu, clicking [data-feature-id=report-authoring-menubar-file-new-report] span[role=button] navigated this tab to /app/<proj>/05B202B9999F4C1AB960DA6208CADF3D/K53--K46/edit?isNew=true titled Blank Report with no .ant-modal.mstrd-dossier-creator-wrapper. Navbar Create New > Report flyout leaf opened the Select Template modal.
## New Report Select Template search is project-scoped; a sticky last-used project (here ab) yields a false-empty template search.

```text
const proj=document.querySelector('.ant-modal.mstrd-dossier-creator-wrapper .project-selector .ant-select-selection-item').textContent; // must be MicroStrategy Tutorial before searching template tiles
```

Evidence: New Report modal .ant-select.project-selector opened on project ab. Search for RPT_TemplateSource_001_s30a returned No Result (0 .template-item). Switching to MicroStrategy Tutorial then the same search returned one tile RPT_TemplateSource_001_s30a. Options include ab, AST - BEW - PLUS, MicroStrategy Tutorial.
## Report-editor File > New Report creates a Blank Report immediately and skips the Select Template modal.

```text
playwright-cli click '[data-feature-id=navbar-create-new]'; // then real-pointer Report text-wrapper left+30%; click tagged .mstrd-CreateDossierDropdownMenuContainer-report-submenu-item Report leaf; wait .ant-modal.mstrd-dossier-creator-wrapper input[aria-label='Search Input']
```

Evidence: On RPT_TemplateSource_001 /edit, File > New Report via [data-feature-id=report-authoring-menubar-file-new-report] (real-pointer at span centre 123,50) navigated the same tab to /app/<proj>/05B202B9999F4C1AB960DA6208CADF3D/K53--K46/edit?isNew=true titled Blank Report. .ant-modal.mstrd-dossier-creator-wrapper never opened. Navbar Create New > Report text-wrapper left+30% then data-qa-report-leaf Report DID open the Select Template modal.
## Filter Add to Report Filter in ALL OBJECTS search-results is an AG Grid .ag-menu-option; the scenario-scoped .ant-dropdown:not(.ant-dropdown-hidden) only becomes the live menu in tree presentation.

```text
playwright-cli click '.objectBrowserContainer .object-item-container[aria-label="Filter, FLT_NestedPrompt_Region."]' right
# ZERO sleep: .ag-menu-option Add to Report Filter; do not wait for .ant-dropdown-menu-item
# tree: playwright-cli click '.ant-dropdown:not(.ant-dropdown-hidden) .ant-dropdown-menu-item:has-text("Add to Report Filter")'
```

Evidence: Covering unit scoped clicks to .ant-dropdown:not(.ant-dropdown-hidden). On ALL OBJECTS search-results that dropdown exists but vis=false 0x0 with empty items; the live menu is .ag-menu.ag-popup-child. After Clear search + Toggle Tree Mode + expand Public Objects > Reports > BCIN-8324, the same Filter row opens the visible ant-dropdown. Shortcut add via .ant-dropdown:not(.ant-dropdown-hidden) .ant-dropdown-menu-item:has-text("Add to Report Filter") committed aria Shortcut to a Filter hover Filter, FLT_NestedPrompt_Region.
## Library report-authoring Filter right-click still has no Add to Report Filter as Embedded in either search-results AG Grid or tree-mode ant-dropdown; only shortcut Add to Report Filter is offered.

```text
playwright-cli click '.objectBrowserContainer .object-item-container[aria-label="Filter, FLT_NestedPrompt_Region."]' right
# search: .ag-menu-option texts Add to Report Filter | Edit | Properties; no as Embedded
playwright-cli click '[data-qa-flt-tree="1"]' right
# tree: .ant-dropdown:not(.ant-dropdown-hidden) items Add to Report Filter | Edit | Properties
```

Evidence: RPT_MultiQual_001 /edit ALL OBJECTS Filter FLT_NestedPrompt_Region. Search-results right-click: visible .ag-menu.ag-popup-child 200x100 items Add to Report Filter | Edit | Properties; .ant-dropdown.object-browser-ctx_menu 0x0. Hover Add: no submenu. Tree-mode Public Objects > Reports > BCIN-8324 right-click: visible .ant-dropdown.object-browser-ctx_menu:not(.ant-dropdown-hidden) 142x95, ul children only those three items (data-menu-id ...-addToReportFilter / edit / viewProperties). Hover Add: no .ant-dropdown-menu-submenu-popup. Body/menu text has no 'as Embedded'. Screenshots 006 007 009 010.
## Plan name FLT_ByRegion_001 is not in ALL OBJECTS; the live Filter is inventory alias FLT_NestedPrompt_Region (oid 2F6D155E1945F43A8698E8821CE15A4F) under Public Objects > Reports > BCIN-8324.

```text
playwright-cli fill '.objectBrowserContainer input[aria-label="Type text and hit enter to search."]' 'FLT_NestedPrompt_Region'
playwright-cli press Enter
# pick .objectBrowserContainer .object-item-container[aria-label="Filter, FLT_NestedPrompt_Region."]
```

Evidence: ALL OBJECTS search FLT_ByRegion_001 returned 6 fuzzy rows and no exact Filter named FLT_ByRegion_001. Inventory alias search FLT_NestedPrompt_Region returned one .objectBrowserContainer .object-item-container aria Filter, FLT_NestedPrompt_Region. icon-objects-filter. Tree path Public Objects > Reports > BCIN-8324. Shortcut Edit helper path Public Objects > Reports > BCIN-8324. GET /api/objects/2F6D155E1945F43A8698E8821CE15A4F?type=1 => 200.
## ALL OBJECTS search-results right-click Add to Report Filter does not open for Prompt, Year. even though Attribute, Year. on the same grid opens the documented AG Grid menu.

```text
playwright-cli click '.objectBrowserContainer .object-item-container[aria-label="Prompt, Year."]' right; // ag-menu-option count 0. Positive control: same click on [aria-label="Attribute, Year."] opens Add to Report Filter.
```

Evidence: On RPT_S36_PromptRF /edit ALL OBJECTS search Year, locator.click({button:'right'}) on .objectBrowserContainer .object-item-container[aria-label="Prompt, Year."] opened 0 .ag-menu / 0 .ag-menu-option (row vis x=17 y=808). The same gesture on Attribute, Year. immediately opened visible .ag-menu 200x250 with Add to Report Objects/Rows/Columns/Page-by/Report Filter/Edit/Preview/Properties. Prompt, year_prompt. also opened no menu. Tree Public Objects > Prompts has Choose one or more years / Elements of Copy of Year but no node titled Year.
## Object-prompt Category on rows: replace with Attribute Region via AG Grid Add to Rows; Prompt, Region. is absent and click-right snapshot delay empties the menu

```text
await page.locator('.objectBrowserContainer .object-item-container[aria-label="Attribute, Region."]').first().click({button:'right'}); const opt=[...document.querySelectorAll('.ag-menu-option')].find(e=>e.getBoundingClientRect().width>2 && /Add to Rows/.test(e.innerText||'')); opt.setAttribute('data-qa-add-rows','1'); // then playwright-cli click '[data-qa-add-rows]'
```

Evidence: RPT_S36_PromptDZ /edit Rows chip was Category (editor-panel-card attribute-card icon-attribute, object-prompt answer). ALL OBJECTS search Region listed Attribute, Region. first and 0 Prompt, *Region* rows. Search prompt Region found Prompt, Object prompt(region, call center, country). but no Prompt, Region. playwright-cli click Attribute, Region. right then snapshot left .ag-menu-option=[] and .ant-dropdown 0x0. Atomic run-code right-click+evaluate saw AG Grid items Add to Report Objects|Add to Rows|Add to Columns|Add to Page-by|Add to Report Filter|Edit|Preview|Properties; ant-dropdown still 0x0. Tagged visible .ag-menu-option Add to Rows and clicked it; Rows became Category, Region.
## ALL OBJECTS search-results right-click Add to Report Filter does not open for Prompt, Year. even though Attribute, Year. on the same grid opens the documented AG Grid menu.

```text
playwright-cli click '.objectBrowserContainer .object-item-container[aria-label="Prompt, Year."]' right; // ag-menu-option count 0. Positive control: same click on [aria-label="Attribute, Year."] opens Add to Report Filter. Do not substitute Attribute Year into Report Filter.
```

Evidence: On exclusive clone RPT_S38_PromptRF 58C54D64E745BA1B05ACEC8A943E6CF5 /edit ALL OBJECTS search Year, locator.click({button:'right'}) on .objectBrowserContainer .object-item-container[aria-label="Prompt, Year."] opened 0 .ag-menu / 0 .ag-menu-option (row vis x=27 y=791). Same gesture on Attribute, Year. immediately opened visible .ag-menu 200x250 with Add to Report Objects/Rows/Columns/Page-by/Report Filter/Edit/Preview/Properties. FILTER stayed Shortcut to a Filter hover Filter, Region Filter. File>Save As unique name S38_PromptRF_20260915T0255 oid D84B2E5A024E6C0E529F78B9E8421AFB POST saveAs 201 Confirm Overwrite absent.
## Object-prompt Category on rows: replace with Attribute Region via AG Grid Add to Rows; Prompt, Region. is absent and a later click on the tagged Add to Rows option misses after the menu is gone.

```text
await page.locator('.objectBrowserContainer .object-item-container[aria-label="Attribute, Region."]').first().click({button:'right'}); const opt=[...document.querySelectorAll('.ag-menu-option')].find(e=>e.getBoundingClientRect().width>2 && /Add to Rows/.test(e.innerText||'')); opt.setAttribute('data-qa-add-rows','1'); // click the tag in the SAME run-code before returning
```

Evidence: On exclusive clone RPT_S40_PromptDZ_Src 03B091DBA94C1373ED3030B938DD7602 /edit, ALL OBJECTS search Region listed Attribute, Region. first and 0 Prompt, *Region* rows. Atomic run-code locator.click({button:right}) on .objectBrowserContainer .object-item-container[aria-label="Attribute, Region."] opened AG Grid items Add to Report Objects|Add to Rows|Add to Columns|Add to Page-by|Add to Report Filter|Edit|Preview|Properties; .ant-dropdown 0x0. Tagged visible .ag-menu-option Add to Rows. Subsequent playwright-cli click [data-qa-add-rows] reported does not match any elements (menu gone after the follow-up eval). EDITOR Rows were Category, Region; Category span.clear-icon then left Region only.
