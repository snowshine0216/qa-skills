**Purpose:** The **report-embedded Metric / Formula editor** — creating a derived metric from the metric-card menu, the Formula Editor (Switch / Validate / Save), the formula-return-type → data-type mapping, what the editor *cannot* stamp (column data type, HTML content), and the session/persistence traps (in-memory edits, the one-edit-per-session wedge, the fact-vs-metric ambiguity dialog). Report **Save** persistence and the `.okBtn` commit live in [./save-and-save-as.md](./save-and-save-as.md); axis/`Metric Names` placement lives in [./panels-and-grid.md](./panels-and-grid.md).
**Related:** [./save-and-save-as.md](./save-and-save-as.md), [./panels-and-grid.md](./panels-and-grid.md), [./object-browser.md](./object-browser.md), [./README.md](./README.md), [../report-editor.md](../report-editor.md)
## Tutorial Revenue formula ambiguity lists three rows (fc FACT default-selected, am, m METRIC); pick class m then Select, never the pre-selected FACT.

```text
const rows=[...document.querySelectorAll('.mstrmojo-ME-ambiguityDialog .mstrmojo-object-name')].map(e=>({type:/\bfc\b/.test(e.className)?'FACT':/\bm\b/.test(e.className)?'METRIC':e.className, sel:(e.parentElement.className||'').includes('selected')})); // pick class m METRIC real-pointer then dialog Select
```

Evidence: RPT_S36_DMProfit clone 4EB53E3DE243B6CE7D3ACAB277325414 Formula Editor Validate of Revenue-Cost opened Object Ambiguity - Revenue with three identical-text rows: idx0 class fc FACT default selected, idx1 class am, idx2 class m METRIC. Status read Validation failed with object ambiguity! Real-pointer at METRIC centre (833,625) then dialog Select resolved tokens to mstr and footer Valid metric formula.
## Create a derived metric in the report editor: Create Metric… → Formula Editor → Validate → Save

A derived metric is created via the editor-panel metric-card right-click menu **`Create Metric...`** (card = `.editor-panel-card.metric-card`), or the metric-inventory list item's right-click menu, which opens the full mstrmojo Metric Editor. Click `Switch to Formula Editor`, type a formula into the contenteditable formula box, click `Validate` (footer reads `Valid metric formula.`), then Save. This lets an object-creator build metrics of specific data types directly in Library without Strategy Developer or Workstation. Genuinely-typed data types are producible by **formula return type**:

```text
right-click '.editor-panel-card.metric-card' -> '.ant-dropdown-menu-item' text 'Create Metric...'
  -> button 'Switch to Formula Editor' -> type into the contenteditable formula box
  -> 'Validate' (footer 'Valid metric formula.') -> 'Save'
# return-type -> data-type mapping (all validate + execute):
#   Count(Revenue){~+}   => Integer      Avg(Revenue){~+}  => Double
#   Concat("a","b")      => Text
#   CurrentDate()        => Date         CurrentDateTime() => DateTime   CurrentTime() => Time
# temporal metrics display as date serials under the default Fixed format until a Date/Time Number Format is applied.
```

## What the report-embedded Metric Editor cannot do: no column data-type control, no HTML-content flag

The editor **cannot** set a metric's underlying column data type nor its HTML-content flag. `Metric Options` exposes only `Aggregation And Subtotal Behavior` — there is NO column-alias data-type control, so Integer/Long/Float/Double/Big Decimal cannot be independently stamped (the numeric type is whatever the formula yields). The `Set as HTML content` checkbox is class `mstrmojo-ui-Checkbox disabled` in BOTH the Function and Formula editors, on both new and re-edited saved metrics, and a direct click is a no-op. Net: **Long, Float, Big Decimal, and a true HTML-content metric are NOT producible here** and require Strategy Developer or the standalone Workstation metric editor (`metricEditorNew`). Report this as an honest partial rather than burning time on it.

```text
Metric Editor 'Metric Options' popup = only 'Aggregation And Subtotal Behavior' (no data-type control)
'Set as HTML content' = '.mstrmojo-ui-Checkbox.disabled'  (click no-op; stays disabled after Validate + after re-Edit)
Number Format categories: Automatic|Fixed|Currency|Date|Time|Percentage|Fraction|Scientific|Custom  (no HTML/Text)
=> Long / Float / BigDecimal / HTML need Developer or Workstation
```

