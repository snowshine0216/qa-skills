**Purpose:** Library Report Editor hierarchy browse panel (a.k.a. Data Explorer) — DOM contract for navigating user hierarchies, filtering attributes / elements, and clearing rows from the Report Filter.
**Related:** [./report-authoring.md](./report-authoring.md), [./report-editor.md](./report-editor.md), [./filter-panel.md](./filter-panel.md), [../../interaction-skills/network-injection.md](../../interaction-skills/network-injection.md)

> **Surface scope.** This file is the Library `Data Explorer` panel inside the **Report Editor** (the one that browses user hierarchies via the ALL OBJECTS combobox). It is NOT the dossier sidebar `Filter Panel` — see [./filter-panel.md](./filter-panel.md) for that.
## Tree-mode object browser: [aria-label='Toggle Tree Mode'] switches list->ant-tree; Data Explorer hierarchies then drill via .ant-tree-switcher expand chevrons (NOT single-click replace).

```text
playwright-cli click '[aria-label="Toggle Tree Mode"]'; then expand via real-pointer click on each .ant-tree-treenode .ant-tree-switcher (depth N -> N+1: Data Explorer>Customers>Customer Country>USA)
```

Evidence: In the Report Editor ALL OBJECTS panel, clicking the header toggle [aria-label="Toggle Tree Mode"] switched the panel from list/shortcut presentation (49 .object-item-container rows, 0 tree nodes) to an ant-tree presentation (89 .ant-tree-treenode nodes + .ant-tree container; toggle label then flips so the literal 'Toggle Tree Mode' aria-label disappears). In tree mode the Data Explorer is a top-level ant-tree node; expanding it (click .ant-tree-switcher) reveals user hierarchies (Customers, Geography, Products, Time, New Hierarchy). Each hierarchy/attribute is then expand-drillable via its own .ant-tree-switcher: Data Explorer > Customers > Customer Country > {USA,England,France,Germany,Canada}. This is the EXPAND-CHEVRON tree contract, distinct from the single-click-drill list contract documented for Data Explorer list mode.
## Add a hierarchy element to the Report Filter via DRAG (.ant-tree element node -> .report-filter-container); right-click yields only the report File menu under synthetic input, so drag is the working path.

```text
playwright-cli drag '<element .ant-tree-node-content-wrapper>' '.report-filter-container'  # verify: document.querySelector('.report-filter-container').textContent includes attribute + element name
```

Evidence: Right-clicking a Data-Explorer element node (USA) under synthetic CDP input did NOT open an element context menu (no 'Add to Report Filter' item) -- it surfaced only the report-level File/Format/View menu, matching the documented synthetic-input right-click limitation. The reliable add path was DRAG: after switching the editor to the FILTER tab (.tab-icon.filter-icon -> Report Filter sub-tab, which mounts .report-filter-container), playwright-cli drag from the element node's .ant-tree-node-content-wrapper onto .report-filter-container created the predicate. Verified: .report-filter-container textContent became 'Report Filters Customer Country USA' and the panel rendered a qualification card 'Customer Country' with chip 'USA x'.
## Data Explorer shortcut tile selector on 26.07 is [aria-label="Shortcut, Data Explorer."], NOT [data-feature-id="dataExplorer-shortcut"]

```text
playwright-cli click '[aria-label="Shortcut, Data Explorer."]'
```

Evidence: On the 26.07 build (tec-l-1183620), at the MicroStrategy Tutorial root the ALL OBJECTS panel has NO element matching [data-feature-id="dataExplorer-shortcut"] (document.querySelectorAll returns 0). The Data Explorer entry is a plain .object-item-container with aria-label exactly 'Shortcut, Data Explorer.' Clicking it via playwright-cli click '[aria-label="Shortcut, Data Explorer."]' drilled the ALL OBJECTS source dropdown to 'Data Explorer' and listed the user hierarchies (Customers, Geography, New Hierarchy, Products, Time).
## Tree-mode Data Explorer: attribute->element is an inline expand-caret drill via .ant-tree-switcher; elements render as deeper-indented child treenodes, not a panel replace

```text
playwright-cli click '[data-qa="attrRow"] .ant-tree-switcher'  // expands attribute, child element nodes appear at indent+1
```

