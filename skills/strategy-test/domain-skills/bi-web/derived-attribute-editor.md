**Purpose:** Bake a derived attribute INTO a BI Web 26.06 dashboard (not a Personal View) using the inline Formula Editor (mstrDAE). Type-into-formula recipe, the `@` form-picker for `Region@ID` disambiguation, and the dashboard-save hand-off.
**Related:** [./dashboard-authoring.md](./dashboard-authoring.md), [./personal-views.md](./personal-views.md), [./dashboard-save.md](./dashboard-save.md), [../_shared/visualization-catalog.md](../_shared/visualization-catalog.md), [../../interaction-skills/mstrmojo-events.md](../../interaction-skills/mstrmojo-events.md)

## Bake a derived attribute into the dashboard (BI Web 26.06)

BI Web 26.06 dashboard authoring: baking a derived attribute INTO the dashboard (not a Personal View) uses the same RMC → 'Create Attribute...' entry point on a dataset attribute, but you finalize with File → Save (not File → Create Personal View...). The dashboard-baked derived attribute persists for every user. On this build the 'Attribute Editor' is the inline Formula Editor (mstrDAE / cssClass 'mstrmojo-DAEditor mstrmojo-MetricIDE-editor inline') with: Attribute Name input (#mstrXXXX with value 'New attribute'), ID form, Validate / Save / Cancel — there is NO Objects tree inside the dialog. Dropping Region from the dashboard Datasets panel into the formula textbox via dblclick captureDomEvent or via VIUnitList does NOT inject the token; the editor's formula is populated by FOCUSING the contenteditable formula DIV and TYPING the attribute name (e.g. 'Region'), which opens an inline mstrmojo-suggest-list with the matching attribute. captureDomEvent('click', …) on the .mstrmojo-suggest-text item commits 'Region' as a token. Validation fails because Region alone is ambiguous — type a literal '@' to re-trigger the suggest-list, this time showing ID / DESC; captureDomEvent click on ID produces a valid 'Region@ID' token. After Save, the new derived attribute (named via the Attribute Name input, e.g. 'Coastal') appears in the dataset panel. File → Save then opens the BI Web 26.06 HTML save form (oeFolderID select + saveAsReportName input + OK submit with dynamic name) — navigate by GUID since duplicate folder labels can hang playwright select. After OK the page shows 'Dashboard Saved' with 'Run newly saved dashboard'.

```text
// 1. Open New Dashboard editor (evt=3187). Bind BaseReport. Add Region+Revenue to grid via dblclick.
// 2. Insert canvas Element/Value Filter on Region (.item.mb.insertFlt → menu .item.insertFlt). Drag Region into dropMsg. Link with fb.setTargets([vizKey]).
// 3. Right-click Region in Datasets panel (mousedown right / mouseup right). Find the visible mstrmojo-ui-Menu and click 'Create Attribute...' via captureDomEvent.
// 4. The inline Formula Editor (mstrDAE) opens. Fill Attribute Name via playwright-cli fill '#<idOfName>' 'Coastal' (the mstrmojo widget _set_value did NOT update the DOM here).
// 5. Click into the contenteditable formula DIV (mousemove→mousedown→mouseup on its centre coords). Type 'Region'. A mstrmojo-suggest-list shows the attribute name; captureDomEvent click on .mstrmojo-suggest-text commits the token but leaves it INVALID.
// 6. Type '@' after the token. Suggest-list re-opens with ID / DESC items. captureDomEvent click on the 'ID' item → token becomes 'Region@ID' (no .invalid class).
// 7. Click Validate then Save inside the editor via captureDomEvent on each label. Editor closes; the new attribute appears in the dataset panel.
// 8. Clear .mstrmojo-VIDND-mask, click File menu → Save (not Save As...). HTML Save form loads.
// 9. fill input[name=saveAsReportName]; set select[name=oeFolderID].value to folder GUID + dispatchEvent('change'); click input[type=submit][value=OK] by its dynamic name (read .name first).
// 10. 'Run newly saved dashboard' navigates to the live document; verify by browsing the destination folder (evt=2001&folderID=<GUID>) and reading the documentID from the DSH link href (evt=3140&documentID=...).
```

Why: The prior finding on PV_AddDerivedElement described 'dblclick Region in the dialog's Objects panel' which suggested a separate Objects panel inside the dialog. On this 26.06 inline Formula Editor (mstrDAE) there is no Objects panel — the dataset panel sits outside the editor and dblclicking Region there does NOT inject into the formula. The correct mechanic is TYPE into the focused formula textbox; the suggest-list pops up automatically. The form-picker (ID/DESC) is triggered separately by typing literal '@' after a committed token — not by clicking the token. Without this distinction the editor cannot be driven via captureDomEvent alone, and saving from an invalid Region token throws server-side validation.
Evidence: <run-id> DSH_WithDerivedElement

## Capture anything new

Append to `../../drafts/inbox.md` if task IDs, network parameters, or new UI selectors are discovered.
