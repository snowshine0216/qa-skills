**Purpose:** **Prompted reports** in the Library report editor — re-prompt controls per surface, reading a saved default vs a live-instance echo, Save-As prompt options, element-list and object prompts, and personal saved answers.
**Related:** [../README.md](../README.md), [./README.md](./README.md), [./save-and-save-as.md](./save-and-save-as.md), [../prompt-answering-ui.md](../prompt-answering-ui.md), [../prompt-concepts.md](../prompt-concepts.md), [../../_shared/prompt-on-first-run.md](../../_shared/prompt-on-first-run.md)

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
## Seamless Edit with current selections switches the live instance via PUT .../instances/{id}/renderMode 204; it does not create an excludeData design instance or re-prompt.

```text
playwright-cli network --filter renderMode  # PUT /api/dossiers/<oid>/instances/<instId>/renderMode => 204. Negative: performance resources matching excludeData=true === []. Oracle: .mstrPromptEditor absent, span.single-icon-library-resume absent, footer Last Updated unchanged.
```

Evidence: After Edit with current selections on a live prompted consumption instance 23634126864B9FF060D540B534C5B4BB, network showed PUT /api/dossiers/3F1269F1174613C42C4853BE491D0F98/instances/23634126864B9FF060D540B534C5B4BB/renderMode => 204 (twice) then GET the same instance includeTOC resultFlag=3 checkPrompted=true => 200. Zero excludeData=true. Zero POST of a new instance id. URL gained /edit in place (.../K53--K46/edit). Footer Last Updated stayed 09/10/2026 1:48:01 PM (consumption stamp). .mstrPromptEditor absent; span.single-icon-library-resume absent; report-authoring-toolbar-pause present.
## Seamless Edit with current selections does not carry the consumption undo stack into the report editor: authoring Undo/Redo stay disabled even when consumption Undo was enabled.

```text
After consumption sort enables [data-feature-id=navbar-undo] (aria-disabled=false), hover .icon-v-down.edit-nav-arrow then click .mstrd-EditItemContainer 'Edit with current selections'. Oracle: [data-feature-id=report-authoring-toolbar-undo] and [data-feature-id=report-authoring-toolbar-redo] keep class disabled and aria-disabled=true (opacity 0.5, pointer-events none). Consumption navbar-undo/redo unmount. Do not click navbar-authoring-enter and do not File > Save onto the source.
```

Evidence: On 3F1269F1174613C42C4853BE491D0F98 consumption after Cost Sort Ascending, [data-feature-id=navbar-undo] was enabled (aria-disabled=false, class mstr-nav-icon icon-tb_undo, no disabled token). Hover .icon-v-down.edit-nav-arrow opened Edit with current selections; clicking it navigated this tab to .../K53--K46/edit. Authoring [data-feature-id=report-authoring-toolbar-undo] and [data-feature-id=report-authoring-toolbar-redo] were both aria-disabled=true with class disabled, opacity 0.5, pointer-events none. Consumption navbar-undo/redo were absent. Grid Cost-asc order Literature $58,065 ... Science & Technology $155,087 was preserved. .mstrPromptEditor absent; resume absent; Last Updated unchanged 09/10/2026 1:48:01 PM. Did not File > Save.
## Edit with current selections keeps outline-compact mode but resets group expand/collapse to all-collapsed.

```text
const scope=document.querySelector('[id*="KFDA44F8A46D3E8CDC0DA87ADEADC8265"]');
[...scope.querySelectorAll('.ag-row')].filter(r=>r.offsetHeight>0).map(r=>({id:r.getAttribute('row-id'), aria:r.getAttribute('aria-expanded'), level:[...r.classList].find(c=>c.startsWith('ag-row-level-')), text:(r.querySelector('[col-id=ag-Grid-AutoColumn]')||{}).innerText}));
// consumption after expand 2020: 2020 aria-expanded true + Books/Electronics level-1; 2021 false
// editor after seamless: 2020 and 2021 both aria-expanded false, no level-1 rows
```

Evidence: On normalReportOutlineMode 977C11C542DA039CFFC2129C8FD6F0ED, consumption outline-compact (Year auto-column + Cost) had 2020 expanded (aria-expanded true, children Books $510,239 and Electronics $4,970,513) and 2021 collapsed. After hover .icon-v-down.edit-nav-arrow then click .mstrd-EditItemContainer 'Edit with current selections', URL gained /edit in place, PUT renderMode 204 twice on instance 1F60D36F984FBA306BF937BDFC82C12D, Last Updated stayed 09/10/2026 2:39:41 PM, .mstrPromptEditor absent. Editor vizKey KFDA44F8A46D3E8CDC0DA87ADEADC8265 still outline-compact (Year + Cost) but both 2020 and 2021 were collapsed (aria-expanded false, ag-row-group-contracted, no ag-row-level-1 children) on first probe and 8s re-probe. Did not File > Save. Screenshots 004-after-expand-2020.png vs 007-editor-after-seamless.png / 008-editor-outline-reprobe.png.
## Edit with current selections keeps a consumption Number Format change (Cost Automatic $ -> Percentage %) on the editor vizKey grid.

```text
Change Cost via consumption Number Format Percentage, then hover .icon-v-down.edit-nav-arrow and click .mstrd-EditItemContainer 'Edit with current selections'. Oracle: vizKey-scoped .ag-cell[col-id=cost2] still end with % and match consumption; ALL OBJECTS .ag-root[0] is not the oracle. Do not click navbar-authoring-enter and do not File > Save onto the source.
```

Evidence: On 3F1269F1174613C42C4853BE491D0F98 consumption, Cost header Number Format Automatic -> Percentage via .nf-shortcut-percentage + Apply. Consumption Cost cells changed from ,065 / ,289 / ,622 / ,046 / ,381 / ,087 to 5806452.60% / 6328887.50% / 6362162.30% / 7604626.90% / 9038113.50% / 15508727.00%. Hover .icon-v-down.edit-nav-arrow then click .mstrd-EditItemContainer Edit with current selections (did not click navbar-authoring-enter). URL gained /edit in place. vizKey KFDA44F8A46D3E8CDC0DA87ADEADC8265 Cost cells matched the percent strings exactly. ALL OBJECTS .ag-root[0] was name/type/dateModified/description. .mstrPromptEditor absent; resume absent; Last Updated unchanged 09/10/2026 3:05:46 PM. Did not File > Save.
## After seamless Edit with current selections, inspect live object-prompt answers via report-authoring-toolbar-prompt; Cancel (not Apply) leaves .mstrPromptEditor absent and data retrieval on.

```text
playwright-cli click '[data-feature-id=report-authoring-toolbar-prompt]'; # Selected cart is live answers; then playwright-cli click 'div.mstrPromptEditorButtonCancel'. Do not File > Save onto the source.
```

