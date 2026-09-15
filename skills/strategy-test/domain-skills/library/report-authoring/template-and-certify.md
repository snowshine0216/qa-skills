**Purpose:** The two report object flags — **Set as Template** and **Certified Report** — their Save-As dialog controls, their in-editor oracles, and the separate follow-up requests that actually apply them.
**Related:** [../README.md](../README.md), [./README.md](./README.md), [./save-and-save-as.md](./save-and-save-as.md), [./report-identity.md](./report-identity.md)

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
## Library report editor File menu omits .mnu-setAsTemplate while the FILTER tab is active (View > Editor Panel off). The same session remounts File > Set as Template after Editor Panel is turned back on. A FILTER-tab File-menu probe therefore cannot be used as the not-yet-a-template oracle.

```text
playwright-cli click '[data-feature-id=report-authoring-toolbar-view-editor-panel]'  # ON first
playwright-cli mousemove 80 20; mousedown; mouseup
playwright-cli --raw eval '() => [...document.querySelectorAll(".mstrd-MenuItem")].filter(e=>getComputedStyle(e).visibility==="visible"&&e.offsetHeight>10).map(e=>e.innerText.trim()).filter(t=>/^(Set|Unset) as Template$/.test(t))'
# => ['Set as Template'] when Editor Panel is on; [] while FILTER tab is the only pane
```

Evidence: an earlier run RPT_TemplateSource_001 Stage 5 on tec-l-1183620
## Report-editor File > New Report skips the Select Template modal and authors a blank isNew report in-place.

```text
playwright-cli click '[data-feature-id=navbar-create-new]'
# Report text-wrapper left+30% then flyout leaf Report
# then .ant-modal.mstrd-dossier-creator-wrapper input[aria-label=Search Input]
# do NOT use File > New Report (report-authoring-menubar-file-new-report) when the scenario needs Select Template
```

Evidence: On RPT_TemplateSource_001 /edit after File > Set as Template (menu then Unset as Template), File > New Report via [data-feature-id=report-authoring-menubar-file-new-report] span[role=button] navigated in-place to /app/<proj>/05B202B9999F4C1AB960DA6208CADF3D/K53--K46/edit?isNew=true titled Blank Report with empty EDITOR PageBy/Rows/Columns/Metrics. Zero .ant-modal.mstrd-dossier-creator-wrapper. Screenshot 006-file-new-report-blank.png. Select Template path that worked: Library home Create New > Report flyout leaf Report, then modal search.
## A report created from a template opens /edit?isNew=true on the TEMPLATE object id until first save; File > Save overwrites the source.

```text
# after Create on a Select Template tile:
# location.href includes the TEMPLATE oid and ?isNew=true
# Close via Don't Save (.mstrmojo-ConfirmSave-Editor first button /Don.t Save/)
# NEVER File > Save / toolbar Save on this working copy
```

Evidence: Create New > Report Select Template tile RPT_TemplateSource_001 selected, Create. Editor URL became /app/B7CA92F04B9FAE8D941C3E9B7E0CD754/221CF1C4344271DA73FAD5AC228BFB43/K53--K46/edit?isNew=true titled RPT_TemplateSource_001 — the SOURCE oid, not a new GUID. File > Close raised ConfirmSave Don't Save | Save | Cancel. Save would overwrite the shared template fixture. Don't Save returned to /app. Contrast: File > New Report blank used a different oid 05B202B9999F4C1AB960DA6208CADF3D.
## File > Set as Template after Save as a Filter 500s instances/save on the stale instance (changed in the Metadata); reopen /edit to read Unset as Template — do not treat the 500 as a failed flag.

```text
playwright-cli tab-new '.../app/<proj>/<reportId>/edit'; sleep 8; playwright-cli mousemove 80 20; mousedown; mouseup; # File menu innerText Unset as Template => flag SET despite the prior instances/save 500
```

Evidence: After Object Category Save as a Filter (POST filter/saveAs 200), File > Set as Template posted POST /api/model/reports/221CF1C4344271DA73FAD5AC228BFB43/instances/save => 500 twice. Console: Failed to update template status or save report {statusCode:500, code:8004cb04, message: Intelligence Server Gateway Error: (Cannot save, move or copy this Report Definition object 'RPT_TemplateSource_001' ... because it has been changed in the Metadata.)}. File menu on the stale instance still read Set as Template. tab-new of the same /edit URL then showed File > Unset as Template (flag persisted). Select Template search then listed RPT_TemplateSource_001 after switching project to MicroStrategy Tutorial.
## New Report Select Template is scoped to .ant-select.project-selector; a leftover 'ab' project yields No Result for Tutorial templates — switch to MicroStrategy Tutorial before searching.

```text
playwright-cli click '.ant-modal.mstrd-dossier-creator-wrapper .ant-select.project-selector'; const opt=[...document.querySelectorAll('.ant-select-item-option')].find(e=>(e.innerText||'').trim()==='MicroStrategy Tutorial'); opt.setAttribute('data-qa-proj-tutorial','1'); playwright-cli click '[data-qa-proj-tutorial="1"]'; playwright-cli fill '.ant-modal.mstrd-dossier-creator-wrapper input[aria-label="Search Input"]' '<reportName>'
```

Evidence: Create New > Report opened .ant-modal.mstrd-dossier-creator-wrapper with project picker .ant-select.project-selector reading 'ab' (Create Report in ab). Search RPT_TemplateSource_001 then returned No Result / 0 .template-item even though File > Unset as Template on the source. Clicking the project combo listed MicroStrategy Tutorial; selecting it then the same search returned tiles RPT_TemplateSource_001 and RPT_TemplateSource_001_s30a.
## File > Set as Template raises .confirmation-dialog (Set and Save / Cancel), not mojoAlert; overlay intercepts File at (80,20).

