**Purpose:** Library 26.07 selector reference (entry point) — the 5 Filter-submenu subtypes, per-subtype DOM classes, Style picker inventory, the canonical source-binding and target-binding flows, FilterBox deletion, and the product gaps confirmed in 26.07. Deeper sub-topics (advanced subtypes, relocation/copy, vis-as-filter) live in [./selector-catalog/](./selector-catalog/).
**Related:** [./selector-catalog/](./selector-catalog/) (sub-topics — read [./selector-catalog/README.md](./selector-catalog/README.md)), [./dashboard-authoring/README.md](./dashboard-authoring/README.md), [./dashboard-authoring/groups.md](./dashboard-authoring/groups.md), [./dashboard-authoring/insert-toolbar.md](./dashboard-authoring/insert-toolbar.md), [./filter-panel.md](./filter-panel.md), [./search-box-selector.md](./search-box-selector.md), [../_shared/selector-recipe.md](../_shared/selector-recipe.md), [../_shared/drag-drop-failure.md](../_shared/drag-drop-failure.md)

> Library filter widgets all insert from the same Insert-toolbar entry (`data-feature-id="authoring-toolbar-filter"`, idx ≈ 12) but produce **different DOM shapes** by subtype — any inventory query assuming `.mstrmojo-FilterBox` covers all selectors will undercount.
> **Advanced topics in [./selector-catalog/](./selector-catalog/):** advanced-subtype bind flows ([advanced-subtypes.md](./selector-catalog/advanced-subtypes.md)), Duplicate / Copy To / Move + format/target preservation ([relocation.md](./selector-catalog/relocation.md)), regular viz as filter source ([vis-as-filter.md](./selector-catalog/vis-as-filter.md)). This file: 5-subtype map, source-bind, Style picker, 3-step target-bind, deletion, product gaps.

## Insert menu — 5 subtypes from the Filter submenu

Toolbar idx ≈ 12. First click opens a submenu; pick via `a.mstrmojo-ui-Menu-item` matched by `textContent.trim()`.

```bash
playwright-cli --raw eval '() => document.querySelector("[data-feature-id=\"authoring-toolbar-filter\"]").click()'
sleep 1
playwright-cli --raw eval '() => Array.from(document.querySelectorAll("a.mstrmojo-ui-Menu-item")).find(e => e.offsetHeight > 0 && e.textContent.trim() === "Element / Value Filter").click()'
```

Submenu order, exact label, inserted DOM:

| Submenu label | Inserted DOM class | Select Target button class | Has source binding |
|---|---|---|---|
| `Element / Value Filter` | `.mstrmojo-FilterBox` | `.mstrmojo-Button.btn-select-targets` | YES — drag attribute (ic12) or metric (ic4) |
| `Attribute / Metric Selector` | `.mstrmojo-FilterBox.mstrmojo-AMSelectorBox` (`overlay horizontal`) | `.mstrmojo-Button.btn-select-targets` | derived — needs a data-bound target viz on the page first (see Gotcha) |
| `Legend Selector` | `.mstrmojo-VIBox` (header text "Legend Selector 1") | `.mstrmojo-Button.global-legend-btn-select-targets` | NO — derived from targets |
| `Panel Selector` | `.mstrmojo-FilterBox.mstrmojo-PanelSelectorBox.mstrmojo-LinkBar` | `.mstrmojo-Button.btn-select-targets` | auto — associates with nearest Panel Stack |
| `Parameter Selector` | `.mstrmojo-FilterBox.mstrmojo-ParameterSelectorBox` (menu item `.insertParameterSelector`) | `.mstrmojo-Button.btn-select-targets` | derived from bound parameter/variable |

