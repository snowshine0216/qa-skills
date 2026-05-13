Purpose: Durable notes for personal views on bi-web.
Related: ./README.md

## BI Web 26.06 dashboard authoring: right-clicking on a dataset attribute (e.g. Region) in the DATASETS panel opens a context menu containing 'Create Attribute...'. This is the in-product 'new derived attribute / derived element' entry point. Selecting it opens the Attribute Editor dialog. To fire the captured AddDerivedElement manipulation (which IS captured into a Personal View on 26.06+) you must populate at least one form expression. Working recipe: dblclick Region in the dialog's Objects panel → in the suggest-list popup, captureDomEvent('click', ...) on the ID then DESC suggest-text item (`window.mstrmojo.all['<suggestListId>'].captureDomEvent('click', idItem, …)`) — Save then activates. Plain `playwright-cli click` on the suggest items leaves the expression as `[Region@]` (invalid). After Save, the dialog closes and 'New attribute' appears in the DATASETS panel; File → Create Personal View... captures the AddDerivedElement manipulation into the PV. Close dashboard with 'Don't Save' to keep the underlying dashboard unmodified.

```text
// 1. Right-click Region attribute in Datasets panel: get coords, mousemove, mousedown 'right', mouseup 'right'
// 2. Click 'Create Attribute...' menu item via real mouse coords (item is in mstrmojo-ui-Menu-item)
// 3. Dialog opens with empty ID form. Click '+' (mstrmojo-VITabStrip-addBtn) to add DESC form tab.
// 4. Dblclick Region in dialog's Objects panel (use playwright-cli dblclick ref, NOT two mousedown/mouseup pairs).
// 5. Suggest popup appears with ID/DESC items; capture the click via the suggest-list widget:
const sl = Object.values(window.mstrmojo.all).find(w => w?.cssClass === 'mstrmojo-suggest-list' && w.domNode?.offsetHeight > 0);
const idItem = Array.from(sl.domNode.querySelectorAll('.mstrmojo-suggest-text')).find(t => t.textContent.trim() === 'ID');
const r = idItem.getBoundingClientRect();
sl.captureDomEvent('click', idItem, { type: 'click', target: idItem, button: 0, clientX: r.left+5, clientY: r.top+5 });
// 6. Switch to DESC tab, dblclick Region again, capture click on DESC suggest-text.
// 7. Click Save via captureDomEvent on the last visible [aria-label=Save] button.
// 8. After dialog closes, 'New attribute' appears in DATASETS panel — AddDerivedElement framework event captured.
```

Why: Plain captureDomEvent on the .mstrmojo-suggest-text DIV with its nearest-id-parent leaves the expression unresolved as [Region@] (validation failed). The suggest-list widget itself owns the click handler that converts the suggestion into Region@ID. Same pattern likely applies to other form-picker popups in derived-attribute / derived-metric editors.
Evidence: <run-id> PV_AddDerivedElement

## BI Web 26.06 dashboard authoring: removing a derived attribute (e.g. 'Coastal') for a Personal View is done via the same kebab-menu-fn-closure pattern as RemoveControl/RemoveViz. Right-click the derived attribute in the DATASETS panel (mousedown right / mouseup right at the .item.unit centre) → the framework opens a context menu with Edit.../Data Type/Create Attribute.../Create Links.../Number Format/Replace Reference With/Add to Filter/Rename/Hide/Delete. Invoke the 'Delete' item's fn closure directly: window.mstrmojo.all['<menuId>'].items.find(i => i.n === 'Delete').fn.call(menu). The attribute disappears from the panel and the framework records a manipulation through the update bus that File → Create Personal View... will capture. Then close the dashboard via File → Close → 'Don't Save' so the underlying definition keeps the derived attribute while the PV replays its removal.

