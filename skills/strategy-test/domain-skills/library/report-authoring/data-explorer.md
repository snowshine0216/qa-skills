**Purpose:** The report editor **Data Explorer** — element fetch and pagination, tree vs list selection semantics, drag-to-commit, right-click, and the fetch-failure/recovery surface.
**Related:** [../README.md](../README.md), [./README.md](./README.md), [./object-browser.md](./object-browser.md), [./report-filter.md](./report-filter.md), [../hierarchy-browse.md](../hierarchy-browse.md), [../../../interaction-skills/network-injection.md](../../../interaction-skills/network-injection.md)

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

## On a regular Intelligent Cube report, the object panel (REPORT OBJECTS) and its Data Explorer/Hierarchies shortcuts scope to the CUBE's flat attributes+metrics; cube attributes do NOT drill to elements via the dataExplorer endpoint, unlike a normal/relational report whose Data Explorer browses the project's multi-level Customers hierarchy to ~10000 elements.

```text
.mixedViewContainer header 'REPORT OBJECTS'; shortcut entry dblclick on [aria-label='Shortcut, Data Explorer.'] -> flat cube attrs (icon-attribute) / metrics (icon-metric), all hasExpand=false; no /api/hierarchies/**/dataExplorer fired on attribute dblclick; tree toggle = span[aria-label='Toggle Tree Mode']
```

Evidence: Opened the Intelligent Cube report 'cubeReport' (B7CA92F04B9FAE8D941C3E9B7E0CD754/906D1E304A42A1F05BAE2A93BB4907DE) in the editor. Left panel header reads REPORT OBJECTS (not ALL OBJECTS) inside a .mixedViewContainer. The Attributes/Metrics/Hierarchies/Data Explorer shortcuts ARE present, but entering EITHER the Data Explorer OR the Hierarchies shortcut shows the cube's own flat attribute forms (Address 1, colum100, School Name, State, ...) + metrics, NOT the project's browseable named hierarchies (no Customers folder). Double-clicking a cube attribute (State) fired NO POST /api/hierarchies/<id>/dataExplorer and rendered NO element rows / NO 'Next 50 items' pagination node (pagination:false). Tree-mode toggle (span[aria-label='Toggle Tree Mode'], a SPAN not button) switches the panel to the full project browse tree, but the cube's own attributes have no drill-to-elements switcher (all .ant-tree-switcher-noop).

## Data Explorer attribute element pagination requires TREE mode: list-mode double-click adds the attr to Rows and won't expand elements; in tree mode click .ant-tree-switcher then text='Next 50 items...' for incremental in-place fetch.

```text
button[aria-label='Toggle Tree Mode']  /* switch ALL OBJECTS to tree presentation */ ; .ant-tree-treenode .ant-tree-switcher  /* expand attribute elements */ ; playwright-cli click 'text=Next 50 items...'  /* load next 50 in place; .folder-tree-pagination-node */
```

Evidence: In the report editor ALL OBJECTS panel, switched source dropdown to Data Explorer, double-clicked 'Hierarchy, Customers.' to drill in (dropdown -> 'Customers'), then double-clicking 'Attribute, Customer.' in LIST mode only added it to Rows and did NOT expand its element list. Had to click the ALL OBJECTS 'Toggle Tree Mode' button (aria-label='Toggle Tree Mode') to switch to .ant-tree presentation, after which the Customer attribute treenode exposed a .ant-tree-switcher_close. Clicking that switcher loaded the first 50 elements + a .folder-tree-pagination-node 'Next 50 items...'. Clicking text='Next 50 items...' replaced the view in place with the next 50 elements (first batch ended 'Gardner:9849:Adlawan', next batch started 'Keith:9:Adler') and the pagination node updated to show both 'Previous 50 items...' and 'Next 50 items...'; the Customer attribute switcher stayed _open.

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

## Commit multi-selected Data Explorer tree elements to the Report Filter via drag onto .report-filter-container, NOT the right-click 'Add to Report Filter' (which no-ops under synthetic input)

```text
playwright-cli drag ".ant-tree-title:has-text('Alexandria')" ".report-filter-container"
```

Evidence: Data Explorer tree multi-select on this 26.07 build: held-Shift around real clicks works on '.ant-tree-title:has-text(NAME)' (a plain click sets the anchor, a Shift-click range-selects to it; verified Albany/Albert City/Alexandria = 3 .ant-tree-treenode-selected). The right-click context menu item 'Add to Report Filter' (li[aria-label="Add to Report Filter"]) reliably OPENS but its click does NOT actuate under synthetic input (returns 'waiting 500ms', filter unchanged). The reliable commit path is DRAG: playwright-cli drag ".ant-tree-title:has-text('Alexandria')" ".report-filter-container" - this commits ALL currently-selected elements into one qualification card (.report-filter-container then reads 'Customer City Albany Albert City Alexandria').
