**Purpose:** Library 26.07 Information Window + Selector Window — the dedicated toolbar entry point, the two kinds, their inserted DOM containers, and the MenuButton-not-Menu-item gotcha.
**Related:** [./README.md](./README.md), [../dashboard-authoring.md](../dashboard-authoring.md), [./insert-toolbar.md](./insert-toolbar.md), [./panel-stack.md](./panel-stack.md), [./panel-grid-bind.md](./panel-grid-bind.md), [../selector-catalog.md](../selector-catalog.md), [./verification.md](./verification.md)

> Verified in the BCED-4819 recipe-discovery run (tec-l-1183620, Library 26.07): insert + DOM class confirmed. **Row-click trigger binding now VERIFIED end-to-end** (see § "Trigger binding") — including in-window content authoring (grid bind + a targeted Element/Value Filter) and a context-scoped View-mode replay.

## Entry point — dedicated toolbar button, NOT a submenu of filter/panel-stack

Information windows have their own top-level toolbar button `authoring-toolbar-info-window` (idx ≈ 16). Clicking it opens a dropdown with **two** kinds. The dropdown options render as `.mstrmojo-ui-MenuButton` — **NOT** the usual `.mstrmojo-ui-Menu-item`. An agent querying `.mstrmojo-ui-Menu-item` here gets an empty list and wrongly concludes the menu didn't open.

```bash
playwright-cli --raw eval '() => document.querySelector("[data-feature-id=\"authoring-toolbar-info-window\"]").click()'
sleep 1
# Options are MenuButton, not Menu-item:
playwright-cli --raw eval '() => Array.from(document.querySelectorAll(".mstrmojo-ui-MenuButton")).filter(e=>e.offsetHeight>0).map(e=>e.textContent.trim()).join(" | ")'
# -> Information Window | Selector Window
playwright-cli --raw eval '() => Array.from(document.querySelectorAll(".mstrmojo-ui-MenuButton")).find(e=>e.offsetHeight>0 && e.textContent.trim()==="Information Window").click()'
sleep 2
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

## Trigger binding — VERIFIED (BCED-4819, Library 26.07)

> The trigger lives on the **SOURCE viz's kebab**, NOT on the info window's own Format pane or kebab. It is a **per-source** binding: each source viz independently points at `No Target` (default) or one named window. Build the window's content first, then wire the trigger, save in place, and replay in View mode.

**Full end-to-end recipe** (a data-bound source grid is already on the page):

1. **Insert the window** (§ Entry point) — seeds `Information Window 1 → Panel 1 → Visualization 1` (visible in the LAYERS dock under `INFORMATION WINDOWS`; the source grid sits under `CANVAS`).
2. **Fill the in-window grid.** The info-window grid's `.closest(".mstrmojo-DocPanelStack")` is non-null, so the standard [panel-grid-bind](./panel-grid-bind.md) flow applies verbatim. **Gotcha:** re-activate the DATASETS dock by **pixel-clicking the dock icon `authoring-toolbar-view-datasets-panel` (x≈24, y≈152)** — the framework `.click()` toggle is unreliable while editing a window, and after selecting a grid the dock can silently flip back to CONTENTS, so re-confirm dataset rows (not page/TOC names) before each `dblclick`.
3. **(optional) Add a selector into the window.** Apply the [selection-context rule](./insert-toolbar.md#selection-context-insert-rule): **force-select the in-window grid first**, then Filter submenu → `Element / Value Filter`. The new `.mstrmojo-FilterBox` lands inside the window (`.closest(".mstrmojo-DocPanelStack")` truthy). Source-bind by pixel-drag of a dataset attribute onto it, then the canonical 3-step `.btn-select-targets` → pixel-click the in-window grid → `Apply` ([selector-catalog](../selector-catalog.md#target-binding--the-canonical-3-step-flow)).
4. **Wire the trigger on the source viz.** Select the source grid (e.g. click its `CANVAS > Visualization 1` row in the LAYERS dock), open its kebab, then pick `Select Information Window`:

```bash
# Open the source viz kebab (framework .click() opens the kebab fine)
playwright-cli --raw eval '() => document.getElementById("<SOURCE-VIBox-id>").querySelector("[aria-label=\"Visualization Options\"]").click()'
sleep 1
# "Select Information Window" sits between "Select Target Visualizations" and "Create Contextual Link"
# and carries a ► submenu. Get its coords and HOVER by pixel (the framework .click() does NOT open the submenu):
playwright-cli --raw eval '() => { const e=Array.from(document.querySelectorAll(".mstrmojo-ui-Menu-item")).find(x=>x.offsetHeight>0&&x.textContent.trim()==="Select Information Window"); const r=e.getBoundingClientRect(); return Math.round(r.x+r.width/2)+","+Math.round(r.y+r.height/2); }'
# playwright-cli mousemove <x> <y>; sleep 2   # submenu opens: "No Target" (✓ default) + "Information Window 1" …
# Pixel-click the window name; the chosen item's class flips to include "on" (checkMark moves off "No Target").
```

5. **Save in place** (`authoring-toolbar-save` — no Save As dialog for an existing dashboard) and **replay in View mode**: `goto` the page URL **without** `/edit?continue`. Clicking a source-grid **attribute cell** opens the window **scoped to that row's context**; clicking empty canvas dismisses it.

**Context-scoping confirmed:** with the in-window grid bound to `Category × Revenue` and a `Category` Element/Value Filter targeting it, clicking `Region = Northeast` showed Revenue `$662,777` and `Region = Web` showed `$372,244` — the window re-queries per clicked row, it is not a static popup.

> **Selector Window** (the second dropdown kind) uses the same insert + content machinery; its trigger is expected to be the same `Select Information Window` kebab entry on the driving selector/viz — not yet replayed separately.
