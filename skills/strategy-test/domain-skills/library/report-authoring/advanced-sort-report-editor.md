**Purpose:** Advanced Sort on the report **consumption/editor surface** — the cell/header sort menus, opening and reading the `.mstrmojo-AdvancedSortEditorReact` dialog, what the Sort-by lists offer per object type and axis, and the report-surface sort semantics and hazards.
**Related:** [../advanced-sort.md](../advanced-sort.md), [./sort-verification.md](./sort-verification.md), [../report-editor.md](../report-editor.md), [./panels-and-grid.md](./panels-and-grid.md), [./README.md](./README.md)

> **Shared Advanced Sort dialog-reading rules live in [`../advanced-sort.md`](../advanced-sort.md)** — the asc/desc anchors are icon-only (`a.mnu--xtab-sort-asc`/`-desc`, EMPTY innerText → select by class, never by text), the committed sort key lives on a readonly child `input.value` (never `aria-sort`, which stays `'none'`), the `.mstr-advanced-sort-*Select` combobox family and the `#hrl-sort-checkbox` hierarchical-sort lifecycle. This file covers the report-surface specifics and cross-references those rules rather than repeating them.

## The metric sort menu is the mstrmojo xtab cell/header menu — probe it by `.mstrmojo-ui-Menu-item.mnu--xtab-*`, never `.mstrmojo-ContextMenu`/`[class*=ContextMenu]`

A plain left-click on a metric column header does NOT sort (`aria-sort` stays `'none'`, no cells reorder). Quick-sort lives in the header/cell CONTEXT menu as inline `<a>` controls — NOT `li.item`, so an `li.item` scan returns `[]` and falsely reads as "menu failed to open". The `[class*=ContextMenu]` family likewise matches 0 on an open, fully-actionable menu. Detect the open menu via `.mstrmojo-ui-Menu` and enumerate items by their own `mnu--xtab-*` classes.

```text
playwright-cli click '<metric .ag-cell or .ag-header-cell>' right   # verb is `click <t> right`, NOT `rightclick`
# open-menu probe that WORKS (li.item / [class*=ContextMenu] both yield 0 and mislead):
[...document.querySelectorAll('.mstrmojo-ui-Menu-item')].filter(i => i.offsetHeight > 0)
  .map(i => ({ cls: i.className, text: (i.innerText||'').trim() }));
# items, asc/desc icon-only (select by CLASS):
#   .mnu--xtab-sort-asc / -desc / -all ('Sort All Values (Default)') / -within / -adv ('Advanced Sort ...')
```

Evidence: RPT_QuickSortReadyGrid (BF3D98DAD544B2A74E99F8B332D4743F) and RPT_RowMetricAllDataTypes (E6CAD3E20749ACEEFD8F83824C94A4D6), Library 26.07 report editor. A `[class*=ContextMenu]` probe returned `menuVisible:0` while the menu was open; `.mstrmojo-ui-Menu-item` returned the full live menu, and `.mnu--xtab-sort-adv` opened the dialog — proving the menu was live, not a stale twin.

## On a metrics-on-rows grid the sort items live on the metric NAME cell (`col-id=1`), not the metric VALUE cell (`col-id=2`)

Right-clicking the value cell opens a sort-less menu (Drill / Number Format / Copy Cell / Copy Cell with Header) and reads as a false UI_CONTROL_ABSENT. The metric-name cell in the same row opens the full sort menu.

```text
const root = document.querySelectorAll('.ag-root')[1];   // [0] is the ALL OBJECTS panel grid
const row = [...root.querySelectorAll('.ag-row')]
  .find(r => r.querySelector('.ag-cell[col-id="1"]')?.innerText.trim() === '<MetricName>');
row.querySelector('.ag-cell[col-id="1"]').setAttribute('data-qa-t', '1');
# then: playwright-cli click '[data-qa-t="1"]' right
```

## Opening the Advanced Sort dialog: the `a.mnu--xtab-sort-adv` anchor needs a REAL click, not a real-pointer gesture

