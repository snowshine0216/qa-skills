**Purpose:** Durable notes for advanced sort on library.
**Related:** [./README.md](./README.md)

## The Advanced Sort 'Sort by'/'Criteria'/'Direction' dropdowns render as a BODY-LEVEL portal '.mstr-rc-base-dropdown', OUTSIDE '.mstrmojo-AdvancedSortEditorReact'; scoping option enumeration to '.mstr-multiselect-container' silently returns the REPORT OBJECTS panel + EDITOR drop zones instead, producing a plausible-but-wrong option list.

```text
# Read the REAL Sort-by option list (body-level portal, not inside the dialog):
async (page) => {
  const cb = '#<sort-by-input-id>';           // input[role=combobox] inside .mstr-advanced-sort
  if (await page.getAttribute(cb,'aria-expanded') !== 'true') {
    await page.click(cb); await page.waitForTimeout(2500);   // click TOGGLES; re-clicking closes it
  }
  return await page.evaluate(() =>
    [...document.querySelectorAll('.mstr-rc-base-dropdown [role=option]')].map(o => o.innerText.trim())
  );
}
# Select an option:
await page.click('.mstr-rc-base-dropdown [role=option]:has-text("BCIN8337_Text")');
# Row combobox ids are volatile (id-t7gcnp etc). Address them positionally instead:
#   [...document.querySelector('.mstr-advanced-sort').querySelectorAll('input[role=combobox]')]
#   -> per row, index 0=Sort by, 1=Criteria (disabled/auto-bound), 2=Direction
```

Evidence: an earlier run scenario-12 on dashboard RPT_ColMetricAllDataTypes (Library 26.07). Enumerating [role=option] globally with the Advanced Sort modal open returned 30 options; closing the Sort-by combobox dropped it to 20. The 20 always-present options are decoys: they belong to .mstr-multiselect-container nodes that are the left REPORT OBJECTS panel (10) and the EDITOR drop zones Rows(1)/Columns(1)/Metrics(8) — not the dialog. The real Sort-by listbox is the 10 that appear/disappear with aria-expanded.

## The Advanced Sort editor's Sort by / Criteria / Direction controls are React input[role=combobox] elements whose options render in a DETACHED [role=listbox] (keyed by aria-controls, e.g. ':r1:') outside the modal subtree — querying select/option inside .mstrmojo-AdvancedSortEditorReact returns []. Enumerating that listbox is the cheap authoritative oracle for which objects are sortable on a given axis, and distinguishes a dataset-dependency block from a missing UI control.

```text
// 1. Open Advanced Sort on a metric LEAF header (not the parent attribute header)
playwright-cli click '.ag-header-cell[col-id="central1cost210"]' right
playwright-cli click 'a.mnu--xtab-sort-adv'

// 2. Switch to the Columns tab (buttons, not [role=tab])
const col = Array.from(document.querySelectorAll('.mstrmojo-AdvancedSortEditorReact button')).find(b => b.textContent.trim() === 'Columns');
col.click();

// 3. Open the row-1 'Sort by' combobox and read the DETACHED listbox
const cb = document.querySelectorAll('.mstr-advanced-sort-content input[role=combobox]')[0];
cb.focus(); cb.click();
// then, after ~2s:
Array.from(document.querySelectorAll('[role=listbox] [role=option]')).map(o => o.textContent.trim());
// => ['Region (ID)', 'Region (DESC)', 'Cost2']

// 4. Corroborate against the dataset dock
document.querySelector('.mstrmojo-VIDatasetObjects').innerText;
// => 'Datasets...Category Month Region Year Avg (Region) Cost2 Profit1 Row Count'

// 5. Close WITHOUT saving
Array.from(document.querySelectorAll('.mstrmojo-AdvancedSortEditorReact button')).find(b => b.textContent.trim() === 'Cancel').click();
```

Evidence: an earlier run scenario-11 Library-Dashboard-ModernGridViz/authoring on tec-l-1183620. Right-clicking the Cost2 leaf header opened .mstrmojo-xtab-menu with a.mnu--xtab-sort-adv; the Advanced Sort modal's Columns tab returned [] for every native select probe, but the option list resolved via the detached [role=listbox] to exactly ['Region (ID)','Region (DESC)','Cost2'], matching the DATASETS dock metrics (Avg (Region), Cost2, Profit1, Row Count).

