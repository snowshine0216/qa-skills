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
