**Purpose:** Library 26.07 Panel Stack — add and switch child panels, the per-panel layout-mode toggle that gates grouping inside a panel, DOM hierarchy used by selection/group, and the view-mode tab-hidden-content gotcha.
**Related:** [./README.md](./README.md), [../dashboard-authoring.md](../dashboard-authoring.md), [./insert-toolbar.md](./insert-toolbar.md), [./default-grid.md](./default-grid.md), [./layout-modes.md](./layout-modes.md), [./groups.md](./groups.md), [./verification.md](./verification.md)

## Insert + initial state

Insert via toolbar `authoring-toolbar-panel-stack` (idx ≈ 17) → submenu. The submenu has **three** kinds (all verified insertable in 26.07, BCED-4819 discovery); **deselect any current widget** (click an empty page corner) before inserting so the new container lands at page level:

| Submenu label | Inserted DOM class | Initial contents |
|---|---|---|
| `Panel Stack` | `.mstrmojo-PanelStackBox.top-panel-selector` | one **Panel 1** + empty **Visualization 1** Grid; tab strip + add-btn |
| `Selector Panel` | `.mstrmojo-PanelStackBox.mstrmojo-SelectorPanel.hidden-panel-selector` | built-in **Apply Button** + **Cancel Button** (`.mstrmojo-VITextBox.mstrmojo-ButtonBox`) + Grid; LAYERS shows `Selector Panel 1 ▸ Apply Button / Cancel Button / Visualization 1` |
| `Form Panel` | `.mstrmojo-PanelStackBox.mstrmojo-FormPanel.mstrmojo-NavigationPanelStack` | form input layout; built-in **Submit + Reset** ButtonBoxes (the transaction commit controls) |

```bash
playwright-cli --raw eval '() => document.querySelector("[data-feature-id=\"authoring-toolbar-panel-stack\"]").click()'
sleep 1
playwright-cli --raw eval '() => Array.from(document.querySelectorAll(".mstrmojo-ui-Menu-item")).find(e=>e.offsetHeight>0 && e.textContent.trim()==="Selector Panel").click()'
sleep 2
playwright-cli --raw eval '() => Array.from(document.querySelectorAll(".mstrmojo-PanelStackBox")).map(b=>b.className).join(" | ")'
```

The plain **Panel Stack** ships with one auto-created **Panel 1** containing an empty **Visualization 1** Grid placeholder. This counts as "panel stack with at least one child panel containing content" for AC11-style requirements. The **Selector Panel** is a panel stack whose switching is driven by a built-in selector (its Apply/Cancel buttons are the commit controls) — the "panel stack with a default selector" shape. **Form Panel** is specialized for form/input layout.

> **Default end-state — don't leave the panel's grid empty.** The seeded `Visualization 1` is an empty Grid placeholder ("Add 1 or more attributes and/or 1 or more metrics"). By default, finish the job: put an attribute **and** a metric in it so the panel displays real data. Recipe (add objects one at a time, re-activating the DATASETS dock between each): [./panel-grid-bind.md](./panel-grid-bind.md). **Also delete the page's OWN leftover default grid** — the page-level VIBox that survives the panel-stack insert — via its viz Visualization-Options kebab → Delete (gated, but the panel satisfies the ≥1-other-widget rule), else the page shows an empty placeholder beside the panel.

> **Verified (round 2):** insert + DOM class for all three (26.07). The **Selector Panel** ships with built-in **Apply + Cancel** ButtonBoxes (confirmed). The **Form Panel** clean-insert is now RESOLVED — its container variant is **`.mstrmojo-PanelStackBox.mstrmojo-FormPanel.mstrmojo-NavigationPanelStack`**, and the earlier "count did not increment" was a **selection-context confound**: deselect first (pixel-click exposed empty canvas — with two side-by-side widgets there is canvas below them at `y > widget-bottom`; a single page-filling widget leaves none) and the count increments cleanly. Functional Apply/Cancel-commits-a-switch behavior still pending. Putting content INTO these panels is partly resolved and partly tooling-blocked — see § "Put content into a Selector Panel / Form Panel" below (BCED-4819 round 6).

## Put content into a Selector Panel / Form Panel

Both ship with a built-in button row — **Selector Panel → Apply + Cancel**, **Form Panel → Submit + Reset** (Submit/Reset are the transaction commit controls). The empty state shows a centred hint ("Add filters or selectors" / "Add texts and configure transaction"). The hint string **lingers in `textContent` even after content lands** (hidden hint layer) — verify with child element counts (`.mstrmojo-FilterBox`, non-button `.mstrmojo-VITextBox`) or `getObjectsInViz().length`, never `textContent.includes(<hint>)`.

