**Purpose:** Library 26.07 Panel Stack — add and switch child panels, the per-panel layout-mode toggle that gates grouping inside a panel, DOM hierarchy used by selection/group, and the view-mode tab-hidden-content gotcha.
**Related:** [./README.md](./README.md), [./lifecycle.md](./lifecycle.md), [./insert-toolbar.md](./insert-toolbar.md), [./default-grid.md](./default-grid.md), [./layout-modes.md](./layout-modes.md), [./groups.md](./groups.md), [./verification.md](./verification.md)

## Insert + initial state

Insert via toolbar `authoring-toolbar-panel-stack` (idx ≈ 17) → submenu. **Three** kinds, all insertable in 26.07. **Deselect first** (click an empty page corner) so the container lands at page level.

| Submenu label | Inserted DOM class | Initial contents |
|---|---|---|
| `Panel Stack` | `.mstrmojo-PanelStackBox.top-panel-selector` | one **Panel 1** + empty **Visualization 1** Grid; tab strip + add-btn |
| `Selector Panel` | `.mstrmojo-PanelStackBox.mstrmojo-SelectorPanel.hidden-panel-selector` | built-in **Apply + Cancel** Button (`.mstrmojo-VITextBox.mstrmojo-ButtonBox`) + Grid; LAYERS: `Selector Panel 1 ▸ Apply Button / Cancel Button / Visualization 1` |
| `Form Panel` | `.mstrmojo-PanelStackBox.mstrmojo-FormPanel.mstrmojo-NavigationPanelStack` | form input layout; built-in **Submit + Reset** ButtonBoxes (transaction commit controls) |

```bash
playwright-cli --raw eval '() => document.querySelector("[data-feature-id=\"authoring-toolbar-panel-stack\"]").click()'
sleep 1
playwright-cli --raw eval '() => Array.from(document.querySelectorAll(".mstrmojo-ui-Menu-item")).find(e=>e.offsetHeight>0 && e.textContent.trim()==="Selector Panel").click()'
sleep 2
playwright-cli --raw eval '() => Array.from(document.querySelectorAll(".mstrmojo-PanelStackBox")).map(b=>b.className).join(" | ")'
```

Shapes: Plain **Panel Stack** = "≥1 child panel with content" (AC11); **Selector Panel** = "default selector" (Apply/Cancel = commit controls); **Form Panel** = form/input.

> **Don't leave the panel grid empty.** Put an attribute **and** a metric into the seeded `Visualization 1` (recipe: [./panel-grid-bind.md](./panel-grid-bind.md)). **Also delete the page's OWN leftover default grid** (page-level VIBox surviving the insert) via its viz Visualization-Options kebab → Delete (gated; the panel satisfies the ≥1-other-widget rule), else an empty placeholder shows beside the panel.

> **Form Panel insert count gotcha:** "count did not increment" was a selection confound — deselect first (pixel-click exposes empty canvas: two side-by-side widgets leave canvas at `y > widget-bottom`, a single page-filling widget leaves none) and it increments cleanly.

## Put content into a Selector Panel / Form Panel

Built-in button rows: **Selector Panel → Apply + Cancel**, **Form Panel → Submit + Reset**. Empty hint ("Add filters or selectors" / "Add texts and configure transaction") **lingers in `textContent` even after content lands** — verify via child counts (`.mstrmojo-FilterBox`, non-button `.mstrmojo-VITextBox`) or `getObjectsInViz().length`, never `textContent.includes(<hint>)`.

> **Disambiguation trap:** a **Form Panel ALSO carries `mstrmojo-SelectorPanel`** at runtime, so `querySelectorAll(".mstrmojo-PanelStackBox.mstrmojo-SelectorPanel")` matches BOTH. Tell apart by the **`FormPanel` class flag** and by **x-position** (selector panel is left of form panel), never by SelectorPanel class alone.

### Form Panel — add text (VERIFIED, reload-persistent)