Evidence: After hover .icon-v-down.edit-nav-arrow then click .mstrd-EditItemContainer 'Edit with current selections' on 3F1269F1174613C42C4853BE491D0F98, URL gained /K53--K46/edit, PUT renderMode 204 twice on instance DE217A3D4F43BE6372E4E399848A23A4, .mstrPromptEditor absent, resume absent, pause present, footer 24 Rows, 1 Columns Last Updated unchanged 3:05:46 PM. Opening [data-feature-id=report-authoring-toolbar-prompt] (aria-label Re-Prompt) showed Selected: Category Subcategory and Region Northeast. Cancel via div.mstrPromptEditorButtonCancel restored promptVis false with data retrieval still on. Did not File > Save.
## RPT_Static physical report with Prompt, do not prompt does not present .mstrPromptEditor on consumption or seamless Edit with current selections; skip CS-2 prompt-answer steps.

```text
playwright-cli --raw eval '() => ({ promptVis: !![...document.querySelectorAll(".mstrPromptEditor")].find(e=>e.offsetParent), href: location.href })'
# expect promptVis false on consumption and after Edit with current selections. Do not click navbar-reprompt or Apply.
```

Evidence: Consumption open of report with Prompt, do not prompt (1EF42E34BA4F3E80C4079FADDB99A4A8) at /K53--K46 (no /edit) showed .mstrPromptEditor count 0, no PromptEditorContainer overlay, REPORT FILTERS Year (in list 2016, 2014), footer 0 Rows, 0 Columns (Last Updated: 09/10/2026 3:30:12 PM). After hover .icon-v-down.edit-nav-arrow then click .mstrd-EditItemContainer Edit with current selections, URL gained /edit in place; promptCount 0; resume icon absent; pause toolbar present. Did not invent a prompt cycle.
## After seamless Edit with current selections, hierarchy-attribute prompt answers remain visible on report-authoring-toolbar-prompt; Cancel leaves .mstrPromptEditor absent and data retrieval on.

```text
playwright-cli click '[data-feature-id=report-authoring-toolbar-prompt]'; # Selected: Year Select In List 2020, 2021, 2022, 2023; then playwright-cli click 'div.mstrPromptEditorButtonCancel'. Oracle: .mstrPromptEditor absent, span.single-icon-library-resume absent, pause present. Do not File > Save onto the source.
```

Evidence: After Add to Library (navbar-add-to-library-report unmounted), Year header Sort Descending, hover .icon-v-down.edit-nav-arrow then click .mstrd-EditItemContainer Edit with current selections (did not click navbar-authoring-enter). URL gained /K53--K46/edit. PUT renderMode 204 twice on instance 4BEF68B6154CFC95A12D5C9E1E79CA0D. .mstrPromptEditor absent; span.single-icon-library-resume absent; span.single-icon-library-pause present; footer Last Updated stayed 09/10/2026 3:32:12 PM with 1461 Rows, 0 Columns and 2023 dates first. Opening [data-feature-id=report-authoring-toolbar-prompt] (aria-label Re-Prompt) showed Selected: Year Select In List 2020, 2021, 2022, 2023 matching consumption. Cancel via div.mstrPromptEditorButtonCancel restored promptVis false with pause still present. Did not File > Save.
## After seamless Edit with current selections, inspect live Attribute Qualification answers via report-authoring-toolbar-prompt; Cancel leaves .mstrPromptEditor absent and data retrieval on.

```text
playwright-cli click '[data-feature-id=report-authoring-toolbar-prompt]'
# oracle: .mstrPromptEditor innerText includes 'Selected: Year Qualify ID Equals 2021'
playwright-cli click 'div.mstrPromptEditorButtonCancel'
# then: .mstrPromptEditor absent; span.single-icon-library-resume absent; [data-feature-id=report-authoring-toolbar-pause] present
```

Evidence: After Add to Library then hover .icon-v-down.edit-nav-arrow (caret unmounted; menu already open) and click .mstrd-EditItemContainer 'Edit with current selections' on QA-AttrQual-Prompt-Report 476F29920A4901D9F078F99C4F7EF855, URL gained /K53--K46/edit, PUT renderMode 204 twice on instance 547F0346E74A2805195EEE9F87B79F4E, .mstrPromptEditor absent, resume absent, report-authoring-toolbar-pause present, footer 1 Rows, 2 Columns Last Updated unchanged 09/10/2026 3:36:25 PM, grid 2021 / $4,779 / 12.39%. Opening [data-feature-id=report-authoring-toolbar-prompt] (aria-label Re-Prompt) showed Selected: Year Qualify ID Equals 2021. Cancel via div.mstrPromptEditorButtonCancel restored promptVis false / promptPresent false with data retrieval still on. Did not File > Save. Did not click navbar-authoring-enter.
## Ordinary Library /edit of a template-prompted report hydrates an empty template with Resume/Re-Execute/Re-Prompt disabled, so CS-4 execute-in-editor cannot start even though Report Properties still lists the Template Objects prompt.

```text
playwright-cli goto '.../app/<proj>/<oid>/edit'; // wait filter-icon + Data Retrieval Paused
playwright-cli --raw eval '() => ({axis:[...document.querySelectorAll(".template-editor-content-rows,.template-editor-content-columns,.template-editor-content-metrics")].map(e=>(e.innerText||"").trim()), resumeDis:document.querySelector("[data-feature-id=report-authoring-toolbar-resume]").getAttribute("aria-disabled"), reexecDis:document.querySelector("[data-feature-id=report-authoring-toolbar-re-execute]").getAttribute("aria-disabled")})'
# => axis Rows (0)/Columns (0)/Metrics (0); resumeDis/reexecDis 'true'. Prompt overlay on consumption intercepts navbar-authoring-enter.
```

Evidence: Ordinary /edit of TemplatePrompt2 EB7FB10640EEC36251DEC0A47DADC790 on Library 26.10: EDITOR PageBy/Rows/Columns/Metrics all (0), REPORT OBJECTS empty, span.single-icon-library-resume / report-authoring-toolbar-re-execute / report-authoring-toolbar-prompt all aria-disabled=true. File > Report Properties Prompt tab still lists 1 Template Objects Required False. Consumption of the same oid shows .mstrPromptEditor Template Objects (Available template2, Selected template1). Screenshots 003-editor-paused.png 006-report-properties-prompt.png 007-editor-empty-template.png.
## After execute and continue-edit, the Library report editor replaces the template prompt on the EDITOR template with the executed first-grid objects (template2 Category/Subcategory/Revenue) even though Re-Prompt still shows Template Objects.

