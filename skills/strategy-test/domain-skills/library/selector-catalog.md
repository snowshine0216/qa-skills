**Purpose:** Library 26.07 selector reference — the 5 Filter-submenu subtypes, per-subtype DOM classes, Style picker inventory, the canonical source-binding and target-binding flows, the vis-as-filter mechanism, and the product gaps confirmed in 26.07.
**Related:** [./dashboard-authoring.md](./dashboard-authoring.md), [./dashboard-authoring/groups.md](./dashboard-authoring/groups.md), [./dashboard-authoring/insert-toolbar.md](./dashboard-authoring/insert-toolbar.md), [./filter-panel.md](./filter-panel.md), [./search-box-selector.md](./search-box-selector.md), [../_shared/selector-recipe.md](../_shared/selector-recipe.md), [../_shared/drag-drop-failure.md](../_shared/drag-drop-failure.md)

> Library filter widgets are inserted from the same Insert-toolbar entry (`data-feature-id="authoring-toolbar-filter"`, idx ≈ 12) but produce **different DOM shapes** depending on subtype. Any inventory query that assumes `.mstrmojo-FilterBox` covers all selectors will undercount.

## Insert menu — 5 subtypes from the Filter submenu

Toolbar idx ≈ 12. First click opens a submenu; pick the option via `a.mstrmojo-ui-Menu-item` matched by `textContent.trim()`.

```bash
playwright-cli --raw eval '() => document.querySelector("[data-feature-id=\"authoring-toolbar-filter\"]").click()'
sleep 1
playwright-cli --raw eval '() => Array.from(document.querySelectorAll("a.mstrmojo-ui-Menu-item")).find(e => e.offsetHeight > 0 && e.textContent.trim() === "Element / Value Filter").click()'
```

Submenu order, exact label, and what gets inserted:

| Submenu label | Inserted DOM class | Select Target button class | Has source binding |
|---|---|---|---|
| `Element / Value Filter` | `.mstrmojo-FilterBox` | `.mstrmojo-Button.btn-select-targets` | YES — drag attribute (ic12) or metric (ic4) |
| `Attribute / Metric Selector` | TBD (future) | TBD | TBD |
| `Legend Selector` | `.mstrmojo-VIBox` (header text "Legend Selector 1") | `.mstrmojo-Button.global-legend-btn-select-targets` | NO — derived from targets |
| `Panel Selector` | TBD (future) | TBD | TBD |
| `Parameter Selector` | TBD (future) | TBD | TBD |

Compound inventory across selector types:

```bash
playwright-cli --raw eval '() => ({
  elementValueFilters: document.querySelectorAll(".mstrmojo-FilterBox").length,
  legendSelectors: Array.from(document.querySelectorAll(".mstrmojo-VIBox")).filter(v => v.querySelector(".global-legend-btn-select-targets")).length
})'
```

## Source binding — pixel-mouse drag is canonical

For Element/Value Filter, source-binding is **drag-drop only** — there is no kebab/right-click "Add Attribute" path. Drag the dataset row (`.mstrmojo-VIUnitList .item.unit`, matched by `textContent.trim() === "<AttrName>"`) onto the FilterBox.

**Attempt order — only path 3 works:**

1. `playwright-cli drag <sourceRef> <targetRef>` → mstrmojo rejects, "Drag objects here." text remains.
2. Dispatched `DragEvent("dragstart"/"dragenter"/"dragover"/"drop"/"dragend")` with a `DataTransfer()` → also rejected.
3. **Pixel-mouse path** — `mousemove src; mousedown; mousemove +50px (trigger dragstart); mousemove target; mouseup`. Real OS-level pointer events go through the mstrmojo handler correctly.

```bash
# Source binding via pixel-mouse drag (only path that works)
COORDS=$(playwright-cli --raw eval '() => {
  const src = Array.from(document.querySelectorAll(".mstrmojo-VIUnitList .item.unit")).find(e => e.offsetHeight > 0 && e.textContent.trim() === "Category");
  const fb = document.querySelector(".mstrmojo-FilterBox");
  const s = src.getBoundingClientRect(); const t = fb.getBoundingClientRect();
  return { cx: Math.round(s.x + s.width/2), cy: Math.round(s.y + s.height/2),
           fx: Math.round(t.x + t.width/2), fy: Math.round(t.y + t.height/2) };
}')
# Then: playwright-cli mousemove $cx $cy; mousedown; mousemove $((cx+50)) $cy; mousemove $fx $fy; mouseup
```

