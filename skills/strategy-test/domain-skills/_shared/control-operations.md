**Purpose:** Operate on existing canvas controls (selectors, viz frames) on a running dashboard — Delete, Sort, Include/Exclude, Change Visualization, Format. Cross-surface concept; the mechanic differs per surface.
**Related:** [./README.md](./README.md), [../bi-web/personal-views.md](../bi-web/personal-views.md), [../bi-web/dashboard-authoring.md](../bi-web/dashboard-authoring.md), [../bi-web/filter-panel.md](../bi-web/filter-panel.md), [./selector-recipe.md](./selector-recipe.md), [../../interaction-skills/mstrmojo-events.md](../../interaction-skills/mstrmojo-events.md)
## Programmatic `widget.doItemSelect(item, { hWin: window, e: { metaKey: true, ctrlKey: true } })` is sufficient to flip Undo from disabled to enabled on both Library (mstr-nav-icon) and BI Web (.item.btn) toolbars — even though this code path is documented as NOT capturing into a saved PV. The undo-stack registration is independent of PV-capture registration.

```text
const w = mstrmojo.all['<linkListId>'];
const item = w.items[<idx>];
w.doItemSelect(item, { hWin: window, e: { metaKey: true, ctrlKey: true, shiftKey: false } });
// → toolbar Undo enables on both Library and BI Web; Redo stays disabled until Undo is clicked
```

Why: Two distinct event buses: (a) undo-stack tracker that fires on any model mutation — enables the toolbar Undo button; (b) PV-capture tracker that only fires for actions routed through the framework's own widget command path (kebab-menu fn(), captureDomEvent on Insert/File/Format, etc.). doItemSelect with metaKey hits (a) but bypasses (b). Useful for fast toolbar-gating tests that don't need the manipulation to persist as a real PV change.
Evidence: scenario-62 <run-id>: manipulated selector via LinkList.doItemSelect on both Library (mstr136) and BI Web (mstr207) PVs, both surfaces flipped Undo from disabled to enabled and kept Redo disabled
## The shared concept

Every selector and viz on the canvas has the same top-right 3-dot **kebab menu**: Delete, Sort, Include/Exclude, Format, Change Visualization, etc. Visually the menu is identical between BI Web and Library, but the **container is hidden until a real cursor hovers** over the parent — Playwright `mousemove` at coordinates does not flip it visible.

So in both surfaces, the reliable automation path skips the hover entirely and invokes the menu's handler directly. The recipe is the same shape on both surfaces; only the framework call differs.

```
1. Find the target control (selector / viz) — by stable trait (title), not by id.
2. Resolve the menu items array on that control's framework widget.
3. Find the item by name ("Delete", "Sort Ascending", "Change Visualization...").
4. Invoke its handler closure (synchronous; same code as a real menu click).
5. Re-find the next target by trait — sibling ids shift after each operation.
```

Manipulations invoked this way travel through the framework's update bus, so they are captured by Personal Views (see [bi-web/personal-views.md](../bi-web/personal-views.md) for the capture contract).

## BI Web (mstrmojo) — verified

UnitContainer-derived widgets (`FilterBox`, `VIBox`) expose `widget.menuBtnInfo.menuCfg.menus` — the same items the kebab would show, each with an `fn` closure.

### Discover the menu

```javascript
const w = window.mstrmojo.all["<widgetId>"];
w.menuBtnInfo.menuCfg.menus.map(m => m.n || "(sep)");
// → ["Sort Ascending", "Include", "Exclude", ..., "Delete", "Advanced Options"]
```

Each entry is `{ n, ttp, cls, fn, ctxt, msg, featureTagId, pop?, scope? }`. `pop: true` means submenu (extra resolution step); flat `fn` closures run directly.

### Delete a selector (FilterBox)

```javascript
function deleteFilterBox(title) {
  const fbs = Array.from(document.querySelectorAll(".mstrmojo-FilterBox"))
    .filter(e => e.offsetHeight > 0);
  const target = fbs.find(e => (window.mstrmojo.all[e.id] || {}).title === title);
  if (!target) throw new Error(`no FilterBox titled ${title}`);
  window.mstrmojo.all[target.id]
    .menuBtnInfo.menuCfg.menus
    .find(m => m.n === "Delete").fn();
}
deleteFilterBox("Year");
```

### Delete a visualization (VIBox)

