# DerivedElementsOnBase

TLC reached 36,131 states, more than the chart budget of 500, so the chart draws only the bug paths: 10 states and 12 arrows.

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

## Chart run (DerivedElementsOnBaseChart.cfg)

# DerivedElementsOnBase

TLC reached 91 states and 459 steps. The chart draws 15 states and 58 arrows.
The chart does not draw 69 steps that stay in one chart state.
The view hides 70 steps, so the chart does not draw them.
With VIEW, TLC keeps one representative for each group of states that it counts as the same. An arrow can lead to the representative rather than to the state that the step reaches.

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
1. you open the editor URL: Editor paused, matches saved
2. you change the template or a filter: Editor paused, unsaved change
3. you resume data retrieval: Editor live, unsaved change executed
4. you start creating or editing a derived element: DE editor open over unsaved change executed
5. you click OK in the DE editor: Editor live, unsaved change executed, unsaved DE

## INV_NOLOSS breaks
The shortest path has 6 steps:
0. Report closed
1. you open the report: Consumption, saved report
2. you sort, page or filter in consumption: Consumption, view changed
3. you click Edit: Editor live, unsaved change executed
4. you start creating or editing a derived element: DE editor open over unsaved change executed
5. you click OK in the DE editor: Editor live, unsaved change executed, unsaved DE
6. you press Back, reload or close the tab: Report closed

## Rules that hold
TypeOK, INV_LIVE, INV_CONSUME, INV_DE_CONSUME, NoDeadlock

## Base x feature arrows (from the chart)

- Editor live, matches saved  --[you start creating or editing a derived element]-->  DE editor open over matches saved
- DE editor open over matches saved  --[you cancel the DE editor]-->  Editor live, matches saved
- DE editor open over matches saved  --[you click OK in the DE editor or you cancel the DE editor]-->  Editor live, matches saved, unsaved DE
- Editor live, unsaved change executed  --[you start creating or editing a derived element]-->  DE editor open over unsaved change executed
- DE editor open over unsaved change executed  --[you cancel the DE editor]-->  Editor live, unsaved change executed
- DE editor open over unsaved change executed  --[you click OK in the DE editor or you cancel the DE editor]-->  Editor live, unsaved change executed, unsaved DE
- Editor live, matches saved, unsaved DE  --[you save or save as or you delete the derived element or you undo or redo]-->  Editor live, matches saved
- Editor live, matches saved, unsaved DE  --[you start creating or editing a derived element]-->  DE editor open over matches saved
- Editor paused, matches saved, unsaved DE  --[you save or save as or you delete the derived element]-->  Editor paused, matches saved
- Editor live, unsaved change executed, unsaved DE  --[you start creating or editing a derived element]-->  DE editor open over unsaved change executed
