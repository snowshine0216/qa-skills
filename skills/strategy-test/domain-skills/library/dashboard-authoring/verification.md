**Purpose:** Library 26.07 — durable DOM signals for post-author and post-reopen verification: in-DOM vs visible counts, user-group counts, per-widget membership, filter has-targets, vis-as-filter source, and the Invalid-URL probe for stale object IDs.
**Related:** [./README.md](./README.md), [./lifecycle.md](./lifecycle.md), [./layout-modes.md](./layout-modes.md), [./groups.md](./groups.md), [./panel-stack.md](./panel-stack.md), [./pages-and-chapters.md](./pages-and-chapters.md), [../selector-catalog.md](../selector-catalog.md)
## To prove a Library modern-grid (ag-grid) viz carries metrics on the COLUMN axis, read the two header rows: `.ag-header-row-column-group` holds the attribute ELEMENTS (Jan 2020, Northeast) and `.ag-header-row-column` holds the METRIC leaf under each group (Profit1, Cost2). Leaf col-id fuses element+metric (`jan20201profit145`, `central37cost281`), which is the durable proof - header text alone does not prove nesting. Two traps. (1) A bare `document.querySelector('.ag-header-row-column-group')` returns the HIDDEN pinned-left row (parent `.ag-pinned-left-header ag-hidden`) with childElementCount 0, so group labels read as empty and an agent can wrongly conclude 'no column groups => metrics are not on columns'. Scope to the row whose parent is `.ag-header-container`. (2) ag-grid virtualizes columns horizontally (scrollWidth 3653 vs clientWidth 1662), so only ~24 of 45 leaves exist in the DOM at scrollLeft 0; a single unscrolled probe saw 24 Profit1 and ZERO Cost2 columns and would have mis-reported the object's shape. Step scrollLeft across the viewport and accumulate into a Map keyed by col-id. Distinguishing modern from classic: `.ag-root` present AND `.mstrmojo-GridGraph, .mstrmojo-Grid` absent.

```text
# Modern vs classic grid (the two must be checked together):
playwright-cli --raw eval '() => {
  const vis = e => e && e.offsetHeight > 0 && e.offsetWidth > 0;
  return JSON.stringify({
    modern:  [...document.querySelectorAll(".ag-root")].filter(vis).length,              // 1 = ag-grid
    classic: [...document.querySelectorAll(".mstrmojo-GridGraph, .mstrmojo-Grid")].filter(vis).length  // 0 = not mstrmojo
  });
}'

# Full column axis: scope to .ag-header-container (NOT querySelector) + step the scroll:
playwright-cli --raw eval '() => {
  const vp = document.querySelector(".ag-center-cols-viewport");
  const inContainer = sel => [...document.querySelectorAll(sel)]
    .find(r => r.parentElement.className.includes("ag-header-container"));
  const groups = new Map(), leaves = new Map();
  const collect = () => {
    const g = inContainer(".ag-header-row-column-group");
    const l = inContainer(".ag-header-row-column");
    if (g) [...g.children].forEach(c => c.getAttribute("col-id") && groups.set(c.getAttribute("col-id"), c.textContent.trim()));
    if (l) [...l.children].forEach(c => c.getAttribute("col-id") && leaves.set(c.getAttribute("col-id"), c.textContent.trim()));
  };
  const step = Math.floor(vp.clientWidth * 0.6);
  for (let x = 0; x <= vp.scrollWidth; x += step) { vp.scrollLeft = x; collect(); }
  vp.scrollLeft = vp.scrollWidth; collect(); vp.scrollLeft = 0;
  return JSON.stringify({
    leafTally: [...leaves.values()].reduce((a,v) => (a[v] = (a[v]||0)+1, a), {}),
    metricsOnColumns: [...leaves.keys()].filter(k => /profit|cost/i.test(k)).length
  });
}'
# => leafTally {"Category":1,"Profit1":36,"Cost2":8}  == metrics nested under column groups

# The pinned-left trap, made visible:
#   [...document.querySelectorAll(".ag-header-row-column-group")].map(r => [r.parentElement.className, r.children.length])
#   => [["ag-pinned-left-header ag-hidden", 0], ["ag-header-container", 45], ["ag-pinned-right-header ag-hidden", 0]]
```

