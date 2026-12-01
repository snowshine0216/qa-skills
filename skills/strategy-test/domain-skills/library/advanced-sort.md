**Purpose:** Durable notes for advanced sort on library.
**Related:** [./README.md](./README.md)

## Dashboard Advanced Sort state PERSISTS SERVER-SIDE PER USER WITH NO SAVE — arrival row order is never a baseline, it is whatever the last session left.

Applying a sort, then doing a full reload, leaves the order intact byte-for-byte and the modal
re-displaying the rule. A rule DELETION persists identically. Nobody clicks Save. A quick-sort from the
header menu is not ephemeral either — it writes into Advanced Sort slot 1, so both surfaces share one
persisted sort model. **Consequence: concurrent sessions running as the same user silently rebaseline
each other's grids. "Do not save" is necessary but NOT sufficient.**

```text
// ALWAYS read the RULES, never infer state from row order:
[...document.querySelectorAll('.mstr-advanced-sort-item')].map(li => [
  (li.querySelector('.mstr-advanced-sort-metricSelect input')||{}).value,
  (li.querySelector('.mstr-advanced-sort-rowContextSelect input')||{}).value,
  (li.querySelector('.mstr-advanced-sort-sortSelect input')||{}).value
])
// [] slots all-empty => genuine default. Non-empty => residue from an earlier session, NOT a fixture property.

// Reset to the true default first, then diff against THAT. Both buttons need scoping —
// a bare class selector strict-mode-fails on 3 matches, and piping masks it as success:
playwright-cli click '.mstr-advanced-sort-item:nth-of-type(1) .mstr-advanced-sort-delete'
playwright-cli click '.mstr-advanced-sort-actions button.rc_base_button_Primary__5f917e06'   // OK
```

Method that survives this: rest every verdict on a **within-lane differential** — reset to default,
drive DESCENDING first (the default is usually already ascending, so an ascending-only test is a no-op
oracle that cannot distinguish a working sort from a dead pipeline), then flip to ascending and require
an exact reversal. Leave the fixture clean or you poison the next session.

Evidence: On 'Advanced Sort Test Dashboard' (C6905BA4FA4929EC00121BBC1BBB8632), page 'Grid structure |
attr and metric in col - top' (W8E44222BADC04C87B1C3283257A87284--K46): one session applied a Descending
sort, reloaded (title-gated), and the order survived byte-for-byte with the modal re-showing the rule; a
rule deletion also survived a reload. Corroborated across four independent sessions — one arrived to a
saved 'Avg Delay (min)'/'2011'/Ascending rule on this page; a later one found **all three slots empty and
the grid at the alphabetical default**, because a sibling had deleted the rule and the deletion persisted.
The saved sort is therefore **per-user mutable server-side state, not a shipped property of the page.**

## On a metric-on-top crosstab, the metric group-cell context menu offers Advanced Sort but NO quick-sort entries — the quick-sort items present on flat metric headers are absent here.

```text
// metric-on-top => the metric name lives on the GROUP cell; scope by vizKey, never by .ag-root index
const SEL = '[id*="KCDF097C91742525E3723EEA9D3D39803"] .ag-header-group-cell[col-id="2_0"]'; // 'Avg Delay (min)'
// playwright-cli click "$SEL" right     <-- verb is `click <t> right`, NOT `rightclick`
// then:
playwright-cli click '.mstrmojo-ui-Menu-item.mnu--xtab-sort-adv'
// NOTE: col-id '2_0' is NOT unique page-wide (2 hits) — the vizKey scope is load-bearing.
```

Evidence: Right-clicking the metric NAME cell when metrics are on top — a .ag-header-group-cell, NOT .ag-header-cell — on page 'attr and metric in col - top' yields a 9-node .mstrmojo-ui-Menu-item list whose only enabled sort affordance is 'Advanced Sort ...' (a.mnu--xtab-sort-adv). Full menu: Advanced Sort ... / Freeze Up to This Column / Hide Column / Show Totals (mnu--xtab-show-total) / Replace With. There are NO quick-sort entries at all here — no mnu--xtab-sort-asc, no mnu--xtab-sort-desc, and none of the 'Sort All Values (Default)' / 'Sort Within' / 'Sort Within an Attribute' items that the same dashboard's flat metric-header menu (page K53--K46) does show.
## Advanced Sort is reached from the report CONSUMPTION view (no /edit needed) by right-clicking a metric column header; the column menu offers 'Sort Within an Attribute', 'Advanced Sort ...', Drill, Number Format, Show Totals, Move, Add Metrics, Remove. The dialog renders a fixed 3-slot key table (Order 1/2/3 x Sort by | Criteria | Direction) plus a Rows/Columns axis toggle (.mstr-toggle-btn, aria-selected) and a 'Sort metrics hierarchically' checkbox. On a report carrying NO saved sort the dialog opens cleanly (no crash): all 3 slots' Sort by + Criteria comboboxes are empty and Direction defaults to 'Ascending', identically on BOTH the Rows and Columns tabs. Cancel = .mstr-advanced-sort-cancel-button leaves the grid untouched (0 sorted headers). The dialog is NOT reachable from the menubar (File/Format/View/Help only), and in /edit mode the grid does not render while Data Retrieval is Paused, so the column-header right-click is unavailable there.

```text
# consumption view (NO /edit): right-click a metric column header -> 'Advanced Sort ...'
playwright-cli click '[data-qa-hdr="1"]' right    # tag via .ag-header-cell innerText == 'Revenue'
# menu anchor needs a REAL playwright click (tag the leaf whose textContent === 'Advanced Sort ...')
playwright-cli click '[data-qa-advsort="1"]'
# dialog root resolves off the cancel button; read empty state:
#   root.innerText == 'Advanced Sort|Order|Sort by|Criteria|Direction|1|2|3|Rows|Columns|Sort metrics hierarchically|Cancel|OK'
#   [role=combobox] -> Sort by/Criteria value '' (unset), Direction aria-label 'Ascending'
# axis toggle: [...root.querySelectorAll('.mstr-toggle-btn')].find(t => t.innerText.trim() === 'Columns')
playwright-cli click '.mstr-advanced-sort-cancel-button'   # close WITHOUT modifying
```

Evidence: an earlier run Stage-5 object creation, report RPT_BCIN8337_NoSortGrid (C78AC468E04FBE2531D5ABAD4806C39F), Library 26.07 consumption view
## Metric position on the grid column axis decides whether QUICK-SORT affordances exist on the metric header menu: metric NOT innermost (top/middle) renders as .ag-header-group-cell and its menu has NO quick-sort (no asc/desc icons, no 'Sort All Values (Default)', no 'Sort Within') - only 'Advanced Sort ...'. Metric innermost (bottom) renders as .ag-header-cell.ag-header-cell-sortable and gains all four. Advanced Sort is present in ALL positions.

```text
// Positive-controlled quick-sort probe. advSort must be 1 in both arms, else the probe is broken.
// Right-click the metric NAME cell first (group cell when metric is top/middle, leaf header cell when bottom).
playwright-cli --raw eval '() => { const items=[...document.querySelectorAll(".mstrmojo-ui-Menu-item")].filter(i=>i.offsetHeight>0 && !/separator/.test(i.className)); return { itemCount: items.length, advSort: document.querySelectorAll(".mnu--xtab-sort-adv").length, quickSortAsc: document.querySelectorAll(".mnu--xtab-sort-asc").length, quickSortDesc: document.querySelectorAll(".mnu--xtab-sort-desc").length, sortAllValues: items.filter(i=>/Sort All Values/.test(i.innerText)).length, sortWithin: items.filter(i=>/^Sort Within/.test(i.innerText.trim())).length }; }'
```

Evidence: an earlier run scenario-14, Advanced Sort Test Dashboard C6905BA4FA4929EC00121BBC1BBB8632, pages 'attr and metric in col - top' (W8E44222BADC04C87B1C3283257A87284--K46) vs 'col - bottom' (W9218AC3C5584428197F48CC82A1C379A--K46), authoring /edit. Identical probe on both: top => itemCount 19, advSort 1, quickSortAsc 0, quickSortDesc 0, sortAllValues 0, sortWithin 0. bottom => itemCount 23, advSort 1, quickSortAsc 1, quickSortDesc 1, sortAllValues 1, sortWithin 1. advSort found on BOTH = positive control proving the probe works and the absence is real.
## The Advanced Sort modal's Columns-tab 'Sort by' enumeration is INVARIANT to metric position on the column axis. It always lists every attribute on the axis (in axis order) FIRST, then every metric - regardless of where the Metrics unit sits in template unit order. On the 'middle' page Metrics sits between Year and Month, yet the dropdown still lists Year, Month, then the metrics. Enumeration size tracks the axis unit SET (attribute count + metric count), never the metric's position.

```text
// The .mstr-rc-base-select combobox needs a real hover phase; approach then click.
// playwright-cli mousemove <x-60> <y>; mousemove <x> <y>; mousedown; mouseup
// Then read options AND prove the list is complete (never trust a screenshot - it closes the portal):
playwright-cli --raw eval '() => { const dd=[...document.querySelectorAll(".mstr-rc-base-dropdown, [role=listbox]")].filter(d=>d.offsetHeight>0); const opts=[...document.querySelectorAll("[role=option]")].filter(o=>o.offsetHeight>0); return { options: opts.map(o=>o.innerText.trim()), virtualized: dd[0] ? dd[0].scrollHeight>dd[0].clientHeight : null }; }'
```

Evidence: an earlier run scenario-14, dashboard C6905BA4FA4929EC00121BBC1BBB8632, authoring /edit, three title-gated pages. top (cols: Metrics > Year) => ['Year','Flights Cancelled','Avg Delay (min)']. middle (cols: Year > Metrics > Month) => ['Year','Month','Flights Cancelled','Avg Delay (min)']. bottom (cols: Year > Metrics) => ['Year','Flights Cancelled','Flights Delayed']. Every dropdown had scrollHeight==clientHeight (92/120/92) => not virtualized, full list rendered.
## A quick-sort on a flat metric leaf header is NOT a transient view sort — it writes into Advanced Sort rule slot 1, so quick-sort and Advanced Sort share one persisted sort model; resetting a quick-sort therefore means deleting the Advanced Sort rule + OK, not re-clicking the header.

