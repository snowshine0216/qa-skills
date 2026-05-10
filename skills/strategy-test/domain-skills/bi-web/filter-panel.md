**Purpose:** BI Web canvas Insert-toolbar filter widgets — the 4-step Insert / Bind / Link-Target / Verify flow for Element/Value Filter, Attribute/Metric Selector, and Panel Selector widgets.
**Related:** [./dashboard-authoring.md](./dashboard-authoring.md), [./object-browser.md](./object-browser.md), [../_shared/selector-recipe.md](../_shared/selector-recipe.md), [../_shared/drag-drop-failure.md](../_shared/drag-drop-failure.md), [../library/filter-panel.md](../library/filter-panel.md), [../library/search-box-selector.md](../library/search-box-selector.md), [../../interaction-skills/mstrmojo-events.md](../../interaction-skills/mstrmojo-events.md)
**Cross-surface rules (read FIRST):**
- [../_shared/selector-recipe.md](../_shared/selector-recipe.md) — selector creation is a 4-step recipe; verify via API never button visibility
- [../_shared/drag-drop-failure.md](../_shared/drag-drop-failure.md) — drag → pixel-mouse → ask user; do not loop

## Insert a Selector / Filter widget on the canvas (use the canvas Insert toolbar)

> **Anti-pattern — do NOT right-click an attribute in the dataset panel and pick "Add to Filter".** That places a Search Box in the *filter shelf* (a sidebar pill), which is a different widget family. Specs that say "selector controls (dropdowns or search-box selectors) bound to the dataset" almost always mean the canvas-toolbar widgets shown below.

The dashboard editor exposes a canvas Insert toolbar (`mstrmojo-VIToolbar` containing `.item.mb.insertFlt`). Clicking the green-dropdown filter icon opens a 3-item menu — these are the real selector widgets:

| Menu item | DOM class | Purpose |
|---|---|---|
| Element / Value Filter | `.item.insertFlt` | Filter dashboard data by attribute element OR metric value (Style ∈ Dropdown / Search Box / Slider / Date / Checkbox). DEFAULT for "ChangeFilter" / consumer-side filtering tests. |
| Attribute / Metric Selector | `.item.insertAMSelector` | Swap which attribute or metric is bound to a viz (e.g. "Show by Region" vs "Show by Customer"). For pivot / structural tests. |
| Panel Selector | `.item.insertPanelSelector` | Switches between panels in a Panel Stack. |

### Step 1 — Open the canvas Insert toolbar dropdown

The top File/Insert/Format menubar's "Insert" entry only exposes data operations (`Browse Objects…`, `Add Data`) — it does NOT expose selector widgets. The widgets live on the canvas toolbar, which has no static `id`. Find it dynamically:

```javascript
// Find the VIToolbar that contains the .insertFlt button (canvas insert toolbar)
const all = window.mstrmojo.all;
let toolbar = null;
for (const id in all) {
  const w = all[id];
  if (w?.cssClass === "mstrmojo-VIToolbar" &&
      w.domNode?.querySelector(".item.mb.insertFlt") &&
      w.domNode.offsetHeight > 0) { toolbar = w; break; }
}

// Open the dropdown (captureDomEvent bypasses isTrusted)
const btn = toolbar.domNode.querySelector(".item.mb.insertFlt");
const r = btn.getBoundingClientRect();
toolbar.captureDomEvent("click", btn,
  { type: "click", target: btn, button: 0, clientX: r.left + 5, clientY: r.top + 5 });
```

### Step 2 — Pick the subtype

```javascript
// The dropdown is a freshly-built mstrmojo-ui-Menu — find it by visibility, not by a hard-coded id
for (const id in window.mstrmojo.all) {
  const w = window.mstrmojo.all[id];
  if (w?.domNode?.offsetHeight > 0 && w.cssClass?.includes("mstrmojo-ui-Menu")) {
    const item = w.domNode.querySelector(".item.insertFlt");           // Element / Value Filter
    // const item = w.domNode.querySelector(".item.insertAMSelector"); // Attribute / Metric Selector
    // const item = w.domNode.querySelector(".item.insertPanelSelector"); // Panel Selector
    const r = item.getBoundingClientRect();
    w.captureDomEvent("click", item,
      { type: "click", target: item, button: 0, clientX: r.left + 5, clientY: r.top + 5 });
    break;
  }
}
```

A new widget appears on the canvas with title "Filter N," and a `Drag objects here.` drop zone (CSS class `.dropMsg` inside `mstrmojo-FilterBox`).

### Step 3 — Bind an attribute (drag-drop into the drop zone)

The widget stays unbound until an attribute (or metric) is dropped on it. `playwright-cli drag` does NOT work for mstrmojo drag sources — use the pixel-coord mouse sequence instead. CDP mouse events are trusted and trigger the HTML5 drag handlers correctly.