```text
After Template 2 Apply then hover .icon-v-down.edit-nav-arrow and click .mstrd-EditItemContainer 'Edit with current selections':
playwright-cli --raw eval '() => ({chips:[...document.querySelectorAll(".object-card-item-unit")].filter(e=>e.offsetHeight>0).map(e=>(e.innerText||"").trim()), axis:[...document.querySelectorAll(".template-editor-content-rows,.template-editor-content-columns,.template-editor-content-metrics")].map(e=>(e.innerText||"").replace(/\s+/g," ").trim())})'
# => chips Category 6, Subcategory, Metric Names, Revenue; axis Rows (2) / Columns (1) / Metrics (1). No Template Objects chip. Re-Prompt still Selected: template2.
```

Evidence: After answering Template Objects=template2 on TemplatePrompt2 consumption (24 Rows 1 Columns Category/Subcategory/Revenue) then Edit with current selections, URL gained /K53--K46/edit, PUT renderMode 204 twice on instance C23D3720814C3965CC1FC7B61977FF8A. EDITOR chips were Category 6, Subcategory, Metric Names, Revenue (Rows (2)/Columns (1)/Metrics (1)); REPORT OBJECTS listed those same objects; zero prompt chips. Re-Prompt still opened Template Objects with Selected: template2. Footer Last Updated stayed 09/10/2026 3:41:39 PM. Screenshots 010-consumption-template2-grid.png 013-editor-after-execute-continue-edit.png 014-reprompt-still-template-objects.png.
## After seamless Edit with current selections, metric-qualification answers remain visible as FILTER Report Filter text (PMT_MetricQual_Revenue (a qualification) Revenue > 5000000) while .mstrPromptEditor stays absent; toolbar Re-Prompt echoes the same live answers.

```text
document.querySelector('.ant-tabs-tab-btn .tab-icon.filter-icon').click(); // Report Filter: PMT_MetricQual_Revenue(a qualification) Revenue > 5000000
playwright-cli click '[data-feature-id=report-authoring-toolbar-prompt]'; // Selected: Revenue Greater than 5000000 at level Default
playwright-cli click 'div.mstrPromptEditorButtonCancel'; // .mstrPromptEditor absent, data retrieval on
```

Evidence: After Edit with current selections on RPT_MetricQualPrompt E5450999DB415DCDF6CFE4BAF7C8C53D, FILTER tab Report Filter showed 'PMT_MetricQual_Revenue(a qualification) Revenue > 5000000' with .mstrPromptEditor absent, resume absent, pause present, footer Last Updated unchanged 09/10/2026 3:36:44 PM. Opening [data-feature-id=report-authoring-toolbar-prompt] then showed Selected: Revenue Greater than 5000000 at level Default. Cancel via div.mstrPromptEditorButtonCancel restored promptVis false with data retrieval still on. vizKey KFDA44F8A46D3E8CDC0DA87ADEADC8265 cells Electronics $24,391,303. PUT renderMode 204 twice on instance CBFAF23C3B44150269005CA3E6BAD63E. Did not File > Save.
## After seamless Edit with current selections, date Value prompt answers remain visible on report-authoring-toolbar-prompt; Cancel leaves .mstrPromptEditor absent and data retrieval on.

```text
playwright-cli click '[data-feature-id=report-authoring-toolbar-prompt]'
# oracle: .mstrPromptEditor input[id].value === '1/1/2022'
playwright-cli click 'div.mstrPromptEditorButtonCancel'
# then: .mstrPromptEditor absent; span.single-icon-library-resume absent; [data-feature-id=report-authoring-toolbar-pause] present
```

Evidence: After Add to Library (navbar-add-to-library-report unmounted), Revenue Sort Ascending (Web $2,399,894 then USA $12,458,970; keep only/exclude absent), hover .icon-v-down.edit-nav-arrow then click .mstrd-EditItemContainer Edit with current selections (did not click navbar-authoring-enter). URL gained /K53--K46/edit. PUT renderMode 204 twice on instance CA157AC3CF40E2E5127D5AAF8C2D75B8. .mstrPromptEditor absent; resume absent; report-authoring-toolbar-pause present; footer Last Updated unchanged 09/10/2026 4:01:11 PM. Opening [data-feature-id=report-authoring-toolbar-prompt] showed class-less #id_mstr44_txt value 1/1/2022 matching consumption. Cancel via div.mstrPromptEditorButtonCancel restored promptVis false with pause still present. Did not File > Save.
## After seamless Edit with current selections, metric-level object prompt answers remain visible on report-authoring-toolbar-prompt as Selected: Category; Cancel leaves .mstrPromptEditor absent and data retrieval on.

```text
playwright-cli click '[data-feature-id=report-authoring-toolbar-prompt]'; # Selected: Category; then playwright-cli click 'div.mstrPromptEditorButtonCancel'. Oracle: .mstrPromptEditor absent, span.single-icon-library-resume absent, [data-feature-id=report-authoring-toolbar-pause] present.
```

Evidence: RPT_LevelPrompt 9D156B05EC42F55B12C9639355358883 consumption answered Selected: Category then Edit with current selections. PUT renderMode 204 twice on instance C0AA1D5CE1470BEB2E59599791328F3C. Editor [data-feature-id=report-authoring-toolbar-prompt] showed Selected: Category. Cancel via div.mstrPromptEditorButtonCancel restored promptVis false with pause present and resume absent. Last Updated stayed 09/10/2026 3:59:56 PM. Did not File > Save.
## After seamless Edit with current selections, nested Region-gates-CallCenter answers remain as Prompt answers (outer Selected Southeast, inner Selected Atlanta) and FILTER Report Filter still shows the inner prompt qualification; .mstrPromptEditor is absent until Re-Prompt.

```text
playwright-cli click '[data-feature-id=report-authoring-toolbar-prompt]'
# outer: Selected: Southeast
playwright-cli click 'div.mstrPromptEditorButtonRun'
# inner: Selected: Atlanta; Available: Miami
playwright-cli click 'div.mstrPromptEditorButtonCancel'
# FILTER: PMT_NestedInner_CallCenter(Attribute elements) Call Center in Atlanta; .mstrPromptEditor absent
```