**Why pixel-mouse first:** `drag` and dispatched DragEvents BOTH fail before pixel-mouse succeeds (≈30s wasted per attempt). The same rule as [`../_shared/drag-drop-failure.md`](../_shared/drag-drop-failure.md), but in Library 26.07 the pixel-mouse path is the **first choice**, not a fallback.

**Verify bound:**

```bash
playwright-cli --raw eval '() => ({ bound: !document.querySelector(".mstrmojo-FilterBox")?.textContent?.includes("Drag objects here") })'
```

After bind, the FilterBox text changes from `Drag objects here.` to `<AttrName>Select Target(All)<element1>...TargetSource` and the Format-pane header changes to the attribute name.

## Style picker inventory (Element/Value Filter)

Open the Style dropdown via the Format-pane select once a filter is selected:

```bash
playwright-cli --raw eval '() => document.querySelector(".mstr-editor-select .ant-select-selector").click()'
playwright-cli --raw eval '() => Array.from(document.querySelectorAll(".ant-select-item-option")).filter(e => e.offsetHeight > 0).map(o => o.textContent.trim())'
```

**Attribute-bound (ic12) filters — exactly 8 styles, in dropdown order:**

1. Check Boxes
2. Slider
3. Search Box
4. **Link Bar** (default on attribute bind)
5. Button Bar
6. Radio Buttons
7. Drop-down
8. List Box

**Metric-bound (ic4) filters** auto-default to **Slider** on bind. Full Style list for metric filters not yet enumerated; minimal verified set is `Slider`.

## Target binding — the canonical 3-step flow

After source bind, the filter is unconfigured for targets — `Library does NOT auto-target on-page vizes` for Element/Value Filter in 26.07 (this **supersedes** the earlier "auto-default" rumor; verify via the has-targets indicator below).

```bash
# 1. Click the filter to select it, then click the real Select Target button.
#    Find the button by CLASS, not text — there are two "Select Target" surfaces on the widget
#    (see Gotcha below).
playwright-cli --raw eval '() => {
  const btn = document.querySelector(".mstrmojo-Button.btn-select-targets");
  const r = btn.getBoundingClientRect();
  return { x: Math.round(r.x + r.width/2), y: Math.round(r.y + r.height/2) };
}'
# Pixel-mouse click the returned coords (the framework's `.click()` on the Format-pane overlay
# does not actuate this button).

# 2. For each target viz, pixel-click on its canvas. Click toggles the viz to TARGET.
#    Clicks accumulate — Ctrl/Shift are NOT required for multi-target.
# (repeat per target)

# 3. Commit via Apply
playwright-cli --raw eval '() => Array.from(document.querySelectorAll("div.mstrmojo-Button")).find(b => b.offsetHeight > 0 && b.textContent.trim() === "Apply" && !b.className.includes("disabled")).click()'
```

### Gotcha: two "Select Target" surfaces with the same text

A naive `textContent.trim() === "Select Target"` matches a **wide invisible Format-pane overlay** (`.ctrlOverlay.or-h.ghost-short.ghost-hide-title.ghost-hide-desc.ghost-grey`) that only opens the filter's Format pane — clicking it does NOT enter Select Target mode. The real button is `.mstrmojo-Button.mstrmojo-WebButton.hot.btn-select-targets`. **Always select by class, not by text.**

### Has-targets indicator (persists across save + reload)

After `Apply` commits, the `.btn-select-targets` element is **removed from the DOM** — not just hidden. This is the canonical "filter has at least one explicit target" signal in view mode and edit mode:

```bash
playwright-cli --raw eval '() => ({
  filtersCount:     Array.from(document.querySelectorAll(".mstrmojo-FilterBox")).filter(v => v.offsetHeight > 0).length,
  filtersWithTargets:    Array.from(document.querySelectorAll(".mstrmojo-FilterBox")).filter(v => v.offsetHeight > 0 && !v.querySelector(".btn-select-targets")).length,
  filtersWithoutTargets: Array.from(document.querySelectorAll(".mstrmojo-FilterBox")).filter(v => v.offsetHeight > 0 &&  v.querySelector(".btn-select-targets")).length
})'
```

## Vis-as-filter — a regular viz acting as a filter source

A regular `.mstrmojo-VIBox` (Grid/Bar/Line/KPI/etc.) can be configured to filter other vizes via its **kebab path** (NOT the Filter submenu). This is the working alternative for any "viz acts as filter source" fixture and is **independent of the Legend Selector blocker** below.

