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