Evidence: In tree presentation (after [aria-label="Toggle Tree Mode"]), the Data Explorer is a tree node whose children are the user hierarchies. Expanding the Customers hierarchy node via single-left-click on its .ant-tree-switcher (close->open) grew the tree 34->48 nodes and revealed its attribute rows (Customer, Customer Age, Customer Country, ...). Single-left-clicking the .ant-tree-switcher on the Customer Country attribute row grew 48->53 and rendered its 5 elements (USA, England, France, Germany, Canada) INLINE one indent level deeper (indent 5 under attr indent 4). So in tree mode attribute->element is an expand-chevron drill (NOT the single-click-replace list contract).
## Data Explorer node = switcher-noop (click the content-wrapper to load hierarchies); child hierarchy rows have real switcher_close carets that expand inline to attributes.

```text
// load hierarchies: deNode.querySelector('.ant-tree-node-content-wrapper').click() (its switcher is .ant-tree-switcher-noop). // expand a hierarchy inline: custNode.querySelector('.ant-tree-switcher').click() -> .ant-tree-switcher_open + child attr rows at deeper .ant-tree-indent-unit depth
```

Evidence: In tree mode (after [aria-label='Toggle Tree Mode']), the 'Data Explorer' ant-tree node has switcher class 'ant-tree-switcher ant-tree-switcher-noop' (NO chevron) - it is NOT drillable via .ant-tree-switcher. To reveal its child user-hierarchies you must click its .ant-tree-node-content-wrapper (node count 13->34, hierarchies Customers/Geography/New Hierarchy/Products/Time appear nested under it). The hierarchy rows themselves (e.g. Customers at indent 3) DO carry a real 'ant-tree-switcher ant-tree-switcher_close' chevron; a single left-click on that switcher expands the hierarchy INLINE (switcher flips to ant-tree-switcher_open) revealing its 14 member attributes (Customer, Customer Age, Customer Birth Date, ... Zip Code) at indent 4, each with its own diamond attribute icon and its own expand caret for elements. Parent rows stay in place - this is inline expand, NOT the single-click-replace list-mode drill.
## Tree->flat presentation toggle preserves the selected element's identity in the source dropdown but NOT its scroll position/highlight in the flat list

```text
[aria-label="Toggle Normal Mode"]  // tree->flat toggle in tree mode; flips to [aria-label="Toggle Tree Mode"] in list mode. Selected element persists at span.ant-select-selection-item .object-tooltip-children-container, NOT as a .object-item-container row.
```

Evidence: Report Editor ALL OBJECTS Data Explorer: drilled Data Explorer > Customers > Customer attribute, paged 3x via 'Next 50 items...', selected element 'Frances:2716:Acquist' (carried .ant-tree-treenode-selected, index 25 of 50 rendered, neighbors Acord/Acuna). Tree-mode toggle aria-label is 'Toggle Normal Mode' (it flips between 'Toggle Tree Mode' in list view and 'Toggle Normal Mode' in tree view). Clicking 'Toggle Normal Mode' switched to flat/list (ant-tree nodes 101->0, ant-tree container removed). In the flat view the selected element 'Frances:2716:Acquist' survives ONLY as the ant-tree-select source-dropdown selected value (span.ant-select-selection-item); it is NOT rendered/scrolled-to as a navigable .object-item-container row. The flat ALL OBJECTS list showed only one item 'Attribute, Order.' — the deep element scroll position and the highlighted element row were lost.
## List presentation has NO attribute-element pager; element block-paging ('Next/Previous 50 items...') exists ONLY in tree presentation.

```text
document.querySelectorAll('.folder-tree-pagination-node').length === 0  // in list mode, even with source=<attribute>; element nodes are virtual-scroll only
```

Evidence: In the Report Editor ALL OBJECTS panel (26.07, tec-l-1183620) LIST presentation, drilling Data Explorer>Customers>Customer attribute (single OR double click on .object-item-container) never expands into element rows or shows a pager. After toggling tree->list while a Customer attribute was expanded, the source dropdown became 'Customer' and list rows showed 'Attribute Element, ...' nodes, but there were 0 .folder-tree-pagination-node elements and NO 'Next 50 items...' / 'Previous 50 items...' controls. Scrolling the list to the bottom only virtual-scrolled a couple more rows (21->23), still 0 pagination elements.
## Display-format toggle reconciles the object-browser offset to the current node's children; tree<->tree round-trips preserve the element block offset and keep the previous page reachable via 'Previous 50 items...', but a toggle INTO list resets to the first element block (and list mode then cannot re-page).

