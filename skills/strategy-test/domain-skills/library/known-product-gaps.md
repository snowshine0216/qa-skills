**Purpose:** Known MicroStrategy 26.07 product gaps — the executor contract for a scenario that hits one (confirm hint only, then stop), so a real product limit is never misreported as a test defect.
**Related:** [./selector-catalog.md](./selector-catalog.md), [../../SKILL.md](../../SKILL.md)

> **Paired source (structured catalog):** `skills/qa-browser-test/scripts/lib/knownProductGaps.mjs`
> Keep gap `id` values identical in both files to prevent drift.

These are confirmed product limits in Library 26.07, not test tooling failures.  
When a QA executor encounters a scenario whose widget + operation matches one of these gaps, it MUST:

1. Run **only** the listed `confirm_hint` check (one action, one screenshot).
2. If the hint confirms the gap still holds → record `status: blocked`, `errors[].code: "PRODUCT_GAP"`, `detail: "<gap id>"`, and **STOP** — do not exhaustively probe every menu surface.
3. If the hint shows the control **now exists** (gap may be fixed in this build) → **proceed to test it normally** — a fixed gap is a real signal that must not be masked.

For full prose context on each gap see `selector-catalog.md` (§ "Product gaps confirmed in Library 26.07").

---
## No `_DocSelectorActions` mixin exists on DocModel in 26.07; the analogous mixin is `_DocActionSelector` and its 3 orchestrator methods are NOT exposed on DocModel.

```text
('_DocSelectorActions' in mstrmojo) === false; mstrmojo._DocActionSelector._mixinName === 'mstrmojo._DocActionSelector'; ['onCommit','onDiscard','onRecalculate'].every(n => typeof mstrmojo.DocModel.prototype[n] !== 'function') === true
```

Evidence: Live JS eval on QA-BCED4819-TestBench (26.07, tec-l-1183620) in design mode. `'_DocSelectorActions' in mstrmojo` => false. The only selector-action mixin present is `mstrmojo._DocActionSelector` (_mixinName='mstrmojo._DocActionSelector'), whose three orchestrator-style methods onCommit/onDiscard/onRecalculate are functions on the MIXIN object but are absent on DocModel.prototype (DocModel.prototype[onCommit|onDiscard|onRecalculate] all typeof !== function; DocModel.mixins is none).
## Filter-summary pin button lacks the data-feature-id=filter-summary-pin product-analytics identifier in 26.07

```text
document.querySelector('.mstrd-FilterSummaryPanel-pinButton').getAttribute('data-feature-id') // => null
```

Evidence: On R02_Big Amount of Filters (consumption mode), expanded the filter summary via .mstrd-FilterSummaryBar-viewAll. The pin button (.mstrd-FilterSummaryPanel-pinButton) carries only class, type, aria-label=Pin, aria-pressed=false. document.querySelector('.mstrd-FilterSummaryPanel-pinButton').getAttribute('data-feature-id') returns null. querySelector('[data-feature-id="filter-summary-pin"]') is null document-wide. 13 data-feature-id els exist (all navbar/library items); none filter-summary related. No ancestor carries a feature id. No .mstrd-FilterSummaryPanel-resizeHandle element exists in the panel.
## Library 26.07 report editor: the metric context menu's 'Shortcut Metric' submenu (Percent to Total / Transformation / Rank) is NON-FUNCTIONAL. Every child renders with data-menu-id='rc-menu-uuid-<n>-1-undefined' - an undefined rc-menu key shared by all three items and by the submenu title - and all three simultaneously carry ant-dropdown-menu-item-active. Clicking any child (real-pointer click with a verified elementFromPoint hit, or invoking its React onClick prop directly) merely dismisses the menu: no metric is added, the metric count stays unchanged, no rank config panel appears, and no error/alert is raised. The menu's own hidden config panel (a class-less DIV sibling of ul.ant-dropdown-menu-root containing Sort/Ascending/Break By/None/OK/Cancel) stays display:none. Sibling items in the SAME menu that carry real keys (sortAsc, sortDesc, createMx) work normally - so this is key-wiring specific to the Shortcut Metric submenu, not a synthetic-input artifact. Workaround: build the rank metric via 'Create Metric...' (key createMx) + Formula Editor with Rank(<metric>).