Evidence: an earlier run Stage-5; Library 26.07 modern-grid (ag-grid) dashboard BCIN8337-Dashboard-ModernGridViz on tec-l-1183620; verifying metrics sit on the column axis.
## Enumerate a Library dashboard's complete dataset metric/attribute inventory (incl. objects NOT on the grid) via the mstrmojo model datasets map — ds.mx / ds.att — because the editor dataset-panel DOM selectors yield nothing and ag-grid headers only show bound+virtualized columns.

```text
playwright-cli --raw eval '() => { const m = Object.values(mstrmojo.all).find(o=>o&&o.defn&&o.defn.layouts); const ds = Object.values(m.datasets)[0]; const arr = o => o ? (Array.isArray(o)?o:Object.values(o)) : []; return { dsName: ds.name, metrics: arr(ds.mx).map(x=>({name:x.n||x.name, dataType:x.dt, type:x.t, subType:x.st})), attributes: arr(ds.att).map(a=>({name:a.n||a.name, dataType:a.dt})) }; }'
```

Evidence: an earlier run scenario-05, dashboard BCIN8337-Dashboard-ModernGridViz (BFC91D3B95413E4A67FBEE86BD531A80). Needed the FULL metric inventory (not just grid-rendered columns) to prove no Long-typed metric was reachable in authoring. The editor left panel classes (.mstrmojo-DatasetObjectsBrowser, [class*=DatasetObject], .mstrmojo-VIDatasetsPanel) all returned ZERO labels. The model read returned the complete inventory in one call: metrics Avg (Region), Cost2, Profit1, Row Count; attributes Category, Month, Region, Year.
## CORRECTED: a 'quick sort only' metric-header menu (a.mnu--xtab-sort-asc/-desc/-all/-within, no 'Advanced Sort ...') on a Library dashboard modern ag-grid means the active page has MULTIPLE column sets, which suppresses Advanced Sort on that page. It is not a dashboard-wide absence: single-set modern grids expose mnu--xtab-sort-adv and open .mstrmojo-AdvancedSortEditorReact, in view mode as well as /edit (see [../advanced-sort.md](../advanced-sort.md)). Attribute-element GROUP headers expose no sort entry, and neither the 'Visualization Options' hover menu nor its 'More Options...' panel offers sorting.

```text
# metric leaf header right-click -> quick sort only (4 anchors, no -adv)
playwright-cli click '[data-qa-probe="sortTarget"]' right
playwright-cli --raw eval '() => [...document.querySelectorAll("a[class*=mnu--xtab-sort]")].filter(a=>a.offsetHeight>0).map(a=>a.className.match(/mnu--xtab-sort[-a-z]*/)[0])'
# => ["mnu--xtab-sort-asc","mnu--xtab-sort-desc","mnu--xtab-sort-all","mnu--xtab-sort-within"]
# Full menu text (metric leaf header): Sort All Values (Default) | Sort Within | Freeze Up to This Column | Hide Column | Aggregate By | Calculation | Shortcut Metric | Create Metric... | Number Format | Conditional Formatting | Show Totals | Edit Totals... | Show "Metrics" Label | Replace With | Rename... | Remove | Change Visualization | Copy Formatting | Paste Formatting
# Group header (e.g. col-id 0_0 'Jan 2020') menu text: Freeze Up to This Column | Hide Column | Keep Only | Exclude | Drill | Group | Calculation | Show Data... | Change Visualization | Copy Formatting | Paste Formatting  (NO sort)
# Viz Options hover menu: Change Visualization... | Configure Transaction | Show Totals | Edit Filter... | Select Target Visualizations | ... | More Options...  (NO sort)
# More Options... panel: Template | Layout | Spacing  (NO sort)
```

Evidence: an earlier run Stage 6, dashboard BCIN8337-Dashboard-ModernGridViz (BFC91D3B95413E4A67FBEE86BD531A80), Library 26.07 authoring mode, confirmed modern ag-grid (visible .ag-root=1, .mstrmojo-Grid/.mstrmojo-GridGraph=0). Probed 4 menu surfaces on a clean, freshly-reloaded editor.
## To inventory a Library dashboard's datasets + available objects, read the dataset panel's innerText as one string — do NOT walk for leaf nodes (returns empty) and do NOT rely on per-node class selectors like [class*=metric] (return []). The panel text concatenates as: 'Datasets|All Dashboard Parameters|Create Parameter|<datasetName>|In memory|Create Objects|<attributes...>|<metrics...>'. Count occurrences of 'In memory' to get the dataset count.

