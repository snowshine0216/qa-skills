# Known MicroStrategy 26.07 Product Gaps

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

Why: Scenario-40 asserts a new selector mixin _DocSelectorActions exposes three orchestrator methods on DocModel. This build neither has that mixin name nor exposes those methods on DocModel — future engine-verify runs should probe `_DocActionSelector` and check the selector widget model prototype, not DocModel.
Evidence: Live JS eval on QA-BCED4819-TestBench (26.07, tec-l-1183620) in design mode. `'_DocSelectorActions' in mstrmojo` => false. The only selector-action mixin present is `mstrmojo._DocActionSelector` (_mixinName='mstrmojo._DocActionSelector'), whose three orchestrator-style methods onCommit/onDiscard/onRecalculate are functions on the MIXIN object but are absent on DocModel.prototype (DocModel.prototype[onCommit|onDiscard|onRecalculate] all typeof !== function; DocModel.mixins is none).
## Filter-summary pin button lacks the data-feature-id=filter-summary-pin product-analytics identifier in 26.07

```text
document.querySelector('.mstrd-FilterSummaryPanel-pinButton').getAttribute('data-feature-id') // => null
```

Why: Pendo/product-analytics cannot track pin/unpin engagement on the filter summary panel without this attribute; tests asserting the identifier will fail until it is wired up.
Evidence: On R02_Big Amount of Filters (consumption mode), expanded the filter summary via .mstrd-FilterSummaryBar-viewAll. The pin button (.mstrd-FilterSummaryPanel-pinButton) carries only class, type, aria-label=Pin, aria-pressed=false. document.querySelector('.mstrd-FilterSummaryPanel-pinButton').getAttribute('data-feature-id') returns null. querySelector('[data-feature-id="filter-summary-pin"]') is null document-wide. 13 data-feature-id els exist (all navbar/library items); none filter-summary related. No ancestor carries a feature id. No .mstrd-FilterSummaryPanel-resizeHandle element exists in the panel.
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

*Last updated: 2026-06-09 based on BCED-4819 run (72 scenarios, Library 26.07).*
