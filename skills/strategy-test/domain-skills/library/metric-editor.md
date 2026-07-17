**Purpose:** Durable notes for metric editor on library.
**Related:** [./README.md](./README.md)

## The Library inline report-editor metric IDE (Create Metric... -> Switch to Formula Editor) DOES author genuine OLAP metrics carrying optional parameters via MicroStrategy angle-bracket syntax. RunningSum<BreakBy={Region}>(Revenue) validates ('Valid metric formula.') and computes correctly at run time. The Functions category pulldown exposes the full catalog including OLAP Functions, Rank and NTile Functions, and Null/Zero Functions; the formula toolbar carries a dedicated angle-bracket button next to the parenthesis button precisely for optional parameters. Each function row's 'Edit' parameter button is HOVER-GATED (present in DOM but computed-invisible until hover). The formula box is a contenteditable DIV pre-seeded with Sum(<firstMetric>){~+} and typing APPENDS, so the 'Clear' link must be clicked first.

```text
// 1. metrics section context menu -> Create Metric...  (right-click .object-list-content, an ant-dropdown-trigger)
//    menu item: [data-menu-id$='-createMx']
// 2. click .mstrmojo-Button-text 'Switch to Formula Editor'
// 3. clear the pre-seed FIRST (typing appends):  click leaf textContent==='Clear'
// 4. formula box = the VISIBLE .mstrmojo-TokenInputBox-edit (contenteditable DIV; a hidden twin exists -> filter by computed visibility)
//    playwright-cli click '<visible .mstrmojo-TokenInputBox-edit>'; playwright-cli type 'RunningSum<BreakBy={Region}>(Revenue)'
// 5. validate: click leaf textContent==='Validate' -> assert .mstrmojo-MEBox-vStatus.valid reads 'Valid metric formula.'
// 6. save: .mstrmojo-MetricIDE .mstrmojo-Button-text 'Save'  (Metrics (N) header increments)
// function catalog: .mstrmojo-FunctionSelector .mstrmojo-DropDownButton -> .mstrmojo-Popup.mstrmojo-Pulldown-Popup .mstrmojo-itemwrap
//   categories: All/Basic/Customizable/Data Mining/Date and Time/Financial/Internal/Logical/Math/Null-Zero/OLAP/Pattern/Rank and NTile/Script/Statistical/String
// per-function 'Edit' param button is hover-gated: playwright-cli hover '<.mstrmojo-itemwrap>' then it becomes visible
```

Evidence: an earlier run Stage-5 object build (RPT_BCIN8337_MetricOPGrid, 9D61C4D96E41C56911232B9B1162F344, MicroStrategy Tutorial 26.07)

## The Library inline metric IDE's 'Metric Options' is .mstrmojo-DerivedMetricOptions (a DERIVED-metric options subset), not the full Workstation metric Options tab. It exposes EXACTLY ONE control: an 'Aggregation And Subtotal Behavior:' pulldown whose only values are 'Automatic' and 'Manual', plus OK/Cancel. There is NO Metric Join Type (inner/outer) control, no NULL/zero handling, and no per-metric join override. Outer-join metric semantics are therefore NOT authorable in the Library report editor and must be escalated to the Workstation metric editor (domain-skills/webstation/metric-editor.md). This is a surface capability boundary, not a defect. Note the distinction: FUNCTION optional parameters (RunningSum<BreakBy=...>) ARE authorable via the formula box; only the metric-level JOIN options are absent.

```text
// Metric Options panel in the Library inline metric IDE:
const vis = el => { const r=el.getBoundingClientRect(); const s=getComputedStyle(el); return r.width>0&&r.height>0&&s.display!=='none'&&s.visibility!=='hidden'; };
const opts = [...document.querySelectorAll('.mstrmojo-DerivedMetricOptions')].filter(vis)[0];
// opts leaf labels === ['Metric Options','Aggregation And Subtotal Behavior:','Automatic','OK','Cancel']
// pulldown values (.mstrmojo-Popup.mstrmojo-Pulldown-Popup) === ['Automatic','Manual']  -> no Join Type, no outer join
// => for an outer-join metric fixture, use Workstation: domain-skills/webstation/metric-editor.md
```

Evidence: an earlier run Stage-5 object build; screenshots 002/003 (Metric Options panel) on MicroStrategy Tutorial 26.07