```javascript
function deleteViz(title) {
  const target = Array.from(document.querySelectorAll(".mstrmojo-VIBox"))
    .filter(e => e.offsetHeight > 0)
    .find(e => (window.mstrmojo.all[e.id] || {}).title === title);
  if (!target) throw new Error(`no viz titled ${title}`);
  window.mstrmojo.all[target.id]
    .menuBtnInfo.menuCfg.menus
    .find(m => m.n === "Delete").fn();
}
deleteViz("Visualization 3");
```

### Change visualization type

`Change Visualization...` opens the same Viz Gallery popup used for Insert Viz. The gallery's category tabs and tiles have **no `mstrXXX` widget ids**, so menu-handler invocation gets you the popup open but the tile click must be a real mouse click.

```javascript
// 1. Select the target viz first — the gallery picks up the current selection.
const v = document.getElementById("<vizId>");
const w = window.mstrmojo.all[v.id];
const r = v.getBoundingClientRect();
w.captureDomEvent("click", v, { type: "click", target: v, button: 0, clientX: r.left+50, clientY: r.top+30 });

// 2. Open the gallery via the kebab handler.
w.menuBtnInfo.menuCfg.menus.find(m => /Change Visualization/i.test(m.n)).fn();
```

Then real-mouse the category, real-mouse the tile (find rect first with `eval`, click center via `mousemove + mousedown + mouseup`):

```bash
playwright-cli mousemove <cat_cx> <cat_cy> && playwright-cli mousedown && playwright-cli mouseup
playwright-cli mousemove <tile_cx> <tile_cy> && playwright-cli mousedown && playwright-cli mouseup
```

Gallery closes and the viz re-renders with the new type. Captured by Personal Views.

### BI Web gotchas

- **Re-find between operations.** After `fn()`, the surviving widgets re-render and their `mstrXXX` ids change. Re-find by stable trait (`widget.title`) before each next call; reusing a stale reference throws `Invalid state.`. Add ~1s between operations to let the re-render settle.
- **Gallery tiles need real mouse, not captureDomEvent.** The gallery uses an alternate component tree without `mstrmojo.all` registrations, so `captureDomEvent` has nothing to dispatch through.

### BI Web kebab inventory (per-control reference)

| `m.n` | Where it appears | Effect |
|------|------|------|
| `Delete` | FilterBox, VIBox | Removes the control (captured by PV) |
| `Sort Ascending` / `Sort Descending` | VIBox grid | Sort by selected column (captured) |
| `Include` / `Exclude` | FilterBox | Toggle filter mode (captured) |
| `Change Visualization...` | VIBox | Opens Viz Gallery (see § Change visualization type) |
| `Format` | FilterBox, VIBox | Opens Format editor |
| `Edit Targets...` | FilterBox | Opens Selector Target dialog |
| `Show Title Bar` / `Hide Context Menu` | FilterBox, VIBox | Toggle visibility flags |
| `Advanced Options` | FilterBox, VIBox | Opens Advanced Options dialog |

### Verification snippet

```javascript
// Snapshot canvas controls before/after an operation.
() => Array.from(document.querySelectorAll(".mstrmojo-FilterBox, .mstrmojo-VIBox"))
  .filter(e => e.offsetHeight > 0)
  .map(e => ({ id: e.id, title: (window.mstrmojo.all[e.id] || {}).title }))
```

## Library (React) — not yet verified

Library's modern editor uses React, not mstrmojo. The kebab on each control looks identical to BI Web, but the implementation differs — there is no `mstrmojo.all[id].menuBtnInfo` to invoke. Conceptually the same operations are available (Delete, Sort, Change Visualization, Format), and the discoverable path is the same: the kebab is hidden until hover → automation needs a bypass.

Until a Library scenario forces it, this section is a placeholder. When the time comes, capture into `drafts/inbox.md` with `proposed_destination: domain-skills/_shared/control-operations.md` and document:

- Selector for the kebab button on selectors and vizes in Library
- Mechanic for opening the kebab menu without a real cursor hover (likely a programmatic `mousedown` + `mouseup` at a known anchor, or finding the React handler attached to the button)
- Whether menu-item clicks need to be DOM-level or go through Library's command bus
- Whether Library Personal Views (when supported) capture the same way as BI Web's

Cross-reference: [../library/dashboard-authoring/README.md](../library/dashboard-authoring/README.md) for Library dashboard authoring; [../library/filter-panel.md](../library/filter-panel.md) for filter-panel insertion.