```text
// metric-only-in-col => flat .ag-header-cell.ag-header-cell-sortable carries quick-sort (contrast: metric-on-top group cell has none)
const VK='B4E41675CE4A4DF79722D1234AC5AE7B';
// playwright-cli click '[id*="'+VK+'"] .ag-header-cell[col-id="flightsCancelled2"]' right
// playwright-cli click 'a.mnu--xtab-sort-desc'   <-- select by CLASS; innerText is EMPTY in authoring mode
// verify the quick-sort landed in the Advanced Sort model:
[...document.querySelectorAll('.mstr-advanced-sort-item')].map(li => [
  (li.querySelector('.mstr-advanced-sort-metricSelect input')||{}).value,
  (li.querySelector('.mstr-advanced-sort-sortSelect input')||{}).value
]) // => [['Flights Cancelled','Ascending'], ['',''], ['','']]
```

Evidence: an earlier run scenario-48. Page 'Grid structure | only metric in col' (K53--K46) of Advanced Sort Test Dashboard (C6905BA4FA4929EC00121BBC1BBB8632), authoring mode, viz 'Visualization 1' vizKey B4E41675CE4A4DF79722D1234AC5AE7B (rows Year+Month, columns = Flights Cancelled ONLY). Right-clicking the flat metric leaf header yielded quick-sort entries: mnu--xtab-sort-asc (aria-label 'Sort Ascending', EMPTY innerText), mnu--xtab-sort-desc, mnu--xtab-sort-all 'Sort All Values (Default)' (checked), mnu--xtab-sort-within, mnu--xtab-sort-within-attr, mnu--xtab-sort-adv. Descending reordered to 3526/1061/982/796/503/495/454...; Ascending to 101/101/104/120/131/145/175... — exact inversion. Re-opening Advanced Sort after the quick-sort showed slot 1 populated = 'Flights Cancelled' / 'Flights Cancelled' / 'Ascending'.
## Advanced Sort modal reset requires slot-scoped selectors: the delete button and the footer OK button are both non-unique page-wide and strict-mode-fail unless scoped to the rule item / the .mstr-advanced-sort-actions footer.

```text
# delete rule 1 (per-slot scope — bare .mstr-advanced-sort-delete matches every slot)
playwright-cli click '.mstr-advanced-sort-item:nth-of-type(1) .mstr-advanced-sort-delete'
# commit (bare Primary class matches 3 nodes app-wide, only 1 visible)
playwright-cli click '.mstr-advanced-sort-actions button.rc_base_button_Primary__5f917e06'
# cancel without mutating
playwright-cli click '.mstr-advanced-sort-cancel-button'
```

Evidence: an earlier run scenario-48. `playwright-cli click '.mstr-advanced-sort-delete'` and `click 'button.rc_base_button_Primary__5f917e06'` both died with 'strict mode violation: resolved to 3 elements'. The delete has one node per rule slot (3 slots); the Primary-button class matches 3 nodes app-wide of which only 1 is visible — so a visibility-gated eval count of 1 does NOT predict playwright's strict-mode match count. Scoping to '.mstr-advanced-sort-item:nth-of-type(1) .mstr-advanced-sort-delete' and '.mstr-advanced-sort-actions button.rc_base_button_Primary__5f917e06' both resolved to exactly 1 and worked.
## On a crosstab, .mstr-advanced-sort-rowContextSelect is the COLUMN-AXIS element picker (Year), not a row option -- it is what makes a metric sort well-defined when the metric repeats across the column attribute; selecting a metric auto-populates it with the first element.

```text
// crosstab metric sort: pick metric, then the column-axis element it keys on.
// Both comboboxes need the HOVER phase; a bare .click() no-ops -> zero options.
const open = (sel) => { const el=document.querySelector('.mstr-advanced-sort-item '+sel); const t=el.querySelector('input')||el;
  ['pointerover','pointerenter','mouseover','mouseenter'].forEach(n=>t.dispatchEvent(new PointerEvent(n,{bubbles:true})));
  t.focus();
  ['pointerdown','mousedown','pointerup','mouseup','click'].forEach(n=>t.dispatchEvent(new PointerEvent(n,{bubbles:true,cancelable:true}))); };
open('.mstr-advanced-sort-metricSelect');    // => ['Airline Name','Flights Cancelled','Avg Delay (min)']
open('.mstr-advanced-sort-rowContextSelect'); // => ['2011','2010','2009']  (column-axis Years)
// delete a rule (removes the slot entirely):
document.querySelector('.mstr-advanced-sort-item button.mstr-advanced-sort-delete').click();
```

Evidence: an earlier run scenario-53 on the cross-tab page 'attr and metric in col - top' (rows: Airline Name, cols: Metrics > Year). Opening .mstr-advanced-sort-rowContextSelect enumerated exactly ['2011','2010','2009'] with scrollHeight===clientHeight. Binding slot1 = Avg Delay (min)/2011/Descending then flipping to Ascending drove an exact reversal of all 9 non-null rows (7,094.53..2,162.28 <-> 2,162.28..7,094.53), N/A pinned last in BOTH directions. Rule removal is button.mstr-advanced-sort-delete (aria-label='Delete'), which drops the whole slot (3 slots -> 2).
## On an OUTLINE/hierarchical-nested grid, a metric sort does NOT reverse the grid wholesale between Desc and Asc — only the children within each group reverse exactly. Groups reposition by their LEAD child value (max under Descending, min under Ascending), so the flat-grid 'expect exact reversal' oracle FAILS at group level and manufactures a false failure.

```text
// Correct oracle for outline grids: assert per-group child reversal + group monotonicity by lead child.
// NEVER assert whole-grid reversal on an outline.
const scope = document.querySelector('[id*="<vizKey>"]');
const rows = [...scope.querySelectorAll('.ag-row')].filter(r => r.offsetHeight > 0).map(r => ({
  y: Math.round(r.getBoundingClientRect().top),               // NOT style.top -- see sibling finding
  isGroup: r.getAttribute('row-id').startsWith('row-group-'), // outline group rows
  airline: (r.querySelector('[col-id="airlineName0-custom"]')||{}).innerText,
  metric: (r.querySelector('[col-id="flightsCancelled2"]')||{}).innerText
})).filter(r => r.y !== 0).sort((a,b) => a.y - b.y);
// group rows carry: row-id="row-group-<attr>-h<Name>;<GUID>;OUTLINE_SPLITTER;<Name>"
```

Evidence: an earlier run scenario-54, 'Advanced Sort Test Dashboard' (C6905BA4FA4929EC00121BBC1BBB8632) page 'Outline | Page 1' (WBC098EF89543494A8E3532A117AF13C3--KAC21C4C07A47922458E14B94460E4642), grid vizKey KD2BC2AED554E674EDDA85BA30B049BF0, rows = Airline Name > Origin Airport, metric Flights Cancelled. Drove Descending then Ascending. Children exactly reversed in 10/10 groups (27/27 child rows preserved), but the GROUP order was NOT an exact reversal: desc lead values 1667,1418,1026,982,889,784,660,595,485,350 vs asc lead values 2,7,72,86,100,128,155,185,195,210.
## On the Library outline grid the .ag-row elements are NOT absolutely positioned via style.top -- every row reports top:0. Sorting by style.top therefore yields DOM order, not visual order, which is exactly the 'DOM order != visual order' trap it was supposed to defend against.

```text
// WRONG on outline grids -- every row reports 0, sort is a no-op:
//   rows.sort((a,b) => (parseInt(a.style.top)||0) - (parseInt(b.style.top)||0));
// RIGHT -- true rendered order, and drop the y===0 offscreen/unrendered rows:
const ordered = [...scope.querySelectorAll('.ag-row')]
  .filter(r => r.offsetHeight > 0)
  .map(r => ({ y: Math.round(r.getBoundingClientRect().top), el: r }))
  .filter(r => r.y !== 0)
  .sort((a, b) => a.y - b.y);
```

Evidence: an earlier run scenario-54, outline grid vizKey KD2BC2AED554E674EDDA85BA30B049BF0 on 'Advanced Sort Test Dashboard' page 'Outline | Page 1'. Reading .ag-row style.top returned top:0 for ALL 37 rows, so sorting rows by style.top preserved raw DOM order and silently produced a bogus row sequence. getBoundingClientRect().top returned the true distinct rendered offsets and reproduced the visual order exactly.
## Changing Direction can silently UNCHECK 'Sort metrics hierarchically' (and re-disable its Total companion) — always re-assert #hrl-sort-checkbox.checked immediately before OK, and set Direction BEFORE checking the box.

```text
// Order matters: pick Direction FIRST, then tick the box, then RE-ASSERT before OK.
// A silently-cleared box commits a NON-hierarchical sort that still looks configured.
const cb = document.querySelector('#hrl-sort-checkbox');
// after every .mstr-advanced-sort-sortSelect change:
if (!cb.checked) cb.click();            // re-assert
console.assert(cb.checked === true, 'hierarchical intent was silently dropped');
// only now: document.querySelector('button:text-is("OK")')
```

Evidence: an earlier run scenario-50, 'Advanced Sort Test Dashboard' (C6905BA4FA4929EC00121BBC1BBB8632) page 'Hierarchical Sort | sort on rows' (K8D958D50654545053A703E9CFBBFE079--K2828FF3D2E43FE6C08C5559791AF07E4), grid vizKey 7DF8E2978E3E4DAF96F871B64D259706. Read #hrl-sort-checkbox.checked immediately after each mutation: check box -> checked=true, sttDisabled=false; then pick a new Direction in .mstr-advanced-sort-sortSelect -> checked=false, sttDisabled=true (silent). Reproduced twice on an uncommitted dialog (Ascending->Descending, and Descending->Ascending). NOT reproduced on a dialog reopened onto an already-committed hierarchical sort, where the box survived the same direction change. Trigger is therefore conditional, so the state must be re-read, never assumed.
## On a Library modern grid with a multi-attribute row set, the OUTER row attribute renders as .ag-spanned-cell outside .ag-row - iterating .ag-row cells silently drops it; map spanned cells to rows by vertical band, never by index or cell count.

