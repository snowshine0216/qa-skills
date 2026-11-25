# BCIN6386Formal

TLC reached more states than the chart budget of 500, so the chart draws only the bug paths.

## REACH_ReportModeX breaks
The shortest path has 2 steps:
0. Report closed
1. you open the editor URL: Editor paused, setting remove-from-report
2. you resume data retrieval: Editor live, setting remove-from-report

## INV_XRemovesOnlyFromGrid breaks
The shortest path has 3 steps:
0. Report closed
1. you open the editor URL: Editor paused, setting remove-from-grid
2. the setting changes in another tab: Editor paused, setting remove-from-report
3. you click "x" on a grid object: Object gone from the report

## REACH_SettingChangedMidEdit breaks
The shortest path has 2 steps:
0. Report closed
1. you open the editor URL: Editor paused, setting remove-from-grid
2. the setting changes in another tab: Editor paused, setting remove-from-report