```bash
# 1. Select the source viz
# 2. Open its kebab
playwright-cli --raw eval '() => document.getElementById("<S-id>").querySelector("[aria-label=\"Visualization Options\"]").click()'
sleep 1
# 3. Click the menuitem (sits between "Edit Filter..." and "Create Contextual Link")
playwright-cli --raw eval '() => Array.from(document.querySelectorAll(".mstrmojo-ui-Menu-item")).find(e => e.offsetHeight > 0 && e.textContent.trim() === "Select Target Visualizations").click()'
sleep 2
# 4. Pixel-click each target viz; class `targeted no-menu` appears on each; Apply un-disables.
# 5. Click Apply.
```

### DOM signal: `ut521` on the LAYERS row

After Apply persists (verified via save + reopen), the LAYERS-panel icon on the source-viz row changes from `mstr-antd-icon ut522` (regular) to `mstr-antd-icon ut521` (filter-source). Targets keep `ut522`. This is the only durable indicator for vis-as-filter sources — there is no equivalent of `.btn-select-targets` on a vis-as-filter source.

```bash
playwright-cli --raw eval '() => Array.from(document.querySelectorAll(".ant-tree .ant-tree-treenode-draggable")).filter(e => e.offsetHeight > 0).map(r => {
  const label = r.querySelector(".ant-tree-title")?.textContent?.trim();
  const iconCls = r.querySelector(".ant-tree-iconEle .mstr-antd-icon")?.className?.toString()?.trim() || "";
  return { label, isSource: iconCls.includes("ut521"), isRegular: iconCls.includes("ut522") };
})'
```

## Deletion — FilterBox needs the hover-button Context Menu

Unlike `.mstrmojo-VIBox` (which exposes a Delete menuitem under the Visualization-Options kebab and also responds to the Delete key), `FilterBox`:

- right-click context menu shows only `Format / Copy Formatting / Paste Formatting` — **no Delete**.
- Keyboard Delete (dispatched KeyboardEvent) does **not** remove the widget.
- The reliable Delete path is the **`[aria-label="Context Menu"]` hover-button**, which is a direct child of the FilterBox (NOT the inner workspace). It opens a different menu that contains `Delete` (with Bring to Front / Send to Back / etc.). `.click()` works on this button.

```bash
playwright-cli --raw eval '() => {
  const fb = document.querySelector(".mstrmojo-FilterBox");
  const btn = fb.querySelector(":scope > [aria-label=\"Context Menu\"]");
  btn.click();
}'
sleep 1
playwright-cli --raw eval '() => Array.from(document.querySelectorAll(".mstrmojo-ui-Menu-item")).find(e => e.offsetHeight > 0 && e.textContent.trim() === "Delete").click()'
```

Same hover-button Context Menu pattern is expected to work on Text widgets and any non-viz `UnitContainer-root` widget.

## Product gaps confirmed in Library 26.07

These are **product limits**, not tool problems — fixtures that require them must either re-scope or be filed as defects. Document them upfront for any "selector subtype coverage" plan.

- **Legend Selector target binding is gated.** Inserting a Legend Selector and entering Select-Target mode via `.global-legend-btn-select-targets` keeps `Apply` permanently `disabled` regardless of target gesture (pixel-click, LAYERS-row click, drag-metric-onto-body — all attempted, all refused). Target vizes get an `inactive no-menu` class during select-target mode but never gain a TARGET tag. Likely tied to a chart-subtype eligibility check; not yet fully diagnosed. Prefer **vis-as-filter via kebab** when functional binding is required.
- **No Date / Calendar style** in the Element/Value Filter Style dropdown for attribute-bound filters, even when the attribute is named `Year` / `Month`. The 8 listed styles above are exhaustive.
- **No Navigation Action selector widget** anywhere on the Insert toolbar or in the Filter submenu. The closest analog is the vis-as-filter mechanism above (requires a data-bound viz, not a standalone navigation button).
- **No Transaction selector widget** — not on the toolbar, not in the Filter submenu, not in the Visualization gallery. Transaction services were a BI Web Document-era feature; Library 26.07 Dashboard surface does not expose them.

**Why this matters:** any fixture spec'ing "N selector subtypes" or "7-subtype coverage" should be reframed as "up to 9 distinct Element/Value Filter Styles (8 attribute + 1 metric default Slider) + 4 future Filter-submenu subtypes" — not "N distinct widget types". The matrix differs from BI Web Documents, where date pickers and navigation actions exist.