SELECT the Form Panel (click its top, below the title — away from the centred hint and bottom Submit/Reset row), then Insert **Text** (`authoring-toolbar-text` → `Text`). A toolbar insert with the Form Panel selected lands INSIDE the panel (a standalone FilterBox lands as a PAGE SIBLING). Set text via the VITextBox recipe ([./insert-toolbar.md](./insert-toolbar.md) § Text widget): pixel-mouse **double-click** the in-panel `.vi-doc-tf-value-text` body (filter out the Submit/Reset `.ButtonBox` VITextBoxes) → `type` → click empty canvas to commit.

### Grid inside a panel — add attribute + metric (VERIFIED)

Binds normally: select the grid (title-bar click if populated) → re-activate DATASETS dock + `sleep` → double-click the dataset object. Full recipe + async-dock gotcha: [./panel-grid-bind.md](./panel-grid-bind.md).

### Selector Panel — a FUNCTIONAL in-panel selector IS authorable

The block is real **only for the panel's built-in slot**: a pixel-drag onto the seeded `.mstrmojo-ParameterSelectorBox` is a no-op (`draggable=false`, per [../../_shared/drag-drop-failure.md](../../_shared/drag-drop-failure.md)). A **separately-inserted Filter-submenu selector works end-to-end**:

1. Insert ▸ Panel Stack ▸ **Selector Panel** (seeds Apply + Cancel + ghost Grid).
2. **Immediately** Insert ▸ Filter ▸ **Attribute/Metric Selector** — the panel is the active insert context, so it lands INSIDE (`fb.closest("[class*=SelectorPanel]")` truthy; LAYERS: `Selector Panel 1 ▸ Selector N`).
3. **Source-bind by pixel-drag of a dataset attribute onto the inserted FilterBox — WORKS** (normal `.mstrmojo-FilterBox`, not the param slot; `sourceBound` flips true).
4. Target-bind via the selector's `.mstrmojo-Button.hot.btn-select-targets` → pixel-click the target grid → Apply (target's existing attribute auto-joins).

**Gotcha:** insert the selector RIGHT AFTER the panel (active context). Selecting the panel CONTAINER later routes the FilterBox to the PAGE as a sibling — delete that stray via hover Context Menu → Delete.

> **Persistence — verify RIGHT.** A post-gesture `eval` reads the **optimistic in-memory DOM** and false-positives. **SAVE after each widget add, verify by full reload + re-login + fresh per-widget eval** (or accessibility snapshot). `document.title` **lags the breadcrumb** after a page switch — confirm page by visible breadcrumb or by which widgets (`.mstrmojo-PanelStackBox` count) are present, never `document.title`. To switch the left dock from DATASETS to the page list, click the CONTENTS tab icon (dock top-left), then the page row.

## Add and switch panels — pixel-mouse required

Tab strip = `.mstrmojo-VITabStrip-btnBar`. `+ Panel` affordance = `.mstrmojo-VITabStrip-addBtn` (label `Panel`, icon `.mstrmojo-VITabStrip-addBtn-Img`). Direct `.click()` is **silently ignored** (mstrmojo captureDomEvent needs real OS pointer events — same as multi-select and Existing-Dataset row dblclick).

**Hover-first required (26.07) — addBtn is width-0 until hovered.** Bare `mousemove; mousedown; mouseup` lands in dead space (panel count stays 1). `hover` expands it (~79px); **re-read its rect** before clicking the new center. For a **nested** stack, `.mstrmojo-VITabStrip-addBtn` matches the OUTER one first — scope the query to the nested `PanelStackBox` (`e.parentElement.closest(".mstrmojo-DocPanelStack")`), tag THAT addBtn, hover-expand, click.

```bash
# Add another panel — read center
playwright-cli --raw eval '() => {
  const btn = document.querySelector(".mstrmojo-VITabStrip-addBtn");
  const r = btn.getBoundingClientRect();
  return { x: Math.round(r.x + r.width/2), y: Math.round(r.y + r.height/2) };
}'
# Then:
playwright-cli mousemove $x $y
playwright-cli hover ".mstrmojo-VITabStrip-addBtn"
playwright-cli mousemove $x $y
playwright-cli mousedown; sleep 1; playwright-cli mouseup
```

