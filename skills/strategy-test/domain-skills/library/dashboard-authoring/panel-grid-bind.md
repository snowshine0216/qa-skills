**Purpose:** Library 26.07 — populate an inserted Panel Stack's `Visualization 1` Grid with an attribute **and** a metric so the panel displays real data instead of the empty placeholder. This is the default end-state for a usable panel stack.
**Related:** [./panel-stack.md](./panel-stack.md), [./default-grid.md](./default-grid.md), [./insert-toolbar.md](./insert-toolbar.md), [../dashboard-authoring.md](../dashboard-authoring.md), [./verification.md](./verification.md)

> An inserted Panel Stack seeds one empty `Visualization 1` Grid per panel ("Add 1 or more attributes and/or 1 or more metrics"). Don't leave it a shell — put an attribute + a metric in it.

## Recipe — add objects one at a time, re-selecting between each (VERIFIED)

Verified BCED-4819 round 4 (26.07, tec-l-1183620): three in-panel grids built and **persisted across Save + reload** — `Category × Revenue` (Electronics $1,035,021), `Region × Profit` (Northeast $44,164…), `Subcategory × Cost` (Books $487,632). Each object is added by **select grid → (re)activate DATASETS dock → double-click the dataset object**. Real OS-level double-click is the reliable path; framework `.click()`, HTML5 `drag`, and synthetic `DragEvent` all no-op on the dataset rows.

```bash
# 0. DATASETS must be the active left dock.
playwright-cli --raw eval '() => document.querySelector("[data-feature-id=\"authoring-toolbar-view-datasets-panel\"]").click()'
sleep 1

# 1. Enumerate in-panel grids and select ONE. Empty grid -> click its placeholder body;
#    already-populated grid -> click its TITLE BAR (a body click on a populated grid hits a cell).
#    In-panel == .mstrmojo-VIBox whose .closest(".mstrmojo-DocPanelStack") is non-null.
playwright-cli --raw eval '() => Array.from(document.querySelectorAll(".mstrmojo-VIBox")).filter(v=>v.offsetHeight>0 && v.closest(".mstrmojo-DocPanelStack")).map(v=>{const r=v.getBoundingClientRect(); const tb=(v.querySelector(".mstrmojo-VITitleBar")||v.querySelector(".title-text")).getBoundingClientRect(); return {id:v.id, empty:!!v.querySelector(".ghost-vis-desc")?.offsetHeight, bodyX:Math.round(r.x+r.width/2), bodyY:Math.round(r.y+r.height/2), titleX:Math.round(tb.x+tb.width/2), titleY:Math.round(tb.y+tb.height/2)};})'
playwright-cli mousemove <selX> <selY>; playwright-cli mousedown; playwright-cli mouseup
sleep 2

# 2. RE-ACTIVATE the DATASETS dock and WAIT. Selecting a grid swaps the left dock to EDITOR
#    *asynchronously*; the dataset rows are absent until it re-renders. The selection survives
#    the dock toggle, so re-clicking DATASETS keeps the grid selected.
playwright-cli --raw eval '() => document.querySelector("[data-feature-id=\"authoring-toolbar-view-datasets-panel\"]").click()'
sleep 2

# 3. Tag the dataset object and double-click it. Rows are .mstrmojo-VIUnitList .item.unit
#    (attribute=ic12, metric=ic4); match by textContent.trim(). dblclick the tag (NOT a :text-is selector).
playwright-cli --raw eval '() => { const e=Array.from(document.querySelectorAll(".mstrmojo-VIUnitList .item.unit")).find(x=>x.offsetHeight>0 && x.textContent.trim()==="Category"); e.setAttribute("data-qa-pick","1"); return Array.from(document.querySelectorAll(".mstrmojo-VIBox.selected")).map(v=>v.id); }'
playwright-cli dblclick '[data-qa-pick="1"]'
sleep 3

# 4. Repeat steps 1–3 for the METRIC. The grid now holds an attribute, so select it by its
#    TITLE BAR; re-activate DATASETS; tag + dblclick the metric (e.g. "Revenue").
```

## Verify the grid holds attribute + metric with data

```bash
playwright-cli --raw eval '() => Array.from(document.querySelectorAll(".mstrmojo-VIBox")).filter(v=>v.offsetHeight>0 && v.closest(".mstrmojo-DocPanelStack")).map(v=>{const gw=Object.values(window.mstrmojo.all).find(w=>w&&w.domNode===v); let n=0; try{n=gw.getObjectsInViz().length;}catch(e){} return { id:v.id, objectCount:n, dataCells:(v.innerText.match(/[0-9][0-9,.]{2,}/g)||[]).length };})'
# A full grid: objectCount=2 AND dataCells>0. getObjectsInViz().length is the source of truth
# (rendered text can lag or show a drop hint). The METRIC is what produces numeric dataCells —
# an attribute-only grid shows objectCount=1, dataCells=0.
```

## Gotchas

- **Re-activate DATASETS AND `sleep` after selecting the grid.** The select→EDITOR dock swap is async; querying `.mstrmojo-VIUnitList` in the same eval that toggled the dock finds nothing. This async swap is the #1 reason a naive "select → find metric row → dblclick" sequence silently adds nothing.
- **Select a POPULATED grid by its TITLE BAR**, not its body — a body click on a grid with cells selects a cell, not the viz.
- **DOM IDs rotate on reload** (e.g. `mstr936`→`mstr938`); always re-query `.mstrmojo-VIBox` — never cache the id. Empty-vs-bound query lives in [./default-grid.md](./default-grid.md).
- **`dblclick` with a `:text-is(...)` selector is NOT supported** by this playwright-cli build (errors "does not match any elements"). Tag the row with a temp attribute and dblclick that, or use coordinates.
- **Dataset rows sit at the left edge** (x≈155 on a 1280px window) — not where a Contents/TOC page list renders. Confirm `document.elementFromPoint(x,y).closest(".item.unit").textContent` before trusting a coordinate; stale post-reload coordinates that land in dead space between grids no-op silently.
- **Nested panel stacks overlap**; the same screen point can belong to two grids. Always confirm the selected id after the click.