## Enumerating the Advanced Sort modal's Columns-tab 'Sort by' options needs a 3-step recipe: the modal is .mstrmojo-AdvancedSortEditorReact (not a generic Dialog), the Columns tab is a mstr-toggle-btn BUTTON matched by innerText, and the option list only exists in the DOM after clicking the readonly combobox input. document.querySelectorAll('select') returns 0 and [class*=Dropdown] returns empty-text nodes, so the obvious probes all read as 'no options'.

```text
# 1. open modal: click <target> right on the metric leaf header, then a.mnu--xtab-sort-adv
playwright-cli click '.ag-header-cell[col-id="central1cost210"]' right   # NB: verb is `click ... right`, there is no `rightclick`
playwright-cli click 'a.mnu--xtab-sort-adv'
# 2. activate the Columns tab (toggle BUTTON, matched by text, NOT [role=tab])
playwright-cli --raw eval '() => { const m=document.querySelector(".mstrmojo-AdvancedSortEditorReact"); const b=[...m.querySelectorAll("*")].find(e=>(e.innerText||"").trim()==="Columns" && e.children.length===0); b.click(); return b.className; }'
# 3. the Sort by combobox is a readonly input[aria-haspopup=listbox]; options render only once opened
playwright-cli --raw eval '() => [...document.querySelectorAll(".mstrmojo-AdvancedSortEditorReact [role=combobox]")].map(c=>c.id)'
playwright-cli click '#<first-combobox-id>'
playwright-cli --raw eval '() => [...document.querySelectorAll("[role=option]")].filter(o=>o.offsetParent!==null).map(o=>o.innerText.trim())'
# -> ["Region (ID)","Region (DESC)","Cost2"]
```

Evidence: an earlier run scenario-13 dashboard modern grid viz (BFC91D3B95413E4A67FBEE86BD531A80, page AttributeOnTopOfMetric). Needed to enumerate which keys the Columns-tab 'Sort by' offers to decide UI_CONTROL_ABSENT vs DEPENDENCY_BLOCKED.

## Advanced Sort on the Library dashboard modern grid (authoring): open via right-click on .ag-header-cell[col-id=...] then a.mnu--xtab-sort-adv; the menu is .mstrmojo-ui-Menu.mstrmojo-xtab-menu (NOT .mstrmojo-Menu, which returns []). Sort-by options live in a body-level .mstr-rc-base-dropdown portal and only exist after clicking the readonly input[aria-haspopup=listbox]; tag those inputs by index first because they carry no class or id.

```text
playwright-cli click ".ag-header-cell[col-id='central1cost210']" right
# menu items are icon-only in AUTHORING mode -> select by class, never by text
playwright-cli click "a.mnu--xtab-sort-adv"        # 'Advanced Sort ...'
# modal: .mstrmojo-AdvancedSortEditorReact  (Rows/Columns tabs are .mstr-toggle-btn)
playwright-cli click ".mstrmojo-AdvancedSortEditorReact button:has-text('Columns')"
# Sort-by inputs have NO class/id -> tag them by index, then click to open the portal
playwright-cli --raw eval '() => {const m=document.querySelector(".mstrmojo-AdvancedSortEditorReact");[...m.querySelectorAll("input[aria-haspopup=listbox]")].forEach((el,i)=>el.setAttribute("data-qa-sortby","idx"+i));}'
playwright-cli click "[data-qa-sortby='idx0']"
# options render in a BODY-LEVEL portal outside the modal subtree:
playwright-cli --raw eval '() => [...document.querySelectorAll(".mstr-rc-base-dropdown")].filter(e=>e.offsetHeight>0).flatMap(p=>[...p.querySelectorAll("[role=option]")].map(o=>o.textContent.trim()))'
# -> Rows tab (1 row attr):    ["Category (ID)","Category (DESC)","Cost2"]
# -> Columns tab (Region/Cost2): ["Region (ID)","Region (DESC)","Cost2"]
playwright-cli click ".mstrmojo-AdvancedSortEditorReact button:has-text('Cancel')"   # never commit on a shared fixture
```

