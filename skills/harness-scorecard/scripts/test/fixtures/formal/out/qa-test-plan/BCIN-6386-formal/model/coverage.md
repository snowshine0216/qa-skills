# BCIN-6386-formal coverage

Module `BCIN6386Formal.tla` (EXTENDS `ReportWorkingInstance`), cfg `BCIN6386Formal.cfg`, view `view.ts`.

| From | Step | To | Covered by |
|---|---|---|---|
| Editor live, setting remove-from-grid | you click "x" on a grid object | Object gone from the grid, still in report | TC-01 |
| Editor live, setting remove-from-report | you click "x" on a grid object | Object gone from the report | TC-07 |
| Editor live, setting remove-from-report | you choose Undo | Object back in the report | Not tested: Undo is not armed by "x" (base P10) |

## Results

| Result | Kind | Went to |
|---|---|---|
| `INV_XRemovesOnlyFromGrid` broken when the setting changes mid-edit (7 steps) | rule-break | Q4 |
| `REACH_ReportModeX`: report mode with "x" offered (5 steps) | reach | TC-07 |
| `REACH_SettingChangedMidEdit`: setting changed in another tab while editing (9 steps) | reach | Align 6 |
| `INV_ASK` (base): Close asks to save after Resume with no edit | base-rule | BG-10 |
| Remove from report on a metric a threshold uses: the base has no threshold objects | base-gap | BG-16 |
| No deadlock | deadlock | none: TLC found no deadlock |

Able to fail: `BCIN6386FormalAtf.cfg` drops the remove-from-report guard; TLC breaks `INV_RemoveFromReportGone` in 4 steps.
