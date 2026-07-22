**Purpose:** Sort **verification methodology** on the report surface — how to prove a sort actually engaged and ordered correctly, tell tied keys apart from a broken sort, dodge degenerate/constant-column oracles, and read row order from the right grid.
**Related:** [./advanced-sort-report-editor.md](./advanced-sort-report-editor.md), [../advanced-sort.md](../advanced-sort.md), [../report-editor.md](../report-editor.md), [./README.md](./README.md)

> The Advanced Sort dialog selectors and the "asc/desc anchors are icon-only → select by class; the committed key lives on the readonly `input.value`, never `aria-sort` (which stays `'none'`)" rules used below live in [`./advanced-sort-report-editor.md`](./advanced-sort-report-editor.md) and [`../advanced-sort.md`](../advanced-sort.md).
## Library report-grid col-ids are derived from the LOCALIZED display name and percent-encoded when non-ASCII, so the same report yields different col-ids per UI locale; never hardcode a col-id across locales and never assume ASCII.

```text
// Build the col-id map at runtime instead of hardcoding it -- ids are locale-dependent:
const root = document.querySelectorAll('.ag-root')[1];   // [0] is the ALL OBJECTS browser
const colMap = Object.fromEntries([...root.querySelectorAll('.ag-header-cell')]
  .map(h => [(h.innerText||'').trim(), h.getAttribute('col-id')]));
// => { '年份':'%E5%B9%B4%E4%BB%BD0', 'Cost':'cost3', 'Rank of Revenue':'rankOfRevenue5', '收益':'%E6%94%B6%E7%9B%8A4' }
const g = (row, name) => { const c = row.querySelector(`.ag-cell[col-id="${colMap[name]}"]`); return c ? c.innerText.trim() : null; };
```

Evidence: RPT_RankShortcutGrid (6CCFFBAF1343C7B8EBA0E5AB5C5A42CC), Library 26.07 report editor, session running in zh-CN locale. Row attributes Year/Call Center/Region render with col-id '%E5%B9%B4%E4%BB%BD0', '%E5%91%BC%E5%8F%AB%E4%B8%AD%E5%BF%831', '%E5%9C%B0%E5%8C%BA2' and the ASCII-named metrics as 'cost3', 'rankOfRevenue5', 'dmcost1117' -- but Revenue and Profit, whose DISPLAY names are localized, came back as '%E6%94%B6%E7%9B%8A4' and '%E5%88%A9%E6%B6%A66'. So the col-id is percent-encoded from the LOCALIZED display name, not from a stable English key.
## A RANK metric is order-isomorphic with its source metric, so row order is a degenerate oracle for rank-metric sort attribution -- always read the committed key off the Advanced Sort dialog's readonly input.value to prove the grid keyed on the rank metric rather than falling back to its source.

```text
// Row order proves the sort ENGAGED; only the committed key proves WHAT it keyed on.
playwright-cli click '.ag-header-cell[col-id="rankOfRevenue5"]' right
playwright-cli click 'a.mnu--xtab-sort-adv'
// then read slot 1 (readonly inputs; aria-sort stays 'none' and is useless):
const d = document.querySelector('.mstrmojo-AdvancedSortEditorReact');
[...d.querySelectorAll('.mstr-advanced-sort-item')].map(li => [
  (li.querySelector('.mstr-advanced-sort-metricSelect input')||{}).value,
  (li.querySelector('.mstr-advanced-sort-rowContextSelect input')||{}).value,
  (li.querySelector('.mstr-advanced-sort-sortSelect input')||{}).value ]);
// => [['Rank of Revenue','Rank of Revenue','Ascending'], ['','','Ascending'], ['','','Ascending']]
// On a metrics-only column axis ('Metric Names' alone on Columns) Criteria AUTO-FILLS to the metric itself, not a column element.
```