Evidence: an earlier run scenario-17 Library-Dashboard-ModernGridViz/authoring on dashboard BFC91D3B95413E4A67FBEE86BD531A80 page K53--K46/edit. Verified live: menu opened, modal opened, both tabs enumerated, Cancel closed it.

## In the Library DASHBOARD modern-grid editor there is exactly ONE .ag-root and it IS the grid — the 'scope to .ag-root[1] because .ag-root[0] is the ALL OBJECTS panel' rule is REPORT-editor-specific and does not transfer. Blindly indexing .ag-root[1] on a dashboard yields null and reads as an empty/absent grid.

```text
# Identify the grid root by ANCESTOR, not by index - works on both report and dashboard editors:
playwright-cli --raw eval '() => [...document.querySelectorAll(".ag-root")].map((r,i)=>({idx:i, cells:r.querySelectorAll(".ag-cell").length, host:(r.closest("[class*=mstrmojo]")||{}).className||null}))'
# dashboard modern grid -> single root, host contains "mstrmojo-AgXtab-content"
```

Evidence: an earlier run scenario-17 on dashboard BFC91D3B95413E4A67FBEE86BD531A80 K53--K46/edit: document.querySelectorAll('.ag-root').length === 1, and that single root's ancestor is .mstrmojo-AgXtab-content with 36 real grid cells.

## Read a Library dashboard's real dataset inventory from the client model instead of trusting the dataset panel label — the panel shows a generic alias ('Report') that does not reveal the underlying object. mstrmojo.all DocModel.datasets is keyed by dataset id and each entry exposes .name/.did/.att/.mx, which settles report-fixture-vs-dashboard-dataset binding questions in one call and without any REST.

```text
# find the model objects that expose a dataset collection
playwright-cli --raw eval '() => Object.entries(window.mstrmojo.all).filter(([k,o])=>o && (o.datasets||(o.model&&o.model.datasets))).map(([k,o])=>({key:k, cls:o.declaredClass, ds:Object.keys(o.datasets||o.model.datasets)}))'
# then read the dataset identity + object inventory (DocModel is the mstrmojo.vi.models.DocModel entry)
playwright-cli --raw eval '() => {const ds=window.mstrmojo.all["mstr77"].datasets; return Object.values(ds).map(d=>({name:d.name, did:d.did, attributes:(d.att||[]).map(a=>a.n), metrics:(d.mx||[]).map(m=>m.n)}));}'
```

Evidence: an earlier run scenario-17: dashboard BFC91D3B95413E4A67FBEE86BD531A80 has exactly one dataset (did 97693F58CA4BF6A5805B1EBF17FDC297, name 'Report', attributes [Category,Month,Region,Year]) while the plan-bound fixture RPT_ColMetricMultiRowAttr is a separate REPORT object (FF46DFEF6A42543C75C8928082A766AF) requiring row attributes [Category,Quarter,Country].

## In the Advanced Sort modal the Direction control is `.mstr-advanced-sort-sortSelect`. The `.mstr-advanced-sort-order` buttons are DRAG-REORDER HANDLES (aria-label='Drag to reorder Advanced Sort rules'), not direction toggles — they render innerText 1/2/3 and carry aria-pressed=false, which makes them look exactly like an unset Asc/Desc toggle. Driving them sets no direction and the sort silently stays Ascending. Also: the modal can open PRE-POPULATED with sort keys that are NOT applied to the grid (observed slot1=Avg Delay (min)@2011, slot2=Flights Cancelled@2011 while the grid rendered in unsorted order), so never infer applied grid state from modal contents, and never assume slot 1 is empty.

```text
// Direction (Asc/Desc) — the ONLY direction control:
const dir = modal.querySelector('.mstr-advanced-sort-sortSelect input').value; // 'Ascending' | 'Descending'
// NOT this — it is a drag handle:
// modal.querySelectorAll('.mstr-advanced-sort-order') -> aria-label='Drag to reorder Advanced Sort rules'

// Per-row controls, all `.mstr-rc-base-select` with a readonly input:
//   .mstr-advanced-sort-metricSelect      -> 'Sort by'  (L1, metric)
//   .mstr-advanced-sort-rowContextSelect  -> 'Criteria' (L2, column context e.g. year)
//   .mstr-advanced-sort-sortSelect        -> 'Direction'
//   .mstr-advanced-sort-delete            -> remove the rule row
// Read committed state off the readonly input.value; ag-grid aria-sort stays 'none' and is never the signal.
```

