**Purpose:** Create, run, edit, and delete Personal Views of BI Web dashboards, documents, and reports — lightweight saved-state snapshots (filters, selectors, prompt answers, pivots, sorts) plus durable findings about derived-attribute manipulation, replay fidelity, and toolbar grammar.
**Related:** [./dashboard-authoring.md](./dashboard-authoring.md), [./derived-attribute-editor.md](./derived-attribute-editor.md), [./document-authoring.md](./document-authoring.md), [./report-authoring.md](./report-authoring.md), [./filter-panel.md](./filter-panel.md), [../_shared/control-operations.md](../_shared/control-operations.md), [../library/personal-views.md](../library/personal-views.md), [../../interaction-skills/dialogs.md](../../interaction-skills/dialogs.md), [../../interaction-skills/mstrmojo-events.md](../../interaction-skills/mstrmojo-events.md)

> **Superseded on 26.06:** The first capture recipe below uses the **old** dblclick-into-dialog-Objects-panel mechanic (no Objects panel exists in 26.06). The 26.06 inline Formula Editor uses type-into-formula + `@` form-picker instead — see [./derived-attribute-editor.md](./derived-attribute-editor.md) and the `PV_AddRemoveDerivedElement` section below.

## Capture: add derived attribute (pre-26.06 dialog path)

RMC a dataset attribute (e.g. Region) in DATASETS → `Create Attribute...`. Must populate ≥1 form expression to capture AddDerivedElement. Plain `playwright-cli click` on suggest items leaves `[Region@]` (invalid) — `captureDomEvent` on the suggest-list widget.

```text
// 1. RMC Region in Datasets panel: mousemove, mousedown 'right', mouseup 'right'
// 2. Click 'Create Attribute...' menu item (mstrmojo-ui-Menu-item) via real mouse coords
// 3. Dialog opens with empty ID form. Click '+' (mstrmojo-VITabStrip-addBtn) to add DESC form tab.
// 4. playwright-cli dblclick Region in dialog Objects panel (NOT two mousedown/mouseup pairs)
// 5. Suggest popup → capture click via the suggest-list widget:
const sl = Object.values(window.mstrmojo.all).find(w => w?.cssClass === 'mstrmojo-suggest-list' && w.domNode?.offsetHeight > 0);
const idItem = Array.from(sl.domNode.querySelectorAll('.mstrmojo-suggest-text')).find(t => t.textContent.trim() === 'ID');
const r = idItem.getBoundingClientRect();
sl.captureDomEvent('click', idItem, { type: 'click', target: idItem, button: 0, clientX: r.left+5, clientY: r.top+5 });
// 6. Switch to DESC tab, dblclick Region again, capture click on DESC suggest-text.
// 7. captureDomEvent click on last visible [aria-label=Save]. 'New attribute' appears in DATASETS.
// 8. File → Create Personal View... captures AddDerivedElement; File → Close → 'Don't Save'.
```

Rule: captureDomEvent must target the suggest-list WIDGET (owns the handler that resolves `Region@ID`); same pattern applies to other form-picker popups in derived-attribute/-metric editors.

## Capture: remove derived attribute (kebab-fn-closure)

A derived attribute (e.g. 'Coastal', cssClass `item unit ic12d unused`) removes via the same fn-closure pattern as RemoveControl/RemoveViz. RMC in DATASETS → menu: Edit.../Data Type/Create Attribute.../Create Links.../Number Format/Replace Reference With/Add to Filter/Rename/Hide/Delete. Invoke `Delete`'s fn closure (routes through update bus; clicking `.item` DOM does NOT capture). `Hide` only toggles panel visibility — `Delete` is the PV path.

```text
// 1. RMC derived attr at .item.unit centre:
playwright-cli mousemove <x> <y> && playwright-cli mousedown right && playwright-cli mouseup right
// 2. Invoke Delete via the visible menu widget:
const menu = Object.values(window.mstrmojo.all).find(w => w?.cssClass?.includes('Menu') && w.domNode?.offsetHeight > 0 && (w.items||[]).some(i => i?.n === 'Delete'));
menu.items.find(i => i.n === 'Delete').fn.call(menu);
// 3. Verify removal by reading dataset panel items.
// 4. File → Create Personal View... (standard recipe) captures RemoveDerivedElement.
// 5. File → Close → captureDomEvent 'Don't Save' (last visible button text exactly "Don't Save") keeps dashboard unchanged.
```

## Capture: Add + Remove DE in one PV (`PV_AddRemoveDerivedElement`)

Add + Remove capture into a SINGLE PV in one DSH_WithDerivedElement session — both ride the update bus, replay independently; baseline unaffected (re-open shows Coastal present, EastCoast absent). Add does NOT require a unique attribute name.

