**Purpose:** Library 26.07 Panel Stack — add and switch child panels, the per-panel layout-mode toggle that gates grouping inside a panel, DOM hierarchy used by selection/group, and the view-mode tab-hidden-content gotcha.
**Related:** [./README.md](./README.md), [../dashboard-authoring.md](../dashboard-authoring.md), [./insert-toolbar.md](./insert-toolbar.md), [./layout-modes.md](./layout-modes.md), [./groups.md](./groups.md), [./verification.md](./verification.md)

## Insert + initial state

Insert via toolbar `authoring-toolbar-panel-stack` (idx ≈ 17) → submenu. The submenu has **three** kinds (all verified insertable in 26.07, BCED-4819 discovery); **deselect any current widget** (click an empty page corner) before inserting so the new container lands at page level:

| Submenu label | Inserted DOM class | Initial contents |
|---|---|---|
| `Panel Stack` | `.mstrmojo-PanelStackBox.top-panel-selector` | one **Panel 1** + empty **Visualization 1** Grid; tab strip + add-btn |
| `Selector Panel` | `.mstrmojo-PanelStackBox.mstrmojo-SelectorPanel.hidden-panel-selector` | built-in **Apply Button** + **Cancel Button** (`.mstrmojo-VITextBox.mstrmojo-ButtonBox`) + Grid; LAYERS shows `Selector Panel 1 ▸ Apply Button / Cancel Button / Visualization 1` |
| `Form Panel` | `.mstrmojo-PanelStackBox` variant with Apply/Cancel button boxes | form input layout |

```bash
playwright-cli --raw eval '() => document.querySelector("[data-feature-id=\"authoring-toolbar-panel-stack\"]").click()'
sleep 1
playwright-cli --raw eval '() => Array.from(document.querySelectorAll(".mstrmojo-ui-Menu-item")).find(e=>e.offsetHeight>0 && e.textContent.trim()==="Selector Panel").click()'
sleep 2
playwright-cli --raw eval '() => Array.from(document.querySelectorAll(".mstrmojo-PanelStackBox")).map(b=>b.className).join(" | ")'
```

The plain **Panel Stack** ships with one auto-created **Panel 1** containing an empty **Visualization 1** Grid placeholder. This counts as "panel stack with at least one child panel containing content" for AC11-style requirements. The **Selector Panel** is a panel stack whose switching is driven by a built-in selector (its Apply/Cancel buttons are the commit controls) — the "panel stack with a default selector" shape. **Form Panel** is specialized for form/input layout.

> **Verified:** insert + DOM class for all three (BCED-4819 discovery, 26.07). Form Panel's exact container variant needs one more clean confirming insert — its `.mstrmojo-PanelStackBox` count did not increment cleanly when inserted immediately after a Selector Panel (likely a selection-context confound; deselect first and re-check).

## Add and switch panels — pixel-mouse required

The tab strip is `.mstrmojo-VITabStrip-btnBar`. The `+ Panel` affordance is `.mstrmojo-VITabStrip-addBtn` (label text `Panel`, icon `.mstrmojo-VITabStrip-addBtn-Img`).

Direct `.click()` on the addBtn is **silently ignored** — the handler is bound through the mstrmojo framework and needs real OS pointer events. Same captureDomEvent issue as multi-select and Existing-Dataset row dblclick.

```bash
# Add another panel
playwright-cli --raw eval '() => {
  const btn = document.querySelector(".mstrmojo-VITabStrip-addBtn");
  const r = btn.getBoundingClientRect();
  return { x: Math.round(r.x + r.width/2), y: Math.round(r.y + r.height/2) };
}'
# Then: playwright-cli mousemove $x $y; mousedown; mouseup
```

Tabs are at `.mstrmojo-VITab` (text `Panel 1`, `Panel 2`, …). The active tab carries class `mstrmojo-VITab unselectable  selected`. Switching panels = pixel-click on the tab. Tab labels are editable via dblclick (class `.mstrmojo-EditableLabel.hasEditableText`).

```bash
# Active panel
playwright-cli --raw eval '() => Array.from(document.querySelectorAll(".mstrmojo-VITab")).filter(t => t.offsetHeight > 0).find(t => t.className.includes("selected"))?.textContent?.trim()'
```

## Per-panel layout mode is INDEPENDENT of the page

**Each child panel defaults to Automatic Layout regardless of the page setting.** Flipping the page to free-form does NOT propagate into child panels. Symptom when overlooked: right-click inside the panel shows only `Paste Formatting` + `Copy to` — the same responsive-layout gate that blocks Group at the page level — and the agent gets stuck thinking grouping inside panels is a hard product limit.

### Per-panel layout toggle

The Format pane exposes a `Layout mode` radio row when the panel is the active selection:

- `[aria-label="Convert to Free-form Layout"]` — overlapping-rectangles icon
- `[aria-label="Convert to Automatic Layout"]` — grid icon (default selected, blue)

Path to the toggle: **panel-tab kebab → `Format Panel` → Format pane on the right shows `Layout mode`**.

