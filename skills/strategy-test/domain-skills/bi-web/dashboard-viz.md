**Purpose:** Add visualizations to a BI Web dashboard canvas (Viz Gallery flow) and bind data to the active viz. Canvas Insert toolbar mechanics, real-mouse coords for gallery picks, double-click binding, and the VIUnitList re-find rule.
**Related:** [./dashboard-authoring.md](./dashboard-authoring.md), [./dashboard-save.md](./dashboard-save.md), [./filter-panel.md](./filter-panel.md), [../_shared/visualization-catalog.md](../_shared/visualization-catalog.md), [../_shared/drag-drop-failure.md](../_shared/drag-drop-failure.md), [../../interaction-skills/mstrmojo-events.md](../../interaction-skills/mstrmojo-events.md)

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

> **Dataset item names use non-breaking space (`\xA0`), not regular space.** `e.textContent.trim() === 'Call Center'` returns `false` — normalize before comparing: `const norm = (s) => s.replace(/\xA0/g, ' ').trim()`. Also affects Save As `<select>` option breadcrumb text.

> **Re-find the VIUnitList widget between binds** — the dataset-panel `mstrmojo-VIUnitList` widget is destroyed and recreated after each successful `doubleClickItem`; reusing the stale id throws inside `submitUndoRedoUpdates → handleError`. Cross-surface rule: [`../_shared/visualization-catalog.md`](../_shared/visualization-catalog.md) § "Binding rule". Re-locate by `cssClass.includes('VIUnitList')` + item-name check between binds:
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

## Capture anything new

Append to `../../drafts/inbox.md` if task IDs, network parameters, or new UI selectors are discovered.