## Two editor trees mount at once, and the Formula box appends — pick the visible tree, clear before typing

Opening the metric editor mounts **two** mstrmojo trees simultaneously — `.mstrmojo-MetricEditor` (the MetricIDE / formula mode) and `.mstrmojo-Editor-me` (the SimpleMetricEditor) — and exactly one is `display:none`. A bare `document.querySelector('.mstrmojo-MetricEditor')` returns the HIDDEN tree with a 0x0 rect, making the open dialog look absent; always filter by computed visibility. Second trap: `Switch to Formula Editor` **pre-seeds** the box with the simple editor's formula (e.g. `Sum(Revenue){~+}`), and typing **appends** to it, silently yielding `Sum(Revenue){~+}Rank(Revenue)` — select-all + Delete first. A metric lands on the COLUMN axis automatically when `Metric Names` is already on Columns; no drag needed.

```text
// pick the VISIBLE editor tree, never querySelector's first match (index 0 is the hidden tree)
const vis = el => { const s=getComputedStyle(el); const r=el.getBoundingClientRect();
  return s.display!=='none' && s.visibility!=='hidden' && r.width>0 && r.height>0; };
const nameInput = [...document.querySelectorAll('.mstrmojo-ME-nameInput')].find(vis);
// formula box (contenteditable token widget) AFTER 'Switch to Formula Editor':
//   .mstrmojo-TokenInputBox-edit  -> click, press ControlOrMeta+a, press Delete, THEN type 'Rank(Revenue)'
// validate -> status node '.mstrmojo-MEBox-vStatus.valid' reads 'Valid metric formula.'
// commit   -> the VISIBLE .mstrmojo-Button whose text === 'Save'
// verify   -> .ag-header-cell col-id='rankOfRevenue5'; ranks are real (Revenue $30->2, $52->3, $678->23)
```

## Metric edits are report-local and in-memory — nothing persists until the REPORT is saved

The Metric Editor's own Save writes ONLY to the report's editing session (its Objects panel literally reads `<ReportName> / In memory`). Nothing persists until the **report** is saved (`span.save-btn` → User Comments → `.okBtn`, per [./save-and-save-as.md](./save-and-save-as.md)). A page reload silently discards every metric edit. Corollary: metrics defined this way are copied by Save-As, so a sibling report Save-As'd from the original does NOT inherit later edits and must be re-derived.

```text
# per metric: enter edit mode -> right-click metric in REPORT OBJECTS -> Edit... -> Switch to Formula Editor
#   -> Clear -> type -> Validate -> metric Save   (SESSION ONLY)
# then persist the REPORT:  span.save-btn (inside div.btn-wrapper) -> .okBtn in the User Comments dialog
# verify with a cold reload; unsaved metric edits vanish
```

## Only the FIRST metric-definition edit per session works; structural unit edits are exempt

Only the first metric **definition** edit per report-editor session succeeds. The second `Edit...` in the same session mounts the editor but **wedges forever**: the Functions panel keeps its spinner and `Switch to Formula Editor` keeps class `.disabled` indefinitely (>90s), blocking the modal. Workaround: exactly ONE metric edit per session — edit, save metric, save report, then reload view→edit for the next. Crucially, this wedge is scoped to metric-DEFINITION edits: grid-unit **removal/move** (template changes) are NOT affected and run repeatedly clean in one session.

```text
# gate on the Switch button losing .disabled; if it stays disabled ~30s the session is wedged:
sw=[...document.querySelectorAll('.mstrmojo-Button-text')].find(e=>e.textContent.trim()==='Switch to Formula Editor');
/disabled/.test(sw.closest('.mstrmojo-Button').className)   // true == still loading / wedged
# recover: click the .mstrmojo-Button wrapping the VISIBLE Cancel (a bare .mstrmojo-Button-text can hit the hidden twin), then reload

# NOT wedged: template unit remove/move is repeatable in one session (4 sequential edits were clean)
playwright-cli click '.ag-header-cell[col-id=<metricColId>]' right
playwright-cli click 'a.mnu--xtab-remove'   # pace 3-8s, re-probe headers after each
```