```text
// 1. Right-click derived attribute in Datasets panel:
playwright-cli mousemove <x> <y> && playwright-cli mousedown right && playwright-cli mouseup right
// 2. Invoke Delete via the visible menu widget's items array:
const menu = Object.values(window.mstrmojo.all).find(w => w?.cssClass?.includes('Menu') && w.domNode?.offsetHeight > 0 && (w.items||[]).some(i => i?.n === 'Delete'));
menu.items.find(i => i.n === 'Delete').fn.call(menu);
// 3. Verify removal by reading dataset panel items; the framework fires the manipulation event automatically.
// 4. File → Create Personal View... via the standard recipe; the captured PV will include the RemoveDerivedElement manipulation.
// 5. File → Close → 'Don't Save' (captureDomEvent on the last visible button with text exactly "Don't Save") keeps the underlying dashboard unchanged.
```

Why: The PV plan described 'right-click → Derived Elements → Edit Derived Elements... → select Coastal → Remove → OK' which is the pre-26 classic grouping-DE flow. In 26.06 Coastal is actually a derived ATTRIBUTE (cssClass 'item unit ic12d unused') and the RMC menu directly exposes Delete. The Delete item's fn closure routes through the framework's update bus, so the PV captures the removal; clicking the .item DOM element does NOT (same lesson as PV_RemoveControl_Single). The 'Hide' option exists too but is meant to toggle dataset-panel visibility, not to fire a remove-manipulation; Delete is the correct PV path.
Evidence: <run-id> PV_RemoveDerivedElement

## BI Web 26.06: TWO derived-attribute manipulations (Add + Remove) on the same dataset attribute can be captured into a SINGLE Personal View on one DSH_WithDerivedElement authoring session. Recipe: open DSH_WithDerivedElement, RMC Region → menu.items.find(i=>i.n==='Create Attribute...').fn.call(menu) → fill Attribute Name input '#mstrXXX' with 'EastCoast' → focus the contenteditable .mstrmojo-TokenInputBox-edit → type 'Region' → captureDomEvent click .mstrmojo-suggest-text 'Region' → type literal '@' → captureDomEvent click .mstrmojo-suggest-text 'ID' (token resolves to Region@ID, Valid Formula) → captureDomEvent click [aria-label=Validate] then [aria-label=Save] on the editor; EastCoast appears in Datasets panel. THEN in the SAME session: RMC Coastal → menu.items.find(i=>i.n==='Delete').fn.call(menu) → Coastal disappears. File → Create Personal View... → set widget value to 'PV_AddRemoveDerivedElement' via inp.value + widget.set('value',...) + dispatch input/change → captureDomEvent click LAST visible OK Button → dismiss success Alert via captureDomEvent on its OK. File → Close → captureDomEvent click 'Don't Save'. Verify in Library Subscriptions: row shows 'PV_AddRemoveDerivedElement / DSH_WithDerivedElement / Personal View'. Re-open DSH_WithDerivedElement from baseline: Coastal is still present and EastCoast is NOT present — both manipulations were scoped to the PV only.

```text
// 1. Add EastCoast: RMC Region in Datasets panel → menu.items[i.n='Create Attribute...'].fn.call(menu)
// 2. Fill name input then focus formula CE: document.getElementById('mstrXXX').value='EastCoast'; widget.set('value','EastCoast');
// 3. Type 'Region' into .mstrmojo-TokenInputBox-edit → captureDomEvent on suggest-text 'Region'
// 4. Type '@' → captureDomEvent on suggest-text 'ID' (yields Region@ID)
// 5. captureDomEvent on [aria-label=Validate] then [aria-label=Save]; editor closes; EastCoast in panel.
// 6. Remove Coastal: RMC Coastal → menu.items[i.n='Delete'].fn.call(menu); Coastal disappears.
// 7. File → Create Personal View... → input.value+widget.set('value','PV_AddRemoveDerivedElement') → captureDomEvent last-visible OK.
// 8. Dismiss success Alert (widget 'mstrmojo-WebButton hot mstrmojo-Editor-button' OK) via captureDomEvent.
// 9. File → Close → captureDomEvent 'Don't Save'.
```

