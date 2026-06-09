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
| `Attribute / Metric Selector` | `.mstrmojo-FilterBox.mstrmojo-AMSelectorBox` (`overlay horizontal`) | `.mstrmojo-Button.btn-select-targets` | derived — needs a data-bound target viz on the page first (see Gotcha) |
| `Legend Selector` | `.mstrmojo-VIBox` (header text "Legend Selector 1") | `.mstrmojo-Button.global-legend-btn-select-targets` | NO — derived from targets |
| `Panel Selector` | `.mstrmojo-FilterBox.mstrmojo-PanelSelectorBox.mstrmojo-LinkBar` | `.mstrmojo-Button.btn-select-targets` | auto — associates with the nearest Panel Stack |
| `Parameter Selector` | `.mstrmojo-FilterBox.mstrmojo-ParameterSelectorBox` (menu item `.insertParameterSelector`) | `.mstrmojo-Button.btn-select-targets` | derived from the bound parameter/variable |

> **All five subtypes verified insertable in 26.07** (BCED-4819 discovery, tec-l-1183620). The three formerly "TBD (future)" subtypes (Attribute/Metric, Panel, Parameter) are live, insertable widgets — see § "[Attribute/Metric · Panel · Parameter selectors](#attributemetric--panel--parameter-selectors-verified-insertable-2607)" below. Each is a `.mstrmojo-FilterBox` flavor carrying the **same** `.mstrmojo-Button.btn-select-targets` as Element/Value Filter, so the [canonical 3-step target-bind flow](#target-binding--the-canonical-3-step-flow) applies unchanged.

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

## Attribute/Metric · Panel · Parameter selectors (verified insertable, 26.07)

All three insert from the same `authoring-toolbar-filter` submenu and are `.mstrmojo-FilterBox` flavors carrying the standard `.btn-select-targets`. **Insert with NOTHING selected** (click an empty page corner first) so the widget lands at page level.

```bash
# Generic insert — substitute the exact submenu label
playwright-cli --raw eval '() => document.querySelector("[data-feature-id=\"authoring-toolbar-filter\"]").click()'
sleep 1
playwright-cli --raw eval '() => Array.from(document.querySelectorAll(".mstrmojo-ui-Menu-item")).find(e=>e.offsetHeight>0 && e.textContent.trim()==="Panel Selector").click()'
sleep 2
playwright-cli --raw eval '() => Array.from(document.querySelectorAll(".mstrmojo-UnitContainer-root")).map(e=>e.className).join(" | ")'  # confirm the *SelectorBox class
```

- **Attribute / Metric Selector** → `.mstrmojo-FilterBox.mstrmojo-AMSelectorBox`. Swaps the displayed attribute/metric on its target grid (re-groups, does not row-filter). Format-pane header reads `Selector 1 / Objects / Select Targets`. **Gotcha:** on a page whose only viz is the empty default Grid it renders an empty config — insert a **data-bound** target viz first, then the selector. **BIND-WITH-DATA VERIFIED (26.07, round 2):** bind the swap **Objects** by the SAME pixel-mouse drag as Element/Value Filter (drag dataset rows onto the box's "Add attributes or metrics here" zone); then run the [canonical 3-step target-bind flow](#target-binding--the-canonical-3-step-flow) (`.btn-select-targets` → pixel-click grid → Apply). On Apply the **target grid's already-displayed attribute auto-joins the swap set** (drag only the *extra* objects). Functional check: pixel-click an `.item-wrapper` option → the grid re-groups (Category→Region). ⚠ The has-targets check MUST be **FilterBox-scoped** — while the selector is selected the Format pane renders its own `.btn-select-targets` (parent `.mstrmojo-VIPanelContents`), so the GLOBAL `.btn-select-targets` count stays ≥1 even after a successful Apply.
- **Panel Selector** → `.mstrmojo-FilterBox.mstrmojo-PanelSelectorBox.mstrmojo-LinkBar`. Switches which panel of a Panel Stack is shown. It does NOT auto-bind — **set its target explicitly**: insert the Panel Stack first, insert the selector, click its `.btn-select-targets` ("Use Panel Selector N to select panels in targets"), pixel-click the target stack → Apply. After Apply it renders the stack's panels as a LinkBar (Panel 1 | Panel 2) and `.btn-select-targets` is removed; clicking an option switches the target stack's active panel. **Validity = container scope** (BCED-4819 round 3): page-level selector → page-level stack ✓; nested selector → a SIBLING stack in the same panel ✓; selector INSIDE the stack it targets (circular) ✗ and nested selector → an OUTSIDE/page-level stack ✗ both show the target `targeted INACTIVE` with Apply disabled. Full recipe + scope table in [./dashboard-authoring/panel-stack.md](./dashboard-authoring/panel-stack.md).
- **Parameter Selector** → `.mstrmojo-FilterBox.mstrmojo-ParameterSelectorBox` (submenu item class `insertParameterSelector`). Drives a grid via a bound parameter. **CREATE-AND-BIND VERIFIED (26.07, BCED-4819):** the param must exist *before* the selector can bind, so create it first:
  1. **Create the Dashboard Parameter.** DATASETS dock ▸ Dashboard Parameters ▸ pixel-click `.item.createobjects.iccreateobjects` ("Create Parameter") → a small menu offers **Value / Element List / Object** → click **Value** → the **"Parameter Editor - Value"** modal opens (the Name field defaults to "Untitled Parameter" — set Name, optional Default Value, then the **Create** button bottom-right). The new param appears in the dock as `.item.unit.ic10prm`, so the standard `.item.unit`-by-text drag finds it.
  2. **Insert + source-bind.** Insert ▸ Filter ▸ Parameter Selector (prompt **"Drag a parameter here."**); pixel-drag the `.item.unit.ic10prm` row onto the box exactly like an Element/Value source bind. It binds and renders a **value input** labelled with the param name.
  **SOURCE-BIND ONLY (confirms the Value-param limit):** a Value param exposes no functional `.btn-select-targets` (one exists at rect 0,0 but does nothing), so there is no target step. Bound-check on **value-input presence**, not prompt-text absence: `playwright-cli --raw eval '() => { const fb=[...document.querySelectorAll(".mstrmojo-ParameterSelectorBox")].filter(v=>v.offsetHeight>0).pop(); return { bound: !!fb.querySelector("input") }; }'`. **PARTIAL:** value→grid-update NOT replayed — a Value-param selector needs a parameter-aware metric/filter (or an Element-List param) for a grid to respond.

> **Status (BCED-4819 bind-with-data, rounds 2–3):** AM Selector — **fully verified** (promote). Panel Selector — **binds via explicit target-set within container scope** (page→page and nested→nested-sibling both commit and switch; circular and nested→outside are unsupported, NOT a tooling gap — corrects the earlier "blocked" note). Parameter Selector — **create-and-bind verified, source-bound only** (Value-param functional update pending). Insert + DOM class for all three verified from discovery.

Related: [./dashboard-authoring/panel-stack.md](./dashboard-authoring/panel-stack.md) (the Panel Stack a Panel Selector binds to), [./dashboard-authoring/information-window.md](./dashboard-authoring/information-window.md).
## Duplicate / Copy To / Move — all live on the `[aria-label="Context Menu"]` hover-button

Every selector subtype's relocation ops live on the FilterBox `[aria-label="Context Menu"]` hover-button menu (a direct child of the widget root) — the **same** button that carries `Delete`. The full menu carries `Duplicate`, `Copy to`, `Edit Targets…`, `Format`, `Copy Formatting`, `Paste Formatting`, `Delete`, z-order, plus subtype config items (`Display Style`, `Edit Target Panel Stack` for Panel Selectors, `Unset Selector` / `Allow Multiple Selections` for AM Selectors).

- The **body right-click** menu only ever shows `Format / Copy Formatting / Paste Formatting` — no Duplicate, Copy to, or Delete.
- **`Ctrl+D` / `Cmd+D` are confirmed no-ops** for every selector subtype.
- Some menu items (notably `Duplicate` and the `Copy to ▸ New Panel` submenu item, especially inside Information Windows) require a **framework `.click()`** — a pixel click at the item's center silently misses and leaves the menu open. Open the menu with `btn.click()`, then `.click()` the matched `.mstrmojo-ui-Menu-item`.

```bash
playwright-cli --raw eval '() => { const fb = document.querySelector(".mstrmojo-FilterBox"); fb.querySelector(":scope > [aria-label=\"Context Menu\"]").click(); }'
sleep 1
playwright-cli --raw eval '() => Array.from(document.querySelectorAll(".mstrmojo-ui-Menu-item")).find(e => e.offsetHeight > 0 && e.textContent.trim() === "Duplicate").click()'
```

### Duplicate — born un-targeted, container-scoped, source preserved

A Duplicate lands in the **same container** as the source (page-level → same page; in-panel → same panel/stack; nested → same parent panel stack; in-Information-Window → same in-window panel stack) and is **born un-targeted** (`.btn-select-targets` present, renders `Select Target`). The **original keeps its committed target** (`.btn-select-targets` absent) — **no silent retarget** of the original or any neighbour viz was ever observed. Verify target-preservation on the **ORIGINAL**, not the copy.

> **Exception — page-level Parameter Selector:** its Duplicate **retains** the target binding on **both** copies (the duplicate is NOT born un-targeted), because a Value-param's binding is parameter-driven, not target-viz-driven. An in-panel Parameter Selector duplicate likewise keeps its param/source binding.

### Copy To — destinations and remap rule

The `Copy to` item is a `.pop` submenu (hover the parent `.item.pop` to expand a separate `.mstrmojo-ui-Menu-item` container — it anchors to the LEFT of the menu):

| Selector location | Copy-to destinations |
|---|---|
| Page-level | other pages in the current chapter (**current page excluded**) + `New Page` + other chapters by name + `New Chapter` |
| In-panel / nested | `New Panel` only (plus sibling panels if they exist) |
| In Information Window | the window's other panels (`Panel 2`, …) + `New Panel` — **NOT** pages/chapters |

There is **no literal "This Page" entry** — same-place copy is the separate `Duplicate` item; map any spec wording of "Copy to This Page" onto `Duplicate`. Clicking `New Page` / `New Chapter` / a page name **auto-navigates** the editor to the destination; **copy-to an existing page does NOT navigate** (title/URL stay stale — verify by the destination's content, not the URL).

**Target-remap rule** — Copy To carries the source/object binding but remaps the **target** only when a compatible grid already exists at the destination or is co-copied:
- **Cleared (born un-targeted)** on `New Page` / `New Chapter` / a fresh `New Panel` (no compatible target co-copied) — this is the common case for a lone selector.
- **Remapped** when copying to an **existing page that already holds a compatible grid** (e.g. an AM Selector auto-renames `Selector 1 → Selector 2` and binds onto the destination grid), or when the whole group is co-copied (Group Copy To remaps to the copied grid).
- **Trap:** even when `Copy to ▸ New Panel` co-copies a structural grid into the new panel, a **single** selector's target still **clears** (the grid lands empty/unbound — no auto-remap). Only Group Copy remaps to a co-copied grid.

### Format-preserve across Duplicate and Copy To

Where a selector has any authorable format, **both Duplicate and Copy To preserve it** (format-preserve and target-preserve are independent — copies inherit formatting but reset target binding). Two verification traps:

- **Format lands on inner nodes, not the FilterBox root.** Text colour/weight/font live on `.mstrmojo-DocSelector` / `.content` / option labels (`.item-wrapper`); container fill lives on the `.mstrmojo-TextBox` or FilterBox root. A `getComputedStyle(filterBox).color` check reads the default and falsely reports "format lost" — fingerprint the union of `[box, ...box.querySelectorAll('*')]` filtered to `offsetHeight>0`, or read the Format pane values.
- **Selection-state white-text false negative.** A freshly Duplicated/Copied selector renders all options in the `item selected` highlight (white-on-blue), masking the custom text colour at render time. Read text colour from a **non-selected** option, or trust the Format pane.
- **Read-back via the Format pane** when the copy is un-targeted (a born-un-targeted Panel Selector renders `Select Target` with no LinkBar labels to sample): open `Format` from the Context Menu, switch to the `Text and Form` sub-tab, and read the font dropdown / size input value.
- **Copy Formatting → Paste Formatting carries only the visual format layer, NOT `Display Style`** — a Button-Bar source pasted onto a Link-Bar target stays Link Bar. Duplicate (full clone) preserves Display Style; Copy/Paste Formatting does not. Tests must not treat Display Style as a "format" for Copy/Paste-Formatting verification.

The selector's Format pane has up to 3 sub-tabs (`[aria-label="Selector Options"]` = Style/Selections, `[aria-label="Text and Form"]` = General Font/B-I-U/size/text-colour/Border + Selection Fill, `[aria-label="Title and Container"]` = Container Fill/Border/Radius/Shadow). For AM and Panel Selectors the Format pane is reached via the FORMAT menubar `Format Selected Container` (they have no data EDITOR pane); for E/V and Parameter selectors via the Context Menu `Format` item. See [../_shared/dashboard-formatting.md](../_shared/dashboard-formatting.md) for the AntD font-size / color-picker gotchas.

### Re-find widgets by trait, never by cached id

Widget `mstrNNNN` ids **re-instantiate after every format edit, Duplicate, Copy To, Style change, and page navigation**. Never cache an id across an operation — re-find by class + trait (selected state, computed style, panel membership, has-targets).

### Has-targets check must be FilterBox-scoped

The committed-target signal is `.btn-select-targets` **removed** from the **real (non-overlay)** widget. While a selector is selected, the Format pane renders a **ghost** `.btn-select-targets` (parent `.mstrmojo-VIPanelContents` / `.overlay`) that inflates any global count. Scope to the non-overlay box via a `:scope` query:

```bash
playwright-cli --raw eval '() => Array.from(document.querySelectorAll(".mstrmojo-AMSelectorBox")).filter(v => v.offsetHeight>0 && !v.className.includes("overlay")).map(s => ({ targeted: !s.querySelector(".btn-select-targets") }))'
```

> **Value-param Parameter Selectors have NO functional `.btn-select-targets`** (one exists at rect 0,0 doing nothing). For this subtype the has-targets indicator does not apply — check **value-input presence** (`!!fb.querySelector("input")`) + parameter source binding instead.

### Layout mode governs duplicate placement, not a literal 20px offset

On **free-form** pages a duplicate lands at a free-form offset (observed +16 to +468px across runs, not a flat 20px) on the same page/panel; on **Auto (responsive)** pages it **reflows/stacks** into the auto-flow (offsets like -54px, or auto-positioned above the original). Same-container placement and target-preservation invariants hold regardless of layout mode — the spec's "20px" is a label nuance.

### Transient server errors during Copy/Duplicate — dismiss and retry once

- A `Copy to <page>` can surface a transient `An error has occurred … no healthy upstream` mojoAlert (Envoy/Istio gateway, NOT a Copy-To defect). Its `.mstrmojo-Editor-curtain` then **intercepts all pointer events** (including page nav) until OK is clicked — dismiss the `[id^=mojoAlert]` OK button first, then retry.
- **Parameter Selector Duplicate** is occasionally intermittent (generic `An error has occurred` dialog on first attempt) — dismiss OK, sleep ~4s, retry once; it duplicates cleanly.

See [../../interaction-skills/waits.md](../../interaction-skills/waits.md) for the editor-pacing rule and the "session may have timed out" transient.

## Product gaps confirmed in Library 26.07

These are **product limits**, not tool problems — fixtures that require them must either re-scope or be filed as defects. Document them upfront for any "selector subtype coverage" plan.

- **Legend Selector target binding is gated.** Inserting a Legend Selector and entering Select-Target mode via `.global-legend-btn-select-targets` keeps `Apply` permanently `disabled` regardless of target gesture (pixel-click, LAYERS-row click, drag-metric-onto-body — all attempted, all refused). Target vizes get an `inactive no-menu` class during select-target mode but never gain a TARGET tag. Likely tied to a chart-subtype eligibility check; not yet fully diagnosed. Prefer **vis-as-filter via kebab** when functional binding is required.
- **No Date / Calendar style** in the Element/Value Filter Style dropdown for attribute-bound filters, even when the attribute is named `Year` / `Month`. The 8 listed styles above are exhaustive.
- **No Navigation Action selector widget** anywhere on the Insert toolbar or in the Filter submenu. The closest analog is the vis-as-filter mechanism above (requires a data-bound viz, not a standalone navigation button).
- **No Transaction selector widget** — not on the toolbar, not in the Filter submenu, not in the Visualization gallery. Transaction services were a BI Web Document-era feature; Library 26.07 Dashboard surface does not expose them.
- **E/V Filter and Panel Selector expose no per-control visual Format UI.** Their Format pane (Context Menu `Format`, body right-click `Format`, and FORMAT menubar `Format Selected Container` all route to the same place) shows **only `Style`** (Link Bar / Button Bar / etc.) **+ selection options** (Allow multiple selections, Make all items same width, Context for Auto) — **no font / text-colour / border / fill controls** (a `[class*=font],[class*=color],[class*=border],[class*=fill]` scan of the left pane returns `[]`). Any "modify the selector's font/colour/border/fill" fixture is **unexecutable** for these subtypes; the only format-like property is `Style`. **Re-scope** such a step to Style+Selections (preserved across Duplicate/Copy To), and mark a pure format-preserve fixture **BLOCKED** (product/spec gap), not FAIL. (AM Selectors and Parameter Selectors **do** expose Text-and-Form formatting — see Format-preserve above.)
- **An AM Selector inside a Selector Panel has no "Copy to" / "Move to".** Its Context Menu offers only in-place `Duplicate` (`Unset Selector | Display Style | Allow Multiple Selections | Edit Targets | Show Title Bar | Hide Context Menu | Duplicate | Format | Copy/Paste Formatting | Delete | z-order`); neither the body right-click, the LAYERS-node right-click, nor `Cmd/Ctrl+C/V` relocate it. The operation demonstrably **exists at page level** — the sibling grid viz's `Visualization Options` kebab carries `Copy to ▸ New Panel` and `Move to` — so this is missing widget-level wiring, not a missing capability. Mark such selector Copy-To/Move-To scenarios **BLOCKED**, not FAIL.

**Why this matters:** any fixture spec'ing "N selector subtypes" or "7-subtype coverage" should be reframed as "up to 9 distinct Element/Value Filter Styles (8 attribute + 1 metric default Slider) + 4 future Filter-submenu subtypes" — not "N distinct widget types". The matrix differs from BI Web Documents, where date pickers and navigation actions exist.