`a.item.mnu--xtab-sort-adv` does NOT actuate under real-pointer mousemove/mousedown/mouseup (the menu just stays open, no dialog mounts) — the inverse of the File menubar, which needs the real-pointer gesture and ignores a plain selector click. Tag the anchor, then `playwright-cli click` the tag. The dialog root is `.mstrmojo-Editor.mstrmojo-AdvancedSortEditorReact` (inner `.mstr-advanced-sort.mstr-advanced-sort-wide`): a Rows/Columns axis toggle (`.mstr-toggle-group`), a `.mstr-advanced-sort-rulesPanel` of 3 numbered key slots (Order | Sort by | Criteria | Direction), a 'Sort metrics hierarchically' checkbox, Cancel/OK. Generic `[class*=Dialog]` / `[id^=mojo]` probes return `[]` while it is open.

```text
playwright-cli click '.ag-header-cell:has-text("Cost") >> nth=0' right
playwright-cli --raw eval '() => { const norm=s=>(s||"").replace(/\u00a0/g," ").trim(); const a=[...document.querySelectorAll("a")].find(e=>norm(e.textContent)==="Advanced Sort ..."); a.setAttribute("data-qa-advsort","1"); return !!a; }'
playwright-cli click '[data-qa-advsort="1"]'
# verify: document.querySelector('.mstrmojo-AdvancedSortEditorReact')
```

## The metric sort menu anchor moves with metric position on the column axis

Once an attribute sits on the columns axis, the metric sort menu lives on `.ag-header-group-cell[col-id="<n>_0"]` (innerText == metric name); the leaf `.ag-header-cell` is the attribute-ELEMENT row and yields a Drill-only menu (no `a.mnu--xtab-sort-adv`) — a false "sort control absent". A stale open menu clears with a plain left-click on any other header — no reload needed (the reload prescribed elsewhere needlessly discards session-local grid edits).

```text
playwright-cli click '.ag-header-group-cell[col-id="1_0"]' right   # exposes a.mnu--xtab-sort-adv
# stale-menu clear (cheaper than reload):
playwright-cli click '.ag-header-cell[col-id="<any-other>"]'
# gate on 0: [...document.querySelectorAll('.mstrmojo-ui-Menu')].filter(m=>m.offsetWidth>0).length
```

## Reading the Sort-by option list: resolve the listbox via `aria-controls` (NOT `aria-owns`), into the body-level portal, then rect-verify

The 'Sort by' combobox exposes its options listbox via `aria-controls`, NOT `aria-owns` (null even when expanded); both attributes are absent until the combobox is opened. Options mount in a single body-level `.mstr-rc-base-dropdown` portal OUTSIDE the modal subtree. A broad `[class*=option]` query — or scoping to `.mstr-multiselect-container [role=option]` — silently returns the left REPORT OBJECTS panel rows at `x:1`, a plausible-but-wrong decoy list. Resolve strictly via `getElementById(combo.getAttribute('aria-controls'))` and gate every option's rect INSIDE the listbox rect. The Sort-by list enumerates every row-attribute FORM (`<Attr> (ID)` / `<Attr> (DESC)` / `<Attr> (<Form>)`) plus every column-axis metric.

```text
const combo = document.querySelectorAll('.mstr-advanced-sort [role=combobox]')[0];  // open it first
const box = document.getElementById(combo.getAttribute('aria-controls'));           // aria-owns is NULL
const lr = box.getBoundingClientRect();
[...box.querySelectorAll('[role=option]')]
  .filter(o => { const r = o.getBoundingClientRect(); return r.x >= lr.x-2 && r.right <= lr.right+2; })
  .map(o => o.textContent.trim());
playwright-cli click '.mstr-advanced-sort-cancel-button'   # close WITHOUT mutating
```

Evidence: RPT_BCIN8337_MultiFormAttrGrid (658726ECDA4FEFBBEE3DE1B7876C4A9E) → `['Customer (ID)','Customer (Last Name)','Customer (First Name)','Revenue']`; RPT_ColMetricPositions (255A5542364D78ADA08A28ADD08EE337) → 10 options (5 row-attr forms + 5 metrics), byte-identical across 3 probes. `input[aria-haspopup=listbox]` per level: `[0]`=Sort by, `[1]`=Criteria, `[2]`=Direction.

## The selects ignore synthetic clicks — open them with a dispatched pointer/mouse sequence

`playwright-cli click` on `.mstr-advanced-sort-metricSelect input` leaves `aria-expanded=false` / `aria-controls=null` even with the input confirmed topmost and enabled. A dispatched MouseEvent sequence opens it immediately (`aria-expanded=true`, `aria-controls=':r1:'`). This is the report-editor analogue of the `open()` hover helper in [`../advanced-sort.md`](../advanced-sort.md).