```text
playwright-cli click '[aria-label="Toggle Tree Mode"]'; // after: Customer node switcher_open, children include 'Previous 50 items...' + preserved later block + 'Next 50 items...'
```

Evidence: 26.07 tec-l-1183620 Report Editor ALL OBJECTS panel. (1) Toggling LIST->TREE via [aria-label='Toggle Tree Mode'] re-renders to the project ROOT tree (Attributes/Metrics/Hierarchies/Data Explorer/folders) but ALSO deep-expands down to the previously-focused node: after paging Customer elements to block 3 (first child 'Felip:2932:Abstender') in tree mode then toggling tree->list->tree, the re-rendered tree had Customer at indent 4 switcher_open with children starting 'Previous 50 items...' then 'Felip:2932:Abstender' and ending with 'Next 50 items...' — the block-3 offset was PRESERVED and the previous page reachable. Clicking text=Previous 50 items... navigated back to block 2 (Don:958:Abelyan .. Gaetan:1675:Abstender). (2) Toggling TREE->LIST while Customer was expanded set the list source dropdown to 'Customer' and showed elements but RESET to the FIRST block (Alen:7796:Aaby), losing the later-block offset (and with no pager to re-advance).
## Data Explorer hierarchy-list fetch shows an antd folder-tree spinner ('.ant-spin-spinning.folder-tree' inside '.ant-spin-nested-loading') while in flight; load is driven by GET /api/folders/<id>, not /api/hierarchies/.../dataExplorer.

```text
document.querySelectorAll('.ant-spin-nested-loading .ant-spin-spinning.folder-tree, .ant-spin .ant-spin-dot .anticon-loading')  // visible during Data Explorer node click; gone after fetch. Click target: .ant-tree-treenode:has-text("Data Explorer") .ant-tree-node-content-wrapper
```

Evidence: In the Report Editor ALL OBJECTS panel (tree mode), single-left-clicking the Data Explorer node (its switcher is ant-tree-switcher-noop, so the click target is .ant-tree-node-content-wrapper) fires the hierarchy-list load via sequential GET /api/folders/<id> fetches (NOT /api/hierarchies/.../dataExplorer — that endpoint is only for element-level fetches). To make the otherwise-instant/cached load observable, a 2500ms fetch-delay shim was injected for /api/folders|searches/objects|hierarchies endpoints, and a 50ms DOM sampler ran during the click. 168/168 in-flight samples (100%) showed a visible spinner with classes 'ant-spin ant-spin-lg ant-spin-spinning folder-tree' nested in '.ant-spin-nested-loading' with an '.anticon-loading.anticon-spin .ant-spin-dot'. After fetch end (inFlight=0) the spinner count dropped to 0 and Customers/Geography/New Hierarchy/Products/Time rendered. The fetch did NOT go through window.fetch alone in the un-delayed pass and produced no /dataExplorer hits, which is why a naive fetch-only watcher caught zero events.
## On 26.07, right-clicking a Data Explorer element node DOES open a 2-item element context menu (Add to Report Filter / Report Filter Prompt) under a real Playwright right-click; the menu item adds the single element to the Report Filter.

```text
playwright-cli click '<.ant-tree-node-content-wrapper of element>' right  // menu: .ant-dropdown-menu-item:has-text('Add to Report Filter') ; .ant-dropdown-menu-item:has-text('Report Filter Prompt')
```

Evidence: Report Editor (template-test normal Tutorial report, project B7CA92F04B9FAE8D941C3E9B7E0CD754) in ALL OBJECTS TREE mode, drilled Schema Objects>Hierarchies>Data Explorer>Customers>Customer attribute with its elements expanded at indent 5. A REAL Playwright right-click (playwright-cli click <wrapper> right) on a single element node's .ant-tree-node-content-wrapper (Don:958:Abelyan) DID open a working element context menu rendered as .ant-dropdown-menu / .mstr-context-menu / [role=menu] with exactly two .ant-dropdown-menu-item items: 'Add to Report Filter' and 'Report Filter Prompt'. Clicking 'Add to Report Filter' committed the predicate: switching to FILTER tab > Report Filter showed a 'Customer' qualification group with chip 'Don:958:Abelyan x' (.report-filter-container textContent 'Report Filters CustomerDon:958:Abelyan').
## Report Filter valid-drop-target highlight = .filter-qualification-container gains 'droppable' class mid-drag, rendering a 1px solid blue (rgb(52,146,237)) border + 10%-alpha blue fill; absent at baseline/dragenter, applied on dragover, removed on dragleave/drop.

