# DerivedElements

TLC reached 416 states and 2250 steps. The chart draws 7 states and 23 arrows.
The chart does not draw 648 steps that stay in one chart state.

## INV_2 breaks
The shortest path has 5 steps:
0. Report closed
1. you open the saved report: Consumption, grid shows the saved report
2. you switch to authoring: Authoring, matches the saved report
3. you create or edit a derived element (objects panel or grid): Derived element editor open
4. you click OK in the editor: Authoring, unsaved derived-element change
5. you go back to consumption without saving: Consumption, grid shows an unsaved derived element

## Rules that hold
TypeOK, INV_1, INV_3, INV_4, INV_5, INV_6, NoDeadlock