```text
playwright-cli --raw eval '() => { const t=document.querySelectorAll(".mstr-advanced-sort-metricSelect input")[0]; for (const e of ["pointerover","mouseover","pointerdown","mousedown","pointerup","mouseup","click"]) t.dispatchEvent(new MouseEvent(e,{bubbles:true,cancelable:true,view:window})); }'
# then resolve options via inp.getAttribute('aria-controls') as above
```

## The Columns tab is a two-level selector: L1 metric (deduped by GUID), L2 row context

`.mstr-advanced-sort-metricSelect` is Level 1 (metric, under 'Sort by') and `.mstr-advanced-sort-rowContextSelect` is Level 2 (row context, under 'Criteria') — additive to the `rowContextSelect` note in [`../advanced-sort.md`](../advanced-sort.md). Both are readonly `input[aria-haspopup=listbox]`; options mount only on click and resolve ONLY via `aria-controls`. L1 is deduplicated by metric GUID, so its option count equals the grid's metric count — NEVER the row-context count. Read committed values off the readonly `input.value` (shared rule); Criteria auto-fills to the chosen metric. `.mstr-advanced-sort-rowContextSelect` exists ONLY on the Rows tab and a `Rows>0` Columns tab.

L1 dedup is a DEGENERATE oracle unless an attribute sits on the column axis — with only 'Metric Names' on columns each metric has exactly one row-context, so a working dedup and a missing dedup are indistinguishable. Move an attribute to Columns first, then each metric GUID repeats across column elements and L1 must still list each metric once.

```text
# make dedup observable: put an attribute on the column axis
playwright-cli click '.ag-header-cell[col-id=region2]' right
playwright-cli click 'a.mnu--move-unit'; playwright-cli click 'a.mnu--move-columns'
# grid now renders (#colElements x #metrics) metric header cells (col-id e.g. 'central2cost11');
# L2 for a metric then lists that attribute's elements, while L1 still lists each metric ONCE.
```

Evidence: RPT_ColMetricsMultiMetric (9AC710343D4A20135C5CAAA5890EBE46) — L1 = 5 metrics (listbox h=148), 1 after reducing the grid to 1 metric (h=36); L2 held 33 row-contexts in both; after Region→Columns, L2 for Cost listed the 8 Region elements and L1 still listed Cost/Revenue once each.

## What the Sort-by list offers by object type: custom groups and consolidations are metrics-only

A CUSTOM GROUP and a CONSOLIDATION on the row axis each expose sort INCONSISTENTLY across three surfaces, and neither is selectable as an Advanced Sort key:
- **REPORT OBJECTS editor-panel unit RMC:** a custom-group unit opens NO menu (0 items); a consolidation card opens NO context menu; an ordinary attribute/metric unit opens Sort Ascending/Descending + more.
- **Grid column-header RMC:** custom group → `Drill | Move | Add Attributes | Remove` (NO sort); consolidation → DOES offer `Sort Ascending | Sort Descending | Advanced Sort ...`; ordinary attribute → full sort menu.
- **Advanced Sort Rows-tab 'Sort by':** on the custom-group and consolidation grids the listbox offers ONLY the metrics (the group/consolidation is ABSENT as a key); on an attribute grid it offers the attribute WITH forms plus metrics.

So a consolidation is header-sortable but NOT selectable as an Advanced Sort key. Whether this is by-design or a defect is unadjudicated — capture it, do not assume. The cancel button is `.mstr-advanced-sort-cancel-button` (single `mstr-`, NOT `mstrd-`).

Evidence: RPT_BCIN8337_CustomGroupGrid (83E13DD80E469B281352ED9F2C792B93) and 'Consolidation grid' (DA31CFD1DE4567370C3937B1AC119111, Rows=[Seasons consolidation]) vs BaseReport (A74B3E90984298DA8CF62F90FF993096), Library 26.07.

## Advanced Sort builds its option lists FROM the axis items and degrades null-safely on an empty axis

