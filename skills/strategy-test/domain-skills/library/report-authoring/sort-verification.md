**Purpose:** Sort **verification methodology** on the report surface — how to prove a sort actually engaged and ordered correctly, tell tied keys apart from a broken sort, dodge degenerate/constant-column oracles, and read row order from the right grid.
**Related:** [./advanced-sort-report-editor.md](./advanced-sort-report-editor.md), [../advanced-sort.md](../advanced-sort.md), [../report-editor.md](../report-editor.md), [./README.md](./README.md)

> The Advanced Sort dialog selectors and the "asc/desc anchors are icon-only → select by class; the committed key lives on the readonly `input.value`, never `aria-sort` (which stays `'none'`)" rules used below live in [`./advanced-sort-report-editor.md`](./advanced-sort-report-editor.md) and [`../advanced-sort.md`](../advanced-sort.md).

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