Evidence: RPT_RankShortcutGrid (6CCFFBAF1343C7B8EBA0E5AB5C5A42CC), Library 26.07 report editor. Rank of Revenue = Rank(Revenue), so the rank column and the Revenue column are strictly order-isomorphic: sorting on EITHER produces byte-identical row order (asc ranks 1..33 <-> revenue $29..$2,272). Row order alone therefore cannot attribute the sort to the rank metric. The Advanced Sort dialog reopened onto the committed state settled it: Rows tab slot 1 = Sort by 'Rank of Revenue' / Criteria 'Rank of Revenue' / Direction Ascending.
## ag-grid col-id is percent-encoded for non-ASCII attribute/metric names — build col-id selectors with encodeURIComponent(label)+index, never from the visible innerText

```text
const colId = encodeURIComponent(label) + idx;  // 地区 -> %E5%9C%B0%E5%8C%BA0
document.querySelector(`.ag-cell[col-id="${colId}"]`)
// or derive empirically: [...g.querySelectorAll('.ag-header-cell')].map(h=>[h.getAttribute('col-id'), h.innerText.trim()])
```

Evidence: On RPT_FlatStructure (AED10663B54209C89858EC8DCDB09B71) under a Chinese-locale Library session, the report grid's ag-grid col-ids for non-ASCII units are PERCENT-ENCODED: attribute 地区 -> col-id '%E5%9C%B0%E5%8C%BA0', metric 收益 -> '%E6%94%B6%E7%9B%8A2', 利润 -> '%E5%88%A9%E6%B6%A63'. ASCII-named metrics stay plain ('cost1','dmcost1114','dmcost25'). A selector built from the rendered innerText ('.ag-cell[col-id="地区0"]') matches 0 nodes and reads as a false UI_CONTROL_ABSENT, while the header innerText still displays the decoded label.
## The decisive multi-key Advanced Sort oracle is a SECONDARY-ONLY flip: fix key1 on a low-cardinality row attribute that produces real tie groups, then flip ONLY key2's direction. A correct multi-key sort holds the group order constant while exactly reversing within every group. A single-key implementation cannot produce this signature, and unlike a whole-grid reversal test it cannot be faked by a key1-only sort.

```text
// Pick key1 with TIES (3 groups x 11 rows here) or key2 is unobservable.
// Phase A: slot1 = <attr>/Descending, slot2 = <metric>/Ascending  -> commit OK
// Phase B: reopen, flip ONLY slot2 -> Descending -> commit OK
// PASS signature: group order identical across A and B, AND every group exactly reversed.
// Group-aware read (outer row attr is a SPANNED cell outside .ag-row - map by vertical band):
const g=document.querySelectorAll('.ag-root')[1], gr=g.getBoundingClientRect();
const yc=[...g.querySelectorAll(`[col-id="${YEAR}"]`)].filter(e=>e.classList.contains('ag-cell')||e.classList.contains('ag-spanned-cell'))
  .map(e=>{const b=e.getBoundingClientRect(); return {v:e.innerText.trim(), top:b.top-gr.top, bot:b.bottom-gr.top};});
const owner=mid=>(yc.find(s=>mid>=s.top-1&&mid<=s.bot+1)||{}).v||'?';
```

Evidence: RPT_AdvancedMultiKeyGrid (295241884E40C93D09938F9EC99ACEC8), Library report editor /K53--K46/edit, rows Year>Call Center>Region (33 rows, Year = 3 groups x 11). Rule slot1 = Year/Descending, slot2 = Cost/Ascending. Phase A: groups inverted to 2022,2021,2020 and Cost strictly ascending inside every group. Flipping ONLY slot2 to Descending held the group order at 2022,2021,2020 and exactly reversed all 3 groups (2021: 26,113,121,140,144,201,494,580,690,705,972 <-> 972,705,690,580,494,201,144,140,121,113,26). 33/33 rows accounted.
## In a localized (zh-CN) Library session ag-grid col-id is the URL-ENCODED LOCALIZED attribute name, not the English semantic id recorded at fixture-creation time, and subtotal rows read '总数' not 'Total' - so English col-id selectors and an innerText==='Total' subtotal filter both silently return 0 and read as a false UI_CONTROL_ABSENT/empty-grid.

