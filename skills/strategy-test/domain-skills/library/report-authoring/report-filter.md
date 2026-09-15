**Purpose:** The **Report Filter / View Filter** predicate model — the Based-On picker, the qualification element grid and its failure surface, predicate merging, and the Intelligent-Cube filter model.
**Related:** [../README.md](../README.md), [./README.md](./README.md), [./data-explorer.md](./data-explorer.md), [../filter-panel.md](../filter-panel.md), [../hierarchy-browse.md](../hierarchy-browse.md)

## Report Filter 'Based On' rc_select: options are zero-width until ArrowDown; select via mousemove/mousedown/mouseup on rect, never Enter; add-control is .icon-pnl_add-new

```text
playwright-cli click '.ant-select.mstr-searchable-pulldown-select'; playwright-cli press ArrowDown; mousemove X Y; mousedown; mouseup
```

Evidence: In the report Filter Data dialog, after clicking the add-control header .icon-pnl_add-new (NOT .new-qualification-button which is display:none), the 'Based On' combo is .ant-select.mstr-searchable-pulldown-select. Its options render zero-width (getBoundingClientRect 0x0) until the panel is keyboard-activated. Recipe that worked: click the combo, press 'ArrowDown' (capitalized key name; 'arrowdown' errors as Unknown key), re-read the option rect (now 729,130 324x26), then mousemove+mousedown+mouseup on its center. Never press Enter (closes panel). Selection .ant-select-selection-item then read 'Customer'.

## An Intelligent Cube report's filter model is 'Cube Filter' + 'View Filter' (NO Report Filter). The normal-report 'add element to Report Filter' maps to View Filter 'Based On'<attr> -> Elements ag-grid -> tick -> Done; the committed chip lands in View Filter > Filter Data.

```text
FILTER tab index1 (funnel); sub-tabs .mstrd-MenuItem 'Cube Filter'/'View Filter'; add=.new-qualification-button; center combo=input[aria-label*='Based On'].closest('.ant-select'); element grid=.ag-center-cols-container .ag-row + .ag-selection-checkbox; commit=button text 'Done'; chip in .filter-qualification-container
```

Evidence: On cubeReport, the FILTER funnel tab (2nd .ant-tabs-tab, the one with a funnel iconChild) exposes TWO sub-tabs: 'Cube Filter' and 'View Filter' (mstrd-MenuItem 'Cube Filter' / 'View Filter'). There is NO 'Report Filter' section anywhere (hasReportFilter=false). Added an element predicate via View Filter: View Filter sub-tab -> '+' (.new-qualification-button) -> the center 'Based On' combo (input[aria-label*='Based On'] -> .ant-select, tag it then click) -> ArrowDown -> mousemove/mousedown/mouseup on the on-screen option (e.g. 'Address 1' at x=725). Qualify On auto = 'Elements', an ag-grid with 27 real element rows rendered (rowId='h<elementName>', .ag-selection-checkbox per row). Ticked the first row's .ag-selection-checkbox (aria-selected->true, Done enabled), clicked Done -> chip 'Address 1 / 1 Ralph Hamlin Lane x' landed in Filter Data under the View Filter tab.

## Adding a second element on an attribute that already has a Report Filter predicate MERGES into the existing single predicate (element count grows) rather than creating a duplicate same-attribute card.

```text
verify merge: const rf=document.querySelector('.report-filter-container'); rf.querySelectorAll('.mstrd-Capsules').length /* stays 1 per attribute */; overflow badge .mstrd-Capsule-more text '+N' tracks (visibleCapsules + N) total elements
```

Evidence: On template-test report (relational, Data Retrieval Paused) the Report Filter already held a Customer predicate of 3 elements (capsule 'Felip:2932:Abstender +2'). Expanded Data Explorer Customer attribute, right-clicked a NEW element 'Erwin:4326:Abutouk' (not among the 3) -> 'Add to Report Filter'. The .report-filter-container .mstrd-Capsules group count stayed EXACTLY 1 and the capsule overflow badge incremented '+2'->'+3' (3->4 elements). No second 'Customer' qualification card was created; the source tree node gained ant-tree-node-selected.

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
## Report Filter qualification element grid for a large attribute paginates via a Prev/Next PAGED control (1000 elements/page, offset-based), NOT infinite fetch-on-scroll append

```text
button.grid-pagination-btn[aria-label='Next page'] ; .grid-pagination-info (page num) ; footer 'N-M elements' ; GET /api/attributes/<id>/elements?offset=<1001|2001>&limit=1000&includeFormValues=true
```

Evidence: Report editor FILTER tab > Report Filter > '+' qualification > Based On=Customer (Schema Objects, ~10000 elements), Qualify On=Elements. First render fired GET /api/attributes/<id>/elements?instanceId=<id>&limit=1000&includeFormValues=true (200) loading exactly 1000 rows (ag-grid scrollHeight 30000px, row-index 0-999). Scrolling the ag-body-viewport to the very bottom (scrollTop 29445=max, row-index 999 visible) fired NO further /elements request and appended NO rows. The next batch loads ONLY by clicking the footer 'Next page' button (button.grid-pagination-btn aria-label='Next page'); footer reads '1-1000 elements' / '1001-2000 elements' with a .grid-pagination-info page number and Prev/Next arrows. Page 2 fired ?offset=1001&limit=1000, page 3 fired ?offset=2001&limit=1000; each REPLACED grid content (model stayed 1000 rows, first row changed Alen Aaby->Lelia Cohen->Sheri Farley, no duplicates).
## On an empty Library report FILTER > Report Filter section (zero .qualification-card / .mstrd-Capsules), the Report Filters header still shows a visible plus and kebab. Plus is .new-qualification-button (aria-label=Add, display:flex, 18x18) wrapping .single-icon-common-add-outline. Kebab is .ant-dropdown-trigger.clear-all-context-menu-button (visible, ~4x12). report-filter.md currently says the add-control is .icon-pnl_add-new and that .new-qualification-button is display:none — that applies after opening a qualification panel, not to the empty header itself. Empty-header hide-on-empty oracles must assert cardCount===0 AND both header buttons remain vis=true.

```text
const vis=el=>{const r=el.getBoundingClientRect(); const s=getComputedStyle(el); return r.width>0&&r.height>0&&s.visibility!=='hidden'&&s.display!=='none';};
const h=[...document.querySelectorAll('.qualification-panel-header')].find(e=>/Report Filters/i.test(e.innerText||''));
const plus=h.querySelector('.new-qualification-button');
const kebab=h.querySelector('.clear-all-context-menu-button');
const cards=[...document.querySelectorAll('.report-filter-container .qualification-card')].filter(vis);
// empty oracle: cards.length===0 && vis(plus) && vis(kebab)
// open FILTER without TDZ-crash: document.querySelector('.ant-tabs-tab-btn .tab-icon.filter-icon').click();
```

Evidence: an earlier run object unit RPT_EmptyFilter_001 on tec-l-1183620 Library 26.x report editor; screenshots 010-report-filter-empty.png 017-live-empty-filter-header.png
## Report Filter '+' Based On search results are .object-search-pulldown-object-tooltip rows inside .ant-select-dropdown.predicate-empty-qualification-obj-selector (x~814), not .object-item-container. A visible .object-item-container named Category at x=17 is the REPORT OBJECTS chip / ALL OBJECTS grid, so tagging that class from the Based On search falsely binds the left panel. Path text is concatenated without a space ('CategorySchema Objects > Attributes').

```text
const vis=el=>{const r=el.getBoundingClientRect(); return r.width>2&&r.height>2;};
const rows=[...document.querySelectorAll('.object-search-pulldown-object-tooltip')].filter(vis);
const cat=rows.find(e=>{
  const t=(e.textContent||'').replace(/\s+/g,' ').trim();
  return t.startsWith('Category') && t.includes('Schema Objects > Attributes');
});
cat.setAttribute('data-qa-based-cat','1');
// then: playwright-cli click '[data-qa-based-cat="1"]'  — do NOT press Enter (closes panel)
```

Evidence: an earlier run object unit RPT_QualKinds_001 on tec-l-1183620 Library report editor; screenshots 013-based-on-category-search.png 014-based-on-after-probe.png
## Qualification Menu (button aria 'Qualification Menu: Hit Enter to open the menu.' on .filter-expression-predicate) offers Not / Create a Set / Edit / Delete / Save as a Filter. Create a Set wraps the card into predicate-type-predicate_relationship with aria 'Set Qualification, incomplete qualification' until the .ant-popover.predicate-relation-popover 'Set of' combo is filled. Set of is .ant-select.mstr-searchable-pulldown-select (aria 'Search dropdown.'); pick an attribute (Customer) via .object-search-pulldown-object-tooltip. Close the popover with .single-icon-common-dialogue-close-normal (NOT icon-authoring-close, which exits the editor). After close, aria becomes 'Set Qualification' (no incomplete) and the card reads 'Customer filtered by Region Central'. The inner Region element-list remains a nested Attribute Qualification child of the set, not a sibling top-level card.

```text
playwright-cli click '[aria-label*="Qualification Menu"]'  # scoped to the Region .filter-expression-predicate
playwright-cli click '.ant-dropdown:not(.ant-dropdown-hidden) .ant-dropdown-menu-item:has-text("Create a Set")'
# popover .ant-popover.predicate-relation-popover: fill Set of via input[aria-label="Search dropdown."] then click .object-search-pulldown-object-tooltip for Customer
playwright-cli click '.single-icon-common-dialogue-close-normal'
# oracle: .filter-expression-predicate[aria-label="Set Qualification"] text 'Customer filtered by Region Central'
```

Evidence: an earlier run object unit RPT_QualKinds_001 on tec-l-1183620; screenshots 018-region-qualification-menu.png 019-after-create-a-set.png 021-set-of-customer-selected.png 022-set-qual-committed.png
## Duplicated Tutorial Category clones have no element list: Qualify On Elements shows 'No elements found for attribute 'Object Owner'.' and Done stays disabled. Switch Qualify On to ID via [data-feature-id=choose-attribute-qualify-on] then mouse the ID option. Fill the RIGHT-panel popover input .right-panel-form input[placeholder="Enter a value"] (not the left-panel inline Enter a value on the existing card). After fill, Done enables. Filling the left inline input leaves Done aria-disabled=true and commits EMPTY cards.

```text
document.querySelector('[data-feature-id="choose-attribute-qualify-on"]').click();
# mouse the ID option rect
const inp = document.querySelector('.right-panel-form input[placeholder="Enter a value"]');
# playwright-cli fill that node, then click Done
```

Evidence: an earlier run object unit RPT_MultiQual_001; screenshots 010-qual-object-owner.png 011-id-value-filled.png 012-empty-quals.png 014-object-category-qual.png 015-three-quals.png
## Report Filter Based On options are .ant-select-item-option with aria-label like 'Attribute, Object Category.' Mouse the option rect; never press Enter. Querying .object-item-container (object-browser rows) returns OX=OY=0 and selects nothing, so a helper that uses that selector silently no-ops.

```text
playwright-cli click '.ant-select.mstr-searchable-pulldown-select'
# options: .ant-select-item-option[aria-label="Attribute, Object Owner."]
# mouse option center; never Enter
```

Evidence: an earlier run object unit RPT_MultiQual_001; Based On picker after ALL OBJECTS search for Object Owner
## Tutorial OOB has no attributes named Object Owner, Object Category, or Object Status. Quoted Based On search for those names returns empty (or a prompt 'element list mdx object category Prompt' in _Report MDX). Schema Objects/Attributes has Category (A7A1ADEB4440043521C8DE940A5137C7) and Status, but no Owner. The working fixture path is: Workstation schema-lock, POST /api/objects/<CategoryId>/copy?type=12 three times, rename the clones to Object Owner / Object Category / Object Status, then use those attributes as Report Filter Based On.

```text
# duplicate Category (type=12) then rename in #attributeEditor
# Object Owner 4840FC935D4794F5DAA431B69CC15BE7
# Object Category 2FAE064E744E15E56C30DD8981472D2F
# Object Status 206941C3A14617B3A207C0970FB0779A
# Source Category A7A1ADEB4440043521C8DE940A5137C7
```

Evidence: an earlier run object unit RPT_MultiQual_001 on tec-l-1183620 Tutorial; screenshots 004-based-on-object-owner-empty.png 010-qual-object-owner.png 016-three-quals-pre-save.png
## A standalone filter added via ALL OBJECTS 'Add to Report Filter' lands as a Shortcut-to-filter qualification, not an embedded predicate. Open FILTER via document.querySelector('.ant-tabs-tab-btn .tab-icon.filter-icon').click() (not unlabeled tab index). The committed node is .filter-expression-predicate.predicate-type-predicate_filter_qualification with aria-label exactly 'Shortcut to a Filter'. The visible name is span.mstr-hover-object[aria-label='Filter, <Name>.'] wrapping icon-objects-filter plus the filter name. .qualification-card / .mstrd-Capsules counts stay 0 — those selectors miss this qualification kind. InnerText of .report-filter-container is 'Report Filters <Name>' and does not contain the word Shortcut; the oracle is the predicate aria-label.

```text
document.querySelector('.ant-tabs-tab-btn .tab-icon.filter-icon').click();
const p=document.querySelector('.filter-expression-predicate');
// shortcut oracle: p.getAttribute('aria-label')==='Shortcut to a Filter'
// && p.querySelector('.mstr-hover-object').getAttribute('aria-label')==='Filter, FLT_NestedPrompt_Region.'
// && p.className.includes('predicate_filter_qualification')
```

Evidence: an earlier run object unit RPT_StandaloneFilter_001 on tec-l-1183620 Library 26.x report editor; screenshots 011-single-shortcut-filter.png 018-live-shortcut-filter.png
## Changing one button.op in a flat same-operator list auto-wraps the two operands of THAT operator into .filter-editor-field-expression[aria-label='A Nested Group of 2 Qualification'] and leaves leftover nests even after every remaining operator is flipped back to the original value. Example: A OR B OR C OR D, change the second OR to AND -> outer 'A Group of 3 Qualification' with nested 'B AND C'; then setting all ops to AND still keeps nested groups until button.groupings ungroup is clicked. Discriminate outer vs nested by aria-label 'A Group of N Qualification' vs 'A Nested Group of N Qualification' (role=group on .filter-editor-field-expression).

```text
const exprs=[...document.querySelectorAll('.filter-editor-field-expression')].map(e=>({aria:e.getAttribute('aria-label'), t:(e.innerText||'').replace(/\s+/g,' ').trim()}));
# nested tell: aria === 'A Nested Group of 2 Qualification'
# flatten leftover: click button.groupings whose inner span class includes single-icon-library-report-filter-ungroup
```

Evidence: an earlier run object unit RPT_NestedFilter_001 on tec-l-1183620; screenshots 035-after-report-shortcut.png 036-mixed-and-or.png 037-all-and.png
## Report Filter nested-group chrome is button.groupings (not a Qualification Menu item). Nested groups expose an ungroup control whose inner span class is single-icon-library-report-filter-ungroup (ids like #treepath_0_1_1). A flattened AND/OR list exposes a group control whose inner span class is single-icon-library-report-filter-group (ids like #treepath_1_0 on the first predicate). Clicking the first group icon wraps that predicate with the next sibling into .filter-editor-field-expression[aria-label='A Nested Group of 2 Qualification']. Clicking ungroup flattens leftover mixed-operator nests. Both buttons share class groupings and have empty aria-label; discriminate by the inner icon class, never by .groupings nth.

```text
const vis=el=>{const r=el.getBoundingClientRect();return r.width>2&&r.height>2;};
const gs=[...document.querySelectorAll('.groupings')].filter(vis).map(e=>({
  id:e.id,
  icon:[...e.querySelectorAll('span')].map(s=>s.className).join(' ').match(/single-icon-library-report-filter-[a-z-]+/)?.[0]
}));
# group first two: playwright-cli click '#treepath_1_0'  // icon ...-filter-group
# ungroup leftover nest: playwright-cli click the id whose icon is ...-filter-ungroup
# oracle: .filter-editor-field-expression aria-label 'A Nested Group of 2 Qualification'
```

Evidence: an earlier run object unit RPT_NestedFilter_001 on tec-l-1183620; screenshots 037-all-and.png 038-after-ungroup-inner.png 039-flattened-and.png 040-grouped-first-two.png
## To author an outer AND containing a nested OR of two qualifications plus sibling shortcuts: (1) add all qualifications so they join as one AND list (filter-editor-field-expression aria 'A Group of 4 Qualification'); leftover mixed-operator nests must be ungrouped first via button.groupings ungroup icon. (2) click the first predicate's group icon (button.groupings#treepath_1_0, inner single-icon-library-report-filter-group) to wrap the first two into 'A Nested Group of 2 Qualification'. (3) change only the nested group's button.op from AND to OR (aria 'or operator: Hit Enter to change.'). Outer operators stay AND. Oracle: outer aria 'A Group of 3 Qualification' text 'Category Books OR Customer filtered by Region Central AND FLT_NestedPrompt_Region AND RPT_ReportShortcutSrc_001'; nested aria 'A Nested Group of 2 Qualification' text 'Category Books OR Customer filtered by Region Central'. Changing a middle AND/OR in a flat list auto-nests the two operands of the changed operator (wrong pair) instead of grouping the first two.

```text
# after a flat AND list of 4:
playwright-cli click '#treepath_1_0'   # group icon on first predicate
# then change nested op only:
const vis=el=>{const r=el.getBoundingClientRect();return r.width>2&&r.height>2;};
const ops=[...document.querySelectorAll('button.op')].filter(vis);
ops[0].setAttribute('data-qa-op','0');
# click [data-qa-op=0] then visible .ant-dropdown-menu-item text OR
# oracle nested: document.querySelectorAll('.filter-editor-field-expression')[1].getAttribute('aria-label')==='A Nested Group of 2 Qualification'
```

Evidence: an earlier run object unit RPT_NestedFilter_001 on tec-l-1183620; screenshots 039-flattened-and.png 040-grouped-first-two.png 041-nested-or-in-and.png 048-live-reopen-filter-tree.png
## Attribute form qualifications use [data-feature-id=choose-attribute-qualify-on] options Elements/ID/DESC (Call Center also Hyperlink). After picking DESC the right panel is .right-panel-form with Value vs Custom radios. Fill .right-panel-form input[placeholder='Enter a value'] (not the left inline twin) then Done — Call Center@DESC Equals Boston. Custom focuses textarea.inputarea monaco; type an expression, click Validate until 'Valid Expression', then Done. A Country Custom '"USA"' validates then persists as DESC Equals USA (quotes stripped; still predicate-type-predicate_form_qualification). Metric qualifications have no compare-to-metric object picker (Function is only Metric Value/Rank/Percentage; Advanced adds 'Consider (and merge) other qualification'). Embedded metric is Custom '[Cost]' with Operator Greater than: card text 'Revenue Greater than Cost'. Same path Cost Greater than '[Profit]' yields 'Cost Greater than Profit'. Fill the right-panel Custom/Value, not the left inline input, or Done stays disabled / commits empty.

```text
document.querySelector('[data-feature-id="choose-attribute-qualify-on"]').click();
# mouse DESC/ID option rect; never Enter
playwright-cli fill '.right-panel-form input[placeholder="Enter a value"]' 'Boston'
# Custom expression / embedded metric:
# click .right-panel-form .ant-radio-wrapper text Custom; focus textarea.inputarea; type '[Cost]'; click Validate; wait 'Valid Expression'; click Done
# oracle: .filter-expression-predicate.predicate-type-predicate_metric_qualification text 'Revenue Greater than Cost'
```

Evidence: an earlier run object unit RPT_MixedPred_001; screenshots 011-call-center-desc-form.png 013-country-custom-editor.png 015-metric-qual-panel.png 017-three-quals.png 033-live-mixed-compound-tree.png
## A Report Filter qualification popover (.ant-popover.qualification-panel-popover) authors an embedded prompt via .mstr-embedded-prompt-creation-button (green icon-objects-prompt), not ALL OBJECTS 'Report Filter Prompt'. On Brand Qualify On=Elements the button sits beside In list/Not in list and opens .ant-modal.embeded-prompt-modal titled New Prompt (Elements of an attribute Brand / All Elements). On a metric qualification the same button sits beside Value and opens New Prompt for 'A value Numeric type'. Done in the modal embeds the prompt; the Brand card becomes aria-label='Prompt Qualification' text 'Elements of Brand(Attribute elements)'; the metric card becomes 'Profit Equals Value (Number)'. List/search AG-grid right-click on Attribute, Brand. has Add to Report Filter but no Report Filter Prompt item.

```text
const pop=document.querySelector('.ant-popover.qualification-panel-popover');
const btn=pop.querySelector('.mstr-embedded-prompt-creation-button');
btn.setAttribute('data-qa-embed-prompt','1');
# playwright-cli click '[data-qa-embed-prompt="1"]'
# modal: .ant-modal.embeded-prompt-modal ; commit the modal Done, then the popover Done
# Brand oracle: .filter-expression-predicate[aria-label="Prompt Qualification"] text 'Elements of Brand(Attribute elements)'
# metric=value oracle: aria-label='Metric Qualification' text 'Profit Equals Value (Number)'
```

Evidence: an earlier run object unit RPT_MixedPred_001 on tec-l-1183620 Library report editor; screenshots 019-brand-elements-panel.png 020-new-prompt-modal.png 022-value-prompt-modal.png 033-live-mixed-compound-tree.png
## Report Filter logical operators are button-like .filter-predicate-logical-operator wrapping .ant-dropdown-trigger.op. playwright-cli click on the trigger toggles the menu closed before the next bash call can see .op-dropdown-item (items=[]). Real-pointer mousemove to the AND text (~x=500, the trigger's left side — the outer operator rect centre is dead padding) then mousedown/mouseup opens .ant-dropdown.mstr-dropdown.op-dropdown with .ant-dropdown-menu-item texts 'and' and 'or' (lowercase). Click the visible OR item immediately. Operators persist as uppercase AND/OR on .ant-dropdown-trigger.op. A mixed tree of 8 predicates survived Save As and a fresh /edit reopen as AND OR AND AND OR AND AND.

```text
# do NOT playwright-cli click '.ant-dropdown-trigger.op' then probe in a later call
playwright-cli mousemove 500 <op-cy>; sleep 1; playwright-cli mousedown; sleep 1; playwright-cli mouseup; sleep 2
const or=[...document.querySelectorAll('.ant-dropdown-menu-item')].find(e=>e.getBoundingClientRect().width>2 && (e.textContent||'').trim().toLowerCase()==='or');
or.setAttribute('data-qa-or','1');
# playwright-cli click '[data-qa-or="1"]'
# oracle: [...document.querySelectorAll('.ant-dropdown-trigger.op')].map(e=>e.innerText.trim())
```

Evidence: an earlier run object unit RPT_MixedPred_001; screenshots 023-eight-kinds-all-and.png 024-mixed-and-or.png 025-compound-tree-pre-save.png 033-live-mixed-compound-tree.png
## A Numeric / Value prompt (ALL OBJECTS Type='Numeric prompt', e.g. PMT_ValuePromptNumber) does NOT open an ag-menu on right-click (opts=[] even with immediate run-code probe) and cannot be selected in Report Filter '+' Based On search ('No objects matching the search term.'). Binding it as a saved Report Filter qualification is: FILTER > Report Filter '+' > Based On Metric Revenue > drag the Prompt row onto .right-panel-form input[placeholder='Enter a value'] (not the left inline card). The value slot becomes span.mstr-hover-object.mstr-prompt[aria-label='Prompt, PMT_ValuePromptNumber.']. Click button.qualification-save-btn Done. The committed card is aria-label='Metric Qualification' class predicate-type-predicate_metric_qualification text 'Revenue Equals PMT_ValuePromptNumber'. The green prompt icon beside Value is button.mstr-embedded-prompt-creation-button[data-feature-id=mstr-embedded-prompt-creation-button]; that opens .ant-modal.embeded-prompt-modal 'New Prompt' to CREATE an embedded Value (Number) prompt (left-pane search input is ant-input-disabled) and does NOT pick an existing saved prompt.

```text
document.querySelector('.ant-tabs-tab-btn .tab-icon.filter-icon').click();
// '+' then Based On Metric, Revenue. then:
playwright-cli drag '.objectBrowserContainer .object-item-container[aria-label="Prompt, PMT_ValuePromptNumber."]' '.right-panel-form input[placeholder="Enter a value"]'
playwright-cli click 'button.qualification-save-btn'
// oracle: .filter-expression-predicate[aria-label="Metric Qualification"] .mstr-hover-object.mstr-prompt[aria-label="Prompt, PMT_ValuePromptNumber."]
// NOT: click [data-feature-id=mstr-embedded-prompt-creation-button] (creates embedded Value (Number))
```