```text
// 1. Add EastCoast: RMC Region → menu.items[i.n='Create Attribute...'].fn.call(menu)
// 2. Fill name input then formula CE: document.getElementById('mstrXXX').value='EastCoast'; widget.set('value','EastCoast');
// 3. Type 'Region' into .mstrmojo-TokenInputBox-edit → captureDomEvent click suggest-text 'Region'
// 4. Type literal '@' → captureDomEvent click suggest-text 'ID' (yields Region@ID, Valid Formula)
// 5. captureDomEvent [aria-label=Validate] then [aria-label=Save]; editor closes; EastCoast in panel.
// 6. Remove Coastal: RMC Coastal → menu.items[i.n='Delete'].fn.call(menu); Coastal disappears.
// 7. File → Create Personal View... → input.value + widget.set('value','PV_AddRemoveDerivedElement') → captureDomEvent last-visible OK.
// 8. Dismiss success Alert (widget 'mstrmojo-WebButton hot mstrmojo-Editor-button' OK) via captureDomEvent.
// 9. File → Close → captureDomEvent 'Don't Save'.
```
Verify in Library Subscriptions: row `PV_AddRemoveDerivedElement / DSH_WithDerivedElement / Personal View`.

## Cross-surface PV facts

- **Freeform-overlay-only PV opens Editable in BI Web** with the overlay pre-selected (Format panel shows 'Text 1', UnitContainer class `selected`); Library renders it read-only (`no-menu`). Same captured state (0 visible FilterBox, 1 mstrmojo-VITextBox). Verify PVs by CAPTURED STATE (widget counts), not editing affordances.
  ```text
  playwright-cli --raw eval "() => { const tb = window.mstrmojo.all['<id>']; const cont = tb.domNode.closest('.mstrmojo-UnitContainer-root'); return { cls: cont.className }; }"
  ```
- **Replay fidelity is heterogeneous.** ChangeViz / RemoveViz replay IDENTICALLY on Library and BI Web. RemoveControl_Double/Triple UNDER-applies on Library only (Library shows 3 selectors vs expected 2/1; BI Web correct). Plan to verify both surfaces; expect divergence specifically on RemoveControl.
  ```text
  // PV_ChangeViz both surfaces: [Grid, Vertical Bar Chart, Pie Chart]
  // PV_RemoveControl_Triple: Library [CallCenter, Customer, Year]  BI Web [CallCenter]
  ```
- **No BI Web auto-persist of per-user shortcut state.** `mstrWeb?evt=3140&documentID=<id>` ALWAYS opens baseline (independent of duration or in-PV mutations); Library `/app/<prj>/<dsh>/<hash>` preserves per-user shortcut. PV-isolation-via-shortcut-overwrite is a Library-only concern. To replay a prior BI Web in-session selection: create a PV, or keep the same tab open.
  ```text
  // BI Web My Subs PV row name cell: td[cmd='tgt'].mstrLink
  playwright-cli click "td[cmd='tgt']:has-text('PV_RemoveControl_Single')"
  // After ANY in-PV mutation, evt=3140 returns baseline (e.g. 13 sel, $8,796):
  playwright-cli goto '/MicroStrategy/servlet/mstrWeb?evt=3140&documentID=<id>'
  ```
- **Toolbar grammar:** BI Web uses `.item.btn.undo` / `.item.btn.redo` div selectors; disabled = appended `disabled` class token (NO aria-disabled). NO Reset button (Library-only). Create-Personal-View is in the File menu (`.mstrmojo-ui-Menu-item.item.createPersonalView`, always enabled). Scenarios asserting toolbar gating must branch by surface.
  ```text
  () => Array.from(document.querySelectorAll('.item.btn')).filter(e => e.offsetHeight > 0).map(b => ({ cls: b.className, text: b.textContent.trim().slice(0,40) }))
  ```
- **No Bookmark icon on BI Web.** `[class*=bookmark]` etc. return zero visible after PV load. Fixed `.item.btn` list: save, refresh, addChapter, addPage, insertVI, insertImage, insertHtml, close, enterGroupingMode, openNLP. Bookmarks are Library-only; BI Web PVs are the legacy equivalent (File → Create Personal View). Not a bug.
  ```text
  () => Array.from(document.querySelectorAll('*')).filter(el => { const cls = (el.className && typeof el.className === 'string' ? el.className : '').toLowerCase(); return cls.includes('bookmark') && el.offsetHeight > 0; }).length === 0
  ```
- **Undo/Redo respond to plain `.click()`** — no captureDomEvent needed for these toolbar items (contrast menubar File/Insert which need captureDomEvent once canvas processes events).
  ```text
  const undo = document.querySelector('.item.btn.undo');
  if (!undo.className.includes('disabled')) undo.click();   // disabled iff stack empty; Redo toggles symmetrically
  ```

## What a Personal View captures