```text
// NEVER hardcode English col-ids or 'Total'. Derive col-id from the header row by visible text:
const root=[...document.querySelectorAll('.ag-root')].filter(r=>r.offsetHeight>0).pop();
const colOf = label => [...root.querySelectorAll('.ag-header-cell')]
  .find(h=>(h.innerText||'').trim()===label)?.getAttribute('col-id');
// colOf('收益') => '%E6%94%B6%E7%9B%8A5' ; decodeURIComponent(id) => '收益5'
// subtotal rows: match the LOCALIZED total label, or detect structurally
const TOTAL = '总数';   // en-US: 'Total'
```

Evidence: RPT_HierGroupTotalGrid (10A78754BB4377965579B1943BB3D26E) opened in a zh-CN Library 26.07 session. The object-creation record for this same fixture lists grid_col_ids as ['quarter0','region1','employee2','employee2_1','cost23','profit14','revenue5'], but at runtime every .ag-cell/.ag-header-cell col-id was the PERCENT-ENCODED LOCALIZED attribute name: quarter -> '%E5%AD%A3%E5%BA%A60' (季度0), region -> '%E5%9C%B0%E5%8C%BA1' (地区1), employee -> '%E5%91%98%E5%B7%A52', cost -> '%E6%88%90%E6%9C%AC3', profit -> '%E5%88%A9%E6%B6%A64', revenue -> '%E6%94%B6%E7%9B%8A5'. Likewise the subtotal row label was '总数', not 'Total'. A probe filtering cells on innerText==='Total' returned 0 while 43 subtotal rows were rendered on screen.
## The hierarchical group-total oracle (previously evidenced only on the dashboard modern-grid surface) reproduces on the Library REPORT surface, and cross-group non-interleaving is the decisive discriminator: verify that each (outer,inner) group appears as exactly ONE contiguous block, because monotonic subtotals alone cannot distinguish hierarchical from flat.

```text
// decisive discriminator: every group must occupy ONE contiguous block
const order = rows.filter(x=>x.rg).map(x=>x.q+'||'+x.rg);
const blocks=[]; let prev=null;
for(const k of order){ if(k!==prev){ blocks.push(k); prev=k; } }
const cnt={}; for(const b of blocks) cnt[b]=(cnt[b]||0)+1;
const interleaved = Object.entries(cnt).filter(([k,v])=>v>1 && !k.endsWith(TOTAL));
// hierarchical => interleaved.length === 0 ; flat sort => non-empty
// pair with: members sum to their own subtotal, subtotals sum to the parent total
```

Evidence: RPT_HierGroupTotalGrid (rows Quarter>Region>Employee, metrics on the column axis, region- and quarter-level 总数 rows). Advanced Sort Rows tab: Sort by=收益, hierarchical checkbox ticked, sttSelect=总数 (its only options are ['无','总数']). DESC gave quarter totals [5409,2473,2325,2169,1722]; ASC gave [82,166,327,806,1236,1293,1722]. In 2021Q3 ASC the regions ran 西南17<东北30<Web47<南108<中113<西北158<中-大西洋1249 (sum 1722 = the quarter total) and inside 中-大西洋 the members ran Hollywood120<Young391<Corcoran738 (sum 1249 = its own subtotal). A FLAT ascending Revenue sort would have placed Hollywood(120) between 中(113) and 西北(158); it did not - 中-大西洋 stayed one contiguous block ordered last by its group total.
## The Library report grid is row-virtualized, so a one-shot .ag-row read silently truncates a sort oracle; accumulate across scrollTop steps keyed by row-index before asserting order.