```text
playwright-cli --raw eval '() => {
  const panel = document.querySelector("[class*=DatasetPanel], [class*=dataset-panel], .mstrmojo-VIPanel");
  const t = panel.innerText;
  return { datasetCount: (t.match(/In memory/g)||[]).length, verbatim: t };
}'
# BCIN8337-Dashboard-ModernGridViz =>
# datasetCount: 1
# verbatim: "DatasetsAll Dashboard ParametersCreate ParameterReportIn memoryCreate ObjectsCategoryMonthRegionYearAvg (Region)Cost2Profit1Row Count"
# i.e. ONE dataset named "Report"; attributes Category/Month/Region/Year; metrics Avg (Region)/Cost2/Profit1/Row Count.

# Cross-check the axis itself (ag-grid virtualizes horizontally — scroll before tallying):
playwright-cli --raw eval '() => {
  const vp = document.querySelector(".ag-body-horizontal-scroll-viewport") || document.querySelector(".ag-center-cols-viewport");
  const seen = new Set();
  const tally = () => document.querySelectorAll(".ag-header-container .ag-header-row-column .ag-header-cell").forEach(c => { const id=c.getAttribute("col-id"); if(id) seen.add(id+" :: "+c.textContent.trim()); });
  let pos=0; const max=vp.scrollWidth;
  while (pos < max) { vp.scrollLeft = pos; tally(); pos += 600; }
  vp.scrollLeft = max; tally(); vp.scrollLeft = 0;
  return [...seen].length;
}'  # => 45
```

Evidence: an earlier run Stage 6, dashboard BCIN8337-Dashboard-ModernGridViz. The dataset panel renders its whole tree as ONE unbroken text node — innerText has no newlines and a leaf-element walk (children.length===0) returns []. Reading .innerText as a single string was the only reliable way to inventory it. Cross-checked against the live grid: a stepped horizontal scroll tallied 45 leaf columns = {Category:1, Profit1:36, Cost2:8}, matching the dataset's metric list and confirming no typed metric exists on either the dataset or the axis.
## Whether the modern-grid column-header context menu exposes Advanced Sort (mnu--xtab-sort-adv) depends on which dashboard PAGE is open, not just the dashboard object — the default page can silently suppress it while a named page (e.g. AttributeOnTopOfMetric, GUID K53--K46) exposes it. Always navigate via the page-qualified edit URL (<projectId>/<dashboardId>/<pageId>--<chapterId>/edit), never the bare dashboard object URL, when a scenario needs to exercise column-axis Advanced Sort on BCIN8337-Dashboard-ModernGridViz.

```text
playwright-cli goto "https://<host>/MicroStrategyLibrary/app/<projectId>/<dashboardId>/K53--K46/edit"
# then right-click a column header and enumerate:
playwright-cli click <columnheaderRef> right
playwright-cli --raw eval '() => Array.from(document.querySelectorAll("a[class*=mnu--]")).map(a => a.className.match(/mnu--[a-z0-9-]+/)?.[0]).filter(Boolean)'
# => includes "mnu--xtab-sort-adv" on K53--K46; ABSENT on the dashboard's default page
```

