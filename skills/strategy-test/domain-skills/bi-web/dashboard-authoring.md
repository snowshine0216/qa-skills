**Purpose:** BI Web dashboard *lifecycle* — create a dashboard, add / remove datasets, add visualizations, bind data, save (incl. 26.06 HTML Save As page), plus durable findings about toolbar accessibility, derived-attribute baking, and selector renaming.
**Related:** [./README.md](./README.md), [./filter-panel.md](./filter-panel.md), [./object-browser.md](./object-browser.md), [./report-authoring.md](./report-authoring.md), [./personal-views.md](./personal-views.md), [../library/dashboard-authoring.md](../library/dashboard-authoring.md), [../../workflows/report-based-authoring.md](../../workflows/report-based-authoring.md), [../../interaction-skills/mstrmojo-events.md](../../interaction-skills/mstrmojo-events.md), [../../interaction-skills/session-handling.md](../../interaction-skills/session-handling.md)
**Cross-surface rules (read FIRST):**
- [../_shared/dashboard-preflight.md](../_shared/dashboard-preflight.md) — required dataset decision before any "Create Dashboard" click
- [../_shared/selector-recipe.md](../_shared/selector-recipe.md) — selector creation is a 4-step recipe; verify via API
- [../_shared/drag-drop-failure.md](../_shared/drag-drop-failure.md) — drag → pixel-mouse → ask user; do not loop
- [../_shared/prompt-on-first-run.md](../_shared/prompt-on-first-run.md) — prompted dataset re-presents on first run after Save As

> **Pre-flight required:** see [`../_shared/dashboard-preflight.md`](../_shared/dashboard-preflight.md) before any "Create Dashboard" / "New Dashboard" click. Wrong-dataset rebuilds are expensive.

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

## Create dashboard and add dataset — full workflow

```bash
# 1. Open the New Dashboard editor (logged in already; evt=3187 launches the editor directly):
playwright-cli goto "$QA_BI_DEFAULT_URL/servlet/mstrWeb?evt=3187&src=mstrWeb.3187"
# Page title becomes "New Dashboard. Strategy".
```

```javascript
// 2. The DATASETS panel sometimes auto-launches an "Add Existing Objects" modal
//    (widget id varies — historically mstr418, but on 26.06 it does NOT auto-launch).
//    If present, close it before clicking anything else:
const m = Object.values(window.mstrmojo.all).find(w => w?.cssClass?.includes('Dialog') && w.domNode?.offsetHeight > 0);
if (m) m.close();

// 3. Click the "Existing Dataset" button in the Datasets panel via captureDomEvent —
//    a plain `playwright-cli click "text=Existing Dataset"` matches multiple buttons.
const el = Array.from(document.querySelectorAll('*')).find(e =>
  e.textContent.trim() === 'Existing Dataset' && e.offsetHeight > 0 && e.children.length === 0);
let p = el; while (p && !p.id) p = p.parentElement;
const w = window.mstrmojo.all[p.id];
const r = el.getBoundingClientRect();
w.captureDomEvent('click', el, { type: 'click', target: el, button: 0, clientX: r.left+5, clientY: r.top+5 });
// The "Select Existing Dataset" picker (parent id e.g. mstr441) opens at "My Reports" by default.
```

```bash
# 4. Switch the picker location to Shared Reports via the header combobox.
#    Take a snapshot to find the combobox ref (e.g. e68), then:
playwright-cli select "<comboboxRef>" "Shared Reports"

# 5. Double-click the target folder to navigate (folder name search does NOT work — paginate or scroll).
playwright-cli dblclick "text=<project>"

# 6. Single-click the report to highlight, then click Select.
#    "Select" matches BOTH the dialog button AND a global toolbar item — use captureDomEvent
#    on the dialog Button widget, or pick the LAST 'div.mstrmojo-Button-text' with text 'Select'.
playwright-cli click "text=BaseReport"
playwright-cli --raw eval "() => {
  const btns = Array.from(document.querySelectorAll('div.mstrmojo-Button-text')).filter(b => b.textContent.trim() === 'Select' && b.offsetHeight > 0);
  const btn = btns[btns.length - 1];
  let p = btn; while (p && !p.id) p = p.parentElement;
  const w = window.mstrmojo.all[p.id];
  const r = btn.getBoundingClientRect();
  w.captureDomEvent('click', btn, { type: 'click', target: btn, button: 0, clientX: r.left+5, clientY: r.top+5 });
}"
```

After Step 6 the dataset binds and `mstrmojo-VIDocDatasetObjects` (e.g. `mstr89`) lists its attributes (`.item.unit.ic12`) and metrics (`.item.unit.ic4`). Confirm via:

```javascript
const d = Object.values(window.mstrmojo.all).find(w => w?.cssClass === 'mstrmojo-VIDocDatasetObjects' && w.domNode?.offsetHeight > 0);
Array.from(d.domNode.querySelectorAll('.item.unit')).map(e => e.textContent.trim());
// → ['Create Objects', 'Call Center', 'Customer', 'Region', 'Year', 'Cost', 'Profit1', 'Revenue', 'Row Count']
```

> **OBList selection gotcha:** Single-clicking a row via `captureDomEvent('click', listItemEl, ...)` looks like it highlights the row but leaves `selectedIndex === -1`, so the **Select** button stays disabled. Always programmatically select via `list.singleSelect(idx)` on the OBList widget, then verify `list.selectedItem?.n === '<itemName>'` BEFORE clicking the Select WebButton (the one with `mstrmojo-WebButton hot`). Confirmed across both the initial-bind picker and the Add-Data-submenu re-bind picker on 26.06.

## Add a SECOND or subsequent dataset

The `Existing Dataset` button shown in the empty Datasets panel is gone once a dataset is bound. To add another dataset, use the Datasets-panel **titlebar** menu (NOT the top-level `File > Insert > Add Data` — that path no-ops on 26.06):

```javascript
// 1. Open the Datasets-panel titlebar menu (mstrmojo-VITitleToolbar inside mstrmojo-VIDocDatasetObjects)
let tb = null;
for (const id in window.mstrmojo.all) {
  const w = window.mstrmojo.all[id];
  if (w?.cssClass === 'mstrmojo-VIToolbar mstrmojo-VITitleToolbar' &&
      w.domNode?.offsetHeight > 0 &&
      w.domNode.closest('.mstrmojo-VIDocDatasetObjects')) { tb = w; break; }
}
const item = tb.domNode.querySelector('.item.mnu');
const r = item.getBoundingClientRect();
tb.captureDomEvent('click', item, { type: 'click', target: item, button: 0, clientX: r.left+5, clientY: r.top+5 });
// Menu opens with: Add Data / Replace All Datasets / Flat View / Custom View / Help

// 2. Click "Add Data" → submenu shows New Data… / Existing Dataset… / Existing Objects…
// 3. Click "Existing Dataset..." → re-uses the same picker as the initial bind
//    (location may default to "Shared Reports", not the previously-used folder).
```

**Gotcha — unpublished dataset alert.** If the chosen report has never been published as a cube, Select fires an alert: `"The following datasets will not be added. You need to publish them first."` Either publish the report manually first (run it once in BI Web) or pick a different report. The dashboard-bind path will not auto-publish.

## Remove a bound dataset

Each dataset section in the panel has a per-section menu icon (`.item.mnu` inside the section header — distinct from the panel titlebar `.item.mnu`). Clicking it opens: `Sort Ascending / Sort Descending / Edit Dataset… / Show Data… / Join Behavior / Republish Cube… / Replace Dataset With / Save Dataset… / Delete`. The "Delete" item removes the dataset.

```javascript
const ds = Object.values(window.mstrmojo.all).find(
  w => w?.cssClass === 'mstrmojo-VIDocDatasetObjects' && w.domNode?.offsetHeight > 0);
const hdr = Array.from(ds.domNode.querySelectorAll('*'))
  .find(e => e.offsetHeight > 0 && e.textContent.trim() === '<datasetName>' && e.children.length === 0);
let parent = hdr.parentElement;
while (parent && !parent.querySelector('.item.mnu')) parent = parent.parentElement;
const menuBtn = parent.querySelector('.item.mnu');
let p = menuBtn; while (p && !p.id) p = p.parentElement;
const w = window.mstrmojo.all[p.id];
const r = menuBtn.getBoundingClientRect();
w.captureDomEvent('click', menuBtn, { type: 'click', target: menuBtn, button: 0, clientX: r.left+5, clientY: r.top+5 });
// Then click 'Delete' from the resulting menu (no confirm dialog on 26.06).
```

**What happens to dependent vizes:** the visualization that was bound to the deleted dataset is NOT auto-removed. It becomes an empty grid showing the `Add 1 or more attributes…` placeholder. Treat this as expected when capturing PV_RemoveDataset-style fixtures.

## Add visualizations to the canvas

The top File / Insert / Format / Share / View / Help bar's **"Insert"** entry only exposes `Browse Objects… / Add Data` — it does NOT add a visualization. The canvas Insert toolbar (id e.g. `mstr37`) holds the real `insertVI` (Visualization), `insertFlt` (Filter), `insertText`, `insertShapes`, `insertPanelStack`, `insertInfoWindow` items.

