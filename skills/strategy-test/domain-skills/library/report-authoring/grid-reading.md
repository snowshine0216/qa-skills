**Purpose:** Reading report **grid contents** reliably — VIEW-mode header gaps, row-spanned outer levels, the editor preview vs full VIEW result, ag-grid virtualization, and whole-grid density checks. Split out of [./panels-and-grid.md](./panels-and-grid.md).
**Related:** [./panels-and-grid.md](./panels-and-grid.md), [./sort-verification.md](./sort-verification.md), [./README.md](./README.md), [../report-editor.md](../report-editor.md), [../consumption-view.md](../consumption-view.md)

## In VIEW mode a row-metric report emits `[role=columnheader]` only for the row ATTRIBUTES — the metric-name and value columns have EMPTY header text; assert on `.ag-cell` contents, never on header text

With 'Metric Names' on the row axis, a header-based assertion for metric names finds ZERO of them (and `[role=rowheader]` is 0) and reads as a failed fixture. The metrics are present as ag CELL VALUES, interleaved vertically as metricName/value pairs once per attribute combination.

```text
// FALSE NEGATIVE — metric-name + value columns have EMPTY header text:
[...document.querySelectorAll('[role=columnheader]')].map(e=>e.textContent.trim());  // => ['Year','Call Center','Region']
// CORRECT — row-axis metrics are vertically interleaved cell values:
[...document.querySelectorAll('.ag-cell')].slice(0,12).map(e=>e.textContent.trim());  // => ['Cost','$121','Revenue','$115','Profit1','$(6)', ...]
[...document.querySelectorAll('.ag-header-cell')].map(e=>e.textContent.trim());        // => ['Year','Call Center','Region','','']
```

Evidence: RPT_RowMetricPositions (reused from BaseReport), Library 26.07 tec-l-1183620.

## MSTR row-SPANS repeated outer attribute values, and those spanned cells are NOT children of `.ag-center-cols-container .ag-row` — querying by row container silently DROPS every outer nesting level; rebuild the grid by cell geometry

A Quarter>Region>Employee report queried by row container reports NO quarter0 cell on any row, making a correctly-nested report look flat. The header cell for quarter0 IS present, so header-vs-cell disagreement is the tell. Group every `.ag-cell[col-id]` by rounded `getBoundingClientRect().y`.

```text
const cells=[...document.querySelectorAll('.ag-cell[col-id]')];
const rows={};
for(const c of cells){ const y=Math.round(c.getBoundingClientRect().y); (rows[y]=rows[y]||{})[c.getAttribute('col-id')]=(c.textContent||'').trim(); }
// rows[y].quarter0 is populated only on each group's FIRST row => carry the last non-empty outer value forward
```

Evidence: RPT_HierGroupTotalGrid (copy of RPT_HierQuarterRegionEmployee), Library 26.07. Distinct from advanced-sort.md's dashboard multi-grid spanned-cell note (single-grid report editor here).

## The report EDITOR grid shows only a truncated preview; VIEW mode executes the full result set — never read row counts from the editor grid, and ag-grid virtualizes so `.ag-row` length is a WINDOW size, not a count

The same saved report showed 359 rows in the editor but 6912 in view mode (19x); in view mode only ~91 rows render regardless of total. The authoritative count is max(row-index)+1 after scrolling to the bottom, cross-checked against `ag-body-viewport.scrollHeight / rowHeight` (22px).

```text
// view mode (NOT editor):
const vp=document.querySelector('.ag-body-viewport'); vp.scrollTop=vp.scrollHeight;  // re-read after ~3s
const idx=[...document.querySelectorAll('.ag-center-cols-container .ag-row')].map(r=>parseInt(r.getAttribute('row-index'))).filter(n=>!isNaN(n));
const TOTAL_ROWS=Math.max(...idx)+1;  // 6912 ; cross-check Math.round(vp.scrollHeight/22)===TOTAL_ROWS
```

Evidence: RPT_ColMetricsLargeScale build (base 'product sales report'), Library 26.07. Both traps are silent — no error, no truncation marker.

## Widening a Tutorial report's metric axis with metrics from OTHER fact tables silently blanks the report's EXISTING metrics on most rows; measure density whole-grid by row-index, never from the first window

Base 'product sales report' (Cost2/Profit1/Revenue on 5 attributes) is 384/384 populated. Adding 10 Sales Metrics on the SAME attributes keeps the row count at 384 but drops Cost2/Profit1/Revenue to 140/384 (36.5%) — only Cost and Average Revenue stay 100%. Row-attribute count is NOT the trigger (identical collapse with 5/6/7 attributes); the added cross-fact metrics are. Pick sort columns verified 100% populated.

```text
// accumulate populated-vs-N/A by row-index ACROSS scroll, then union (never sample one window)
const t={};
document.querySelectorAll('.ag-center-cols-container .ag-row .ag-cell[col-id]').forEach(c=>{ const id=c.getAttribute('col-id'), v=(c.innerText||'').trim(); const ri=c.closest('.ag-row').getAttribute('row-index'); (t[id]=t[id]||{})[ri]=(v==='N/A'||v==='')?0:1; });
// merge t across several vp.scrollTop steps; populated = Object.values(agg[col]).filter(v=>v===1).length
```

Evidence: RPT_ColMetricsLargeScale scale-up, MicroStrategy Tutorial, Library 26.07. The first rendered window is populated and hides the effect (sampling scrollTop=0 reports a false 0% N/A).