> **All five verified insertable in 26.07** (BCED-4819, tec-l-1183620). The three formerly "TBD" subtypes (Attribute/Metric, Panel, Parameter) are live widgets — see [./selector-catalog/advanced-subtypes.md](./selector-catalog/advanced-subtypes.md). Each is a `.mstrmojo-FilterBox` flavor carrying the **same** `.mstrmojo-Button.btn-select-targets`, so the [3-step target-bind](#target-binding--the-canonical-3-step-flow) applies unchanged.

Compound inventory across selector types:

```bash
playwright-cli --raw eval '() => ({
  elementValueFilters: document.querySelectorAll(".mstrmojo-FilterBox").length,
  legendSelectors: Array.from(document.querySelectorAll(".mstrmojo-VIBox")).filter(v => v.querySelector(".global-legend-btn-select-targets")).length
})'
```

## Source binding — pixel-mouse drag is canonical

Element/Value Filter source-binding is **drag-drop only** — no kebab/right-click "Add Attribute". Drag dataset row (`.mstrmojo-VIUnitList .item.unit`, matched by `textContent.trim() === "<AttrName>"`) onto the FilterBox.

**Attempt order — only path 3 works:**

1. `playwright-cli drag <sourceRef> <targetRef>` → rejected, "Drag objects here." remains.
2. Dispatched `DragEvent("dragstart"/...)` with `DataTransfer()` → also rejected.
3. **Pixel-mouse** — `mousemove src; mousedown; mousemove +50px (trigger dragstart); mousemove target; mouseup`. Real OS-level pointer events go through the mstrmojo handler.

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

**Pixel-mouse first:** `drag` and dispatched DragEvents BOTH fail first (≈30s wasted each). Same rule as [`../_shared/drag-drop-failure.md`](../_shared/drag-drop-failure.md), but in 26.07 pixel-mouse is **first choice**, not fallback.

**Verify bound** — text changes `Drag objects here.` → `<AttrName>Select Target(All)<element1>...TargetSource`, Format-pane header becomes the attribute name:

```bash
playwright-cli --raw eval '() => ({ bound: !document.querySelector(".mstrmojo-FilterBox")?.textContent?.includes("Drag objects here") })'
```

## Style picker inventory (Element/Value Filter)

Open Style dropdown via the Format-pane select once a filter is selected:

```bash
playwright-cli --raw eval '() => document.querySelector(".mstr-editor-select .ant-select-selector").click()'
playwright-cli --raw eval '() => Array.from(document.querySelectorAll(".ant-select-item-option")).filter(e => e.offsetHeight > 0).map(o => o.textContent.trim())'
```

**Attribute-bound (ic12) — exactly 8 styles, dropdown order:** Check Boxes, Slider, Search Box, **Link Bar** (default on attribute bind), Button Bar, Radio Buttons, Drop-down, List Box. **Metric-bound (ic4)** auto-default to **Slider**; full metric Style list not yet enumerated (minimal verified: `Slider`).

## Target binding — the canonical 3-step flow

After source bind, the filter is unconfigured for targets — `Library does NOT auto-target on-page vizes` for Element/Value Filter in 26.07 (supersedes earlier "auto-default" rumor; verify via has-targets indicator below).

```bash
# 1. Click the filter to select it, then click the real Select Target button.
#    Find the button by CLASS, not text — two "Select Target" surfaces exist (see Gotcha).
playwright-cli --raw eval '() => {
  const btn = document.querySelector(".mstrmojo-Button.btn-select-targets");
  const r = btn.getBoundingClientRect();
  return { x: Math.round(r.x + r.width/2), y: Math.round(r.y + r.height/2) };
}'
# Pixel-mouse click the returned coords (framework `.click()` on Format-pane overlay does NOT actuate).

# 2. For each target viz, pixel-click on its canvas. Click toggles the viz to TARGET.
#    Clicks accumulate — Ctrl/Shift NOT required for multi-target.

# 3. Commit via Apply
playwright-cli --raw eval '() => Array.from(document.querySelectorAll("div.mstrmojo-Button")).find(b => b.offsetHeight > 0 && b.textContent.trim() === "Apply" && !b.className.includes("disabled")).click()'
```

### Gotcha: two "Select Target" surfaces, same text

`textContent.trim() === "Select Target"` matches a **wide invisible Format-pane overlay** (`.ctrlOverlay.or-h.ghost-short.ghost-hide-title.ghost-hide-desc.ghost-grey`) that only opens the Format pane — clicking it does NOT enter Select Target mode. The real button is `.mstrmojo-Button.mstrmojo-WebButton.hot.btn-select-targets`. **Always select by class, not text.**

### Has-targets indicator (persists across save + reload)

After `Apply` commits, `.btn-select-targets` is **removed from the DOM** (not hidden). Canonical "filter has ≥1 explicit target" signal in view + edit mode:

```bash
playwright-cli --raw eval '() => ({
  filtersCount:     Array.from(document.querySelectorAll(".mstrmojo-FilterBox")).filter(v => v.offsetHeight > 0).length,
  filtersWithTargets:    Array.from(document.querySelectorAll(".mstrmojo-FilterBox")).filter(v => v.offsetHeight > 0 && !v.querySelector(".btn-select-targets")).length,
  filtersWithoutTargets: Array.from(document.querySelectorAll(".mstrmojo-FilterBox")).filter(v => v.offsetHeight > 0 &&  v.querySelector(".btn-select-targets")).length
})'
```

## Deletion / relocation — FilterBox hover-button Context Menu

Unlike `.mstrmojo-VIBox` (Delete via Visualization-Options kebab + Delete key), `FilterBox`:

- body/canvas right-click shows only `Format / Copy Formatting / Paste Formatting` — **no Delete, no Copy to**.
- LAYERS right-click shows `Format / Copy Formatting / Paste Formatting / Delete` — **no Copy to**.
- Keyboard Delete (dispatched KeyboardEvent) does **not** remove the widget.
- Reliable Delete/full-menu path = **`[aria-label="Context Menu"]` hover-button**, direct child of the FilterBox (NOT inner workspace); `.click()` works on it. Same pattern expected on Text widgets and any non-viz `UnitContainer-root` widget.

```bash
playwright-cli --raw eval '() => {
  const fb = document.querySelector(".mstrmojo-FilterBox");
  const btn = fb.querySelector(":scope > [aria-label=\"Context Menu\"]");
  btn.click();
}'
sleep 1
playwright-cli --raw eval '() => Array.from(document.querySelectorAll(".mstrmojo-ui-Menu-item")).find(e => e.offsetHeight > 0 && e.textContent.trim() === "Delete").click()'
```

### E/V FilterBox "Copy to" via hover Context Menu (26.07) — see [./selector-catalog/relocation.md](./selector-catalog/relocation.md)

- **Copy to is exposed only via the `[aria-label="Context Menu"]` hover-button**, NOT canvas right-click, NOT LAYERS right-click (both omit it). Full hover menu: Sort Ascending/Descending By, Include, Exclude, Dynamic Selection, Selection Required, Unset Filter, Sync Selections Across Pages, Display Attribute Forms, Display Style, Allow Multiple Selections, Limit Element Source, Edit Targets…, Show Title Bar, Hide Context Menu, Duplicate, **Copy to**, Format, Copy/Paste Formatting, Delete, Advanced Options. (Scn-16 PASS; for the Region selector: `hover` group → `click` Context Menu button → `click` Copy to → `click` New Page.)
- **Destination list is context-scoped.** Page-level E/V FilterBox on `1.1 Page · Auto`: same-chapter pages (`1.2 Panel · Auto`, `1.3 Page · Freeform`, `1.4 Panel · Freeform`, New Page) + cross-chapter (Attribute / Metric Selector, Panel Selector, Parameter Selector, Selector in Information Window, Selector in Selector Panel, Group Copy To, Group Move To, New Chapter). FilterBox **inside a Panel-Stack child panel** offers ONLY `New Panel` (correctly scoped — closes 5983+5979 watch). For panel-stack child, pick the **visible** FilterBox (first `.mstrmojo-FilterBox` is 0-dim hidden backing DOM):

```text
const allFBs = document.querySelectorAll('.mstrmojo-FilterBox'); const visibleFB = Array.from(allFBs).find(fb => { const r = fb.getBoundingClientRect(); return r.width > 0 && r.height > 0; }); visibleFB.querySelector(':scope > [aria-label="Context Menu"]').click(); // then hover Copy to → submenu shows only 'New Panel'
```

- **Same-page copy == Duplicate.** Copy to never lists "This Page". Whole-group copy path captures each member's box via `getSelfBoxConfig()` into `_preservedLayout` before insertion. Group node for context menu = right-click the LAYERS-panel `Group` SPAN. `_preservedLayout` shape: `{fixed, height:'pct|px', hidden, k:<memberKey>, l, left:'pct|px', rk:<parentKey>, t:'flc', top:'pct|px', width:'pct|px', zIndex}`. Engine probe: wrap the one mstrmojo prototype (proto depth 1) owning `getSelfBoxConfig` with a call recorder; group Duplicate of a 5-member freeform group → exactly 5 calls, 5 populated `_preservedLayout`, member-key sets equal, geometries distinct.
- **Undo is atomic** for single-unit (E/V FilterBox) Copy to → New Page: ONE undo removes copy + new page, source intact. Matches Copy-Group→New-Page (scn-106). `document.querySelector('.item.btn.undo').click()` — page count 27→26.

## Product gaps confirmed in Library 26.07

These are **product limits**, not tool problems — fixtures needing them must re-scope or be filed as defects.

- **Legend Selector target binding is gated.** Entering Select-Target via `.global-legend-btn-select-targets` keeps `Apply` permanently `disabled` for every gesture (pixel-click, LAYERS-row click, drag-metric-onto-body — all refused); target vizes get `inactive no-menu` but never a TARGET tag. Likely chart-subtype eligibility check. Prefer **[vis-as-filter via kebab](./selector-catalog/vis-as-filter.md)** when functional binding is required.
- **No Date / Calendar style** in the E/V Filter Style dropdown for attribute-bound filters, even for `Year`/`Month`. The 8 styles are exhaustive.
- **No Navigation Action selector widget** anywhere on Insert toolbar or Filter submenu. Closest analog is vis-as-filter (requires a data-bound viz, not a standalone button).
- **No Transaction selector widget** — not on toolbar, Filter submenu, or Visualization gallery. BI Web Document-era only; not exposed on the 26.07 Dashboard surface.
- **E/V Filter and Panel Selector expose no per-control visual Format UI.** Their Format pane (Context Menu `Format`, body right-click `Format`, FORMAT menubar `Format Selected Container` — all the same place) shows **only `Style`** + selection options (Allow multiple selections, Make all items same width, Context for Auto) — **no font/text-colour/border/fill** (`[class*=font],[class*=color],[class*=border],[class*=fill]` scan returns `[]`). Re-scope font/colour/border/fill fixtures to Style+Selections (preserved across Duplicate/Copy To); mark a pure format-preserve fixture **BLOCKED** (product/spec gap), not FAIL. (AM Selectors and Parameter Selectors **do** expose Text-and-Form formatting — see [./selector-catalog/relocation.md](./selector-catalog/relocation.md) § "Format-preserve".)
- **AM Selector inside a Selector Panel has no "Copy to" / "Move to".** Context Menu offers only in-place `Duplicate` (Unset Selector | Display Style | Allow Multiple Selections | Edit Targets | Show Title Bar | Hide Context Menu | Duplicate | Format | Copy/Paste Formatting | Delete | z-order); body right-click, LAYERS-node right-click, and `Cmd/Ctrl+C/V` all fail to relocate. Operation **exists at page level** (sibling grid viz's `Visualization Options` kebab has `Copy to ▸ New Panel` + `Move to`) — missing widget-level wiring, not a missing capability. Mark such selector Copy-To/Move-To scenarios **BLOCKED**, not FAIL.

**Why this matters:** any fixture spec'ing "N selector subtypes" / "7-subtype coverage" should be reframed as "up to 9 distinct E/V Filter Styles (8 attribute + 1 metric default Slider) + 4 Filter-submenu subtypes" — not "N distinct widget types". Differs from BI Web Documents (which have date pickers + navigation actions).

## FilterSummaryPanel resize handle only renders after pinning the expanded panel; handle exposes a full ARIA separator contract with 20px arrow-key step.

```text
.mstrd-FilterSummaryPanel-resizeHandle[role=separator][aria-orientation=horizontal][tabindex=0][aria-label='Resize filter summary panel'][aria-valuenow][aria-valuemin=98][aria-valuemax=520]
```

Evidence: On R02_Big Amount of Filters, the resize handle (.mstrd-FilterSummaryPanel-resizeHandle) is NOT rendered until the filter summary panel is PINNED. Workflow: click .mstrd-FilterSummaryBar-viewAll to expand the panel; the pin button (.mstrd-FilterSummaryPanel-pinButton, aria-label 'Pin', aria-pressed false) appears in the expanded panel; clicking it flips to aria-label 'Unpin', aria-pressed true, and only then does the resize handle appear.
## On a row-axis metric grid, the quick-sort / Advanced Sort menu entries hang off the metric NAME cell (col-id=1), NOT the metric VALUE cell (col-id=2) - right-clicking the value cell gives Drill/Number Format/Copy Cell only and yields a false UI_CONTROL_ABSENT for sort.

```text
// Row-axis metric grid: right-click the metric NAME cell, not the value cell.
playwright-cli click '.ag-row[row-id="5"] .ag-cell[col-id="1"]' right   // -> sort block appears
// value cell '.ag-cell[col-id="2"]' right-click -> NO sort entries in DOM at all
// sort entries are icon-only (empty innerText) -> select by CLASS:
document.querySelectorAll('[class*=mnu--xtab-sort-asc],[class*=mnu--xtab-sort-desc]')
```

Evidence: Fixture RPT_RowMetricAllDataTypes (metrics on the ROW axis), Library report authoring editor, grid = .ag-root[1] (index 0 is the ALL OBJECTS panel). Right-click on the metric VALUE cell '.ag-row[row-id="5"] .ag-cell[col-id="2"]' (7/17/26) yielded a menu with ONLY mnu--xtab-drill, mnu--xtab-cp-cell, mnu--xtab-cp-cell-header and Number Format - querying [class*=mnu--xtab-sort-asc], [class*=mnu--xtab-sort-desc], [class*=sort-within], [class*=adv-sort] returned EMPTY ARRAYS (absent from the DOM entirely, not merely hidden). Right-click on the metric NAME cell in the same row '.ag-row[row-id="5"] .ag-cell[col-id="1"]' (BCIN8337_Date) surfaced the full sort block: mnu--xtab-sort-asc (h:26, enabled), mnu--xtab-sort-desc (h:26, enabled), mnu--xtab-sort-all 'Sort All Values (Default)', mnu--xtab-sort-within 'Sort Within', mnu--xtab-sort-adv 'Advanced Sort ...'.
## On metric-position=top crosstab grids the metric header is a .ag-header-group-cell; the leaf .ag-header-cell under it is the ATTRIBUTE element (e.g. a Year value). Right-clicking the leaf yields the attribute menu with NO 'Advanced Sort ...' - a false 'Advanced Sort absent' verdict. Always right-click the header GROUP cell for metric-header operations.

```text
// metric header on metric-on-top grids = .ag-header-group-cell, NOT the leaf .ag-header-cell
// col-id is NOT page-unique across sibling grids - scope with :has() on a unique leaf col-id
const sel = '.ag-root:has(.ag-header-cell[col-id="0airlineName7"]) .ag-header-group-cell[col-id="1_0"]';
document.querySelectorAll(sel).length; // 1 -> safe target
// then: playwright-cli click '<sel>' right   (verb is `click <t> right`, NOT `rightclick`)
```

Evidence: an earlier run scenario-19 dashboard lane, page 'attr and metric in col - top' (W8E44222BADC04C87B1C3283257A87284--K46) on Advanced Sort Test Dashboard. Right-clicking leaf .ag-header-cell[col-id=flightsCancelled120118] (visually under the 'Flights Cancelled' metric) returned a 9-item ATTRIBUTE menu: Keep Only / Exclude / Drill / Freeze / Hide Column - advSortPresent:false. Right-clicking .ag-header-group-cell[col-id=1_0] (innerText 'Flights Cancelled') on the SAME grid returned Advanced Sort ... / Freeze / Hide Column / Show Totals / Replace With - advSortPresent:true.
## A grid whose column axis holds ONLY the Metrics placeholder is a DEGENERATE oracle for Advanced Sort L1 metric dedup: each metric has exactly one row-context, so L1 counts metrics correctly even with no dedup logic. A pass there is indistinguishable from a real one. Use a grid with an attribute on the column axis (metric GUID repeats) to actually exercise dedup - read-only, no authoring needed.

```text
// non-degenerate dedup oracle, read-only, on Advanced Sort Test Dashboard:
//   page W8E44222BADC04C87B1C3283257A87284--K46 ('attr and metric in col - top')
//   grid identified by header content: groups include 'Flights Cancelled' + 'Avg Delay (min)', cells include 'Airline Name'
//   cols = Metrics > Year  => each metric repeats once per Year
// expect: L1 (.mstr-advanced-sort-metricSelect) == 2 distinct metrics
//         L2 (.mstr-advanced-sort-rowContextSelect) == 3 row-contexts for one metric
const list = portal.querySelector('[role=listbox]') || portal;
list.scrollHeight === list.clientHeight; // licenses 'not virtualized, nothing hidden'
```

Evidence: an earlier run scenario-19. On K53--K46 ('only metric in col', cols = Metrics only) the 2-metric grid's Advanced Sort L1 listed exactly 2 metrics, but L2 (.mstr-advanced-sort-rowContextSelect) returned only 1 row-context ('Flights Cancelled') -> L1=2 is guaranteed regardless of dedup logic. On W8E44222BADC04C87B1C3283257A87284--K46 ('col - top', cols = Metrics > Year) the 2-metric grid repeated each metric 3x in headers, L2 returned 3 row-contexts (2011/2010/2009), and L1 still listed each metric exactly once.
## playwright-cli has NO `navigate` verb - it is `goto`; the unknown verb exits 1 and silently leaves the page on the previous object, so a piped call fakes a successful navigation and you test the wrong object.

```text
# WRONG - exits 1, page never moves, error swallowed when piped:
#   playwright-cli navigate "$URL" 2>&1 | tail -5
# RIGHT:
playwright-cli goto "$URL"
sleep 15
# ALWAYS confirm you actually arrived before asserting anything:
playwright-cli eval "JSON.stringify({url:location.href,title:document.title})"
```

Evidence: In lane qa-an earlier run-w3, `playwright-cli navigate <url>` printed the global-options help blob and exited 1 (unknown command) while leaving location.href on the PREVIOUS object. Verified: `playwright-cli navigate https://example.com >/dev/null 2>&1; echo $?` -> 1, and a follow-up eval of location.href still returned the prior page BFC91D3B95413E4A67FBEE86BD531A80/K53--K46/edit. The correct verb is `goto <url>` (per `playwright-cli --help`: 'goto <url>  navigate to a url').
## mstr-rc-base-select comboboxes (e.g. Advanced Sort 'Sort by') only open after a pointer sequence that INCLUDES the hover phase — pointerdown/click alone silently no-ops and yields a false 'no options' reading

```text
const inp = document.querySelector('.mstr-advanced-sort-metricSelect input[role=combobox]');
const rc = inp.getBoundingClientRect();
const o = {bubbles:true, cancelable:true, composed:true, clientX:rc.x+rc.width/2, clientY:rc.y+rc.height/2, view:window, pointerId:1, isPrimary:true, button:0, buttons:1};
inp.focus();
inp.dispatchEvent(new PointerEvent('pointerover', o));
inp.dispatchEvent(new PointerEvent('pointerenter', o));
inp.dispatchEvent(new MouseEvent('mouseover', o));
inp.dispatchEvent(new PointerEvent('pointerdown', o));
inp.dispatchEvent(new MouseEvent('mousedown', o));
inp.dispatchEvent(new PointerEvent('pointerup', {...o, buttons:0}));
inp.dispatchEvent(new MouseEvent('mouseup', {...o, buttons:0}));
inp.dispatchEvent(new MouseEvent('click', {...o, buttons:0}));
// now: inp.getAttribute('aria-expanded') === 'true', aria-controls resolves
const box = document.getElementById(inp.getAttribute('aria-controls'));
const options = [...box.querySelectorAll('li,[role=option]')].map(o => o.innerText.trim());
// ALWAYS check virtualization before concluding an option is absent:
// box.scrollHeight > box.clientHeight  => list is virtualized, scroll before asserting
```

Evidence: In the Advanced Sort editor (.mstrmojo-AdvancedSortEditorReact) on RPT_RowMetricAllDataTypes, the L1 'Sort by' control .mstr-advanced-sort-metricSelect is a readonly input[role=combobox][aria-haspopup=listbox]. playwright-cli click does nothing, and a bare pointerdown/mousedown/click sequence also left aria-expanded=false with aria-controls=null and NO .mstr-rc-base-dropdown portal in the DOM. Adding the hover-phase events (pointerover/pointerenter/mouseover) plus explicit .focus() and correct buttons bitmask flipped aria-expanded to true and resolved aria-controls to ':r1:', after which document.getElementById(':r1:') enumerated the options. Verified twice in one session.
## playwright-cli screenshot silently closes React .mstr-rc-base-dropdown portals (Advanced Sort L1/L2 selects) before capture, so the dropdown never appears in the image - and the PNG can be byte-identical to a pre-dropdown shot, making a screenshot named as dropdown evidence a FALSE POSITIVE. Legacy mstrmojo mnu--* menus are unaffected and DO capture.

```text
// Do NOT trust a screenshot as evidence that a .mstr-rc-base-dropdown was open.
// Evidence the option list via DOM eval instead:
const dd=document.querySelector('.mstr-rc-base-dropdown');
JSON.stringify({h:dd.offsetHeight,scrollH:dd.scrollHeight,virtualized:dd.scrollHeight>dd.offsetHeight+2,
  options:[...new Set(Array.from(dd.querySelectorAll('[role=option],li,[class*=option],[class*=item]')).map(o=>o.innerText.trim()).filter(Boolean))]});
// Cheap integrity check on any screenshot pair that should differ:  md5 shotA.png shotB.png
```

Evidence: Library report authoring, Advanced Sort modal (.mstrmojo-AdvancedSortEditorReact). DOM eval confirmed the L1 'Sort by' portal open with 2 options ('Category (ID)','Category (DESC)', scrollHeight 64 == offsetHeight 64). A playwright-cli screenshot taken immediately after produced an image BYTE-IDENTICAL (md5 f04c5ae36ebfc77bab6dd54b88bb92be) to one taken BEFORE the dropdown was ever opened - i.e. the dropdown is absent from the capture. Control 1: a screenshot of the modal-closed state produced a different md5 (4ac1479a...), so the screenshot command is NOT stale. Control 2: a legacy mstrmojo menu (mnu--xtab-sort-asc) SURVIVED a screenshot (re-queried offsetHeight>0 == true after capture) and yielded a distinct md5 (94a614eb...). So the effect is specific to the React body-level portal, not to screenshots generally.
## On React .mstr-rc-base-dropdown [role=option] nodes, Playwright's :text-is() can exit 0 yet silently fail to commit the selection; :has-text() commits reliably.

```text
# WORKS — commits the selection:
playwright-cli click '.mstr-advanced-sort-sortSelect-dropdown [role="option"]:has-text("Ascending")'
# SILENT NO-OP — exits 0, value unchanged, portal stays open:
playwright-cli click '.mstr-advanced-sort-sortSelect-dropdown [role="option"]:text-is("Ascending")'
# Always re-read the modal input to confirm the commit:
playwright-cli eval "(document.querySelectorAll('.mstr-advanced-sort-item')[0].querySelector('.mstr-advanced-sort-sortSelect input')||{}).value"
```

Evidence: Restoring the Advanced Sort direction to Ascending: `playwright-cli click '.mstr-advanced-sort-sortSelect-dropdown [role="option"]:text-is("Ascending")'` exited 0 with NO error and NO 'does not match any elements' message, but the modal input still read 'Descending' and the portal stayed open (portalsOpen=1) — the selection silently did not commit. Re-running the identical step with `:has-text("Ascending")` committed immediately (slot1Dir='Ascending', portalsOpen=0). Portal state was verified first: exactly 1 visible .mstr-advanced-sort-sortSelect-dropdown, both options visible, innerText exactly "Ascending"/"Descending" (JSON.stringify-confirmed, no stray whitespace) — so this is NOT a stale/hidden-duplicate portal and NOT a text-mismatch.
