# ReportWorkingInstance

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