With `Rows(3)` the Rows-tab 'Sort by' offers 10 options (5 row-axis items + 5 metrics); with `Rows(0)` the SAME listbox offers exactly the 5 metrics — no throw, no empty control, no block. The Rows tab still renders and stays default-active on a zero-item row axis. The one real divergence is the COLUMNS tab: `Rows(3)` renders `metricSelect + rowContextSelect + sortSelect` (enabled), but `Rows(0)` degrades to a DISABLED `.mstr-advanced-sort-orderSelect` + disabled `.mstr-advanced-sort-sortSelect` (`class 'select-disabled'`), because ordering the column axis needs a row context and there is none. Zero mojoAlerts, zero null-deref errors in either state.

```text
[...document.querySelectorAll(".mstr-advanced-sort-item .mstr-advanced-sort-select")]
  .map(s => ({ cls: s.className, disabled: (s.querySelector("[role=combobox],input")||s).getAttribute("disabled") }))
# Rows(0) => orderSelect+sortSelect both 'select-disabled' ; Rows(3) => metricSelect+rowContextSelect+sortSelect enabled
# NOTE: a bare it.querySelector('.mstr-advanced-sort-rowContextSelect') THROWS on a Rows(0) Columns tab.
```

Evidence: RPT_BCIN8337_EmptyRowAxis (1C886621314E88E9A27BE4B7B9C831A4, Rows=0) vs RPT_BCIN8337_NoSortGrid (C78AC468E04FBE2531D5ABAD4806C39F, Rows=3), same 5 column-axis metrics, no saved sort.

## The Columns-tab Sort-by listbox is a non-virtualized metric-inventory oracle for the column axis

Use it to PROVE a metric's presence/absence on the column axis — it enumerates the full sortable-metric set in one read and independently corroborates a `.ag-cell` tally without depending on ag-grid's two-axis virtualization, turning "I did not see it" into "the product does not offer it".

```text
playwright-cli click '.ag-header-cell:has-text("<AnyMetric>")' right; playwright-cli click 'a.mnu--xtab-sort-adv'
playwright-cli click '.mstrmojo-AdvancedSortEditorReact [role=tab]:has-text("Columns")'
# then open .mstr-advanced-sort-metricSelect and read options via aria-controls (rect-verified)
```

Evidence: RPT_ColMetricAllDataTypes (5C43B3454940FCD453BBC8865CCFC32D) — Columns-tab list = the 8 column-axis metrics, byte-identical to the `.ag-cell` col-id tally.

## Report-surface sort semantics and hazards

- **Columns-tab sort is correctly INERT with only 'Metric Names' on columns.** The Columns tab orders column-axis ATTRIBUTE elements; a metrics-only column axis has none to reorder, so OK commits and persists but reorders nothing — do NOT file this as a broken sort. Prove the mechanism is alive by adding an attribute to Columns (`Add to Columns`): Level-1 'Sort by' then gains that attribute's forms and the sort reorders its groups.
- **Removing a criteria-referenced row attribute wedges the report.** With a Columns-tab sort committed against a row-context element, removing that row attribute via `span.clear-icon` leaves the criteria dangling and the report fails to load with `DSSSQLEngine: ... COM interface error` and no in-place recovery (no header left to right-click back into Advanced Sort). SAFE ORDER: restructure axes FIRST, define the sort LAST. Recover with a full editor reload (`goto .../<objId>/K53--K46/edit`; session edits discarded, server object intact). ADDING a row attribute instead clears the now-invalid sort gracefully.
- **The modal tab state is sticky across reopen and does NOT follow the launch cell.** Always assert the active Rows/Columns tab before reading 'Sort by' — a sticky Columns tab makes an absent row-axis capability look present (a verdict-flipping trap). Switch tabs by EXACT innerText; Rows/Columns share `.rc_base_button_Primary__5f917e06` with OK, so a class-only click is a silent no-op.

```text
const m = document.querySelector('.mstrmojo-AdvancedSortEditorReact');
[...m.querySelectorAll('button')].filter(b => ['Rows','Columns'].includes(b.innerText.trim()))
  .map(b => ({ t: b.innerText.trim(), sel: b.getAttribute('aria-selected') }));   // assert BEFORE reading options
```

Evidence: RPT_ColMetricMultiRowAttr (FF46DFEF6A42543C75C8928082A766AF) — a metrics-only Columns sort committed and persisted yet reordered nothing; adding Region to Columns reordered its 8 groups. RPT_RowMetricAllDataTypes — a sticky Columns tab showed a 12-entry metric list; the Rows tab of the same dialog listed only `['Category (ID)','Category (DESC)']`.