Evidence: After hover .icon-v-down.edit-nav-arrow then click .mstrd-EditItemContainer 'Edit with current selections' on RPT_NestedPrompt CD1249EC934C1469D6C661847DA4821A (consumption answers Region=Southeast then Call Center=Atlanta, instance 1318BFC9FD4BA35E9B336D9487388FD5), URL gained /K53--K46/edit, PUT renderMode 204 twice, .mstrPromptEditor absent, resume absent, pause present, footer Last Updated unchanged 09/10/2026 4:00:39 PM with Atlanta $1,052,108 + Total. FILTER Report Filter: PMT_NestedInner_CallCenter(Attribute elements) Call Center in Atlanta. Re-Prompt Index 1 Region Selected: Southeast; Apply advanced to inner Selected: Atlanta Available: Miami (1-2 of 2). Cancel via div.mstrPromptEditorButtonCancel restored promptVis false with data retrieval still on. Did not File > Save. Did not click navbar-authoring-enter.
## After Edit with current selections, object prompt answers remain as REPORT OBJECTS / Rows chips matching the consumption Selected set; FILTER has no Prompt answers sub-tab and the prompt dialog stays absent.

```text
const selected='Category Subcategory';
const rows=(document.querySelector('.template-editor-content-rows')||{}).innerText;
// Rows (3) Metric Names Category Subcategory
const tabs=[...document.querySelectorAll('.tab-view-tab')].map(e=>e.innerText.trim());
// ['Report Filter','View Filter'] — no Prompt answers
!![...document.querySelectorAll('.mstrPromptEditor')].find(e=>e.offsetParent) // false
// do NOT click [data-feature-id=report-authoring-toolbar-prompt] (aria Re-Prompt)
```

Evidence: After Edit with current selections on Save As copy RPT_NormalObjectPrompt 0C8EF0EE9F4988A505BC08B2A2E1D2DD, FILTER sub-tabs were only Report Filter and View Filter. No tab or header text Prompt answers. Consumption Selected cart was Category Subcategory (Region Northeast). Editor REPORT OBJECTS listed Category, Subcategory, Cost; Rows (3) chips Metric Names Category Subcategory. .mstrPromptEditor absent; pecH 0; pause present; resume absent. Re-Prompt is [data-feature-id=report-authoring-toolbar-prompt] aria-label Re-Prompt — do not click it for this remain-visible oracle because that re-opens the prompt dialog.
## After execute+continue-edit of a template-prompted report, REPORT OBJECTS and EDITOR zones are replaced by Template 2 first-grid even while Re-Prompt still shows the Template Objects prompt.

```text
playwright-cli click '[data-qa-resume="1"]'
# answer Template Objects Selected: template2; Apply div.mstrPromptEditorButtonRun
# oracle: .report-objects innerText and .template-editor-content-rows
# paused: 'template object prompt' + Rows (0)
# after execute while /edit: 'Category 6 Subcategory Revenue' + Rows (2) Category 6 Subcategory
# Re-Prompt [data-feature-id=report-authoring-toolbar-prompt] still opens .mstrPromptEditor Selected: template2
```

Evidence: Save As copy RPT_TemplatePrompt 21FCCB813F4CB7B39544BFA73751219D on qa-an earlier run-w5 /edit. Paused editor REPORT OBJECTS showed only 'template object prompt' with EDITOR PageBy(0) Rows(0) Columns(0) Metrics(0). Resume raised Template Objects prompt; Selected template2 then Apply. Still on /K53--K46/edit, pause present. REPORT OBJECTS became Category 6 / Subcategory / Revenue; EDITOR Rows(2) Category 6 Subcategory, Columns(1) Metric Names, Metrics(1) Revenue; footer 24 Rows, 1 Columns; body hasTemplateObjectPrompt false; FILTER tabs Report Filter and View Filter only (no Prompt answers). Re-Prompt still opened Template Objects Selected: template2. Did not File > Save onto source EB7FB10640EEC36251DEC0A47DADC790.
## Element prompt answers remain after seamless Edit as FILTER Report Filter 'Country in USA', not a Prompt answers tab.

```text
const p=[...document.querySelectorAll('.filter-expression-predicate')].find(e=>e.getAttribute('aria-label')==='Prompt Qualification');
// p.className includes predicate-type-predicate_element_list
// p.innerText includes 'Country in USA'
// FILTER tabs: Report Filter / View Filter only; .mstrPromptEditor absent
```

Evidence: After Edit with current selections on Save As copy 61AAD41909469AD01590CBAC71ACD863, FILTER sub-tabs were Report Filter and View Filter only (no Prompt answers tab). Report Filter predicate aria Prompt Qualification class predicate-type-predicate_element_list text 'PMT_AttributeElementPrompt(Attribute elements) Country in USA'. .mstrPromptEditor absent, pecH 0, pause present, resume absent. Re-Prompt toolbar not clicked.
## An unprompted static report does not invent a prompt cycle on Edit with current selections: the editor reuses the live instance (newDocumentInstance=false + renderMode 204) with data retrieval on even when a Year report filter leaves 0 rows.

```text
playwright-cli mousemove 800 400
playwright-cli mousemove 1613 24
# caret unmounts; one .mstrd-EditItemContainer 'Edit with current selections'
playwright-cli click '.mstrd-EditItemContainer'
# oracle: URL gains /edit in place; POST .../instances?newDocumentInstance=false 201; PUT .../renderMode 204; .mstrPromptEditor absent; [data-feature-id=report-authoring-toolbar-pause] present; span.single-icon-library-resume absent; Last Updated unchanged
```

Evidence: Save As copy RPT_Static oid A1EB82778E4A99FAD05BFA9484ED4C8C opened in consumption /K53--K46 (not /edit, not source 1EF42E34BA4F3E80C4079FADDB99A4A8, not RPT_OptionalPrompt). No .mstrPromptEditor. Add to Library unmounted. REPORT FILTERS Year (in list 2016, 2014) with empty-data message and footer 0 Rows, 0 Columns (Last Updated: 09/11/2026 10:10:25 AM). Leave/re-enter .icon-v-down.edit-nav-arrow (mousemove 800 400 then 1613 24) opened one-item .mstrd-EditItemContainer Edit with current selections and unmounted the caret. Clicking only that LI navigated this tab to .../K53--K46/edit. POST .../instances?newDocumentInstance=false&isNewReport=false&useDocumentInstance=true => 201 instance DA5FDA5BB440C8298554548199B0042F; PUT .../renderMode => 204 twice; zero excludeData. promptVis false; Pause Data Retrieval present; resume absent; Last Updated unchanged. FILTER Report Filters Year 2016 2014; Prompt answers absent. Toolbar Re-Prompt exists but no dialog. Did not click navbar-authoring-enter. Did not File > Save.
## After seamless Edit with current selections, hierarchy-attribute answers remain as FILTER Report Filter Year in 2020-2023 and as Re-Prompt Selected Year Select In List 2020-2023; Cancel leaves the prompt dialog absent with data retrieval on.