```text
document.querySelector('.report-filter-container .filter-qualification-container.droppable') // present ONLY while a draggable element hovers; computed border '1px solid rgb(52, 146, 237)', backgroundColor 'rgba(52, 146, 237, 0.1)'
```

Evidence: Report Editor FILTER tab, Customer element 'Keith:9:Adler' dragged via real mousedown/mousemove (no release) over .report-filter-container. Installed dragenter/dragover listeners + sampled computed style mid-drag. At baseline AND dragenter the inner .filter-qualification-container had NO 'droppable' class; on the first dragover it gained 'filter-qualification-container droppable' and the container rendered border:1px solid rgb(52,146,237) + backgroundColor:rgba(52,146,237,0.1) (MicroStrategy accent-blue tint). Releasing outside the zone cleared the droppable class and committed no filter card.
## Single-click on a folder-like Data-Explorer node browses into it and never commits a product selection; the ant-tree-treenode-selected class is only antd's active-row highlight (no checkbox/multi-select, REPORT OBJECTS unchanged).

```text
node.querySelector('.ant-tree-node-content-wrapper').click(); // verify: switcher _close->_open, totalNodes grows, REPORT OBJECTS .object-item-container list unchanged; selected highlight != report selection
```

Evidence: Report Editor ALL OBJECTS tree mode (template-test normal Tutorial report). Single left-click on a folder-like node's .ant-tree-node-content-wrapper (folder 'Public Objects' and hierarchy 'Customers' under Data Explorer) BROWSES INTO the node: tree node count grows (100->154 for Public Objects, 34->48 for Customers), the node's .ant-tree-switcher flips _close->_open, children render inline, source dropdown + bottom breadcrumb update to the entered folder. The clicked node gains antd's .ant-tree-treenode-selected active-row highlight (global selected count stays 1, moving to the clicked node), BUT this is NOT a product 'selection': the tree has 0 .ant-tree-checkbox, is not a multi-select tree (class 'ant-tree ant-tree-icon-hide mstr-folder-tree-inline'), and the top-left REPORT OBJECTS panel stays unchanged (Category/Copy of Category/Customer City) -- nothing is added to the report's object set or query.
## Data Explorer element multi-select + context-menu 'Add to Report Filter' commits ALL selected elements together; achieved via plain-click anchor then held-Shift second click (NOT click --modifiers, NOT Control).

```text
playwright-cli click '<elemA .ant-tree-node-content-wrapper>'   # plain click = anchor, single selection
playwright-cli keydown Shift
playwright-cli click '<elemB .ant-tree-node-content-wrapper>'    # shift-extend -> 2x .ant-tree-treenode-selected
playwright-cli keyup Shift
playwright-cli click '<elemB wrapper>' right                     # menu: 'Add to Report Filter' commits BOTH selected elements
```

Evidence: Report Editor ALL OBJECTS tree mode (template-test Tutorial report, project B7CA92F04B9FAE8D941C3E9B7E0CD754). Drilled Data Explorer>Customers>Customer Region elements (Northeast..Southwest). Sequence: plain playwright-cli click on Northeast's .ant-tree-node-content-wrapper (sets anchor, becomes the lone .ant-tree-treenode-selected) -> playwright-cli keydown Shift -> playwright-cli click on Central's wrapper (shift-extend) -> playwright-cli keyup Shift. Result: TWO .ant-tree-treenode-selected rows (Northeast + Central) confirmed via querySelectorAll. A real Playwright right-click on the still-selected Central opened the 2-item element menu (Add to Report Filter / Report Filter Prompt) with BOTH rows still selected; clicking Add to Report Filter committed a SINGLE Customer Region qualification card carrying BOTH chips (Northeast, Central). report-filter-container textContent became 'Customer RegionNortheastCentral'.
## Held-Meta around a real click ADDITIVELY toggles a single Data Explorer element into an existing multi-selection without disturbing the others (Ctrl/Meta-click contract works via held Meta, not click --modifiers).

```text
playwright-cli keydown Meta; playwright-cli click '.ant-tree-treenode:has-text("Southeast") .ant-tree-node-content-wrapper'; playwright-cli keyup Meta  // -> +1 .ant-tree-treenode-selected, prior selection preserved
```

