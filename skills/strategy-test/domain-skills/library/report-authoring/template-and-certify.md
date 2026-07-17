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