```text
// WRONG: single read -- returns only the rendered window (87 of 123 rows)
// const rows=[...g.querySelectorAll('.ag-row')]
// RIGHT: scroll-accumulate, de-dupe by row-index (band-map spanned cells at EACH step)
const byIdx=new Map();
for (const st of [0,600,1200,1800,1926,2400]) {
  g.querySelector('.ag-body-viewport').scrollTop = st;   // then sleep ~3s
  for (const r of readWindow()) if (r.q!=='?' && r.rg!=='?') byIdx.set(r.i, r);
}
const rows=[...byIdx.entries()].sort((a,b)=>a[0]-b[0]).map(e=>e[1]);
// gate completeness: rows.length vs (+g.getAttribute('aria-rowcount') - headerRows)
```

Evidence: RPT_BCIN8337_HierarchicalNested (235FAD5B934B1BABE971A98DC9A5B9EF) at /K53--K46/edit. The report grid .ag-root[1] reported aria-rowcount=125 while only 87 .ag-row were rendered (row-index 0..86, .ag-body-viewport scrollHeight 2728 vs clientHeight 802). A single-viewport read therefore saw 7 of 11 quarter groups. Scroll-accumulating scrollTop over 0/600/1200/1800/1926/2400 and de-duplicating by row-index recovered the full 123 data rows; the missing 4 quarter groups included BOTH sort extremes, so the descending-vs-ascending reversal test would have compared two truncated and non-corresponding windows.
## On a 3-level nested report the correct metric-sort oracle is per-LEVEL (monotonic subtotals at each level + one contiguous block per group + per-level reversal on flip), and the decisive hierarchical-vs-flat discriminator is a leaf whose value interleaves another group's leaves yet does not migrate.

```text
// Per-level oracle. A whole-grid exact-reversal check is WRONG here and manufactures a false FAIL.
const ok = a => DIR==='desc' ? a.every((v,i)=>i===0||a[i-1]>=v) : a.every((v,i)=>i===0||a[i-1]<=v);
// L1 quarter totals: rows where rg==='总数'; L2 region totals: emp==='总数' && rg!=='总数'; L3 leaves: emp && emp!=='总数'
// contiguity (decisive vs flat): collapse consecutive identical keys, then require blocks.length === distinct keys
const blocks=[]; let p=null; for(const r of rows){ const k=r.q+'||'+r.rg; if(k!==p){blocks.push(k); p=k;} }
const hierarchical = blocks.length === new Set(blocks).size;   // zero interleaving
// attribution (row order alone cannot prove the key): read the committed slot off the dialog
// [...d.querySelectorAll('.mstr-advanced-sort-item')].map(li=>[...li.querySelectorAll('input')].map(x=>x.value))
```

Evidence: RPT_BCIN8337_HierarchicalNested, rows 季度>地区>员工 (3 levels), metrics on the column axis, subtotal rows labelled 总数 at both region and quarter level. Hierarchical Advanced Sort on 收益 (Revenue), #hrl-sort-checkbox ticked, sttSelect=总数. DESC quarter totals [5409,2473,2325,2169,1722,1293,1236,806,327,166,82]; ASC exactly reversed. Region order reversed inside all 11 quarters and leaf order reversed inside all 14 multi-member regions. 11/11 quarter blocks and 58/58 (quarter,region) blocks were each exactly ONE contiguous block in BOTH directions. 47/47 leaf groups summed to their own 总数 and 11/11 region-total sets summed to their quarter total. Decisive case: in 2021年三季度 the 中-大西洋 leaves (Corcoran 738, Young 391, Hollywood 120) stayed contiguous ordered first by group total 1249, with 西北/Hall 158 AFTER the whole block -- a flat descending sort would have put Hall(158) between Young(391) and Hollywood(120).
## A 'partial' Stage-5 fixture record can be partial in a half that the scenario does not exercise - read WHICH half failed before blocking, because the OP fixture's optional-parameter metric is fully present even though its outer-join twin is not.