Evidence: an earlier run scenario-04, Advanced Sort Test Dashboard page 'Grid structure | attr and metric in col - top' (W8E44222BADC04C87B1C3283257A87284--K46), lane qa-an earlier run-w1

## On a metric-on-top grid (cols: Metrics > Year) the metric NAME is a `.ag-header-group-cell`, and its right-click menu contains `Advanced Sort ...` (.mnu--xtab-sort-adv, enabled) but NO quick-sort entries at all — the full 9-item menu is: Advanced Sort ..., Freeze Up to This Column, Hide Column, Show Totals, Replace With (plus 4 separators). By contrast the metric-as-leaf `.ag-header-cell` menu on K53--K46 does carry `Sort All Values (Default)` / `Sort Within` / `Sort Within an Attribute`. So quick-sort and Advanced Sort do NOT live on the same node on metric-on-top pages.

```text
// Metric-on-top: metric name is a GROUP cell; right-click it for Advanced Sort.
// Text is unique to the target grid, so it doubles as grid identification:
//   playwright-cli click '.ag-header-group-cell:has-text("Flights Cancelled") >> nth=0' right
// Enumerate with the correct family — `.mstrmojo-ContextMenu` / [class*=ContextMenu] returns ~0/1 and is a false-absent generator:
const items=[...document.querySelectorAll('.mstrmojo-ui-Menu-item')].filter(e=>e.offsetHeight>0)
  .map(e=>({text:e.innerText.trim(), cls:e.className}));
// Advanced Sort entry: '.mnu--xtab-sort-adv'  (select by CLASS — innerText can be empty in authoring mode)
// Quick-sort entries are ABSENT here; look on the leaf `.ag-header-cell` (the year) instead.
```

Evidence: an earlier run scenario-04. Right-click on `.ag-header-group-cell` innerText='Flights Cancelled' (col-id=1_0), page 'Grid structure | attr and metric in col - top' (W8E44222BADC04C87B1C3283257A87284--K46). Compared against the recon menu on K53--K46 where the metric is a leaf `.ag-header-cell`.

## Library dashboard Advanced Sort view state is PERSISTED SERVER-SIDE PER USER WITHOUT ANY SAVE. A sort applied via the modal's OK survives a full page reload / fresh navigation, and so does a rule deletion. Consequences: (1) the grid's row order on arrival is NOT the dashboard's authored state — it is whatever the last actor left behind; (2) the Advanced Sort modal can open pre-populated with rules left by a previous actor that are not necessarily reflected in the current render; (3) when multiple parallel lanes drive the SAME dashboard as the SAME user, they silently mutate each other's baseline even though nobody ever clicks Save. 'Do not Save' is necessary but NOT sufficient to keep a shared dashboard fixture read-only. Removing all rules + OK yields the true default = alphabetical ascending by the row attribute.

```text
// Establish a trustworthy baseline before asserting any sort behaviour:
// 1. Open Advanced Sort, delete ALL rules, OK  -> grid returns to default (alphabetical by row attribute)
// 2. THEN apply the rule under test and diff against that known default.
// Never treat the arrival order as the baseline on a shared dashboard.
//
// Leave-clean teardown (run before exiting a lane):
const m=document.querySelector('.mstrmojo-AdvancedSortEditorReact');
[...m.querySelectorAll('.mstr-advanced-sort-delete')].forEach(d=>{
  for(const t of ['pointerover','mouseover','pointerdown','mousedown','pointerup','mouseup','click'])
    d.dispatchEvent(new MouseEvent(t,{bubbles:true,cancelable:true,view:window}));
});
[...m.querySelectorAll('button')].find(b=>b.innerText.trim()==='OK').click();
// Because the default is ALPHABETICAL, always sort DESCENDING first — an ascending-first
// test on a text-keyed default is a no-op and reads as a false 'sort not applied' defect.
```

