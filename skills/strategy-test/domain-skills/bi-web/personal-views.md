**Purpose:** Create, run, edit, and delete Personal Views of BI Web dashboards, documents, and reports — lightweight saved-state snapshots (filters, selectors, prompt answers, pivots, sorts) plus durable findings about derived-attribute manipulation, replay fidelity, and toolbar grammar.
**Related:** [./dashboard-authoring.md](./dashboard-authoring.md), [./derived-attribute-editor.md](./derived-attribute-editor.md), [./document-authoring.md](./document-authoring.md), [./report-authoring.md](./report-authoring.md), [./filter-panel.md](./filter-panel.md), [../_shared/control-operations.md](../_shared/control-operations.md), [../library/personal-views.md](../library/personal-views.md), [../../interaction-skills/dialogs.md](../../interaction-skills/dialogs.md), [../../interaction-skills/mstrmojo-events.md](../../interaction-skills/mstrmojo-events.md)

> **Superseded on 26.06:** The recipe below describes the **old/wrong mechanic** (dblclick into a dialog Objects panel that does not exist in 26.06). The 26.06 inline Formula Editor has no Objects panel — use the type-into-formula + `@` form-picker mechanic instead. See [./derived-attribute-editor.md](./derived-attribute-editor.md) for the correct recipe, and the combined Add+Remove flow in this file below (the `PV_AddRemoveDerivedElement` section).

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

## What a Personal View captures

A Personal View is a copy of an object bound to a specific user. It persists:
- Filtering and view-filter selections
- Selector choices (element selectors, value selectors)
- Prompt answers
- Pivots and sorts

It does **not** capture design-mode changes (moving or adding controls). It is stored as a personal subscription and is visible only to the user who created it.

## Create a Personal View

The entry point varies by object type:

### Dashboard (Flash/HTML5 — top File menu)
```bash
# Run the dashboard first, then personalize (apply selectors, prompts, etc.)
playwright-cli click "text=File"
playwright-cli click "text=Create Personal View"
# If File menu is unavailable, use the toolbar icon:
playwright-cli click "[title='Create Personal View']"
```

### Document in Presentation Mode (hamburger menu)
```bash
# Click the hamburger / menu icon in the top-right of the document viewer
playwright-cli click ".mstrPresentationMenu, [aria-label='Menu']"
playwright-cli click "text=Create Personal View"
```

### Document in Design Mode or Editable Mode (Document Home menu bar)
```bash
playwright-cli click "text=Document Home"
playwright-cli click "[title='Create Personal View']"
```

> **26.06 documents:** the **Document Home** submenu exposes `Create Personal View` **only when the document is in Editable Mode** (the third toggle in the toolbar after Presentation Mode / Design / Editable Mode). From Design, click `Editable Mode` first → click `Document Home` → submenu now includes `Add to History List / Create Personal View / Share... / Print / Send Now... / Schedule Delivery / Excel / Export / Full Screen Mode`. The PV dialog is a native HTML form (textbox `Name:` + native `<button>OK`), unlike the dashboard PV dialog's `mstrmojo-WebButton` OK — `playwright-cli fill <textboxRef>` / `playwright-cli click <okBtnRef>` work directly without `captureDomEvent`. Used to build PV_Document against DOC_BaseReport (<run-id>).

### Report (toolbar icon)
```bash
# The toolbar icon is available after the report runs
playwright-cli click "[title='Create Personal View']"
```

### Save dialog (all types)
```bash
# After triggering Create Personal View, a dialog appears
playwright-cli fill "[name='name'], input[type='text']" "My Personal View Name"
playwright-cli click "button:has-text('OK')"
```

After saving, a confirmation message appears with a link to My Subscriptions.

### 26.06 build — captureDomEvent path (when fill/button selectors don't match)

On 26.06 BI Web, the File menu item is `Create Personal View...` (with ellipsis). The dialog's name input has no `name` attribute, and the OK control is a `mstrmojo-WebButton` div (not a `<button>`), so the generic selectors above silently no-op. After OK an Alert toast appears: `Your personal view was created successfully.` — dismiss it via the LAST visible OK Button widget.

