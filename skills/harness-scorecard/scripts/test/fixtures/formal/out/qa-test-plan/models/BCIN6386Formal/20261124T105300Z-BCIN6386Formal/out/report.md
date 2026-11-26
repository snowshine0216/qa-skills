# BCIN6386Formal

TLC reached more states than the chart budget of 500, so the chart draws only the bug paths.

## REACH_ReportModeX breaks
The shortest path has 5 steps:
0. Report closed
1. you open the report: Consumption, saved report
2. you click Edit: Editor live, setting remove-from-grid
3. you close the editor or click Home: Consumption, saved report
4. the setting changes to remove-from-report: Consumption, saved report, setting remove-from-report
5. you click Edit: Editor live, setting remove-from-report

## INV_XRemovesOnlyFromGrid breaks
The shortest path has 7 steps:
0. Report closed
1. you open the editor URL: Editor paused, setting remove-from-grid
2. you resume data retrieval: Editor live, setting remove-from-grid
3. you add an object to the grid: Editor live, setting remove-from-grid, grid changed (unsaved)
4. you save or save as: Editor live, setting remove-from-grid
5. the setting changes in another tab: Editor live, setting remove-from-report (not reloaded)
6. you pause data retrieval: Editor paused, setting remove-from-report (not reloaded)
7. you click "x" on a grid object: Object gone from the report

## REACH_SettingChangedMidEdit breaks
The shortest path has 9 steps:
0. Report closed
1. you open the editor URL: Editor paused, setting remove-from-grid
2. you resume data retrieval: Editor live, setting remove-from-grid
3. you add an object to the grid: Editor live, setting remove-from-grid, grid changed (unsaved)
4. you undo or redo: Editor live, setting remove-from-grid
5. you add an object to the grid: Editor live, setting remove-from-grid, grid changed (unsaved)
6. you save or save as: Editor live, setting remove-from-grid
7. you pause data retrieval: Editor paused, setting remove-from-grid
8. you resume data retrieval: Editor live, setting remove-from-grid
9. the setting changes in another tab: Editor live, setting remove-from-report (not reloaded)
