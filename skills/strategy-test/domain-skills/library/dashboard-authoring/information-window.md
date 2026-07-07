**Purpose:** Library 26.07 Information Window + Selector Window — the dedicated toolbar entry point, the two kinds, their inserted DOM containers, the `.mtxt`-not-MenuButton dropdown gotcha, the panel-stack insert-order constraint, and in-window vs page-grid disambiguation.
**Related:** [./README.md](./README.md), [./lifecycle.md](./lifecycle.md), [./insert-toolbar.md](./insert-toolbar.md), [./panel-stack.md](./panel-stack.md), [./panel-grid-bind.md](./panel-grid-bind.md), [../selector-catalog.md](../selector-catalog.md), [./verification.md](./verification.md)

> Verified in the BCED-4819 recipe-discovery run (tec-l-1183620, Library 26.07): insert + DOM class confirmed. **Row-click trigger binding now VERIFIED end-to-end** (see § "Trigger binding") — including in-window content authoring (grid bind + a targeted Element/Value Filter) and a context-scoped View-mode replay.

## Entry point — dedicated toolbar button, NOT a submenu of filter/panel-stack

Information windows have their own top-level toolbar button `authoring-toolbar-info-window` (idx ≈ 16). Clicking it opens a dropdown with **two** kinds. The dropdown options render as **`.mtxt` divs** — **NOT** `.mstrmojo-ui-MenuButton` and **NOT** `.mstrmojo-ui-Menu-item`. Querying either MenuButton or Menu-item here returns an empty list, leading to a false "menu didn't open" conclusion. Pick by `.mtxt` exact text and **pixel-click** (not framework `.click()`).

```bash
playwright-cli --raw eval '() => document.querySelector("[data-feature-id=\"authoring-toolbar-info-window\"]").click()'
sleep 1
# Options are .mtxt divs, not MenuButton/Menu-item:
playwright-cli --raw eval '() => Array.from(document.querySelectorAll(".mtxt")).filter(e=>e.offsetHeight>0 && /^(Information Window|Selector Window)$/.test(e.textContent.trim())).map(e=>e.textContent.trim())'
# -> ["Information Window", "Selector Window"]
# Get the option's center and pixel-click it via the mousemove/mousedown/mouseup sequence
# (raw `click <x> <y>` is invalid and crashes the CLI — see ../../../interaction-skills/waits.md):
playwright-cli --raw eval '() => { const e=Array.from(document.querySelectorAll(".mtxt")).find(x=>x.offsetHeight>0&&x.textContent.trim()==="Information Window"); const r=e.getBoundingClientRect(); return Math.round(r.x+r.width/2)+","+Math.round(r.y+r.height/2); }'
# playwright-cli mousemove <x> <y>; playwright-cli mousedown; playwright-cli mouseup; sleep 2
```

## The two kinds

| Dropdown label | What it is | Inserted shape |
|---|---|---|
| `Information Window` | Popup/overlay shown on a source-viz row interaction (e.g. row-click), displaying the clicked row's context | PanelStackBox-derived overlay container; seeds a Grid placeholder (`.mstrmojo-VIBox` +1) |
| `Selector Window` | An information window whose content is driven by a selector — the popup acts as a selector target | same PanelStackBox-derived overlay; seeds a Grid placeholder |

Both are implemented on the panel-stack overlay machinery (consistent with the older "a panel acts as an information window" pattern). After insert, a new top-level `.mstrmojo-UnitContainer-root` appears and `.mstrmojo-VIBox` count increments by one for the seeded grid.

```bash
# Verify insert
playwright-cli --raw eval '() => "VIBox="+document.querySelectorAll(".mstrmojo-VIBox").length+" roots="+document.querySelectorAll(".mstrmojo-UnitContainer-root").length'
```

## Insert-order constraint — cannot insert into a panel-stack context

Info windows are **page-level overlay roots** and need a page-level insert context (a non-panel page grid selected, or empty page canvas). They **CANNOT** be inserted while a panel-stack widget is the active context: the `authoring-toolbar-info-window` button gets class `... insertInfoWindow mb disabled` and its `textContent` becomes the tooltip *"Information windows cannot be added to a panel stack."* `Escape` does **NOT** demote a panel-stack selection back to page level when the stack fills the page.

**Forced build order** for a page that needs BOTH a panel placement and an info window:
1. Insert the **Information Window FIRST**, while the default page grid still provides page-level context.
2. Add the **panel stack** and bind its grid.
3. Delete the temp page grid.
4. Wire the trigger.

```bash
# Probe the button state before clicking — disabled+tooltip means wrong context:
playwright-cli --raw eval '() => { const b=document.querySelector("[data-feature-id=\"authoring-toolbar-info-window\"]"); return {cls:b.className, disabled:/disabled/.test(b.className), txt:b.textContent.trim()}; }'
```