```text
// reproduce: real-pointer right-click a metric LI in the editor Metrics inventory
// (playwright-cli click <sel> right does NOT open this menu; use mousemove + `mousedown right` + `mouseup right`)
// then GLIDE the pointer into 'Shortcut Metric' with several intermediate mousemoves (a single jump never opens the ant submenu)
const pop = document.querySelector('.ant-dropdown-menu-submenu-popup');
[...pop.querySelectorAll('.ant-dropdown-menu-item')].map(e => [e.textContent, e.getAttribute('data-menu-id')]);
// => [['Percent to Total','rc-menu-uuid-26133-1-undefined'], ['Transformation','rc-menu-uuid-26133-1-undefined'], ['Rank','rc-menu-uuid-26133-1-undefined']]
// contrast, same menu root: Sort Ascending -> '...-1-sortAsc', Create Metric... -> '...-1-createMx'
```

Evidence: an earlier run Stage-5, BaseReport copy RPT_RankShortcutGrid on tec-l-1183620 Library 26.07, MicroStrategy Tutorial; report executed with live data (33 rows), metric 'Revenue' right-clicked in the report-editor Metrics inventory panel
## Library 26.07 report editor: in Show Totals (subtotals), choosing Applied Level 'Group By' makes Done silently DISCARD the whole subtotal config (DOM shows checked=true / 'Group By' until Done, then the dialog reopens blank). 'By Position' works. Defect candidate; recipe in [./report-authoring/panels-and-grid.md](./report-authoring/panels-and-grid.md).

Evidence: RPT_HierQuarterRegionEmployee, Library 26.07, tec-l-1183620.
## A DERIVED ATTRIBUTE cannot be authored on a grid REPORT on either browser surface — it is a dashboard/dossier-only object. Do not burn a unit hunting for 'Create Attribute...' in a report editor. Library 26.07 report editor: attributes expose NO create-object entry on any of its three distinct context menus, while metrics do (data-menu-id '...-createMx' -> 'Create Metric...'). The tree menu (.object-list-context-menu) is structurally identical for both types but substitutes 'Attribute Forms' for the attribute where the metric gets 'Create Metric...', which is the clearest proof the create-attribute slot simply does not exist. BI Web Design Mode report editor likewise offers only 'Derived Elements...' (a DIFFERENT object: derived element != derived attribute) and 'Insert Metric'. Verified with data LIVE (234 .ag-cells), ruling out a Data-Retrieval-Paused cause. Confirmed distinct icon taxonomy: the product ships 'icon-derived-metric' as its own class, and plain report attributes always render 'icon-attribute' — there is no 'icon-derived-attribute' in a report. 'Create Attribute...' exists ONLY on a BI Web DASHBOARD dataset attribute (see domain-skills/bi-web/derived-attribute-editor.md). A derived-attribute fixture must therefore be a dashboard, not a report.