```text
// The partial record's error is scoped to the OUTER-JOIN half only:
//   'Metric Join Type (inner/outer join) control is absent from the Library inline metric editor'
// The OPTIONAL-PARAMETER half was built and verified. Probe the live grid before blocking:
const g=document.querySelectorAll('.ag-root')[1];
[...g.querySelectorAll('.ag-header-cell')].map(h=>[h.getAttribute('col-id'), (h.innerText||'').trim()]);
// => [..., ['m_bcin8337_op_runningsumrevenue6','M_BCIN8337_OP_RunningSumRevenue'], ...]
```

Evidence: The Stage-5 record for fixture 'Metric-OP grid' (RPT_BCIN8337_MetricOPGrid, 9D61C4D96E41C56911232B9B1162F344) is status:partial with a UI_CONTROL_ABSENT error, which reads as 'the OP metric was never built'. At runtime the OP metric IS present and fully sortable: header col-id 'm_bcin8337_op_runningsumrevenue6' label 'M_BCIN8337_OP_RunningSumRevenue' (RunningSum<BreakBy={Region}>(Revenue)), sortable=true, and it appears in the Advanced Sort Rows-tab Sort-by listbox (11 options, scrollHeight==clientHeight==316 so the list is complete). A full Descending->Ascending differential produced an exact value reversal over all 33 rows with 31/33 identity reversal (the 2 exceptions are a legitimate 131/131 tie).
## An OLAP/running-sum metric is order-DISTINGUISHABLE from its source metric, so a sort on it is falsifiable by reconstructing the rival ordering - and its values stay frozen across sorts because the metric is computed before the result set is reordered.

```text
// reconstruct the rival ordering from the SAME baseline read and count positional agreement
const predicted=[...base].sort((a,b)=>num(b.rev)-num(a.rev)).map(key);
const observed=desc.map(key);
const agree=observed.filter((k,i)=>k===predicted[i]).length;  // 9/33 => NOT Revenue-keyed
// running-sum values are stable across sorts - do NOT expect them to recompute:
// 2022|New Orleans op=4604 in baseline, descending AND ascending
```

Evidence: On RPT_BCIN8337_MetricOPGrid the OLAP running-sum metric M_BCIN8337_OP_RunningSumRevenue = RunningSum<BreakBy={Region}>(Revenue) is NOT order-isomorphic with its source Revenue (opIsomorphicWithRevenue=false), so row order is a non-degenerate oracle here. Descending on the OP metric agrees with a Revenue-keyed prediction in only 9/33 positions and a Cost-keyed one in 12/33 - both diverging at index 0 (observed 2022 New Orleans op=4604 rev=$1,739; a Revenue-keyed sort would lead with 2022 Web rev=$2,272 whose op is only 2,564). An OP-keyed prediction agrees 31/33, the 2 exceptions being the tied 131/131 pair. Per-row OP values were byte-identical across baseline, descending and ascending reads - the running sum is computed before the result set is ordered and is NOT recomputed for the new row order.
## Scope every sort read to the report grid — `.ag-root[1]`, not the ALL OBJECTS panel

The report editor hosts TWO `.ag-root` nodes: `[0]` is the left ALL OBJECTS object browser (Name/Type/Modification Time/Description columns) and `[1]` is the report grid. An unscoped `.ag-cell` / `.ag-header-cell` sweep silently over-counts across both (e.g. 84 cells vs 36 for the report alone). `.ag-header-cell[col-id="<id>"]` is unique page-wide and is the reliable right-click anchor — no ancestor scoping needed for the header, and `.ag-root:nth-of-type(N)` scoping fails HARD (the ag-root nodes are not same-type siblings, so `nth-of-type` never resolves them).

