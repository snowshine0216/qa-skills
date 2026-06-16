**Purpose:** Library 26.07 selector reference (entry point) — the 5 Filter-submenu subtypes, per-subtype DOM classes, Style picker inventory, the canonical source-binding and target-binding flows, FilterBox deletion, and the product gaps confirmed in 26.07. Deeper sub-topics (advanced subtypes, relocation/copy, vis-as-filter) live in [./selector-catalog/](./selector-catalog/).
**Related:** [./selector-catalog/](./selector-catalog/) (sub-topics — read [./selector-catalog/README.md](./selector-catalog/README.md)), [./dashboard-authoring.md](./dashboard-authoring.md), [./dashboard-authoring/groups.md](./dashboard-authoring/groups.md), [./dashboard-authoring/insert-toolbar.md](./dashboard-authoring/insert-toolbar.md), [./filter-panel.md](./filter-panel.md), [./search-box-selector.md](./search-box-selector.md), [../_shared/selector-recipe.md](../_shared/selector-recipe.md), [../_shared/drag-drop-failure.md](../_shared/drag-drop-failure.md)

> Library filter widgets are inserted from the same Insert-toolbar entry (`data-feature-id="authoring-toolbar-filter"`, idx ≈ 12) but produce **different DOM shapes** depending on subtype. Any inventory query that assumes `.mstrmojo-FilterBox` covers all selectors will undercount.

> **Advanced selector topics live in the [./selector-catalog/](./selector-catalog/) sub-folder:** the three advanced subtypes' bind-with-data flows ([advanced-subtypes.md](./selector-catalog/advanced-subtypes.md)), Duplicate / Copy To / Move and format/target preservation ([relocation.md](./selector-catalog/relocation.md)), and configuring a regular viz as a filter source ([vis-as-filter.md](./selector-catalog/vis-as-filter.md)). This file covers the core: the 5-subtype map, source-bind, Style picker, the 3-step target-bind, deletion, and product gaps.
## E/V FilterBox (page-level) exposes 'Copy to' in its hover Context Menu in 26.07

```text
const fb = document.querySelector('.mstrmojo-FilterBox'); const btn = fb.querySelector(':scope > [aria-label="Context Menu"]'); btn.click();
```

Why: Confirms Copy to is available for page-level E/V FilterBox selectors via the hover-button Context Menu (not body right-click). Scenario-16 PASS.
Evidence: Right-clicked S1_1 (E/V FilterBox on 1.1 Page · Auto) via [aria-label="Context Menu"] hover-button. Context menu items: Sort Ascending By, Sort Descending By, Include, Exclude, Dynamic Selection, Selection Required, Unset Filter, Sync Selections Across Pages, Display Attribute Forms, Display Style, Allow Multiple Selections, Limit Element Source, Edit Targets..., Show Title Bar, Hide Context Menu, Duplicate, Copy to, Format, Copy Formatting, Paste Formatting, Delete, Advanced Options. 'Copy to' confirmed present.
## E/V FilterBox 'Copy to' submenu enumerates all same-chapter pages and cross-chapter destinations (8 chapter names + New Page + New Chapter) on 1.1 Page · Auto

```text
document.querySelector('.mstrmojo-FilterBox').querySelector('[aria-label="Context Menu"]').click(); // then hover menuitem 'Copy to'
```

Why: Confirms Copy to is fully wired for non-action (page-level) E/V FilterBox selectors in 26.07, with complete destination enumeration including New Page and cross-chapter options
Evidence: Opened Context Menu hover-button on S1_1 (E/V FilterBox, page-level, 1.1 Page · Auto) via [aria-label='Context Menu'] button. Hovered 'Copy to' menuitem to expand submenu. Submenu listed: 1.2 Panel · Auto, 1.3 Page · Freeform Layout, 1.4 Panel · Freeform Layout, New Page (same-chapter pages); Attribute / Metric Selector, Panel Selector, Parameter Selector, Selector in Information Window, Selector in Selector Panel, Group Copy To, Group Move To, New Chapter (cross-chapter destinations). No JS exceptions observed.
## E/V FilterBox inside a Panel Stack child panel exposes 'Copy to' with ONLY 'New Panel' as destination — destination list is correctly scoped to panel-stack context

```text
const allFBs = document.querySelectorAll('.mstrmojo-FilterBox'); const visibleFB = Array.from(allFBs).find(fb => { const r = fb.getBoundingClientRect(); return r.width > 0 && r.height > 0; }); visibleFB.querySelector(':scope > [aria-label="Context Menu"]').click(); // then hover Copy to → submenu shows only 'New Panel'
```