> **Disambiguation trap:** a **Form Panel ALSO carries the `mstrmojo-SelectorPanel` class** at runtime, so `querySelectorAll(".mstrmojo-PanelStackBox.mstrmojo-SelectorPanel")` matches BOTH panels. Tell them apart by the **`FormPanel` class flag** and by **x-position** (the selector panel is left of the form panel), never by the SelectorPanel class alone.

### Form Panel — add text (VERIFIED, reload-persistent)

SELECT the Form Panel (click its top, below the title — away from the centred hint and the bottom Submit/Reset row), then Insert **Text** from the toolbar (`authoring-toolbar-text` → `Text`). Unlike a standalone FilterBox (whose toolbar insert lands as a PAGE SIBLING), a toolbar insert **with the Form Panel selected lands INSIDE the panel**. Then set the text by the standard VITextBox recipe ([./insert-toolbar.md](./insert-toolbar.md) § Text widget): pixel-mouse **double-click** the in-panel `.vi-doc-tf-value-text` body (filter out the Submit/Reset `.ButtonBox` VITextBoxes when locating it) → `type` → click empty canvas to commit. Verified persisting "Cost Update Transaction Form" across Save + full reload.

### Grid inside a panel — add attribute + metric (VERIFIED)

A Grid viz inside a panel binds normally: select the grid (title-bar click if populated) → re-activate the DATASETS dock + `sleep` → double-click the dataset object. Full recipe + the async-dock gotcha: [./panel-grid-bind.md](./panel-grid-bind.md).

### Selector Panel — a FUNCTIONAL in-panel selector IS authorable (CORRECTED — BCED-4819 Ch6)

Earlier rounds called this BLOCKED. The block is real **only for the panel's built-in slot**: a pixel-drag of a parameter/attribute onto the seeded `.mstrmojo-ParameterSelectorBox` is a no-op (`draggable=false` / DnD-not-armed, per [../../_shared/drag-drop-failure.md](../../_shared/drag-drop-failure.md)). But a **separately-inserted Filter-submenu selector works end-to-end**:

1. Insert ▸ Panel Stack ▸ **Selector Panel** (seeds Apply + Cancel ButtonBoxes + a ghost Grid).
2. **Immediately** Insert ▸ Filter ▸ **Attribute/Metric Selector** — the just-inserted Selector Panel is the active insert context, so it lands INSIDE the panel (`fb.closest("[class*=SelectorPanel]")` truthy; LAYERS shows `Selector Panel 1 ▸ Selector N`).
3. **Source-bind by pixel-drag of a dataset attribute onto the inserted FilterBox — this WORKS** (it is a normal `.mstrmojo-FilterBox`, not the param slot; `sourceBound` flips true).
4. Target-bind via the selector's real `.mstrmojo-Button.hot.btn-select-targets` → pixel-click the target grid → Apply (the target's existing attribute auto-joins, e.g. Region+Category).

Verified reload-persistent on two pages; Apply/Cancel are the deferred-commit controls. **Gotcha:** insert the selector RIGHT AFTER the panel (active context). Selecting the panel CONTAINER later and inserting routes the FilterBox to the PAGE as a sibling instead — delete that stray via its hover Context Menu → Delete.