Evidence: Report Editor ALL OBJECTS tree mode, Data Explorer>Customers>Customer Country>USA>Customer Region with Northeast+Central pre-selected (2x .ant-tree-treenode-selected). Held Meta (playwright-cli keydown Meta) then a real playwright-cli click on the Southeast .ant-tree-node-content-wrapper, then keyup Meta. Result: 3x .ant-tree-treenode-selected (Northeast, Southeast, Central); Mid-Atlantic/Southwest stayed unselected; the original two were unaffected (additive toggle, not replace).
## Adding a single element to the Report Filter from a Data Explorer tree node via right-click 'Add to Report Filter' commits cleanly with NO empty-predicate / locked-attribute error, even when it merges into a pre-existing same-attribute qualification card.

```text
playwright-cli click '.ant-tree-treenode:has-text("Southeast") .ant-tree-node-content-wrapper' right ; playwright-cli click '.ant-dropdown-menu-item:has-text("Add to Report Filter")'  // then assert: !document.querySelector('[role=alertdialog],[id^=mojoAlert]') && document.querySelector('.report-filter-container').textContent.includes('Southeast')
```

Evidence: Report Editor (template-test normal Tutorial report, project B7CA92F04B9FAE8D941C3E9B7E0CD754), ALL OBJECTS tree mode. Drilled Data Explorer>Customers>Customer Region, expanded its element children via .ant-tree-switcher (tree 48->59 nodes; elements Northeast..Canada). Right-clicked the Southeast element .ant-tree-node-content-wrapper -> 13-item element context menu including 'Add to Report Filter'. Clicked it. Verified post-action: report-filter-container textContent became 'Report Filters Customer RegionNortheastSoutheastand Customer CountryUSA' (Southeast merged into the existing Customer Region card as a 2nd chip). DOM scan for [role=alertdialog]/[id^=mojoAlert]/.ant-message-error returned 0; regex /empty predicate|empty qualification|cannot retrieve elements|invalid qualification/i over document.body.innerText = false.
## Data Explorer element-fetch failure surfaces as an inline 'Failed to load.' tree node (no dialog, no spinner-left-hanging, no Retry button); dismissal = collapse the attribute switcher, and the tree stays interactive/recoverable.

```text
playwright-cli route '**/api/hierarchies/**/dataExplorer' --status 500 ; expand attr switcher -> child node textContent === 'Failed to load.' (NO [role=alertdialog]/.ant-modal/[id^=mojoAlert]); collapse .ant-tree-switcher_open to dismiss; unroute + expand sibling attr recovers
```

Evidence: Report Editor ALL OBJECTS Data Explorer tree (template-test Tutorial report, project B7CA92F04B9FAE8D941C3E9B7E0CD754). Armed playwright-cli route '**/api/hierarchies/**/dataExplorer' --status 500, then expanded the Customer attribute switcher. During the fetch a transient inline loading spinner (.anticon-loading on the treenode) appeared (captured at t~6.5s via a 50ms DOM sampler), then on the 500 the tree rendered an inline child node literally reading 'Failed to load.' (depth indent+1, class ant-tree-treenode ant-tree-treenode-leaf-last) under the attribute. NO modal/alertdialog ([role=alertdialog], .ant-modal, [id^=mojoAlert], .ant-notification, .ant-message all = 0), and NO inline Retry control (node text has no 'retry'). Collapsing the failed attribute's switcher (.ant-tree-switcher_open) removed the 'Failed to load.' node (failStillPresent=false, spin=0). After unroute, expanding a sibling attribute (Customer Age) fetched and rendered real element rows (19,20,21...) with fail=false, proving the tree returns fully interactive.
## Click the Data-Explorer element context-menu 'Add to Report Filter' via JS eval inside .mstr-context-menu.object-browser-ctx_menu, not a Playwright :has-text locator (which races the auto-closing menu).

```text
const menu=document.querySelector('.mstr-context-menu.object-browser-ctx_menu'); [...menu.querySelectorAll('.context-menu-item-wrapper,.item-title-wrapper')].find(e=>e.textContent.trim()==='Add to Report Filter').click();
```