```javascript
// 1. After clicking "Create Personal View..." from the File menu:
//    The dialog auto-fills the input with `<DashboardName> M/D/YYYY h:mm:ss AM/PM`.
const inp = Array.from(document.querySelectorAll('input[type=text]'))
  .find(e => e.offsetHeight > 0 && e.value && e.value.startsWith('<DashboardName>'));
const widget = window.mstrmojo.all[inp.id];
inp.value = 'PV_<MyName>';
widget?.set?.('value', 'PV_<MyName>');
inp.dispatchEvent(new Event('input',  { bubbles: true }));
inp.dispatchEvent(new Event('change', { bubbles: true }));

// 2. Click OK on the Personal View dialog (last visible OK = the dialog's OK).
const okBtns = Array.from(document.querySelectorAll('.mstrmojo-Button-text, .mstrmojo-WebButton'))
  .filter(e => e.offsetHeight > 0 && e.textContent.trim() === 'OK');
const okEl = okBtns[okBtns.length - 1];
let p = okEl; while (p && !p.id) p = p.parentElement;
const w = window.mstrmojo.all[p.id];
const r = okEl.getBoundingClientRect();
w.captureDomEvent('click', okEl, { type: 'click', target: okEl, button: 0, clientX: r.left+5, clientY: r.top+5 });

// 3. Dismiss the success Alert (same `last-visible-OK` pattern fires again on the alert).
```

**Why:** Without `widget.set('value', …)` the model keeps the stale default name and the server saves the wrong PV name. Without the captureDomEvent on the LAST OK Button widget, the click bubbles into the dashboard canvas instead of the dialog. The same `last-visible-OK` re-find works for the success toast.

## Run a Personal View

Personal Views are accessed via My Subscriptions — not from the folder tree.

### Direct URL (BI Web — fastest)

```bash
# Once logged into a project, jump straight to the Subscriptions page.
playwright-cli goto "$QA_BI_DEFAULT_URL/servlet/mstrWeb?evt=3031&src=mstrWeb.3031"
# Page title: "My Subscriptions. Strategy"
```

### Section layout

The page lists four sections in fixed order, each in its own `<table>`:

1. **Shared links**
2. **Personal view subscriptions**  ← PVs live here
3. **History List Subscriptions**
4. **E-mail Subscriptions**

Same-named subscriptions can appear in multiple sections (e.g. a History List subscription named like a PV); only the second-section row opens as a PV.

### Click the PV name (not the dataset cell)

The "Subscription Name" cell is a `<td>` with `cursor: pointer` and an `onclick` handler — **not** an `<a>` tag. Selectors looking for a link will silently miss.

```bash
# By visible text (preferred when names are unique)
playwright-cli click "text=My Personal View Name"

# By row + column when names collide across sections
playwright-cli click "tr:has-text('My Dashboard Name') td:nth-child(2)"

# Library-style fallback (post-login menu, also works in BI Web header)
playwright-cli click "[aria-label='MicroStrategy icon'], img[alt='MicroStrategy icon']"
playwright-cli click "text=My Subscriptions"
playwright-cli click "text=My Personal View Name"
```

### Readiness signal after click

Clicking the PV name navigates to `/MicroStrategy/servlet/mstrWeb` with **no query string**, and the page title becomes the underlying object's name (e.g. `DSH_MultiDataset. Strategy`) — **not** the PV name. Do not wait on URL params or a title that includes the PV name; both conditions never trigger.

```bash
# Wait for the dashboard runtime to initialize, then verify by underlying-object title.
playwright-cli --raw eval '() => ({
  url: location.href,                       // ends with /servlet/mstrWeb (no query)
  title: document.title,                    // "<DashboardName>. Strategy"
  hasMstrmojo: !!window.mstrmojo            // true once mstrmojo widgets are live
})'
```

## Edit or Delete a Personal View

```bash
# Open My Subscriptions (same as above)
playwright-cli click "[aria-label='MicroStrategy icon'], img[alt='MicroStrategy icon']"
playwright-cli click "text=My Subscriptions"

# Delete: check the Unsubscribe checkbox and click Unsubscribe
playwright-cli check "tr:has-text('My Personal View Name') input[type='checkbox']"
playwright-cli click "button:has-text('Unsubscribe')"

# Rename: click the Edit icon for the row
playwright-cli click "tr:has-text('My Personal View Name') [title='Edit']"
playwright-cli fill "input[name='name']" "New Name"
playwright-cli click "button:has-text('OK')"
```

## Gotchas

