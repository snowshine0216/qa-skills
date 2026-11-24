# Feature

TLC reached more states than the chart budget of 500, so the chart draws only the bug paths: 13 states and 14 arrows.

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

## INV_F9 breaks
The shortest path has 3 steps:
0. Report closed
1. you open the editor URL: Editor paused, matches saved
2. you change the template or a filter: Editor paused, unsaved change
3. you show or hide a panel: Editor paused, unsaved change, panel layout not saved

## INV_F2 breaks
The shortest path has 5 steps:
0. Report closed
1. you open the report: Consumption, saved report
2. you click Edit: Editor live, matches saved
3. you choose File > Save As: Save As dialog open over editor live, matches saved
4. you save under a new name: Saving as (loading) over editor live, matches saved
5. the Save As completes: Editor live, matches saved (on the copy)

## INV_F4 breaks
The shortest path has 5 steps:
0. Report closed
1. you open the editor URL: Editor paused, matches saved
2. you change the template or a filter: Editor paused, unsaved change
3. you choose File > Save As: Save As dialog open over editor paused, unsaved change
4. you save under a new name: Saving as (loading) over editor paused, unsaved change
5. the Save As completes: Editor paused, matches saved (on the copy)

## Rules not checked
TypeOK, INV_LIVE, INV_CONSUME, TypeOK_F, INV_F1, INV_F3, INV_F5, INV_F6, INV_F7, INV_F8, INV_F10, NoDeadlock
After the first break, each TLC run stops at 100,000 distinct states. A run reached that bound before it checked these rules in every state.