A copy of an object bound to one user. Persists: filtering/view-filter selections, selector choices (element/value selectors), prompt answers, pivots and sorts. Does **not** capture design-mode changes (moving/adding controls). Stored as a personal subscription, visible only to its creator.

## Create a Personal View

Entry point varies by object type.

**Dashboard (Flash/HTML5 — top File menu):**
```bash
# Run the dashboard first, then personalize (selectors, prompts, etc.)
playwright-cli click "text=File"
playwright-cli click "text=Create Personal View"
# Fallback toolbar icon:
playwright-cli click "[title='Create Personal View']"
```

**Document in Presentation Mode (hamburger menu):**
```bash
playwright-cli click ".mstrPresentationMenu, [aria-label='Menu']"
playwright-cli click "text=Create Personal View"
```

**Document in Design/Editable Mode (Document Home menu bar):**
```bash
playwright-cli click "text=Document Home"
playwright-cli click "[title='Create Personal View']"
```
> **26.06 documents:** Document Home exposes `Create Personal View` **only in Editable Mode** (third toolbar toggle after Presentation/Design). From Design: click `Editable Mode` first → `Document Home` → submenu adds `Add to History List / Create Personal View / Share... / Print / Send Now... / Schedule Delivery / Excel / Export / Full Screen Mode`. The PV dialog is a native HTML form (textbox `Name:` + native `<button>OK`) — `playwright-cli fill`/`click` work directly, no captureDomEvent (unlike the dashboard PV dialog's `mstrmojo-WebButton`).

**Report (toolbar icon, after run):**
```bash
playwright-cli click "[title='Create Personal View']"
```

**Save dialog (all types):**
```bash
playwright-cli fill "[name='name'], input[type='text']" "My Personal View Name"
playwright-cli click "button:has-text('OK')"
# Confirmation appears with a My Subscriptions link.
```

### 26.06 build — captureDomEvent path (when fill/button selectors no-op)

File item is `Create Personal View...` (ellipsis). Dialog name input has no `name` attr; OK is a `mstrmojo-WebButton` div — generic selectors no-op. Without `widget.set('value',…)` the model keeps the stale default name (auto-filled `<DashboardName> M/D/YYYY h:mm:ss AM/PM`) and saves wrong. Without captureDomEvent on the LAST OK widget, the click bubbles into the canvas. Success Alert after OK — dismiss via same last-visible-OK re-find.

```javascript
// 1. Set the name (input auto-fills with `<DashboardName> ...`):
const inp = Array.from(document.querySelectorAll('input[type=text]'))
  .find(e => e.offsetHeight > 0 && e.value && e.value.startsWith('<DashboardName>'));
const widget = window.mstrmojo.all[inp.id];
inp.value = 'PV_<MyName>';
widget?.set?.('value', 'PV_<MyName>');
inp.dispatchEvent(new Event('input',  { bubbles: true }));
inp.dispatchEvent(new Event('change', { bubbles: true }));

// 2. Click OK (last visible OK = the dialog's OK):
const okBtns = Array.from(document.querySelectorAll('.mstrmojo-Button-text, .mstrmojo-WebButton'))
  .filter(e => e.offsetHeight > 0 && e.textContent.trim() === 'OK');
const okEl = okBtns[okBtns.length - 1];
let p = okEl; while (p && !p.id) p = p.parentElement;
const w = window.mstrmojo.all[p.id];
const r = okEl.getBoundingClientRect();
w.captureDomEvent('click', okEl, { type: 'click', target: okEl, button: 0, clientX: r.left+5, clientY: r.top+5 });

// 3. Dismiss success Alert (same last-visible-OK pattern fires again).
```

## Run a Personal View

PVs are accessed via My Subscriptions only — not the folder tree.
```bash
# Direct URL (BI Web — fastest); page title "My Subscriptions. Strategy"
playwright-cli goto "$QA_BI_DEFAULT_URL/servlet/mstrWeb?evt=3031&src=mstrWeb.3031"
```

**Section layout** — four `<table>` sections in fixed order: (1) Shared links, (2) **Personal view subscriptions** ← PVs live here, (3) History List Subscriptions, (4) E-mail Subscriptions. Same-named subs can appear in multiple sections; only the second-section row opens as a PV.

**Click the PV name** — the "Subscription Name" cell is a `<td>` with `cursor:pointer` + `onclick` (NOT an `<a>`); link selectors silently miss.
```bash
playwright-cli click "text=My Personal View Name"                          # by text (unique names)
playwright-cli click "tr:has-text('My Dashboard Name') td:nth-child(2)"     # by row+col when names collide
# Library-style fallback (also works in BI Web header):
playwright-cli click "[aria-label='MicroStrategy icon'], img[alt='MicroStrategy icon']"
playwright-cli click "text=My Subscriptions"
playwright-cli click "text=My Personal View Name"
```

**Readiness signal** — click navigates to `/MicroStrategy/servlet/mstrWeb` with NO query string, and the title becomes the underlying object's name (e.g. `DSH_MultiDataset. Strategy`), NOT the PV name. Don't wait on URL params or PV-name title.
```bash
playwright-cli --raw eval '() => ({
  url: location.href,             // ends with /servlet/mstrWeb (no query)
  title: document.title,          // "<DashboardName>. Strategy"
  hasMstrmojo: !!window.mstrmojo   // true once mstrmojo widgets are live
})'
```

## Edit or Delete a Personal View

```bash
# Open My Subscriptions
playwright-cli click "[aria-label='MicroStrategy icon'], img[alt='MicroStrategy icon']"
playwright-cli click "text=My Subscriptions"
# Delete: check Unsubscribe then click Unsubscribe
playwright-cli check "tr:has-text('My Personal View Name') input[type='checkbox']"
playwright-cli click "button:has-text('Unsubscribe')"
# Rename: click the row's Edit icon
playwright-cli click "tr:has-text('My Personal View Name') [title='Edit']"
playwright-cli fill "input[name='name']" "New Name"
playwright-cli click "button:has-text('OK')"
```

## Gotchas

- **Design-mode changes not saved (pre-26.06 only).** Pre-26.06 captures only data-state (selectors, prompts, filters); moving/adding controls needs Save As. On 26.06+, structural changes (AddViz, RemoveControl, ChangeViz, CopyLayout, etc.) ARE captured through the standard authoring UI.
- **Manipulations must go through the framework update bus to be captured.** JS that bypasses the widget command path (`list.singleSelect(idx)`, `widget.set('selectedIndex',…)`, setting `value` directly) updates the model but does NOT fire the manipulation event — the PV replays as BASELINE.
  - **Path that DOES capture (preferred):** invoke the widget's own kebab-menu closure — `widget.menuBtnInfo.menuCfg.menus.find(m => m.n === "Delete").fn()` (and Sort, Include/Exclude analogues). Runs the real menu-click code through `createDeleteUpdate` + update bus. Built PV_RemoveControl_Single/Double/Triple, PV_RemoveViz, PV_ChangeViz — see [../_shared/control-operations.md](../_shared/control-operations.md).
  - **Other capturing paths:** Undo/Redo via toolbar `.item.btn.undo`/`.item.btn.redo` (clicked through captureDomEvent), Insert Viz Gallery + variant tile (real mouse coords), File-menu Create Personal View dialog.
  - **Filter/selector value selection via `captureDomEvent` on the LinkList widget DOES capture** for a freshly-inserted Element/Value Filter (see [./filter-panel.md](./filter-panel.md) Steps 1–4). LinkList `onclick` reads `idx` via `getItemFromTarget` → `doItemSelect → singleSelect` AND fires the FilterBox manipulation listener. Built PV_ChangeFilter on DSH_BasicFilter:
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
    Verify via `llW.getSelectedItems().map(i => i.n)` + grid text. Notes: (1) `singleSelect(idx)` and real-mouse pixel clicks both fail to capture — captureDomEvent on the LinkList widget is the working path. (2) On a multi-select FilterBox, the first click off baseline TOGGLES (yields "all-except-X", not "only X") — plan the click sequence accordingly.
  - **Dashboard-level formatting (Theme, Palette, Dashboard Formatting Properties) DOES capture** — full recipe in [../_shared/dashboard-formatting.md](../_shared/dashboard-formatting.md). Built PV_StructuralRich on DSH_MultiLayout (Classic Theme + Strategy palette + Titles font 8→16), replays correctly.
  - **Still needs a real human click:** **FormattingSize on freeform overlay textbox** — driving the Increase/Decrease Value spinbutton increments `aria-valuenow` (10pt→15pt) but never fires FormattingSize; the PV replays at baseline font size. (Narrower than it sounds: dashboard-level font-size DOES capture.) Title/Container panel has no width/height fields. Likely capturing path (unverified): real-cursor drag on canvas resizer handles after selecting the textbox. Found a programmatic path? Record in `drafts/inbox.md`.
- **Entry point differs by mode.** Design Mode → Document Home → toolbar icon; Presentation Mode → hamburger menu. Confirm mode before scripting.
- **My Subscriptions is the only run surface.** PVs don't appear in shared folder trees — only under "Personal View Subscriptions".
- **Per-user scope.** PVs belong to the authenticated user; admin automation needs an account that can receive subscriptions.
- **Sibling PVs from one dashboard are independent reads.** A second PV (e.g. PV_Sibling_Same_Dashboard off DSH_BasicGrid after PV_RemoveControl_Single) needs no deletion/accounting of the prior — each `evt=3140&documentID=...` open starts from the persisted baseline. Useful for cross-PV/cache isolation fixtures.