Evidence: an earlier run scenario-04, lane qa-an earlier run-w1, dashboard C6905BA4FA4929EC00121BBC1BBB8632 page W8E44222BADC04C87B1C3283257A87284--K46. Applied Advanced Sort (Flights Cancelled@2011 Descending) -> grid 179,157,153,104,91,88,74,73,63,N/A. Performed a FULL playwright-cli goto reload (title re-gated). Order after reload: IDENTICAL 179..63,N/A, and reopening the modal re-displayed the rule. Deleting the rule + OK reverted the grid to alphabetical-by-row-attribute, and that deletion ALSO survived a reload (modal reopened with empty slots).
## On a SUBTOTALED modern-grid crosstab, the flat metric leaf-header context menu gains 'Sort with Subtotals' (mnu--xtab-sort-subtotal) and 'Clear' (mnu--xtab-sort-clear) in addition to the usual asc/desc/all/within/within-attr/adv quick-sort entries; a non-subtotaled flat metric header lacks these two.

```text
playwright-cli click '[id*="<vizKey>"] .ag-header-cell[col-id="flightsCancelled2"]' right
// menu classes present on the subtotaled grid: mnu--xtab-sort-asc, -desc, -clear, -all, -within, -within-attr, -subtotal, -adv
```

Evidence: scenario-55, Advanced Sort Test Dashboard C6905BA4FA4929EC00121BBC1BBB8632 page 'Hierarchical Sort | sort on rows', subtotal grid vizKey 7DF8E2978E3E4DAF96F871B64D259706 (11 'Total' cells), authoring /edit. Right-clicked the flat metric leaf header .ag-header-cell[col-id=flightsCancelled2].
## To decide whether a dashboard actually contains a DERIVED metric (vs plain/OLAP) without trusting page labels, read metric.um off the client-model datasets: um=true marks a derived/user metric, um=false a plain/OLAP metric. Cross-check the grid's Advanced Sort 'Sort by' options — a derived metric placed on no page never appears there.

```text
playwright-cli --raw eval '() => { const o=window.mstrmojo.all["mstr156"]; const ds=(o.datasets||o.model.datasets)||{}; return Object.values(ds).flatMap(d=>(d.mx||[]).map(m=>d.name+" :: "+m.n+" (um="+m.um+")")); }'
// => New Dataset 1 :: Row Count (um=true)  <- the only derived metric; on no page. OP-page grid carries Flights Cancelled/Flights Delayed (um=false).
```

Evidence: an earlier run scenario-57 (object-type=derived metric) on Advanced Sort Test Dashboard C6905BA4FA4929EC00121BBC1BBB8632, page 'Metric type | OP'. Read via mstrmojo model on tec-l-1183620.
## When the ROW axis is a multi-form attribute, the Advanced Sort Rows-tab 'Sort by' (L1 .mstr-advanced-sort-metricSelect) lists EACH display form as a SEPARATE option -- 'Category (DESC)' and 'Category (ID)' -- alongside the metrics; sorting by an attribute FORM needs no Criteria (L2 stays empty), unlike a metric sort on a crosstab. Desc->Asc drove an exact 4-row reversal.

```text
// Rows-tab Sort-by enumeration on a multi-form row attribute:
// open L1 combobox with the hover phase, then read the body-level portal:
// [...document.querySelectorAll('.mstr-rc-base-dropdown [role=option]')].map(o=>o.innerText.trim())
// => ['Category (DESC)','Category (ID)','Profit1','Revenue']
// The multi-form attribute's two forms are the row-axis 'Category' header's forms:
//   .ag-cell[col-id='subcategory0category97']   -> DESC form (Books/Electronics/Movies/Music)
//   .ag-cell[col-id='subcategory0category97_1'] -> ID form   (1/2/3/4)
// Selecting 'Category (DESC)' leaves .mstr-advanced-sort-rowContextSelect (Criteria) empty -- attribute-form sorts need no column-context key.
```

Evidence: an earlier run scenario-61, Advanced Sort Test Dashboard (C6905BA4FA4929EC00121BBC1BBB8632) page 'Multiform | Page 1' (K07009E709446D9CD6D0B898C3C11D746--K6791BEEA3540940F582FD395DE247139), authoring /edit, lane qa-an earlier run-w5
## To decide DERIVED vs plain ATTRIBUTE without REST, read dataset att[] off the client model: a plain attribute is t=12 st=3072 with no expr; a derived attribute would carry an expression. A managed/imported cube dataset (mngd:true) cannot host derived attributes at all, so object-type=derived-attribute sort probes are unsatisfiable there and must be reported blocked, not pass.