Why: Confirms that Copy to is NOT absent for panel-stack child selectors (contrast with AM Selector in Selector Panel which has no Copy to). The destination list is panel-context-aware: only 'New Panel' appears, not page/chapter destinations. This is the expected correct behavior and closes the defect 5983+5979 watch.
Evidence: Opened Context Menu hover button on S1_2 (E/V FilterBox inside Panel 1 of Panel Stack 1, page 1.2 Panel Auto, QA-BCED4819-TestBench). Copy to submenu showed exactly one destination: 'New Panel'. No page-level or chapter-level destinations were offered. No JS exceptions. The visible FilterBox is the second .mstrmojo-FilterBox in the DOM (index 1, rect {x:489, y:121, w:609, h:42}); the first has 0-dim because it is inside the hidden panel stack backing DOM. Context Menu accessed via [aria-label='Context Menu'] hover button (direct child of visible FilterBox, not LAYERS panel).
## Copy Group on the same page is exposed as group-menu 'Duplicate' (Copy to submenu lists ONLY other pages/panels/chapters, never 'This Page'); the copy path captures each source member's box via getSelfBoxConfig() into _preservedLayout before insertion.

```text
_preservedLayout shape: {fixed, height:'pct|px', hidden, k:<memberKey>, l, left:'pct|px', rk:<parentKey>, t:'flc', top:'pct|px', width:'pct|px', zIndex}. Engine probe: wrap the proto owning getSelfBoxConfig in window.mstrmojo.all; one prototype owns it (proto depth 1). Group node selector for context menu: right-click the LAYERS-panel 'Group' SPAN.
```

Why: Confirms the BCED-4819 _preservedLayout/getSelfBoxConfig engine contract for whole-group copy, documents that same-page copy == Duplicate (no 'This Page' in Copy to), and gives a reusable instrumentation recipe + the _preservedLayout schema for future engine-level checks.
Evidence: On TestBench page 7.1 (Group Copy To chapter), selected freeform group G7_1 (5 members: HTML Container/Text/Image/Visualization + Region selector). Wrapped the single mstrmojo prototype that owns getSelfBoxConfig() with a call recorder, then invoked group context-menu Duplicate. Recorded exactly 5 getSelfBoxConfig() calls; afterwards 5 model objects carried a populated _preservedLayout. The set of member keys getSelfBoxConfig() was called on === the set of members with _preservedLayout (callsEqualPreserved:true), each call's self.k === its result.k, and all 5 captured geometries were distinct (distinctGeomCount:5).
## E/V FilterBox selector Copy to is only accessible via hover Context Menu button, NOT canvas right-click or LAYERS right-click

```text
playwright-cli hover e870 (group 'Region,'); then playwright-cli click e1010 (button 'Context Menu'); then playwright-cli click e1253 (menuitem 'Copy to'); then playwright-cli click e1289 (menuitem 'New Page')
```

Why: Canvas and LAYERS right-click on E/V FilterBox selector both omit Copy to — only the hover-revealed Context Menu button provides the full menu. Future scenarios testing Copy to on selectors must use the Context Menu hover button, not right-click.
Evidence: On page 1.1 Page Auto, right-clicking the E/V FilterBox (Region) on the canvas shows only Format/Copy Formatting/Paste Formatting/Edit Targets. Same LAYERS right-click shows Format/Copy Formatting/Paste Formatting/Delete. The hover Context Menu button (button 'Context Menu' [ref appears on hover]) exposes the full menu including Duplicate, Copy to with submenu destinations (1.2 Panel Auto, 1.3 Page Freeform, 1.4 Panel Freeform, New Page, Attribute/Metric Selector, Panel Selector, etc).
## Selector Copy to -> New Page Undo is atomic: ONE undo removes the copy and new page entirely; source selector remains intact

```text
document.querySelector('.item.btn.undo').click() // 1 undo sufficient; page count 27->26
```

Why: Confirms Undo behavior for single-unit (E/V FilterBox) Copy to New Page: atomic 1-step undo, matches Copy Group -> New Page undo behavior from scenario-106. Future undo-count assertions for selector Copy to New Page should expect exactly 1 undo.
Evidence: scenario-109: Triggered Copy to -> New Page on E/V FilterBox selector S1_1 (Region filter, page 1.1 Page Auto). Page count went 26->27 (new Page 1 appeared under Element/Value Filter chapter). ONE .item.btn.undo click removed Page 1 entirely, restored count to 26, and left source 1.1 Page Auto with Region selector fully intact (All/Northeast/Web options present).
## FilterSummaryPanel resize handle only renders after pinning the expanded panel; handle exposes a full ARIA separator contract with 20px arrow-key step.

```text
.mstrd-FilterSummaryPanel-resizeHandle[role=separator][aria-orientation=horizontal][tabindex=0][aria-label='Resize filter summary panel'][aria-valuenow][aria-valuemin=98][aria-valuemax=520]
```