## Standalone Panel Selector — binds via explicit target-set (NOT auto-bind)

The Filter-submenu **Panel Selector** is separate from the stack's built-in `top-panel-selector` tab strip. It does NOT auto-associate; set its target explicitly and it drives the target stack's panel switching.

```bash
# 1. Insert target Panel Stack first. Insert the Panel Selector (deselect onto empty canvas
#    for page-level; or select a panel's own grid for nested).
# 2. Click the selector's .btn-select-targets:
playwright-cli --raw eval '() => { const s=document.querySelector(".mstrmojo-PanelSelectorBox .btn-select-targets"); const r=s.getBoundingClientRect(); return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}; }'  # pixel-click
# 3. Pixel-click the TARGET stack. Valid => class "targeted" (NOT "inactive"), Apply enables.
# 4. Click Apply. Selector renders panels as a LinkBar; pixel-click an option to switch.
```

> **The REAL select-targets button is `.mstrmojo-Button.hot.btn-select-targets`** (width ~86) — NOT the first `.btn-select-targets` match (the wide invisible `.ctrlOverlay` ghost that only opens the Format pane). Select the `.mstrmojo-PanelSelectorBox` first so the real button renders.
> **Page-level insert when a stack fills the page** (no empty canvas): flip page free-form → resize stack smaller (Position-And-Size) to expose empty canvas → click it to deselect → insert (lands page-level). For an Auto page, flip back to Automatic afterward — page-level membership + target binding survive.

**Validity = container scope** (verified):

| Selector location | Target stack | Result |
|---|---|---|
| page level | page-level stack | ✓ `targeted`, Apply enables, switches |
| inside Panel Stack A's panel | a SIBLING stack in that SAME panel | ✓ `targeted`, Apply enables, switches |
| inside the stack it targets | that same stack (circular) | ✗ `targeted inactive`, Apply disabled |
| inside Panel Stack A's panel | an OUTSIDE / page-level stack | ✗ `targeted inactive`, Apply disabled |

A stack accepts only ONE controlling selector. To insert a selector as a SIBLING of an inner stack (not nested), select the panel's OWN grid before inserting — selecting the inner stack nests it INSIDE (circular). See [../selector-catalog/advanced-subtypes.md](../selector-catalog/advanced-subtypes.md) § "Attribute/Metric · Panel · Parameter selectors".

Tabs = `.mstrmojo-VITab` (text `Panel 1`, `Panel 2`, …). Active tab carries `mstrmojo-VITab unselectable  selected`. Switch = pixel-click the tab. Labels editable via dblclick (class `.mstrmojo-EditableLabel.hasEditableText`).

```bash
# Active panel
playwright-cli --raw eval '() => Array.from(document.querySelectorAll(".mstrmojo-VITab")).filter(t => t.offsetHeight > 0).find(t => t.className.includes("selected"))?.textContent?.trim()'
```

## Per-panel layout mode is INDEPENDENT of the page

**Each child panel defaults to Automatic Layout regardless of the page setting.** Flipping the page to free-form does NOT propagate into child panels. Symptom when overlooked: right-click inside the panel shows only `Paste Formatting` + `Copy to` (the responsive-layout gate that blocks Group) — looks like a hard product limit but is not.

### Per-panel layout toggle

Format pane exposes a `Layout mode` radio row when the panel is the active selection:

- `[aria-label="Convert to Free-form Layout"]` — overlapping-rectangles icon
- `[aria-label="Convert to Automatic Layout"]` — grid icon (default selected, blue)

Path: **panel-tab kebab → `Format Panel` → Format pane (right) shows `Layout mode`**.