Why: Validates that the SAME-session Add + Remove DE manipulations are independent — both ride the framework update bus (RMC menu fn closure for Delete; the Formula Editor's Save for Create Attribute) and the captured PV replays both. The dashboard baseline is unaffected: re-opening from Shared Reports shows Coastal present and EastCoast absent. This confirms PV isolation for combo DE recipes and that the EastCoast Add does not require a unique attribute name (the editor accepts the user-supplied name even when a derived attribute already exists on the same dataset).
Evidence: <run-id> PV_AddRemoveDerivedElement

## BI Web opens a freeform-overlay-only PV directly in Editable Mode with the overlay widget pre-selected — the Format panel populates with 'Text 1' and the UnitContainer carries class 'selected'. Same captured state as Library (0 visible FilterBox widgets, 1 mstrmojo-VITextBox covering the canvas) but BI Web exposes interactive editing while Library renders read-only ('no-menu').

```text
playwright-cli --raw eval "() => { const tb = window.mstrmojo.all['<id>']; const cont = tb.domNode.closest('.mstrmojo-UnitContainer-root'); return { cls: cont.className, /* '... mstrmojo-VITextBox selected' */ }; }"
```

Why: Counting widgets via `mstrmojo.all` filtered by `cssClass === 'mstrmojo-FilterBox' && offsetHeight > 0` produces identical numbers across surfaces (the captured PV state is intact), but the visible interactive affordances differ. Cross-surface PV verification must compare CAPTURED STATE (widget counts) rather than EDITING AFFORDANCES (selection class, format panel).
Evidence: <run-id> scenario-41 PV_FreeformOverlayCombo on DSH_FreeformOverlay

## PV manipulation fidelity is heterogeneous across surfaces. PV_ChangeViz (KPI->Pie Chart on Viz3 of DSH_MultiViz, 1 ChangeViz manipulation) replays IDENTICALLY on Library and BI Web — both show Grid + Vertical Bar Chart + Pie Chart. By contrast PV_RemoveControl_Double / Triple under-applies on Library (Library shows 3 selectors instead of expected 2 or 1; BI Web shows the expected count). The divergence pattern is RemoveControl-specific, not a global PV replay issue. ChangeViz / RemoveViz are Library-faithful.

```text
// Library + BI Web give identical roleDesc list for PV_ChangeViz:
// [Grid, Vertical Bar Chart, Pie Chart]
// Library + BI Web DIFFER for PV_RemoveControl_Triple:
// Library: [CallCenter, Customer, Year]  BI Web: [CallCenter]
```

Why: Existing personal-views.md says manipulations made through the framework update bus are captured. Findings here narrow that: ChangeViz/RemoveViz are captured and replay symmetrically; RemoveControl is captured but Library replay is partial. Future PV scenarios should plan to verify both surfaces and expect divergence specifically on RemoveControl.
Evidence: <run-id> scenario-45 PV_ChangeViz vs scenario-39/40 PV_RemoveControl_*

## BI Web does NOT auto-persist per-user shortcut state on dashboard re-open. Re-opening evt=3140&documentID=... loads the dashboard's stored baseline. PV isolation is trivially preserved on BI Web because there is no shortcut to overwrite.

```text
// BI Web dashboard URL `mstrWeb?evt=3140&documentID=<dashID>` always opens baseline. To replay a user's prior in-session filter selection in BI Web, the user must either: (a) create a Personal View, or (b) keep the same tab open. Cross-tab/cross-session re-open resets to baseline. This contrasts with Library where /app/<prj>/<dsh>/<hash> preserves the per-user shortcut state.
```

Why: Differentiates the saved-state model between surfaces. BI Web's 'session-only' shortcut behavior means PV-isolation testing for shortcut overwrite is a Library-only concern; the analogous BI Web question requires a same-session dashboard tab kept open while navigating to PV and back.
Evidence: <run-id> scenario-58: applied Atlanta-deselect on DSH_BasicGrid in BI Web at /servlet/mstrWeb?evt=3140&documentID=..., opened PV_RemoveControl_Single from My Subscriptions, then re-navigated to same evt=3140 URL — the filter was GONE (back to baseline 13 selected, $8,796).

## BI Web evt=3140 dashboard re-open ALWAYS returns baseline regardless of lingering duration or in-PV mutations. Identical behavior to scenario-58's quick open-close — there is no time-based or mutation-based divergence. BI Web simply has no per-user shortcut persistence on evt=3140 routes.

```text
// BI Web My Subs PV row: td[cmd='tgt'].mstrLink → name cell is clickable
playwright-cli click "td[cmd='tgt']:has-text('PV_RemoveControl_Single')"
// After ANY duration of in-PV mutation, evt=3140 returns baseline:
playwright-cli goto '/MicroStrategy/servlet/mstrWeb?evt=3140&documentID=<id>'  // → 13 sel, $8,796
```

Why: Confirms scenario-58's BI Web finding holds under stress — lingering does not introduce a new failure mode. PV save-state isolation is trivially preserved on BI Web because there is no saved shortcut to overwrite. The cross-surface divergence (Library persists, BI Web doesn't) is independent of how the PV session is used.
Evidence: scenario-59 <run-id>: opened PV_RemoveControl_Single from BI Web My Subscriptions (td[cmd='tgt'].mstrLink) after applying Atlanta-deselect on evt=3140 (12 sel, $7,514). Lingered ~2 min inside PV with selector mutations (Boston toggle off/on, scroll, cell-click). Re-navigated to evt=3140 dashboard URL — filter was GONE (13 sel, $8,796 baseline).