The first visualization is auto-created (empty Grid). Add additional vizes via the canvas toolbar's Visualization entry — but the item's own `fn` errors with "Cannot read properties of undefined (reading 'openVizGallery')" because `this` is wrong. Call the method on the toolbar widget directly:

```javascript
// 1) Open the Viz Gallery popup (id e.g. mstr123 — reused per session)
const toolbar = window.mstrmojo.all['mstr37'];        // canvas insert toolbar
toolbar.openVizGallery(toolbar.items[9]);             // items[9] = "Visualization"
// Gallery shows categories: Grid / KPI / Bar / Line / Pie / Map / More / Custom
```

```bash
# 2) Click a category (e.g. Bar) via real mouse coords — captureDomEvent on .category.<Name> no-ops
playwright-cli --raw eval "() => {
  const c = document.querySelector('.category.Bar');
  const r = c.getBoundingClientRect();
  return { x: Math.round(r.x + r.width/2), y: Math.round(r.y + r.height/2) };
}"
playwright-cli mousemove <x> <y> && playwright-cli mousedown && playwright-cli mouseup

# 3) Click the variant tile (real mouse) — known data-vizname classes:
#    Bar      → .item.ic-VerticalBarChart, .item.ic-HorizontalBarChart, .item.ic-VerticalClusteredBarChart
#    KPI      → .item.ic-KPICardVisualizationStyle, .item.ic-MultiMetricKPI, .item.ic-ComparisonKPI, .item.ic-Gauge
#    Grid/Line/Pie/Map — capture on first encounter
playwright-cli --raw eval "() => {
  const v = document.querySelector('.item.ic-VerticalBarChart');
  const r = v.getBoundingClientRect();
  return { x: Math.round(r.x + r.width/2), y: Math.round(r.y + r.height/2) };
}"
playwright-cli mousemove <x> <y> && playwright-cli mousedown && playwright-cli mouseup
```

A new VIBox appears next to the existing one. Repeat the gallery flow for each additional viz. The VIBox `selected` class indicates the currently-active viz — verify via:

```javascript
Array.from(document.querySelectorAll('.mstrmojo-VIBox')).map(b => ({ id: b.id, selected: b.className.toString().includes('selected') }));
```

## Bind data to the active viz (double-click attributes / metrics)

Double-click an item in the Datasets panel to add it to the **active** viz (the one with `selected` class). For non-active vizes, click the viz first (real mouse) so it gets selected — then dblclick.

```bash
# Activate Viz N
playwright-cli --raw eval "() => {
  const w = window.mstrmojo.all['<vizBoxId>']; const r = w.domNode.getBoundingClientRect();
  return { x: Math.round(r.x + r.width/2), y: Math.round(r.y + 50) };
}"
playwright-cli mousemove <x> <y> && playwright-cli mousedown && playwright-cli mouseup

# Verify the right Editor panel header now reads 'Visualization N'.
# Then dblclick a unique-text item:
playwright-cli dblclick "text=Profit1"
```

> **dblclick failure note:** `playwright-cli dblclick "text=Revenue"` errored on this run because "Revenue" matched multiple visible elements (column header + dataset panel + grid cell). Use a unique-text item (e.g. `Profit1`, `Cost`) or fall back to `captureDomEvent('dblclick', ...)` on the dataset widget. Two consecutive `mousedown / mouseup` pairs at the dataset coords do NOT count as a dblclick — the framework requires a real `dblclick` event.

> **Dataset item names contain non-breaking space (`\xA0`), not regular space.** Items like `Call Center` render identically but `e.textContent.trim() === 'Call Center'` returns `false` because the literal in source uses `\x20` while the DOM holds `\xA0`. The `.find(...)` returns `undefined`, even though `console.log` of the array looks correct. Always normalize before comparing item-name text:
>
> ```javascript
> const norm = (s) => s.replace(/\xA0/g, ' ').trim();
> const el = items.find(e => norm(e.textContent) === 'Call Center');
> ```
>
> Same gotcha affects the Save Dashboard `<select>` option text (deeper breadcrumb entries get leading NBSP padding instead of spaces) — trim and replace NBSP before any equality check.

> **Re-find the VIUnitList widget between binds.** The dataset-panel `mstrmojo-VIUnitList` widget is destroyed and recreated after each successful `doubleClickItem`. The original widget id (e.g. `mstr108`) becomes invalid and `window.mstrmojo.all['<oldId>']` returns undefined; reusing the stale id on the next bind throws inside `submitUndoRedoUpdates → handleError`. Always re-locate by `cssClass.includes('VIUnitList')` + item-name check between binds:
>
> ```javascript
> () => {
>   const lists = Object.values(window.mstrmojo.all)
>     .filter(w => w?.cssClass?.includes('VIUnitList') && w.domNode?.offsetHeight > 0);
>   // Pick the list that still contains the next item to bind:
>   return lists.find(l =>
>     Array.from(l.domNode.querySelectorAll('.item.unit'))
>       .map(e => e.textContent.trim())
>       .includes('<nextItemName>'));
> }
> ```

