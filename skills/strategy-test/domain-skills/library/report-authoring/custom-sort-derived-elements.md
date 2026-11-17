**Purpose:** Library REPORT editor: the `Custom Sort...` derived-element flow — auto-created elements, the Options panel (Display/Subtotal/All Other radio groups), the session-order failure after an executed template edit (BCFR-6858), and the per-cell sweep recipe that saved 18 option-combination reports in one run.
**Related:** [./README.md](./README.md), [../advanced-sort.md](../advanced-sort.md), [../../bi-web/derived-elements-dialog.md](../../bi-web/derived-elements-dialog.md), [../../bi-web/report-export.md](../../bi-web/report-export.md)

## Right-click attribute header → "Custom Sort..." auto-creates the derived element and opens "Edit Derived Element"; the Options panel radios are `label.ant-radio-wrapper` and JS-clickable; menu items and dialog icon buttons are NOT.

```bash
# 1. right-click the header cell — REAL mouse (synthetic clicks select instead):
#    locate .ag-header-cell[col-id="<attrN>"] inside the VISIBLE .ag-root, take rect center
playwright-cli mousemove <cx> <cy>; playwright-cli mousedown right; playwright-cli mouseup right
# 2. the menu items are .mstrmojo-ui-Menu-item (NOT .mstrmojo-Menu-item) — el.click() throws;
#    re-locate the item by innerText and real-mouse click its rect center
# 3. "Edit Derived Element" dialog = ReactModal .mstr-rc-dialog.
#    Options panel toggle = the sliders icon .single-icon-infrastructure-deployments-properties
#    (the gear icon next to it is a different control) — real-mouse click.
# 4. set options via JS label click; verify className contains 'ant-radio-wrapper-checked':
playwright-cli --raw eval '() => { var dlg=document.querySelector(".mstr-rc-dialog");
  var l=[...dlg.querySelectorAll("label.ant-radio-wrapper")].find(x => x.getClientRects().length && x.innerText.trim()==="Use individual items");
  l.click(); return l.innerText; }'
# 5. Done is a real <button> — JS click works. Cancel also works via <button> JS click.
```

Evidence: run 20261105-0952 on RPT_DI_Subset_original (5BAA5950334C74DEF848A48E903FCB3D), rows Month/Departure Hour/Origin Airport/Day of Week/Airline Name/Year + Avg Delay (min). Two wrong turns documented: `.mstrmojo-Menu-item` (missing `-ui-`) matches zero items, and a left-click on the header (script bug) silently selects the cell with no menu.

## Auto-created Custom Sort state and the as-opened Options defaults (verified identical to BI Web's Properties tab)

```text
Left panel: "Custom Sort <all element labels>" + "All Others" (2 derived elements, "Based on: <attr>")
Definition: Element Type = List, all attribute elements selected.
Options panel sections: Display Options / Subtotal Options / All Other Options.
As-opened defaults: Show individual items ✓ / Use this element ✓ / Exclude individual items ✓
Radio groups: Display {Show this element, Show individual items},
              Subtotal {Use this element, Use individual items, Disable subtotal},
              All Other {Include individual items, Exclude individual items}
```

Evidence: run 20261105-0952 on Departure Hour (24 band elements), Airline Name, Year — defaults re-asserted per cell across the 18-cell sweep (Display fixed at Show individual items; Subtotal × All Other swept 3×2).

## Data retrieval starts PAUSED in the report editor — resume before expecting rendered data; the ready signal is the status line.

```bash
playwright-cli click '[aria-label="Resume Data Retrieval"]'
# ready when body text matches /45293 Rows, 1 Columns/  (matches the cube's last-update stamp)
```

Evidence: run 20261105-0952; the editor grid renders XXX placeholder cells while paused; Resume populated 45,293 rows in ~12s.

## Session order matters: a derived element created after an unsaved, executed template edit fails (BCFR-6858, open). Always run DE checks on a saved attribute AND after an in-session template edit + execution.

```text
Fails:  open saved report → Resume → add Region to Rows (executes) → Region header → Custom Sort... → Done
Passes: same attribute already in the saved template, no template edit
Passes: template edit (PUT template) but NOT executed before the DE is created
Wire:   POST /api/model/reports/{id}/derivedElements → 201
        POST /api/documents/{id}/instances/{mid}/manipulations {"actions":[{"act":"rebuildDocument"}]} → 500
        {"code":"ERR001","iServerCode":-2147466604, ... "subErrors":[{"iServerCode":-2147155974}]}
UI:     Done fails, then the client silently auto-undoes the DE — the dialog closing is NOT a pass signal.
```

Diagnose any Done failure from the `/manipulations` response, not the toast: read the network log and record `iServerCode` and every `subErrors[].iServerCode`. A `-2147155974` after a template edit + execution matches BCFR-6858; do not classify it as a setup error. The shape of the DE doesn't matter: default Custom Sort list + All Others, a two-member group, and a DE without All Others all fail. A unit that already has a saved DE does not fail when that DE is replaced. Custom Sort is not offered while retrieval is paused, so the UI has no workaround.

Evidence: BCFR-6858 on tec-l-1183620 (web 11.6.1200.00500J, iServer 11.6.1200.00452), RPT_DerivedElements (37F8B6ADCD440F00576C67BDACE98066) and PG_R05_Region_8_Rows (CAAAEB375445C88E5C6095B4B0837BA6), each REST case run 2–3 times. iServer path: `hAddDE0FromJSON` records `EnumChangeDEonDT` → `DssExecutionXTab` re-crosstabs the working set without SQL, which fails when that set came from a lean-JSON template change + execution.

## Report Save As from the editor: File menu → Save As is one-click commit; the Save Report dialog defaults "Save in" to the report's current folder; the dialog folder list doubles as a folder-content enumerator.

```bash
# File menu: locate span/div innerText "File" → real-mouse click; then "Save As..." item → real-mouse click.
# Dialog: the Name input is a REACT controlled input (no value ATTRIBUTE — attribute selectors miss it);
# set the value with the native setter + input/change events:
playwright-cli --raw eval '() => { var i=[...document.querySelectorAll("input")].find(x => x.getClientRects().length && x.value==="RPT_DI_Subset_original");
  var s=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,"value").set;
  s.call(i,"NEW_NAME"); i.dispatchEvent(new Event("input",{bubbles:true})); i.dispatchEvent(new Event("change",{bubbles:true})); return i.value; }'
# Save button is a TD-based mstrmojo button (role=button), NOT a <button> tag — real-mouse click.
# Success signal: document.title becomes the NEW report name (SPA does not change the URL id).
```

Evidence: run 20261105-0952 saved 18 `RPT_DI_CS_<Attr>_<Combo>_Lib` reports into DE-Subset-DI (209B0A23BC4A09D0732C84BBB65BD729); title-based verification caught all 18 saves. The dialog's folder listing was later used to enumerate the 18 saved reports in one eval.