```text
// Library 26.07 report editor — enumerate the ctx menu for an attribute vs a metric.
// Filter by computed visibility: the editor mounts a hidden twin tree (0x0 / display:none).
const vis = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el);
  return r.width>2 && r.height>2 && s.display!=='none' && s.visibility!=='hidden'; };

// 1. Tag the unit in the REPORT OBJECTS panel, then real right-click it:
//    playwright-cli click '[data-qa-target=unit]' right
const u = [...document.querySelectorAll('.object-card-item-unit')].filter(vis)
  .find(x => (x.innerText||'').trim() === 'Region');
u.setAttribute('data-qa-target','unit');

// 2. Read the menu keys — the data-menu-id suffix is the real wiring:
[...document.querySelectorAll('.ant-dropdown-menu-item')].filter(vis)
  .map(e => (e.innerText||'').trim() + ' ## ' + e.getAttribute('data-menu-id'));

// ATTRIBUTE (.attribute-ctx-menu) -> sortAsc, sortDesc, threshold, showTotals,
//                                    displayForms, format, removeFromGrid   [NO create]
// METRIC    (.metric-ctx-menu)    -> sortAsc, sortDesc, shortcutMx-submenu,
//                                    createMx ('Create Metric...'), threshold, ...

// 3. Grid header RMC is a DIFFERENT widget (.mstrmojo-ui-Menu, no data-menu-id):
//    'Add Attributes' there is only a Before/After position submenu for EXISTING
//    attributes — it does not create one.

// 4. 'Create Metric...' opens .mstrmojo-SimpleMetricEditor: it is metric-only and
//    carries no object-type selector (Metric Name / Function / Switch to Formula Editor).
```

Evidence: an earlier run Stage-5 object unit 'Derived-attribute grid' (report 52717C2A0A439C0EBD3F6EBB6913AB71, Tutorial project B7CA92F04B9FAE8D941C3E9B7E0CD754)
## GAP-2607-SELECTOR-FORMAT-UI

| Field | Value |
|---|---|
| **Widget** | E/V FilterBox or Panel Selector |
| **Operation** | format font / colour / border / fill |
| **Scenarios** | 012 (BLOCKED), 036 (FAIL), 057 (partial BLOCKED) |

**Summary:** E/V FilterBoxes and Panel Selectors expose **no per-control visual Format UI** — their Format pane (Context Menu `Format`, body right-click `Format`, and FORMAT menubar `Format Selected Container`) shows **only Style** (Link Bar / Button Bar / etc.) **and selection options**. There are no font / text-colour / border / fill controls. A `[class*="font"],[class*="color"],[class*="border"],[class*="fill"]` scan of the left pane returns `[]`. Any "modify the selector's font/colour/border/fill" step is **unexecutable** for these subtypes.

**Confirm hint:** Right-click the selector → Format (or use FORMAT menubar → Format Selected Container). Snapshot the left pane and run: `document.querySelectorAll('[class*="font"],[class*="color"],[class*="border"],[class*="fill"]').length` — a result of 0 confirms the gap.

**If confirmed:** `status: blocked`, `errors[].code: "PRODUCT_GAP"`, `detail: "GAP-2607-SELECTOR-FORMAT-UI"`.

**Note:** AM Selectors and Parameter Selectors **do** expose Text-and-Form formatting (on inner nodes). This gap applies only to E/V FilterBox and Panel Selector subtypes.

---

## GAP-2607-AM-SELECTOR-MOVE-TO

| Field | Value |
|---|---|
| **Widget** | AM Selector inside a Selector Panel |
| **Operation** | copy to / move to |
| **Scenarios** | 056 (BLOCKED), 059 (BLOCKED), 057 (partial BLOCKED) |