```text
playwright-cli click '[data-feature-id=report-authoring-menubar-file-set-as-template] span[role=button]'; playwright-cli click '.confirmation-dialog__button--primary'  # text Set and Save; File menu then reads Unset as Template
```

Evidence: File > Set as Template on RPT_TemplateSource_001_s30a opened .confirmation-dialog__overlay titled Notification: To set this report as a template, all current changes will be saved. Continue? Buttons .confirmation-dialog__button--primary Set and Save and .confirmation-dialog__button--secondary Cancel. [id^=mojoAlert]/.mstrd-MessageBox/[role=dialog] missed it; document.elementFromPoint(80,20) returned the overlay so File menubar clicks no-oped until Set and Save.
## File > Set as Template on a dirty report is Set-and-Save; instances/save can 500 with metadata-changed if filter/saveAs already PUT the report.

```text
const set=[...document.querySelectorAll('.confirmation-dialog__button--primary')].find(e=>/Set and Save/i.test(e.innerText||'')); set.setAttribute('data-qa-set-and-save','1'); // playwright-cli click '[data-qa-set-and-save="1"]'
```

Evidence: After Save All as a Filter with replace-shortcut on RPT_TemplateSource_001, File > Set as Template opened .confirmation-dialog overlay: 'To set this report as a template, all current changes will be saved. Continue?' Primary .confirmation-dialog__button--primary 'Set and Save'. Confirming posted POST /api/model/reports/221CF1C4344271DA73FAD5AC228BFB43/instances/save => 500. MessageBox then report-error-popup: Intelligence Server Gateway Error: Cannot save, move or copy this Report Definition object because it has been changed in the Metadata. Overlay class confirmation-dialog__overlay intercepts File at (80,20). Fresh /edit still had three Attribute Qualification cards; File menu then read Unset as Template (flag applied despite save 500).
## File > Set as Template on a prompted Library report is Set-and-Save then Prompt options hot Save, not User Comments .okBtn.

```text
playwright-cli --raw eval '() => { const file=document.querySelector("[data-feature-id=report-authoring-menubar-file]"); file.click(); const li=document.querySelector("[data-feature-id=report-authoring-menubar-file-set-as-template]"); const sp=li.querySelector("span[role=button]"); if (getComputedStyle(li).visibility!=="visible") return {clicked:false}; sp.click(); return {clicked:true}; }'; sleep 4; playwright-cli click '.confirmation-dialog__button--primary'; sleep 3; const save=[...document.querySelectorAll('.mstrmojo-PromptOptionEditor-Editor .mstrmojo-Button')].find(e=>e.innerText.trim()==='Save' && /hot/.test(e.className)); save.setAttribute('data-qa-prompt-save','1'); playwright-cli click '[data-qa-prompt-save="1"]'; // oracle: POST .../instances/save => 201 then File menu Unset as Template
```

Evidence: RPT_NormalObjectPrompt copy 0C8EF0EE9F4988A505BC08B2A2E1D2DD seamless /edit after Dark Grid. File menu read Set as Template. JS file.click() then [data-feature-id=report-authoring-menubar-file-set-as-template] span[role=button].click() opened .confirmation-dialog__overlay 'To set this report as a template, all current changes will be saved. Continue?' with Set and Save / Cancel. Clicking .confirmation-dialog__button--primary then opened .mstrmojo-PromptOptionEditor-Editor titled Prompt options (Keep this object prompted; and use the current answers as the default selected). Hot .mstrmojo-Button Save (not .okBtn) POSTed /api/model/reports/0C8EF0EE.../instances/save => 201. File menu then Unset as Template. Still on copy oid, never source 3F1269F1.
## playwright-cli click of File > Set as Template span after a real-pointer File open times out as not-visible; JS file.click() then span.click() in one eval actuates.

```text
playwright-cli --raw eval '() => { const file=document.querySelector("[data-feature-id=report-authoring-menubar-file]"); file.click(); const li=document.querySelector("[data-feature-id=report-authoring-menubar-file-set-as-template]"); const sp=li.querySelector("span[role=button]"); if (getComputedStyle(li).visibility!=="visible") return {clicked:false}; sp.click(); return {clicked:true, text:sp.innerText.trim()}; }'
```

Evidence: Same File-open recipe as Save (mousemove 80,20 down/up then playwright-cli click '[data-feature-id=report-authoring-menubar-file-set-as-template] span[role=button]') timed out: locator resolved to the Set as Template span but 'element is not visible' across retries; confirmation dialog never opened. Immediately afterwards one-eval file.click() + span.click() returned clicked:true with li visibility visible and opened .confirmation-dialog__overlay. A stale .ant-tooltip count was 1 at JS-click time.
## Save As Set as Template checkbox does not toggle on JS click; real-pointer click on the checkbox span (not the 0x0 inner input) does.

```text
const cb=document.querySelector('.mstrmojo-setAsTemplate-checkbox'); const r=cb.getBoundingClientRect(); /* playwright-cli mousemove Math.round(r.x+12) Math.round(r.y+r.height/2); mousedown; mouseup */ cb.getAttribute('aria-checked') // => 'true'. Do not use cb.click() or click the hidden input.
```

Evidence: On .mstrmojo-SaveAsEditor, span.mstrmojo-setAsTemplate-checkbox JS .click() left aria-checked=false. Inner input#mstr733_input has 0x0 rect. Real pointer mousemove to span left+12px vertical center then mousedown/mouseup flipped aria-checked to true. Name RPT_NormalObjectPrompt_SetAsTemplate_s47 and Save in an earlier run were unchanged.