Evidence: an earlier run object unit RPT_PromptFilter_001 on tec-l-1183620 Library 26.x report editor; screenshots 015-metric-qual-based-on-revenue.png 016-prompt-picker.png 017-after-drag-value-prompt.png 023-live-reopen-six-prompts.png. Inventory control RPT_ValuePromptNumber shows Metric Qualification 'Revenue Greater than or equal to Value (Number)'.
## Add to Report Filter on an Object Prompt (PMT_Object_001) commits aria-label 'Shortcut to a Prompt' but class predicate-type-predicate_filter_qualification (NOT predicate_prompt_qualification used by qualification-style prompts). Visible text is the prompt name only — no '(a qualification)' suffix. Immediately after add, the card can show aria-label 'Shortcut to a Prompt, incomplete qualification' plus class invalid; a click on the predicate (or leaving and re-reading) clears invalid. A live reopen still shows predicate_filter_qualification with hover 'Prompt, PMT_Object_001.' and no invalid class. Do not treat the missing '(a qualification)' suffix or the filter_qualification class as a failed bind.

```text
const p=[...document.querySelectorAll('.filter-expression-predicate')].find(e=>/PMT_Object_001/.test(e.innerText||''));
// object-prompt oracle:
// p.getAttribute('aria-label')==='Shortcut to a Prompt'
// && p.className.includes('predicate_filter_qualification')
// && p.querySelector('.mstr-hover-object').getAttribute('aria-label')==='Prompt, PMT_Object_001.'
// && !p.classList.contains('invalid')
```

Evidence: an earlier run object unit RPT_PromptFilter_001 on tec-l-1183620; screenshots 011-three-prompts-object-incomplete.png 013-object-prompt-editor.png 023-live-reopen-six-prompts.png
## Duplicate-name Save as a Filter warns via .mstr-rc-dialog.report-error-popup (Application Error), not Confirm Overwrite Yes/No.

```text
const dlg=[...document.querySelectorAll('.ReactModal__Content.mstr-rc-dialog.report-error-popup')].find(e=>e.offsetHeight>0);
// title Application Error; body 'A filter with this name already exists in this folder. Please choose a different name or save it to another folder.'
// dismiss: dlg.querySelector('button.ant-btn.ant-btn-primary') text OK
// NOT Confirm Overwrite Yes/No; NOT .mstrd-MessageBox
```

Evidence: RPT_MultiQual_001 /edit Save as a Filter Object Category named Dup Filter 001 into FLD_DupName_001. After .okButton, a React modal (not Confirm Overwrite, not mstrd-MessageBox) titled Application Error: A filter with this name already exists in this folder. Please choose a different name or save it to another folder. Screenshots 013-after-save-click.png 014-warning-show-details.png.
## Empty-template filter-authoring reports fail consumption execute; open /edit (Data Retrieval Paused) instead of the search-result view URL.

```text
playwright-cli tab-new 'https://<host>/MicroStrategyLibrary/app/<projId>/<reportId>/edit'
# wait for .ant-tabs-tab-btn .tab-icon.filter-icon and /Data Retrieval Paused/
# do NOT treat consumption SQLEngine empty-template as a missing fixture
```

Evidence: Committed-search open of RPT_MultiQual_001 consumption URL /K53--K46 showed Notification An unknown error has occurred. Show details: DSSSQLEngine converting Report: The template in report is empty, or the objects on template can not be resolved. Error Code= -2147212797. Footer 0 Rows, 0 Columns. Direct /edit loaded paused editor with three Report Filter quals. Screenshot 003-report-consumption.png 006-report-edit-open.png.
## A saved standalone filter opens in Library at /app/filter/<projectId>/<filterId> via the Browse Folders Open overlay; the editor tree is the CS-3 AND-join oracle.

```text
playwright-cli click 'a[data-feature-id="library-item-open"][aria-label="Open 3 Filters_DI"]'
# lands /MicroStrategyLibrary/app/filter/<projectId>/<filterId> title 3 Filters_DI
# oracle: [...document.querySelectorAll('.filter-expression-predicate')].map(e=>(e.innerText||'').replace(/\s+/g,' ').trim())
# => Object Owner ID Equals 1, Object Category ID Equals 1, Object Status ID Equals 1
# ops: [...document.querySelectorAll('button.op,.ant-dropdown-trigger.op')].map(e=>e.innerText.trim()) => ['AND','AND']
# group aria: A Group of 3 Qualification
```

Evidence: Clicking a[data-feature-id=library-item-open][aria-label='Open 3 Filters_DI'] from Browse Folders FLD_Dest_001 navigated this tab to /MicroStrategyLibrary/app/filter/B7CA92F04B9FAE8D941C3E9B7E0CD754/C8FBA2BB0AF44ED587F33AEDD077FE3A (title 3 Filters_DI). Filter editor showed .filter-expression-predicate Attribute Qualification cards Object Owner ID Equals 1, Object Category ID Equals 1, Object Status ID Equals 1; .filter-editor-field-expression aria A Group of 3 Qualification; button.op AND AND. GET /api/model/filters/C8FBA2BB0AF44ED587F33AEDD077FE3A?showExpressionAs=tree => 200.
## Report Filters header kebab is .clear-all-context-menu-button and offers Save All as a Filter as the whole-filter save, beside Remove All Filters.

```text
const h=[...document.querySelectorAll('.qualification-panel-header')].find(e=>/Report Filters/i.test(e.innerText||''));
const kebab=h.querySelector('.clear-all-context-menu-button');
kebab.setAttribute('data-qa-rf-kebab','1');
// playwright-cli click '[data-qa-rf-kebab="1"]'
// visible .ant-dropdown-menu-item texts: 'Remove All Filters', 'Save All as a Filter'
// then click '[data-qa-save-all="1"]' after tagging the Save All item
```

Evidence: RPT_MultiQual_001 /edit FILTER > Report Filters header kebab .clear-all-context-menu-button (4x12, hitOk). playwright-cli click opened ant-dropdown with items Remove All Filters and Save All as a Filter (not Save Filter As...). Figma whole-filter label is live on Library 26.10.
## Save All as a Filter uses the mstrmojo Save Filter dialog: Name New Filter, Save in Shared Filters, replace-shortcut checkbox default off, commit .okButton via reports/<id>/filter/saveAs.

```text
playwright-cli fill 'input.mstrmojo-SaveAsEditor-nameInput' '3 Filters_DI'
# Save in visible leaves: ['Save in','Shared Filters'] until the lower .mstrmojo-OBListItemText 'FLD_Dest_001' is scrolled and single-clicked
# replace: document.querySelector('.mstrmojo-SaveAsEditor input.mstrmojo-replaceFilter-checkbox').checked === false
# assert name AND saveIn then: playwright-cli click '.mstrmojo-SaveAsEditor .mstrmojo-Button.okButton'
# persist: POST .../api/model/reports/<reportId>/filter/saveAs?showExpressionAs=tree => 200
```

Evidence: Save All as a Filter opened .mstrmojo-SaveAsEditor (role=dialog count 0) titled Save Filter. Name input.mstrmojo-SaveAsEditor-nameInput prefilled New Filter. Visible Save in leaves were Save in / Shared Filters (Public Objects > Filters alias). Replace checkbox is input.mstrmojo-replaceFilter-checkbox label Replace Report Filter with a shortcut to this one. (unchecked by default). FLD_Dest_001 was already in the Shared Filters lower OBList; a single real-pointer click (not dblclick) set Save in to FLD_Dest_001. Commit .okButton posted POST /api/model/reports/<id>/filter/saveAs?showExpressionAs=tree => 200; dialog closed; in-report three-qual AND tree unchanged.
## Report Filter qualification overflow is button.predicate-context-menu (aria Qualification Menu); tag the Object Category card's button then playwright-cli click — it is not a kebab in the header.

```text
const pred=[...document.querySelectorAll('.filter-expression-predicate')].find(p=>/Object Category/.test(p.innerText||''));
pred.querySelector('button.predicate-context-menu').setAttribute('data-qa-cat-menu','1');
playwright-cli click '[data-qa-cat-menu="1"]'
```

Evidence: Object Category qualification overflow is BUTTON.ant-dropdown-trigger.mstr-dropdown-trigger.predicate-context-menu[aria-label='Qualification Menu: Hit Enter to open the menu.'] 12x12 at the card right edge. playwright-cli click on a data-qa tagged node opened the menu (did not require real-pointer). Scope the button to the .filter-expression-predicate whose innerText includes Object Category so Owner/Status menus are not clicked.
## RPT_MultiQual_001 consumption fails with empty-template SQLEngine error; dismissing OK leaves Library home. Enter authoring via the /edit URL instead of staying in consumption.

```text
# consumption of empty-template report: .mstrd-MessageBox 'One or more datasets failed to load'
# OK dismisses to /app — do not treat as logout
playwright-cli goto 'https://<host>/MicroStrategyLibrary/app/<projId>/<reportId>/edit'
# wait ALL OBJECTS .object-item-container[aria-label*=Shortcut]
```

Evidence: Opening RPT_MultiQual_001 via Global Search link landed consumption URL without /edit. MessageBox 'Server Error One or more datasets failed to load.' Details: Document Execution Failed; DSSSQLEngine converting Report : The template in report is empty, or the objects on template can not be resolved. Error Code= -2147212797. navbar-authoring-enter Edit was present. Clicking MessageBox OK navigated the report tab away to /MicroStrategyLibrary/app (lost consumption). Recovery: goto .../19428C7F7D4AD9C7738449A11C7E973A/edit which hydrated ALL OBJECTS Shortcut tiles and FILTER Report Filter with the three quals.
## Save as a Filter from a Report Filter qualification opens .mstrmojo-SaveAsEditor (not role=dialog), defaults Save in to Shared Filters (Public Objects > Filters), and persists via POST .../filter/saveAs?predicateId=.

```text
playwright-cli click '[data-qa-cat-menu="1"]'
# items: NOT, Create a Set, Edit, Delete, Save as a Filter
playwright-cli click '[data-qa-save-as-filter="1"]'
# dialog: .mstrmojo-SaveAsEditor; [role=dialog]===0; nameInput value 'New Filter'
# Save in visible leaves: ['Save in', 'Shared Filters']  (NBSP in Shared\u00a0Filters)
playwright-cli fill 'input.mstrmojo-SaveAsEditor-nameInput' 'Object Category Filter_DI'
# scrollIntoView FLD_Dest_001 then two mousedown/mouseup pairs; assert Save in==='FLD_Dest_001'; re-fill name; click .mstrmojo-SaveAsEditor .mstrmojo-Button.okButton
# POST /api/model/reports/<reportId>/filter/saveAs?showExpressionAs=tree&predicateId=<id> => 200
```

Evidence: RPT_MultiQual_001 FILTER Report Filter Object Category card. button.predicate-context-menu aria Qualification Menu opened ant-dropdown items NOT / Create a Set / Edit / Delete / Save as a Filter. Click Save as a Filter opened .mstrmojo-SaveAsEditor (role=dialog count 0) titled Save Filter. nameInput prefills New Filter. Visible Save in leaves Save in / Shared Filters (NBSP). Lower OBList already listed FLD_Dest_001 as a child of Shared Filters. fill name Object Category Filter_DI, scrollIntoView FLD_Dest_001, two mousedown/mouseup pairs set Save in to FLD_Dest_001. .okButton closed dialog. Network POST /api/model/reports/19428C7F7D4AD9C7738449A11C7E973A/filter/saveAs?showExpressionAs=tree&predicateId=780765BE0E5E4013BA97C864F5D2DD0C => 200. In-report three-qual AND tree unchanged.
## Save as a Filter Save in is session-sticky. On this lane it opened on Shared Filters, which is the Public Objects > Filters listing (ALO, ASU, an earlier run, FLD_Dest_001 as children), not the design default Public Filters folder itself and not FLD_Dest_001. Read visible .mstrmojo-OB-titleTable leaves before any commit; Cancel does not persist into the sticky folder.

```text
const vis=e=>{const r=e.getBoundingClientRect(); const s=getComputedStyle(e); return r.width>0&&r.height>0&&s.visibility!=='hidden'&&s.display!=='none';};
const d=document.querySelector('.mstrmojo-SaveAsEditor');
const tt=d.querySelector('.mstrmojo-OB-titleTable');
[...tt.querySelectorAll('*')].filter(e=>e.children.length===0&&(e.textContent||'').trim()&&vis(e)).map(e=>e.textContent.trim());
# observed: ['Save in','Shared Filters']
# do NOT treat that as FLD_Dest_001; retarget before .okButton. Cancel-by-leaf-text leaves no object.
```

Evidence: an earlier run scenario-02; screenshots 003-consumption-unknown-error.png 007-save-as-filter-dialog.png. Save as a Filter dialog Save in visible leaves were ['Save in','Shared Filters'] (NBSP in Shared Filters). Lower list children ALO/ASU/BCIN-912 match Public Objects > Filters tree children, not FLD_Dest_001. Cancel left no Cancel_SaveFilter_s02 in FLD_Dest_001 or the Filters grid.
## Save All as a Filter is the Report Filters header kebab item; the dialog is .mstrmojo-SaveAsEditor with .mstrmojo-replaceFilter-checkbox for the replace-shortcut option.

```text
const h=[...document.querySelectorAll('.qualification-panel-header')].find(e=>/Report Filters/i.test(e.innerText||''));
h.querySelector('.clear-all-context-menu-button').setAttribute('data-qa-rf-kebab','1');
# playwright-cli click '[data-qa-rf-kebab="1"]'
# menu: .ant-dropdown.clear-all-context-menu items Remove All Filters | Save All as a Filter
# dialog: input.mstrmojo-SaveAsEditor-nameInput (default New Filter)
# Save in default Shared Filters; checkbox .mstrmojo-replaceFilter-checkbox
playwright-cli click '.mstrmojo-replaceFilter-checkbox'
# then fill name, dblclick FLD_Dest_001, assert replace input.checked, .okButton
```

Evidence: On RPT_MultiQual_001_s07 FILTER Report Filters header kebab opened ant-dropdown.clear-all-context-menu with items Remove All Filters and Save All as a Filter. Clicking Save All as a Filter opened .mstrmojo-SaveAsEditor titled Save Filter, nameInput default New Filter, Save in Shared Filters, checkbox .mstrmojo-CheckBox.mstrmojo-replaceFilter-checkbox label Replace Report Filter with a shortcut to this one. (unchecked by default). playwright-cli click on that checkbox toggled input.checked true and aria-checked true.
## Qualification overflow Save as a Filter is last, with a 1px li.ant-dropdown-menu-item-divider[role=separator] immediately above it; height>2 visibility gates miss the divider.

```text
const vis=el=>{const r=el.getBoundingClientRect(); const s=getComputedStyle(el); return r.width>0&&r.height>=0&&s.visibility!=='hidden'&&s.display!=='none';};
const ul=document.querySelector('.ant-dropdown:not(.ant-dropdown-hidden) ul.ant-dropdown-menu');
[...ul.children].map(e=>({t:(e.innerText||'').trim(), role:e.getAttribute('role'), cls:e.className, h:e.getBoundingClientRect().height}));
# kids: NOT, Create a Set, Edit, Delete, {role:separator, cls:ant-dropdown-menu-item-divider, h:1}, Save as a Filter
# do NOT filter height>2 — the divider is 1px
```

Evidence: RPT_MultiQual_001 /edit FILTER Report Filter Object Category overflow. ul.ant-dropdown-menu children: NOT, Create a Set, Edit, Delete, then li.ant-dropdown-menu-item-divider[role=separator] 101x1 at y=475 bg rgb(240,240,240), then Save as a Filter last. A vis filter of height>2 dropped the 1px divider and reported dividerBeforeSave=false. Screenshots 007-qualification-menu.png 008-qualification-menu-crop.png
## Qualification overflow Save as a Filter opens mstrmojo SaveAsEditor; Cancel is leaf text Cancel, not .cancelButton.

```text
const pred=[...document.querySelectorAll('.filter-expression-predicate')].find(p=>/Object Category/.test(p.innerText||'')); pred.querySelector('button.predicate-context-menu').setAttribute('data-qa-cat-menu','1'); // click then Save as a Filter; Cancel: const leaf=[...document.querySelector('.mstrmojo-SaveAsEditor').querySelectorAll('.mstrmojo-Button-text')].find(e=>e.textContent.trim()==='Cancel'); (leaf.closest('.mstrmojo-Button')||leaf).setAttribute('data-qa-cancel','1');
```

Evidence: Object Category overflow is button.predicate-context-menu aria Qualification Menu. Menu items NOT / Create a Set / Edit / Delete / Save as a Filter. Dialog is .mstrmojo-SaveAsEditor titled Save Filter, [role=dialog]=0, nameInput New Filter, Cancel is .mstrmojo-Button-text Cancel (.cancelButton absent, native button count 0).
## Save as a Filter defaults Save in to Shared Filters (Public Objects > Filters alias), not the design folder Public Filters.

```text
const vis=e=>{const r=e.getBoundingClientRect(); const s=getComputedStyle(e); return r.width>0&&r.height>0&&s.visibility!=='hidden'&&s.display!=='none';}; const d=document.querySelector('.mstrmojo-SaveAsEditor'); const tt=d.querySelector('.mstrmojo-OB-titleTable'); [...tt.querySelectorAll('*')].filter(e=>e.children.length===0&&(e.textContent||'').trim()&&vis(e)).map(e=>(e.textContent||'').replace(/ /g,' ').trim()); // => ['Save in','Shared Filters']
```

Evidence: RPT_MultiQual_001 /edit FILTER>Report Filter Object Category overflow Save as a Filter. Visible .mstrmojo-OB-titleTable leaves before any folder click: Save in / Shared Filters (U+00A0). Children ALO, ASU, an earlier run, Customer Analysis Filters, FLD_Dest_001. isPublicFilters=false, isFldDest=false. Screenshot 006-save-as-filter-dialog.png.
## Qualification Menu Save as a Filter is tagged data-feature-id=report-authoring-filter-panel-save-selection-as-filter and data-menu-id suffix SaveFilter; remaining items use NOT, CREATE_SET, EDIT, DELETE.

```text
playwright-cli click '[data-qa-cat-menu="1"]'
# items: NOT, Create a Set, Edit, Delete, divider, Save as a Filter
# Save as a Filter: [data-feature-id=report-authoring-filter-panel-save-selection-as-filter]
# do NOT click it for a remain-visible layout check
```

Evidence: Object Category button.predicate-context-menu playwright-cli click opened .ant-dropdown.mstr-dropdown.ant-dropdown-placement-bottomRight. Menu item data-menu-id suffixes NOT / CREATE_SET / EDIT / DELETE / SaveFilter. Save as a Filter title-content span carries data-feature-id=report-authoring-filter-panel-save-selection-as-filter. Did not click it.
## One-qualification Save as a Filter hides Replace Report Filter with a shortcut via display:none on the same .mstrmojo-replaceFilter-checkbox node; do not treat querySelector existence as shown.

```text
const wrap=document.querySelector('.mstrmojo-SaveAsEditor .mstrmojo-replaceFilter-checkbox'); const shown=!!(wrap&&getComputedStyle(wrap).display!=='none'&&wrap.getBoundingClientRect().width>0); // Save All: shown true; Save as a Filter: wrap exists, shown false
```

Evidence: Save All as a Filter wrap display=inline vis 418x18 label shown. One-qualification Save as a Filter from Object Category overflow still has wrapCount=1 but computed display=none, rect 0x0, editor innerText has no Replace string, screenshot 008 shows Name then Save in with no checkbox.
## Replace-shortcut class lives on the CheckBox SPAN, not the native input; probe .mstrmojo-replaceFilter-checkbox wrap visibility, not input.mstrmojo-replaceFilter-checkbox.

```text
const wrap=document.querySelector('.mstrmojo-SaveAsEditor .mstrmojo-CheckBox.mstrmojo-replaceFilter-checkbox'); const vis=wrap&&getComputedStyle(wrap).display!=='none'&&wrap.getBoundingClientRect().width>0; const checked=wrap&&wrap.getAttribute('aria-checked')==='true'; // inner input class is empty and 0x0
```

Evidence: Save All as a Filter on RPT_MultiQual_001 /edit: wrap span#mstr264.mstrmojo-CheckBox.mstrmojo-replaceFilter-checkbox vis 418x18 at (632,387), role=checkbox aria-checked=false, label Replace Report Filter with a shortcut to this one. Inner input#mstr264_input type=checkbox class empty, 0x0. document.querySelector('.mstrmojo-SaveAsEditor input.mstrmojo-replaceFilter-checkbox') is null.
## Replace Report Filter with a shortcut is SPAN.mstrmojo-replaceFilter-checkbox; the inner checkbox input has no class.

```text
playwright-cli click '.mstrmojo-replaceFilter-checkbox'
# oracle: document.querySelector('.mstrmojo-replaceFilter-checkbox').getAttribute('aria-checked')==='true'
# && document.querySelector('.mstrmojo-replaceFilter-checkbox input[type=checkbox]').checked===true
# NOT input.mstrmojo-replaceFilter-checkbox (null)
```

Evidence: Save All as a Filter dialog on RPT_MultiQual_001_s12. document.querySelector('.mstrmojo-SaveAsEditor input.mstrmojo-replaceFilter-checkbox') was null. Visible control is SPAN.mstrmojo-CheckBox.mstrmojo-replaceFilter-checkbox (418x18, aria-checked false->true) wrapping an unclassed 0x0 input[type=checkbox]. playwright-cli click '.mstrmojo-replaceFilter-checkbox' toggled both aria-checked and input.checked to true.
## Save All as a Filter after File>Save As reuseInstance posts filter/saveAs to the SOURCE report oid; judge fixture mutation on a fresh /edit of the source, not the request URL.

```text
# after Save As, editor URL has NEW oid but:
# POST /api/model/reports/<SOURCE_OID>/filter/saveAs?showExpressionAs=tree => 200
# oracle working copy: .filter-expression-predicate aria-label Shortcut to a Filter
# oracle source: tab-new .../<SOURCE_OID>/edit then FILTER; still three Attribute Qualification cards
```

Evidence: After File>Save As of RPT_MultiQual_001 to RPT_MultiQual_001_s12 (editor URL /548E8F23314E5DB9D7C3609D82C0C2EB/edit, title RPT_MultiQual_001_s12), Save All as a Filter with replace posted POST /api/model/reports/19428C7F7D4AD9C7738449A11C7E973A/filter/saveAs?showExpressionAs=tree => 200 and PUT /api/model/reports/19428C7F7D4AD9C7738449A11C7E973A?showExpressionAs=tree&showAdvancedProperties=true => 200 (source oid). Fresh tab-new of source /edit still showed three Attribute Qualification cards Object Owner/Category/Status AND-joined; working copy FILTER showed one Shortcut to a Filter named 3 Filters_DI_s12.
## On empty Report Filters and on an unsaved in-progress qualification, Save as a Filter and Save All as a Filter stay visible but aria-disabled=true; they do not hide.

```text
const vis=el=>{const r=el.getBoundingClientRect(); const s=getComputedStyle(el); return r.width>0&&r.height>=0&&s.visibility!=='hidden'&&s.display!=='none';};
const ul=document.querySelector('.ant-dropdown:not(.ant-dropdown-hidden) ul.ant-dropdown-menu');
[...ul.children].map(e=>({t:(e.innerText||'').trim(), disabled:e.classList.contains('ant-dropdown-menu-item-disabled'), aria:e.getAttribute('aria-disabled'), h:e.getBoundingClientRect().height}));
# empty kebab: Save All as a Filter vis disabled=true (not hidden)
# unsaved overflow: Save as a Filter vis disabled=true (not hidden)
# hide-on-empty oracle is absence / display:none, not aria-disabled
```

Evidence: RPT_EmptyFilter_001 /edit FILTER>Report Filters header kebab .clear-all-context-menu-button opened ant-dropdown with Remove All Filters and Save All as a Filter, both ant-dropdown-menu-item-disabled aria-disabled=true vis 127x26 color rgba(0,0,0,0.25). Zero qualification cards so no overflow. RPT_MultiQual_001 Object Category Edit, ID 1->2, Done enabled, popover still open: overflow items NOT/Create a Set/Edit/Delete enabled and Save as a Filter vis disabled; header kebab Save All as a Filter vis disabled. Screenshots 005-empty-header-kebab.png 011-unsaved-qual-overflow.png 012-unsaved-header-kebab.png.
## Duplicate Save as a Filter maps 8004c747 on React error-popup props; the visible string is catalog 429 translation, and CLI network has no response body.

```text
const dlg=[...document.querySelectorAll('.ReactModal__Content.mstr-rc-dialog.report-error-popup')].find(e=>e.offsetHeight>0);
# walk __reactFiber$ memoizedProps for {statusCode:500, code:'8004c747'}
# user-facing: dlg .report-error-message === 'A filter with this name already exists in this folder. Please choose a different name or save it to another folder.'
# NOT playwright-cli network --filter saveAs (URL+500 only; no code)
```