## Save dialog — clear the VIDND mask first

After completing Step 4 of selector creation (Select Target → commit), `.mstrmojo-VIDND-mask` overlays linger with `display: block` and intercept pointer events on the menubar. `playwright-cli click "text=File"` then retries with `<div class="mstrmojo-VIDND-mask masked"></div> intercepts pointer events`. Pressing Escape does NOT clear them.

```bash
playwright-cli --raw eval "() => {
  Array.from(document.querySelectorAll('.mstrmojo-VIDND-mask')).filter(m => m.offsetHeight > 0).forEach(m => m.style.display = 'none');
  return 'masks cleared';
}"
playwright-cli click "text=File" && playwright-cli click "text=Save As..."
```

The Save As dialog defaults to `My Reports`. Switch to `Shared Reports` via the location combobox, then double-click into the target folder. The OK button has no stable ref — read it from `playwright-cli snapshot` (e.g. `e91`) right before clicking; bare `text=OK` finds nothing because the button uses a `<button>` element wrapping a `<generic>` text node.

### Save As page on 26.06 — full HTML form, NOT a mstrmojo dialog

On 26.06 (tec-l-1183620), `File > Save As…` does NOT open an in-canvas mstrmojo dialog. The dashboard editor navigates to a separate page (title: `Save Dashboard. Strategy`, URL drops the `evt=` query). It is a classic HTML form. Drive it with native selectors:

```bash
# 1. Set destination folder via the native <select name="oeFolderID">.
#    The option text matches the folder name; visible options come from the
#    existing breadcrumb chain — pick the deepest one available rather than
#    walking step-by-step. Trailing whitespace may pad displayed names.
playwright-cli select "select[name=oeFolderID]" "<project>"

# 2. Set the object name (input is `saveAsReportName`, prefilled "New Dashboard").
playwright-cli fill "input[name=saveAsReportName]" "DSH_MultiDataset"

# 3. Click the OK submit button. Its `name` attribute is dynamically generated
#    per-page-load (e.g. name="26005"); read it from the SaveReport form first:
#      document.forms.SaveReport.querySelector('input[type=submit][value=OK]').name
playwright-cli click "input[name='<dynamicName>']"

# 4. Post-save: page renders 'Run newly saved dashboard' / 'Return to original dashboard'.
playwright-cli click "input[value='Run newly saved dashboard']"
```

**Why:** The earlier "Switch to Shared Reports via the location combobox, then double-click into the target folder" path describes Library, not BI Web 26.06. On 26.06, the breadcrumb-aware native `<select>` is faster and avoids the dblclick / pagination dance entirely. If the target folder is NOT in the prefilled options, the agent must navigate via a different entry (e.g. open the folder before invoking Save As) — the picker only lists the breadcrumb chain.

> **Folder `<select>` duplicate-option hang.** The `oeFolderID` options can contain duplicates (e.g. `Shared Reports` appears twice with the same GUID when the breadcrumb chain re-enters Shared Reports). `playwright-cli select "select[name=oeFolderID]" "<label>"` then enters a retry loop (`retrying select option action — waiting 500ms`) because Playwright cannot uniquely resolve the option by visible label. Set the value directly via JS using the folder GUID:
>
> ```javascript
> () => {
>   const sel = document.querySelector('select[name=oeFolderID]');
>   sel.value = '<destinationFolderGUID>';
>   sel.dispatchEvent(new Event('change', { bubbles: true }));
>   return { selectedFolder: sel.value, selectedText: sel.options[sel.selectedIndex]?.text };
> }
> ```
>
> Discover GUIDs by `Array.from(sel.options).map(o => ({ value: o.value, text: o.text.trim() }))` — leading whitespace encodes breadcrumb depth, so always trim before matching.

> **ObjectBrowser dialog reference:** widget map, search vs browse, pagination → see [`./object-browser.md`](./object-browser.md).

> **Selector / Filter widget creation:** see [`./filter-panel.md`](./filter-panel.md) for the full Insert / Bind / Link / Verify recipe (BI Web specifics) and [`../_shared/selector-recipe.md`](../_shared/selector-recipe.md) for the cross-surface 4-step rule.

> **Prompt panel re-presents on first run after Save As:** see [`../_shared/prompt-on-first-run.md`](../_shared/prompt-on-first-run.md). Includes the BI Web example.