```text
playwright-cli --raw eval '() => { const o=window.mstrmojo.all["mstr61"]; const ds=(o.datasets||o.model.datasets)||{}; return Object.values(ds).map(d=>({name:d.name, mngd:d.mngd, attrs:(d.att||[]).map(a=>a.n+" [t="+a.t+" st="+a.st+" expr="+(a.expr?1:0)+"]")})); }' // => both datasets mngd:true; all 9 attrs t=12 st=3072 expr=0 (plain)
```

Evidence: an earlier run scenario-59 (object-type=derived attribute) on Advanced Sort Test Dashboard C6905BA4FA4929EC00121BBC1BBB8632 page 'Multiform | Page 1'. Read via mstrmojo client model on tec-l-1183620.
## On a metric-in-row / attribute-in-column modern grid, the Advanced Sort Rows-tab 'Sort by' is a LICENSED EMPTY (0 options, aria-expanded=true, scrollHeight==clientHeight, 'No Data' portal) because the row axis holds only the Metrics placeholder; the metric-cell quick-sort exists (asc/desc) but is a COLUMN-axis op — it reorders the column attribute elements and writes into the COLUMNS-tab Advanced Sort slot 1, never the Rows tab. Row order stays byte-identical Desc vs Asc while columns reverse exactly. So 'sort the row axis by a metric' is structurally absent regardless of metric count (verified on both the 1-row and 2-row viz), and is type-agnostic (Integer here).

```text
// Row-header metric cell lives in the pinned-left column with col-id of the COLUMN attribute (here airlineName0), text = metric name.
// Metric quick-sort on it reorders COLUMNS, not rows; verify via column-order reversal + Columns-tab slot1:
//   playwright-cli click '[data-qa-metriccell] ' right ; playwright-cli click 'a.mnu--xtab-sort-desc'
//   -> Advanced Sort reopens on Columns tab slot1 = <metric>/<metric>/Ascending (a COLUMN sort)
// Rows-tab empty check (licensed empty):
//   open .mstr-advanced-sort-metricSelect with hover phase; dd=[...document.querySelectorAll('.mstr-rc-base-dropdown')].filter(d=>d.offsetHeight>0)[0];
//   0 [role=option] + dd.scrollHeight==dd.clientHeight + 'No Data' => no row-sort key exists.
```

Evidence: an earlier run scenario-37, Advanced Sort Test Dashboard C6905BA4FA4929EC00121BBC1BBB8632 page 'Grid structure | only metric in row' (W3DAC334C2ACB4B0BBC0AC7F42D426687--K46), grids 4BD7F3A11EB746AFA7E0736D7D2FCAAB (1 metric row) + W905A51AB240C435DA0EEBCD085DA74AC (2 metric rows), consumption view.
## A multi-key Advanced Sort on a metric-in-column grid (primary = low-cardinality row attribute Year Descending, secondary = metric Flights Cancelled Descending) FLATTENS a 2-level row axis (Airline Name > Year) and orders purely by the two keys: Year DESC groups (2011->2010->2009) with Flights Cancelled DESC breaking ties inside each year group. Flipping only the primary direction (Year DESC->ASC) reverses the year grouping while preserving the secondary's within-group DESC order - the cleanest within-lane differential proof that multi-key sort is live.

```text
// Build 2-key row sort in .mstrmojo-AdvancedSortEditorReact (Rows tab):
// rule i metric: open .mstr-advanced-sort-metricSelect input[i] via hover+focus+click, pick option in body-level .mstr-rc-base-dropdown
// rule i direction: same pointer sequence on .mstr-advanced-sort-sortSelect input[i], pick 'Ascending'|'Descending'
// selecting a METRIC key auto-binds its .mstr-advanced-sort-rowContextSelect (Criteria) to the same metric on a metric-only column axis
// Read result per-year FC sequence to prove primary-group + secondary-tiebreak; then flip only rule-0 direction and re-read for the reversal differential.
```

Evidence: scenario-49 Advanced Sort Test Dashboard C6905BA4FA4929EC00121BBC1BBB8632 page 'Grid structure | only metric in col' (K53--K46/edit), Grid0 vizKey 47BCF86B670E459A8790AFAD5D37CA93, lane qa-an earlier run-w2