## Is this widget inside the info window? — shared DocPanelStack, not `.contains()`

Every inserted Library widget is its own top-level `.mstrmojo-UnitContainer-root`, so `infoWindowRoot.contains(filterBox)` returns **FALSE even when the widget IS inside the window**. The reliable test is that the in-window selector and the in-window grid share the **same** `.closest('.mstrmojo-DocPanelStack')` element (info windows are panel-stack-derived). Confirmed by the LAYERS tree `Information Window 1 > Panel 1 > {Filter 1, Visualization 1}`.

In edit mode the in-window content renders **only when the window node/grid is active** — otherwise it is `offsetHeight:0` and absent from the collapsed layers tree. **Activate** by clicking the `Information Window 1` layer row, then read `getObjectsInViz()` / money cells.

> **To make a specific in-window FilterBox interactive** (for Duplicate / target check / format), the bare `Information Window 1` row-click is not enough: expand `INFORMATION WINDOWS ▸ Information Window 1 ▸ Panel 1` in the LAYERS tree (framework `.click()` on the `.ant-tree-switcher`) and **pixel-click the in-window widget's own leaf row** (e.g. the `Category` FilterBox row). Only that leaf-row click flips exactly one `.mstrmojo-FilterBox` to `offsetHeight>0`. Double-clicking the IW layer row, single-clicking the IW1/Panel rows, and right-clicking do NOT render the window. **All of a document's info-window FilterBoxes share one `kW…` layout key** (NOT the page layout key), so they are unmappable to a page by DOM ancestry — identify the current page's in-window selector by **activation**, not by ancestry.

```bash
playwright-cli --raw eval '() => { const fb=Array.from(document.querySelectorAll(".mstrmojo-FilterBox")).filter(v=>v.offsetHeight>0).pop(); const grid=document.querySelector("[data-qa=iwgrid]"); return {samePanelStack: fb.closest(".mstrmojo-DocPanelStack")===grid.closest(".mstrmojo-DocPanelStack")}; }'
```

## In-window grid vs page panel-stack grid — disambiguation

When a page holds BOTH an Information Window and a page-level Panel Stack, **both** grids are `.closest('.mstrmojo-DocPanelStack')`-truthy. To target the **page** panel-stack grid (not the in-window grid): tag the info-window panel stack, then pick the `.mstrmojo-VIBox` that is in a DocPanelStack **AND** is not the in-window grid **AND** `!closest('[data-qa=iwpanel]')`.

Post-reload (data-qa tags may be gone), re-identify by **data content**, e.g. for a Library 26.07 build the in-window grid (Category × Revenue) shows `Electronics $1,035,021`, while the page panel grid (Region × Revenue) shows `Northeast $662,777`.

## Trigger binding — VERIFIED (BCED-4819, Library 26.07)

> The trigger lives on the **SOURCE viz's kebab**, NOT on the info window's own Format pane or kebab. It is a **per-source** binding: each source viz independently points at `No Target` (default) or one named window. The `Select Information Window` entry is available on a **Panel-Stack grid's** kebab too (not only page-level canvas grids) — so the trigger source can live inside a panel stack. Build the window's content first, then wire the trigger, save in place, and replay in View mode.

**Full end-to-end recipe** (a data-bound source grid is already on the page):