**Summary:** An AM Selector **inside a Selector Panel** has **no "Copy to" / "Move to"** — its hover Context Menu, body right-click, and LAYERS-node right-click offer only in-place `Duplicate`. The operation exists at page level (the sibling grid viz's Visualization-Options kebab carries `Copy to ▸ New Panel` and `Move to`), so this is missing widget-level wiring, not a missing capability.

**Confirm hint:** Right-click the AM selector inside its Selector Panel and inspect the context menu. If neither "Copy to" nor "Move to" appears (only Duplicate), the gap is confirmed.

**If confirmed:** `status: blocked`, `errors[].code: "PRODUCT_GAP"`, `detail: "GAP-2607-AM-SELECTOR-MOVE-TO"`.

---

## GAP-2607-GROUP-MOVE-TO

| Field | Value |
|---|---|
| **Widget** | freeform user group containing a selector |
| **Operation** | move to (whole group) |
| **Scenarios** | 065 (BLOCKED), 066 (BLOCKED), 069 (BLOCKED), 070 (BLOCKED) |

**Summary:** Whole-group **"Move to" is absent** for with-selector freeform groups. The group edge-click context menu shows `Ungroup | Duplicate | Copy to | z-order` but **no Move to**. This gap applies when a selector is a member; no-selector groups can still be moved (page-level via the group's top-right "More" kebab; panel-stack via the edge menu's "New Panel").

**Confirm hint:** Select the group (not an individual member) by clicking its edge/border. Open the group context menu and verify it contains Duplicate and Copy to but no "Move to" entry.

**If confirmed:** `status: blocked`, `errors[].code: "PRODUCT_GAP"`, `detail: "GAP-2607-GROUP-MOVE-TO"`.

---

## GAP-2607-REPORT-MAX-ROWS

| Field | Value |
|---|---|
| **Widget** | FILTER > Report Limits > Max rows |
| **Operation** | set Max rows as a hard cap |
| **Scenarios** | 05 / 14 / 23 (BCIN-9446) |

**Summary:** FILTER > Report Limits > Max rows control is **absent / unusable as a hard cap**. Report Limits is a metric-qualification drop zone; Report Properties Governing Results Set Row Limit is not a substitute.

**Confirm hint:** Open FILTER > Report Limits and confirm there is no named Max rows control; Report Properties Advanced Properties search for 'Max rows' returning 0 rows confirms the gap.

**If confirmed:** `check_kind: expected_absent`, result `status: pass`, `errors[].code: "UI_CONTROL_ABSENT"` recorded as **expected**, `detail: "GAP-2607-REPORT-MAX-ROWS"`.

**If the control now exists:** fail with `GAP_UNEXPECTEDLY_PRESENT`.

**Max-rows consumption oracle:** baseline rows must be **> limit** before asserting ≤ limit; a grid already ≤ limit is **`inconclusive`**, never pass. Skip paired consumption with `producer_expected_absent`.

---

## GAP-2607-PROMPT-YEAR-RIGHTCLICK-FILTER

| Field | Value |
|---|---|
| **Widget** | Prompt Year |
| **Operation** | right-click filter |
| **Scenarios** | 08 / 17 / 26 (BCIN-9446) |

**Summary:** Prompt Year exposes **no right-click Filter** action — the filter operation is absent on that prompt control.

**Confirm hint:** Right-click the Prompt Year control and inspect the context menu; if no Filter action appears, the gap is confirmed.

**If confirmed:** `check_kind: expected_absent`, result `status: pass`, `errors[].code: "UI_CONTROL_ABSENT"` recorded as **expected**, `detail: "GAP-2607-PROMPT-YEAR-RIGHTCLICK-FILTER"`.

**If the control now exists:** fail with `GAP_UNEXPECTEDLY_PRESENT`. Skip paired consumption with `producer_expected_absent`.

---

## GAP-2607-OBJECT-PROMPT-CART-AVAILABLE

| Field | Value |
|---|---|
| **Widget** | object-prompt cart Available list |
| **Operation** | choose from Available list |
| **Scenarios** | 04 / 13 / 22 (BCIN-9446) |

**Summary:** The object-prompt cart does **not** expose an Available list/control — the Available inventory surface is absent.

**Confirm hint:** Open the object-prompt cart and inspect the Available list/control; if Available is absent, the gap is confirmed.

**If confirmed:** `check_kind: expected_absent`, result `status: pass`, `errors[].code: "UI_CONTROL_ABSENT"` recorded as **expected**, `detail: "GAP-2607-OBJECT-PROMPT-CART-AVAILABLE"`.

**If the control now exists:** fail with `GAP_UNEXPECTEDLY_PRESENT`. Skip paired consumption with `producer_expected_absent`.

---

*Last updated: 2026-06-09 based on BCED-4819 run (72 scenarios, Library 26.07).*