```bash
# Open the panel tab kebab
playwright-cli --raw eval '() => {
  const tab = Array.from(document.querySelectorAll(".mstrmojo-VITab")).filter(t => t.offsetHeight > 0).find(t => t.textContent.trim() === "Panel 1");
  const menu = tab.querySelector(".mstrmojo-VITab-menu");
  const r = menu.getBoundingClientRect();
  return { x: Math.round(r.x + r.width/2), y: Math.round(r.y + r.height/2) };
}'
# Pixel-mouse click the kebab; then click Format Panel:
playwright-cli --raw eval '() => Array.from(document.querySelectorAll(".mstrmojo-ui-Menu-item")).find(e => e.offsetHeight > 0 && e.textContent.trim() === "Format Panel").click()'
sleep 2
# Find Free-form toggle coords:
playwright-cli --raw eval '() => {
  const btn = document.querySelector("[aria-label=\"Convert to Free-form Layout\"]");
  const r = btn.getBoundingClientRect();
  return { x: Math.round(r.x + r.width/2), y: Math.round(r.y + r.height/2) };
}'
# Pixel-mouse click to actuate. Direct .click() on the radio-accessibility div fails silently.
```

After the toggle: the panel's containerNode adopts free-form positioning, gains its own wrapping `.mstrmojo-GroupContainer` (panel-level, NOT a user group — beware of [`./layout-modes.md`](./layout-modes.md) § "Two GroupContainer flavors"), and the right-click context menu inside the panel now shows the full free-form set including `Group`.

## Insert into a panel — selection-context rule

Inserting a widget INSIDE a panel requires a widget IN that panel to be selected when the Insert toolbar fires — see [`./insert-toolbar.md`](./insert-toolbar.md) § "Selection-context insert rule". Clicking an empty panel area often deselects everything and routes the next insert to the page.

## DOM hierarchy — selection and grouping

The top-level wrapper on canvas is `.mstrmojo-UnitContainer.mstrmojo-UnitContainer-root.mstrmojo-PanelStackBox` — this is the selectable, groupable unit. **NOT** `.mstrmojo-DocPanelStack`, which is an internal layout container that does NOT respond to selection gestures (dispatched Ctrl+click leaves it unselected).

When grouping `viz + panel stack`:

- Select the bar chart's `.mstrmojo-VIBox`
- Select the panel stack's `.mstrmojo-PanelStackBox` (NOT the inner `.mstrmojo-DocPanelStack`)
- After Group: the inner user-group's SplitterHost contains the `.mstrmojo-VIBox` AND the `.mstrmojo-PanelStackBox` as **direct children**

Panel stack internal layout does NOT introduce additional `.mstrmojo-GroupContainer` elements at the page-free-form level — `document.querySelectorAll(".mstrmojo-GroupContainer .mstrmojo-GroupContainer").length === 1` still gives the correct user-group count for `1 page (free-form, no per-panel toggle) + 1 panel stack` shapes. (When child panels are also flipped to free-form, use the parent-is-GroupContainer filter — see [`./layout-modes.md`](./layout-modes.md).)

### Direct-child verification for heterogeneous groups

`querySelectorAll(".mstrmojo-GroupContainer .mstrmojo-GroupContainer .mstrmojo-VIBox")` will count BOTH the top-level grouped chart AND any Grid Visualizations inside the panel stack's child panels — they're all descendants. Walk the group's SplitterHost children to verify direct members specifically:

```bash
playwright-cli --raw eval '() => {
  const splitter = document.querySelector(".mstrmojo-GroupContainer .mstrmojo-GroupContainer .mstrmojo-GroupContainer-SplitterHost");
  const directKids = Array.from(splitter?.children || []).filter(c => c.id);  // filter out edge / resizer / hover-btn divs
  return {
    directMembers: directKids.map(c => ({
      id: c.id,
      isVIBox: c.classList.contains("mstrmojo-VIBox"),
      isPanelStack: c.classList.contains("mstrmojo-PanelStackBox")
    })),
    nestedGroupsInside: document.querySelectorAll(".mstrmojo-GroupContainer .mstrmojo-GroupContainer .mstrmojo-GroupContainer").length  // 0 — no inner groups inside the user group
  };
}'
```

## View-mode rendering — inactive panels' content is DOM-present but `offsetHeight === 0`

In view mode (and edit mode), only the CURRENT panel's contents are visible. Inactive panels' content (VIBoxes, VITextBoxes, FilterBoxes) is present in the DOM but display-hidden by the panel-stack tab logic. The default-active tab is the LAST panel that was active when Save was clicked.

| Query | What it counts |
|---|---|
| `document.querySelectorAll(".mstrmojo-VIBox").length` | All panels combined (use for fixture integrity) |
| `[...querySelectorAll].filter(e => e.offsetHeight > 0).length` | Currently-visible panel only (use for screenshot truth) |

See [`./verification.md`](./verification.md) for full two-pass verification scripts.
