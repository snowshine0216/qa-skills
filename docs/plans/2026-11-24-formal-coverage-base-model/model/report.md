# ReportWorkingInstance

Contract version R1 (2026-11-24). Run: `statechart ReportWorkingInstance.tla --config ReportWorkingInstance.cfg --view view.ts`.

TLC reached 15,814 states, more than the chart budget of 500, so the chart draws only the bug paths: 5 states and 5 arrows.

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

## Same behavior as before R1

The R1 variables (`source`, `tmplOf`) split states the pre-R1 base merged, so the count rose from 13,218 to
15,814 (prompted: 20,899 to 24,647). Under `VIEW PreR1View` (the pre-R1 variables only) TLC reaches exactly
13,218 and 20,899 distinct states, and the same rules break on the same shortest paths.

## Template fixture (ReportWorkingInstanceTemplate.cfg, WithTemplate = TRUE)

TLC reached 48,885 states, more than the chart budget of 500, so the chart draws only the bug paths: 5 states and 5 arrows.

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

## Prompted template fixture (Prompted = TRUE, WithTemplate = TRUE; verification run, no cfg kept)

TLC reached 76,711 states, more than the chart budget of 500, so the chart draws only the bug paths: 6 states and 6 arrows.

## INV_NOLOSS breaks
The shortest path has 3 steps:
0. Report closed
1. you open the editor URL: Editor paused, matches saved
2. you change the template or a filter: Editor paused, unsaved change
3. you press Back, reload or close the tab: Report closed

## INV_ASK breaks
The shortest path has 4 steps:
0. Report closed
1. you open the editor URL: Editor paused, matches saved
2. you resume data retrieval: Prompt dialog open
3. you answer the prompts: Editor live, matches saved
4. you close the editor or click Home: Asked: save your report?

## Rules that hold
TypeOK, INV_LIVE, INV_CONSUME, NoDeadlock

## Chart run (ReportWorkingInstanceChart.cfg, VIEW ChartView)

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