```bash
# 1) Read attribute coords from the dataset panel (mstrmojo-VIDocDatasetObjects)
#    Each leaf is .item.unit; the .ic12 class marks attributes, .ic4 marks metrics.
playwright-cli --raw eval "() => {
  const all = window.mstrmojo.all;
  for (const id in all) {
    const w = all[id];
    if (w?.cssClass === 'mstrmojo-VIDocDatasetObjects' && w.domNode?.offsetHeight > 0) {
      return Array.from(w.domNode.querySelectorAll('.item.unit')).map(el => {
        const r = el.getBoundingClientRect();
        return { txt: el.textContent.trim(), x: Math.round(r.x + r.width/2), y: Math.round(r.y + r.height/2) };
      });
    }
  }
}"

# 2) Read drop-zone coords (the most recently inserted unbound widget shows .dropMsg)
playwright-cli --raw eval "() => {
  for (const d of document.querySelectorAll('.dropMsg')) {
    if (d.offsetHeight > 0) {
      const r = d.getBoundingClientRect();
      return { x: Math.round(r.x + r.width/2), y: Math.round(r.y + r.height/2) };
    }
  }
}"

# 3) Drag — small initial nudge is required to trigger HTML5 dragstart
playwright-cli mousemove <attrX> <attrY>
playwright-cli mousedown
playwright-cli mousemove <attrX> $((attrY - 8))   # nudge to start drag
playwright-cli mousemove <midX> <midY>            # via-point helps some builds
playwright-cli mousemove <dropX> <dropY>
playwright-cli mouseup
```

**Verify the bind:** the widget header now shows the attribute name and lists element values (`(All)`, `Atlanta`, `San Diego`, …); `.dropMsg` is no longer visible:

```javascript
const f = Object.values(window.mstrmojo.all).find(
  w => w?.cssClass === "mstrmojo-FilterBox" && w.domNode?.offsetHeight > 0);
f.domNode.textContent.slice(0, 30);   // "Call CenterSelect Target(All)A…"
```

### Step 4 — Link the selector to a visualization (REQUIRED — selector creation is NOT done until this step)

> This is the **Link** step of the [4-step selector recipe](../_shared/selector-recipe.md). Step 4 is the most-skipped step — a selector that's bound but never linked silently no-ops in run mode.

After Step 3, the widget shows a **"Select Target"** button on the right edge. The selector is **inert** until this step is completed — it will not filter anything, and saving the dashboard now produces a half-built fixture that needs to be reopened. **This is the most-skipped step.**

> ⚠️ **Verify after every attempt with `getTargetKeys()`. Never use button visibility.** "Select Target" gets hidden the moment you enter target-selection mode — *before* a target is actually committed — so a `Select Target hidden → linked` check is a false positive. The only authoritative verification is `fb.getTargetKeys().length > 0`.

**Recommended flow (UI click + API fallback):**

```bash
# 1) Click "Select Target" on the FilterBox you want to link.
#    Cache the FilterBox id BEFORE this step — it is reused (does NOT change here).
playwright-cli --raw eval "() => {
  const fw = window.mstrmojo.all['<filterId>'];
  const stEl = Array.from(fw.domNode.querySelectorAll('.mstrmojo-Button-text'))
    .find(el => el.textContent.trim() === 'Select Target' && el.offsetHeight > 0);
  let b = stEl; while (b && !b.id) b = b.parentElement;
  const bw = window.mstrmojo.all[b.id];
  const r = stEl.getBoundingClientRect();
  bw.captureDomEvent('click', stEl, { type: 'click', target: stEl, button: 0, clientX: r.left+5, clientY: r.top+5 });
  // After this fires, all viz boxes get class 'targeted' AND Select Target hides — neither means committed.
}"

# 2) Try the gridcell click (some builds auto-commit on this; many do NOT).
playwright-cli --raw eval "() => {
  const grid = Array.from(document.querySelectorAll('.mstrmojo-VIBox.targeted'))
    .find(b => b.offsetHeight > 0 && b.querySelector('[role=gridcell]'));
  const cell = Array.from(grid.querySelectorAll('[role=gridcell]'))
    .find(c => c.offsetHeight > 0 && /^\\\$|^[0-9]/.test(c.textContent.trim()));  // data cell, not header
  cell.click();
}"

# 3) Verify with getTargetKeys(). If empty, fall back to the API in Step 4.
playwright-cli --raw eval "() => {
  const fb = window.mstrmojo.all['<filterId>'];
  return { targetKeys: fb.getTargetKeys() };  // expect ['<vizKey>']
}"

# 4) FALLBACK — if Step 3 reports empty targetKeys, commit via the API directly:
playwright-cli --raw eval "() => {
  const fb = window.mstrmojo.all['<filterId>'];
  const grid = window.mstrmojo.all['<vizBoxId>'];           // VIBox of the target viz
  const vizKey = grid.k || grid.model?.k;                   // e.g. 'K52' for the main viz
  fb.setTargets([vizKey]);
  return { targetKeys: fb.getTargetKeys() };
}"
```