```text
document.querySelector('.ant-tabs-tab-btn .tab-icon.filter-icon').click();
# FILTER tabs Report Filter / View Filter; predicate 'Year in 2020, 2021, 2022, 2023'
playwright-cli click '[data-feature-id=report-authoring-toolbar-prompt]'
# Selected: Year Select In List 2020, 2021, 2022, 2023
playwright-cli click 'div.mstrPromptEditorButtonCancel'
# .mstrPromptEditor absent; span.single-icon-library-resume absent; report-authoring-toolbar-pause present
```

Evidence: After hover leave/re-enter .icon-v-down.edit-nav-arrow then click only .mstrd-EditItemContainer on Save As copy RPT_HierarchyAttrPrompt 33C395813644C11CE74FF4A5BA1DFD22, URL gained /K53--K46/edit. POST instances?newDocumentInstance=false 201 then PUT .../instances/C94E7F205C4EFEE7CD5CDF97E882DAA0/renderMode 204 twice; zero excludeData. FILTER tabs were Report Filter and View Filter only (no Prompt answers tab). Report Filter predicate aria Prompt Qualification text 'Attributes of the Time hierarchy(a qualification) Year in 2020, 2021, 2022, 2023'. Opening [data-feature-id=report-authoring-toolbar-prompt] showed Selected: Year Select In List 2020, 2021, 2022, 2023 matching consumption. Cancel via div.mstrPromptEditorButtonCancel restored promptVis false, pecH 0, pause present, resume absent. Did not File > Save onto source 4A368F5F7A4037A3C66FEB9E7AFA71DD.
## Attribute Qualification answers remain after seamless Edit as FILTER Report Filter predicate_prompt_qualification, not a Prompt answers sub-tab.

```text
document.querySelector('.ant-tabs-tab-btn .tab-icon.filter-icon').click(); [...document.querySelectorAll('.tab-view-tab')].map(e=>e.innerText.trim()); // ['Report Filter','View Filter']
(document.querySelector('.filter-expression-predicate.predicate-type-predicate_prompt_qualification')||{}).innerText; // QA-AttrQual-Prompt(a qualification) Year (ID) = 2021
```

Evidence: After Edit with current selections on RPT_AttrQualPrompt 503AAEE5494AC5DB83178F81CE2E3B2B, FILTER sub-tabs were Report Filter and View Filter only (no Prompt answers tab). Report Filter showed QA-AttrQual-Prompt(a qualification) Year (ID) = 2021 with class predicate-type-predicate_prompt_qualification aria Shortcut to a Prompt. .mstrPromptEditor absent; pecH 0; pause present; resume absent; PUT renderMode 204 twice on instance C397276BDA47AFFA4C891CB8DD6FA1DD; zero excludeData.
## Save As on a Library report with no template prompt still mounts hidden Keep this report prompted (aria-checked true, 0x0); the visible dialog has no Prompt Options, and save still leaves the executed grid rather than a Template Objects prompt.

```text
const dlg=document.querySelector('.mstrmojo-SaveAsEditor');
const vis=e=>{const r=e.getBoundingClientRect(); const s=getComputedStyle(e); return r.width>0&&r.height>0&&s.visibility!=='hidden'&&s.display!=='none';};
const keep=dlg.querySelector('.mstrmojo-CheckBox.chkBox');
({t:(keep.textContent||'').trim(), aria:keep.getAttribute('aria-checked'), vis:vis(keep), w:keep.getBoundingClientRect().width});
// => vis false, w 0, aria 'true'. Do not treat hidden keep=true as a keep-template-prompt outcome; assert EDITOR chips/axis instead.
```

Evidence: RPT_Static A1EB82778E4A99FAD05BFA9484ED4C8C Save As .mstrmojo-SaveAsEditor: visible checkboxes were only Certified Report and Set as Template. Keep this report prompted (.mstrmojo-CheckBox.chkBox) and Prompt Options label existed in DOM at 0x0 y=0 (not vis). JS click left aria-checked=true. POST .../instances/saveAs => 201 still sent promptOptions.saveAsTemplateWithPrompts:true. Post-save copy 33D034852C4F30EB7A07109D457FF9C9 editor chips Month/Year, hasTemplateObjectPrompt false.
## After execute+continue-edit of a template-prompted report, Save As with Keep this report prompted ON preserves the Template Objects prompt on the new object; Save As with that checkbox OFF bakes Template 2 first-grid objects and drops the prompt. Fresh /edit (not live Re-Prompt) is the discriminating oracle.

```text
keep (flags on): fresh /edit reportObjects==='All template object prompt', Rows(0), Resume raises .mstrPromptEditor Template Objects Selected: template2\nreplace (flags off): fresh /edit reportObjects==='All Category 6 Subcategory Revenue', Rows(2)/Columns(1)/Metrics(1), Resume executes 24 Rows with .mstrPromptEditor absent
```

Evidence: scenario-34 keep vs replace Save As on RPT_TemplatePrompt 21FCCB813F4CB7B39544BFA73751219D after Template 2 execute-and-continue-edit. Keep copy s34keep44cca1 oid 939B0FE5024A3E719F6DF08F427881E6; replace copy s34repl44cca1 oid BF130B9036498C2D968ADEAD78BD6258. Fresh /edit after navigating away to /app.
## Operator-confirmed Save As copy RPT_NotInUserLibrary has no object prompt, so Re-Prompt cannot change an answer to Category Electronics.

```text
playwright-cli click '[data-feature-id=report-authoring-toolbar-prompt]'; // POST rePrompt 200, .mstrPromptEditor absent
// File > Report Properties Prompt: 'No prompt is available to order.'
```

Evidence: RPT_NotInUserLibrary F9D238CF954AFB28C9909C9E0DA02B92 consumption skipped .mstrPromptEditor. After Edit with current selections, [data-feature-id=report-authoring-toolbar-prompt] POST .../rePrompt => 200 twice with .mstrPromptEditor absent. File > Report Properties Prompt tab: 'No prompt is available to order.' REPORT OBJECTS Customer/Year/metrics; FILTER tabs Report Filter and View Filter only.
## RPT_OptionalPrompt Save As copy has no optional prompt; File>Report Properties Prompt Order is empty so it cannot attest optional-to-required.

```text
playwright-cli click '[data-feature-id=report-authoring-menubar-file]'; then JS click visible [data-feature-id=report-authoring-menubar-file-report-properties] span[role=button]; click Prompt tab; oracle: span.no-prompt-tip 'No prompt is available to order.' Do not File > Save onto source 1EF42E34BA4F3E80C4079FADDB99A4A8.
```