1. **Insert the window** (§ Entry point) — seeds `Information Window 1 → Panel 1 → Visualization 1` (visible in the LAYERS dock under `INFORMATION WINDOWS`; the source grid sits under `CANVAS`).
2. **Fill the in-window grid.** The info-window grid's `.closest(".mstrmojo-DocPanelStack")` is non-null, so the standard [panel-grid-bind](./panel-grid-bind.md) flow applies verbatim. **Gotcha:** re-activate the DATASETS dock by **pixel-clicking the dock icon `authoring-toolbar-view-datasets-panel` (x≈24, y≈152)** — the framework `.click()` toggle is unreliable while editing a window, and after selecting a grid the dock can silently flip back to CONTENTS, so re-confirm dataset rows (not page/TOC names) before each `dblclick`.
3. **(optional) Add a selector into the window.** Apply the [selection-context rule](./insert-toolbar.md#selection-context-insert-rule): **force-select the in-window grid first**, then Filter submenu → `Element / Value Filter`. Confirm the new `.mstrmojo-FilterBox` is inside the window via the **shared-DocPanelStack** test (§ "Is this widget inside the info window?") — **not** `.contains()`. Source-bind by pixel-drag of a dataset attribute onto it, then the canonical 3-step `.btn-select-targets` → pixel-click the in-window grid → `Apply` ([selector-catalog](../selector-catalog.md#target-binding--the-canonical-3-step-flow)).
4. **Wire the trigger on the source viz.** Select the source grid (e.g. click its `CANVAS > Visualization 1` row in the LAYERS dock), open its kebab, then pick `Select Information Window`:

```bash
# Open the source viz kebab (framework .click() opens the kebab fine)
playwright-cli --raw eval '() => document.getElementById("<SOURCE-VIBox-id>").querySelector("[aria-label=\"Visualization Options\"]").click()'
sleep 1
# "Select Information Window" sits between "Select Target Visualizations" and "Create Contextual Link"
# and carries a ► submenu. Get its coords and HOVER by pixel (the framework .click() does NOT open the submenu):
playwright-cli --raw eval '() => { const e=Array.from(document.querySelectorAll(".mstrmojo-ui-Menu-item")).find(x=>x.offsetHeight>0&&x.textContent.trim()==="Select Information Window"); const r=e.getBoundingClientRect(); return Math.round(r.x+r.width/2)+","+Math.round(r.y+r.height/2); }'
# playwright-cli mousemove <x> <y>; sleep 2
# Submenu options are .mtxt divs (NOT MenuButton/Menu-item): "No Target" (✓ default) + each window name.
playwright-cli --raw eval '() => Array.from(document.querySelectorAll(".mtxt")).filter(e=>e.offsetHeight>0).map(e=>e.textContent.trim())'
# -> ["No Target", "Information Window 1", …]
# Pixel-click the window name. Persisted-state marker: the chosen row's .item.checkMark class flips to include
# "on" (and moves off "No Target"). Re-open the submenu to confirm; survives Save + reload:
playwright-cli --raw eval '() => Array.from(document.querySelectorAll(".item.checkMark")).map(e=>({txt:e.textContent.trim(), on:/\bon\b/.test(e.className)}))'
```

5. **Save in place** (`authoring-toolbar-save` — no Save As dialog for an existing dashboard) and **replay in View mode**: `goto` the page URL **without** `/edit?continue`. Clicking a source-grid **attribute cell** opens the window **scoped to that row's context**; clicking empty canvas dismisses it.

**Context-scoping confirmed:** with the in-window grid bound to `Category × Revenue` and a `Category` Element/Value Filter targeting it, clicking `Region = Northeast` showed Revenue `$662,777` and `Region = Web` showed `$372,244` — the window re-queries per clicked row, it is not a static popup.

> **Selector Window** (the second dropdown kind) uses the same insert + content machinery; its trigger is expected to be the same `Select Information Window` kebab entry on the driving selector/viz — not yet replayed separately.

## Operating on an in-window selector — Duplicate / Copy to / Format (BCED-4819, 26.07)

An Element/Value FilterBox **inside** an Information Window **does** expose the full operate-on-control set on its `[aria-label="Context Menu"]` hover-button (`Duplicate`, `Copy to`, `Format`, `Copy/Paste Formatting`, `Delete`, plus selector-config items). This **contrasts** with an AM Selector inside a *Selector Panel* (which has **no** Copy to / Move to — see [../selector-catalog.md](../selector-catalog.md) § "Product gaps") — the relocation affordance is **subtype- and container-dependent**, so verify per case rather than assuming "selectors in panels lack Copy to".

- **Format an in-window selector via its Context Menu `Format` item.** A canvas-click and a LAYERS-tree single-click both resolve to the **containing Panel** (Format pane shows Panel/Layout mode), not the selector. Only the widget's own Context Menu `Format` opens the selector's format pane (3 segment sub-tabs: `Selector Options` / `Text and Form` / `Title and Container`).
- **`Copy to` for an in-window selector lists the window's OTHER panels (`Panel 2`, …) + `New Panel`** — **NOT** dashboard pages/chapters (container scope governs Copy-to destinations). A scenario expecting `This Page / New Page` for an in-window selector won't find them — by design.
- **`Copy to ▸ New Panel`** creates a sibling panel in the info-window DocPanelStack with the copied selector **plus a fresh empty auto-seeded grid**, and auto-switches the view to it. The copy is **born un-targeted** (target cleared even though a grid is co-copied — the grid is structural-only); the original on Panel 1 keeps its target. Re-activate Panel 1 via its LAYERS row to inspect the original.
- **Duplicate** adds a second selector to the **same** in-window panel (shared DocPanelStack) at an offset, born un-targeted; original target preserved.
- **Per-control formatting (weight / text colour / fill) is preserved** by both Duplicate and Copy To (fill on the FilterBox root; text colour/weight on the inner `.mstrmojo-DocSelector`).
- **Gesture gotcha:** the `Copy to ▸ New Panel` submenu item ignores pixel clicks — dispatch `mouseenter/mouseover` on the `Copy to` `.item.pop` to expand, then call **framework `.click()`** on the `New Panel` item. Same for `Duplicate` (pixel click leaves the menu open). See [../../../interaction-skills/waits.md](../../../interaction-skills/waits.md) for the editor-pacing rule.