```bash
# Open the panel tab kebab
playwright-cli --raw eval '() => {
  const tab = Array.from(document.querySelectorAll(".mstrmojo-VITab")).filter(t => t.offsetHeight > 0).find(t => t.textContent.trim() === "Panel 1");
  const menu = tab.querySelector(".mstrmojo-VITab-menu");
  const r = menu.getBoundingClientRect();
  return { x: Math.round(r.x + r.width/2), y: Math.round(r.y + r.height/2) };
}'
# Pixel-click the kebab; then click Format Panel:
playwright-cli --raw eval '() => Array.from(document.querySelectorAll(".mstrmojo-ui-Menu-item")).find(e => e.offsetHeight > 0 && e.textContent.trim() === "Format Panel").click()'
sleep 2
# Find Free-form toggle coords:
playwright-cli --raw eval '() => {
  const btn = document.querySelector("[aria-label=\"Convert to Free-form Layout\"]");
  const r = btn.getBoundingClientRect();
  return { x: Math.round(r.x + r.width/2), y: Math.round(r.y + r.height/2) };
}'
# Pixel-click to actuate. Direct .click() on the radio-accessibility div fails silently.
```

After the toggle: the panel's containerNode adopts free-form positioning, gains its own wrapping `.mstrmojo-GroupContainer` (panel-level, NOT a user group — see [`./layout-modes.md`](./layout-modes.md) § "Two GroupContainer flavors"), and the in-panel right-click menu now shows `Group`.

A free-form panel behaves like a free-form page: inserted text/image/html land in the **panel center** (overlapping); **move/resize via drag handles NOT automatable — use the Format pane "Position And Size" X/Y/W/H fields** (% relative to panel content area, Y offset by tab strip); z-order via the widget kebab; the panel's default Grid deletion is **gated** like the page (delete only after ≥1 other widget). Per-panel free-form state + widget positions persist across Save+reload (`.mstrmojo-PanelStackBox .mstrmojo-GroupContainer` present after reload). Full recipe: [`./layout-modes.md`](./layout-modes.md) § "Move & resize a free-form widget".

## Insert into a panel — selection-context rule

Inserting a widget INSIDE a panel requires a widget IN that panel to be selected when Insert fires — see [`./insert-toolbar.md`](./insert-toolbar.md) § "Selection-context insert rule". Clicking an empty panel area often deselects everything and routes the insert to the page.

## Bind data into a panel's grid

Don't leave `Visualization 1` an empty shell. Add objects one at a time, **re-activating the DATASETS dock between each**: select grid (empty → body-click; populated → TITLE-BAR click) → click DATASETS dock toggle + `sleep` (select→EDITOR swap is async) → double-click the dataset object. Repeat for the metric. Builds full attr+metric grids that persist across Save+reload. Full recipe + async-dock gotcha: **[./panel-grid-bind.md](./panel-grid-bind.md)**.

## DOM hierarchy — selection and grouping

Top-level selectable/groupable unit = `.mstrmojo-UnitContainer.mstrmojo-UnitContainer-root.mstrmojo-PanelStackBox`. **NOT** `.mstrmojo-DocPanelStack` (internal layout container, does NOT respond to selection — dispatched Ctrl+click leaves it unselected).

Grouping `viz + panel stack`:

- Select the bar chart's `.mstrmojo-VIBox`
- Select the panel stack's `.mstrmojo-PanelStackBox` (NOT inner `.mstrmojo-DocPanelStack`)
- After Group: the inner user-group's SplitterHost holds `.mstrmojo-VIBox` AND `.mstrmojo-PanelStackBox` as **direct children**

Panel stack internal layout adds NO extra `.mstrmojo-GroupContainer` at the page-free-form level — `document.querySelectorAll(".mstrmojo-GroupContainer .mstrmojo-GroupContainer").length === 1` still gives the correct user-group count for `1 page (free-form, no per-panel toggle) + 1 panel stack`. (When child panels are also free-form, use the parent-is-GroupContainer filter — see [`./layout-modes.md`](./layout-modes.md).)

### Direct-child verification for heterogeneous groups

`querySelectorAll(".mstrmojo-GroupContainer .mstrmojo-GroupContainer .mstrmojo-VIBox")` counts BOTH the top-level grouped chart AND any Grids inside child panels (all descendants). Walk the group's SplitterHost children for direct members:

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

## Duplicate / Copy To a Panel Selector (26.07)