```text
playwright-cli click '.ag-header-cell[col-id="bcin8337_text3"]' right    # unique page-wide; anchor the sort menu
# reading row order — scope to the report grid root:
() => { const root = document.querySelectorAll('.ag-root')[1];
  return [...root.querySelectorAll('.ag-row')]
    .sort((a,b) => +a.getAttribute('row-index') - +b.getAttribute('row-index'))
    .map(r => r.querySelector('.ag-cell[col-id="bcin8337_text3"]').textContent.trim()); }
```

## A constant-valued column makes sort order UNDEMONSTRABLE — always run a positive control on a varying column

When a metric column returns one distinct value across every row, ascending, descending and a broken no-op all render the SAME order — a false PASS ("order looks right") and a false FAIL ("sort did nothing") are equally available. The honest verdict is `blocked`, and the fixture needs varying values. Before recording any sort no-op as a defect, prove the machinery actuates on a VARYING control column in the same session.

```text
// 0. confirm the column is genuinely constant (not truncated, nothing virtualized-hidden):
const root = document.querySelector('.ag-cell[col-id="bcin8337_date6"]').closest('.ag-root');
root.getAttribute('aria-rowcount'); root.getAttribute('aria-colcount');       // nothing hidden
const vals = [...root.querySelectorAll('.ag-cell[col-id="bcin8337_date6"]')]
  .map(c => ({ v: c.innerText, truncated: c.scrollWidth > c.clientWidth }));
new Set(vals.map(x => x.v)).size === 1;   // => order cannot be demonstrated on this column
// 1. POSITIVE CONTROL — same menu path on a VARYING column MUST reorder:
//    right-click varying header -> a.mnu--xtab-sort-desc  => rows reorder (machinery proven)
```

Evidence: RPT_ColMetricAllDataTypes (5C43B3454940FCD453BBC8865CCFC32D) — BCIN8337_Integer/Date/DateTime/Time each read one value in all 4 Category rows; asc/desc are indistinguishable from a no-op. A control sort on the varying BCIN8337_Double column reordered correctly (Electronics $24,391,303 / Movies $4,098,943 / Music $3,893,367 / Books $2,640,094), proving the sort machinery actuates.

## Tell a TIED-KEY sort (correct, unevaluable) from a SILENTLY BROKEN sort

Apply the sort under test FROM a state already reordered by a varying control column:
- order RESETS to default ⇒ the sort actuated and displaced the control sort; keys are tied ⇒ evidenced **`blocked`**, NOT `fail` (with ties, not reordering is correct).
- control's order PERSISTS ⇒ the sort never engaged ⇒ real defect.

Then confirm what the grid actually keyed on: `aria-sort` is useless (stays `'none'`); the authoritative oracle is the Advanced Sort editor's committed key on the readonly `input.value`. An `ASC == DESC` row order is the general, reusable proof of tied keys on ANY data type. Note: ag-grid re-renders header cells after EVERY sort, silently dropping `data-qa` tags — re-tag before each right-click.

```text
// 1. control reorder: right-click varying metric header -> a.mnu--xtab-sort-desc
// 2. sort under test:  right-click target header  -> a.mnu--xtab-sort-asc  (match by aria-label, NOT title -- '' after re-render)
// 3. reset-to-default == actuated+tied ; control-order-persists == never engaged
// 4. read the committed key (the ONLY proof when two columns are order-isomorphic):
const d = document.querySelector('.mstrmojo-AdvancedSortEditorReact');
[...d.querySelectorAll('input')].map(i => i.value).filter(Boolean);   // => ['BCIN8337_DateTime','Ascending',...]
playwright-cli click '.mstr-advanced-sort-cancel-button'   // close without mutating the fixture
```

Evidence: On RPT_ColMetricAllDataTypes a derived HTML metric (`'<b>' + Category`) sorts into the same order as its source attribute, so a metric-keyed sort and a fallback attribute-keyed sort are indistinguishable from row order alone; the committed `input.value` (`BCIN8337_HTML` / `Descending`) is the only decisive proof. DateTime asc/desc produced identical order ⇒ tied keys.