**Authoritative link verification (use this every time, before save):**

```javascript
// Re-find the FilterBox by attribute header (id is stable through Step 4 but may change after save).
const fb = Object.values(window.mstrmojo.all).find(
  w => w?.cssClass === 'mstrmojo-FilterBox' && w.domNode?.offsetHeight > 0 &&
       w.domNode.textContent.startsWith('<attribute name>'));
const linked = (fb.getTargetKeys() || []).length > 0;   // true === committed
// DO NOT use Select Target button visibility — it is hidden as soon as target mode begins,
// which happens BEFORE any commit. Never use targetDDICs either — that's runtime cell-data,
// not the configured target list.
```

> **Filter widget id may change after save.** Within the same editing session id is stable through linking; opening the saved dashboard rebuilds the widget tree with new ids. Always re-query by attribute name (header text) after a Save / Run cycle.

**Common failure modes:**

- **Trusting `Select Target` button visibility.** It hides on entering target mode, *not* on commit. Always check `getTargetKeys()`.
- **Clicking the viz heading (`Visualization 1` text) or the outer UnitContainer instead of a gridcell.** Some elements get `class="targeted no-menu"` purely as a hover-highlight in target mode — that visual state is NOT the same as "selected as target". Only a gridcell click *might* commit (build-dependent).
- **Gridcell click silently no-ops.** Observed on tec-l-1183620 26.06: clicking a `[role=gridcell]` (header or data) in target mode left `getTargetKeys()` empty. The Apply button inside `mstrmojo-TargetSelector` (mstr*) also did not commit. The reliable commit is `fb.setTargets([vizKey])`.
- **`setTargets([])` to clear is a no-op.** `setTargets` is implemented as `changeFilterTargets(this, oldKeys, newKeys, true, true)`; passing `[]` does NOT remove existing targets. Pass the new full list explicitly.
- **`setTargets([vizKey])` returning "Invalid state."** Documented historically when the editor toolbar is open mid-flow. On 26.06 the API call works in design mode after Save → re-open. If you hit "Invalid state.", close the viz editor and retry.

(Library uses a different protocol — see [`../library/search-box-selector.md`](../library/search-box-selector.md) § Click "Select Target". Do not transplant the Apply-button step into BI Web.)

### Repeating for N selectors

Each `insertFlt` click adds a new widget — the dropdown closes after each pick, so re-open it for the next one. The newest widget's `.dropMsg` is the only visible one, so the Step-3 query always returns the right drop zone.

### Drag-drop failure protocol

> See [`../_shared/drag-drop-failure.md`](../_shared/drag-drop-failure.md). Apply the same protocol on BI Web: pixel-coord mouse sequence first, then ask user.

### Selector creation is a 4-step recipe — none of them is optional

> See [`../_shared/selector-recipe.md`](../_shared/selector-recipe.md) for the cross-surface recipe and the verify-via-API rule. Step 4 (Link to viz) is the most-skipped step on BI Web — verify via `fb.getTargetKeys()`, not button visibility.

### Evidence

BCDA-9155 fixture creation, 2026-05-10 (tec-l-1183620). Confirmed:
- `.item.mb.insertFlt` opens a 3-item dropdown (Element/Value Filter, Attribute/Metric Selector, Panel Selector).
- Pixel-coord `mousemove → mousedown → nudge → via-point → drop → mouseup` reliably binds attributes; `playwright-cli drag` does not.
- Right-click attribute → "Add to Filter" produces the wrong widget family (filter shelf search box, not a canvas selector).
- Step 4 link flow on this build: `Select Target` click puts every VIBox into `class='targeted'` AND hides the Select Target button — but `fb.getTargetKeys()` stays empty until something explicitly commits. Clicks on `[role=gridcell]` (header or `$`-data) and on the `mstrmojo-TargetSelector` Apply button both no-op'd; `fb.setTargets([vizKey])` reliably committed (`getTargetKeys()` → `['K52']`) and survived Save → Reload.
- `targetDDICs` is NOT the target binding — it is runtime cell-data, always `[]` for non-rendered viz. Use `getTargetKeys()`.
- Save → re-open → `getTargetKeys()` returned `['K52']` confirming the API-set target persisted server-side.
- Filter widget id is stable through linking within one session but the widget tree is rebuilt after Save — re-query by attribute name (header text) after a Save / Run cycle.
