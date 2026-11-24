# ReportWorkingInstance

TLC reached 13,218 states, more than the chart budget of 500, so the chart draws only the bug paths: 5 states and 5 arrows.

## INV_NOLOSS breaks
The shortest path has 3 steps:
0. Report closed
1. you open the editor URL: Editor paused, matches saved
2. you change the template or a filter: Editor paused, unsaved change
3. you press Back, reload or close the tab: Report closed

## INV_ASK breaks
The shortest path has 3 steps:
0. Report closed
1. you open the editor URL: Editor paused, matches saved
2. you resume data retrieval: Editor live, matches saved
3. you close the editor or click Home: Asked: save your report?

## Rules that hold
TypeOK, INV_LIVE, INV_CONSUME, NoDeadlock

## Chart run (ReportWorkingInstanceChart.cfg, VIEW ChartView)

# ReportWorkingInstance

TLC reached 25 states and 165 steps. The chart draws 8 states and 28 arrows.
The chart does not draw 41 steps that stay in one chart state.
The view hides 24 steps, so the chart does not draw them.
With VIEW, TLC keeps one representative for each group of states that it counts as the same. An arrow can lead to the representative rather than to the state that the step reaches.

## INV_ASK breaks
The shortest path has 3 steps:
0. Report closed
1. you open the editor URL: Editor paused, matches saved
2. you resume data retrieval: Editor live, matches saved
3. you close the editor or click Home: Asked: save your report?

## Rules that hold
TypeOK, INV_LIVE, INV_NOLOSS, INV_CONSUME, NoDeadlock

## Able to fail

Variant: Undo no longer refreshes the grid when data is on (`xVer' = xVer` in YouUndo). TLC catches it:

## INV_LIVE breaks
The shortest path has 4 steps:
0. Report closed
1. you open the report: Consumption, saved report
2. you click Edit: Editor live, matches saved
3. you change the template or a filter: Editor live, unsaved change executed
4. you undo or redo: Editor live, matches saved


The real model holds INV_LIVE.