Evidence: Save as a Filter Dup Filter 001 into FLD_DupName_001 posted POST /api/model/reports/19428C7F7D4AD9C7738449A11C7E973A/filter/saveAs?showExpressionAs=tree&predicateId=6C87366AC39F41979982DEA0052CCB1E => 500. playwright-cli network --filter saveAs shows the URL and 500 but no body/code. Dialog user text was translated 429 'A filter with this name already exists in this folder. Please choose a different name or save it to another folder.' (not leftover duplicateFilter-key, not 427 Save as a Filter). React memoizedProps on .report-error-popup: {statusCode:500, code:'8004c747', message:'IServer Rest Error: 500: (An object with name 'Dup Filter 001' and type 'Filter' already exists in the destination folder.)'}. Dialog innerText never contains 8004c747 even after Show Details.
## Duplicate-filter Application Error Show Details is the child BUTTON inside .report-error-details, not the wrapper DIV.

```text
const dlg=[...document.querySelectorAll('.ReactModal__Content.mstr-rc-dialog.report-error-popup')].find(e=>e.offsetHeight>0);
const btn=[...dlg.querySelectorAll('button')].find(e=>(e.innerText||'').trim()==='Show Details');
btn.setAttribute('data-qa-show-details','1');
# playwright-cli click '[data-qa-show-details="1"]'
# NOT dlg.querySelector('.report-error-details') — that wrapper's innerText is Show Details but clicking it does not expand
```

Evidence: Duplicate-name Save as a Filter on RPT_MultiQual_001 opened .ReactModal__Content.mstr-rc-dialog.report-error-popup. Tagging wrapper DIV.report-error-details (text Show Details) and clicking it left dialog innerText still 'Show Details OK' with no 8004c747. The real control is the child BUTTON with text Show Details; after that click a sibling DIV held 'IServer Rest Error: 500: (An object with name 'Dup Filter 001' and type 'Filter' already exists in the destination folder.)'. Screenshot 011-duplicate-warning-details.png.
## Library report authoring has no next-catalog switcher; default en-IE session already renders catalog 427/428/429 as translated labels, not leftover keys.

```text
document.documentElement.lang // en-IE
[...document.querySelectorAll('button,select,[role=combobox]')].filter(e=>/catalog|locale|language/i.test((e.innerText||'')+(e.getAttribute('aria-label')||''))) // []
# 427: ant-dropdown item text 'Save as a Filter'
# 428: ant-dropdown item text 'Save All as a Filter'
# 429: .report-error-message 'A filter with this name already exists in this folder. Please choose a different name or save it to another folder.'
```

Evidence: Library report authoring /edit of RPT_MultiQual_001 at html lang=en-IE had zero visible catalog/locale/language switcher controls on home and in the FILTER Report Filter panel. Qualification overflow last item text 'Save as a Filter' (fid report-authoring-filter-panel-save-selection-as-filter, menuId suffix SaveFilter). Report Filters kebab item 'Save All as a Filter' (fid report-authoring-filter-panel-save-filter-as, menuId suffix SaveFilterAs). No leftover saveSelectionAsFilterContextMenuOption-key / saveFilterAsContextMenuOption-key / duplicateFilter-key on either menu or the 8004c747 warning.
## A nested Set Qualification's querySelector('button.predicate-context-menu') binds a descendant child's overflow; filter to closest === the Set.

```text
const vis=e=>{const r=e.getBoundingClientRect();const s=getComputedStyle(e);return r.width>2&&r.height>2&&s.visibility!=='hidden'&&s.display!=='none';}; const own=[...outer.querySelectorAll('button.predicate-context-menu')].filter(vis).find(b=>b.closest('.filter-expression-predicate')===outer); own.setAttribute('data-qa-embed-menu','1');
```

Evidence: On Product sales1 /edit FILTER Report Filter, the outer Set Qualification (Last Order Date filtered by Last Order Date...) contains nested predicates. querySelector('button.predicate-context-menu') on that node returned the inner Year overflow at y=258. The Set's own overflow is the button whose closest .filter-expression-predicate === the Set, at y=171 x=599.
## A Set Qualification overflow is NOT / Add Qualification / Remove Set / Advanced / Delete / Save as a Filter, not the Attribute Qualification Create a Set / Edit list.

```text
const own=[...outer.querySelectorAll('button.predicate-context-menu')].filter(vis).find(b=>b.closest('.filter-expression-predicate')===outer); own.setAttribute('data-qa-embed-menu','1'); playwright-cli click '[data-qa-embed-menu="1"]'; const ul=document.querySelector('.ant-dropdown:not(.ant-dropdown-hidden) ul.ant-dropdown-menu'); [...ul.children].map(e=>({t:(e.innerText||'').trim(), role:e.getAttribute('role'), fid:(e.querySelector('[data-feature-id]')||e).getAttribute('data-feature-id')}));
```

Evidence: Outer Set Qualification overflow on Product sales1 opened ant-dropdown items NOT, Add Qualification, Remove Set, divider, Advanced submenu, divider, Delete, divider, Save as a Filter (data-feature-id=report-authoring-filter-panel-save-selection-as-filter, data-menu-id suffix SaveFilter). Attribute Qualification menus on the same panel are NOT / Create a Set / Edit / Delete / Save as a Filter.
## Library shortcut-filter Edit helper is 'evaluated based on an existing Filter object'; there is no in-editor convert-to-embedded control or embedded-within-definition helper text.

```text
playwright-cli click 'button.predicate-context-menu'  # scoped to aria Shortcut to a Filter
playwright-cli click '.ant-dropdown:not(.ant-dropdown-hidden) .ant-dropdown-menu-item:has-text("Edit")'
# popover text includes 'This qualification will be evaluated based on an existing Filter object.'
# .advanced-option-button -> merge checkbox only; no embed
```

Evidence: Shortcut-to-filter Qualification Menu Edit opened .ant-popover.qualification-panel-popover with helper 'This qualification will be evaluated based on an existing Filter object.' Advanced revealed only 'Consider (and merge) other qualification when resolving this qualification.' No embedded-within-definition helper. Predicates stayed aria Shortcut to a Filter. FLT_ByRegion_001 was not in ALL OBJECTS; inventory alias FLT_NestedPrompt_Region in Public Objects > Reports > BCIN-8324 was the live Filter row.
## A nested AND/OR report-filter tree saved via Save All as a Filter reopens in the Library filter editor as nested (Group of 3 containing Nested Group of 2), not a flattened list; filter-editor card wording is more verbose than the report editor.

```text
playwright-cli click 'a[data-feature-id="library-item-open"][aria-label="Open Nested Groups Filter_DI"]'
# lands /MicroStrategyLibrary/app/filter/<projectId>/<filterId> title Nested Groups Filter_DI
const exprs=[...document.querySelectorAll('.filter-editor-field-expression')].map(e=>e.getAttribute('aria-label'));
# => ['A Group of 3 Qualification','A Nested Group of 2 Qualification']
const ops=[...document.querySelectorAll('button.op,.ant-dropdown-trigger.op')].filter(e=>e.getBoundingClientRect().width>0).map(e=>e.innerText.trim());
# => ['OR','AND','AND']
# NOT a flattened 'A Group of 4 Qualification'
```

Evidence: After saveAs 200, Browse Folders FLD_Dest_001 listed Nested Groups Filter_DI Type=Filter. Overlay a[data-feature-id=library-item-open][aria-label='Open Nested Groups Filter_DI'] href=/MicroStrategyLibrary/app/filter/B7CA92F04B9FAE8D941C3E9B7E0CD754/58495CE2C450459CAE69295C94373457. Same-tab filter editor title Nested Groups Filter_DI. Oracle: outer .filter-editor-field-expression aria 'A Group of 3 Qualification'; nested aria 'A Nested Group of 2 Qualification'; ops OR AND AND; preds Attribute Qualification Category In Books, Set Qualification Set Of Customer Filtered By Related By System Default Region In Central, inner Attribute Qualification Region In Central, Shortcut to a Filter FLT_NestedPrompt_Region, Shortcut to a Report RPT_ReportShortcutSrc_001. flattened=false (not A Group of 4). Standalone filter editor wording is more verbose than the report-editor cards ('Category Books' / 'Customer filtered by Region Central'); use aria-labels as the CS-3 oracle, not innerText equality.
## Save All as a Filter uses the mstrmojo Save Filter dialog: Name New Filter, Save in Shared Filters, replace-shortcut checkbox default off, FLD_Dest_001 is a single-click (not dblclick) child of Shared Filters, commit .okButton via reports/<id>/filter/saveAs.

```text
playwright-cli fill 'input.mstrmojo-SaveAsEditor-nameInput' 'Nested Groups Filter_DI'
# Save in visible leaves: ['Save in','Shared Filters'] until the lower .mstrmojo-OBListItemText 'FLD_Dest_001' is scrolled and single-clicked
# replace wrap: .mstrmojo-CheckBox.mstrmojo-replaceFilter-checkbox aria-checked false (leave unchecked)
# assert name AND saveIn then: playwright-cli click '.mstrmojo-SaveAsEditor .mstrmojo-Button.okButton'
# persist: POST .../api/model/reports/<reportId>/filter/saveAs?showExpressionAs=tree => 200
```

Evidence: Save All as a Filter on RPT_NestedFilter_001 opened .mstrmojo-SaveAsEditor. Name New Filter then Nested Groups Filter_DI. Save in Shared Filters (Public Objects > Filters alias). Replace wrap .mstrmojo-CheckBox.mstrmojo-replaceFilter-checkbox shown aria-checked=false. FLD_Dest_001 already in the Shared Filters lower OBList; a single real-pointer click (mousemove 702,560 then mousedown/mouseup, not dblclick) set Save in to FLD_Dest_001. Name stayed Nested Groups Filter_DI. .okButton posted POST /api/model/reports/95040A8E7C4EDC26EA1E9BB1F8B71C0A/filter/saveAs?showExpressionAs=tree => 200. In-report nested tree unchanged (replace unchecked).
## A Library standalone filter saved from a sibling Shortcut to a Report keeps that shortcut only; the filter editor class is just filter-expression-predicate (no predicate_report_qualification) and does not expand the nested OR or copy the sibling filter shortcut.

```text
playwright-cli click 'a[data-feature-id=library-item-open][aria-label="Open Nested Shortcut Report_DI"]'
# lands /app/filter/<proj>/<filterId>
const p=document.querySelector('.filter-expression-predicate');
// oracle: p.getAttribute('aria-label')==='Shortcut to a Report'
// && p.querySelector('.mstr-hover-object').getAttribute('aria-label')==='Report, RPT_ReportShortcutSrc_001.'
// && document.querySelectorAll('.filter-editor-field-expression').length===0
// && !/FLT_NestedPrompt_Region|Category Books/.test(document.body.innerText)
// do NOT require class predicate_report_qualification (absent on /app/filter editor)
```

Evidence: Save as a Filter Nested Shortcut Report_DI into FLD_Dest_001 from sibling Shortcut to RPT_ReportShortcutSrc_001 posted POST /api/model/reports/95040A8E7C4EDC26EA1E9BB1F8B71C0A/filter/saveAs?showExpressionAs=tree&predicateId=39EF056BF21F4A73937D05F26FEF724B => 200. Browse Folders Open overlay landed /app/filter/B7CA92F04B9FAE8D941C3E9B7E0CD754/E2717049D9C74E29ABEAF3EC42015364 title Nested Shortcut Report_DI. Filter editor: 1 .filter-expression-predicate aria-label='Shortcut to a Report' class without predicate-type-predicate_report_qualification; hover 'Report, RPT_ReportShortcutSrc_001.'; 0 .filter-editor-field-expression; 0 button.op; Category Books / FLT_NestedPrompt_Region / Nested Group absent.
## A Shortcut to a Report overflow is the Attribute Qualification menu (NOT/Create a Set/Edit/Delete/Save as a Filter), not the Set Qualification menu.

```text
const pred=[...document.querySelectorAll('.filter-expression-predicate')].find(p=>p.getAttribute('aria-label')==='Shortcut to a Report' && /RPT_ReportShortcutSrc_001/.test(p.innerText||'')); const vis=e=>{const r=e.getBoundingClientRect();const s=getComputedStyle(e);return r.width>2&&r.height>2&&s.visibility!=='hidden'&&s.display!=='none';}; const own=[...pred.querySelectorAll('button.predicate-context-menu')].filter(vis).find(b=>b.closest('.filter-expression-predicate')===pred); own.setAttribute('data-qa-rpt-shortcut-menu','1'); // playwright-cli click then Save as a Filter fid report-authoring-filter-panel-save-selection-as-filter
```

Evidence: RPT_NestedFilter_001 /edit FILTER Report Filter sibling Shortcut to a Report RPT_ReportShortcutSrc_001. button.predicate-context-menu (own overflow, closest pred === Shortcut) playwright-cli click opened ant-dropdown items NOT / Create a Set / Edit / Delete / divider 1px / Save as a Filter (fid report-authoring-filter-panel-save-selection-as-filter, menuId suffix SaveFilter). Same list as Attribute Qualification, not the Set Qualification Add Qualification/Remove Set/Advanced list.
## Library standalone filter editor (/app/filter/<proj>/<id>) shortcut cards have no predicate-type-* class; oracle is aria-label plus .mstr-hover-object, not the report-editor class.

```text
const p=document.querySelector('.filter-expression-predicate'); // className === 'filter-expression-predicate' (no predicate-type-*) // p.getAttribute('aria-label')==='Shortcut to a Filter' // p.querySelector('.mstr-hover-object').getAttribute('aria-label')==='Filter, FLT_NestedPrompt_Region.'
```

Evidence: Opened Nested Shortcut Filter_DI at /app/filter/B7CA92F04B9FAE8D941C3E9B7E0CD754/9EBC588FF2D84C859DE2FB23F6B9379E. Single .filter-expression-predicate className is exactly 'filter-expression-predicate' (no predicate-type-predicate_filter_qualification). aria-label Shortcut to a Filter; .mstr-hover-object aria-label Filter, FLT_NestedPrompt_Region.
## Save as a Filter on a nested CS-4 sibling Shortcut-to-filter persists only that shortcut; the saved filter does not expand the nested OR or copy the sibling report shortcut.

```text
const vis=e=>{const r=e.getBoundingClientRect();const s=getComputedStyle(e);return r.width>2&&r.height>2&&s.visibility!=='hidden'&&s.display!=='none';}; const pred=[...document.querySelectorAll('.filter-expression-predicate')].find(p=>(p.getAttribute('aria-label')||'')==='Shortcut to a Filter' && /FLT_NestedPrompt_Region/.test(p.innerText||'')); const own=[...pred.querySelectorAll('button.predicate-context-menu')].filter(vis).find(b=>b.closest('.filter-expression-predicate')===pred); own.setAttribute('data-qa-sc-menu','1'); // click then Save as a Filter; fill Nested Shortcut Filter_DI; dblclick FLD_Dest_001; .okButton. Oracle at /app/filter/<proj>/<id>: preds aria Shortcut to a Filter hover Filter, FLT_NestedPrompt_Region. only
```

Evidence: RPT_NestedFilter_001 FILTER>Report Filter CS-4 tree. Sibling Shortcut to a Filter hover Filter, FLT_NestedPrompt_Region. overflow Save as a Filter named Nested Shortcut Filter_DI into FLD_Dest_001. POST .../filter/saveAs?showExpressionAs=tree&predicateId=CE632B51A57F4EBBA5DAD6FAA957B7D9 => 200. Open /app/filter/B7CA92F04B9FAE8D941C3E9B7E0CD754/9EBC588FF2D84C859DE2FB23F6B9379E: one .filter-expression-predicate aria Shortcut to a Filter hover Filter, FLT_NestedPrompt_Region.; zero .filter-editor-field-expression; body has no Category Books / RPT_ReportShortcutSrc_001 / Nested Group. Screenshots 004, 009, 011.
## A Library standalone filter editor raises a native beforeunload (empty message) on goto away from /app/filter/<proj>/<id>, even after a read-only CS-3 open.

```text
playwright-cli dialog-accept
# or avoid: playwright-cli tab-new 'https://<host>/MicroStrategyLibrary/app/<proj>/folder/<fldId>?type=8'
```

Evidence: After CS-3 open of Nested Child attribute qualification Filter_DI at /app/filter/<proj>/1856EE44F427439D9563E2292BFF28B6, playwright-cli goto of FLD_Dest_001 folder deep link timed out 60000ms waiting until domcontentloaded. CLI then reported Modal state: beforeunload dialog with empty message. playwright-cli dialog-accept completed the pending navigation to the folder URL (SPA-rewritten to /app with breadcrumb still FLD_Dest_001).
## Qualification overflow Save as a Filter still defaults Save in to Shared Filters even immediately after a successful save into FLD_Dest_001 in the same session.

```text
const vis=e=>{const r=e.getBoundingClientRect(); const s=getComputedStyle(e); return r.width>0&&r.height>0&&s.visibility!=='hidden'&&s.display!=='none';};
const tt=document.querySelector('.mstrmojo-SaveAsEditor .mstrmojo-OB-titleTable');
[...tt.querySelectorAll('*')].filter(e=>e.children.length===0&&(e.textContent||'').trim()&&vis(e)).map(e=>(e.textContent||'').replace(/ /g,' ').trim());
# expect ['Save in','Shared Filters'] even after a prior FLD_Dest_001 save; retarget before .okButton
```

Evidence: On RPT_NestedFilter_001 /edit, first Save as a Filter of Category Books into FLD_Dest_001 succeeded (POST filter/saveAs predicateId=7BC602A8A2B14415B47786746D21EE17 => 200). Immediately opening Save as a Filter on the sibling Set Qualification still showed Save in visible leaves ['Save in','Shared Filters'] with FLD_Dest_001 as a child row, not Save in FLD_Dest_001. Had to scrollIntoView + two mousedown/mouseup pairs again, re-fill the name, then assert Save in===FLD_Dest_001 before .okButton.
## Save All as a Filter of mixed CS-9 kinds (attribute + set + shortcut-to-report + shortcut-to-filter) persists as A Group of 4 Qualification AND-joined; the Set inner Region is not a fifth sibling.

```text
playwright-cli click 'a[data-feature-id=library-item-open][aria-label="Open Mixed Qual Kinds Filter_DI"]'
# /app/filter/<proj>/<filterId> title Mixed Qual Kinds Filter_DI
const vis=e=>{const r=e.getBoundingClientRect();return r.width>2&&r.height>2;};
[...document.querySelectorAll('.filter-expression-predicate')].filter(vis).map(p=>({aria:p.getAttribute('aria-label'), hover:(p.querySelector('.mstr-hover-object')||{}).getAttribute('aria-label'), text:(p.innerText||'').replace(/\s+/g,' ').trim()}))
# => Attribute Qualification Category In Books; Set Qualification Set Of Customer...Region In Central; Shortcut to a Report RPT_ReportShortcutSrc_001; Shortcut to a Filter FLT_NestedPrompt_Region
# exprs aria 'A Group of 4 Qualification'; ops AND AND AND
# do NOT count the Set inner Attribute Qualification as a fifth top-level kind; use aria-labels not innerText equality
```

Evidence: RPT_QualKinds_001 /edit FILTER Report Filters kebab Save All as a Filter named Mixed Qual Kinds Filter_DI into FLD_Dest_001 replace-unchecked. POST /api/model/reports/F93241C4A640F7C513FC59B817B6EFB3/filter/saveAs?showExpressionAs=tree => 200. In-report tree unchanged (A Group of 4 Qualification, AND AND AND). CS-3 Browse Folders FLD_Dest_001 listed Mixed Qual Kinds Filter_DI Type=Filter; overlay Open Mixed Qual Kinds Filter_DI href /app/filter/B7CA92F04B9FAE8D941C3E9B7E0CD754/9F966DEE614646E7B52BD75C0A18EF26. Standalone filter editor title Mixed Qual Kinds Filter_DI footer 4 qualification. Predicates: Attribute Qualification Category In Books; Set Qualification Set Of Customer Filtered By Related By System Default Region In Central (inner Attribute Qualification Region In Central); Shortcut to a Report hover Report, RPT_ReportShortcutSrc_001.; Shortcut to a Filter hover Filter, FLT_NestedPrompt_Region. Screenshots 009-after-save-all.png 010-fld-dest-mixed-listed.png 011-cs3-mixed-qual-kinds-filter.png.
## Save All as a Filter of RPT_NestedPrompt persists only the inner Prompt Qualification as a shortcut to the existing PMT_NestedInner_CallCenter object; it does not copy the outer element-list prompt or the gating shortcut filter into the standalone filter tree.

```text
playwright-cli click 'a[data-feature-id=library-item-open][aria-label="Open Nested Prompt Filter_DI"]'
# lands /app/filter/<proj>/<id> title Nested Prompt Filter_DI
const p=document.querySelector('.filter-expression-predicate');
// p.getAttribute('aria-label')==='Prompt Qualification'
// p.querySelector('.mstr-hover-object').getAttribute('aria-label')==='Prompt, PMT_NestedInner_CallCenter.'
// document.querySelectorAll('.filter-editor-field-expression').length===0
// /PMT_NestedOuter_Region|FLT_NestedPrompt_Region/.test(document.body.innerText)===false
// footer: Nested Prompt Filter_DI | 1 qualification
// Edit helper: 'This qualification will be evaluated based on an existing Prompt Object.'
```

Evidence: RPT_NestedPrompt CD1249EC934C1469D6C661847DA4821A /edit FILTER>Report Filter had one Prompt Qualification hover Prompt, PMT_NestedInner_CallCenter. ALL OBJECTS listed PMT_NestedOuter_Region (Prompt) and FLT_NestedPrompt_Region (Filter). Save All as a Filter Nested Prompt Filter_DI into FLD_Dest_001 replace unchecked; POST .../reports/CD1249EC.../filter/saveAs?showExpressionAs=tree => 200. CS-3 open /app/filter/B7CA92F04B9FAE8D941C3E9B7E0CD754/4247BD1A716C4B24A1F65D4F4221E5E5 title Nested Prompt Filter_DI: one .filter-expression-predicate aria Prompt Qualification hover Prompt, PMT_NestedInner_CallCenter.; 0 .filter-editor-field-expression; footer Nested Prompt Filter_DI|1 qualification; Edit helper This qualification will be evaluated based on an existing Prompt Object. Body has no PMT_NestedOuter_Region / FLT_NestedPrompt_Region. Screenshots 012-nested-prompt-filter-editor.png 013-saved-filter-inner-edit.png.
## Library standalone filter editor title-bar Cancel is the first visible button named Cancel; a naive first-match Cancel click leaves /app/filter and does not dismiss the qualification Edit panel.

```text
const vis=el=>{const r=el.getBoundingClientRect(); const s=getComputedStyle(el); return r.width>0&&r.height>0&&s.visibility!=='hidden'&&s.display!=='none';};
# WRONG: [...document.querySelectorAll('button')].find(e=>vis(e)&&(e.innerText||'').trim()==='Cancel')  // title-bar Cancel -> /app
# RIGHT: scope to the qualification footer, not the page header
const panel=[...document.querySelectorAll('button')].filter(vis).filter(e=>(e.innerText||'').trim()==='Cancel');
const qualCancel=panel[panel.length-1];
(qualCancel).setAttribute('data-qa-qual-cancel','1');
# page header Cancel leaves /app/filter; do not File>Save; object already persisted via filter/saveAs
```

Evidence: On Nested Prompt Filter_DI /app/filter editor with the Prompt Qualification Edit panel open, visible button texts were Cancel (title bar), Save, New Qualification, Cancel (qualification panel), Done. Tagging the first vis button whose text is Cancel and playwright-cli click navigated the tab from /app/filter/<proj>/4247BD1A716C4B24A1F65D4F4221E5E5 title Nested Prompt Filter_DI to /MicroStrategyLibrary/app title Strategy-Default. The qualification panel Cancel/Done were later in document order.
## Attribute Qualification card innerText for Category Books is newline-split; normalize whitespace before matching Category Books or the overflow tag misses.

```text
const norm=s=>(s||'').replace(/\s+/g,' ').trim();
const pred=[...document.querySelectorAll('.filter-expression-predicate')].find(p=>p.getAttribute('aria-label')==='Attribute Qualification' && /Category Books/.test(norm(p.innerText)));
```

Evidence: On RPT_QualKinds_001 FILTER Report Filter, .filter-expression-predicate aria Attribute Qualification had innerText with a newline between Category and Books. /Category Books/.test(p.innerText) was false so the overflow tag failed; after (p.innerText||'').replace(/\s+/g,' ').trim() the text was 'Category Books' and html textContent was 'CategoryBooks'.
## Leftover data-qa-save-as-filter tags on hidden ant-dropdown menus cause a strict-mode 2-element miss; use a unique attribute per menu and click only the visible dropdown.