Evidence: Save As copy RPT_OptionalPrompt oid 489A5FD74B405EDBA4410F9337523A82 (not source 1EF42E34BA4F3E80C4079FADDB99A4A8, not RPT_Static A1EB82778E4A99FAD05BFA9484ED4C8C). Consumption /K53--K46: .mstrPromptEditor absent, navbar-reprompt absent, REPORT FILTERS Year (in list 2016, 2014), 0 Rows. After Edit with current selections, File > Report Properties Prompt tab selected shows Prompt Order / span.no-prompt-tip 'No prompt is available to order.' FILTER tabs Report Filter / View Filter only (no Prompt answers). Predicate Year 2016 2014 class predicate_element_list aria Attribute Qualification. Re-Prompt POST .../rePrompt => 200 with .mstrPromptEditor absent. Did not File > Save.
## Consumption of RPT_NotInUserLibrary and its Save As copy is an unprompted Customer/Year grid; Category Electronics is not present because the fixture has no object prompt.

```text
playwright-cli --raw eval '() => ({ promptVis: !!document.querySelector(".mstrPromptEditor"), headers: [...document.querySelectorAll(".ag-header-cell")].map(e=>e.innerText), electronics: /Electronics/i.test(document.body.innerText), add: !!document.querySelector("[data-feature-id=navbar-add-to-library-report]") })'
```

Evidence: Fresh consumption of Save As copy S39_NotInLib_w3_20260914T0412 oid 1C377B245C462BF0FCBF79BED076E574 at /K53--K46: .mstrPromptEditor absent, headers Customer/Year/New Metric, Electronics absent in headers/cells/body, FILTERS (0), 40000 Rows, Add to Library absent. Original F9D238CF consumption: same Customer/Year headers, Electronics absent, FILTERS (0), navbar-add-to-library-report visible, My Library (14) for RPT_NotInUserLibrary has no F9D238CF row. Authoring already recorded Prompt tab 'No prompt is available to order.'
## Fresh search-open Last Updated + Category-only headers discriminate saved shortcut prompt defaults from a leftover My Library Category+Subcategory instance.

```text
playwright-cli click 'a[data-feature-id=navbar-go-to-home]'; /* search RPT_NormalObjectPrompt, click href containing 0C8EF0EE */ playwright-cli --raw eval '() => ({ promptVis:!![...document.querySelectorAll(".mstrPromptEditor")].find(e=>e.offsetParent), footer:(document.querySelector(".report-footer__right")||{}).innerText, headers:[...document.querySelectorAll(".ag-header-cell")].filter(e=>e.offsetHeight>0).map(e=>(e.innerText||"").trim()) })'
```

Evidence: After File>Save PromptOptionEditor keep-prompted + current answers as default (POST .../0C8EF0EE.../instances/save 201), leftover consumption before save was 24 Rows Category+Subcategory Last Updated 09/14/2026 1:00:29 PM. Fresh Global Search open of the same oid (navigate to /app first) landed /K53--K46 with promptVis false, headers Category+Cost (no Subcategory), Electronics $4,909,404, 5 Rows Last Updated 09/14/2026 1:15:17 PM.
## In-place File>Save discard current answers (saveAsWithAnswers:false) removes the object-prompt shortcut default so the next fresh consumption open re-prompts Selected:(none).

```text
playwright-cli click 'a[data-feature-id=navbar-go-to-home]'; /* committed search RPT_NormalObjectPrompt, click href containing 0C8EF0EE */ playwright-cli --raw eval '() => ({ promptVis:!![...document.querySelectorAll(".mstrPromptEditor")].find(e=>e.offsetParent), sel:(document.querySelector(".mstrListCartCellSelectedView")||{}).innerText, footer:(document.querySelector(".report-footer__right")||{}).innerText })'
```

Evidence: In-place File>Save PromptOptionEditor Keep this object prompted + and discard the current answers POSTed /api/model/reports/0C8EF0EE.../instances/save 201 body promptOptions.saveAsWithAnswers:false. includeShortcutInfo then showed object-prompt defaultAnswer:[]. Fresh go-home + Global Search open of the same oid landed /K53--K46 with .mstrPromptEditor visible, Selected:(none), Available Category Subcategory, 0 Rows 0 Columns. Contrast scenario-43 keep-as-default which skipped the prompt (promptVis false, Category+Cost 5 Rows).
## Discard-current-answers removes the object-prompt shortcut default (property 2) but leaves the Region value prompt's inherent default Northeast pre-filled.

```text
const pe=[...document.querySelectorAll('.mstrPromptEditor')].find(e=>e.offsetParent);
(pe.querySelector('.mstrListCartCellSelectedView')||{}).innerText; // 'Selected:\n(none)'
[...pe.querySelectorAll('input')].filter(e=>e.offsetHeight>0).map(e=>e.value); // ['Northeast']
```

Evidence: After File>Save discard (saveAsWithAnswers:false) the next consumption open showed object-prompt Selected:(none) while the required Region value input #id_mstr57_txt still pre-filled Northeast. includeShortcutInfo after save had object-prompt defaultAnswer:[] and Region defaultAnswer Northeast. This is not leftover live-instance echo: the object prompt was empty and the grid was 0 Rows.
## RPT_OptionalPrompt Save As copy consumption has no required prompt; align with authoring and do not treat the static Year filter as optional-to-required.

```text
playwright-cli --raw eval '() => ({ promptVis: !![...document.querySelectorAll(".mstrPromptEditor")].find(e=>e.offsetParent), navbarReprompt: !!document.querySelector("[data-feature-id=navbar-reprompt]"), filters: ((document.querySelector(".mstrd-FilterSummaryBar")||{}).innerText||"").replace(/\\s+/g," ").trim(), footer: ((document.querySelector(".report-footer__right")||{}).innerText||"").replace(/\\s+/g," ").trim() })'
```

Evidence: Fresh committed-search consumption of Save As copy RPT_OptionalPrompt oid 489A5FD74B405EDBA4410F9337523A82 at /K53--K46 (not /edit, not source 1EF42E34BA4F3E80C4079FADDB99A4A8, not RPT_Static A1EB82778E4A99FAD05BFA9484ED4C8C). .mstrPromptEditor absent, navbar-reprompt absent, REPORT FILTERS Year (in list 2016, 2014), footer 0 Rows, 0 Columns Last Updated 09/14/2026 2:25:08 PM, empty-data message, Add to Library visible. Authoring already recorded File>Report Properties Prompt Order 'No prompt is available to order.' Did not File > Save. Did not assert required-prompt consumption.
## All-tab Global Search open of shared Save As copy 0C8EF0EE after keep-as-default Save can reopen a later leftover persist-list instance (Category+Subcategory + VIEW FILTER Category Electronics) instead of the saved Category-only default.