```text
// Outer row attribute is NOT inside .ag-row -> map by visual band, not DOM order.
const root = [...document.querySelectorAll('.ag-root')].filter(r => r.offsetHeight > 0)[0];
const r0 = root.getBoundingClientRect();
// grab ALL body cells for the outer attribute (spanned OR per-row after a sort collapses spans)
const airCells = [...root.querySelectorAll(".ag-cell[col-id='airlineName0']")].map(e => {
  const b = e.getBoundingClientRect();
  return { name: (e.innerText||'').trim(), top: b.top - r0.top, bot: b.bottom - r0.top };
});
const rows = [...root.querySelectorAll('.ag-center-cols-container .ag-row')].map(r => {
  const b = r.getBoundingClientRect();
  const mid = (b.top + b.bottom)/2 - r0.top;
  const g = id => { const c = r.querySelector(`.ag-cell[col-id='${id}']`); return c ? (c.innerText||'').trim() : null; };
  return { mid, year: g('year1'), fc: g('flightsCancelled2') };
}).sort((a,b) => a.mid - b.mid);   // sort by VISUAL top; DOM order != visual order
const owner = mid => (airCells.find(s => mid >= s.top - 1 && mid <= s.bot + 1) || {}).name || '?';
// => rows.map(r => [owner(r.mid), r.year, r.fc])
// NOTE: col-id here is SEMANTIC (airlineName0/year1/flightsCancelled2), unlike the
// crosstab pages' positional '2_0' ids. Verify col-id per page; do not assume either scheme.
```

Evidence: an earlier run scenario-58, 'Advanced Sort Test Dashboard' page 'Metric type | OP' (K933BE2ADD44F5C8595311EAEFB2ABFF4--KE65079C2074F49342561ADA39D92FDA6). Reading rows via .ag-row > .ag-cell returned only [year1, flightsCancelled2, flightsDelayed3] for all 29 rows - the outer attribute 'Airline Name' was silently ABSENT, because with rows Airline Name > Year the outer attribute renders as .ag-spanned-cell OUTSIDE any .ag-row (closest('.ag-row') === null). A reader that iterates .ag-row cells therefore drops the outer attribute entirely and cannot see the default alphabetical sort key. After a metric sort breaks the grouping, spans collapse to per-row cells (29 rows -> 28 airline cells, since two consecutive United rows still merged), so the cell COUNT is not stable either.
## Hierarchical group-total sort is verifiable WITHOUT trusting arrival order: each group's members must sum to its own 'Total' and the group Totals must sum to the pinned grand-total row — an internal-consistency oracle that survives cross-lane state pollution.

```text
// Self-checking oracle for hierarchical+Total sort — independent of arrival state.
// 1. group rows by their 'Total' subtotal row; 2. assert both invariants:
const sum = a => a.reduce((x, y) => x + y, 0);
const subtotalsConsistent = Object.entries(within)          // {total: [memberValues]}
  .every(([tot, members]) => sum(members) === Number(tot));  // group key IS the subtotal
const grandTotalMatches = sum(Object.keys(within).map(Number)) === grandTotalRow0;
// 3. flip Desc->Asc and require EXACT reversal at group level AND within every group.
// Flat (non-hierarchical) sort fails this: it interleaves members across groups.
```

Evidence: an earlier run scenario-50 on page 'Hierarchical Sort | sort on rows', grid vizKey 7DF8E2978E3E4DAF96F871B64D259706 (the only one of the page's 3 .ag-root grids carrying subtotals — 11 'Total' cells). Verified hierarchical + subtotal='Total' sort on 'Flights Cancelled': DESC group totals [1753,1594,1549,1365,1110,1028,970,891,777,739]; ASC [739,777,891,970,1028,1110,1365,1549,1594,1753] — exact reversal at BOTH the group level and inside every group (e.g. US Airways Total 1594: DESC DCA 1418/BWI 169/IAD 7 -> ASC IAD 7/BWI 169/DCA 1418). Each group's members sum to its own Total and the 10 totals sum to 11776 = the grand-total row 0.
## On multi-grid dashboard pages the vizKey is embedded in an ancestor id as *k<vizKey>* on .mstrmojo-AgXtab — walk up from .ag-root and regex it out; all grids can be simultaneously visible so offsetHeight cannot disambiguate them.

```text
// Resolve a grid by vizKey (NOT by .ag-root index — this page has 3, all visible).
const keyOf = (agRoot) => {
  let n = agRoot;
  while (n) { const m = (n.id || '').match(/\*k([A-Z0-9]+)\*/); if (m) return m[1]; n = n.parentElement; }
  return null;
};
const gridFor = (KEY) => [...document.querySelectorAll('.ag-root')]
  .find(r => { let n = r; while (n) { if ((n.id||'').includes('*k'+KEY+'*')) return true; n = n.parentElement; } return false; });
// Scoped, page-unique header handle (col-id alone is NOT unique):
// '[id*="<vizKey>"] .ag-header-cell[col-id="flightsCancelled2"]'  -> exactly 1 hit
```

Evidence: an earlier run scenario-50, page 'Hierarchical Sort | sort on rows'. The page has 3 .ag-root grids, ALL visible (offsetHeight 944) — so an offsetHeight gate alone does NOT disambiguate them, and col-id is not page-unique ('flightsCancelled2' -> 105 page-wide hits, 'airlineName0' -> 49, 'originAirport1' -> 67). The vizKey is NOT on the .ag-root itself; it lives in an ancestor id of the form *l<layoutKey>*k<vizKey>*x1*t<ts> on the .mstrmojo-AgXtab node. Extracted via /\*k([A-Z0-9]+)\*/ walking up from .ag-root: 7DF8E2978E3E4DAF96F871B64D259706 (11 Total cells), WB416E04E0E254DDFB90BFFAAB2D57EF5 (0), D361CD431BD643F88100D2007270D666 (0).
## #hrl-sort-checkbox ('Sort metrics hierarchically') default lifecycle: at the empty-default Advanced Sort modal (all 3 rule slots blank) the checkbox is present but disabled=true AND checked=false; establishing ANY Sort-by key on the hierarchical row axis flips it to disabled=false while it stays checked=false (default UNCHECKED once enabled). The Total companion .mstr-advanced-sort-sttSelect input stays disabled until the checkbox is actually checked (the checkbox gates it). On this metric-only-in-col page the Rows-tab Sort-by combobox enumerates [Year, Month, Flights Cancelled] and picking the metric auto-populates Criteria (rowContextSelect) with the SAME metric name ('Flights Cancelled'), not a column element (columns hold no attribute).

```text
const cb=document.querySelector('#hrl-sort-checkbox');
// empty default -> {disabled:true, checked:false}; after a Sort-by key -> {disabled:false, checked:false}
const stt=document.querySelector('.mstr-advanced-sort-sttSelect input'); // stt.disabled true until cb.checked
```

Evidence: an earlier run scenario-25, Advanced Sort Test Dashboard C6905BA4FA4929EC00121BBC1BBB8632, page 'Grid structure | only metric in col' (K53--K46), viz vizKey B4E41675CE4A4DF79722D1234AC5AE7B (rows Year>Month, columns = Flights Cancelled only), authoring /edit.
## Metric DATA TYPE (Long/Integer/Double/Text/HTML) is never surfaced in the grid headers or the Advanced Sort modal — metrics appear by NAME only, and Library exposes no data-type selector. So a metric-data-type dimension (e.g. value=Long) is unsatisfiable unless the fixture already carries a metric of that type; the correct verdict is an evidenced block, not a hunt for a non-existent control.

```text
// Authoritative sortable-metric list = Advanced Sort Columns-tab 'Sort by' options; prove completeness, then match by name only.
// options were ['Year','Flights Cancelled','Avg Delay (min)'] with scrollHeight==clientHeight (92==92) => no hidden/Long metric.
const opts=[...document.querySelectorAll('[role=option]')].filter(o=>o.offsetHeight>0).map(o=>o.innerText.trim());
```

Evidence: an earlier run scenario-05, page 'attr and metric in col - top' (W8E44222BADC04C87B1C3283257A87284--K46), viz KCDF097C91742525E3723EEA9D3D39803, authoring.
## Read metric.dt off the mstrmojo client model as the authoritative metric-data-type oracle for ceiling probes

```text
dt mapping: 0=derived/other, 1=Integer, 6=Double (observed); Library has no metric data-type authoring UI so unlisted dt values are unauthorable
```

Evidence: On the col-top dashboard grid, reading metric.dt off the mstrmojo client model returned {Flights Cancelled: dt=1 (Integer), Avg Delay (min): dt=6 (Double)}; no metric with a Float/Long/Big Decimal dt exists on any dataset.
## Library report quick-sort does NOT update the header's aria-sort attribute — it stays 'none' even after a sort visibly applies, because the reorder is a server-side re-execution rather than an ag-Grid client sort; never use aria-sort as the sort oracle, read the cell values.

```text
// WRONG oracle -- stays 'none' after a successful quick-sort:
//   hdr.getAttribute('aria-sort')
// RIGHT -- read the metric cells in VISUAL order and diff:
const rows=[...root.querySelectorAll('.ag-row')].filter(r=>r.offsetHeight>0)
  .map(r=>({y:Math.round(r.getBoundingClientRect().top), cost:(r.querySelector('.ag-cell[col-id="cost3"]')||{}).innerText}))
  .filter(r=>r.y!==0).sort((a,b)=>a.y-b.y);
```

Evidence: On RPT_QuickSortReadyGrid (BF3D98DAD544B2A74E99F8B332D4743F) at /K53--K46/edit, grid vizKey KFDA44F8A46D3E8CDC0DA87ADEADC8265: BEFORE any sort the metric header .ag-header-cell[col-id='cost3'] reported aria-sort='none'. After clicking a.mnu--xtab-sort-desc the Cost column demonstrably reordered to strictly descending ($1,867..$26 across all 33 rows), yet the SAME header still reported aria-sort='none'. An oracle gated on aria-sort would have recorded a false 'sort did not apply' failure.
## The quick-sort/Advanced-Sort shared sort model holds on Library REPORTS too (not just dashboards): a quick-sort writes into Advanced Sort slot 1, and on a metric-only column axis the Criteria auto-fills with the metric name itself; resetting therefore means deleting the rule + OK, not re-clicking the header.

```text
// verify the quick-sort landed in the Advanced Sort model (report authoring):
[...document.querySelectorAll('.mstr-advanced-sort-item')].map(li => [
  (li.querySelector('.mstr-advanced-sort-metricSelect input')||{}).value,
  (li.querySelector('.mstr-advanced-sort-rowContextSelect input')||{}).value,
  (li.querySelector('.mstr-advanced-sort-sortSelect input')||{}).value
]) // => [['Cost','Cost','升序'], ['',''], ['','']]
// reset (slot-scoped -- bare selectors strict-mode-fail):
playwright-cli click '.mstr-advanced-sort-item:nth-of-type(1) .mstr-advanced-sort-delete'
playwright-cli click '.mstr-advanced-sort-actions button.rc_base_button_Primary__5f917e06'
```

Evidence: RPT_QuickSortReadyGrid (rows Year>Call Center>Region, columns = Metric Names with 5 metrics) at /K53--K46/edit. Right-clicking the flat metric leaf header 'Cost' yielded a 14-item menu with the FULL quick-sort set (mnu--xtab-sort-asc, -desc, -all 'Sort All Values (Default)', -within, -within-attr) plus mnu--xtab-sort-adv. After applying quick-sort, reopening 'Advanced Sort ...' showed slot 1 populated = ['Cost','Cost','升序'] — the Criteria (rowContextSelect) auto-populated with the METRIC NAME itself, not a column element, because the column axis carries only Metric Names and no attribute. Deleting slot 1 + OK returned the grid to the exact arrival baseline ($121,$28,$104,$142,$376,$538,$176,$102,$574,$183).
## Advanced Sort combobox options must be scoped to '.mstr-advanced-sort-metricSelect-dropdown' — a page-wide [role=option] text match hits editor-panel listboxes that duplicate the same metric names.

```text
const dd=document.querySelector('.mstr-advanced-sort-metricSelect-dropdown');
const t=[...dd.querySelectorAll('[role=option]')].find(o=>o.innerText.trim()===NAME);
['pointerover','mouseover','pointerdown','mousedown','pointerup','mouseup','click'].forEach(n=>t.dispatchEvent(new PointerEvent(n,{bubbles:true,cancelable:true})));
// direction list is the sibling '.mstr-advanced-sort-sortSelect-dropdown' -> ['升序','降序']
```

Evidence: On RPT_BCIN8337_DerivedMetricGrid (B333BD23C140ACC86EBC8F93557F8B66) at /K53--K46/edit, the Advanced Sort 'Sort by' dropdown is NOT the only [role=option] list on the page. A page-wide [role=option] query returned 16 options across 8 [role=listbox] nodes at three distinct x-offsets: x=1 (editor object-browser panel, 5 opts), x=391 (template/zone panel, 5 opts), and x=685 (the actual dialog, 6 opts). The metric name '(Revenue) - (Last Year's (Revenue))' appeared THREE times, once per list. Selecting by text match over the page-wide list therefore picks an editor-panel node, not the dialog option, and silently fails to bind the sort key.
## For a derived-metric sort check, pair the direction-differential with BOTH a dialog input.value key read AND a reconstructed source-metric ordering — a difference metric is order-distinguishable from its sources, so silent fallback is falsifiable rather than merely unproven.