```text
[...document.querySelectorAll('[data-qa-save-as-filter]')].forEach(e=>e.removeAttribute('data-qa-save-as-filter'));
const vis=e=>{const r=e.getBoundingClientRect(); return r.width>2&&r.height>2;};
const save=[...document.querySelectorAll('.ant-dropdown:not(.ant-dropdown-hidden) .ant-dropdown-menu-item')].filter(vis).find(e=>/Save as a Filter/i.test(e.innerText||''));
save.setAttribute('data-qa-save-as-filter-set','1');
playwright-cli click '[data-qa-save-as-filter-set="1"]'
```

Evidence: After tagging Save as a Filter on Category Books overflow, that data-qa-save-as-filter=1 node stayed in a hidden .ant-dropdown. The Set Qualification overflow then tagged a second visible item with the same attribute. playwright-cli click '[data-qa-save-as-filter="1"]' failed strict mode with 2 elements (hidden rc-menu-uuid-*-1-SaveFilter and visible *-2-SaveFilter). Clearing leftover tags and tagging a unique data-qa-save-as-filter-set on .ant-dropdown:not(.ant-dropdown-hidden) .ant-dropdown-menu-item opened .mstrmojo-SaveAsEditor.
## Inventory prompt-kind reports bind embedded prompt hovers (Value (Number) / Element selection of Country), not PMT_ValuePromptNumber / PMT_AttributeElementPrompt names. Oracle is .mstr-hover-object aria-label starting with Prompt, plus predCount=1.

```text
const p=document.querySelector('.filter-expression-predicate'); [...p.querySelectorAll('.mstr-hover-object')].map(h=>h.getAttribute('aria-label')); // RPT_ValuePromptNumber => ['Metric, Revenue.','Prompt, Value (Number).'] // RPT_AttributeElementPrompt => ['Prompt, Element selection of Country.']
```

Evidence: RPT_ValuePromptNumber FILTER card is Metric Qualification text 'Revenue Greater than or equal to Value (Number)' with hovers Metric, Revenue. and Prompt, Value (Number). Standalone filter Prompt Value Prompt Filter_DI reopens predCount=1 aria Metric Qualification hover Prompt, Value (Number). Inventory RPT_AttributeElementPrompt is Prompt Qualification text 'Element selection of Country(Attribute elements)' hover Prompt, Element selection of Country.
## Reuse of data-qa-save-as-filter across sequential qualification overflow menus on the same report is a strict-mode miss; tag a unique attribute on the visible .ant-dropdown:not(.ant-dropdown-hidden) item each open.

```text
[...document.querySelectorAll('[data-qa-save-as-filter]')].forEach(e=>e.removeAttribute('data-qa-save-as-filter')); const ul=[...document.querySelectorAll('.ant-dropdown:not(.ant-dropdown-hidden) ul.ant-dropdown-menu')].find(e=>e.getBoundingClientRect().width>2); [...ul.querySelectorAll('.ant-dropdown-menu-item')].find(e=>/Save as a Filter/i.test(e.innerText||'')).setAttribute('data-qa-hq-save-as-filter','1'); playwright-cli click '[data-qa-hq-save-as-filter="1"]'
```