Why: Accessibility scenarios must pin before probing the handle; ArrowUp decrements aria-valuenow by 20, ArrowDown increments by 20 (verified 490->470->490). aria-valuemin reads 98 on this 26.07 build.
Evidence: On R02_Big Amount of Filters, the resize handle (.mstrd-FilterSummaryPanel-resizeHandle) is NOT rendered until the filter summary panel is PINNED. Workflow: click .mstrd-FilterSummaryBar-viewAll to expand the panel; the pin button (.mstrd-FilterSummaryPanel-pinButton, aria-label 'Pin', aria-pressed false) appears in the expanded panel; clicking it flips to aria-label 'Unpin', aria-pressed true, and only then does the resize handle appear.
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

> **All five subtypes verified insertable in 26.07** (BCED-4819 discovery, tec-l-1183620). The three formerly "TBD (future)" subtypes (Attribute/Metric, Panel, Parameter) are live, insertable widgets — see [./selector-catalog/advanced-subtypes.md](./selector-catalog/advanced-subtypes.md). Each is a `.mstrmojo-FilterBox` flavor carrying the **same** `.mstrmojo-Button.btn-select-targets` as Element/Value Filter, so the [canonical 3-step target-bind flow](#target-binding--the-canonical-3-step-flow) applies unchanged.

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

## Product gaps confirmed in Library 26.07

These are **product limits**, not tool problems — fixtures that require them must either re-scope or be filed as defects. Document them upfront for any "selector subtype coverage" plan.

- **Legend Selector target binding is gated.** Inserting a Legend Selector and entering Select-Target mode via `.global-legend-btn-select-targets` keeps `Apply` permanently `disabled` regardless of target gesture (pixel-click, LAYERS-row click, drag-metric-onto-body — all attempted, all refused). Target vizes get an `inactive no-menu` class during select-target mode but never gain a TARGET tag. Likely tied to a chart-subtype eligibility check; not yet fully diagnosed. Prefer **[vis-as-filter via kebab](./selector-catalog/vis-as-filter.md)** when functional binding is required.
- **No Date / Calendar style** in the Element/Value Filter Style dropdown for attribute-bound filters, even when the attribute is named `Year` / `Month`. The 8 listed styles above are exhaustive.
- **No Navigation Action selector widget** anywhere on the Insert toolbar or in the Filter submenu. The closest analog is the vis-as-filter mechanism above (requires a data-bound viz, not a standalone navigation button).
- **No Transaction selector widget** — not on the toolbar, not in the Filter submenu, not in the Visualization gallery. Transaction services were a BI Web Document-era feature; Library 26.07 Dashboard surface does not expose them.
- **E/V Filter and Panel Selector expose no per-control visual Format UI.** Their Format pane (Context Menu `Format`, body right-click `Format`, and FORMAT menubar `Format Selected Container` all route to the same place) shows **only `Style`** (Link Bar / Button Bar / etc.) **+ selection options** (Allow multiple selections, Make all items same width, Context for Auto) — **no font / text-colour / border / fill controls** (a `[class*=font],[class*=color],[class*=border],[class*=fill]` scan of the left pane returns `[]`). Any "modify the selector's font/colour/border/fill" fixture is **unexecutable** for these subtypes; the only format-like property is `Style`. **Re-scope** such a step to Style+Selections (preserved across Duplicate/Copy To), and mark a pure format-preserve fixture **BLOCKED** (product/spec gap), not FAIL. (AM Selectors and Parameter Selectors **do** expose Text-and-Form formatting — see [./selector-catalog/relocation.md](./selector-catalog/relocation.md) § "Format-preserve".)
- **An AM Selector inside a Selector Panel has no "Copy to" / "Move to".** Its Context Menu offers only in-place `Duplicate` (`Unset Selector | Display Style | Allow Multiple Selections | Edit Targets | Show Title Bar | Hide Context Menu | Duplicate | Format | Copy/Paste Formatting | Delete | z-order`); neither the body right-click, the LAYERS-node right-click, nor `Cmd/Ctrl+C/V` relocate it. The operation demonstrably **exists at page level** — the sibling grid viz's `Visualization Options` kebab carries `Copy to ▸ New Panel` and `Move to` — so this is missing widget-level wiring, not a missing capability. Mark such selector Copy-To/Move-To scenarios **BLOCKED**, not FAIL.

**Why this matters:** any fixture spec'ing "N selector subtypes" or "7-subtype coverage" should be reframed as "up to 9 distinct Element/Value Filter Styles (8 attribute + 1 metric default Slider) + 4 future Filter-submenu subtypes" — not "N distinct widget types". The matrix differs from BI Web Documents, where date pickers and navigation actions exist.
