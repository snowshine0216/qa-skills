Purpose: Durable notes for dashboard authoring on bi-web.
Related: ./README.md

## BI Web toolbar .item.btn elements have NO tabindex, NO role=button, NO aria-label — they are plain divs with click handlers and are not keyboard-focusable AT ALL (neither enabled nor disabled). Force-focus via .focus() also fails to land on them (focused element stays unchanged). Disabled controls are thus inert by design, but so are enabled ones — a broader accessibility gap relative to Library.

```text
// Probe: enabled and disabled .item.btn are equally unreachable via keyboard
() => Array.from(document.querySelectorAll('.item.btn')).map(e => ({
  cls: e.className.slice(0,60),
  tabIndex: e.getAttribute('tabindex'),
  role: e.getAttribute('role'),
  ariaLabel: e.getAttribute('aria-label')
}));
// All entries return tabIndex=null, role=null, ariaLabel=null
// .focus() is a no-op:
const u = document.querySelector('.item.btn.undo'); u.focus();
// document.activeElement does not change to u
```

Why: Cross-surface accessibility divergence: Library exposes its toolbar to keyboard users (Tab skips disabled, Enter activates enabled) while BI Web's toolbar is mouse-only. Future BI Web automation relying on keyboard activation will fail silently — use direct .click() or framework captureDomEvent instead. Strengthens the disabled-control inertness claim for BI Web (they cannot be activated by any keyboard means) and frames it as a wider keyboard-accessibility limitation rather than an Undo/Redo-specific gating.
Evidence: scenario-65 keyboard probe on BI Web DSH_BasicGrid — Tab walk from document.body went through breadcrumb <a> links and dashboard content but NEVER landed on any .item.btn toolbar element; document.activeElement after Tab through 10 keypresses never matched any toolbar btn.
## BI Web 26.06 dashboard authoring: baking a derived attribute INTO the dashboard (not a Personal View) uses the same RMC → 'Create Attribute...' entry point on a dataset attribute, but you finalize with File → Save (not File → Create Personal View...). The dashboard-baked derived attribute persists for every user. On this build the 'Attribute Editor' is the inline Formula Editor (mstrDAE / cssClass 'mstrmojo-DAEditor mstrmojo-MetricIDE-editor inline') with: Attribute Name input (#mstrXXXX with value 'New attribute'), ID form, Validate / Save / Cancel — there is NO Objects tree inside the dialog. Dropping Region from the dashboard Datasets panel into the formula textbox via dblclick captureDomEvent or via VIUnitList does NOT inject the token; the editor's formula is populated by FOCUSING the contenteditable formula DIV and TYPING the attribute name (e.g. 'Region'), which opens an inline mstrmojo-suggest-list with the matching attribute. captureDomEvent('click', …) on the .mstrmojo-suggest-text item commits 'Region' as a token. Validation fails because Region alone is ambiguous — type a literal '@' to re-trigger the suggest-list, this time showing ID / DESC; captureDomEvent click on ID produces a valid 'Region@ID' token. After Save, the new derived attribute (named via the Attribute Name input, e.g. 'Coastal') appears in the dataset panel. File → Save then opens the BI Web 26.06 HTML save form (oeFolderID select + saveAsReportName input + OK submit with dynamic name) — navigate by GUID since duplicate folder labels can hang playwright select. After OK the page shows 'Dashboard Saved' with 'Run newly saved dashboard'.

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
## To rename a selector widget on a BI Web dashboard: (1) click the widget on canvas to select it, (2) the right-side FORMAT pane title shows the widget label as a div.mstrmojo-EditableLabel.hasEditableText, (3) double-click that label to enter edit mode (class adds 'editable'), (4) type new value, (5) press Enter, (6) Save with .item.btn.save click or Ctrl+S. The widget label is NOT renameable via the on-canvas hover-menu-btn (kebab) — that menu only offers Format/Delete/etc, no Rename option. Right-click also doesn't open a context menu in this widget (mstrmojo eats the contextmenu event).

```text
playwright-cli dblclick "[id='mstr320']"  # or whichever ID the EditableLabel has
playwright-cli press "ControlOrMeta+a"
playwright-cli type "New Name"
playwright-cli press Enter
# verify class becomes 'mstrmojo-EditableLabel hasEditableText editable'
# Save via .item.btn.save click
```

Why: BI Web has no Rename menu item on selector widgets. The only path is the EditableLabel in the FORMAT pane, which double-clicks into edit mode.
Evidence: <run-id> scenario-42 — rename selector widget label