Evidence: On RPT_PromptFilter_001, a second Save as a Filter after tagging the first menu item data-qa-save-as-filter=1 hit playwright-cli strict mode: locator resolved to 2 elements (#treepath_0_0 leftover closed menu and #treepath_2_0 live menu). Closed ant-dropdown items stay in the DOM with the old data-qa attribute.
## FLD_Dest_001 Browse Folders first virtualized window can miss a just-saved filter; scroll ag-body-viewport before asserting absence of All Prompt Filters_DI.

```text
const vp=document.querySelector('.ag-body-viewport'); vp.scrollTop=vp.scrollHeight; [...document.querySelectorAll('.ag-cell[col-id=name]')].map(e=>e.innerText.trim()).includes('All Prompt Filters_DI')
```

Evidence: After Save All as a Filter of All Prompt Filters_DI, CS-3 Browse Folders FLD_Dest_001 first window (scrollTop=0, 21 name cells) did not include All Prompt Filters_DI. ag-body-viewport scrollHeight=1488 clientHeight=863. After scrollTop=max, the row appeared with Type=Filter and Open overlay href /app/filter/B7CA92F04B9FAE8D941C3E9B7E0CD754/43629DD4BBD54784BB84EC0CAFBAC4BC. Screenshot 008.
## Standalone filter editor value-prompt card is more verbose than the report editor; CS-3 oracle is aria Metric Qualification plus hover Prompt, PMT_ValuePromptNumber, not innerText equality.

```text
const p=[...document.querySelectorAll('.filter-expression-predicate')].find(e=>e.getAttribute('aria-label')==='Metric Qualification'); [...p.querySelectorAll('.mstr-hover-object')].map(h=>h.getAttribute('aria-label')); // includes 'Prompt, PMT_ValuePromptNumber.'
```

Evidence: CS-3 open of All Prompt Filters_DI at /app/filter/B7CA92F04B9FAE8D941C3E9B7E0CD754/43629DD4BBD54784BB84EC0CAFBAC4BC. Value Prompt card aria-label Metric Qualification hover Prompt, PMT_ValuePromptNumber. innerText 'Attributes in Revenue level With Revenue Equals PMT_ValuePromptNumber(Number)'. In-report authoring card was 'Revenue Equals PMT_ValuePromptNumber'. Footer All Prompt Filters_DI|6 qualification. Screenshot 009.
## A leftover .mstrd-DossierViewCurtain--reportAuthoring intercepts the Report Filters header kebab after File/View menus.

```text
const c=document.querySelector('.mstrd-DossierViewCurtain'); if(c) c.click(); // then tag .qualification-panel-header .clear-all-context-menu-button and playwright-cli click
```

Evidence: After View > Editor Panel and File menu on RPT_TemplateSource_001 FILTER > Report Filters, .clear-all-context-menu-button was vis 4x12 at (771,205) but document.elementFromPoint returned DIV.mstrd-DossierViewCurtain.mstrd-DossierViewCurtain--transparent.mstrd-DossierViewCurtain--reportAuthoring (z-index 999, pointer-events auto, 1680x1050). JS click on the curtain dismissed it; kebab then hitOk true. playwright-cli click '[data-qa-rf-kebab=1]' then worked.
## Python query Report Filters kebab hides Save All as a Filter entirely; empty overflow hides Save as a Filter. Hide oracle is absence, not aria-disabled.

```text
const h=[...document.querySelectorAll('.qualification-panel-header')].find(e=>/Report Filters/i.test(e.innerText||''));
h.querySelector('.clear-all-context-menu-button').setAttribute('data-qa-rf-kebab','1');
// click then:
const ul=document.querySelector('.ant-dropdown:not(.ant-dropdown-hidden) ul.ant-dropdown-menu');
[...ul.children].map(e=>(e.innerText||'').trim());
// Python query: ['Remove All Filters'] — no Save All as a Filter
// empty normal report: Remove All Filters + Save All as a Filter (both aria-disabled)
```

Evidence: Python query FILTER>Report Filter empty (0 predicates). Header kebab .clear-all-context-menu-button opened ant-dropdown.clear-all-context-menu with a single item Remove All Filters (disabled). Save All as a Filter and data-feature-id=report-authoring-filter-panel-save-filter-as were absent (not aria-disabled). Qualification overflow button.predicate-context-menu count 0 so Save as a Filter also client-absent. Contrast empty normal reports where Save All stays visible+disabled. Screenshot 004.
## Save as a Filter on an already-standalone Shortcut-to-filter Report Filter is visible and enabled and persists via filter/saveAs 200 instead of an unsupported-standalone error, leaving a Filter object in FLD_Dest_001.

```text
const pred=[...document.querySelectorAll('.filter-expression-predicate')].find(p=>p.getAttribute('aria-label')==='Shortcut to a Filter');
pred.querySelector('button.predicate-context-menu').click();
// menu last item: Save as a Filter vis enabled (not hidden)
// .okButton -> POST .../filter/saveAs?...&predicateId=... => 200; leftover Filter in FLD_Dest_001
// do NOT treat hide-on-standalone as this oracle — hide did not occur
```

Evidence: RPT_StandaloneFilter_001 /edit FILTER Report Filter is aria-label Shortcut to a Filter hover Filter, FLT_NestedPrompt_Region. Qualification overflow items NOT / Create a Set / Edit / Delete / divider / Save as a Filter (fid report-authoring-filter-panel-save-selection-as-filter, aria-disabled=false). Save as a Filter opened .mstrmojo-SaveAsEditor; name StandaloneUnsupported_s39; Save in FLD_Dest_001; .okButton posted POST /api/model/reports/063907868C474EF0696FBBB7B5DF6D4D/filter/saveAs?showExpressionAs=tree&predicateId=D230AE609F5642A98F2D20C96E1FC8C6 => 200. No Application Error / not-supported dialog. Browse Folders FLD_Dest_001 listed leftover StandaloneUnsupported_s39 Type=Filter overlay /app/filter/B7CA92F04B9FAE8D941C3E9B7E0CD754/3CBB139FF46E42F6982D4509B43D7D68. Header kebab Save All as a Filter also vis enabled (fid report-authoring-filter-panel-save-filter-as); not committed.
## Library FFSQL FILTER exposes only View Filter Filter Data (.view-filter-tab); missing Report Filter chrome is the hide-save-filter pass-path. Do not open the Filter Data kebab.

```text
document.querySelector('.ant-tabs-tab-btn .tab-icon.filter-icon').click();
!!document.querySelector('.view-filter-tab') // true on FFSQL
[...document.querySelectorAll('.qualification-panel-header')].some(e=>/Report Filters/i.test(e.innerText||'')) // false on FFSQL
// Python query contrast: Report Filter + View Filter sub-tabs and .report-filter-container
```

Evidence: RPT_Ffsql_001 FILTER tab has no Report Filter / View Filter sub-tabs. Panel class .view-filter-tab titled Filter Data with plus+kebab; zero .report-filter-container, zero qualification-panel-header 'Report Filters', zero visible Report Filter text. Python query sibling on the same lane had Report Filter + View Filter sub-tabs. Did not open the Filter Data kebab (View Filter). Save as a Filter / Save All as a Filter body text false. Screenshot 006.
## Save All as a Filter of RPT_MixedPred_001 mixed CS-10 tree persists as outer A Group of 6 Qualification containing two Nested Group of 2 (Country OR Revenue; Report-shortcut OR Object-prompt), ops AND OR AND AND OR AND AND, not a flattened A Group of 8 Qualification.

```text
playwright-cli click 'a[data-feature-id=library-item-open][aria-label="Open Mixed Compound Filter_DI"]'
# /app/filter/<proj>/<id> title Mixed Compound Filter_DI
const vis=e=>{const r=e.getBoundingClientRect();return r.width>2&&r.height>2;}
[...document.querySelectorAll('.filter-editor-field-expression')].filter(vis).map(e=>e.getAttribute('aria-label'))
# => ['A Group of 6 Qualification','A Nested Group of 2 Qualification','A Nested Group of 2 Qualification']
[...document.querySelectorAll('button.op,.ant-dropdown-trigger.op')].filter(vis).map(e=>e.innerText.trim())
# => ['AND','OR','AND','AND','OR','AND','AND']
# NOT A Group of 8 Qualification; use aria-labels, not innerText equality (standalone wording is more verbose)
```

Evidence: RPT_MixedPred_001 /edit Save All as a Filter Mixed Compound Filter_DI into FLD_Dest_001 replace-unchecked. POST /api/model/reports/7B7BC2E4E34E3A07FC6762AB047F4DD3/filter/saveAs?showExpressionAs=tree => 200. Browse Folders Open overlay landed /app/filter/B7CA92F04B9FAE8D941C3E9B7E0CD754/6D136316E60F49299E82109E4549E12A title Mixed Compound Filter_DI. Standalone editor: 8 .filter-expression-predicate; exprs aria A Group of 6 Qualification + two A Nested Group of 2 Qualification; ops AND OR AND AND OR AND AND; flattened=false. Kinds: Attribute Qualification Call Center DESC Equals Boston; Attribute Qualification Country DESC Equals USA; Metric Qualification Revenue Greater Than Cost; Metric Qualification Cost Greater Than Profit; Shortcut to a Report RPT_ReportShortcutSrc_001; Shortcut to a Prompt PMT_Object_001; Prompt Qualification Elements of Brand(Attribute elements); Metric Qualification Profit Equals Value (Number). Screenshot 011-cs3-mixed-compound-filter.png.
## Library Report Filter does not hide Save as a Filter or Save All as a Filter on a standalone Shortcut-to-filter report.

```text
const pred=[...document.querySelectorAll('.filter-expression-predicate')].find(p=>p.getAttribute('aria-label')==='Shortcut to a Filter');
pred.querySelector('button.predicate-context-menu').click();
// visible items include Save as a Filter (not hidden, not aria-disabled)
const h=[...document.querySelectorAll('.qualification-panel-header')].find(e=>/Report Filters/i.test(e.innerText||''));
h.querySelector('.clear-all-context-menu-button').click();
// items: Remove All Filters, Save All as a Filter
```

Evidence: RPT_StandaloneFilter_001 /edit FILTER>Report Filter: one Shortcut to a Filter (FLT_NestedPrompt_Region, class predicate_filter_qualification). Qualification overflow items NOT/Create a Set/Edit/Delete/divider/Save as a Filter (fid report-authoring-filter-panel-save-selection-as-filter, menuId SaveFilter, aria-disabled=false). Report Filters kebab items Remove All Filters | Save All as a Filter (fid report-authoring-filter-panel-save-filter-as, menuId SaveFilterAs, aria-disabled=false). Did not click either save item.
## Library Report Filter does not hide Save as a Filter or Save All as a Filter on an MDX report.

```text
const pred=[...document.querySelectorAll('.filter-expression-predicate')].find(p=>/Year 2020/.test((p.innerText||'').replace(/\s+/g,' ')));
pred.querySelector('button.predicate-context-menu').click();
// includes Save as a Filter
const h=[...document.querySelectorAll('.qualification-panel-header')].find(e=>/Report Filters/i.test(e.innerText||''));
h.querySelector('.clear-all-context-menu-button').click();
// includes Save All as a Filter
```

Evidence: mdx-map-year-report FEA00547AC48F410BB611383B0249D89 /edit FILTER>Report Filters: one Attribute Qualification Year 2020. Overflow items NOT/Create a Set/Edit/Delete/divider/Save as a Filter (fid report-authoring-filter-panel-save-selection-as-filter, enabled). Header kebab Remove All Filters | Save All as a Filter (fid report-authoring-filter-panel-save-filter-as, enabled). Did not click save items.
## Subset/cube reports expose Cube Filters, not Report Filters; qualification overflow stays display:none and the kebab omits Save All as a Filter.

```text
document.querySelector('.ant-tabs-tab-btn .tab-icon.filter-icon').click();
const h=[...document.querySelectorAll('.qualification-panel-header')].find(e=>/Cube Filters/i.test(e.innerText||''));
h.querySelector('.clear-all-context-menu-button').click();
// items: ['Remove All Filters'] only — no Save All as a Filter
// overflow: button.predicate-context-menu display:none; do not manufacture from View Filter
```

Evidence: Inventory subset report CDECB1F1A74CC0DBF66DE1960E0D096C /edit FILTER: header is Cube Filters (not Report Filters). Three predicates (Category Books Electronics, Profit Does not equal, Shortcut to a Filter CallCenter=Web). button.predicate-context-menu exists but computed display:none (0x0) even after hover and JS click — no ant-dropdown opened. Cube Filters kebab opened with only Remove All Filters (aria-disabled=true). Save All as a Filter absent. No View Filter subtab.
## Save as a Filter can POST 200 then immediately POST 500 duplicate (8004c747) for the same predicateId/name; the object was already created.

```text
const dlg=[...document.querySelectorAll('.ReactModal__Content.mstr-rc-dialog.report-error-popup')].find(e=>e.offsetHeight>0); const ok=[...dlg.querySelectorAll('button')].find(e=>(e.innerText||'').trim()==='OK'); ok.setAttribute('data-qa-dup-ok','1'); // click OK then Cancel leftover .mstrmojo-SaveAsEditor by leaf text Cancel; oracle the existing filter in FLD_Dest_001 rather than retrying the same name
```

Evidence: Brand overflow Save as a Filter Mixed_BrandPrompt_s35 into FLD_Dest_001 posted filter/saveAs?predicateId=F94FFB2D1B484920A388D3A88D4D03A5 => 200 then the same URL => 500. Application Error catalog 429 appeared; Save Filter dialog stayed open. Dismissed OK, Cancel by leaf text. Existing Mixed_BrandPrompt_s35 oid DB401CA06322405B9DCE3688B8C64BBB owner ai-admin-2 Type=Filter reopened with predCount=1 Prompt Qualification Elements of Brand.
## Standalone filter editor is the CS-10 embedded-metric oracle: hover Metric, Cost. proves the referenced metric is still bound; the in-report card hover may list only the left-hand metric.

```text
const p=document.querySelector('.filter-expression-predicate'); // /app/filter editor, class has no predicate-type-*; p.getAttribute('aria-label')==='Metric Qualification'; [...p.querySelectorAll('.mstr-hover-object')].map(h=>h.getAttribute('aria-label')); // expect Metric, Revenue. and Metric, Cost.  — do not require in-report hover to include Cost
```

Evidence: In-report Metric Qualification 'Revenue Greater than Cost' hover was only Metric, Revenue. Standalone Mixed_MetricEmbed_s35 at /app/filter/.../31FCB87DA3554F49901F11CEA79D87B5 had hover Metric, Revenue. and Metric, Cost. plus verbose text 'Attributes in Revenue level With Revenue Greater Than Cost'. Footer Mixed_MetricEmbed_s35|1 qualification. Cost>Profit standalone similarly hovered Metric, Cost. and Metric, Profit.
## Duplicate-name Save as a Filter is warn-only via .mstr-rc-dialog.report-error-popup (catalog 429), not Confirm Overwrite Yes/No.

```text
const dlg=[...document.querySelectorAll('.ReactModal__Content.mstr-rc-dialog.report-error-popup')].find(e=>e.offsetHeight>0);
// title Application Error; .report-error-message === 'A filter with this name already exists in this folder. Please choose a different name or save it to another folder.'
// dismiss: dlg.querySelector('button.ant-btn.ant-btn-primary') text OK
// NOT Confirm Overwrite Yes/No
```

Evidence: RPT_MultiQual_001 /edit Object Category Save as a Filter named Dup Filter 001 into FLD_DupName_001. POST .../filter/saveAs?showExpressionAs=tree&predicateId=96A0A748D72040278B24DDF751AE6905 => 500. Visible .ReactModal__Content.mstr-rc-dialog.report-error-popup titled Application Error: A filter with this name already exists in this folder. Please choose a different name or save it to another folder. Show Details: IServer Rest Error: 500: (An object with name 'Dup Filter 001' and type 'Filter' already exists in the destination folder.). Confirm Overwrite Yes count 0. Screenshots 010-after-save-click.png 011-warning-show-details.png.
## An unsaved Object Category editor disables Save All as a Filter; playwright-cli click times out as not enabled and does not open Save Filter, which is the skip-replace oracle for an invalid qualification.

```text
playwright-cli click '[data-qa-save-all-unsaved="1"]'  # TimeoutError: element is not enabled; dialog stays closed
# overflow Save as a Filter: ant-dropdown-menu-item-disabled aria-disabled=true while .ant-popover.qualification-panel-popover is open
```

Evidence: RPT_MultiQual_001 /edit FILTER Report Filter Object Category overflow Edit, right-panel Value 1->2, Done enabled but unclicked. Report Filters kebab Save All as a Filter vis aria-disabled=true disabled=true color rgba(0,0,0,0.25). playwright-cli click '[data-qa-save-all-unsaved=1]' timed out 5000ms: locator resolved to li.ant-dropdown-menu-item-disabled but 'element is not enabled'. After timeout .mstrmojo-SaveAsEditor still absent, qualification popover still open. Object Category overflow Save as a Filter also aria-disabled=true. Screenshots 008 009 010.
## Save All as a Filter still defaults Save in to Shared Filters immediately after a successful FLD_Dest_001 save in the same session; omit FLD_Dest_001 and Cancel by leaf text to avoid a replace-shortcut swap.

```text
const tt=document.querySelector('.mstrmojo-SaveAsEditor .mstrmojo-OB-titleTable');
[...tt.querySelectorAll('*')].filter(e=>e.children.length===0&&(e.textContent||'').trim()&&e.offsetHeight>0).map(e=>(e.textContent||'').replace(/\u00a0/g,' ').trim());
# expect ['Save in','Shared Filters'] even after prior FLD_Dest_001 Save All; do not .okButton with replace checked
```

Evidence: After Save All as a Filter InvalidSwap_s41 into FLD_Dest_001 (replace unchecked, POST filter/saveAs 200), the next Save All as a Filter in the same editor still opened Save in visible leaves ['Save in','Shared Filters'] with FLD_Dest_001 as a child row, not Save in FLD_Dest_001. Replace wrap shown aria-checked false then toggled true. Up One Level click left Save in Shared Filters. Cancel by .mstrmojo-Button-text Cancel (.cancelButton absent, native button count 0) closed the dialog with no second saveAs. Screenshot 011 012.
## Qualification overflow still lists NOT / Create a Set / Edit / Delete, then a 1px Divider, then Save as a Filter last.

```text
const vis=el=>{const r=el.getBoundingClientRect(); const s=getComputedStyle(el); return r.width>0&&r.height>=0&&s.visibility!=='hidden'&&s.display!=='none';}; const ul=document.querySelector('.ant-dropdown:not(.ant-dropdown-hidden) ul.ant-dropdown-menu'); [...ul.children].map(e=>({t:(e.innerText||'').trim(), role:e.getAttribute('role'), cls:e.className, h:e.getBoundingClientRect().height})); // kids: NOT, Create a Set, Edit, Delete, {role:separator, cls:ant-dropdown-menu-item-divider, h:1}, Save as a Filter
```

Evidence: RPT_MultiQual_001 /edit FILTER Report Filter Object Category overflow. ul.ant-dropdown-menu children: NOT, Create a Set, Edit, Delete, li.ant-dropdown-menu-item-divider[role=separator] 101x1 at y=475, Save as a Filter last (fid report-authoring-filter-panel-save-selection-as-filter, menuId suffix SaveFilter). Divider height is 1px; a vis filter of height>2 drops it.
## A 500 on filter/saveAs closes the Save Filter dialog and shows Application Error 'Report cannot be opened. This report type is not supported.'; Show Details is Internal Server Error.

```text
const dlg=[...document.querySelectorAll('.ReactModal__Content.mstr-rc-dialog.report-error-popup')].find(e=>e.offsetHeight>0); const btn=[...dlg.querySelectorAll('button')].find(e=>(e.innerText||'').trim()==='Show Details'); btn.setAttribute('data-qa-show-details','1'); // click then OK; leftover .mstrmojo-SaveAsEditor is already gone
```

Evidence: After injected 500 on filter/saveAs, .mstrmojo-SaveAsEditor closed (saveOpen=false). Visible .ReactModal__Content.mstr-rc-dialog.report-error-popup text: Application Error Report cannot be opened. This report type is not supported. Show Details BUTTON expanded sibling text Internal Server Error. OK dismissed the popup. Duplicate-name 8004c747 leaves the Save Filter dialog open; this 500 path does not.
## Save as a Filter persist is POST /api/model/reports/<id>/filter/saveAs?showExpressionAs=tree&predicateId=, not POST /api/model/filters. Intercepting **/api/model/filters* matches zero requests.

```text
playwright-cli route '**/api/model/reports/**/filter/saveAs*' --status=500 --content-type=application/json --body='{"code":"ERR001","message":"Internal Server Error"}'
```

Evidence: Save as a Filter PersistFail_s44 from Object Category on RPT_MultiQual_001 posted POST /api/model/reports/19428C7F7D4AD9C7738449A11C7E973A/filter/saveAs?showExpressionAs=tree&predicateId=5A8D234D4B4F4453837EDF0D1E09E421 => 500. CLI route **/api/model/filters* was also installed; no /api/model/filters request fired.
## Library Save Filter As cannot omit Save in in the UI: the combo always shows a folder (default Shared Filters), Up One Level is disabled at that root, and an unmatched folder search leaves Save in unchanged.

```text
const vis=e=>{const r=e.getBoundingClientRect(); const s=getComputedStyle(e); return r.width>0&&r.height>0&&s.visibility!=='hidden'&&s.display!=='none';};
const tt=document.querySelector('.mstrmojo-SaveAsEditor .mstrmojo-OB-titleTable');
[...tt.querySelectorAll('*')].filter(e=>e.children.length===0&&(e.textContent||'').trim()&&vis(e)).map(e=>(e.textContent||'').replace(/\u00a0/g,' ').trim());
# => ['Save in','Shared Filters']
# Up: .mstrmojo-OBListItemIcon.up.disabled
# do NOT click Save with a unique name while Save in is still Shared Filters — that would create the object
```

Evidence: RPT_MultiQual_001 /edit Save as a Filter .mstrmojo-SaveAsEditor. Visible Save in leaves ['Save in','Shared Filters']. Up One Level class disabled. Navigator roots only Shared Filters / Shared Reports / My Reports / My Objects. Search ZZZ_NoSuchFolder_s43 listed (Empty) but currentFolder.did stayed CA2E76087685440FBB15F6374E9A3968 Shared Filters.
## Save as a Filter with a blank name is rejected client-side by .mstrd-MessageBox 'Please enter a name.' and does not POST filter/saveAs.

```text
playwright-cli fill 'input.mstrmojo-SaveAsEditor-nameInput' ''
playwright-cli click '.mstrmojo-SaveAsEditor .mstrmojo-Button.okButton'
# oracle: .mstrd-MessageBox-title === 'Please enter a name.'
# dismiss: .mstrd-ActionLinkContainer text OK
# no POST .../filter/saveAs
```

Evidence: Cleared input.mstrmojo-SaveAsEditor-nameInput then clicked .okButton. Dialog stayed open. .mstrd-MessageBox-title 'Please enter a name.' body also 'The name cannot contain the following characters " \ [ ].' Dismiss OK via .mstrd-ActionLinkContainer. No POST filter/saveAs in the network buffer for this click.
## Save as a Filter with currentFolder omitted POSTs filter/saveAs 400; details read The destination folder ID 'null' is invalid and no filter object is created.

```text
const ob=[...Object.values(mstrmojo.all)].find(w=>w&&w.scriptClass==='mstrmojo.SaveAsObjectBrowser');
ob.currentFolder=null;
playwright-cli click '.mstrmojo-SaveAsEditor .mstrmojo-Button.okButton'
# POST .../filter/saveAs?... => 400
# .report-error-popup details: The destination folder ID 'null' is invalid.
# Show Details is the child BUTTON, not .report-error-details wrapper
```

Evidence: saveAs() reads folderId from ob.currentFolder?.did with no required-folder check. Setting SaveAsObjectBrowser.currentFolder=null then clicking .okButton posted POST /api/model/reports/19428C7F7D4AD9C7738449A11C7E973A/filter/saveAs?showExpressionAs=tree&predicateId=AAF98B84658541868B01C643D0151473 => 400. .report-error-popup Show Details: The destination folder ID 'null' is invalid. Dialog closed. OmitDest_s43 absent from FLD_Dest_001 and committed search.
## Save as a Filter with a non-existent folderId POSTs filter/saveAs 500 'The object does not exist in the metadata' and leaves no filter object; unmatched Save-in search is not the same as submitting an invalid folderId.

```text
const ob=[...Object.values(mstrmojo.all)].find(w=>w&&w.scriptClass==='mstrmojo.SaveAsObjectBrowser');
ob.currentFolder={did:'11111111111111111111111111111111', n:'ZZZ_NoSuchFolder_s43', t:8};
playwright-cli click '.mstrmojo-SaveAsEditor .mstrmojo-Button.okButton'
# POST .../filter/saveAs => 500; details 'The object does not exist in the metadata.'
# dialog may stay open; a leftover mojoAlert can intercept Show Details
```

Evidence: Set currentFolder.did='11111111111111111111111111111111' n='ZZZ_NoSuchFolder_s43' name InvalidFolder_s43 then .okButton. POST filter/saveAs => 500. .report-error-popup already showed 'The object does not exist in the metadata.' Dialog stayed open. Search ZZZ_NoSuchFolder_s43 earlier listed (Empty) without changing Save in. InvalidFolder_s43 absent from Global Search and FLD_Dest_001.
## Save as a Filter after clearing HttpOnly JSESSIONID/iSession POSTs filter/saveAs 401 and hard-redirects to /auth/ui/loginPage; no session-expired dialog and no partial filter.

```text
playwright-cli cookie-delete JSESSIONID; playwright-cli cookie-delete iSession;
playwright-cli click '.mstrmojo-SaveAsEditor .mstrmojo-Button.okButton'
# POST .../filter/saveAs => 401; POST /api/auth/logout => 401
# location /MicroStrategyLibrary/auth/ui/loginPage ; #loginForm present
# div.mstr-session-expired-dialog === null
```

Evidence: With Save Filter dialog open (name AuthFail_s43, currentFolder Shared Filters), playwright-cli cookie-delete JSESSIONID then iSession. Click .okButton posted POST .../filter/saveAs?... => 401 then POST /api/auth/logout => 401. Tab navigated to /MicroStrategyLibrary/auth/ui/loginPage title Log in - Library, #loginForm present. document.querySelector('div.mstr-session-expired-dialog') was not shown. AuthFail_s43 not in Global Search or FLD_Dest_001 after re-login.
## Empty Report Filters placeholder is .qualification-innr-container-empty-placeholder; plus and kebab stay visible with cardCount===0.

```text
const vis=el=>{const r=el.getBoundingClientRect(); const s=getComputedStyle(el); return r.width>0&&r.height>0&&s.visibility!=='hidden'&&s.display!=='none';};
const h=[...document.querySelectorAll('.qualification-panel-header')].find(e=>/Report Filters/i.test(e.innerText||''));
const plus=h.querySelector('.new-qualification-button');
const kebab=h.querySelector('.clear-all-context-menu-button');
const ph=document.querySelector('.qualification-innr-container-empty-placeholder');
const cards=[...document.querySelectorAll('.report-filter-container .qualification-card')].filter(vis);
// empty oracle: cards.length===0 && vis(plus) && vis(kebab) && /Drag an attribute, metric, filter, prompt, or report/i.test(ph&&ph.innerText||'')
```

Evidence: RPT_EmptyFilter_001 /edit FILTER > Report Filter. Zero .qualification-card / .mstrd-Capsules / .filter-expression-predicate. Header plus .new-qualification-button aria-label=Add display:flex vis 18x18 wrapping .single-icon-common-add-outline. Kebab .ant-dropdown-trigger.clear-all-context-menu-button vis 4x12. Empty copy lives on DIV.qualification-innr-container-empty-placeholder: 'Drag an attribute, metric, filter, prompt, or report from the object panel or click to create a new filter.' Screenshots 004-report-filters-empty-header.png 005-report-filters-container-crop.png.
## Library report FILTER Report Filter / View Filter sub-tabs are .tab-view-tab (active=.tab-view-tab.active), not .mstrd-MenuItem.

```text
document.querySelector('.ant-tabs-tab-btn .tab-icon.filter-icon').click();
const tabs=[...document.querySelectorAll('.tab-view-container .tab-view-tab')].map(e=>({t:(e.innerText||'').trim(), active:e.classList.contains('active')}));
// => [{t:'Report Filter', active:true},{t:'View Filter', active:false}]
// do NOT query .mstrd-MenuItem (0 on a normal report)
```

Evidence: On RPT_EmptyFilter_001 /edit after JS click of .ant-tabs-tab-btn .tab-icon.filter-icon, Report Filter vs View Filter are DIV.tab-view-tab inside .tab-view-container (active class on Report Filter). .mstrd-MenuItem count 0. Text is .tab-view-text. Cube-filter docs that use .mstrd-MenuItem miss these sub-tabs.
## Library Report Filter ant-dropdown menus (qualification overflow and Report Filters kebab) close on Escape; the mstrmojo dashboard-editor Escape-no-op rule does not apply here.

```text
playwright-cli click '[data-qa-cat-menu="1"]'
# items: NOT / Create a Set / Edit / Delete / Save as a Filter
playwright-cli press Escape
# openMenus -> 0; then tag .clear-all-context-menu-button and click; press Escape again
```

Evidence: On RPT_MultiQual_001 /edit FILTER Report Filter, playwright-cli press Escape closed the Object Category qualification overflow ant-dropdown (openMenus 1->0) and later closed the Report Filters header kebab ant-dropdown. Did not click Save as a Filter or Save All as a Filter. Contrast: mstrmojo dashboard editor menus do not close on Escape.
## Plan catalog ids 16752/16753 resolve live as Save as a Filter / Save All as a Filter on Library en-IE; leftover keys are absent and persistence is the m2021 mstrmojo Save Filter editor.

```text
const pred=[...document.querySelectorAll('.filter-expression-predicate')].find(p=>/Object Category/.test(p.innerText||'')); pred.querySelector('button.predicate-context-menu').setAttribute('data-qa-cat-menu','1'); // click then last item text 'Save as a Filter' fid report-authoring-filter-panel-save-selection-as-filter
const h=[...document.querySelectorAll('.qualification-panel-header')].find(e=>/Report Filters/i.test(e.innerText||'')); h.querySelector('.clear-all-context-menu-button').setAttribute('data-qa-rf-kebab','1'); // click then 'Save All as a Filter' fid report-authoring-filter-panel-save-filter-as
```

Evidence: RPT_MultiQual_001 /edit FILTER Report Filter, html lang=en-IE. Object Category overflow last item text Save as a Filter, data-feature-id=report-authoring-filter-panel-save-selection-as-filter, data-menu-id suffix SaveFilter. Report Filters kebab item Save All as a Filter, data-feature-id=report-authoring-filter-panel-save-filter-as, data-menu-id suffix SaveFilterAs. leftoverKeys false (no saveSelectionAsFilterContextMenuOption-key / saveFilterAsContextMenuOption-key / duplicateFilter-key / raw 16752 / 16753). Save All opened .mstrmojo-SaveAsEditor titled Save Filter (role=dialog 0), name New Filter, Save in Shared Filters, replace-shortcut shown unchecked. Cancelled without persist.
## CS-1 re-check: Library Save Filter still defaults Save in to Shared Filters (Public Objects > Filters alias), not the design folder Public Filters.

```text
const vis=e=>{const r=e.getBoundingClientRect(); const s=getComputedStyle(e); return r.width>0&&r.height>0&&s.visibility!=='hidden'&&s.display!=='none';}; const tt=document.querySelector('.mstrmojo-SaveAsEditor .mstrmojo-OB-titleTable'); [...tt.querySelectorAll('*')].filter(e=>e.children.length===0&&(e.textContent||'').trim()&&vis(e)).map(e=>(e.textContent||'').replace(/\u00a0/g,' ').trim()); // => ['Save in','Shared Filters']
```

Evidence: RPT_MultiQual_001 /edit FILTER Object Category overflow Save as a Filter AND Report Filters kebab Save All as a Filter both opened .mstrmojo-SaveAsEditor with visible .mstrmojo-OB-titleTable leaves ['Save in','Shared Filters'] before any folder click. Lower OBList children ALO/ASU/an earlier run/FLD_Dest_001/FLD_DupName_001. isPublicFilters=false. Screenshot 006-save-as-filter-default-save-in.png.
## Library Save Filter Saving overlay is not holdable at playwright-cli cadence; okButton completes saveAs 200 and closes the dialog before Cancel can fire.

```text
playwright-cli click '.mstrmojo-SaveAsEditor .mstrmojo-Button.okButton'; playwright-cli --raw eval '() => ({saveOpen:!!(document.querySelector(".mstrmojo-SaveAsEditor")&&document.querySelector(".mstrmojo-SaveAsEditor").offsetHeight>0), saving:/Saving/.test(document.body.innerText||"")})' // saveOpen false, toast Filter saved successfully
```

Evidence: After duplicate warning, leftover Save Filter was cancelled. Reopened Save as a Filter named Cancel_Spinner_s46b, Save in Shared Filters. playwright-cli click .okButton then immediate screenshot/eval: savingLeaves=[], wait=[], saveOpen=false, toast Filter saved successfully. POST .../filter/saveAs?predicateId=A515AAE58D564FE0A583997326D1CC9F => 200. Cancel tag already gone. Object listed in Public Objects > Filters then deleted via item-info More options Delete.
## an earlier run frontend NFR checklists for keyboard, focus, announcement, and contrast are unfilled Engineering Design Template placeholders; do not invent those oracles from Library Save as a Filter.

```text
# null/null a11y NFR unit — do not open Library, Workstation, or mobile
# Do not launch axe / keyboard-walk / contrast tools
# Do not drive Library Save as a Filter to manufacture a11y oracles
# Source: confluence_design_an earlier run.md §7–§8
#   Frontend §3 (Security through Infrastructure Cost) and §5 Discussion are unfilled template placeholders
#   §3.1–§3.15 NFRs contain only Engineering Design Template prompts / incomplete checkbox IDs
# Lens locale-accessibility-resilience: Accessibility, responsive, and numeric resilience budgets are unfilled frontend NFR placeholders
```

Evidence: confluence_design_an earlier run.md §7–§8: Frontend §3 (Security through Infrastructure Cost) and §5 Discussion are unfilled template placeholders; §3.1–§3.15 NFRs contain only Engineering Design Template prompts or incomplete checkbox IDs with no feature-specific statements. qa_plan_input.md Accessibility layer and lens locale-accessibility-resilience name keyboard, focus, announcement, and contrast as unfilled frontend NFR placeholders. This unit did not open Library/Workstation/mobile and did not launch an a11y audit.
## Save as a Filter on a paused Library report is metadata-only: filter/saveAs 200 creates the Filter without executing the report grid.

```text
playwright-cli click '.mstrmojo-SaveAsEditor .mstrmojo-Button.okButton'; // POST .../filter/saveAs?predicateId= => 200 type:create; then eval paused headings + performance instances without excludeData=true === []
```

Evidence: RPT_MultiQual_001 /edit Data Retrieval Paused. Object Category overflow Save as a Filter named MetaOnly_s55 into FLD_Dest_001. POST /api/model/reports/19428C7F7D4AD9C7738449A11C7E973A/filter/saveAs?showExpressionAs=tree&predicateId=B8665D908DCD4411B61A7D73794F5310 => 200 body {"type":"create","name":"MetaOnly_s55","destinationFolderId":"4B9CB7BE6A4E7183691BD6A3BE300E69"}. After save: still Data Retrieval Paused, resume visible, reexecNav false, non-excludeData instance URLs 0. FLD_Dest_001 listed MetaOnly_s55 Type=Filter; /app/filter/B7CA92F04B9FAE8D941C3E9B7E0CD754/04BD885906E74D71B6202DFC8BB5A760 footer MetaOnly_s55|1 qualification Object Category ID Equals 1.
## Save as a Filter / Save All as a Filter hide on subset, Python query, and Freeform SQL, but remain visible and enabled on standalone-filter and MDX reports.

```text
const vis=el=>{const r=el.getBoundingClientRect(); const s=getComputedStyle(el); return r.width>0&&r.height>=0&&s.visibility!=='hidden'&&s.display!=='none';};
document.querySelector('.ant-tabs-tab-btn .tab-icon.filter-icon').click();
const rf=[...document.querySelectorAll('.qualification-panel-header')].find(e=>/Report Filters/i.test(e.innerText||''));
const cube=[...document.querySelectorAll('.qualification-panel-header')].find(e=>/Cube Filters/i.test(e.innerText||''));
// hide oracle is absence, not aria-disabled. Do not open View Filter kebab.
const ul=document.querySelector('.ant-dropdown:not(.ant-dropdown-hidden) ul.ant-dropdown-menu');
[...ul.children].map(e=>({t:(e.innerText||'').trim(), fid:(e.querySelector('[data-feature-id]')||e).getAttribute('data-feature-id'), disabled:e.classList.contains('ant-dropdown-menu-item-disabled')}));
```

Evidence: Covering unit trc_44c82808 on tec-l-1183620 Library /edit. Standalone RPT_StandaloneFilter_001 oid 063907868C474EF0696FBBB7B5DF6D4D overflow last item Save as a Filter fid report-authoring-filter-panel-save-selection-as-filter enabled; kebab Save All as a Filter fid report-authoring-filter-panel-save-filter-as enabled. MDX mdx-map-year-report FEA00547AC48F410BB611383B0249D89 same enabled items on Year 2020 overflow and Report Filters kebab. Subset CDECB1F1A74CC0DBF66DE1960E0D096C Cube Filters kebab kids=['Remove All Filters'] aria-disabled=true, overflow display:none. Python 5B5AA61D2241D115F3A969894BFB00B1 empty Report Filters kebab kids=['Remove All Filters'] only, overflowCount=0. FFSQL E023DE9E0F41F7072038AC8F3C7E8E76 FILTER is Filter Data/.view-filter-tab only, no Report Filters header; did not open View Filter kebab.
## Leftover Object Category Filter_DI in FLD_Dest_001 makes covering-unit Save as a Filter of that canonical name warn-only 8004c747; dismiss OK, Cancel leftover Save Filter, and oracle the existing standalone filter instead of retrying the same name.

```text
const dlg=[...document.querySelectorAll('.ReactModal__Content.mstr-rc-dialog.report-error-popup')].find(e=>e.offsetHeight>0); const ok=[...dlg.querySelectorAll('button')].find(e=>(e.innerText||'').trim()==='OK'); ok.setAttribute('data-qa-dup-ok','1'); // click OK then Cancel leftover .mstrmojo-SaveAsEditor by leaf text Cancel; tab-new /app/filter/<proj>/BC6982783A69430DB453AD1ECD70D6DD; oracle predCount===1 && aria Attribute Qualification && /Object Category ID Equals 1/
```

Evidence: RPT_MultiQual_001 /edit Object Category overflow Save as a Filter named Object Category Filter_DI into FLD_Dest_001 posted POST .../filter/saveAs?showExpressionAs=tree&predicateId=EBBC02F3AF8A42B5B822DDD01FEAC465 => 500. Application Error catalog 429. Existing Object Category Filter_DI Type=Filter overlay /app/filter/B7CA92F04B9FAE8D941C3E9B7E0CD754/BC6982783A69430DB453AD1ECD70D6DD reopened with predCount=1 Attribute Qualification Object Category ID Equals 1; Object Owner and Object Status absent.
## Save as a Filter persist body uses userComments (not description); Library item-info description stays empty after a comment-bearing saveAs 200.

```text
playwright-cli network --filter saveAs --request-body
# POST .../filter/saveAs?...&predicateId=... => 200
# body: {type:'create', name:'<n>', destinationFolderId:'<fld>', userComments:'<comment>'}
# CS-3: folder .ag-cell[col-id=description] === '' ; item-info library-item-info-edit-description aria-label Add description
```

Evidence: Object Category Save as a Filter named 过滤器_s53 into FLD_Dest_001 with User Comments ユーザーコメント_s53 posted POST /api/model/reports/19428C7F7D4AD9C7738449A11C7E973A/filter/saveAs?showExpressionAs=tree&predicateId=8CCAF7BD281348299443B0434329BF10 => 200 body {"type":"create","name":"过滤器_s53","destinationFolderId":"4B9CB7BE6A4E7183691BD6A3BE300E69","userComments":"ユーザーコメント_s53"}. Reopen at /app/filter/.../4233D6CE4B1F4A84A9B6A64A5CF4E36C title 过滤器_s53. Browse Folders FLD_Dest_001 row description cell empty; item-info Add description (no ユーザーコメント_s53). User Comments are not object description.
## Covering CS-1: Save as a Filter still defaults Save in to Shared Filters (Public Objects > Filters alias), not the operator-override closed oracle Public Filters.

```text
const vis=e=>{const r=e.getBoundingClientRect(); const s=getComputedStyle(e); return r.width>0&&r.height>0&&s.visibility!=='hidden'&&s.display!=='none';};
const d=document.querySelector('.mstrmojo-SaveAsEditor');
const tt=d.querySelector('.mstrmojo-OB-titleTable');
[...tt.querySelectorAll('*')].filter(e=>e.children.length===0&&(e.textContent||'').trim()&&vis(e)).map(e=>(e.textContent||'').replace(/ /g,' ').trim());
# observed: ['Save in','Shared Filters']  — not ['Save in:','Public Filters']
# do NOT querySelector('.mstrmojo-DropDownButton-iconNode') (first node is hidden 'Grid')
```

Evidence: an earlier run covering unit scenario-59 / trc_5e26045a on tec-l-1183620 Library 26.x. Object Category overflow Save as a Filter opened .mstrmojo-SaveAsEditor titled Save Filter before any folder click. Visible .mstrmojo-OB-titleTable leaves ['Save in','Shared Filters'] (no colon). Visible .mstrmojo-DropDownButton-iconNode text Shared Filters. Lower OBList children ALO, ASU, an earlier run, Customer Analysis Filters, FLD_Dest_001 (Public Objects > Filters listing). isPublicFilters=false isFldDest=false. Screenshot 006-save-as-filter-dialog.png. Lane had not committed Save as a Filter in this unit (Cancel only).
## Empty Report Filters header plus is .new-qualification-button, not .icon-pnl_add-new (absent until a qualification panel is open).

```text
const h=[...document.querySelectorAll('.qualification-panel-header')].find(e=>/Report Filters/i.test(e.innerText||'')); const plus=h.querySelector('.new-qualification-button'); const kebab=h.querySelector('.clear-all-context-menu-button');
```

Evidence: RPT_EmptyFilter_001 /edit FILTER>Report Filter: cardCount=0 predCount=0; header plus is .new-qualification-button aria-label=Add display:flex vis 18x18; .icon-pnl_add-new exists=false; kebab .clear-all-context-menu-button vis 4x12; placeholder .qualification-innr-container-empty-placeholder.
## On empty Report Filters and an unsaved in-progress qualification, Save as a Filter and Save All as a Filter stay visible but aria-disabled=true; they do not hide.

```text
const ul=document.querySelector('.ant-dropdown:not(.ant-dropdown-hidden) ul.ant-dropdown-menu'); [...ul.children].map(e=>({t:(e.innerText||'').trim(), disabled:e.classList.contains('ant-dropdown-menu-item-disabled'), aria:e.getAttribute('aria-disabled')}));
```

Evidence: Empty RPT_EmptyFilter_001 kebab kids=['Remove All Filters','Save All as a Filter'] both ant-dropdown-menu-item-disabled aria-disabled=true vis 26px fid report-authoring-filter-panel-save-filter-as; overflowCount=0. Unsaved Object Category Edit ID 1->2 popover open: overflow Save as a Filter vis disabled fid report-authoring-filter-panel-save-selection-as-filter; kebab Save All as a Filter vis disabled color rgba(0,0,0,0.25). Hide oracle is absence not aria-disabled.
## Save Filter dialog .mstrmojo-DropDownButton-iconNode uniquely reads Save in (no Grid combo); a single click on FLD_Dest_001 sets it.

```text
const vis=e=>{const r=e.getBoundingClientRect(); const s=getComputedStyle(e); return r.width>0&&r.height>0&&s.visibility!=='hidden'&&s.display!=='none';}; const d=document.querySelector('.mstrmojo-SaveAsEditor'); [...d.querySelectorAll('.mstrmojo-DropDownButton-iconNode')].filter(vis).map(e=>(e.textContent||'').replace(/ /g,' ').trim()); // ['Shared Filters'] then after single mousemove/mousedown/mouseup on FLD_Dest_001: ['FLD_Dest_001']
```

Evidence: Save as a Filter .mstrmojo-SaveAsEditor on RPT_MultiQual_001 had visible .mstrmojo-DropDownButton-iconNode text Shared Filters then FLD_Dest_001 after a single real-pointer click on .mstrmojo-OBListItemText FLD_Dest_001. titleTable visible leaves matched ['Save in','Shared Filters'] then ['Save in','FLD_Dest_001']. No Grid type combo exists on this Save Filter dialog, so iconNode is unique to Save in here (unlike report File>Save As).
## an earlier run Modeling Service save-as/replace (PR-6478/PR-6506) is an unsupported-execution-unit; user create is the only in-scope write and must not be substituted by a modeling API call.

```text
# null/null modeling save-as unit — do not open Library or Workstation
# Do not call Modeling Service save-as or replace as a user action
# In-scope write: Library/Workstation user create (Save as a Filter / Save All as a Filter) on Library shards
# Source: qa_plan_input.md Named-coordinate closures
#   Exclude modeling save-as as unsupported-execution-unit
#   User create is the only in-scope write; modeling replace is not a user action
# Change-impact: PR-6478 / PR-6506 Modeling Service API merged oos reason not-this-feature
# WDIO: Modeling is not Library; qa-wdio-author authors Library WDIO only
```

Evidence: qa_plan_input.md Named-coordinate closures: Exclude modeling save-as as unsupported-execution-unit. Do not execute modeling save-as as a user execution unit. User create is the only in-scope write; modeling replace is not a user action (unsupported-execution-unit, not-this-feature). Change-impact: PR-6478 and PR-6506 Modeling Service API are merged oos named-coordinate-drops with reason not-this-feature. Lens provider-consumer-atomicity: User authoring is type create only. WDIO matrix: Modeling is not Library. This unit did not open Library/Workstation and did not call a Modeling Service save-as or replace API.
## Save All as a Filter shows Replace Report Filter with a shortcut; one-qualification Save as a Filter hides the same wrap via display:none. Probe wrap visibility, not querySelector existence or [role=dialog].

```text
const wrap=document.querySelector('.mstrmojo-SaveAsEditor .mstrmojo-CheckBox.mstrmojo-replaceFilter-checkbox'); const shown=!!(wrap&&getComputedStyle(wrap).display!=='none'&&wrap.getBoundingClientRect().width>0); // Save All: shown true 418x18; Save as a Filter: wrap exists, shown false. Cancel: [...document.querySelector('.mstrmojo-SaveAsEditor').querySelectorAll('.mstrmojo-Button-text')].find(e=>e.textContent.trim()==='Cancel')
```

Evidence: RPT_MultiQual_001 /edit FILTER>Report Filter. Save All as a Filter .mstrmojo-SaveAsEditor wrap SPAN.mstrmojo-CheckBox.mstrmojo-replaceFilter-checkbox display=block vis 418x18 aria-checked=false label Replace Report Filter with a shortcut to this one. One-qualification Save as a Filter from Object Category overflow: same wrap exists wrapCount=1 but display=none rect 0x0 shown=false; editor innerText has no Replace string; [role=dialog]=0 both times. Cancel is .mstrmojo-Button-text Cancel (.cancelButton count 0, native button 0). Header plus beside kebab is .new-qualification-button not .icon-pnl_add-new.
## Leftover 3 Filters_DI in FLD_Dest_001 makes covering-unit Save All as a Filter of that canonical name warn-only 8004c747; dismiss OK, Cancel leftover Save Filter, and oracle the existing standalone filter instead of retrying the same name.

```text
const dlg=[...document.querySelectorAll('.ReactModal__Content.mstr-rc-dialog.report-error-popup')].find(e=>e.offsetHeight>0); const ok=[...dlg.querySelectorAll('button')].find(e=>(e.innerText||'').trim()==='OK'); ok.setAttribute('data-qa-dup-ok','1'); // click OK then Cancel leftover .mstrmojo-SaveAsEditor by leaf text Cancel; oracle a[data-feature-id=library-item-open][aria-label='Open 3 Filters_DI'] href /app/filter/<proj>/C8FBA2BB0AF44ED587F33AEDD077FE3A; predCount===3 && ops AND AND && aria A Group of 3 Qualification
```

Evidence: an earlier run scenario-65 covering unit. Browse Folders FLD_Dest_001 already listed leftover 3 Filters_DI Type=Filter overlay /app/filter/B7CA92F04B9FAE8D941C3E9B7E0CD754/C8FBA2BB0AF44ED587F33AEDD077FE3A. Save All as a Filter named 3 Filters_DI into FLD_Dest_001 (replace unchecked) posted POST .../filter/saveAs?showExpressionAs=tree => 500. Application Error catalog 429: A filter with this name already exists in this folder. Show Details: IServer Rest Error: 500: (An object with name '3 Filters_DI' and type 'Filter' already exists in the destination folder.). Confirm Overwrite Yes count 0. Dismissed OK, Cancel leftover Save Filter. CS-3 reopen of existing 3 Filters_DI showed predCount=3 Attribute Qualification Object Owner/Category/Status ID Equals 1 AND-joined.
## On a populated Report Filters header the plus is .new-qualification-button, not .icon-pnl_add-new; the kebab .clear-all-context-menu-button still sits beside that plus.

```text
const h=[...document.querySelectorAll('.qualification-panel-header')].find(e=>/Report Filters/i.test(e.innerText||'')); const plus=h.querySelector('.new-qualification-button'); const kebab=h.querySelector('.clear-all-context-menu-button'); // plus vis 18x18; kebab vis 4x12; h.querySelector('.icon-pnl_add-new') is null until a qualification panel is open
```

Evidence: an earlier run scenario-65 RPT_MultiQual_001 /edit FILTER > Report Filters with three saved quals. Header plus vis true is .new-qualification-button (aria-label=Add). .icon-pnl_add-new vis=false / absent on the header. Kebab .clear-all-context-menu-button vis 4x12 beside the plus. Scenario notes that say kebab beside .icon-pnl_add-new miss the populated-header plus class.
## an earlier run API type replace is not-this-feature; replace-request fields are unused and user create is the only in-scope write. Do not POST type:replace against a filter as a Library/Workstation user action.

```text
# null/null type-replace unit — do not open Library or Workstation
# Do not send a type-replace request against a filter
# In-scope write: Library/Workstation user create (Save as a Filter / Save All as a Filter) on Library shards
# Source: qa_plan_input.md Named-coordinate closures
#   Exclude type replace as not-this-feature
#   Replace-request fields are unused; user create is the only in-scope write
# Residual: unused type replace (go/no-go); open client 672/1710/24746 API type replace is not evidence
# Do not treat type replace as a Library/Workstation user action
```

Evidence: qa_plan_input.md Named-coordinate closures: Exclude type replace as not-this-feature. Do not treat type replace as an in-scope user action. Replace-request fields are unused; user create is the only in-scope write (not-this-feature). Lens provider-consumer-atomicity and release-governance both name this exclusion. Residual go/no-go: unused type replace. Open client 672/1710/24746 WDIO column is API type replace and is not evidence of a live user action. coverage_execution_manifest.json check fe2fcb23: action Do not treat type replace as an in-scope user action. This unit did not open Library/Workstation and did not send a type-replace request against a filter.
## an earlier run Developer-Report consumption is not_applicable (not-this-feature); it is not a delivery host and must not be opened or substituted with Library consumption.

```text
# null/null Developer-Report consumption unit — do not open Developer or Library as a stand-in
# Do not execute Developer-Report/consumption as a host
# Developer-Report consumption is not_applicable (not-this-feature)
# Do not invent a Developer consumption pass relation
# Source: qa_plan_input.md Named-coordinate closures
#   Exclude Developer-Report consumption as not-this-feature
# Out of scope: trc_3f8dec37 at Developer-Report/consumption
# qa_clarification_closure.json: covering_kind=out_of_scope, applicability not_applicable
# Lens legacy-route-configuration: Developer-Report consumption is not a delivery host
```

Evidence: qa_plan_input.md Named-coordinate closures: Exclude Developer-Report consumption as not-this-feature. Do not execute Developer-Report/consumption as a host. Developer-Report consumption is not_applicable (not-this-feature). Out of scope: trc_3f8dec37 at Developer-Report/consumption. qa_clarification_closure.json trc_3f8dec37 covering_kind=out_of_scope, applicability decision=not_applicable. Lens legacy-route-configuration: Developer-Report consumption is not a delivery host. This unit did not open Developer or Developer-Report/consumption and did not open library.default.url as a stand-in. Did not invent a Developer consumption pass relation.
## an earlier run Developer-Report/authoring is not a delivery host; Developer is setup and comparison only and must not be scored with an equality, subset, or superset pass relation.

```text
# null/null Developer-Report authoring unit — do not open Developer or Library as a stand-in
# Do not score this unit in Developer
# Developer authoring is setup and comparison only (not-this-feature)
# Do not invent a Developer equality, subset, or superset pass relation
# OOS: trc_131d32ad at Developer-Report/authoring (applicability not_applicable)
# Draft capability-matrix-developer-88fa0d75 is UNREVIEWED — not a pass relation
# In-scope write: Library Save as a Filter of a Developer-embedded source (RPT_DevEmbedded_001 / Product sales1) on Library shards
# Source: qa_plan_input.md Named-coordinate closures
#   Exclude Developer-Report authoring as a delivery host
# Lens: legacy-route-configuration
```

Evidence: qa_plan_input.md Named-coordinate closures: Exclude Developer-Report authoring as a delivery host. Do not treat Developer-Report/authoring as a delivery host. Developer authoring is setup and comparison only (not-this-feature). Do not invent a Developer equality, subset, or superset pass relation. Out of scope: trc_131d32ad at Developer-Report/authoring. capability-matrix-developer-88fa0d75 is an UNREVIEWED draft. qa_clarification_closure.json: trc_131d32ad covering_kind=out_of_scope, applicability=not_applicable. Lens legacy-route-configuration covers this exclusion. P1 Developer-embedded filter saves as a standalone filter from Library and explicitly forbids scoring Developer equality/subset/superset. This unit did not open Developer, did not score Developer, and did not open Library as a stand-in.
## an earlier run History List, BI Web History List, iOS, Android, and unnamed mobile routes are not-this-feature; they are unnamed in design and Jira and must not be invented as save-filter hosts.

```text
# null/null History List / mobile unit — do not open Library as a stand-in
# Do not navigate to History List, BI Web History List, iOS, Android, or unnamed mobile routes
# Those routes are unnamed in design and Jira (not-this-feature)
# Source: qa_plan_input.md Named-coordinate closures
#   Exclude History List, mobile, and unnamed routes as not-this-feature
# Platform: iOS unnamed; Android unnamed
# Lens legacy-route-configuration: covered by this exclusion
# Do not invent History List, BI Web History List, or mobile routes
```

Evidence: qa_plan_input.md Named-coordinate closures: Exclude History List, mobile, and unnamed routes as not-this-feature. Do not add History List, BI Web History List, iOS, Android, or unnamed mobile routes. Those routes are unnamed in design and Jira (not-this-feature). Platform iOS/Android: unnamed for this feature. Lens legacy-route-configuration covers this exclusion. Mutation-effectiveness note: Do not invent History List, BI Web History List, or mobile routes. coverage_execution_manifest.json check fda336af: action Do not add History List, BI Web History List, iOS, Android, or unnamed mobile routes. This unit did not open library.default.url as a stand-in and did not navigate to History List, BI Web History List, iOS, Android, or unnamed mobile routes.
## an earlier run open PR-24746 retry-in-place duplicate restore is operator-override (not-evidence). Closed duplicate-name behavior is warn-only and the filter is not saved; do not expect Save Filter to reopen pre-filled with folder, name, and replace-shortcut.

```text
# null/null retry-in-place restore unit — do not open Library Save Filter to watch a duplicate-name retry
# Do not expect the Save Filter dialog to reopen pre-filled with folder, name, and replace-shortcut
# Closed oracle is warn-only and the filter is not saved (operator-override)
# Open PR-24746 retry-in-place restore is not-evidence; do not treat retry-in-place as closed
# Duplicate-name warn-only with no saved filter is asserted on Library authoring units
# Source: qa_plan_input.md Named-coordinate closures
#   Exclude retry-in-place duplicate restore as operator-override
```

Evidence: qa_plan_input.md Named-coordinate closures: Exclude retry-in-place duplicate restore as operator-override. Do not expect the Save Filter dialog to reopen pre-filled with folder, name, and replace-shortcut after a duplicate-name save. Closed oracle is warn-only and the filter is not saved (operator-override). Re-check note: Open PR-24746 retry-in-place restore is a not-evidence re-check note only; do not treat retry-in-place as closed. Duplicate-name warn-only with no saved filter is asserted on Library authoring units. coverage_execution_manifest.json check 5eb52799: action Do not expect the Save Filter dialog to reopen pre-filled with folder, name, and replace-shortcut after a duplicate-name save. This unit did not open library.default.url, did not open a Save Filter dialog, and did not perform a duplicate-name save.
## an earlier run Library Save Filter closed oracle is Public Filters, not Public Objects as the unique default; do not hunt Public Objects Save in on this null/null unit.

```text
# null/null Public Objects Save-in default unit — do not open Library
# Do not hunt for a Public Objects Save in default
# Do not open Save as a Filter in this unit
# Do not retarget Save in here
# Closed oracle is Public Filters (operator-override)
# Public Objects is not the unique Library Save in default
# Public Filters default is asserted on Library-Report/authoring (P2 CS-1 / covering trc_5e26045a)
# Source: qa_plan_input.md Named-coordinate closures
#   Exclude Public Objects default as operator-override
#   Do not treat Public Objects as the unique Library Save in default
#   Closed oracle is Public Filters (operator-override)
# P2: Library Save Filter defaults Save in to Public Filters; Save in shows Public Filters, not Public Objects
# Covering: trc_5e26045a Destination folder default: equal Public Filters
# Figma used / PR-24746 unbound-oracle: Save in defaults to Public Filters
# clarification clq_c0308698 originally named Public Objects; operator-override closes to Public Filters
```

Evidence: qa_plan_input.md Named-coordinate closures: Exclude Public Objects default as operator-override. Do not treat Public Objects as the unique Library Save in default. Closed oracle is Public Filters (operator-override). P2 CS-1: Library Save Filter defaults Save in to Public Filters; Save in shows Public Filters, not Public Objects. Covering trc_5e26045a: Destination folder default equal Public Filters, asserted on Library-Report/authoring. Figma used and PR-24746 unbound-oracle both name Public Filters. Clarification clq_c0308698 originally named Public Objects (locator public_objects); this master unit records the override, not a live Save-in hunt. This unit did not open library.default.url, did not open Save as a Filter, and did not retarget Save in.
## an earlier run Datamart save-filter is not-supported-in-library (operator-override). Do not create RPT_Datamart_001 or run Save as a Filter / Save All as a Filter against a Datamart report in Library.

```text
# null/null Datamart unit — do not open Library or invent RPT_Datamart_001
# CS-7: Datamart is not supported in Library; skip Datamart save-filter testing
# Do not execute Save as a Filter or Save All as a Filter against a Datamart report
# Python query and Freeform SQL hide-paths remain on other Library units
# Source: qa_plan_input.md Named-coordinate closures
#   Exclude Datamart save-filter as not-supported-in-library
# Lens test-effectiveness: Datamart is out of scope (operator-override)
```

Evidence: qa_plan_input.md Named-coordinate closures: Exclude Datamart save-filter as not-supported-in-library. Check action: Do not execute Save as a Filter or Save All as a Filter against a Datamart report, and do not create RPT_Datamart_001. Expected: Datamart reports are not supported in Library (operator-override). CS-7: Do not open or author a Datamart report in Library; skip Datamart save-filter testing. Journey table: Datamart save-filter (skipped). Mutation effectiveness: Skip Datamart; Python query and Freeform SQL hide those menus; Datamart is out of scope. This unit did not open library.default.url, did not create RPT_Datamart_001, and did not run save-filter against a Datamart report.
## an earlier run has no approved Pendo/tracking events in merged or design evidence; do not invent tracking on names, User Comments, or recipient content, and do not treat open PR-1710 Pendo markup as approved tracking.

```text
# null/null approved-Pendo-events unit — do not open Library
# Do not capture Pendo events, names, User Comments, or recipient content from a save dialog
# Do not invent tracking oracles
# Do not treat open PR-1710 Pendo markup as approved tracking
# Closed oracle: no approved tracking events exist in merged or design evidence (not-this-feature)
# Open PR-1710 Pendo markup is a not-evidence re-check note only
# Lens analytics-privacy is not_applicable; Pendo data-feature-id spans exist only in open 1710
# Evidence inspection of frozen Jira/Confluence/Figma/merged PRs is scenario-84
# Source: qa_plan_input.md Named-coordinate closures
#   Exclude approved Pendo events as not-this-feature
#   Do not invent tracking on names, User Comments, or recipient content
#   No approved tracking events exist in merged or design evidence (not-this-feature)
# coverage_execution_manifest.json check 0c2c3b9a: action Do not invent tracking on names, User Comments, or recipient content
```

Evidence: qa_plan_input.md Named-coordinate closures: Exclude approved Pendo events as not-this-feature. Do not invent tracking on names, User Comments, or recipient content. Open PR-1710 Pendo markup is a not-evidence re-check note only. No approved tracking events exist in merged or design evidence (not-this-feature). Do not treat open PR-1710 Pendo markup as approved tracking. Pendo / No approved events P3: Inspect Jira, Confluence, Figma, and merged pull requests for approved tracking events during save — that inspection is scenario-84; this master unit records the exclusion only. Lens analytics-privacy is not_applicable: No approved Pendo/tracking events and no explicit no-tracking decision appear in Jira, Confluence, Figma, or merged PRs. Pendo data-feature-id spans exist only in open 1710, which is not evidence. This unit did not open library.default.url, did not open a save dialog, and did not capture Pendo events, names, User Comments, or recipient content.
## an earlier run Platform iOS is not-this-feature; iOS is unnamed in design and Jira. Do not execute Save as a Filter on iOS and do not open Library at a mobile viewport as a stand-in.

```text
# null/null Platform iOS unit — do not open an iOS Library client or unnamed iOS route
# Do not open library.default.url at a mobile viewport as a stand-in
# Do not execute Save as a Filter on iOS
# iOS is unnamed for this feature (not-this-feature)
# Source: qa_plan_input.md Platform iOS
#   Exclude iOS as not-this-feature
# Lens legacy-route-configuration: History List, BI Web History List, and mobile routes are unnamed
# In-scope hosts: Library Authoring and modern Workstation plugin embedding
```

Evidence: qa_plan_input.md Platform iOS: Exclude iOS as not-this-feature. Do not execute this capability on iOS. iOS is unnamed for this feature (not-this-feature). Named-coordinate closures also exclude History List, BI Web History List, iOS, Android, and unnamed mobile routes as unnamed in design and Jira. Lens legacy-route-configuration: in-scope hosts are Library Authoring and modern Workstation plugin embedding; mobile routes are unnamed. Mutation-effectiveness: Do not invent History List, BI Web History List, or mobile routes. coverage_execution_manifest.json check dc99ebf1: action Do not execute this capability on iOS. This unit did not open an iOS Library client, unnamed iOS route, or library.default.url at a mobile viewport as a stand-in, and did not execute Save as a Filter on iOS.
## an earlier run Platform Android is not-this-feature; Android is unnamed in design and Jira. Do not execute Save as a Filter on Android and do not open Library at a mobile viewport as a stand-in.

```text
# null/null Platform Android unit — do not open an Android Library client or unnamed Android route
# Do not open library.default.url at a mobile viewport as a stand-in
# Do not execute Save as a Filter on Android
# Android is unnamed for this feature (not-this-feature)
# Source: qa_plan_input.md Platform Android
#   Exclude Android as not-this-feature
# Lens legacy-route-configuration: History List, BI Web History List, and mobile routes are unnamed
# In-scope hosts: Library Authoring and modern Workstation plugin embedding
```

Evidence: qa_plan_input.md Platform Android: Exclude Android as not-this-feature. Do not execute this capability on Android. Android is unnamed for this feature (not-this-feature). Named-coordinate closures also exclude History List, BI Web History List, iOS, Android, and unnamed mobile routes as unnamed in design and Jira. Lens legacy-route-configuration: in-scope hosts are Library Authoring and modern Workstation plugin embedding; mobile routes are unnamed. Mutation-effectiveness: Do not invent History List, BI Web History List, or mobile routes. coverage_execution_manifest.json check f4675db2: action Do not execute this capability on Android. This unit did not open an Android Library client, unnamed Android route, or library.default.url at a mobile viewport as a stand-in, and did not execute Save as a Filter on Android.
## an earlier run frontend responsive NFR checklists are unfilled Engineering Design Template placeholders; do not invent Mobile View layout oracles.

```text
# null/null Mobile View NFR unit — do not open Library at a mobile viewport
# Do not open an iOS/Android client or unnamed mobile route
# Do not invent Mobile View layout oracles
# Source: qa_plan_input.md UI Responsive / Mobile View
#   Record that frontend responsive NFR checklists are unfilled
#   Do not invent Mobile View layout oracles for this capability
# Source: confluence_design_an earlier run.md §7–§8
#   Frontend §3 (Security through Infrastructure Cost) and §5 Discussion are unfilled template placeholders
#   §3.1–§3.15 NFRs contain only Engineering Design Template prompts / incomplete checkbox IDs
# Lens locale-accessibility-resilience: Accessibility, responsive, and numeric resilience budgets are unfilled frontend NFR placeholders
```

Evidence: qa_plan_input.md UI Responsive / Mobile View: Record that frontend responsive NFR checklists are unfilled. Do not invent Mobile View layout oracles for this capability. Lens locale-accessibility-resilience: Accessibility, responsive, and numeric resilience budgets are unfilled frontend NFR placeholders. confluence_design_an earlier run.md §7–§8: Frontend §3 (Security through Infrastructure Cost) and §5 Discussion are unfilled template placeholders; §3.1–§3.15 NFRs contain only Engineering Design Template prompts or incomplete checkbox IDs with no feature-specific statements. This unit did not open library.default.url at a mobile viewport, did not open an iOS/Android client, and did not invent Mobile View layout oracles.
## an earlier run Tablet View / responsive NFR checklists are unfilled Engineering Design Template placeholders; do not invent tablet layout oracles by opening Library at a tablet viewport.

```text
# null/null Tablet View NFR unit — do not open Library at a tablet viewport
# Do not resize the shared desktop session to a tablet width
# Do not invent Tablet View layout oracles for Save as a Filter
# Source: qa_plan_input.md UI Responsive / Tablet View
#   Record that frontend responsive NFR checklists are unfilled
#   Do not invent Tablet View layout oracles for this capability
# Lens locale-accessibility-resilience: Accessibility, responsive, and numeric resilience budgets are unfilled frontend NFR placeholders
# confluence_design_an earlier run.md §3.1–§3.15 NFRs are unfilled Engineering Design Template prompts
```

Evidence: qa_plan_input.md UI Responsive / Tablet View: Tablet View budgets are unfilled frontend placeholders. Record that frontend responsive NFR checklists are unfilled. Do not invent Tablet View layout oracles for this capability. Lens locale-accessibility-resilience: Accessibility, responsive, and numeric resilience budgets are unfilled frontend NFR placeholders. confluence_design_an earlier run.md §7–§8: Frontend §3 (Security through Infrastructure Cost) and §5 Discussion are unfilled template placeholders; §3.1–§3.15 NFRs contain only Engineering Design Template prompts or incomplete checkbox IDs with no feature-specific statements. Phase 5b checkpoint audit: the plan correctly refuses to invent Mobile View or Tablet View oracles. This unit did not open library.default.url at a tablet viewport and did not resize the shared desktop session.
## Frozen Jira, Confluence, Figma, and merged PRs contain no approved Pendo/tracking events for save; do not invent tracking and do not treat open PR-1710 Pendo markup as approved.

```text
# null/null approved-Pendo-events inspection (scenario-84) — do not open Library
# Inspect frozen Jira / Confluence / Figma / merged PRs only
# Do not invent tracking oracles
# Do not capture recipient, subject, or note values from a save dialog or from Figma
# Do not treat open PR-1710 Pendo markup as approved tracking
# Closed oracle: no approved tracking events exist; do not invent tracking
# Jira an earlier run + related: 0 pendo/tracking matches; AC is save-as-standalone-filter only
# Confluence: frontend NFR §3.1–§3.15 unfilled; 'telemetry' in backend §4.4 is an automation seam, not Pendo
# Figma Save Filter dialog: Name / Save in / User Comments labels only; User Comments empty; no event names
# Merged PR-6478 / PR-6506 / PR-16752 / PR-16753: 0 pendo/data-feature-id matches
# Open PR-1710 (NOT evidence): data-feature-id spans
#   PENDO_FEATURES.FILTER_PANEL_SAVE_SELECTION_AS_FILTER
#   PENDO_FEATURES.FILTER_PANEL_SAVE_FILTER_AS
# Open PR-24746 (NOT evidence): pendoPrefix empty-string constant
# Lens analytics-privacy is not_applicable; no explicit no-tracking decision either
# Source: qa_plan_input.md Pendo / No approved events P3 + coverage_execution_manifest check 689ed8d7
```

Evidence: Inspected frozen an earlier run evidence only (no Library, no save dialog). Jira an earlier run.md and jira_related_issues: 0 pendo/tracking/data-feature-id matches; AC1/AC2 name save-as-standalone-filter only; 0 comments on the feature. confluence_design: frontend §3.1–§3.15 NFRs unfilled; sole PAT hit is backend §4.4/§6.5 HTTP telemetry automation seam and Backend §5 operational latency metrics — not approved Pendo events; no explicit no-tracking decision. figma_metadata: 0 matches; Save Filter dialog (12-save-as-dialog.png) has Name/Save in/User Comments labels with empty User Comments and no Pendo event names; recipient/subject/note values were not captured. Merged patches PR-6478/6506/16752/16753: 0 matches (merged=true). Open PR-1710 (merged=false) commit 4 wraps Save as a Filter / Save All as a Filter labels in data-feature-id={PENDO_FEATURES.FILTER_PANEL_SAVE_SELECTION_AS_FILTER|FILTER_PANEL_SAVE_FILTER_AS}; that markup is a not-evidence re-check note only. Open PR-24746 pendoPrefix empty-string is not evidence. coverage_brief RISK-016 and lens analytics-privacy not_applicable.
## After seamless Edit with current selections, consumption FilterSummaryBar unmounts; remaining view filters are FILTER > View Filter .filter-expression-predicate cards, not the summary bar.

```text
document.querySelector('.ant-tabs-tab-btn .tab-icon.filter-icon').click(); [...document.querySelectorAll('.tab-view-container .tab-view-tab')].find(e=>/View Filter/i.test(e.innerText)).click(); [...document.querySelectorAll('.filter-expression-predicate')].map(e=>({aria:e.getAttribute('aria-label'), t:(e.innerText||'').replace(/\s+/g,' ').trim()}))
```

Evidence: After Edit with current selections on RPT_NormalObjectPrompt, .mstrd-FilterSummaryBar was null. FILTER funnel opened Report Filter first (Shortcut to a Filter Region Filter). View Filter sub-tab (.tab-view-tab text View Filter) showed Attribute Qualification cards 'Category Electronics' AND 'Subcategory 22:Cameras'. querySelector('.view-filter-tab, .filter-qualification-container') still returned Report Filters Region Filter.
## Report Filter qualification Done creates a FILTER card, but FILTER panel Apply must be clicked before File > Save As or a prompted-report fresh consumption omits the new qualification.

```text
document.querySelector('.ant-tabs-tab-btn .tab-icon.filter-icon').click(); /* plus, Based On Country, tick USA, Done */ const apply=[...document.querySelectorAll('button')].find(e=>/Apply/.test(e.innerText||'')&&e.getBoundingClientRect().width>2); apply.click(); /* wait until Apply disabled */ /* then File > Save As .okButton */
```

Evidence: On RPT_NormalObjectPrompt 0C8EF0EE9F4988A505BC08B2A2E1D2DD, Report Filter '+' Based On Country, tick USA, Done created a Country USA card in FILTER. File > Save As to S38_AddRF_USA_20260914T0215 (oid 66F08EED074DB760577C7D919AE71022) without clicking FILTER panel Apply. Fresh consumption of that copy after prompt Apply showed REPORT FILTERS Region Northeast only; Country USA was absent (visible USA was only in the report name). Returning to the copy editor, clicking FILTER blue Apply disabled the button and Last Updated became 09/14/2026 10:19:20 AM. A second Save As S38_AddRF_USA_20260914T0219 (oid 5064C421FA4DFA863EE396A43AECD37F) then consumed with Country (in list USA) in the filter bar. Original paused /edit saved definition still showed only Region Filter shortcut, no Country/USA.
## Save and View on this prompted report drops a newly added Country In-list report filter; consumption keeps only the pre-existing Region Filter shortcut.

```text
editor FILTER .filter-expression-predicate text 'Country USA'; after Save and View consumption .mstrd-ReportFilterSummaryBar-item is only Region (DESC)=Northeast
```

Evidence: On Save As copy RPT_NormalObjectPrompt 0C8EF0EE, FILTER Report Filters plus -> Based On Country Geography -> In list USA -> Done produced card 'Country USA' (aria Attribute Qualification). Save and View (toolbar arrow, Keep prompted + current answers as default) left /edit to consumption /K53--K46. FilterSummaryBar and expanded View all showed only Shortcut-to-Filter Region Northeast. Re-entered Edit with current selections: FILTER had only Region Filter; Country USA was gone. Repeated without FILTER Apply: same drop. Grid stayed Northeast $7,253,683. Did not File > Save onto source 3F1269F1.
## Prompted-report consumption of a Save As copy keeps a newly added Country In-list report filter only if FILTER Apply ran before that Save As; the earlier no-Apply copy omits it.

```text
/* 0215 66F08EED: FilterSummaryBar Country USA false; 0219 5064C421: Country (in list USA) true */
```

Evidence: Fresh consumption of S38_AddRF_USA_20260914T0215 oid 66F08EED074DB760577C7D919AE71022 (Save As without FILTER Apply) FilterSummaryBar: REPORT FILTERS Region Northeast only; Country USA absent; 8 Rows Electronics Cost. Fresh consumption of S38_AddRF_USA_20260914T0219 oid 5064C421FA4DFA863EE396A43AECD37F (FILTER Apply then second Save As) FilterSummaryBar includes Country (in list USA). Original 0C8EF0EE fresh consumption: Region Northeast only, Country USA absent, grid Cost + DM_Profit from sibling arm. Never File > Save onto 3F1269F1.
## FILTER panel Apply drops a newly added Country In-list USA qualification on both the original seamless leftover instance and the in-place rebound overwrite-target editor of this prompted report.

```text
Done creates .filter-expression-predicate text 'Country USA'; click FILTER Apply; card gone (only Region Filter shortcut remains). Save As without Apply then fresh consumption also omits Country (in list USA).
```

Evidence: On seamless Edit with current selections of 0C8EF0EE, Report Filters plus Based On Country Geography In list USA Done produced Attribute Qualification card Country USA. FILTER Apply then dropped that card (preds=[Region Filter] only) and Apply disabled. After Save As overwrite rebound to 6B1CA811 with Country USA card still visible, Apply on the target live editor also dropped Country USA. Fresh target consumption FilterSummaryBar is REPORT FILTERS Region Northeast only; Country (in list USA) false.
## FILTER Apply on a live (unpaused) seamless editor of this prompted copy kept the Country In-list USA card; the Apply-drop trap is not universal.

```text
document.querySelector('.ant-tabs-tab-btn .tab-icon.filter-icon').click(); /* plus Based On Country Geography, tick USA, Done */ const apply=[...document.querySelectorAll('button')].find(e=>/^Apply$/.test(e.innerText.trim())&&e.getBoundingClientRect().width>2); apply.click(); /* wait until disabled; preds still include text Country USA */
```

Evidence: On seamless Edit with current selections of 0C8EF0EE (pause present, resume absent, data retrieval ON), Report Filters plus -> Based On Country Geography -> tick USA checkbox -> Done produced preds Region Filter AND Country USA. FILTER Apply then left both cards visible and disabled Apply. Contrast: sibling overwrite arm saw Apply drop Country USA on a leftover instance.
## SQL-view View Filter plus is the visible .view-filter-tab .new-qualification-button; an unscoped plus click hits the hidden Report Filter twin.

```text
const vis=e=>{const r=e.getBoundingClientRect();return r.width>2&&r.height>2}; const plus=[...document.querySelectorAll('.view-filter-tab .new-qualification-button')].find(vis); // real-pointer at centre; do not click unscoped .new-qualification-button
```

Evidence: RPT_SqlView 8740B591 /edit FILTER View Filter. Unscoped playwright-cli click '.new-qualification-button' timed out: locator resolved to the hidden Report Filter plus (0x0). Visible plus is .view-filter-tab .new-qualification-button at 490,202 18x18. Real-pointer mousemove 499,211 mousedown/mouseup opened Based On popover first try.
## SQL-view View Filter Based On lists only objects already on the report; add Revenue to Metrics before authoring Revenue greater than 5000.

```text
playwright-cli fill 'input[placeholder="Search Metrics..."]' 'Revenue'; playwright-cli press Enter; const e=document.querySelector('.object-item-container[aria-label="Metric, Revenue."]'); const pk=Object.keys(e).find(k=>k.startsWith('__reactProps$')); e[pk].onDoubleClick({preventDefault(){},stopPropagation(){},currentTarget:e,target:e,detail:2}); // then View Filter + Based On Metric, Revenue
```

Evidence: RPT_SqlView 8740B591 editor axes Metrics (1) Cost only. View Filter Based On after ArrowDown listed only Category 6 and Cost. After ALL OBJECTS Metrics search Revenue + React onDoubleClick of .object-item-container[aria-label="Metric, Revenue."], axes became Metrics (2) CostRevenue and Based On then offered Metric, Revenue.
## Library SQL-view reports (Switch to SQL View, not FFSQL edit-sql) still expose Report Filter and View Filter tabs.

```text
document.querySelector('[data-feature-id=report-authoring-toolbar-sql-view]')?.getAttribute('aria-label'); // Switch to SQL View
[...document.querySelectorAll('[data-feature-id^=report-authoring-filter-panel-]')].map(e=>e.getAttribute('data-feature-id'))
```

Evidence: RPT_SqlView 8740B591 toolbar [data-feature-id=report-authoring-toolbar-sql-view] aria-label Switch to SQL View; edit-sql and python-view absent. FILTER panel still mounted both [data-feature-id=report-authoring-filter-panel-report-filter] and [data-feature-id=report-authoring-filter-panel-view-filter]. FFSQL-only .view-filter-tab recipe does not apply.
## FILTER Apply on a live unpaused seamless editor of this prompted exclusive clone drops a newly added Country In-list USA card because Apply sends rebuildDocument only.

```text
const apply=[...document.querySelectorAll("button")].find(e=>/^Apply$/.test(e.innerText.trim())&&e.getBoundingClientRect().width>2); apply.click(); // POST manipulations {actions:[{act:"rebuildDocument"}]} => 200; preds lose Country USA
```

Evidence: On exclusive clone RPT_S36_AddRF oid CE96279168440DB5893D4AA70911AEEA live seamless /edit (pause present, resume absent, Data Retrieval Paused text false, PUT renderMode 204). Done created Attribute Qualification card Country USA next to Region Filter shortcut. FILTER Apply (2/2) POSTed /api/documents/CE962791.../instances/880AB5A6.../manipulations => 200 with body actions:[{act:rebuildDocument}] only (no filter action). Card dropped; preds=[Region Filter]; Apply disabled; Last Updated stayed 09/14/2026 10:05:37 PM. Screenshots 011/012 and 013/014.
## File>Save 201 after FILTER Apply dropped Country USA does not put Country (in list USA) on a fresh Reports-tab consumption FilterSummaryBar; Region Northeast remains the only report filter.

```text
playwright-cli click '[data-feature-id=library-search-reports-tab]'; /* click .mstrd-GlobalSearchResultListItem-link href containing CE96279168440DB5893D4AA70911AEEA */; playwright-cli --raw eval '() => ((document.querySelector(".mstrd-FilterSummaryBar")||{}).innerText||"").replace(/\\s+/g," ").trim()'
# => REPORT FILTERS | Filter [(Region (DESC) = "Northeast")] View all  // Country USA absent
```

Evidence: Fresh Reports-tab search-open of exclusive clone RPT_S36_AddRF oid CE96279168440DB5893D4AA70911AEEA at /K53--K46 (not /edit; not Tutorial 3F1269F1/A2F84B1B; not inventory 0C8EF0EE/6B1CA811). promptVis false; headers Category/Cost; footer 4 Rows, 1 Columns (Last Updated: 09/15/2026 5:58:25 AM); cells Books $506,490 Electronics $4,909,404 Movies $938,491 Music $899,299. FilterSummaryBar REPORT FILTERS Region (DESC)=Northeast only. Expanded .mstrd-FilterSummaryPanel also hasCountry=false hasUSA=false. My Library (98) search row href still .../CE962791... POST .../instances 201 messageId 85D4017D. Screenshots 004/005/006.
## FILTER Apply on a live unpaused seamless editor of this prompted exclusive clone drops a Country In-list Canada card (after USA then Clear All/Canada) because Apply sends rebuildDocument only.

```text
const apply=[...document.querySelectorAll("button")].find(e=>/^Apply$/.test(e.innerText.trim())&&e.getBoundingClientRect().width>2); apply.click(); // POST manipulations {actions:[{act:"rebuildDocument"}]} => 200; preds lose Country Canada
```

Evidence: On exclusive clone RPT_S36_ModRF oid 9A8D5709404C4FC2DD370589326342FC live seamless /edit (pause present, resume absent, Data Retrieval Paused text false, PUT renderMode 204 twice on instance 0BD8DFE6). Done created Country USA then Edit/Clear All/tick Canada/Done produced Attribute Qualification Country Canada next to Region Filter. FILTER Apply 2/2 (after Pause+Resume recovery) POSTed /api/documents/9A8D5709.../instances/0BD8DFE6.../manipulations => 200 with body actions:[{act:rebuildDocument}] only. Card dropped; preds=[Region Filter]; Apply disabled; Last Updated stayed 09/15/2026 6:07:09 AM. File>Save PromptOptionEditor hot Save POST instances/save 201 stayed /edit. Screenshots 008/009 and 010/011.
## File>Save 201 after FILTER Apply dropped Country Canada does not put Country (in list Canada) on a fresh Reports-tab consumption FilterSummaryBar; Region Northeast remains the only report filter.

```text
playwright-cli click '[data-feature-id=library-search-reports-tab]'; /* click .mstrd-GlobalSearchResultListItem-link href containing 9A8D5709404C4FC2DD370589326342FC */; playwright-cli --raw eval '() => ((document.querySelector(".mstrd-FilterSummaryBar")||{}).innerText||"").replace(/\\s+/g," ").trim()'
# => REPORT FILTERS | Filter [(Region (DESC) = "Northeast")] View all  // Country Canada absent
```

Evidence: Fresh Reports-tab search-open of exclusive clone RPT_S36_ModRF oid 9A8D5709404C4FC2DD370589326342FC at /K53--K46 (not /edit; not Tutorial 3F1269F1/A2F84B1B; not inventory 0C8EF0EE/6B1CA811). promptVis false; headers Category/Cost; footer 4 Rows, 1 Columns (Last Updated: 09/15/2026 6:16:48 AM); cells Books $506,490 Electronics $4,909,404 Movies $938,491 Music $899,299. FilterSummaryBar REPORT FILTERS Region (DESC)=Northeast only. Expanded .mstrd-FilterSummaryPanel also hasCountry=false hasCanada=false hasUSA=false. My Library (98) search row href still .../9A8D5709... POST .../instances 201 messageId 818AD25D. Screenshots 003/004/006.
## File>Save 201 on RPT_S36_PromptRF after Prompt Year Add to Report Filter was absent does not put prompt Year on a fresh Reports-tab consumption FilterSummaryBar; Region Northeast remains the only report filter.

```text
playwright-cli click '[data-feature-id=library-search-reports-tab]'; /* click .mstrd-GlobalSearchResultListItem-link href containing 9F9B885534491F45CA0B2C9F88622273 */; playwright-cli --raw eval '() => ((document.querySelector(".mstrd-FilterSummaryBar")||{}).innerText||"").replace(/\\s+/g," ").trim()'\n# => REPORT FILTERS | Filter [(Region (DESC) = \"Northeast\")] View all; hasYear false
```

Evidence: Fresh Reports-tab search-open of exclusive clone RPT_S36_PromptRF oid 9F9B885534491F45CA0B2C9F88622273 at /K53--K46 (not leftover /edit; not Tutorial 3F1269F1/A2F84B1B; not inventory 0C8EF0EE/6B1CA811). Authoring File>Save 201 but Prompt Year Add to Report Filter was absent and FILTER stayed Region Filter. Consumption promptVis false; FilterSummaryBar REPORT FILTERS Region (DESC)=Northeast only; expanded .mstrd-FilterSummaryPanel hasYear=false hasPrompt=false hasRegion=true; headers Category/Cost; 4 rows Books $506,490 / Electronics $4,909,404 / Movies $938,491 / Music $899,299; footer 4 Rows, 1 Columns (Last Updated: 09/15/2026 7:21:22 AM). POST .../instances 201 messageId E51AB1ECC440BC6CC68F529864D8EBDF. My Library (98) .mstrd-SearchResultListItem-link href still .../9F9B885534491F45CA0B2C9F88622273 (not clicked).
## View Filter Based On on a normal prompted Library report lists only objects already on the report; add Metric Revenue to Metrics before authoring Revenue greater than.

```text
playwright-cli fill 'input[aria-label="Type text and hit enter to search."]' 'Revenue'; playwright-cli press Enter; const e=[...document.querySelectorAll('.object-item-container')].find(x=>(x.getAttribute('aria-label')||'')==='Metric, Revenue.'); const pk=Object.keys(e).find(k=>k.startsWith('__reactProps$')); e[pk].onDoubleClick({preventDefault(){},stopPropagation(){},currentTarget:e,target:e,detail:2}); // then View Filter plus, Based On Revenue
```

Evidence: On prompted clone RPT_S36_ViewFilt 94E4DFFAAB4894E64A9FA5A704338701 /K53--K46/edit after Edit with current selections, Metrics was Cost only. FILTER View Filter plus Based On after ArrowDown listed only Category and Cost (hasRevenue false). ALL OBJECTS search Revenue then React onDoubleClick of .object-item-container aria Metric, Revenue. made Metrics (2) CostRevenue; Based On then listed Category, Cost, Revenue. Real-pointer on Revenue opened metric qual Function Metric Value Operator Equals.
## View Filter metric-qualification card truncates the constant; the discriminating oracle is the right-panel Enter a value input on card-edit, not card innerText.

```text
document.querySelector('.view-filter-tab .filter-expression-predicate').click(); document.querySelector('.right-panel-form input[placeholder="Enter a value"]').value // => '5000.0'
```

Evidence: After Done on Revenue Greater than 1000 then edit to 5000, View Filter .filter-expression-predicate innerText stayed 'Revenue Greater than' with no 1000/5000. Clicking the card reopened .ant-popover.qualification-panel-popover; .right-panel-form input[placeholder='Enter a value'] was 1000 then 5000.0 after File>Save 201. Card aria-label Metric Qualification class predicate-type-predicate_metric_qualification.
## File>Save 201 after View Filter Metric Qualification Revenue Greater than 5000 keeps Revenue greater than 5000 on a fresh Reports-tab consumption FilterSummaryBar of the same clone; pre-edit 1000 and Electronics view filter are not restored; leftover editor /edit and My Library persist-list are not the oracle.

```text
playwright-cli click '[data-feature-id=library-search-reports-tab]'; /* click .mstrd-GlobalSearchResultListItem-link href containing 94E4DFFAAB4894E64A9FA5A704338701 */; playwright-cli --raw eval '() => ((document.querySelector(".mstrd-FilterSummaryBar")||{}).innerText||"").replace(/\\s+/g," ").trim()'
# => REPORT FILTERS | Filter [(Region (DESC) = "Northeast")] VIEW FILTERS | Revenue [greater than 5000] View all
```

Evidence: Fresh Reports-tab search-open of exclusive clone RPT_S36_ViewFilt oid 94E4DFFAAB4894E64A9FA5A704338701 at /K53--K46 (not leftover /edit; not Tutorial 3F1269F1/A2F84B1B; not inventory 0C8EF0EE/6B1CA811). promptVis false; consumption-mode; FilterSummaryBar REPORT FILTERS Region (DESC)=Northeast plus VIEW FILTERS Revenue [greater than 5000]; expanded panel items Filter Region Northeast and Revenue: Greater than 5000; has1000 false; hasElectronicsView false; headers Category/cost1/revenue2; cells Books $506,490 $646,421 / Electronics $4,909,404 $5,962,709 / Movies $938,491 $1,001,561 / Music $899,299 $943,724; footer 4 Rows, 2 Columns (Last Updated: 09/15/2026 8:04:55 AM) this-open clock; POST .../instances 201 messageId CFA507615440424BD69FAF80FAECE58E. My Library (98) .mstrd-SearchResultListItem-link href still .../94E4DFFAAB4894E64A9FA5A704338701 (not clicked). Screenshots 003/004/005/006.
## FILTER Apply on a live unpaused seamless editor of exclusive clone RPT_S38_AddRF drops a newly added Country In-list USA card.

```text
const apply=[...document.querySelectorAll("button")].find(e=>/^Apply$/.test(e.innerText.trim())&&e.getBoundingClientRect().width>2); apply.click(); // POST manipulations => 202/200; preds lose Country USA
```

Evidence: Exclusive clone RPT_S38_AddRF oid 9F0722F8F744D7F31260D2B574772613 live seamless /edit (pause present, resume absent, Data Retrieval Paused text false). Done created Attribute Qualification card Country USA next to Region Filter shortcut. FILTER Apply (innerText exactly Apply, width 250) POSTed /api/documents/9F0722F8.../instances/210975CF.../manipulations => 202 then 200. Card dropped; preds=[Region Filter]; Apply disabled; Last Updated stayed 09/15/2026 9:03:30 AM. Grid still 4 rows Books/Electronics/Movies/Music. Screenshots 014/015.
## After Apply drops a new Country USA card, Pause+Resume then re-add USA and File > Save As while the card is still visible after Done (do not Apply again) persists the card on the copy editor.

```text
/* do not click FILTER Apply */ const file=document.querySelector("[data-feature-id=report-authoring-menubar-file]"); file.click(); document.querySelector("[data-feature-id=report-authoring-menubar-file-save-as] span[role=button]").click(); /* fill unique name; assert Save in an earlier run; click .mstrmojo-Button.okButton */
```

Evidence: After FILTER Apply dropped Country USA on exclusive clone 9F0722F8... live /edit, Pause then Resume, Report Filters plus Based On Attribute Country Geography, tick USA, Done. File > Save As (one eval File then save-as span[role=button]) name S38_AddRF_USA_20260915T0112 Save in an earlier run Keep prompted true, one-click .okButton. POST .../9F0722F8.../instances/saveAs => 201 overwrite:false. Editor rebound to A7825FC4E9426ADFC0FD138BB6CF66CB/edit title S38_AddRF_USA_20260915T0112. preds still Region Filter AND Country USA. Confirm Overwrite absent. Screenshots 016-018.
## File>Save As while Country USA card visible (no FILTER Apply) does not put Country (in list USA) on a fresh Reports-tab consumption FilterSummaryBar of the new oid; Region Northeast remains the only report filter. Original clone stays unmutated.

```text
playwright-cli click '[data-feature-id=library-search-reports-tab]'; /* click .mstrd-GlobalSearchResultListItem-link href containing A7825FC4E9426ADFC0FD138BB6CF66CB */; playwright-cli --raw eval '() => ((document.querySelector(".mstrd-FilterSummaryBar")||{}).innerText||"").replace(/\\s+/g," ").trim()'
# => REPORT FILTERS | Filter [(Region (DESC) = "Northeast")] View all  // Country USA absent
```

Evidence: Fresh Reports-tab search-open of Save As copy S38_AddRF_USA_20260915T0112 oid A7825FC4E9426ADFC0FD138BB6CF66CB at /K53--K46 (not leftover /edit; not Tutorial 3F1269F1/A2F84B1B; not inventory 0C8EF0EE/6B1CA811). promptVis true then Apply defaults Selected Category Region Northeast. FilterSummaryBar REPORT FILTERS Region (DESC)=Northeast only; expanded .mstrd-FilterSummaryPanel hasCountry=false hasUSA=false; headers Category/Cost; cells Books $506,490 Electronics $4,909,404 Movies $938,491 Music $899,299; footer 4 Rows, 1 Columns (Last Updated: 09/15/2026 9:20:14 AM); POST .../A7825FC4.../instances 201 messageId C560F1DBCC40DAFC209A049141CF8DFA. Original RPT_S38_AddRF oid 9F0722F8F744D7F31260D2B574772613 FilterSummaryBar also Region Northeast only (not mutated). My Library .mstrd-SearchResultListItem-link for RPT_S38_AddRF still .../9F0722F8... (not clicked, not copy A7825FC4). Leftover copy /edit still showed Country USA card. Screenshots 003/005/006/007/009/010.
## FILTER Apply on a live unpaused seamless editor of exclusive clone RPT_S38_ModRF drops a Country In-list Canada card.

```text
const apply=[...document.querySelectorAll("button")].find(e=>/^Apply$/.test(e.innerText.trim())&&e.getBoundingClientRect().width>2); apply.click(); // POST manipulations => 202/200; preds lose Country Canada
```

Evidence: Exclusive clone RPT_S38_ModRF oid F7DC4701874B5A3CEB8AFD91C7312876 live seamless /edit (pause present, resume absent, Data Retrieval Paused text false). Done created Country USA then Edit/Clear All/tick Canada/Done produced Attribute Qualification Country Canada next to Region Filter. FILTER Apply (innerText exactly Apply, width 250) POSTed /api/documents/F7DC4701.../instances/25854CC3.../manipulations => 202 then 200 with body actions:[{act:rebuildDocument}]. Card dropped; preds=[Region Filter]; Apply disabled; Last Updated stayed 09/15/2026 9:31:12 AM. Screenshots 009/010.
## After Apply drops a new Country Canada card, Pause+Resume then re-add USA, change to Canada, and File > Save As while the card is still visible after Done (do not Apply again) persists the card on the copy editor.

```text
/* do not click FILTER Apply a second time */ const file=document.querySelector("[data-feature-id=report-authoring-menubar-file]"); file.click(); document.querySelector("[data-feature-id=report-authoring-menubar-file-save-as] span[role=button]").click(); /* fill unique name; assert Save in an earlier run; click .mstrmojo-Button.okButton */
```

Evidence: After FILTER Apply dropped Country Canada on exclusive clone F7DC4701874B5A3CEB8AFD91C7312876 live /edit, Pause then Resume, re-add Geography Country USA then Edit/Clear All/tick Canada/Done. File > Save As (one eval File then save-as span[role=button]) name S38_ModRF_Canada_20260915T0139 Save in an earlier run Keep prompted true, one-click .okButton. POST .../F7DC4701.../instances/saveAs => 201 overwrite:false destinationFolderId CB9FB34F384928014059329A6EC38EA3. Editor rebound to D4808D398345075B31EDCD89D497A515/edit title S38_ModRF_Canada_20260915T0139. preds still Region Filter AND Country Canada. Confirm Overwrite absent. Screenshots 011-013.
## File>Save As while Country Canada card visible (no FILTER Apply) does not put Country (in list Canada) on a fresh Reports-tab consumption FilterSummaryBar of the new oid; Region Northeast remains the only report filter. Original clone stays unmutated.

```text
playwright-cli click '[data-feature-id=library-search-reports-tab]'; /* click .mstrd-GlobalSearchResultListItem-link href containing D4808D398345075B31EDCD89D497A515 */; playwright-cli --raw eval '() => ((document.querySelector(".mstrd-FilterSummaryBar")||{}).innerText||"").replace(/\\s+/g," ").trim()'
# => REPORT FILTERS | Filter [(Region (DESC) = "Northeast")] View all  // Country Canada absent
```

Evidence: Fresh Reports-tab search-open of Save As copy S38_ModRF_Canada_20260915T0139 oid D4808D398345075B31EDCD89D497A515 at /K53--K46 (not leftover /edit; not Tutorial 3F1269F1/A2F84B1B; not inventory 0C8EF0EE/6B1CA811). promptVis true then Apply defaults Selected Category Region Northeast. FilterSummaryBar REPORT FILTERS Region (DESC)=Northeast only; expanded .mstrd-FilterSummaryPanel hasCountry=false hasCanada=false hasUSA=false; headers Category/Cost; cells Books $506,490 Electronics $4,909,404 Movies $938,491 Music $899,299; footer 4 Rows, 1 Columns (Last Updated: 09/15/2026 9:46:37 AM); POST .../D4808D39.../instances 201 messageId F3210A7CBC458FD549A731B1FC9CBF86. Original RPT_S38_ModRF oid F7DC4701874B5A3CEB8AFD91C7312876 FilterSummaryBar also Region Northeast only (not mutated); footer Last Updated 09/15/2026 9:31:12 AM; POST .../F7DC4701.../instances 201 messageId F43AFA221342F59406237F8168024E5B. My Library .mstrd-SearchResultListItem-link for RPT_S38_ModRF still .../F7DC4701... (not clicked, not copy D4808D39). Leftover copy /edit at unit start showed preds Region Filter AND Country Canada. Screenshots 003/005/006/007/009/010.
## Save As copy of RPT_S38_PromptRF after Prompt Year Add to Report Filter was absent still shows only Region Filter on fresh Reports-tab consumption; original clone FILTER and My Library shortcut stay on the original oid.

```text
playwright-cli click '[data-feature-id=library-search-reports-tab]'; /* click .mstrd-GlobalSearchResultListItem-link href containing D84B2E5A024E6C0E529F78B9E8421AFB */; playwright-cli --raw eval '() => ((document.querySelector(".mstrd-FilterSummaryBar")||{}).innerText||"").replace(/\\s+/g," ").trim()'\n# => REPORT FILTERS | Filter [(Region (DESC) = \"Northeast\")] View all; hasYear false\n# after hover .icon-v-down.edit-nav-arrow then .mstrd-EditItemContainer: FILTER .filter-expression-predicate text Region Filter aria Shortcut to a Filter
```

Evidence: Fresh Reports-tab search-open of Save As copy S38_PromptRF_20260915T0255 oid D84B2E5A024E6C0E529F78B9E8421AFB at /K53--K46 (not leftover /edit; not Tutorial 3F1269F1/A2F84B1B; not inventory 0C8EF0EE/6B1CA811). promptVis true Selected: Category Available: Subcategory Region Northeast. Apply via div.mstrPromptEditorButtonRun. headers Category/Cost; rows Books $506,490 / Electronics $4,909,404 / Movies $938,491 / Music $899,299; footer 4 Rows, 1 Columns (Last Updated: 09/15/2026 11:04:30 AM) this-open clock; FilterSummaryBar REPORT FILTERS Region (DESC)=Northeast only; expanded panel hasYear=false hasPrompt=false hasRegion=true. Edit with current selections PUT renderMode 204 twice on instance 846FE2381C499EE1E90601871C894E73. FILTER Report Filters Shortcut to a Filter hover Filter, Region Filter.; Year absent. POST .../D84B2E5A.../instances 201 messageId 846FE2381C499EE1E90601871C894E73. Fresh Reports-tab search-open original RPT_S38_PromptRF oid 58C54D64E745BA1B05ACEC8A943E6CF5 /K53--K46 skipped prompt (Last Updated 09/15/2026 10:51:52 AM leftover authoring stamp); FilterSummaryBar Region Northeast only; seamless FILTER same Region Filter Year absent. My Library (99) .mstrd-SearchResultListItem-link for RPT_S38_PromptRF still .../58C54D64... (not copy D84B2E5A; not clicked as open path). Zero instances/save. Never File > Save onto copy, original, or Tutorial.
## View Filter Based On on prompted Library report RPT_S38_ViewFilt lists only objects already on the report; add Metric Revenue to Metrics before authoring Revenue greater than.

```text
playwright-cli fill 'input[aria-label="Type text and hit enter to search."]' 'Revenue'; playwright-cli press Enter; const e=[...document.querySelectorAll('.object-item-container')].find(x=>(x.getAttribute('aria-label')||'')==='Metric, Revenue.'); const pk=Object.keys(e).find(k=>k.startsWith('__reactProps$')); e[pk].onDoubleClick({preventDefault(){},stopPropagation(){},currentTarget:e,target:e,detail:2});
```

Evidence: On exclusive clone RPT_S38_ViewFilt oid 55CD0A101D454E2F49880F918C50495F /K53--K46/edit after Edit with current selections, FILTER View Filter was empty (no Revenue>1000). Metrics was Cost only. Plus .view-filter-tab .new-qualification-button opened Based On which listed only Category and Cost. ALL OBJECTS search Revenue then React onDoubleClick of .object-item-container aria-label Metric, Revenue. made Metrics (2) CostRevenue; Based On then listed Category, Cost, Revenue at 860,210. Real-pointer on Revenue then Operator Greater than and right-panel 1000 then 5000.
## View Filter metric-qualification card truncates the constant; the discriminating oracle is the right-panel Enter a value input on card-edit, including after Save As, not card innerText.

```text
document.querySelector('.view-filter-tab .filter-expression-predicate').click(); document.querySelector('.right-panel-form input[placeholder="Enter a value"]').value // => '5000.0'
```

Evidence: After Done on Revenue Greater than 1000 then edit to 5000 on exclusive clone RPT_S38_ViewFilt 55CD0A101D454E2F49880F918C50495F, View Filter .filter-expression-predicate innerText stayed 'Revenue Greater than' with no 1000/5000. FILTER Apply kept the Metric Qualification card and disabled Apply. After File>Save As 201 to 94CA7E67134CAE4E2C29A3A6BF6BC9EC, clicking the copy card reopened .ant-popover.qualification-panel-popover; .right-panel-form input[placeholder='Enter a value'] was 5000.0. Operator Greater than selected. Card aria-label Metric Qualification.
## File>Save As of a prompted clone after View Filter Revenue Greater than 5000 keeps that qualification on a fresh Reports-tab consumption of the new oid; the original clone FilterSummaryBar has no Revenue greater than 5000 and My Library still points at the original oid.

```text
playwright-cli click '[data-feature-id=library-search-reports-tab]'; /* click .mstrd-GlobalSearchResultListItem-link href containing 94CA7E67134CAE4E2C29A3A6BF6BC9EC */; /* Apply defaults if .mstrPromptEditor visible */ playwright-cli --raw eval '() => ((document.querySelector(".mstrd-FilterSummaryBar")||{}).innerText||"").replace(/\\s+/g," ").trim()'
# copy => REPORT FILTERS Region (DESC)=Northeast VIEW FILTERS Revenue [greater than 5000]; expanded Revenue: Greater than 5000; has1000 false
# original 55CD0A10 => REPORT FILTERS Region Northeast only; VIEW FILTERS/5000 absent; My Library href still original oid. Leftover My Library persist-list is not the oracle.
```

Evidence: Fresh Reports-tab search-open of Save As copy S38_ViewFilt_20260915T0348 oid 94CA7E67134CAE4E2C29A3A6BF6BC9EC at /K53--K46 (not leftover /edit; not Tutorial 3F1269F1/A2F84B1B; not inventory 0C8EF0EE/6B1CA811). promptVis true Selected: Category Available: Subcategory Region input Northeast; Apply via div.mstrPromptEditorButtonRun. FilterSummaryBar REPORT FILTERS Region (DESC)=Northeast plus VIEW FILTERS Revenue [greater than 5000]; expanded panel Revenue: Greater than 5000; has1000 false; Electronics view filter absent; headers Category/cost1/revenue2; cells Books $506,490 $646,421 / Electronics $4,909,404 $5,962,709 / Movies $938,491 $1,001,561 / Music $899,299 $943,724; footer 4 Rows, 2 Columns (Last Updated: 09/15/2026 11:57:54 AM) this-open clock; POST .../94CA7E67.../instances 201 messageId 321A5215CC4488C3C268D1B12DC09A3B. Fresh Reports-tab search-open original RPT_S38_ViewFilt oid 55CD0A101D454E2F49880F918C50495F /K53--K46 skipped prompt (Last Updated 09/15/2026 11:41:47 AM leftover authoring stamp); FilterSummaryBar REPORT FILTERS Region Northeast only; VIEW FILTERS/Revenue/5000 absent; expanded panel Region Northeast only; headers Category/Cost; 4 Category rows. My Library .mstrd-SearchResultListItem-link for RPT_S38_ViewFilt still .../55CD0A10... (not copy 94CA7E67; not clicked as open path). Zero instances/save. Never File > Save onto copy, original, or Tutorial.
## FILTER Apply on a live unpaused seamless editor of exclusive clone RPT_S40_AddRF_Src drops a newly added Country In-list USA card because Apply sends rebuildDocument only.

```text
const apply=[...document.querySelectorAll("button")].find(e=>/^Apply$/.test(e.innerText.trim())&&e.getBoundingClientRect().width>2); apply.click(); // POST manipulations {actions:[{act:"rebuildDocument"}]} => 200; preds lose Country USA
```

Evidence: Exclusive clone RPT_S40_AddRF_Src oid A96F8571B141867BB1FD65AA35EC3D63 live seamless /edit (pause present, resume absent, Data Retrieval Paused text false). Done created Attribute Qualification card Country USA next to Region Filter shortcut. FILTER Apply (innerText exactly Apply, width 250) POSTed /api/documents/A96F8571.../instances/4D68317D.../manipulations format => 202 then rebuildDocument => 200. Card dropped; preds=[Region Filter]; Apply disabled. Screenshots 010/011.
## After Apply drops a new Country USA card on this overwrite unit, Pause+Resume then re-add USA and File > Save As overwrite while the card is still visible after Done (do not Apply again) keeps the card on the rebound target editor.

```text
/* do not click FILTER Apply a second time */ /* fill exact Tgt name; assert Save in an earlier run; click .mstrmojo-Button.okButton; tag Yes: [...document.querySelectorAll("div.mstrmojo-Button.mstrmojo-WebButton")].find(e=>e.textContent.trim()==="Yes") */
```

Evidence: After FILTER Apply dropped Country USA on exclusive clone A96F8571B141867BB1FD65AA35EC3D63 live /edit, Pause then Resume, re-add Geography Country USA, Done. File > Save As while the card was still visible (no second Apply). Name RPT_S40_AddRF_Tgt Save in an earlier run Keep prompted true, one-click .okButton. Confirm Overwrite Yes/No (not OK/Cancel); tagged Yes via div.mstrmojo-Button.mstrmojo-WebButton exact text Yes. First saveAs overwrite:false => 400 then overwrite:true => 201 destinationFolderId CB9FB34F384928014059329A6EC38EA3. Editor rebound in place (sentinel s19-1789448209192) to 4B7D44C95A4C3E2A076E0A908D669367/edit title RPT_S40_AddRF_Tgt. preds still Region Filter AND Country USA. Zero instances/save. Screenshots 012-015.
## File>Save As overwrite of RPT_S40_AddRF_Tgt while Country USA card visible (no second FILTER Apply) does not put Country (in list USA) on a fresh Reports-tab consumption FilterSummaryBar of the overwritten oid; Region Northeast remains the only report filter. Original Src clone stays unmutated.

```text
playwright-cli click '[data-feature-id=library-search-reports-tab]'; /* click .mstrd-GlobalSearchResultListItem-link href containing 4B7D44C95A4C3E2A076E0A908D669367 */; /* Apply defaults if .mstrPromptEditor visible */ playwright-cli --raw eval '() => ((document.querySelector(".mstrd-FilterSummaryBar")||{}).innerText||"").replace(/\\s+/g," ").trim()'
# => REPORT FILTERS | Filter [(Region (DESC) = "Northeast")] View all  // Country USA absent
```

Evidence: Fresh Reports-tab search-open of overwritten Tgt RPT_S40_AddRF_Tgt oid 4B7D44C95A4C3E2A076E0A908D669367 at /K53--K46 (not leftover /edit tab 7/8; not Tutorial 3F1269F1/A2F84B1B; not inventory 0C8EF0EE/6B1CA811). promptVis true Selected Category Available Subcategory Region Northeast; Apply via div.mstrPromptEditorButtonRun. FilterSummaryBar REPORT FILTERS Region (DESC)=Northeast only; expanded .mstrd-FilterSummaryPanel hasCountry=false hasUSA=false; headers Category/Cost (pre-overwrite Category/Revenue gone); cells Books $506,490 Electronics $4,909,404 Movies $938,491 Music $899,299; footer 4 Rows, 1 Columns (Last Updated: 09/15/2026 1:05:07 PM) this-open clock; POST .../4B7D44C9.../instances 201 messageId 81F6F788CF4A24AC8BD742A03D47B157. Original Src RPT_S40_AddRF_Src oid A96F8571B141867BB1FD65AA35EC3D63 FilterSummaryBar also Region Northeast only (Country USA absent, not mutated); footer Last Updated 09/15/2026 12:49:38 PM leftover authoring stamp; POST .../A96F8571.../instances 201 messageId DFD09F74594B61163D16E7893835D5F1. My Library .mstrd-SearchResultListItem-link for RPT_S40_AddRF_Src still .../A96F8571... (not clicked, not Tgt 4B7D44C9). Leftover Tgt /edit still open from authoring. Screenshots 003/004/005/006/007/008/009/010.
## FILTER Apply on a live unpaused seamless editor of exclusive clone RPT_S40_ModRF_Src drops a Country In-list Canada card because Apply sends rebuildDocument only.

```text
const apply=[...document.querySelectorAll("button")].find(e=>(e.innerText||"").trim()==="Apply" && Math.round(e.getBoundingClientRect().width)===250); /* then POST .../manipulations => 202/200; preds become [Region Filter] */
```

Evidence: Exclusive clone RPT_S40_ModRF_Src oid B2009EA316467A6995D4299CBC93E7D9 live seamless /edit (pause present, resume absent, Data Retrieval Paused text false). Done created Country USA then Edit/Clear All/tick Canada/Done produced Attribute Qualification Country Canada next to Region Filter. FILTER Apply (innerText exactly Apply, width 250) POSTed /api/documents/B2009EA3.../instances/1D86F2D0.../manipulations => 202 then 200. Card dropped; preds=[Region Filter]. Screenshots 008/009.
## After Apply drops a new Country Canada card on this overwrite unit, Pause+Resume then re-add USA, change to Canada, and File > Save As overwrite while the card is still visible after Done (do not Apply again) keeps the card on the rebound target editor.

```text
/* do not click FILTER Apply a second time */ /* fill exact Tgt name; assert Save in an earlier run; click .mstrmojo-Button.okButton; tag Yes: [...document.querySelectorAll("div.mstrmojo-Button.mstrmojo-WebButton")].find(e=>e.textContent.trim()==="Yes") */
```

Evidence: After FILTER Apply dropped Country Canada on exclusive clone B2009EA316467A6995D4299CBC93E7D9 live /edit, Pause then Resume, re-add Geography Country USA then Edit/Clear All/tick Canada/Done. File > Save As while the card was still visible (no second Apply). Name RPT_S40_ModRF_Tgt Save in an earlier run Keep prompted true, one-click .okButton. Confirm Overwrite Yes/No (not OK/Cancel); tagged Yes via div.mstrmojo-Button.mstrmojo-WebButton exact text Yes. First saveAs overwrite:false => 400 then overwrite:true => 201 destinationFolderId CB9FB34F384928014059329A6EC38EA3. Editor rebound in place (sentinel s20-1789450067269) to B08797FAE44A67755036E0A30CD203AF/edit title RPT_S40_ModRF_Tgt. preds still Region Filter AND Country Canada. Zero instances/save. Screenshots 010-013.
## File>Save As overwrite of RPT_S40_ModRF_Tgt while Country Canada card visible (no second FILTER Apply) does not put Country (in list Canada) on a fresh Reports-tab consumption FilterSummaryBar of the overwritten oid; Region Northeast remains the only report filter. Original Src clone stays unmutated.

```text
playwright-cli click '[data-feature-id=library-search-reports-tab]'; /* click .mstrd-GlobalSearchResultListItem-link href containing B08797FAE44A67755036E0A30CD203AF */; /* Apply defaults if .mstrPromptEditor visible */ playwright-cli --raw eval '() => ((document.querySelector(".mstrd-FilterSummaryBar")||{}).innerText||"").replace(/\\s+/g," ").trim()'
# => REPORT FILTERS | Filter [(Region (DESC) = "Northeast")] View all  // Country Canada absent
```

Evidence: Fresh Reports-tab search-open of overwritten Tgt RPT_S40_ModRF_Tgt oid B08797FAE44A67755036E0A30CD203AF at /K53--K46 (not leftover /edit tab 11 leftover consumption / leftover authoring /edit; not Tutorial 3F1269F1/A2F84B1B; not inventory 0C8EF0EE/6B1CA811). promptVis true Selected Category Available Subcategory Region Northeast; Apply via div.mstrPromptEditorButtonRun. FilterSummaryBar REPORT FILTERS Region (DESC)=Northeast only; expanded .mstrd-FilterSummaryPanel hasCountry=false hasCanada=false hasUSA=false; headers Category/Cost (pre-overwrite Category/Revenue gone); cells Books $506,490 Electronics $4,909,404 Movies $938,491 Music $899,299; footer 4 Rows, 1 Columns (Last Updated: 09/15/2026 1:36:57 PM) this-open clock; POST .../B08797FA.../instances 201 messageId 4209EB92924A54A19EF0D488C4845F35. Original Src RPT_S40_ModRF_Src oid B2009EA316467A6995D4299CBC93E7D9 skipped prompt; FilterSummaryBar also Region Northeast only (Country Canada absent, not mutated); footer Last Updated 09/15/2026 1:17:21 PM leftover authoring stamp; POST .../B2009EA3.../instances 201 messageId 1F38942EA9421AF1F2B6D8A39D533684. My Library (100) .mstrd-SearchResultListItem-link for RPT_S40_ModRF_Src still .../B2009EA3... (not clicked, not Tgt B08797FA). Leftover Tgt /edit still open from authoring. Screenshots 003/004/005/006/007/008/009/010.
## File>Save As overwrite of RPT_S40_PromptRF_Tgt after Prompt Year Add to Report Filter was absent does not put prompt Year on fresh Reports-tab consumption FilterSummaryBar or FILTER Report Filters; Region Filter remains; Src unmutated.

```text
playwright-cli click '[data-feature-id=library-search-reports-tab]'; /* click .mstrd-GlobalSearchResultListItem-link href containing C9BD0F7C504A26DFEB107D8930EBF180 */; /* Apply defaults if .mstrPromptEditor visible */ playwright-cli --raw eval '() => ((document.querySelector(".mstrd-FilterSummaryBar")||{}).innerText||"").replace(/\\s+/g," ").trim()'
```

Evidence: Fresh Reports-tab search-open Tgt RPT_S40_PromptRF_Tgt oid C9BD0F7C504A26DFEB107D8930EBF180 /K53--K46 promptVis true Selected Category Region Northeast Apply; FilterSummaryBar REPORT FILTERS Region (DESC)=Northeast only hasYear false; Edit with current selections FILTER Report Filters Shortcut to a Filter hover Filter, Region Filter. Year absent. Src 5846E9BFEE4050F4D59056B0D8BD8400 same Region Filter Year absent. My Library RPT_S40_PromptRF_Src href still Src oid. Authoring Prompt Year Add to Report Filter UI_CONTROL_ABSENT. Zero instances/save.
## View Filter plus is .view-filter-tab .new-qualification-button; Metric Revenue must be on Metrics before Based On lists it; card innerText truncates and the value oracle is the right-panel input 5000.0.

```text
playwright-cli click '.view-filter-tab .new-qualification-button'; /* after ArrowDown Based On lists Category, Cost, Revenue only once Metric Revenue is on Metrics */ document.querySelector('.right-panel-form input[placeholder="Enter a value"]').value /* 5000.0 after Done+Apply */
```

Evidence: On exclusive clone RPT_S40_ViewFilt_Src CC7C7EC39C45502FEE44F58CCF3CCBCA /edit, FILTER View Filter was empty. Unscoped plus hits a hidden Report Filter twin; Plus .view-filter-tab .new-qualification-button vis 18x18 opened Based On. Based On listed only Category and Cost until Metric Revenue was added to Metrics via ALL OBJECTS search input[aria-label="Type text and hit enter to search."] plus React onDoubleClick on .object-item-container[aria-label="Metric, Revenue."]. Created Revenue Greater than 1000 then edited the card to 5000. Card innerText truncated to Revenue Greater than; popover right-panel .right-panel-form input[placeholder="Enter a value"] showed 5000 then after overwrite 5000.0. FILTER Apply (width 250) kept the Metric Qualification card and disabled Apply.
## File>Save As overwrite of RPT_S40_ViewFilt_Tgt after View Filter Revenue Greater than 5000 keeps that qualification on a fresh Reports-tab consumption of the overwritten oid; the original Src clone FilterSummaryBar has no Revenue greater than 5000 and My Library still points at the original oid.

```text
playwright-cli click '[data-feature-id=library-search-reports-tab]'; /* click .mstrd-GlobalSearchResultListItem-link href containing E7A7C623524D613E13EC29ACBCC488C1 */; /* Apply defaults if .mstrPromptEditor visible */ playwright-cli --raw eval '() => ((document.querySelector(".mstrd-FilterSummaryBar")||{}).innerText||"").replace(/\\s+/g," ").trim()'
# tgt => REPORT FILTERS Region (DESC)=Northeast VIEW FILTERS Revenue [greater than 5000]; expanded Revenue: Greater than 5000; has1000 false
# src CC7C7EC3 => REPORT FILTERS Region Northeast only; VIEW FILTERS/5000 absent; My Library href still original oid. Leftover My Library persist-list is not the oracle.
```

Evidence: Fresh Reports-tab search-open of overwritten Tgt RPT_S40_ViewFilt_Tgt oid E7A7C623524D613E13EC29ACBCC488C1 at /K53--K46 (not leftover /edit tab 18; not leftover My Library persist-list; not Tutorial 3F1269F1/A2F84B1B; not inventory 0C8EF0EE/6B1CA811). promptVis true Selected: Category Available: Subcategory Region Northeast; Electronics never a cart row. Apply via div.mstrPromptEditorButtonRun. FilterSummaryBar REPORT FILTERS Region (DESC)=Northeast plus VIEW FILTERS Revenue [greater than 5000]; expanded panel Revenue: Greater than 5000; has1000 false; Electronics view filter absent; headers Category/cost1/revenue2; cells Books $506,490 $646,421 / Electronics $4,909,404 $5,962,709 / Movies $938,491 $1,001,561 / Music $899,299 $943,724. Footer 4 Rows, 2 Columns (Last Updated: 09/15/2026 4:24:01 PM) this-open clock; pre-overwrite FILTERS (0) Category/Revenue 4 Rows 1 Columns gone. POST .../E7A7C623.../instances 201 messageId E378F9DC854D6CA4004A548DDF2771AD. Fresh Reports-tab search-open original RPT_S40_ViewFilt_Src oid CC7C7EC39C45502FEE44F58CCF3CCBCA /K53--K46 skipped prompt (Last Updated: 09/15/2026 4:03:48 PM leftover authoring stamp); FilterSummaryBar REPORT FILTERS Region Northeast only; VIEW FILTERS/Revenue/5000 absent; expanded panel Region Northeast only; headers Category/Cost; 4 Category rows Books $506,490 / Electronics $4,909,404 / Movies $938,491 / Music $899,299. My Library (100) .mstrd-SearchResultListItem-link for RPT_S40_ViewFilt_Src still .../CC7C7EC3... (not Tgt E7A7C623; not clicked as open path). Zero instances/save. Never File > Save onto Src, Tgt, Tutorial, or inventory.