```text
// reconstruct the rival ordering from the SAME grid read and count positional agreement
const revDesc=[...rows].sort((a,b)=>b.rev-a.rev).map(r=>r.mo);
const lyDesc=[...rows].sort((a,b)=>(b.rev-b.der)-(a.rev-a.der)).map(r=>r.mo); // Last Year's = Revenue - derived
const agree=obs.filter((m,i)=>m===revDesc[i]).length;  // 3/24 => not Revenue-keyed
```

Evidence: Fixture RPT_BCIN8337_DerivedMetricGrid carries derived metric '(Revenue) - (Last Year's (Revenue))' alongside its source 'Revenue'. Sorting descending on the derived metric produced 459915..79315 (monotonic, 24 rows) and ascending produced the exact reversal. The reversal alone is NOT proof of attribution. Reconstructing what each source metric would have produced: a Revenue-keyed descending sort agrees with the observed order in only 3/24 positions (first divergence at index 3 — observed '2021 三月' where Revenue-keying predicts '2022 九月'); a Last Year's (Revenue)-keyed sort (recovered as Revenue minus derived) agrees in only 1/24 (divergence at index 0). The Advanced Sort dialog's readonly input.value re-read after commit independently showed key='(Revenue) - (Last Year's (Revenue))'.
## In the REPORT editor a bare [role=option] enumeration of the Advanced Sort dropdown is inflated by the editor's own axis multiselect panels — always scope to .mstr-rc-base-dropdown.mstr-advanced-sort-select.

```text
const dd=[...document.querySelectorAll('.mstr-rc-base-dropdown.mstr-advanced-sort-select')].filter(d=>d.offsetHeight>0)[0];
const opts=[...dd.querySelectorAll('[role=option]')].filter(o=>o.offsetHeight>0).map(o=>o.innerText.trim());
// NOTE: '.mstr-advanced-sort-select' ALONE matches 11 nodes (it is on the select CONTROLS too);
// the '.mstr-rc-base-dropdown' prefix is what isolates the open popup.
```

Evidence: In the report authoring editor with the Advanced Sort dialog open on RPT_CrossTabStructure, a bare [role=option] query returned 27 options across 6 visible listbox containers. Only ONE of them (.mstr-rc-base-dropdown.mstr-advanced-sort-select) was the Advanced Sort dropdown with its true 10 options [商品大类 (ID), 商品大类 (DESC), 国家 (ID), 国家 (DESC), 地区 (ID), 地区 (DESC), 年份, 成本, 利润, 收益]. The other containers were the editor's OWN row/column axis .mstr-multiselect-container panels (e.g. one listing 季度/Metric Names, another listing 成本/利润/收益).
## A column-axis cross-tab is NOT an outline grid: its row hierarchy is visual .ag-spanned-cell spanning with zero group rows, so a metric sort is a FLAT global reorder and the whole-grid exact-reversal oracle is the correct one — the outline per-group oracle would be wrong here.

```text
// Decide the oracle from structure, not from the word 'cross-tab':
const g=[...document.querySelectorAll('.ag-root')].filter(r=>r.offsetHeight>0)[1];
const ids=[...g.querySelectorAll('.ag-row')].filter(r=>r.offsetHeight>0).map(r=>r.getAttribute('row-id'));
const groupRows = ids.filter(i=>i && i.startsWith('row-group-')).length;
// groupRows===0 && spannedCells>0  => flat global sort => whole-grid exact-reversal oracle
// groupRows>0                      => outline        => per-group child-reversal oracle
```

Evidence: RPT_CrossTabStructure (0200173071462A2430EC59B688711A6A), rows 商品大类>国家>地区>年份, columns 季度(12 elements) > Metric Names(成本/利润/收益). Probe returned agRows=71, groupRows=0, pinnedTop=0, pinnedBottom=0, row-ids sequential '0','1','2','3', spannedCells=33, headerRowCount=4. Sorting 收益 keyed on 2020年一季度 Descending then Ascending produced a GLOBAL reorder that interleaved categories (desc category order 电器,电影,音乐,书籍 vs asc 书籍,音乐,电影,电器), with exact value AND row-identity reversal across all 32 non-N/A rows and 39 N/A rows pinned last in BOTH directions.
## The synthetic pointer-event opener for Advanced Sort comboboxes is flaky in the report editor; a plain slot-scoped playwright-cli click on the select control is reliable and simpler.

```text
# reliable: real click on the slot-scoped control
playwright-cli click '.mstr-advanced-sort-item:nth-of-type(1) .mstr-advanced-sort-metricSelect'
playwright-cli click '.mstr-advanced-sort-item:nth-of-type(1) .mstr-advanced-sort-rowContextSelect'
playwright-cli click '.mstr-advanced-sort-item:nth-of-type(1) .mstr-advanced-sort-sortSelect'
# then tag the option in the OPEN popup and real-click it (options need a real pointer click):
# eval: [...dd.querySelectorAll('[role=option]')].find(x=>x.innerText.trim()===LABEL).setAttribute('data-qa-pick','x')
playwright-cli click '[data-qa-pick="x"]'
```

Evidence: advanced-sort.md prescribes a pointer-event dance (pointerover/pointerenter/mouseover/mouseenter + focus + pointerdown/mousedown/pointerup/mouseup/click) to open .mstr-rc-base-select comboboxes. On the report editor Advanced Sort dialog that dispatch opened the metricSelect popup on the FIRST attempt but returned {err:'no popup'} on a second identical attempt (the synthetic sequence appears to toggle/leave the control in an inconsistent state). A plain real `playwright-cli click '.mstr-advanced-sort-item:nth-of-type(1) .mstr-advanced-sort-metricSelect'` opened it reliably every time, for metricSelect, rowContextSelect and sortSelect alike.
## Stage-5 object-creation records capture col-ids in the locale active at CREATION time; a later lane in a different locale gets zero hits from them — always re-derive col-ids from the live header row, never reuse the ones in result.json.

```text
// Re-derive col-ids from the live header, keyed by the localized display text:
const g=[...document.querySelectorAll('.ag-root')].filter(r=>r.offsetHeight>0)[1];
const leaf=[...g.querySelectorAll('.ag-header-row')][2];
const byText = Object.fromEntries([...leaf.querySelectorAll('.ag-header-cell')]
  .map(c=>[(c.innerText||'').trim(), c.getAttribute('col-id')]));
// header scope resolves uniquely even though the col-id has 72 page-wide hits:
// '.ag-header-cell[col-id="<percent-encoded>"]' -> exactly 1
```

Evidence: The Stage-5 creation record for 'Cross-tab structure' documents col-ids as ASCII: category0, country1, region2, quarter3year16, and metric ids like 2020Q25profit121 / 2020Q36cost223. Executing against the SAME object id 0200173071462A2430EC59B688711A6A in the shared zh-CN session, the live leaf headers were 商品大类/国家/地区/年份 with col-ids %E5%95%86%E5%93%81%E5%A4%A7%E7%B1%BB0, %E5%9B%BD%E5%AE%B61, %E5%9C%B0%E5%8C%BA2, %E5%AD%A3%E5%BA%A63%E5%B9%B4%E4%BB%BD16, and the 2020Q1 Revenue metric was 2020%E5%B9%B4%E4%B8%80%E5%AD%A3%E5%BA%A64%E6%94%B6%E7%9B%8A19. Every ASCII col-id from the creation record returns zero hits.
## On a subtotaled report, 'Sort metrics hierarchically' (#hrl-sort-checkbox) is what decides whether subtotal rows stay anchored to their groups: UNCHECKED flattens all data rows into one global metric-ordered list and renders the intact subtotal skeleton BELOW them (orphaned-looking but values/order preserved); CHECKED keeps every 总数 row immediately after its own members. A subtotaled-structure sort oracle that does not set this checkbox will see 'every subtotal detached from its group' and record a FALSE product defect.

```text
// subtotaled sort MUST set the checkbox, else the flat mode looks like a defect
const cb=document.querySelector('#hrl-sort-checkbox');
if(!cb.checked) cb.click();          // enables .mstr-advanced-sort-sttSelect (value '总数')
console.assert(cb.checked, 'hierarchical intent dropped');
// only now: .mstr-advanced-sort-actions button.rc_base_button_Primary__5f917e06
```

Evidence: RPT_BCIN8337_SubtotaledStructure (66BC7F71D84D1F38E499D0AEF5068DAD), rows 季度>地区>员工, metrics on columns, 124 rows = 65 data + 47 region-break 总数 + 11 quarter-break 总数 + 1 grand total. Committed Advanced Sort slot1 = [成本, 成本, 降序]. With #hrl-sort-checkbox UNCHECKED the grid rendered a single run of 65 data rows in strict global descending cost order (1351.6608 -> 10.359, quarters fully interleaved), followed by the ENTIRE subtotal skeleton in untouched baseline order (run-length: data x65 | empTotal x3 | regTotal | empTotal x5 | regTotal | ... matching baseline group sizes 3,5,4,2,7,7,3,4,5,5,2 exactly), then the grand total. Re-running the identical rule with the checkbox CHECKED gave 47/47 region subtotals exact, 11/11 quarter subtotals exact, groupsContiguous=true, membersAttributedToOwnGroup=true, and quarter subtotals strictly descending 4433.231..75.2249.
## Subtotal break level on a Library report is read from which attribute col-id holds the localized 总数 label (员工=总数 -> region break, 地区=总数 -> quarter break, 季度=总数 -> grand total); the grid also virtualizes at 124 rows so the full row set needs a scroll-and-accumulate pass keyed by row-id.

```text
// classify break level by WHICH attribute column carries 总数
const g=id=>{const c=r.querySelector(`.ag-cell[col-id='${id}']`);return c?c.innerText.trim():null;};
let kind='data';
if(g(Q)==='总数') kind='grandTotal';
else if(g(R)==='总数') kind='quarterBreak';
else if(g(E)==='总数') kind='regionBreak';
// virtualized: accumulate over scrollTop 0,620,1240,1926 and dedupe by row-id
// content-space y = rect.top - vpRect.top + vp.scrollTop   (style.top is 0 for every row)
```

Evidence: On RPT_BCIN8337_SubtotaledStructure the subtotal break LEVEL is identified by WHICH attribute column carries the 总数 label, not by a row-type class: 员工=总数 is the region-break subtotal (sums the employees in that region), 地区=总数 is the quarter-break subtotal (sums the region subtotals), 季度=总数 is the grand total. Classifying this way reconstructed 47 region groups + 11 quarter groups + 1 grand total from 124 rows and validated 47/47 and 11/11 subtotal sums plus grand total 15246.7965. The outer 季度/地区 attributes render as .ag-spanned-cell OUTSIDE .ag-row, so group ownership must be resolved by vertical band; and .ag-body-viewport virtualizes (87 of 124 .ag-row rendered at once), so a single read silently loses ~37 rows.
## The Advanced Sort Sort-by enumeration is the single authoritative object-type oracle for a report — it lists every sortable object including attribute ID/DESC forms and derived metrics, so a completeness-gated absence there is evidenced enough to block WITHOUT sweeping every context-menu surface.

```text
const dd=[...document.querySelectorAll('.mstr-rc-base-dropdown.mstr-advanced-sort-select')].filter(d=>d.offsetHeight>0)[0];
const opts=[...dd.querySelectorAll('[role=option]')].filter(o=>o.offsetHeight>0).map(o=>o.innerText.trim());
const complete = dd.scrollHeight <= dd.clientHeight;   // gate the absence claim on THIS
// complete===true + name not in opts  =>  object genuinely absent from the report
```

Evidence: On RPT_BCIN8337_DerivedAttrGrid (52717C2A0A439C0EBD3F6EBB6913AB71) at /K53--K46/edit with data RESUMED (234 .ag-cells, 33 rows), the scoped Sort-by dropdown enumerated exactly 10 options with scrollHeight===clientHeight (288===288, list complete): [年份, 呼叫中心 (ID), 呼叫中心 (DESC), 地区 (ID), 地区 (DESC), Cost, 收益, 利润, DMCost111, DMCost2]. It surfaces BOTH attribute forms (ID/DESC) for multi-form attributes and BOTH ordinary (icon-metric) and derived (icon-derived-metric) metrics — so an object type genuinely absent from this list is absent from the report, not merely hidden behind a menu surface. A page-wide [role=option] sweep returned 28 (inflated by editor axis panels).
## A consolidation is never offered as an Advanced Sort KEY (absent from Sort-by on both Rows and Columns tabs), but its elements are still fully reorderable BY a metric sort — the authored element order is simply the unsorted default and is restored when the rule is deleted. 'Consolidation absent from the Sort-by list' is therefore NOT evidence that consolidation rows cannot be sorted, and must not be recorded as a sort defect.

```text
// consolidation row object: sortable-BY-metric, never sortable-AS-key
// 1. authored order is the DEFAULT, not a sort: Winter,Spring,Summer,Fall (not alphabetical, not value-ordered)
// 2. Sort-by list (dialog-scoped) omits the consolidation on BOTH tabs:
const dd=[...document.querySelectorAll('.mstr-rc-base-dropdown.mstr-advanced-sort-select')].filter(d=>d.offsetHeight>0)[0];
[...dd.querySelectorAll('[role=option]')].map(o=>o.innerText.trim()); // => metrics only
// 3. but a metric rule DOES reorder the consolidation elements, and deleting it restores authored order
// oracle = committed rule input.value + value monotonicity, NEVER aria-sort (stayed 'none' throughout)
```

Evidence: RPT 'Consolidation grid' (DA31CFD1DE4567370C3937B1AC119111) at /K53--K46/edit, rows = consolidation 季节/Seasons (4 authored elements Winter,Spring,Summer,Fall), columns = Metric Names (5 metrics). Dialog-scoped Sort-by enumeration returned METRICS ONLY on BOTH the Rows (行) and Columns (列) tabs — ['Cost','收益','利润','DMCost111','DMCost2'], scrollHeight===clientHeight 148/148 so the list is complete and the consolidation is genuinely absent. Yet committing [Cost, Cost, 降序] reordered the consolidation elements to Summer 5738 / Winter 3246 / Fall 3230 / Spring 3033, and flipping to 升序 produced the exact reversal Spring/Fall/Winter/Summer. Deleting the rule + OK restored the arrival order Winter,Spring,Summer,Fall byte-for-byte.
## On a consolidation-rowed report the un-scoped [role=option] sweep does not merely INFLATE the Advanced Sort option list — it injects the consolidation's own name into it, so an un-scoped reader concludes the consolidation IS an offered sort key. This flips the verdict rather than just adding noise: the scoping rule is verdict-critical here, not cosmetic.

```text
// WRONG — 22 options, 季节 present twice, reads as 'consolidation IS a sort key'
// [...document.querySelectorAll('[role=option]')].filter(o=>o.offsetHeight>0)
// RIGHT — the single true dialog popup; 5 metrics, no 季节
const dd=[...document.querySelectorAll('.mstr-rc-base-dropdown.mstr-advanced-sort-select')].filter(d=>d.offsetHeight>0)[0];
const opts=[...dd.querySelectorAll('[role=option]')].filter(o=>o.offsetHeight>0).map(o=>o.innerText.trim());
const complete = dd.scrollHeight===dd.clientHeight;  // prove not virtualized before asserting absence
```

Evidence: On RPT 'Consolidation grid' (DA31CFD1DE4567370C3937B1AC119111) with the Advanced Sort dialog open on the Rows tab, a page-wide [role=option] sweep returned 22 visible options: ['呼叫中心','地区','客户','年份','季节','Cost','DMCost111','DMCost2','利润','收益','季节','Metric Names','Cost','收益','利润','DMCost111','DMCost2','Cost','收益','利润','DMCost111','DMCost2']. The consolidation name 季节 appears TWICE — once from the editor object-browser panel and once from the row-axis multiselect panel — even though the actual dialog dropdown (.mstr-rc-base-dropdown.mstr-advanced-sort-select, 1 node) contains only the 5 metrics.
## A custom group on the row axis is excluded from Advanced Sort as a sort KEY (absent from the Rows Sort-by list and from its own header menu), yet the sort pipeline itself works normally on such a grid: a metric-keyed sort reorders the custom-group bands freely, so the bands are NOT pinned to definition order. Do not conclude 'sort is broken on custom-group grids' from the missing key, and do not conclude 'custom group is sortable' from the working metric sort.

```text
// Rows Sort-by list on a custom-group grid: metrics only. MUST be scoped -- page-wide [role=option]
// returns 22 opts across the ALL OBJECTS (x=-10) and REPORT OBJECTS (x=380) panels, BOTH containing 年龄组.
const dd=[...document.querySelectorAll('.mstr-rc-base-dropdown.mstr-advanced-sort-select')].filter(d=>d.offsetHeight>0)[0];
const opts=[...dd.querySelectorAll('[role=option]')].filter(o=>o.offsetHeight>0).map(o=>o.innerText.trim());
// => ['Cost','收益','利润','DMCost111','DMCost2']  -- custom group excluded; dd.scrollHeight===dd.clientHeight proves completeness
// Structure decides the oracle: 5 .ag-row, groupRows=0, spannedCells=0 => FLAT => whole-grid exact-reversal oracle is correct.
```

Evidence: RPT_BCIN8337_CustomGroupGrid (83E13DD80E469B281352ED9F2C792B93), rows = OOB custom group 'Age Groups'/年龄组 (5 bands), columns = Metric Names (5 metrics), /K53--K46/edit. Advanced Sort Rows-tab Sort-by scoped to .mstr-rc-base-dropdown.mstr-advanced-sort-select listed ONLY [Cost,收益,利润,DMCost111,DMCost2] (scrollHeight 148 == clientHeight 148, complete); 年龄组 absent. Custom-group header RMC = 4 items [简单钻取,移动,添加实体,移除], advSort=0. CONTROL A: metric header cost1 RMC on the SAME grid = 13 items incl 高级排序... (advSort=1). CONTROL B: BaseReport (A74B3E90984298DA8CF62F90FF993096) same dialog/axis/scoping = 10 options incl 年份/呼叫中心 (ID)/(DESC)/地区 (ID)/(DESC). CONTROL C: Advanced Sort keyed on 收益 works on the custom-group grid: 降序 -> bands [25-35,51-60,> 60,36-50,< 25] revenues [5119,4951,3927,3376,634]; 升序 -> exact reversal.
## A multi-form attribute surfaces each FORM as its own Advanced Sort key labelled '<Attribute> (<Form>)', and the committed sort demonstrably keys on the chosen form - so form attribution is falsifiable by holding direction constant and swapping only the form.

```text
// Correct form-attribution oracle: hold direction constant, swap ONLY the form.
// A direction flip alone CANNOT distinguish which form was used.
const dd=[...document.querySelectorAll('.mstr-rc-base-dropdown.mstr-advanced-sort-select')].filter(d=>d.offsetHeight>0)[0];
[...dd.querySelectorAll('[role=option]')].map(o=>o.innerText.trim());
// => ['客户 (ID)','客户 (Last Name)','客户 (First Name)','收益']
// then compare top-N row identity between two forms at the SAME direction:
// ID-asc ids [1,2,3,4,5]  vs  LastName-asc ids [7796,1874,3771,4432,7923] => 0/25 agreement
```

Evidence: RPT_BCIN8337_MultiFormAttrGrid (658726ECDA4FEFBBEE3DE1B7876C4A9E) at /K53--K46/edit, vizKey KFDA44F8A46D3E8CDC0DA87ADEADC8265, zh-CN session. Advanced Sort 'Sort by' scoped to .mstr-rc-base-dropdown.mstr-advanced-sort-select enumerated exactly 4 options: 客户 (ID), 客户 (Last Name), 客户 (First Name), 收益 - i.e. the ONE attribute 客户 contributes 3 separate entries, one per form. Driving each form independently: 客户 (ID) 降序 gave ids 10000,9999,9998... with last names Salazar/Kallminzer/Herkimer (non-alphabetical); 客户 (ID) 升序 gave ids 1..25; 客户 (Last Name) 升序 gave Aaby,Aadland,Aadland,Aafedt with ids 7796,1874,3771,4432 (scrambled); 客户 (Last Name) 降序 gave Zurn,Zuranski,Zukowski; 客户 (First Name) 升序 gave Abba,Abdul,Abe,Abigail,Abner. ID-asc and LastName-asc share the SAME direction yet agree in 0/25 positions.
## MSTR Library report grids use a fixed 250000px virtual scroll canvas independent of row count, so full scroll-accumulation is infeasible and a scrollTop=0 issued on an unsettled grid silently yields a mid-grid window that looks like the top.

```text
// Do NOT scroll-accumulate a large Library report grid: sh is a fixed 250000 canvas.
// vp.scrollHeight === 250000 regardless of row count; step-scrolling it is ~444 iterations.
// Use a TOP-WINDOW differential instead - a flat server-side sort makes the top deterministic:
vp.scrollTop = 0; await sleep(2500);
const rows=[...g.querySelectorAll('.ag-row')].filter(r=>r.offsetHeight>0)
  .map(r=>({i:Number(r.getAttribute('row-index'))})).sort((a,b)=>a.i-b.i);
// GATE the read: rows[0].i must be 0. If it is not, the grid had not settled - re-issue and re-read.
if (rows[0].i !== 0) throw new Error('not at top: ' + rows[0].i);
```

Evidence: On RPT_BCIN8337_MultiFormAttrGrid the .ag-body-viewport reports scrollHeight=250000 against clientHeight=802 for a 10000-row grid. A scroll-accumulate loop stepping 0.7*clientHeight (561px) over maxScroll 249198 needs ~444 iterations and hung past a 2-minute timeout. Worse, a scrollTop=0 assignment issued while a previous deep scroll was still settling did NOT land at the top: the follow-up read returned row-index 7310-7442 (and a later one 9444-9574) even though the harvest ran after a 2.5s wait, so the read silently described a mid-grid window as if it were the top. Re-issuing scrollTop=0 on a settled grid returned row-index 0 (Alen/Aaby/7796/$3,104), matching the Stage-5 baseline exactly.
## Spanning is sort-DEPENDENT, not a fixed page property: a column that reads fine from .ag-row before a sort can move to .ag-spanned-cell after sorting on it, so an all-null column read is a reader artifact, not missing data.

```text
// A column can MOVE OUT of .ag-row when a sort on it merges equal adjacent values.
// WRONG after sorting on that column -- returns null for every row:
//   r.querySelector('.ag-cell[col-id="' + CID + '"]')
// RIGHT -- query the column grid-wide and order by geometry:
const cells=[...g.querySelectorAll('[col-id="'+CID+'"]')]
  .filter(e=>e.classList.contains('ag-cell')||e.classList.contains('ag-spanned-cell'))
  .map(e=>({text:(e.innerText||'').trim(), top:Math.round(e.getBoundingClientRect().top),
            spanned:e.classList.contains('ag-spanned-cell')}))
  .sort((a,b)=>a.top-b.top);
```

Evidence: On RPT_BCIN8337_MultiFormAttrGrid, columns 客户 First Name / Last Name / ID + 收益. Under the arrival order and under ID/Last-Name sorts, all three 客户 form columns read normally from .ag-row .ag-cell. After committing 客户 (First Name) 升序, a .ag-row-scoped read of col-id %E5%AE%A2%E6%88%B70 returned null for all 14 top rows - the sort grouped equal adjacent first names, so the column re-rendered as .ag-spanned-cell OUTSIDE .ag-row. Re-querying the column without the .ag-row scope recovered the real values in strict ascending order: Abba, Abdul, Abe, Abigail, Abner, Abraham, Acasio, Accalia, Ada, Adalberto, Adam, Adel, Adela (17 cells, mixed spanned/non-spanned).
## The Advanced Sort select is a TOGGLE and an enumeration read leaves it open, so a select helper that unconditionally clicks the control first will close the popup and fail with a misleading 'no popup' / 'does not match any elements' pair.

```text
// Make the opener idempotent instead of unconditionally clicking the toggle:
const isOpen = () => [...document.querySelectorAll('.mstr-rc-base-dropdown.mstr-advanced-sort-select')]
  .some(d => d.offsetHeight > 0);
// only click the control when isOpen() === false, then tag + real-click the option:
// playwright-cli click '.mstr-advanced-sort-item:nth-of-type(1) .mstr-advanced-sort-metricSelect'
// playwright-cli click '[data-qa-pick="x"]'
```

Evidence: Enumerating the Advanced Sort 'Sort by' list leaves the .mstr-rc-base-dropdown popup OPEN. A follow-up helper that begins by clicking the same .mstr-advanced-sort-metricSelect control therefore TOGGLES it closed, and the very next scoped lookup returns {err:'no popup'} followed by 'Error: [data-qa-pick="x"] does not match any elements'. Re-running the identical helper against the now-closed control opened it and picked 客户 (ID) on the first try. Reproduced once, recovered by simply re-invoking.
## On a report whose row axis carries NO attributes, Advanced Sort offers exactly one Sort-by entry per metric and the Criteria/element-context control is DISABLED with an EMPTY element list (value auto-mirrors the metric name); because such a grid holds exactly ONE aggregate row, the 'applying it reorders the rows' half of the spec is structurally unobservable, not failing.

```text
// element-list emptiness must be proven with a positive control, not assumed:
const inp=document.querySelector('.mstr-advanced-sort-item:nth-of-type(1) .mstr-advanced-sort-rowContextSelect input');
// => {disabled:true, readOnly:true, ariaExpanded:'false', value:'<metric name>'}
// click it -> zero .mstr-rc-base-dropdown.mstr-advanced-sort-select popups
// POSITIVE CONTROL (same dialog, same technique) -> 5 options:
// playwright-cli click '.mstr-advanced-sort-item:nth-of-type(1) .mstr-advanced-sort-metricSelect'
// row-count oracle: editor 行 (0) zone + status bar '1 行，5 列'
```

Evidence: RPT_ColMetricsNoRowAttr (B6D78CCB334BA942211E5CA15E417087) at /K53--K46/edit, vizKey KFDA44F8A46D3E8CDC0DA87ADEADC8265, zh-CN session. Editor Rows zone reads 行 (0); columns = Metric Names only; 度量 (5) = Cost, 收益, 利润, DMCost111, DMCost2. Grid renders EXACTLY 1 data row ($15,247 / $18,008 / $2,761 / $15,247 / $15,247) and the editor status bar independently states '1 行，5 列'. Dialog-scoped Sort-by enumerated exactly 5 options, one per metric, scrollHeight===clientHeight (148===148) so the list is complete, and NO attribute entries appear. For every bound metric the Criteria (.mstr-advanced-sort-rowContextSelect) input is disabled=true, readOnly=true, aria-expanded='false' and its value auto-mirrors the metric name itself (slot1 Cost->'Cost', slot2 收益->'收益'); a real click on it opens NO .mstr-rc-base-dropdown.mstr-advanced-sort-select popup, while the identical click on .mstr-advanced-sort-metricSelect in the same dialog state DID open the 5-option popup (positive control). Committing [Cost, Cost, 升序] then [Cost, Cost, 降序] both applied without error and left the single row byte-identical.
## Verify a hierarchical group-total sort with a per-level oracle plus a flat-sort agreement count; on the quarter>region>employee family, revenue is display-rounded to whole dollars so subtotal arithmetic must be checked on the 4-decimal Cost column, not Revenue.

```text
// Revenue renders as whole dollars ($126) -> summing rounded members drifts +-1 and
// manufactures 3/11 FALSE subtotal-arithmetic failures. Cost carries 4 dp -> exact.
// WRONG: sum(members.rev) === regionTotal.rev      // 8/11 quarters 'fail' by exactly 1
// RIGHT: Math.abs(sum(members.cost) - regionTotal.cost) < 0.0005   // 47/47 and 11/11 exact
// Anti-flat discriminator (stronger than any reversal test):
const flat=[...data].sort((a,b)=>b.rev-a.rev);
const agree=data.filter((r,i)=>flat[i].e===r.e&&flat[i].q===r.q).length;  // 0/65 => not a flat sort
```

Evidence: RPT_HierQuarterRegionEmployee (2C5107583948C448AA3361B5E75616E9), rows 季度>地区>员工, metrics on columns, 124 rows = 65 data + 47 region-break 总数 + 11 quarter-break 总数 + 1 grand total. Committed slot1 = [收益, 收益, 降序] with #hrl-sort-checkbox CHECKED (Total companion 总数 enabled). A whole-grid exact-reversal oracle is WRONG here; the correct per-level oracle passed on all counts: quarter totals strictly descending 5409,2473,2325,2169,1722,1293,1236,806,327,166,82; regions descending by region-total inside all 11 quarters (0 violations); employees descending by revenue inside all 47 region groups (0 violations); 0 contiguity violations; subtotal arithmetic 47/47 region + 11/11 quarter + grand total exact. Decisive anti-flat discriminator: a flat global descending sort agrees with the observed order in 0/65 data positions, and 694 (child, earlier-group-child) pairs that a flat sort MUST have swapped did not move -- e.g. Walker (2022年二季度/Web, $1,705) stays at visual position 13, BELOW Pierce ($13), Walker ($18), Torrison ($24), Gedot ($80) and Nelson ($134), all of which sit in earlier, higher-total quarters.
## Deleting the last Advanced Sort rule auto-restores #hrl-sort-checkbox to its {checked:false, disabled:true} empty-default; the 3->2 slot cascade seen live is a render artifact and a fresh dialog reopen is the only trustworthy reset oracle.

```text
playwright-cli click '.mstr-advanced-sort-item:nth-of-type(1) .mstr-advanced-sort-delete'
// live dialog now: slotCount 2, hrl {checked:false, disabled:true}, stt disabled  <- do NOT also click the checkbox
playwright-cli click '.mstr-advanced-sort-actions button.rc_base_button_Primary__5f917e06'
// reset oracle = FRESH dialog after a cold reopen: slotCount 3, all slots ['','','升序'], hrl {checked:false,disabled:true}
```

Evidence: RPT_HierQuarterRegionEmployee. Deleting the single populated rule via '.mstr-advanced-sort-item:nth-of-type(1) .mstr-advanced-sort-delete' cascaded the LIVE dialog 3 slots -> 2, and simultaneously reverted #hrl-sort-checkbox from {checked:true,disabled:false} to {checked:false,disabled:true} and the Total companion .mstr-advanced-sort-sttSelect input to disabled -- i.e. the checkbox needs no separate un-tick. After OK + in-place Save + a full cold reopen (nav away to /app/<proj>, then back to the consumption URL, new instance id), a freshly-opened dialog showed 3 empty slots again with {checked:false,disabled:true}. The 3->2 cascade is therefore a live-dialog render artifact, NOT the persisted shape.
## Advanced Sort Columns-tab metric sort is a genuine two-level selector: Level1=metric, Level2=enabled row-context list; changing Level1 always auto-resets Level2 to the FIRST row-context option (never blank/stale).

```text
playwright-cli click '.mstr-advanced-sort-item:nth-of-type(1) .mstr-advanced-sort-metricSelect'  // Level1; then rowContextSelect input.value auto-populates '2020; San Diego; Southwest' (first) on every Level1 change
```

Evidence: RPT_ColMetricsMultiMetric (9AC710343D4A20135C5CAAA5890EBE46), rows Year>Call Center>Region, columns = Metric Names (Cost,Revenue,Profit1,DMCost111,DMCost2), zh-forced-English session. On the Advanced Sort COLUMNS tab the Sort-by (Level1) lists ONLY the 5 metrics and Criteria (Level2) is an ENABLED 33-option row-context list (one per data row: '2020; San Diego; Southwest' ... '2022; Web; Web', scrollHeight===clientHeight 641 so complete). Picking a metric auto-selects Criteria=first row-context '2020; San Diego; Southwest'. Set Level2 to a NON-first option ('2020; Seattle; Northwest'), then changed Level1 Cost->Revenue: Level2 RESET to first '2020; San Diego; Southwest'. Set Level2 to the LAST option ('2022; Web; Web'), changed Level1 Revenue->DMCost111: Level2 RESET to first again. Profit1 and DMCost2 likewise auto-select the first. NEVER blank/stale/invalid. Contrast: on the ROWS tab the same metric sort has Criteria DISABLED and auto-mirroring the metric NAME (no column attribute => no row-context list).
## The column-axis Advanced Sort two-level selector (L1=column metrics, L2=enabled row-element context picker) is locale-independent: it renders identically in an English session (Region attribute) as in zh-CN (地区), with L2 enabled and listing the single row attribute's elements exactly.

```text
// Columns-tab two-level selector on a metrics-only column axis with ONE row attribute:
// L1 = .mstr-advanced-sort-metricSelect -> the column metrics only (no attribute)
// L2 = .mstr-advanced-sort-rowContextSelect (open via the INNER input, not the container)
//      -> ENABLED (input.disabled===false), auto-fills first row element, lists ALL row-attribute elements
const dd=[...document.querySelectorAll('.mstr-rc-base-dropdown.mstr-advanced-sort-select')].filter(d=>d.offsetHeight>0)[0];
const opts=[...dd.querySelectorAll('[role=option]')].filter(o=>o.offsetHeight>0).map(o=>o.innerText.trim());
const complete = dd.scrollHeight===dd.clientHeight;
```

Evidence: RPT_ColMetricsOneRowAttr (72BEEE7FBD453A83AC851A8B1A84FFC4) at /K53--K46/edit in an ENGLISH-locale session (prior evidence for this fixture was zh-CN). rows = Region (8 elements Central, Mid-Atlantic, Northeast, Northwest, South, Southeast, Southwest, Web); columns = Metric Names with 5 metrics Cost, Revenue, Profit1, DMCost111, DMCost2 (flat sortable leaf headers, no column attribute). On the Advanced Sort Columns (column-axis) tab: L1 (.mstr-advanced-sort-metricSelect) enumerated ONLY the 5 metrics (scrollHeight 148 === clientHeight 148, complete). Picking Cost auto-filled L2 (.mstr-advanced-sort-rowContextSelect) with the first row element 'Central' and L2.input.disabled === false; L2 enumerated the 8 ROW ELEMENTS (scrollHeight 232 === clientHeight 232, complete) and accepted a change to 'South'. Committing [Cost, South, Ascending] via OK closed the dialog with no error and a reopen showed Columns slot1 retained [Cost, South, Ascending] with L2 still enabled.
## For a report whose column axis carries ONLY multiple metrics (no column attribute), the Advanced Sort two-level selector behaves oppositely per tab: on the ROWS tab the Criteria/rowContextSelect (Level 2) is DISABLED and auto-mirrors the selected metric name (Cost->'Cost'); on the COLUMNS tab the SAME rowContextSelect is ENABLED and is the ROW-axis element picker, enumerating the row-axis element tuples (e.g. '2020; San Diego; Southwest'). Level 2 on the Columns tab correctly shows ONLY row-axis element tuples and NEVER lists the sibling metrics that share the column axis. Verified across 3 Level-1 metric selections (Cost, Revenue, DMCost111): each yielded an identical dialog-scoped, complete, non-virtualized 33-option list (matching the 33 grid rows) with ZERO metric-name leakage.

```text
// Columns tab: Level1=metricSelect (5 metrics), Level2=rowContextSelect (33 row-axis tuples)
playwright-cli click '.mstr-advanced-sort-item:nth-of-type(1) .mstr-advanced-sort-metricSelect'  // pick metric
playwright-cli click '.mstr-advanced-sort-item:nth-of-type(1) .mstr-advanced-sort-rowContextSelect'  // Level2
// scope + completeness gate:
const dd=[...document.querySelectorAll('.mstr-rc-base-dropdown.mstr-advanced-sort-select')].filter(d=>d.offsetHeight>0)[0];
const opts=[...dd.querySelectorAll('[role=option]')].filter(o=>o.offsetHeight>0).map(o=>o.innerText.trim());
const complete=dd.scrollHeight<=dd.clientHeight; // true; metricNames intersect opts === []
```

Evidence: RPT_ColMetricsMultiMetric (9AC710343D4A20135C5CAAA5890EBE46), rows Year>Call Center>Region, columns = Metric Names ONLY (5 metrics: Cost,Revenue,Profit1,DMCost111,DMCost2), /K53--K46/edit, vizKey KFDA44F8A46D3E8CDC0DA87ADEADC8265, English session.
## On a metric-only column-axis report the Advanced Sort COLUMNS tab exposes a fully functional two-level selector (Sort by = the N metrics [complete, sh==ch]; Criteria = every row-element tuple 'Year; Call Center; Region' [33 opts, complete]; Direction Asc/Desc) and its rule COMMITS + persists across a dialog reopen, yet applying it reorders NOTHING - neither the metric columns (header order byte-identical) nor the rows (byte-identical baseline) - in EITHER direction. It is a structural no-op: with no column ATTRIBUTE there are no column-axis elements to reorder, and metric columns keep template order. Positive control on the SAME object: a Rows-tab metric sort (Revenue Descending, Criteria auto-mirrors the metric name because column axis carries no column element) reorders all 33 rows strictly descending ($2,272..$29), proving the sort pipeline is healthy. This is the column-axis mirror of the documented no-row-attribute degeneracy - the 'grid columns reorder' half of the spec is structurally unobservable on a metric-only column axis, NOT a defect; demonstrating it needs a fixture whose column axis has an attribute (columns = <attr> > Metrics).

```text
// Columns tab: metricSelect -> ['Cost','Revenue','Profit1','DMCost111','DMCost2']; rowContextSelect -> 33 'Year; Call Center; Region' tuples. Rule commits (persists on reopen) but header order + row order stay baseline. Rows-tab metric sort DOES reorder (positive control). Oracle = header visual x-order + full row read; aria-sort stays 'none' throughout.
```

Evidence: RPT_ColMetricBase (E1F34498DA41EAD906CF44BCB06A9E7D), rows Year>Call Center>Region, columns = Metric Names ONLY (Cost/Revenue/Profit1/DMCost111/DMCost2), 33 rows x 5 metric cols, flat grid (groupRows=0), /K53--K46/edit, English session.
## On a metrics-only-column-axis report (no column attribute) the COLUMNS-tab Advanced Sort exposes a working two-level selector (column metric + row-element/Region context) but committing it is a structural no-op in BOTH directions; the row-element context has nothing to disambiguate because each metric has one value per row. Element-attribution is thus unobservable here; the sort pipeline still works (Rows-tab metric sort reorders rows).

```text
// COLUMNS-tab Criteria = ROW-axis elements when column axis is metrics-only:
playwright-cli click '.mstr-advanced-sort-item:nth-of-type(1) .mstr-advanced-sort-metricSelect'  // opts=[Cost,Revenue,Profit1,DMCost111,DMCost2]
playwright-cli click '.mstr-advanced-sort-item:nth-of-type(1) .mstr-advanced-sort-rowContextSelect' // opts=[Central,Mid-Atlantic,Northeast,Northwest,South,Southeast,Southwest,Web]
// [metric,region,dir] commits+persists but reorders nothing (degenerate key); use Rows-tab metric sort as the observable/attributable path.
```

Evidence: RPT_ColMetricsOneRowAttr (72BEEE7FBD453A83AC851A8B1A84FFC4), vizKey KFDA44F8A46D3E8CDC0DA87ADEADC8265: rows=Region(1 attr, 8 elements: Central..Web), columns=Metric Names(Cost,Revenue,Profit1,DMCost111,DMCost2), NO column attribute. COLUMNS tab metricSelect=[5 metrics]; rowContextSelect(Criteria) ENABLED and enumerates the 8 Region elements (row-element context) and auto-populates Central on picking Cost. Committing [Cost,Central,Descending] AND [Cost,Central,Ascending] both persist as rules on reopen but produce ZERO grid reorder (header order and row order byte-identical both directions). ROWS tab: picking a metric auto-mirrors Criteria=metric name, disabled (no element choice). Positive control: ROWS tab [Cost,Descending] reordered rows strictly by Cost desc (South 3875,Central 2967,Web 2115,Northeast 1961,Mid-Atlantic 1840,Southeast 1116,Northwest 902,Southwest 470).
## The Quarter>Region>Employee hierarchical metric-sort (Revenue Descending + Sort-metrics-hierarchically CHECKED) orders regions highest-to-lowest by region-level revenue total WITHIN each quarter with regions contiguous, and this is locale-independent (English 'Total'/Ascending/Descending renders identically to the prior zh-CN 总数/升序/降序 evidence for the same fixture).

```text
region-level revenue total = the region-break subtotal row where col-id='employee2' cell text === 'Total' (English) / '总数' (zh-CN); classify break level by WHICH attribute column carries the Total label (employee2=region break, region1=quarter break, quarter0=grand total); outer quarter0/region1 render as .ag-spanned-cell OUTSIDE .ag-row so map by vertical band; grid virtualizes (aria-rowcount 125, ~87 of 124 rendered), body 2728px scrollable so scroll-accumulate by row-index.
```

Evidence: RPT_HierQuarterRegionEmployee (2C5107583948C448AA3361B5E75616E9), rows Quarter>Region>Employee, metrics on columns, ENGLISH-locale session (columns Quarter/Region/Employee, subtotal label 'Total', directions Ascending/Descending). Committed Rows-tab slot1 [Revenue, Revenue(auto-mirrored), Descending] with #hrl-sort-checkbox CHECKED (Total companion value 'Total' enabled). Full scroll-accumulate read = 124 rows (65 data + 47 region-break Employee='Total' + 11 quarter-break Region='Total' + 1 grand total $18,008). AC4 middle-level oracle PASS: within all 11 quarters regions are strictly descending by region-break subtotal Revenue and each region stays one contiguous block; 11 distinct quarters each in exactly ONE contiguous group (0 cross-quarter interleaving). Region sequences e.g. 2022 Q3 [South=2236,Central=1417,Northeast=1264,Web=412,Northwest=80]; 2021 Q2 [Central=643,Northeast=537,South=509,Web=193,Southwest=144,Southeast=131,Northwest=13].
## For the leaf-level 'employees contiguous within region' oracle, verify each RTOTAL-delimited group's member Cost sums to its region subtotal instead of trusting spanned-cell region labels, which misattribute at region boundaries.

```text
// segment by RTOTAL (emp cell == Total/总数); per group: abs(sum(members.costN) - rtotal.costN) < 0.0005 AND revenue non-increasing; do NOT gate contiguity on region1 .ag-spanned-cell band(cy) — it mislabels boundary rows.
```

Evidence: RPT_HierQuarterRegionEmployee (2C5107583948C448AA3361B5E75616E9), rows Quarter>Region>Employee, metrics on cols, hierarchical Revenue-descending sort. Mapping each data row's content-space cy to a region1 .ag-spanned-cell band produced 10 false 'foreign-employee' flags and even labelled two consecutive RTOTAL-delimited groups both '2022 Q3 South'. The RTOTAL-delimited segmentation (emp=='Total'/'总数' closes a region group) is correct: 47 groups partition all 65 employees, and sum(members.cost)==region-subtotal.cost holds 47/47 within 0.0005, proving zero cross-region interleaving without any band label.
## '.mstr-advanced-sort-twoLevelSelect' is a UNIVERSAL rule-slot wrapper present on every layout (metrics-on-rows AND metrics-on-columns); the flat-vs-two-level distinction is the rowContextSelect (Level2) enabled state, and Level2 is enabled only on the Columns tab in BOTH layouts.

```text
document.querySelectorAll('.mstr-advanced-sort-twoLevelSelect').length // ===3 on both metrics-on-rows and metrics-on-cols; discriminator = document.querySelector('.mstr-advanced-sort-item:nth-of-type(1) .mstr-advanced-sort-rowContextSelect input').disabled
```

Evidence: Advanced Sort dialog on RPT_RowMetrics (A0CF16FCD14094627250F9AD3A76ADFB, metrics-on-ROWS: Rows(4)/Columns(0)/Metrics(5)) and on the metrics-on-COLUMNS positive control RPT_ColMetricsMultiMetric (9AC710343D4A20135C5CAAA5890EBE46, Rows(3)/Columns(1)/Metrics(5)) BOTH render exactly 3 '.mstr-advanced-sort-twoLevelSelect' wrappers (one per rule slot). The wrapper is a container that always holds .mstr-advanced-sort-metricSelect (Level1 'Sort by') + .mstr-advanced-sort-rowContextSelect (Level2 'Criteria'); .mstr-advanced-sort-sortSelect (Direction) sits OUTSIDE it. The real flat-vs-two-level discriminator is whether Level2 (rowContextSelect input) is ENABLED: on the ROWS tab of both layouts Level2 stays disabled (flat single dropdown); on the COLUMNS tab of both layouts picking a metric ENABLES Level2 (row-element context picker). So '.mstr-advanced-sort-twoLevelSelect' presence is NOT layout-dependent and must not be used as a proxy for 'two-level selector shown'.
## For a metrics-on-rows report the Advanced Sort ROWS tab (the default/primary sort control) is a flat attributes-only Sort-by dropdown with Level2 disabled; metrics are sortable only via the COLUMNS tab, whose Level1 mixes row-element tuples with the metrics and enables the Level2 row-context selector.

```text
// ROWS tab default, metrics-on-rows: Level1 attributes only, Level2 disabled (flat)
// COLUMNS tab: Level1 = row-tuples + metrics; pick metric -> rowContextSelect.disabled === false
```

Evidence: On a metrics-ON-ROWS report (RPT_RowMetrics, rows=Year>Call Center>Region>Metric Names, columns EMPTY; grid renders metric names Cost/Revenue/Profit1/DMCost111/DMCost2 as row entries in col-id '3' + a single value column col-id '4'): Advanced Sort opens on the ROWS tab by default. ROWS-tab Level1 'Sort by' = [Year, Call Center (ID), Call Center (DESC), Region (ID), Region (DESC)] ONLY (attributes; NO metrics; complete, sh==ch=148) with Level2 rowContextSelect DISABLED => a single classic FLAT dropdown. The metrics are offered ONLY on the COLUMNS tab, whose Level1 is a MIXED list of row-element tuples ('2020; San Diego; Southwest' ...) + the 5 metrics (47 opts, complete); picking a metric ENABLES Level2 (20 row-context tuples). Contrast positive control RPT_ColMetricsMultiMetric (metrics-on-cols): its ROWS tab Level1 DOES list the metrics (Level2 disabled/mirror) and its COLUMNS tab Level1 is the clean 5-metric list.

## On a Library DOSSIER, Advanced Sort opens from the metric-header right-click in plain VIEW mode (no /edit). The modal has 3 sort-key slots, Rows/Columns tabs and one 'Sort metrics hierarchically' checkbox (default unchecked); open + Cancel leaves no residue, so it is safe for read-only recon.

```text
# Metric-header context menu, Library dossier view mode, 11.6.0700 (single column-set page):
#   Sort All Values (Default) | Sort Within | Sort Within an Attribute | Advanced Sort ... |
#   Freeze Up to This Column | Pin Column | Hide Column | Show Totals | Replace With
# There is NO Rank item. On a multi-column-set page 'Advanced Sort ...' is missing (see dashboard-authoring/pages-and-chapters.md).
playwright-cli --raw eval '() => ({ modalGone: !document.querySelector(".mstrmojo-AdvancedSortEditorReact"), menusOpen: [...document.querySelectorAll(".mstrmojo-ui-Menu")].filter(e=>e.offsetHeight>0).length })'
# after Cancel => { modalGone: true, menusOpen: 0 }
```

Evidence: Library 26.07 (11.6.0700), Advanced Sort Test Dashboard page `K53--K46`, view mode, tec-l-1183620.