Generic selector copy/duplicate contract: [../selector-catalog/relocation.md](../selector-catalog/relocation.md) § "Duplicate / Copy To / Move". Panel-Selector + stack-structural specifics:

- **Page-level Duplicate** clones onto the **same free-form page** as a page-level sibling (NOT nested); on an Auto page it reflows. Duplicate is born **un-targeted** (`Select Target`); original keeps LinkBar + binding — no silent retarget.
- **Page-level Copy to** submenu = current-chapter pages (current excluded) + `New Page` + other chapters + `New Chapter`. Copy **remaps** only if the destination already holds a **compatible Panel Stack** (renders LinkBar, `.btn-select-targets` removed); **cleared** on `New Page` / `New Chapter`. A lone Panel Selector Copy-to never co-copies its target stack — remap fires only via existing compatible stack or via Group Copy.
- **Nested (in-panel) Copy to ▸ New Panel adds the new panel to the OUTER Panel Stack** (NOT the nested target stack), auto-activates it, seeds a fresh empty grid. Nested target not co-copied → copy born **un-targeted**; original (now in inactive outer panel, `offsetHeight 0` but DOM-present) keeps its binding. Nested-selector Copy-to submenu offers **only `New Panel`**.
- **Format-preserve:** Style/font/colour/fill survive Duplicate + Copy To; verify via Format pane (a born-un-targeted selector has no LinkBar labels to sample). Enumerate copies **without** the `offsetHeight>0` filter — an inactive-panel copy is `offsetHeight 0`. (A Panel Selector exposes **only Style + Selections** in its Format pane — no font/colour/border/fill UI; see [../selector-catalog.md](../selector-catalog.md) § "Product gaps".)

### Copy to ▸ New Panel on a FREEFORM page does not surface the new tab in unsaved edit

On a **freeform-layout** page, `Copy to ▸ New Panel` for an in-panel selector creates the new panel + co-copied selector & grid in the **model** and a **hidden** `.mstrmojo-DocPanel` in the DOM, but does **NOT** surface the tab or auto-switch (unlike **Auto-layout** pages, which auto-activate Panel 2). `setTitleSelectedIndex(1)` flips the model index but doesn't re-render; the tab appears only after Save+reopen. A visible-DOM-only check undercounts copied widgets and falsely reads a no-op — **verify via the stack's second (hidden) DocPanel model children + `hasInitBindings`**, not tab-strip activation:

```bash
playwright-cli --raw eval '() => { const st = document.getElementById("<panelStackId>"); return Array.from(st.querySelectorAll(".mstrmojo-DocPanel.mstrmojo-VIDocRelativePanel")).map(p => ({ visible: p.offsetHeight>0, kids: (window.mstrmojo.all[p.id]?.children||[]).map(c=>c.title) })); }'
```

## TestBench page naming — map by chapter.page + layout, not the label

Live CONTENTS-tree page rows follow `N.M Page|Panel · Auto|Freeform Layout` (e.g. `3.3 Page · Freeform Layout`). Scenario-manifest descriptive suffixes (e.g. `Panel Selector — This Page`) are **NOT** in the live page name — grepping the TOC for the verbatim manifest name finds nothing and may wrongly mark the page missing. Map by **chapter.page number + layout**. Verify current page via `.macro-current-page-name` or the selected `.item.unit` row (`current-display selected`), **never** `document.title` (lags until Save).

## View-mode rendering — inactive panels' content is DOM-present but `offsetHeight === 0`

In view and edit mode, only the CURRENT panel's contents are visible. Inactive panels' content (VIBoxes, VITextBoxes, FilterBoxes) is DOM-present but display-hidden by tab logic. The default-active tab is the LAST panel active when Save was clicked.

| Query | What it counts |
|---|---|
| `document.querySelectorAll(".mstrmojo-VIBox").length` | All panels combined (fixture integrity) |
| `[...querySelectorAll].filter(e => e.offsetHeight > 0).length` | Currently-visible panel only (screenshot truth) |

See [`./verification.md`](./verification.md) for full two-pass verification scripts.
