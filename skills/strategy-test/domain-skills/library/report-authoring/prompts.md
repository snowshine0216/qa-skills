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
