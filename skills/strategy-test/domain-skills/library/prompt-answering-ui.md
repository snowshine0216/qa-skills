**Purpose:** End-user UI flows for answering all prompt types when running a prompted report or dashboard in MicroStrategy Web/Library — panels, controls, button names, search syntax, validation rules, personal answers, and file import. Use this as the browser interaction guide when a prompt dialog appears during test execution.
**Related:** [./prompt-concepts.md](./prompt-concepts.md), [../bi-web/prompt-authoring.md](../bi-web/prompt-authoring.md), [../bi-web/url-api-prompt-answers.md](../bi-web/url-api-prompt-answers.md)
> Web SDK prompt-type model + programmatic answer patterns: strategy-knowledge wiki article `library-web-prompt-sdk-model-reference`.

> Source: MicroStrategy Web Help docs (www2.microstrategy.com/producthelp/Current/MSTRWeb), extracted 2026-05-07.

---

This file is the **entry point**: the live-run traps and the runtime overview below are what you need
in the moment a prompt dialog appears. The per-type deep-dives (panels, step flows, search syntax,
validation) and the answer-reuse surfaces live in the sibling
[`./prompt-answering-ui/`](./prompt-answering-ui/README.md) sub-folder.

## Topics

- [prompt-types.md](./prompt-answering-ui/prompt-types.md) — the four runtime prompt types: list selection (Available/Selected panels, search syntax), typed value (field types + validation), attribute filter (Hierarchy/Attribute Qualification), metric filter (Set Qualification).
- [answer-reuse.md](./prompt-answering-ui/answer-reuse.md) — file import for attribute-filter prompts; personal (saved) answers — save, reuse, rename, delete.

## Traps (live runs)

## Element-list cart prompt: distinguish Available/Selected by x-position, use REAL dblclick to move, watch the pre-highlighted default item; Run = div.mstrPromptEditorButtonRun

```text
const items=[...document.querySelectorAll('div.mstrListBlockItem,div.mstrListBlockItemSelected')]; const el=items.find(it=>it.getBoundingClientRect().x<800 && /Electronics/.test(it.textContent)); el.setAttribute('data-qa-tag','x'); /* then */ playwright-cli dblclick "[data-qa-tag='x']"; /* run */ playwright-cli click 'div.mstrPromptEditorButtonRun'
```

Evidence: On QA-ElemList-Prompt-Report (Library 26.x, tec-l-1183620) the element-list (shopping-cart) prompt renders Available/Selected as two .mstrListBlockItem columns distinguishable ONLY by x-position (left Available x~579, right Selected x~956); there is no per-list ancestor selector. A real Playwright dblclick on a .mstrListBlockItem MOVES it across; a synthetic dispatchEvent('dblclick') does NOT register. The PRE-HIGHLIGHTED item (class mstrListBlockItemSelected) is the one that moves when you dblclick a *different* row's name, so to answer with exactly 'Electronics' you must (1) clear any default by dblclicking the right-column item back, then (2) dblclick the left-column Electronics row. Verify by reading body innerText slices between 'Available:' and 'Selected:'. Run button is div.mstrPromptEditorButtonRun (text 'Apply').

## Element-list cart prompt can be answered deterministically with single-click-row + Add button (span.mstrBGIcon_tbAdd) instead of the dblclick recipe; verify via body innerText 'Selected:' slice. Pre-highlighted default (mstrListBlockItemSelected) is just a highlight, not a Selected-column member.

```text
items=[...document.querySelectorAll('div.mstrListBlockItem,div.mstrListBlockItemSelected')]; click target row; playwright-cli click 'span.mstrBGIcon_tbAdd'; assert /Selected: Electronics/.test(body.innerText); run: playwright-cli click 'div.mstrPromptEditorButtonRun'
```

Evidence: On QA-ElemList-Prompt-Report (tec-l-1183620, Library 26.x) the element-list prompt initially rendered all 4 elements (Books/Electronics/Movies/Music) in the Available column at the SAME x (439); 'Books' carried class mstrListBlockItemSelected as a pre-highlight only (Selected text = '(none)'). A single playwright-cli click on the Electronics row moved its highlight off Books, but did NOT move it to Selected; clicking the toolbar Add button (span.mstrBGIcon_tbAdd, title='Add') then moved exactly Electronics into Selected ('Selected: Electronics', Available='Books Movies Music'). Apply = div.mstrPromptEditorButtonRun (text 'Apply').

## In the report EDITOR the prompt dialog's Value field must be located by rect/class-less-ness (x~574, className==='') - input[type=text][0] is the editor's ALL OBJECTS ant-input search box behind the dialog and fills there silently succeed.