## Execution-timestamp metrics are constant by construction — no re-run or "repair" makes them vary

A metric whose formula resolves to the report-execution clock (`CurrentDate()`/`CurrentDateTime()`/`CurrentTime()` family) returns one value per row by construction. Detect it by comparing the cell value to the run's wall clock across two runs on different days — if it tracks the clock, it is constant and can NEVER serve as a sort fixture. On the Tutorial project this is a hard data-shape limit: Tutorial exposes no date that varies by Category (its own shipped 'Ship Date' returns one date for all four Category rows) and no time-valued fact, so date- and time-typed sort fixtures cannot be built from real Tutorial data at Category grain.

```text
const timeCells = [...document.querySelectorAll('.ag-cell[col-id="bcin8337_time4"]')].map(e => e.textContent.trim());
new Set(timeCells).size === 1;   // constant by construction
```

Evidence: RPT_ColMetricAllDataTypes — BCIN8337_Time read '2:26' at a 02:26 UTC run and '17:27' at a 17:27 run; BCIN8337_Date/_DateTime track the run's date. Post-repair, BCIN8337_Double/Integer/Text/HTML vary by row (Double is a byte-identical pass-through of Revenue and sorts correctly), while Time/DateTime/Date stay constant. Report grid col-ids: `category0, revenue1, bcin8337_html2, bcin8337_text3, bcin8337_time4, bcin8337_datetime5, bcin8337_date6, bcin8337_double7, bcin8337_integer8`.

## Row-axis metric sorting is structurally unexpressable — record ONCE as blocked, never per-data-type

With 'Metric Names' on the ROW axis, Library offers NO way to sort rows by a metric: the Advanced Sort Rows-tab 'Sort by' lists ONLY the attribute forms (e.g. `Category (ID)` / `Category (DESC)`) — the metrics are absent — while the Columns tab lists all of them. The metric-cell quick-sort `a.mnu--xtab-sort-asc`/`-desc` are present and `aria-disabled=false` but INERT (no reorder, no recorded rule), identically for an Integer-typed metric, a Double-typed metric, and plain Revenue. The gap is axis-structural and data-type-independent, so a whole family of per-type scenarios must resolve to a single `blocked` / `UI_CONTROL_ABSENT`, not to per-type fails.

Two positive controls keep this from becoming a false verdict: (a) the Category header sort DOES reorder and IS recorded (`Sort by` = `Category (DESC)`), proving the pipeline and synthetic clicks work; (b) the Columns tab lists all metrics, proving the Rows-tab omission is real. The asc/desc entries are icon-only (empty innerText) — a text scan gives a false `UI_CONTROL_ABSENT`; select by class.

```text
# positive control — Category header sort DOES apply and IS recorded:
playwright-cli click '.ag-header-cell[col-id="category0"]' right
playwright-cli click '.mnu--xtab-sort-desc'   # categories reorder; Advanced Sort Rows L1 input.value => 'Category (DESC)'
# Rows-tab 'Sort by' options (portal resolves via aria-controls; the -text spans double-count):
#   => ['Category (ID)','Category (DESC)']   NOT virtualized (scrollHeight==clientHeight==64)
# .mstr-advanced-sort-rowContextSelect (Criteria) stays disabled even after a Sort-by pick => single-level flat control
```

Evidence: RPT_RowMetricAllDataTypes (E6CAD3E20749ACEEFD8F83824C94A4D6, metrics-on-rows). Rows 'Sort by' offered only the 2 Category forms (verified 3×, incl. opening the modal from the metric cell itself); the metric-cell asc/desc no-op'd for Integer, Double, and Revenue alike; the Category header sort reordered (Music/Movies/Electronics/Books) and was recorded.