- **Design-mode changes are not saved (pre-26.06 only).** On pre-26.06 builds, only data-state changes (selectors, prompts, filters) are captured. Moving or adding controls requires a real save (Save As). On 26.06+, structural changes (AddViz, RemoveControl, ChangeViz, CopyLayout, etc.) **are** captured when made through the standard authoring UI — this is the core of <run-id>.
- **Manipulations must come through the framework update bus to be captured.** Programmatic mutations via JS that bypass the widget's own command path (e.g. `list.singleSelect(idx)`, `widget.set('selectedIndex', ...)`, directly setting `value`) update the model but do NOT fire the manipulation event the dashboard records into the PV. The saved PV will replay as the BASELINE state, not as your intended captured state.
  - **Path that DOES capture (preferred):** invoke the widget's own kebab-menu item closure — `widget.menuBtnInfo.menuCfg.menus.find(m => m.n === "Delete").fn()` (and analogues for Sort, Include/Exclude, etc.). This runs the exact code a real menu click would, going through `createDeleteUpdate` and the update bus. Used to build PV_RemoveControl_Single/Double/Triple, PV_RemoveViz, and PV_ChangeViz — see [../_shared/control-operations.md](../_shared/control-operations.md) for the full recipe and BI Web ↔ Library framing.
  - **Other paths that DO capture:** Undo / Redo via the toolbar `.item.btn.undo` / `.item.btn.redo` buttons (clicked through `captureDomEvent`), Insert Viz Gallery + variant tile (real mouse coords), File-menu Create Personal View dialog.
  - **Filter / selector value selection via `captureDomEvent` on the LinkList widget DOES capture** when the FilterBox is a freshly-inserted Element/Value Filter (see [./filter-panel.md](./filter-panel.md) Step 1–4 to build the dashboard). The LinkList's `onclick` reads the target element's `idx` attribute via `getItemFromTarget`, then routes through `doItemSelect → singleSelect` AND fires the FilterBox's manipulation-tracking listener. Used to build PV_ChangeFilter on DSH_BasicFilter (Region multi-select):

    ```javascript
    const fb = Object.values(window.mstrmojo.all).find(
      w => w?.cssClass === 'mstrmojo-FilterBox' && w.domNode?.offsetHeight > 0 && w.title === 'Region');
    const ll = fb.domNode.querySelector('.mstrmojo-vi-sel-LinkList');
    let llp = ll; while (llp && !llp.id) llp = llp.parentElement;
    const llW = window.mstrmojo.all[llp.id];

    const norm = s => s.replace(/\xA0/g, ' ').trim();
    const wrapper = Array.from(ll.querySelectorAll('.item-wrapper'))
      .filter(e => e.offsetHeight > 0)
      .find(e => norm(e.textContent) === 'Central');
    const r = wrapper.getBoundingClientRect();
    llW.captureDomEvent('click', wrapper, { type: 'click', target: wrapper, button: 0, clientX: r.left+r.width/2, clientY: r.top+r.height/2 });
    ```

    Verify by reading `llW.getSelectedItems().map(i => i.n)` and the grid's text content — the bound viz re-renders with the filter applied. **Notes:** (1) `singleSelect(idx)` and real-mouse pixel clicks at the wrapper rect both still fail to capture — `captureDomEvent` on the LinkList widget itself is the working path. (2) On a multi-select FilterBox, the first click off baseline TOGGLES rather than single-selects, so the captured PV may represent a "all-except-X" state rather than "only X". Plan the click sequence accordingly.
  - **Dashboard-level formatting (Theme, Palette, Dashboard Formatting Properties) DOES capture.** Cross-surface concept; full recipe in [../_shared/dashboard-formatting.md](../_shared/dashboard-formatting.md). Used to build PV_StructuralRich (<run-id>) on DSH_MultiLayout with formatting-only manipulations — Classic Theme + Strategy palette + Titles font size 8 → 16 — and replays correctly.
  - **Paths that still need a real human click (so far):**
    - **FormattingSize on freeform overlay textbox** (VITextBox font-size or width/height set via the Format → Textbox Options panel) — driving the Increase/Decrease Value spinbutton increments `aria-valuenow` (e.g. 10pt → 15pt) but never fires the FormattingSize update; the resulting PV replays at the baseline font size. This is *narrower* than it sounds: dashboard-level font-size changes (see the Dashboard Formatting bullet above) DO capture. The Title and Container panel has no explicit width/height fields; size is canvas-resizer territory. Likely path that DOES capture: a real-cursor drag on the on-canvas resizer handles after selecting the textbox — not yet verified. If you find a programmatic path, capture it in `drafts/inbox.md`.
- **Entry point differs by mode.** A document opened in Design Mode uses "Document Home" → toolbar icon; Presentation Mode uses the hamburger menu. Confirm the current mode before scripting.
- **My Subscriptions is the only run surface.** Personal Views do not appear in shared folder trees — only in the user's My Subscriptions page under "Personal View Subscriptions".
- **Per-user scope.** Personal Views belong to the authenticated user. Admin-level browser automation needs a user account that can receive subscriptions.
- **Sibling PVs from the same dashboard are independent reads.** Building a second PV from a dashboard (e.g. PV_Sibling_Same_Dashboard from DSH_BasicGrid, after PV_RemoveControl_Single is already saved) does NOT require deleting or accounting for the prior PV. Each `evt=3140&documentID=...` open starts from the dashboard's persisted baseline — prior PVs have zero effect on the editor state. Useful for "cross-PV isolation" or cache-isolation fixture sets that need multiple PVs off one dashboard.