> **Persistence — verify RIGHT.** A post-gesture `eval` reads the **optimistic in-memory DOM** and reports success even when nothing committed; two earlier "selector added" claims were exactly this false positive. **SAVE after each widget add, then verify by full reload + re-login + a fresh per-widget eval** (or accessibility snapshot). Also: `document.title` **lags the breadcrumb** after a page switch — never confirm which page you're on by `document.title`; check by visible breadcrumb text or by which widgets (`.mstrmojo-PanelStackBox` count) are present. To switch the left dock from DATASETS to the page list, click the CONTENTS tab icon at the dock's top-left, then click the page row.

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
# Then: mousemove $x $y; HOVER first; mousemove $x $y; mousedown; sleep 1; mouseup
```

**Hover-first is required (26.07) — because the addBtn is width-0 until hovered.** A bare `mousemove(x,y); mousedown; mouseup` is silently ignored (panel count stays 1): the addBtn renders **collapsed at width 0**, so stale coords land in dead space. `hover` expands it (~79px); then **re-read its rect** before pixel-clicking the new center. For a **nested** stack, `.mstrmojo-VITabStrip-addBtn` matches the OUTER one first — scope the query to the nested `PanelStackBox` (`e.parentElement.closest(".mstrmojo-DocPanelStack")`), tag THAT addBtn, hover-expand, then click. Adding a 2nd panel to a nested stack IS achievable this way.

```bash
playwright-cli mousemove $x $y
playwright-cli hover ".mstrmojo-VITabStrip-addBtn"
playwright-cli mousemove $x $y
playwright-cli mousedown; sleep 1; playwright-cli mouseup
```

## Standalone Panel Selector — binds via explicit target-set (NOT auto-bind)

The Filter-submenu **Panel Selector** is separate from the stack's built-in `top-panel-selector` tab strip. It does NOT auto-associate; you set its target explicitly and it then drives the target stack's panel switching. (This CORRECTS an earlier note that called it a Legend-style gap — it is not.)

```bash
# 1. Insert the target Panel Stack first. Insert the Panel Selector (deselect onto empty canvas
#    first for a page-level selector; or select a panel's own grid for a nested one).
# 2. Click the selector's .btn-select-targets ("Use Panel Selector N to select panels in targets"):
playwright-cli --raw eval '() => { const s=document.querySelector(".mstrmojo-PanelSelectorBox .btn-select-targets"); const r=s.getBoundingClientRect(); return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}; }'  # pixel-click
# 3. Pixel-click the TARGET stack. Valid target => class "targeted" (NOT "inactive"), Apply enables.
# 4. Click Apply. Selector renders the stack's panels as a LinkBar; pixel-click an option to switch.
```

> **The REAL select-targets button is `.mstrmojo-Button.hot.btn-select-targets`** (width ~86) — NOT the first `.btn-select-targets` match, which is the wide invisible `.ctrlOverlay` ghost that only opens the Format pane. Select the `.mstrmojo-PanelSelectorBox` first so the real button renders.
> **Page-level insert when a stack already fills the page** (no empty canvas to deselect into): flip the page free-form → resize the stack smaller (Position-And-Size) to expose empty canvas → click that empty canvas to deselect → THEN insert (lands page-level). For an Auto page, flip back to Automatic afterward — the selector's page-level membership + its target binding survive the round-trip.

**Validity = container scope** (BCED-4819 round 3, verified):

| Selector location | Target stack | Result |
|---|---|---|
| page level | page-level stack | ✓ `targeted`, Apply enables, switches |
| inside Panel Stack A's panel | a SIBLING stack in that SAME panel | ✓ `targeted`, Apply enables, switches |
| inside the stack it targets | that same stack (circular) | ✗ `targeted inactive`, Apply disabled |
| inside Panel Stack A's panel | an OUTSIDE / page-level stack | ✗ `targeted inactive`, Apply disabled |

A stack also accepts only ONE controlling selector. To insert a selector as a SIBLING of an inner stack (not nested inside it), select the panel's OWN grid before inserting — selecting the inner stack nests the selector INSIDE it (circular). See [../selector-catalog/advanced-subtypes.md](../selector-catalog/advanced-subtypes.md) § "Attribute/Metric · Panel · Parameter selectors".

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

A free-form panel behaves like a free-form page for its contents: inserted text/image/html land in the **panel center** (overlapping); **move/resize via drag handles are NOT automatable — use the Format pane "Position And Size" X/Y/W/H fields** (% relative to the panel content area, Y offset by the tab strip); z-order via the widget kebab; and the panel's default Grid deletion is **gated** exactly like the page (delete only after ≥1 other widget exists in the panel). Per-panel free-form state and in-panel widget positions/sizes persist across Save+reload (`.mstrmojo-PanelStackBox .mstrmojo-GroupContainer` present after reload). Full recipe: [`./layout-modes.md`](./layout-modes.md) § "Move & resize a free-form widget".

## Insert into a panel — selection-context rule

Inserting a widget INSIDE a panel requires a widget IN that panel to be selected when the Insert toolbar fires — see [`./insert-toolbar.md`](./insert-toolbar.md) § "Selection-context insert rule". Clicking an empty panel area often deselects everything and routes the next insert to the page.

## Bind data into a panel's grid — the inserted viz should hold data

Don't leave the panel's `Visualization 1` as an empty shell. Add objects one at a time, **re-activating the DATASETS dock between each**: select the grid (empty → body-click; populated → TITLE-BAR click) → click the DATASETS dock toggle and `sleep` (the select→EDITOR swap is async) → double-click the dataset object. Repeat for the metric. Verified to build full attribute+metric grids (`Category × Revenue`, `Region × Profit`) that **persist across Save+reload**. Full recipe + the async-dock gotcha live in **[./panel-grid-bind.md](./panel-grid-bind.md)**.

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

## Duplicate / Copy To a Panel Selector (BCED-4819, 26.07)

The generic selector copy/duplicate contract is in [../selector-catalog/relocation.md](../selector-catalog/relocation.md) § "Duplicate / Copy To / Move". Panel-Selector- and stack-structural specifics:

- **Page-level Panel Selector Duplicate** clones onto the **same free-form page** as a page-level sibling (NOT nested into the stack); on an Auto page it reflows. The duplicate is born **un-targeted** (renders `Select Target`); the original keeps its LinkBar + target binding — no silent retarget.
- **Page-level Panel Selector Copy to** submenu = current-chapter pages (current excluded) + `New Page` + other chapters + `New Chapter`. The copy **remaps** only if the destination already holds a **compatible Panel Stack** (existing-page copy renders the LinkBar, `.btn-select-targets` removed); it is **cleared** on `New Page` / `New Chapter` (no stack to remap to). A **lone** Panel Selector Copy to never co-copies its target stack, so the remap branch fires only via an existing compatible stack — or via Group Copy.
- **Nested (in-panel) Panel Selector Copy to ▸ New Panel adds the new panel to the OUTER Panel Stack** (NOT the nested target stack), auto-activates it, and seeds a fresh empty grid. Because the nested target stack is not co-copied, the copy is **born un-targeted**; the original (now in the inactive outer panel, `offsetHeight 0` but DOM-present) keeps its committed binding. The nested-selector Copy-to submenu offers **only `New Panel`**.
- **Format-preserve:** Style/font/colour/fill survive both Duplicate and Copy To; verify via the Format pane (a born-un-targeted Panel Selector has no LinkBar labels to sample computed style from). Enumerate copies **without** the `offsetHeight>0` filter — a copy in an inactive panel is `offsetHeight 0` and would be missed. (Note: a Panel Selector exposes **only Style + Selections** in its Format pane — no font/colour/border/fill UI; see [../selector-catalog.md](../selector-catalog.md) § "Product gaps".)

### Copy to ▸ New Panel on a FREEFORM page does not surface the new tab in unsaved edit

On a **freeform-layout** page, `Copy to ▸ New Panel` for an in-panel selector creates the new panel + co-copied selector & grid in the **model** and a **hidden** `.mstrmojo-DocPanel` in the DOM, but does **NOT** surface the new panel's tab or auto-switch (unlike **Auto-layout** pages, which auto-activate the new Panel 2). `setTitleSelectedIndex(1)` flips the model index but does not re-render; the tab does not appear until Save+reopen. A visible-DOM-only check undercounts the copied widgets and falsely reads the Copy-To as a no-op — **verify via the stack's second (hidden) DocPanel model children + `hasInitBindings`**, not via tab-strip activation:

```bash
playwright-cli --raw eval '() => { const st = document.getElementById("<panelStackId>"); return Array.from(st.querySelectorAll(".mstrmojo-DocPanel.mstrmojo-VIDocRelativePanel")).map(p => ({ visible: p.offsetHeight>0, kids: (window.mstrmojo.all[p.id]?.children||[]).map(c=>c.title) })); }'
```

## TestBench page naming — map by chapter.page + layout, not the descriptive label

Live CONTENTS-tree page rows follow `N.M Page|Panel · Auto|Freeform Layout` (e.g. `3.3 Page · Freeform Layout`). Scenario-manifest descriptive suffixes (e.g. `Panel Selector — This Page`) are **NOT** in the live page name — an agent grepping the TOC for the verbatim manifest name finds nothing and may wrongly mark the page missing/BLOCKED. Map scenarios by **chapter.page number + layout**. Verify the current page via `.macro-current-page-name` or the selected `.item.unit` row (`current-display selected`), **never** `document.title` (it lags on a stale prior page until Save).

## View-mode rendering — inactive panels' content is DOM-present but `offsetHeight === 0`

In view mode (and edit mode), only the CURRENT panel's contents are visible. Inactive panels' content (VIBoxes, VITextBoxes, FilterBoxes) is present in the DOM but display-hidden by the panel-stack tab logic. The default-active tab is the LAST panel that was active when Save was clicked.

| Query | What it counts |
|---|---|
| `document.querySelectorAll(".mstrmojo-VIBox").length` | All panels combined (use for fixture integrity) |
| `[...querySelectorAll].filter(e => e.offsetHeight > 0).length` | Currently-visible panel only (use for screenshot truth) |

See [`./verification.md`](./verification.md) for full two-pass verification scripts.