```text
playwright-cli click 'a[data-feature-id=navbar-go-to-home]'; playwright-cli fill '[data-feature-id=navbar-search-input]' 'RPT_NormalObjectPrompt'; playwright-cli press Enter; /* click .mstrd-GlobalSearchResultListItem-link href containing 0C8EF0EE */ playwright-cli --raw eval '() => ({ promptVis:!![...document.querySelectorAll(".mstrPromptEditor")].find(e=>e.offsetParent), headers:[...document.querySelectorAll(".ag-header-cell")].filter(e=>e.offsetHeight>0).map(e=>(e.innerText||"").trim()), footer:(document.querySelector(".report-footer__right")||{}).innerText })' /* saved default: promptVis false, headers Category+Cost, 5 Rows; leftover trap: Subcategory present + VIEW FILTERS Category in list Electronics + later Last Updated */
```

Evidence: After scenario-43 authoring File>Save keep-prompted + current answers as default, fresh /app then committed Global Search All-tab name-link 0C8EF0EE opened /K53--K46 with promptVis false but leftover persist-list: headers Category+Subcategory+Cost, VIEW FILTERS Category In List Electronics, 7 Rows Cameras..Computers Total $4,909,404 Last Updated 09/14/2026 2:45:20 PM. Authoring discriminating oracle was Category+Cost (no Subcategory) Books/Music/Movies/Electronics $4,909,404 Total $7,253,683 Last Updated 1:15:17 PM. Same leftover scenario-42 consumption already recorded. Did not File > Save onto source 3F1269F1.
## Paused prompted-report File>Save As can POST promptOptions all-false even while Keep this report prompted is aria-checked true; the copy still re-prompts on Resume.

```text
playwright-cli network --filter saveAs --request-body
# paused source may show promptOptions all false despite Keep this report prompted aria-checked true
# oracle: fresh /edit + click [data-feature-id=report-authoring-toolbar-resume] => .mstrPromptEditor present
```

Evidence: File>Save As of paused Tutorial source 3F1269F1174613C42C4853BE491D0F98 to RPT_S36_AddRF. Keep this report prompted aria-checked true; radio 'use current answers as default' selected. POST .../instances/saveAs => 201 body promptOptions {saveAsWithAnswers:false, saveAsFilterWithPrompts:false, saveAsTemplateWithPrompts:false}. Fresh /edit of new oid CE96279168440DB5893D4AA70911AEEA + Resume still raised .mstrPromptEditor (Available Category Subcategory, Selected none).
## Library object-prompt cart on the normal-report object-prompt clone cannot answer Category Electronics: Available is Category/Subcategory attributes, not Category elements.

```text
const pe=[...document.querySelectorAll('.mstrPromptEditor')].find(e=>e.offsetParent); (pe.querySelector('.mstrListCartCellAvailableView')||{}).innerText; // 'Available:\nCategory\nSubcategory' or after Add: 'Available:\nSubcategory'; Selected never includes Electronics
```

Evidence: RPT_S36_PromptAns 7AE5239A clone of 3F1269F1 object prompt. Consumption and editor Re-Prompt carts Available Category/Subcategory only; Selected after Add Category; Electronics never a cart row. Grid still Books/Electronics/Movies/Music after File>Save 201.
## File>Save 201 keep-answers on RPT_S36_PromptAns skips the consumption prompt but the grid stays all Category elements (Books/Electronics/Movies/Music), not Category Electronics.

```text
playwright-cli click '[data-feature-id=library-search-reports-tab]'; /* click .mstrd-GlobalSearchResultListItem-link href containing 7AE5239A4B47BB6617FA3682A9975B2D */; playwright-cli --raw eval '() => ({ promptVis:!![...document.querySelectorAll(".mstrPromptEditor")].find(e=>e.offsetParent), headers:[...document.querySelectorAll(".ag-header-cell")].filter(e=>e.offsetHeight>0).map(e=>(e.innerText||"").trim()), rows:[...document.querySelectorAll(".ag-center-cols-container .ag-row")].filter(e=>e.offsetHeight>0).map(r=>[...r.querySelectorAll(".ag-cell")].map(c=>(c.innerText||"").trim())) })'\n# => promptVis false; headers Category,Cost; rows Books/$506,490 Electronics/$4,909,404 Movies/$938,491 Music/$899,299
```

Evidence: Fresh Reports-tab search-open of exclusive clone RPT_S36_PromptAns oid 7AE5239A4B47BB6617FA3682A9975B2D at /K53--K46 (not leftover /edit; not Tutorial 3F1269F1/A2F84B1B; not inventory 0C8EF0EE/6B1CA811). Authoring File>Save 201 saveAsWithAnswers true with Selected Category (Electronics never in cart). Consumption promptVis false; no .mstrPromptEditor; headers Category/Cost; 4 rows Books $506,490 / Electronics $4,909,404 / Movies $938,491 / Music $899,299; filter Region Northeast only; footer 4 Rows, 1 Columns (Last Updated: 09/15/2026 6:55:28 AM). POST .../instances 201 messageId F2807227484B4DD108AC5AA953160D9A. My Library (98) .mstrd-SearchResultListItem-link href still .../7AE5239A4B47BB6617FA3682A9975B2D (not clicked).
## Library object-prompt cart on RPT_S38_PromptAns cannot answer Category Electronics: Available is Category/Subcategory attributes, not Category elements.

```text
const pe=[...document.querySelectorAll('.mstrPromptEditor')].find(e=>e.offsetParent); (pe.querySelector('.mstrListCartCellAvailableView')||{}).innerText; // 'Available: Category Subcategory' then after Add 'Available: Subcategory'; Selected never includes Electronics
```

Evidence: Exclusive clone RPT_S38_PromptAns oid C11E21F65E4F857C394A2D9E368417A3. Consumption and editor Re-Prompt carts Available Category/Subcategory attributes only; Selected after Add Category; Electronics never a cart row. File>Save As 201 name S38_PromptAns_20260915T0229 oid CF5B2259214F0C085A348EAB1CF05BA1 with promptOptions.saveAsWithAnswers true. Copy vizKey grid still Books/Electronics/Movies/Music.
## Save As copy of RPT_S38_PromptAns re-prompts with Selected Category (not Electronics) and the consumption grid stays all Category elements; original clone and My Library shortcut remain unmutated.

```text
playwright-cli click '[data-feature-id=library-search-reports-tab]'; /* click .mstrd-GlobalSearchResultListItem-link href containing CF5B2259214F0C085A348EAB1CF05BA1 */; playwright-cli --raw eval '() => ({ promptVis:!![...document.querySelectorAll(".mstrPromptEditor")].find(e=>e.offsetParent), selected:((document.querySelector(".mstrListCartCellSelectedView")||{}).innerText||"").replace(/\\s+/g," ").trim(), rows:[...document.querySelectorAll(".ag-center-cols-container .ag-row")].filter(e=>e.offsetHeight>0).map(r=>[...r.querySelectorAll(".ag-cell")].map(c=>(c.innerText||"").trim())) })'\n# copy first-run: promptVis true Selected: Category; after Apply rows Books/Electronics/Movies/Music not Electronics-only
```

