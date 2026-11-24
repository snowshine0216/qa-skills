# DerivedElementsOnBase

TLC reached 71,960 states, more than the chart budget of 500, so the chart draws only the bug paths: 10 states and 13 arrows.

## INV_DE_MODAL_IN_AUTHORING breaks
The shortest path has 1 step:
0. Report closed
1. you start creating or editing a derived element: Report closed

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

## REACH_DE_AFTER_EXECUTED_UNSAVED_TEMPLATE breaks
The shortest path has 5 steps:
0. Report closed
1. you open the report: Consumption, saved report
2. you sort, page or filter in consumption: Consumption, view changed
3. you click Edit: Editor live, unsaved change executed
4. you start creating or editing a derived element: DE editor open over unsaved change executed
5. you click OK in the DE editor: Editor live, unsaved change executed, unsaved DE

## REACH_DE_AFTER_EXECUTED_TEMPLATE_EDIT breaks
The shortest path has 5 steps:
0. Report closed
1. you open the report: Consumption, saved report
2. you click Edit: Editor live, matches saved
3. you change the template or a filter: Editor live, unsaved change executed
4. you start creating or editing a derived element: DE editor open over unsaved change executed
5. you click OK in the DE editor: Editor live, unsaved change executed, unsaved DE

## Rules that hold
TypeOK, INV_LIVE, INV_CONSUME, INV_DE_CONSUME, NoDeadlock