Evidence: an earlier run scenario-06 (Float data type), dashboard BCIN8337-Dashboard-ModernGridViz, page K53--K46 (AttributeOnTopOfMetric) reached via the pinned edit URL .../BFC91D3B95413E4A67FBEE86BD531A80/K53--K46/edit. Right-clicking a Cost2 column header opened the mstrmojo-xtab-menu and a[class*=mnu--] enumeration returned mnu--xtab-sort-adv (Advanced Sort) present, alongside sort-asc/-desc/-sort-all/-sort-within. Scenario-05, run before the page-pinning fix, right-clicked on a different page (WF7B0E58E0AEA4604A0EE154D3B823763--K46, the dashboard's default page) and found mnu--xtab-sort-adv absent from the same context menu.
## The BCIN8337-Dashboard-ModernGridViz fixture's single dataset carries exactly 4 generic metrics (Avg (Region)/Cost2/Profit1/Row Count) with no per-data-type variants, so EVERY metric-data-type-columns check bound to this dashboard (Integer/Long/Float/Double/Big Decimal/Date/...) is structurally blocked the same way regardless of which value is under test — it is a shared fixture-expressiveness ceiling, not a per-type product defect. mstrmojo dataset metric objects key the display name as `n`, not `name` (name lives at ds.mx[i].n; ds.att[i].n for attributes).

```text
playwright-cli --raw eval '() => { const m = Object.values(mstrmojo.all).find(o=>o&&o.defn&&o.defn.layouts); const ds = Object.values(m.datasets)[0]; return Object.values(ds.mx).map(x=>x.n); }'
```

Evidence: scenario-08--Library-Dashboard-ModernGridViz--authoring (Big Decimal), corroborating scenario-04 (Integer) and scenario-05 (Long): dataset panel innerText 'DatasetsAll Dashboard ParametersCreate ParameterReportIn memoryCreate ObjectsCategoryMonthRegionYearAvg (Region)Cost2Profit1Row Count' and independent mstrmojo model read (ds.mx entries via key 'n', not 'name') both return the same 4 fixed metrics on every page of BCIN8337-Dashboard-ModernGridViz (BFC91D3B95413E4A67FBEE86BD531A80): Avg (Region), Cost2, Profit1, Row Count.
## Library dashboard editor keeps every visited page's .ag-root/.mstrmojo-VIBox in the DOM at offsetHeight 0, so index-based .ag-root[N] picks a STALE page grid after in-app page navigation; always gate on offsetHeight > 0.

```text
playwright-cli --raw eval '() => { const g = [...document.querySelectorAll(".ag-root")].find(r => r.offsetHeight > 0); return { headerGroups: [...g.querySelectorAll(".ag-header-group-cell")].map(h=>h.textContent.trim()).slice(0,8), headers: [...g.querySelectorAll(".ag-header-cell")].map(h=>({colId:h.getAttribute("col-id"), txt:h.textContent.trim()})) }; }'
```

Evidence: an earlier run scenario-14. On dashboard BCIN8337-Dashboard-ModernGridViz, after in-app CONTENTS-tree navigation from page AttributeOnTopOfMetric to MetricOnTopOfAttribute, document.querySelectorAll('.ag-root') returned 2 nodes: index 0 = the PREVIOUS page's grid at offsetHeight 0 (still showing header groups Region/Central/Mid-Atlantic), index 1 = the live grid (header groups '',Cost2,Cost2). Index-based .ag-root[0] silently returned the STALE page's structure and would have produced a wrong verdict. Same for .mstrmojo-VIBox (mstr235 h=0, mstr501 h=948). A third page added a third pair (mstr724).
## Advanced Sort lives on the METRIC header's context menu; when the metric sits on TOP of the column axis it is an .ag-header-group-cell, not an .ag-header-cell, so a leaf-header right-click returns an attribute-element menu with no sort entries and falsely looks like UI_CONTROL_ABSENT.

```text
# Metric on top of column axis => metric is a header GROUP cell. Tag within the VISIBLE root (col-id is not unique page-wide), then real right-click.
playwright-cli --raw eval '() => { const g = [...document.querySelectorAll(".ag-root")].find(r => r.offsetHeight > 0); const cell = [...g.querySelectorAll(".ag-header-group-cell")].find(h => h.textContent.trim() === "Cost2"); cell.setAttribute("data-qa-target", "metric-top-group"); return cell.getAttribute("col-id"); }'
playwright-cli click '[data-qa-target="metric-top-group"]' right
```

Evidence: an earlier run scenario-14, dashboard BCIN8337-Dashboard-ModernGridViz page MetricOnTopOfAttribute (column axis Cost2 -> Region). Right-click on .ag-header-cell[col-id=cost21central10] (the Region ELEMENT leaf header) returned a menu with NO sort entries at all: Keep Only, Exclude, Drill, Group, Calculation, Show Data..., Change Visualization. Right-click on the .ag-header-group-cell whose text is Cost2 returned the metric menu: Advanced Sort ..., Aggregate By, Calculation, Shortcut Metric, Create Metric..., Show Totals, Show "Metrics" Label, Rename..., Remove, Change Visualization.
## col-id is per-grid, not per-page: sibling grids on one dashboard page reuse identical col-ids (1_0, airlineName0). Scope by the container's embedded vizKey via an [id*="<vizKey>"] attribute-substring selector to get a unique, index-free handle.

```text
// col-id collides across grids on the same page -> unique-selector required by playwright-cli click
// The container id contains '*' and cannot be used as a bare #id selector; use [id*=...] substring:
playwright-cli --raw eval '() => [...document.querySelectorAll(".ag-root")]
  .filter(r => r.offsetHeight > 0)                 // gate visibility: visited pages persist at height 0
  .map(r => ({ containerId: r.closest("[id]").id,  // e.g. *lK36*kKCDF097C91742525E3723EEA9D3D39803*x1*t...
               headers: [...r.querySelectorAll(".ag-header-cell")].map(h => h.innerText.trim()) }))'

// pick the grid by its VERIFIED headers, then scope every later selector by its vizKey:
playwright-cli click '[id*="KCDF097C91742525E3723EEA9D3D39803"] .ag-header-group-cell[col-id="1_0"]' right
// verify uniqueness first: document.querySelectorAll(scopedSel).length === 1
```

Evidence: an earlier run scenario-17, Advanced Sort Test Dashboard C6905BA4FA4929EC00121BBC1BBB8632 page 'attr and metric in col - top' (W8E44222BADC04C87B1C3283257A87284--K46). Two grids on one page BOTH carry .ag-header-group-cell[col-id=1_0]: document.querySelectorAll('.ag-header-group-cell[col-id="1_0"]').length === 2. Each grid's mstrmojo container id embeds its unique vizKey (e.g. *lK36*kKCDF097C91742525E3723EEA9D3D39803*x1*t...), so an [id*=vizKey] substring scope reduced the match to exactly 1 and let playwright-cli click accept it.
## Copied-group identity + positioning persist across save/reopen

A Copy-Group's fresh group identity (group node W-UUID) and every member's percentage|pixel positioning survive Save → close → reopen byte-identical. Model-level reopen oracle (more robust than DOM member counts):

```text
const dm=mstrmojo.all['mstr77']; const cur=dm.defn.layouts.find(l=>l.k===dm.currlaykey); const u=cur.units;
// group node = type-9 W-key wrapping 5 leaf members {102,106,107,111,521}; members wrap via pnk===groupKey and each member.rk === groupKey;
// per-member coords: u[groupKey].layoutXML.floatChildren.children[0].children[].{left,top,width,height} as 'PCT|PXpx' pairs
```

## Two-pass count rule — in-DOM vs visible

Library 26.07 keeps inactive panels' contents and previously-visited pages' contents in the DOM with `offsetHeight === 0`. Two queries answer two different questions:

| Question | Use |
|---|---|
| "Is the fixture structurally intact across pages + panels?" | **In-DOM**: `document.querySelectorAll(<sel>).length` |
| "What does the current screenshot show?" | **Visible**: `[...querySelectorAll(<sel>)].filter(e => e.offsetHeight > 0).length` |

```bash
playwright-cli --raw eval '() => ({
  inDom: {
    vibox:         document.querySelectorAll(".mstrmojo-VIBox").length,
    textbox:       document.querySelectorAll(".mstrmojo-VITextBox").length,
    panelStackBox: document.querySelectorAll(".mstrmojo-PanelStackBox").length,
    filterBoxes:   document.querySelectorAll(".mstrmojo-FilterBox").length,
    nestedGroups:  document.querySelectorAll(".mstrmojo-GroupContainer .mstrmojo-GroupContainer").length
  },
  visible: {
    vibox:   Array.from(document.querySelectorAll(".mstrmojo-VIBox")).filter(v => v.offsetHeight > 0).length,
    textbox: Array.from(document.querySelectorAll(".mstrmojo-VITextBox")).filter(v => v.offsetHeight > 0).length,
    filterBoxes: Array.from(document.querySelectorAll(".mstrmojo-FilterBox")).filter(v => v.offsetHeight > 0).length
  },
  panelTabs: Array.from(document.querySelectorAll(".mstrmojo-VITab")).filter(t => t.offsetHeight > 0).map(t => ({ name: t.textContent.trim(), active: t.className.includes("selected") }))
})'
```

## User-group count — parent-is-GroupContainer filter

The descendant selector `.mstrmojo-GroupContainer .mstrmojo-GroupContainer` over-counts when any child panel is in free-form mode (each adds a panel-level framework wrapper that descendant-matches the page-level wrapper). The canonical query works across every panel-layout combination:

```bash
playwright-cli --raw eval '() => {
  const userGroups = Array.from(document.querySelectorAll(".mstrmojo-GroupContainer"))
    .filter(g => g.parentElement?.classList?.contains("mstrmojo-GroupContainer"));
  return {
    userGroupCount: userGroups.length,
    visibleOnly:    userGroups.filter(g => g.offsetHeight > 0).length,    // current-page user groups
    perGroupSummary: userGroups.map(g => ({
      insidePanelStack: !!g.closest(".mstrmojo-DocPanelStack"),
      vibCount: g.querySelectorAll(".mstrmojo-VIBox").length
    }))
  };
}'
```

See [`./groups.md`](./groups.md) for full rationale.

## Per-widget membership — `contains()` is more reliable than child traversal

```bash
playwright-cli --raw eval '() => {
  const userGroup = Array.from(document.querySelectorAll(".mstrmojo-GroupContainer"))
    .find(g => g.parentElement?.classList?.contains("mstrmojo-GroupContainer"));
  return {
    vizAinGroup:   !!userGroup?.contains(document.getElementById("<vizA-id>")),
    vizBinGroup:   !!userGroup?.contains(document.getElementById("<vizB-id>")),
    filterInGroup: !!userGroup?.contains(document.querySelector(".mstrmojo-FilterBox")),
    textInGroup:   !!userGroup?.contains(document.querySelector(".mstrmojo-VITextBox"))
  };
}'
```

## Per-page state verification post-reopen

```bash
playwright-cli --raw eval '() => ({
  c: document.querySelector(".macro-current-chapter-name")?.textContent,
  p: document.querySelector(".macro-current-page-name")?.textContent,
  ff: document.querySelector("[data-feature-id=\"authoring-toolbar-toggle-manual-mode\"]")?.classList?.contains("on"),
  visBound: Array.from(document.querySelectorAll(".mstrmojo-VIBox")).filter(v => v.offsetHeight > 0 && !v.querySelector(".ghost-vis-desc")).length,
  visEmpty: Array.from(document.querySelectorAll(".mstrmojo-VIBox")).filter(v => v.offsetHeight > 0 &&  v.querySelector(".ghost-vis-desc")).length,
  fb:       Array.from(document.querySelectorAll(".mstrmojo-FilterBox")).filter(v => v.offsetHeight > 0).length
})'
```

Layout-mode (`ff`) is part of the saved page definition and persists per-page across save + reopen — see [`./layout-modes.md`](./layout-modes.md) § "Per-page layout-mode state is serialized…".

## Selector & vis-as-filter post-reopen signals

| What to verify | Selector / Query |
|---|---|
| Filter has explicit targets bound | `.btn-select-targets` is **absent** from the FilterBox subtree after Apply |
| Vis-as-filter source on a regular viz | LAYERS row icon `mstr-antd-icon ut521` (regular vizes have `ut522`) |

```bash
# Filter has-targets
playwright-cli --raw eval '() => ({
  filtersCount:          Array.from(document.querySelectorAll(".mstrmojo-FilterBox")).filter(v => v.offsetHeight > 0).length,
  filtersWithTargets:    Array.from(document.querySelectorAll(".mstrmojo-FilterBox")).filter(v => v.offsetHeight > 0 && !v.querySelector(".btn-select-targets")).length,
  filtersWithoutTargets: Array.from(document.querySelectorAll(".mstrmojo-FilterBox")).filter(v => v.offsetHeight > 0 &&  v.querySelector(".btn-select-targets")).length
})'

# Vis-as-filter sources (LAYERS panel)
playwright-cli --raw eval '() => Array.from(document.querySelectorAll(".ant-tree .ant-tree-treenode-draggable")).filter(e => e.offsetHeight > 0).map(r => {
  const label = r.querySelector(".ant-tree-title")?.textContent?.trim();
  const iconCls = r.querySelector(".ant-tree-iconEle .mstr-antd-icon")?.className?.toString()?.trim() || "";
  return { label, isSource: iconCls.includes("ut521"), isRegular: iconCls.includes("ut522") };
})'
```

See [`../selector-catalog.md`](../selector-catalog.md) for the binding flows that produce these signals.

## Toolbar disabled-control contract

Toolbar controls are `.mstr-nav-icon` (Undo/Redo/Reset are `div[role=button]`). **Disabled** = `aria-disabled='true'` AND class `disabled` AND `tabindex='-1'`; **enabled** = `aria-disabled='false'` (or null) AND `tabindex='0'` — all three stay in sync. Tab traversal skips disabled controls, but they remain `.focus()`-able and inert (Enter/Space no-op) when force-focused — gating is at the handler, not just tab-skip.

```bash
playwright-cli --raw eval '() => Array.from(document.querySelectorAll(".mstr-nav-icon")).filter(e => e.offsetHeight > 0).map(e => ({ ariaLabel: e.getAttribute("aria-label"), tabIndex: e.getAttribute("tabindex"), ariaDisabled: e.getAttribute("aria-disabled") }))'
```

Reset's disabled `aria-label` is verbose: `Reset is disabled because this dashboard is in original status.`

## Invalid-URL probe — does a previously-saved dashboard ID still exist?

Direct-navigating to `/<libraryRoot>/<projectId>/<dashboardId>` for a deleted / never-saved / wrong `<dashboardId>` renders an **`Invalid URL` alertdialog** with subtitle `Please double check the shared link.` and a `Show details` link + `OK` button. The page title stays `Library` (not a dashboard title) and `location.href` stays at the original direct-nav URL.

Useful for orchestration: when a prior `result.json` records a dashboard ID, attempting GOTO + reading the dialog text is a 1-call existence check — no delete-then-recreate step needed when the dialog appears.

```bash
playwright-cli goto "<libraryRoot>/<projectId>/<dashboardId>"
sleep 5
playwright-cli --raw eval '() => {
  const dialog = document.querySelector("[role=alertdialog], [class*=alert]");
  return { invalid: !!dialog?.textContent?.includes("Invalid URL"), pageTitle: document.title };
}'
# { invalid: true }  -> object does not exist in env; no deletion needed
# { invalid: false, pageTitle: "<DashboardName> | ..." } -> object exists; proceed with delete-then-recreate
```

## Read a dossier's grid STRUCTURE off the DocModel `gsi` — no clicking, no REST. Each viz model's `templateInterface.data.gsi[]` lists rows/cols/pages/metrics/subtotals/sorts in template unit ORDER, so it answers "which page has which grid shape" (metric position top/middle/bottom, attribute counts, subtotals applied) for every page in one read.

```js
// doc model = the mstrmojo.all entry whose .model has a .toc
//   model.toc            -> [{key, name, pages:[{key, name, link}]}]   authoritative chapter/page list with REAL keys
//   model.defn.layouts[] -> one per chapter; loaded:false until that chapter is visited (lazy)
//   model.datasets       -> {att, mx} with t/st/um per object
// viz models = mstrmojo.all entries that have a .gridData
//   <vizModel>.templateInterface.data.gsi[] = { k (vizKey), datasetId, rows[], cols[], pages[], mx[], subtotals{}, sorts[] }
```

- `gsi.rows` / `gsi.cols` keep template unit order (not normalised), so the position of the `Metrics` unit is trustworthy. Corroborate on rendered `.ag-cell` before asserting.
- The `Metrics` placeholder unit is `{did:"-1", t:4, n:"Metrics"}`; exclude it when counting attributes. Attributes are `t=12`, `st=3072` = plain attribute. Metric `st=1024` = plain metric, `um:true` marks a derived metric.
- `onf`/`nf` is number FORMAT, not data type (`nfs:"0"` vs `"#,##0.00"` only hints Integer vs Double).
- Subtotals are applied when `gsi.subtotals.unitSubtotals/axisSubtotals/customSubtotals` is non-empty; `availableSubtotals` is only the catalogue (11-13 entries even when none apply).
- Outline/table modes are viz-model flags: `isOutlineMode`, `isOutlineStandardMode`, `isOutlineCompactMode`, `isTableViewMode`, `isMultiRowSetsMode`. Page-by units = `gsi.pages`.
- **One visible `.ag-root` but MORE THAN ONE `gsi` entry in the same viz = multi-row-set / multi-column-set grid**, the shape that suppresses `Advanced Sort ...` (see [./pages-and-chapters.md](./pages-and-chapters.md)).
- View-mode residue gate: Library sets `document.title` to `"<dashboard> | <chapter> | <page>"`. Poll it after every `goto` and extract only once it names the intended page; `location.href` changes before the new page renders. Pair with `offsetHeight > 0` to skip grids kept mounted at zero size from earlier pages.

Evidence: Library 26.07 (11.6.0700), Advanced Sort Test Dashboard and BCIN8337-Dashboard-ModernGridViz on tec-l-1183620; 18 page navigations read via the DocModel. Page `K53--K46` (1 gsi) offered Advanced Sort; the `Column set` page (2 gsi in one viz) did not.