Evidence: Report Editor ALL OBJECTS tree, right-clicked a Customer Birth Date date-time element node; the element context menu rendered as .ant-dropdown.object-browser-ctx_menu.mstr-context-menu and its 'Add to Report Filter' item is a .context-menu-item-wrapper.list-item containing a .item-title-wrapper. A Playwright `click '.context-menu-item-wrapper:has-text("Add to Report Filter")'` repeatedly TIMED OUT (menu self-closes during the locator self-wait). A JS eval click — querySelector('.mstr-context-menu.object-browser-ctx_menu') then [...menu.querySelectorAll('.context-menu-item-wrapper,.item-title-wrapper')].find(e=>e.textContent.trim()==='Add to Report Filter').click() — fired reliably and committed the predicate.
## Localized (FR) object-browser attribute labels round-trip correctly into the Report Filter qualification card; element values (France) are data and stay in source form.

```text
document.querySelector('.report-filter-container').textContent.endsWith('Pays ou reside le client'+'France')  // localized attr label preserved
```

Evidence: Signed in under French (France) locale (htmlLang=fr, title 'Bibliotheque'). In the Report Editor ALL OBJECTS Data Explorer the Customers hierarchy and its attributes rendered with localized labels (Clients / Pays ou reside le client / Region du client / Ville du client). Added the 'France' element of 'Pays ou reside le client' (Customer Country) to the Report Filter. The committed qualification card kept the LOCALIZED attribute label exactly: aria-label 'Attribut, Pays ou reside le client.' with element chip 'France', filter heading 'Filtres de rapport', and NO empty-predicate/alert dialog. The localized object-browser label round-tripped intact into the filter.
## On the Library folder deep-link route /app/<projectId>/folder/<folderId>, the folder breadcrumb (ol.mstrd-folderPath) renders BEFORE the .mstrd-MessageBox error dialog mounts. A probe that exits as soon as a breadcrumb is present therefore reports a MALFORMED deep link as a successful folder load. Gate on the MessageBox first and grant a grace window of ~5 extra polls after the breadcrumb appears before declaring success. Also note the error dialog's detail line is COLLAPSED behind a 'Show details' toggle that is NOT a <button> element - a `.mstrd-MessageBox button` selector silently matches nothing, and every malformation then looks identical.

```text
// Probe a Library folder deep link. MessageBox check MUST come first;
// the breadcrumb renders early and races the error dialog.
() => {
  const mb = document.querySelector('.mstrd-MessageBox');
  const bc = document.querySelector('ol.mstrd-folderPath');
  return { mb: mb ? mb.innerText : null, bc: bc ? bc.innerText.replace(/\n/g, ' ') : null };
}
// On a malformed link a bare-breadcrumb exit fires at ~4s with
// bc='MicroStrategy Tutorial' and mb=null, i.e. a false PASS;
// the MessageBox only mounts at ~10s.

// Expand the collapsed detail line - 'button' alone does NOT match the toggle:
() => {
  const b = [...document.querySelectorAll('.mstrd-MessageBox button, .mstrd-MessageBox [role=button], .mstrd-MessageBox a')]
    .filter(e => /details/i.test(e.innerText || ''));
  if (b.length) b[0].click();
  return b.length;
}
```

Evidence: an earlier run Stage 5, unit URL_InvalidParams, Library 26.07 on tec-l-1265449. Control /folder/EDBA2B16A841C59EBD9531B9F94F6DDF rendered ol.mstrd-folderPath='MicroStrategy Tutorial > Shared Reports > 0_Lizhu' at ~8s with mb=null. Malformed /folder/DEADBEEF ALSO rendered ol.mstrd-folderPath='MicroStrategy Tutorial' (the default landing crumb) before .mstrd-MessageBox='Invalid URL...' appeared at ~10s - so a breadcrumb-first probe returns a false PASS on the malformed URL. Separately, a `.mstrd-MessageBox button` filter on /details/i returned zero nodes and left the detail collapsed for candidates C2 and C3; re-running with the `button, [role=button], a` union clicked it successfully and revealed the differentiating text.
## Navigation contract — single-click, no expand chevron

Hierarchy browse is a single-click drill, not a tree-expand. Each click replaces the panel contents with the next level:

```
hierarchy   →  attribute list
attribute   →  element list
element     →  child attribute list
child attr  →  child element list   (continues until a stop condition)
```

There is no `+` / `▸` chevron — clicking the row IS the drill. Don't look for an expand toggle.

## Reach the Data Explorer panel

