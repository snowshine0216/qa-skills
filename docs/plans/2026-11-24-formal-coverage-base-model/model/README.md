# Report working-instance base model

`ReportWorkingInstance.tla` models one Library report working instance: open, prompts, consumption view changes,
Edit, pause/resume, template and filter edits, undo/redo, re-execute, re-prompt, save, save as, close, browser
leave, and session timeout. Every action cites a catalog row (S<n>, [../sources.md](../sources.md)) or a live
probe (P<n>, [../probes.md](../probes.md), tec-l-1183620, 2026-11-24). Two behaviors no probe settled are
CONSTANTS: `CarriedIsUnsaved` and `AddClearsUndo`.

It models the product's requirements as observed, not its code. Only running the product checks the product.

## Files

| File | What |
|---|---|
| `ReportWorkingInstance.tla` | the base module |
| `ReportWorkingInstance.cfg` | checking config (non-prompted report) |
| `ReportWorkingInstancePrompted.cfg` | checking config (prompted report) |
| `ReportWorkingInstanceChart.cfg` | chart config: adds `VIEW ChartView` so the chart fits; never used for checking |
| `view.ts` | the reader's words for states and steps (statechart view) |
| `run-feature.sh` | checks a feature module on the base |
| `report.md`, `chart.mmd` | the last base run |

Run the base: `~/.claude/skills/statechart/scripts/statechart ReportWorkingInstance.tla --config ReportWorkingInstance.cfg --view view.ts --out <new dir>`.

## Writing a feature module

A feature module adds only the feature's own actions. Template edits, execute, undo, save, close and their
interleavings with the feature come from the base.

1. `EXTENDS ReportWorkingInstance`.
2. Put all feature state in the base's `ext` record. It must have a field `modal`: while `ext.modal` is TRUE (a
   feature dialog is open), no base action happens. Define the initial set, e.g.
   `FeatExtInit == {[modal |-> FALSE, val |-> [v \in Vers |-> IF v = 1 THEN <saved value> ELSE "inherit"]]}`,
   and bind it in the cfg: `CONSTANT ExtInit <- FeatExtInit`.
3. Store what a feature edit changes per definition version (`ext.val[NewVer]`), and read the current value
   through the parent chain:
   `RECURSIVE Val(_)` / `Val(v) == IF ext.val[v] # "inherit" THEN ext.val[v] ELSE Val(parent[v])`.
   Then `Val(wVer)` is the working value, `Val(Saved)` the saved one, `Val(xVer)` what the grid shows.
   Undo, save and close then work for the feature with no extra code.
4. A feature edit: `ext.modal /\ FeatureEdit /\ ext' = [ext EXCEPT !.modal = FALSE, !.val[NewVer] = ...]`.
   `FeatureEdit` allocates the version, arms Undo, marks dirty and runs the grid when data is on.
   A dialog that opens or closes with no edit: `ext' = [ext EXCEPT !.modal = ...] /\ FeatureOverlay`.
5. Guard each action with the state the sources allow (e.g. `Live` = editor with data on; `screen = "consume"`).
6. `Next == BaseNext \/ <feature actions>` and `Spec == Init /\ [][Next]_allVars`. Name actions `You...`.
7. Cite a source for every action and rule in a comment. An uncited element is an Inference and an open question.
8. Write the feature's rules as INVARIANTs. Base rules stay in the cfg. Use `ExecutedUnsavedTemplate`,
   `UnsavedTemplate`, `Live`, `Saved` from the base as needed.
9. Write a view that imports the base view (`import { state as baseState, step as baseStep } from "./view.ts"`)
   and adds the feature's labels.
10. Check it: `bash run-feature.sh Feature.tla Feature.cfg view-feature.ts <new dir>`. For a readable chart,
    add a chart cfg with a VIEW, as [../b3-bcin-152/](../b3-bcin-152/) does.

Example: [../b3-bcin-152/DerivedElementsOnBase.tla](../b3-bcin-152/DerivedElementsOnBase.tla).