## BI Web dashboard toolbar uses `.item.btn.undo` and `.item.btn.redo` div selectors; disabled state is conveyed by appending a 'disabled' class token (NO aria-disabled attribute). BI Web does NOT expose a separate Reset toolbar button — Reset is Library-only. Convert/Create-Personal-View lives in the File menu (`.mstrmojo-ui-Menu-item.item.createPersonalView`) and is always enabled.

```text
() => Array.from(document.querySelectorAll('.item.btn')).filter(e => e.offsetHeight > 0).map(b => ({ cls: b.className, text: b.textContent.trim().slice(0,40) }))
```

Why: Cross-surface divergence: Library and BI Web use entirely different toolbar grammars (mstr-nav-icon role=button + aria-disabled vs item btn div + disabled class token; Library exposes Reset as a top-level toolbar button while BI Web does not). Scenarios asserting toolbar gating must branch by surface. The absence of a BI Web Reset button is a real cross-surface UI gap, not a bug.
Evidence: scenario-60 toolbar-gating verification on BI Web PV_RemoveControl_Single (DSH_BasicGrid PV)

## BI Web has NO Bookmark icon anywhere on the dashboard toolbar. Querying for [class*=bookmark], [title*=bookmark], [aria-label*=bookmark] returns zero visible elements after PV load. The .item.btn list is fixed: save, refresh, addChapter, addPage, insertVI, insertImage, insertHtml, close, enterGroupingMode, openNLP — Bookmarks does not exist on BI Web.

```text
() => Array.from(document.querySelectorAll('*')).filter(el => { const cls = (el.className && typeof el.className === 'string' ? el.className : '').toLowerCase(); return cls.includes('bookmark') && el.offsetHeight > 0; }).length === 0
```

Why: Cross-surface gap: Bookmarks are Library-only (modern view-state mechanism). BI Web Personal Views are the legacy equivalent, accessed via File menu → Create Personal View. Future scenarios asserting Bookmark behavior must branch by surface: Library has the icon (and gates it via disabled attr on LI wrapper); BI Web simply does not expose the concept. NOT a bug — documented divergence consistent with scenario-60's Reset-button absence on BI Web.
Evidence: scenario-61 <run-id> — Bookmark surface absent on BI Web dashboard toolbar for PV_RemoveControl_Single

## BI Web toolbar .item.btn.undo / .item.btn.redo respond to plain element.click() — no captureDomEvent needed for these specific toolbar items

```text
const undo = document.querySelector('.item.btn.undo');
if (!undo.className.includes('disabled')) undo.click();
// Verify: undo.className includes 'disabled' iff stack empty
```

Why: Contrast with the menubar (File / Insert) where captureDomEvent IS needed once canvas has processed events (per existing mstrmojo-events.md note). For these toolbar buttons, plain .click() worked through the full test — no degradation observed.
Evidence: scenario-63 PV_RemoveControl_Single opened in BI Web after Library walk-back. Plain element.click() on the .item.btn.undo toolbar div successfully fires the BI Web undo handler — toolbar Undo class transitions to/from .disabled, Redo .disabled toggles symmetrically. After 2 deselects (Atlanta, Boston) and 2 Undo clicks, state returned to PV baseline with Undo disabled.
