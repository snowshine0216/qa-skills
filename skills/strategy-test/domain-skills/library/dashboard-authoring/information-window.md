**Purpose:** Library 26.07 Information Window + Selector Window — the dedicated toolbar entry point, the two kinds, their inserted DOM containers, and the MenuButton-not-Menu-item gotcha.
**Related:** [./README.md](./README.md), [../dashboard-authoring.md](../dashboard-authoring.md), [./insert-toolbar.md](./insert-toolbar.md), [./panel-stack.md](./panel-stack.md), [../selector-catalog.md](../selector-catalog.md), [./verification.md](./verification.md)

> Verified in the BCED-4819 recipe-discovery run (tec-l-1183620, Library 26.07): insert + DOM class confirmed. The row-click trigger binding (source grid → window opens) still needs a data-bound end-to-end replay.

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

## Trigger / content binding — STILL NOT recipe-verified (2 rounds)

> **Round-2 (BCED-4819 bind-with-data) could not get a clean insert.** The `authoring-toolbar-info-window` dropdown is **toggle-flaky under automation**: repeated open-clicks desync (one opens, the next closes) and the `.mstrmojo-ui-MenuButton` options intermittently fail to render within 2–3 s. When confirmed open, the option must be actuated by a **PIXEL click** — MenuButton `.click()` does NOT actuate. Budget a reliable open gesture (poll until 2 MenuButtons are visible; consider **hover-first** on the toolbar button, as the panel-stack addBtn needs). The **row-click trigger binding remains UNVERIFIED**.

The mechanism that wires a **source grid row-click → window opens** (and, for Selector Window, a selector → window content) was not replayed end-to-end with live data in either run. When authoring a functional fixture:

1. Place a data-bound source grid on the page first.
2. Insert the window kind.
3. Look for the window's "Show on" / trigger config (expected on the window's Format pane or via its kebab) and bind it to the source grid's row interaction.
4. Verify by clicking a source row and confirming the window opens with that row's context.

Capture the exact trigger-binding gesture here once verified (append via `drafts/inbox.md` → consolidate).