```text
// WRONG in the editor (hits the ALL OBJECTS search box at x=63):
// [...document.querySelectorAll('input[type=text]')].filter(e=>e.offsetHeight>0)[0]
// RIGHT - scope by the dialog's rect band, the real Value input is class-less:
const i=[...document.querySelectorAll('input[type=text]')].find(e=>{const r=e.getBoundingClientRect(); return r.height>0 && r.x>500 && r.x<800 && r.y>240 && r.y<280;});
i.setAttribute('data-qa-pv','1');   // then: playwright-cli fill '[data-qa-pv="1"]' '0.0123'
// prompt-2 metric qualification value needs its own OK:
playwright-cli click 'span.mstrBGIcon_tbAdd'      // move metric into Selected
// click the orange 'Value' link (A.prevent-default, x>1200), fill input at x>1200,y>420, then:
playwright-cli click 'input[type=button][value=OK]'
```

Evidence: Scenario-21, Library 26.08, QA-ExprConst-Prompt-Report prompt page. VERIFIED TRAP: with the prompt dialog open OVER the report editor, [...document.querySelectorAll('input[type=text]')].filter(e=>e.offsetHeight>0)[0] resolves to the editor's ALL OBJECTS search box (class 'ant-input', aria-label 'Search Input', x=63,y=122) which sits BEHIND the dialog, not the prompt's Value field. A playwright-cli fill against it silently typed '0.0123' into the object-browser search (which then filters the tree) while the prompt Value stayed empty - no error. The real prompt Value field is the CLASS-LESS input at x=574,y=258,w=200 (className===''). In consumption mode the trap is absent (only 1 visible text input) - it only bites in the editor. Structure of this fixture: prompt 1 = metric pulldown (.mstrListPulldownContent showing '- none -' / '- none -'+'Profit Margin' options, arrow .mstrListPulldownButton) + Value input, operator 'greater than' baked into the definition; prompt 2 = metric-qualification object prompt answered via row highlight + span.mstrBGIcon_tbAdd (title 'Add'), which then renders an orange 'Value' link (A.prevent-default, x>1200) opening a sub-editor whose input needs its OWN input[type=button][value=OK].

## One prompt dialog can mix two 'Qualify on <metric>' prompts with different commit contracts: a plain Value input that commits on fill+Tab, and a mstrExprEditor constant anchor that ONLY commits via its own OK button -- and the unset state is signalled by class 'mstrUndefined'.

```text
# prompt 1 - plain value, no OK:
playwright-cli fill '#id_mstrNN_txt' '0.01'; playwright-cli press Tab
# prompt 2 - expr-editor constant, needs its OWN OK:
document.querySelector('.mstrExprEditorConstants a.mstrUndefined')   # unset placeholder reading 'Value'
playwright-cli click '[data-qa="p2val"]'; playwright-cli fill '#id_mstrNN_txt' '0.01'
playwright-cli click 'input[type=button][value=OK]'
# committed oracle: .mstrExprEditorConstants a  ->  className loses 'mstrUndefined', textContent === '0.01'
# apply: playwright-cli click 'div.mstrPromptEditorButtonRun'
```