## Ambiguous object names: `fc`=fact vs `m`=metric; prefer referencing a METRIC over a raw fact/form

Typing a bare object name that matches MORE THAN ONE project object opens `.mstrmojo-ME-ambiguityDialog` (z-index 100) on Validate/Save. Candidate rows are disambiguated ONLY by a CSS class on `.mstrmojo-object-name` — `fc` = FACT, `m` = METRIC, `a` = attribute — because both rows render **identical visible text**, so text matching cannot tell them apart. Choosing wrong is silent-ish: for Tutorial's `Units Sold` (which exists as both a fact and a metric), picking the FACT gives `Validation failed with syntax error!` (a bare fact needs an aggregation), while the METRIC gives `Valid metric formula.`. More broadly, **prefer referencing an existing project METRIC over aggregating a raw FACT or attribute form** — formulas that validate can still fail at save/execute (`Sum([Units Sold]){~+}` with the FACT picked saves then throws `Application Error: Report cannot be opened. This report type is not supported.` and never executes; `Max(Day@ID){~+}` leaves the report unexecutable; `AddDays(<date>, <metric>/1000)` validates but Save returns `An unknown error has occurred.`). While the ambiguity dialog is open a full-viewport `.mstrmojo-Editor-curtain` (z=99) covers the IDE's Functions/Objects panels, so `elementFromPoint` on them returns the curtain and clicks silently no-op — that hit-test is the reliable "a modal is up" signal.

```text
# read the ambiguity candidates by TYPE class (visible text is identical on every row):
playwright-cli --raw eval '() => [...document.querySelectorAll(".mstrmojo-ME-ambiguityDialog .mstrmojo-object-name")].map(e=>({idx:e.getAttribute("idx"), type:/\bfc\b/.test(e.className)?"FACT":/\bm\b/.test(e.className)?"METRIC":/\ba\b/.test(e.className)?"ATTR":"?", sel:e.parentElement.className.includes("selected")}))'
# pick the METRIC row (real-pointer click its rect centre), then the dialog Select button; re-read rects each open (dialog shifts)
# token diagnostics: resolved token gains 'mstr' ('mstrmojo-token mstr'); typed-only is 'nfn active'; rejected gains 'invalid'
# modal-open detector: document.elementFromPoint(823,325).className === 'mstrmojo-Editor-curtain'  => a modal is up (not a wrong selector)
```

## Fixture-data caution: Tutorial's Products hierarchy is uniform, and Count(attribute) silently changes grain

Building a **varying integer per Category** with a count metric fails in Tutorial because the Products hierarchy is perfectly uniform: `Count(Item){~+}` == 90 for every Category (4×90=360 items) and `Count(Subcategory){~+}` == 6 for every Category. Worse, any `Count(<attribute>)` pulls that attribute into REPORT OBJECTS, which silently changes the report grain — `Avg(Revenue){~+}` dropped from 2,640,094 to 29,334 (=÷90) with Item present, and to 440,016 (=÷6) with Subcategory present. `Remove from Report` on that attribute then fails with `An unknown error has occurred.` (discard by reloading — metric edits are unsaved anyway). For a genuinely varying integer per Category, use the shipped `[Units Sold]` metric instead.

```text
// varying integer per Category in Tutorial - use the shipped METRIC, not a Count of a product attribute:
[Units Sold]   // Books 192,668 / Electronics 83,734 / Movies 287,517 / Music 283,554
//   its ordering is INDEPENDENT of Revenue (Electronics = top revenue but lowest units)
// AVOID: Count(Item){~+}==90 and Count(Subcategory){~+}==6 for EVERY Category (no discrimination),
//        and any Count(<attribute>) changes the grain of every existing metric on the grid.
```

Seen across the report editor on Library 26.07 / 26.08 (tec-l-1183620, MicroStrategy Tutorial) building `RPT_ColMetricAllDataTypes`, `RPT_RowMetricAllDataTypes`, `RPT_RankShortcutGrid` and repairing their derived metrics.