Once ALL OBJECTS is at the **MicroStrategy Tutorial** root, the Data Explorer panel shortcut tile is reachable directly:

```bash
playwright-cli click "[data-feature-id='dataExplorer-shortcut']"   # or via snapshot ref
```

> **Gotcha:** the ant-select-tree route to choose a folder needs real-mouse coordinates (see [`../../interaction-skills/dropdowns.md`](../../interaction-skills/dropdowns.md) § ant-select-tree). The shortcut tile bypasses that requirement once the schema is at Tutorial root.

## Search input — every browse level

The search input above the panel rows has a **constant** `aria-label` and a **dynamic** placeholder (`Search <CurrentFolder>…`). Match by aria-label, not placeholder.

```javascript
document.querySelector('input[type="search"][aria-label="Type text and hit enter to search."]');
document.querySelector('button[aria-label="Clear search field"]');   // the X
```

Search filters the current level locally. Press Enter to commit; the panel re-renders in place.

## Attribute rows in the panel

Each attribute is a button-like generic:

```javascript
document.querySelectorAll('div[role="button"][tabindex="-1"].icon-objects-attribute');
// row.getAttribute('aria-disabled') === 'false'  on the Tutorial schema (no locked-attribute state)
```

The Tutorial schema does NOT expose a locked-attribute state on these rows — `aria-disabled` is uniformly `false`. To test locked / limit display, use a Workstation-authored fixture; see [`../webstation/attribute-editor.md`](../webstation/attribute-editor.md).

## Filter tab on the report editor

The Filter tab on the Report Editor (which exposes the Report Filter drop zone) is reachable by JS click on the icon:

```javascript
document.querySelector('.ant-tabs-tab-btn .tab-icon.filter-icon').click();
```

The drop target inside the panel:

```javascript
document.querySelector('.report-filter-container');   // accepts hierarchy-element drags
```

## Resume Data Retrieval

When the editor is paused (auto-prompt-on-create, deferred data state, etc.), the Resume button surfaces inside a `.btn-wrapper`. Locate the inner icon and walk up to the clickable wrapper — `:has()` is not safe to rely on for `document.querySelector` across all Chromium builds:

```javascript
const icon = document.querySelector('.single-icon-library-resume');
const btn = icon && icon.closest('.btn-wrapper');
if (!btn) throw new Error('Resume button not present — confirm the editor is in a paused state');
btn.click();
```

## Clearing a filter row — chip X is insufficient

A qualification card on the Report Filter has a visible `X` chip. **Clicking the chip does NOT fully clear the row.** The reliable clear is the card's right-click context menu → `Delete`. Dispatch `contextmenu` over the card's centre so the menu anchors over the row (many handlers position from event coordinates):

```javascript
const card = document.querySelector('.report-filter-container .qualification-card');
if (!card) throw new Error('No qualification card on the Report Filter — nothing to clear');
const r = card.getBoundingClientRect();
const cx = Math.round(r.left + r.width / 2);
const cy = Math.round(r.top + r.height / 2);
card.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: cx, clientY: cy }));
// then click the "Delete" item by visible text in the resulting context menu
```

Verify in a follow-up snapshot that the card is gone and the report query no longer carries the predicate.

## Network contract — POST /api/hierarchies/{GUID}/dataExplorer

Entry to a hierarchy issues `GET /api/.../attributes?includeBrowsingInfo=true`; per-level element fetches are `POST /MicroStrategyLibrary/api/hierarchies/{HIERARCHY_GUID}/dataExplorer`.

**Element-list responses are cached client-side.** Re-clicking the same attribute does NOT re-fetch — to force a fresh request, navigate up to the parent level and re-enter the attribute.

For failure-injection (forcing the panel into an error state to exercise the silent-failure path), see [`../../interaction-skills/network-injection.md`](../../interaction-skills/network-injection.md). API mocking is the permitted exception under the [SKILL.md](../../SKILL.md) non-negotiables — get explicit user confirmation before enabling it.

## Evidence

BCIN-7624 (2026-05-12 to 2026-05-14): scenarios 1, 4–8, 16, 21, 27, 36–38, 41, 48, 56, 64, 66, 73, 77–79, 83, 88, 92–94, 98–99, 111 confirmed the navigation contract; scenarios 84/86/87 confirmed the dataExplorer URL + caching contract via `Response.prototype.json` monkey-patch.