Evidence: scenario-23, Library 26.08. QA-ExprConst-Prompt-Report (4AF45C26704ECCD74D506AA3B7176761) opens in the editor 'Data Retrieval Paused'; clicking [data-feature-id='report-authoring-toolbar-resume'] triggers execution which raises the Prompt dialog (.mstrPromptEditor, Apply = div.mstrPromptEditorButtonRun). It carries TWO prompts, both titled 'Profit Margin / Qualify on Profit Margin.' but structurally DIFFERENT: (1) an object pulldown rendered as .mstrListPulldownContent whose collapsed display is a .mstrListBlockItem reading '- none -' (NOT a native <select>; querySelectorAll('select') returns nothing) -- click it, then click the 'Profit Margin' option that appears ~26px below, then fill the plain Value input (input[id$=_txt], e.g. #id_mstr46_txt); a plain fill + Tab sticks here with NO OK button anywhere near it. (2) A shopping-cart list: click the Available .mstrListBlockItem then span.mstrBGIcon_tbAdd (title='Add') to move it to Selected, which EXPANDS into a mstrExprEditor showing '<metric> | Greater than or equal to | Value | at level Default'. That 'Value' is an <a class='prevent-default mstrUndefined'> inside .mstrExprEditorConstants -- clicking it opens an inline constant editor with its OWN input + Cancel/OK (input[type=button][value=OK]); the value only commits on OK, after which the anchor loses the mstrUndefined class and its text becomes the number.

## Metric-qualification prompt OPERATOR picker = a.prevent-default[mstrpopupinfo^=ExpressionFunctionPopup] -> 16-item list in #ExpressionFunctionPopup1ListContainer; scope leaf clicks to that container id, never a document-wide mstrListBlockItem query.

```text
playwright-cli --raw eval '() => { const a=[...document.querySelectorAll(".mstrExprEditor a.prevent-default")].find(e=>/Greater than or equal to/.test(e.textContent)); a.setAttribute("data-qa-op","1"); }'
playwright-cli click '[data-qa-op="1"]'
# scope the leaf to the popup container - a document-wide query hits the File/Format menus:
playwright-cli --raw eval '() => { const c=document.getElementById("ExpressionFunctionPopup1ListContainer"); const rows=[...c.querySelectorAll("div,span,li,a")].filter(e=>e.textContent.trim()==="Greater than" && e.getBoundingClientRect().height>0); rows[rows.length-1].setAttribute("data-qa-gt","1"); }'
playwright-cli click '[data-qa-gt="1"]'   # expr -> 'Revenue | Greater than | Value at level Default'
```

Evidence: scenario-35, Library 26.08 (11.6.0800.00648), RPT_MetricQualPrompt (E5450999DB415DCDF6CFE4BAF7C8C53D). A metric-qualification prompt authored with p_defaultCondOp=-1 renders its OPERATOR as a clickable <a class='prevent-default' mstrpopupinfo='ExpressionFunctionPopup1'> inside .mstrExprEditor (default display 'Greater than or equal to'). Clicking it opens a popup whose visible container is #ExpressionFunctionPopup1ListContainer (.mstrListBlockListContainer) holding exactly 16 items: Equals|Does not equal|Greater than|Greater than or equal to|Less than|Less than or equal to|Between|Not between|Is Null|Is Not Null|In|Not In|Highest|Lowest|Highest%|Lowest%. The clickable leaf is .mstrListBlockItemName; a generic querySelectorAll('div.mstrListBlockItem,li,option') scoped to the whole document instead returns the editor's File/Format menus (43 unrelated items) and picks the wrong node. Selecting 'Greater than' updated the expression to 'Revenue | Greater than | Value at level Default'.

## An object prompt's saved default is frozen at Save-As time: answering the LIVE instance differently afterwards does NOT mutate the saved object's default. Proving this requires a fresh navigation away-and-back — the toolbar re-prompt only echoes the live instance and would pass even if nothing persisted.

```text
# 1. BASELINE (proves no inherent default): fresh /edit + Resume on SOURCE -> assert 'Selected:\n(none)'
playwright-cli click '[data-feature-id="report-authoring-toolbar-resume"]'
# 2. answer A, run, record grid; Save As with 'Keep this report prompted' + 'and use current answers as default' (both are the DEFAULTS)
# 3. re-prompt LIVE instance with B -> grid MUST measurably change (object prompt changes COLUMNS, so row count moves: 4 -> 24)
playwright-cli click 'span[data-feature-id="report-authoring-toolbar-prompt"]'
# 4. THE REAL PROOF - navigate AWAY then back fresh to the NEW object id, Resume:
playwright-cli goto "$URL/app"; playwright-cli goto "$URL/app/<proj>/<newObjId>/K53--K46/edit"
# assert prompt pre-fills A, not B:
const m = document.querySelector('.mstrPromptEditor').innerText; m.slice(m.indexOf('Selected'), m.indexOf('Selected')+60)
```

Evidence: Scenario-32, Library 26.08, report 'normal report, object prompt' (3F1269F1174613C42C4853BE491D0F98) -> Save As BCIN8324_S32_ObjectPromptCopy (B12D75414146023ACBF2FEB6E274EAD3). Baseline source re-prompted EMPTY (Selected: (none)). Answer A=Category => 4 Rows. Save As with 'use current answers as default'. Live re-prompt B=Subcategory => 24 Rows (grid measurably changed). Fresh re-nav to the NEW object + Resume pre-filled A=Category (4 Rows), NOT B.

## Hierarchy-qualification prompt Available pane is a mstrTreeView (not the mstrListBlockItem cart) - expand via .mstrTreeViewNodeConnector, then select an ATTRIBUTE (not the hierarchy) and click span.mstrBGIcon_tbAdd

```text
// expand hierarchy
document.querySelector('div.mstrTreeViewNodeShortDisplay[title="Products"] .mstrTreeViewNodeConnector')  // click this
// then select attribute + Add
[...document.querySelectorAll('div.mstrTreeViewNodeShortDisplay')].find(e=>e.textContent.trim()==='Category')  // click
playwright-cli click 'span.mstrBGIcon_tbAdd'
```

Evidence: scenario-34, Library 26.08, QA-HierQual-Import-Report (025912C4854F9DEFBD922F819AA36CAF). The hierarchy prompt Available pane is a TreeView, NOT the mstrListBlockItem cart: querySelectorAll('div.mstrListBlockItem') returns [] and the documented dblclick-to-move recipe silently no-ops. Nodes are div.mstrBGIcon_hi.mstrTreeViewNodeShortDisplay[title] wrapping a span. Sequence that worked: click the child div.mstrTreeViewNodeConnector to EXPAND the hierarchy (Products -> Category/Item/Subcategory/Supplier/Brand/...), then click the attribute node, then span.mstrBGIcon_tbAdd (title='Add') to move it into Selected, where it expands into 'Category | Qualify | Form | Equals | Value'. Adding the HIERARCHY itself (dblclick or Add) never moves it - only an ATTRIBUTE inside it can be added.

## The prompt-validation Notification modal is mstrd-* (not mstrmojo): dismiss via div.mstrd-ActionLinkContainer-text with text OK - it overlays the prompt editor and silently swallows clicks until dismissed

```text
const d=[...document.querySelectorAll('div.mstrd-ActionLinkContainer-text')].find(e=>e.offsetHeight>0 && e.textContent.trim()==='OK');
d.setAttribute('data-qa-notifok','1'); // then: playwright-cli click '[data-qa-notifok="1"]'
// guard: document.body.innerText.includes('Please review your answers') === false
```

Evidence: scenario-34, Library 26.08. The prompt-validation 'Notification' modal ('Please review your answers...') is a mstrd-* React dialog, NOT a mstrmojo Alert. The documented transient-alert recipe (.mstrmojo-Button with text OK, [id^=mojoAlert]) matches ZERO nodes here: a probe of '.mstrmojo-Button,button,input[type=button]' filtered to text 'OK' returned none. Its real OK is div.mstrd-ActionLinkContainer-text. While this modal is up it OVERLAYS the prompt editor and silently swallows clicks - a click on the 'Form' anchor beneath it returned success but did nothing, and only a screenshot revealed the modal was still open.
## Inventory lists subset report as cube+prompt+report-filter. Probe `.mstrPromptEditor` on every open: when it is visible, Apply defaults via `div.mstrPromptEditorButtonRun`; when it is absent and VIEW FILTERS already paint, there is nothing to Apply.

```text
playwright-cli --raw eval '() => ({
  promptEditor: !!document.querySelector(".mstrPromptEditor"),
  pec: (document.querySelector(".mstrd-PromptEditorContainer")||{}).children && document.querySelector(".mstrd-PromptEditorContainer").children.length,
  pecH: document.querySelector(".mstrd-PromptEditorContainer") && document.querySelector(".mstrd-PromptEditorContainer").getBoundingClientRect().height,
  bar: (document.querySelector(".mstrd-FilterSummaryBar")||{}).innerText
})'
# promptEditor true  -> click div.mstrPromptEditorButtonRun (Apply defaults)
# promptEditor false + pec 0 / height 0 + VIEW FILTERS already on the bar -> continue; do not wait forever
```

Evidence: Isolated-tab opens of inventory `subset report` `CDECB1F1A74CC0DBF66DE1960E0D096C` sometimes skipped the dialog (VIEW FILTERS already applied, 2×24 grid). Later search-opens of the same object showed `.mstrPromptEditor` (Subcategory Selected: Art & Architecture) and required Apply, then 1×2. Skipping Apply on a visible prompt leaves an empty grid; waiting for a prompt that never mounts hangs the unit.
## Overview — prompt types at runtime

| User-facing type | What the user does | Underlying prompt type |
|---|---|---|
| List selection | Pick items from Available → Selected panels | Attribute Element / Object prompt |
| Typed value | Enter a date, number, or text in a field | Value (Constant) prompt |
| Attribute filter | Build a filter qualification on an attribute | Hierarchy / Attribute Qualification prompt |
| Metric filter | Build a filter qualification on a metric | Metric Qualification prompt |

---

## Common prompt page structure

- Prompts are presented **sequentially** — one prompt or a group per page
- **Next** button advances to the next prompt when more remain
- **Run Report** / **Run Document** button appears on the last prompt or the summary page
- Bottom of prompt page: optional **Report Message Name** field — renaming here affects only your personal History List copy, not the source object
- **Reprompt** icon on the Standard toolbar: re-opens the prompt dialog after a report has run, allowing new answers without navigating away

---

## Testing checklist — prompt answering UI

- [ ] Prompt dialog appears immediately after clicking a prompted report/dashboard
- [ ] Correct prompt type rendered for each prompt (list / text field / attribute filter / metric filter)
- [ ] Default answers pre-populate where configured
- [ ] Required prompts block execution and show an error when unanswered
- [ ] List search syntax works: `*`, `"exact"`, `%`, `[Form]:value`
- [ ] **Next** navigates between multiple prompts; **Run Report** fires after the last
- [ ] After running: **Reprompt** icon re-opens the dialog
- [ ] Personal answers: **Load Answers** button appears when feature is enabled; saved answers are selectable
- [ ] For `{&PromptN&}` token scenarios: each prompt answer appears resolved in dashboard content after execution; no raw `{&PromptN&}` strings remain