Evidence: Fresh Reports-tab search-open of Save As copy S38_PromptAns_20260915T0229 oid CF5B2259214F0C085A348EAB1CF05BA1 at /K53--K46 (not leftover /edit; not Tutorial 3F1269F1/A2F84B1B; not inventory 0C8EF0EE/6B1CA811). promptVis true Selected: Category Available: Subcategory Region Northeast; Electronics never a cart row. Apply via div.mstrPromptEditorButtonRun. headers Category/Cost; rows Books $506,490 / Electronics $4,909,404 / Movies $938,491 / Music $899,299; electronicsOnly false; footer 4 Rows, 1 Columns (Last Updated: 09/15/2026 10:40:10 AM) this-open clock; FilterSummaryBar REPORT FILTERS Region Northeast only. POST .../CF5B2259.../instances 201 messageId 8CE86388894EE9284D51DFAF2F9C385B. Fresh Reports-tab search-open original RPT_S38_PromptAns oid C11E21F65E4F857C394A2D9E368417A3 /K53--K46 skipped prompt (Last Updated 09/15/2026 10:24:07 AM leftover authoring stamp); headers Category/Cost; same 4 Category rows not Electronics-only. navbar-reprompt Selected: Category Available: Subcategory Electronics absent; Cancel left promptVis false. My Library (99) .mstrd-SearchResultListItem-link for RPT_S38_PromptAns still .../C11E21F65... (not copy CF5B2259; not clicked as open path). Zero instances/save. Never File > Save onto original or Tutorial.
## Library object-prompt cart on RPT_S40_PromptAns_Src cannot answer Category Electronics: Available is Category/Subcategory attributes, not Category elements.

```text
const pe=[...document.querySelectorAll('.mstrPromptEditor')].find(e=>e.offsetParent); (pe.querySelector('.mstrListCartCellAvailableView')||{}).innerText; // 'Available: Category Subcategory' then after Add 'Available: Subcategory'; Selected never includes Electronics
```

Evidence: Exclusive clone RPT_S40_PromptAns_Src oid 99ED1BD6B54AA65618772F947759A4B7. Consumption prompt Available Category/Subcategory attributes only; Selected after Add Category; Electronics never a cart row. File>Save As overwrite name RPT_S40_PromptAns_Tgt oid 11933AD7E04DCE2AA32C5AA109CDC74D POST saveAs 400 then 201 overwrite true promptOptions.saveAsWithAnswers true. Rebound editor vizKey grid still Books/Electronics/Movies/Music.
## File>Save As overwrite of exclusive prompted clone after Selected Category (Electronics never in cart) re-prompts Tgt consumption with Selected Category, not Electronics-only, and leaves original clone and My Library shortcut unmutated.

```text
playwright-cli click '[data-feature-id=library-search-reports-tab]'; /* click .mstrd-GlobalSearchResultListItem-link href containing 11933AD7E04DCE2AA32C5AA109CDC74D */; playwright-cli --raw eval '() => ({ promptVis:!![...document.querySelectorAll(".mstrPromptEditor")].find(e=>e.offsetParent), selected:((document.querySelector(".mstrListCartCellSelectedView")||{}).innerText||"").replace(/\\s+/g," ").trim(), rows:[...document.querySelectorAll(".ag-center-cols-container .ag-row")].filter(e=>e.offsetHeight>0).map(r=>[...r.querySelectorAll(".ag-cell")].map(c=>(c.innerText||"").trim())) })'
# tgt first-run: promptVis true Selected: Category; after Apply rows Books/Electronics/Movies/Music not Electronics-only; pre-overwrite Revenue gone
# src 99ED1BD6 skipped prompt then navbar-reprompt Selected: Category; My Library href still original oid. Leftover My Library persist-list is not the oracle.
```

Evidence: Fresh Reports-tab search-open of overwritten Tgt RPT_S40_PromptAns_Tgt oid 11933AD7E04DCE2AA32C5AA109CDC74D at /K53--K46 (not leftover /edit tab; not leftover My Library persist-list; not Tutorial 3F1269F1/A2F84B1B; not inventory 0C8EF0EE/6B1CA811). promptVis true Selected: Category Available: Subcategory Region Northeast; Electronics never a cart row. Apply via div.mstrPromptEditorButtonRun. headers Category/Cost; rows Books $506,490 / Electronics $4,909,404 / Movies $938,491 / Music $899,299; electronicsOnly false; pre-overwrite Category/Revenue gone; footer 4 Rows, 1 Columns (Last Updated: 09/15/2026 2:36:16 PM) this-open clock; POST .../11933AD7.../instances 201 messageId F0B68693D442A7170B66EF9032F121C0. Fresh Reports-tab search-open original RPT_S40_PromptAns_Src oid 99ED1BD6B54AA65618772F947759A4B7 /K53--K46 skipped prompt (Last Updated 09/15/2026 2:25:20 PM leftover authoring stamp); headers Category/Cost; same 4 Category rows not Electronics-only. navbar-reprompt Selected: Category Available: Subcategory Electronics absent; Cancel left promptVis false. My Library .mstrd-SearchResultListItem-link for RPT_S40_PromptAns_Src still .../99ED1BD6... (not Tgt 11933AD7; not clicked as open path). Zero instances/save. Never File > Save onto Src, Tgt, Tutorial, or inventory. Screenshots 003-010.
## Consumption can prompt before any grid exists; answer it before asserting view data, then use fresh `/edit` + Resume for saved defaults

```text
# Consumption open: branch before reading the grid.
playwright-cli --raw eval '() => !![...document.querySelectorAll(".mstrPromptEditor")].find(e=>e.offsetParent)'
# If true, answer through the visible UI and Apply; wait for a non-zero row/column status.
playwright-cli click 'div.mstrPromptEditorButtonRun'

# A fresh editor is a separate saved-default oracle.
playwright-cli goto '<report consumption URL>/edit'
playwright-cli click '[data-feature-id="report-authoring-toolbar-resume"]'
```

A prompted report can open in consumption mode at `0 Rows, 0 Columns` with `.mstrPromptEditor` already visible. A scenario that expects consumption-grid formatting must answer that initial prompt first. Entering a fresh `/edit` URL then starts paused; Resume opens the object's saved defaults, not the already-answered consumption instance, so these are two separate checkpoints.

Evidence: locale-test Scenario 2, Library 26.08, prompted report `R01_Year/Dat/Cost/Rev`.
